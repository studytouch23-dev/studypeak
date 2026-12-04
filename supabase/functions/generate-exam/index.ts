// 문항 생성 (Supabase Edge Function)
//
// POST { order_id }  ← 결제 승인 함수(service_role) · 내 페이지(주문 본인, 멈춘 생성 깨우기) · 운영진 대시보드(재생성)
//
// 주문의 영역별 작업(cs_jobs)을 하나씩 집어 한 번에 최대 CHUNK 문항을 Claude로 만들고 cs_items에 넣는다.
// 한 번 호출에 한 덩어리만 처리하고(실행 시간 제한), 남은 작업이 있으면 자기 자신을 다시 부른다.
// API 키는 수학 랩의 학원 팀 키(team_config.api_key)를 쓰고, 없으면 비밀 설정 ANTHROPIC_API_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk';
import { loadCatalog, corsHeaders, json } from '../_shared/pricing.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const MODEL = Deno.env.get('CS_MODEL') || 'claude-sonnet-5-5';
const CHUNK = Number(Deno.env.get('CS_CHUNK') || 8);          // 한 번 호출에 만드는 문항 수
const VERIFY = (Deno.env.get('CS_VERIFY') || '1') !== '0';     // 정답 검산(두 번째 호출)
const MAX_ATTEMPTS = 3;

type Item = { type: 'mc' | 'short'; stem: string; passage?: string | null; passage_title?: string | null; choices?: string[]; answer: string; explanation: string; concept?: string; flag?: string };

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405, cors);
  const db = createClient(SUPABASE_URL, SERVICE_KEY);
  let jobId: number | null = null;
  try {
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const body = await req.json().catch(() => ({}));
    const orderId = String(body.order_id || '');
    if (!orderId) return json({ error: 'order_id가 없습니다' }, 400, cors);
    // 권한: 서비스 키(내부 호출) · 주문 본인 · 운영진
    if (jwt !== SERVICE_KEY) {
      const uc = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
      const { data: { user } } = await uc.auth.getUser(jwt);
      if (!user) return json({ error: '로그인이 필요합니다' }, 401, cors);
      const { data: o } = await db.from('cs_orders').select('user_id').eq('id', orderId).maybeSingle();
      const { data: isAdmin } = await uc.rpc('cs_is_admin');
      if (!o || (o.user_id !== user.id && !isAdmin)) return json({ error: '권한이 없습니다' }, 403, cors);
      if (body.reset && isAdmin) {                                   // 운영진 재생성: 문항·작업을 비우고 처음부터
        await db.from('cs_items').delete().eq('order_id', orderId);
        await db.from('cs_jobs').update({ status: 'pending', error: '', attempts: 0 }).eq('order_id', orderId);
        await db.from('cs_orders').update({ status: 'paid' }).eq('id', orderId);
      }
    }
    const { data: order } = await db.from('cs_orders').select('*').eq('id', orderId).maybeSingle();
    if (!order) return json({ error: '주문이 없습니다' }, 404, cors);
    if (!['paid', 'generating', 'failed'].includes(order.status)) return json({ ok: true, skipped: order.status }, 200, cors);

    // 멈춘 작업(running인 채 5분 넘게 갱신 없음)은 다시 pending으로
    const stale = new Date(Date.now() - 5 * 60e3).toISOString();
    await db.from('cs_jobs').update({ status: 'pending' }).eq('order_id', orderId).eq('status', 'running').lt('updated_at', stale);
    const { data: jobs } = await db.from('cs_jobs').select('*').eq('order_id', orderId).order('id');
    if (!jobs?.length) return json({ error: '작업이 없습니다' }, 400, cors);
    const next = jobs.find(j => j.status === 'pending') || jobs.find(j => j.status === 'failed' && j.attempts < MAX_ATTEMPTS);
    if (!next) return finalize(db, orderId, jobs, cors);
    if (jobs.some(j => j.status === 'running')) return json({ ok: true, busy: true }, 200, cors);   // 다른 호출이 처리 중

    // 작업 잡기(경쟁 방지: pending/failed 상태일 때만 running으로)
    const { data: locked } = await db.from('cs_jobs').update({ status: 'running', attempts: next.attempts + 1 }).eq('id', next.id).in('status', ['pending', 'failed']).select().maybeSingle();
    if (!locked) return json({ ok: true, busy: true }, 200, cors);
    jobId = next.id;
    if (order.status !== 'generating') await db.from('cs_orders').update({ status: 'generating' }).eq('id', orderId);

    const { count: have } = await db.from('cs_items').select('id', { count: 'exact', head: true }).eq('job_id', next.id);
    const todo = Math.min(CHUNK, next.n - (have || 0));
    if (todo > 0) {
      const apiKey = await getApiKey(db);
      const cat = loadCatalog();
      const ctx = describe(cat, order.spec, next);
      const client = new Anthropic({ apiKey });
      const { items, usage } = await generate(client, ctx, todo, have || 0);
      if (VERIFY) await verify(client, items, ctx);
      const { data: maxRow } = await db.from('cs_items').select('seq').eq('order_id', orderId).order('seq', { ascending: false }).limit(1).maybeSingle();
      let seq = (maxRow?.seq || 0);
      const rows = items.map(it => ({ order_id: orderId, job_id: next.id, area_id: next.area_id, area_name: next.area_name, group_name: next.group_name, seq: ++seq, body: it }));
      const { error: ierr } = await db.from('cs_items').insert(rows);
      if (ierr) throw new Error('문항 저장 실패: ' + ierr.message);
      const prevUsage = (next.usage || {}) as Record<string, number>;
      await db.from('cs_jobs').update({ model: MODEL, usage: { input: (prevUsage.input || 0) + usage.input, output: (prevUsage.output || 0) + usage.output, calls: (prevUsage.calls || 0) + usage.calls } }).eq('id', next.id);
    }
    const doneNow = (have || 0) + Math.max(0, todo) >= next.n;
    await db.from('cs_jobs').update({ status: doneNow ? 'done' : 'pending', error: '' }).eq('id', next.id);
    jobId = null;
    const { data: jobs2 } = await db.from('cs_jobs').select('*').eq('order_id', orderId).order('id');
    const remaining = (jobs2 || []).some(j => j.status === 'pending' || (j.status === 'failed' && j.attempts < MAX_ATTEMPTS));
    if (remaining) kickSelf(orderId); else await finalize(db, orderId, jobs2 || [], cors);
    return json({ ok: true, job: next.id, made: Math.max(0, todo), remaining }, 200, cors);
  } catch (e) {
    const msg = (e as Error).message || String(e);
    if (jobId) await db.from('cs_jobs').update({ status: 'failed', error: msg.slice(0, 500) }).eq('id', jobId);
    return json({ error: msg }, 500, cors);
  }
});

async function finalize(db: ReturnType<typeof createClient>, orderId: string, jobs: Record<string, unknown>[], cors: Record<string, string>) {
  const allDone = jobs.every(j => j.status === 'done');
  const anyFailed = jobs.some(j => j.status === 'failed');
  if (allDone) await db.from('cs_orders').update({ status: 'ready' }).eq('id', orderId);
  else if (anyFailed) await db.from('cs_orders').update({ status: 'failed' }).eq('id', orderId);
  return json({ ok: true, done: allDone, failed: anyFailed }, 200, cors);
}

function kickSelf(orderId: string) {
  const p = fetch(`${SUPABASE_URL}/functions/v1/generate-exam`, { method: 'POST', headers: { Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ order_id: orderId }) }).catch(() => {});
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime; if (rt?.waitUntil) rt.waitUntil(p);
}

async function getApiKey(db: ReturnType<typeof createClient>) {
  const { data } = await db.from('team_config').select('api_key').eq('id', 'main').maybeSingle();
  const key = (data?.api_key || '').trim() || (Deno.env.get('ANTHROPIC_API_KEY') || '').trim();
  if (!key) throw new Error('AI 키가 없습니다(team_config.api_key 또는 ANTHROPIC_API_KEY)');
  return key;
}

// 주문 사양 + 작업 → 생성 지시에 쓸 설명
// deno-lint-ignore no-explicit-any
function describe(cat: any, spec: any, job: any) {
  const C = cat.C, g = C.grades[spec.grade] || {}, subj = C.subjects[spec.subj] || {}, d = C.difficulty[spec.difficulty] || C.difficulty.standard;
  const band = cat.CAT.band(spec.grade);
  const curr = spec.subj === 'math' && band === 'high' ? `${spec.curr || g.curr} 개정 교육과정` : '';
  return { grade: g.name || spec.grade, band, subject: subj.name || spec.subj, subj: spec.subj, curr, group: job.group_name, area: job.area_name, difficulty: d.name, difficultyDesc: d.desc };
}

const SYSTEM = `당신은 한국 중·고등학교 국어·수학 진단평가 출제위원입니다. 학생의 세부 영역 실력을 정확히 재는 문항을 만듭니다.
규칙:
- 출력은 JSON 하나뿐. 설명·머리말·코드펜스 없이 { "items": [...] } 형태로만 답합니다.
- 각 문항: {"type":"mc"|"short","stem":"발문","passage":"지문 또는 null","passage_title":"지문 제목·출처 또는 null","choices":["①의 내용","②","③","④","⑤"],"answer":"1"~"5"(mc) 또는 정답 문자열(short),"explanation":"풀이·해설 3~6문장","concept":"평가 개념 한 줄"}
- mc는 선택지 정확히 5개, 정답은 하나뿐, 오답은 그럴듯한 흔한 오개념으로. 선택지에 번호 기호(①)는 넣지 않습니다.
- short는 정답이 숫자나 짧은 한 단어·식 하나여야 하고 표기가 하나로 정해져야 합니다(예: "12", "3/4", "x=2" 처럼). 수학 단답형은 정답을 정수 또는 기약분수로.
- 수학 수식은 LaTeX를 $...$ 안에 씁니다. 그림·그래프가 꼭 필요한 문항은 만들지 않습니다(글로 조건을 다 적을 수 있는 문항만).
- 국어 문학·읽기 문항은 반드시 지문이 있습니다. 지문은 저작권이 없는 고전 작품(저자 사망 70년 경과)이거나 이 자리에서 새로 쓴 창작 글이어야 하며, 현대 작가의 실제 작품을 옮겨 적지 않습니다. 지문 길이는 중학 300~500자, 고등 500~900자. 한 지문에 문항 2~4개를 묶고, 같은 지문을 쓰는 문항은 passage 문자열을 똑같이 반복합니다.
- 문법 문항은 지문 없이(또는 <보기> 짧은 예문을 stem 안에) 만듭니다.
- 매 문항이 서로 다른 소재·수치를 쓰고, 영역의 핵심 개념을 골고루 다룹니다. 풀이는 반드시 정답을 실제로 도출해 검증한 뒤 answer를 확정합니다.
- 한국 교육과정 용어와 교과서 표기를 따릅니다.`;

// deno-lint-ignore no-explicit-any
async function generate(client: any, ctx: any, n: number, already: number) {
  const user = `[출제 조건]
학년: ${ctx.grade} (${ctx.band === 'mid' ? '중학교' : '고등학교'})
과목: ${ctx.subject}${ctx.curr ? ` · ${ctx.curr}` : ''}
영역: ${ctx.group} › ${ctx.area}
난도: ${ctx.difficulty} (${ctx.difficultyDesc})
문항 수: ${n}개${already ? ` (이 영역에 이미 ${already}문항을 만들었으니 다른 소재·개념을 고르세요)` : ''}
유형: ${ctx.subj === 'math' ? '객관식 5지선다 위주, 1~2문항은 단답형' : '객관식 5지선다'}
배점·번호는 적지 않습니다. JSON만 출력합니다.`;
  const stream = client.messages.stream({ model: MODEL, max_tokens: 24000, system: SYSTEM, messages: [{ role: 'user', content: user }] });
  const msg = await stream.finalMessage();
  const text = msg.content.filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('');
  const parsed = parseJson(text);
  const raw: Item[] = Array.isArray(parsed) ? parsed : (parsed?.items || []);
  const items = raw.map(clean).filter((x): x is Item => !!x).slice(0, n);
  if (!items.length) throw new Error('생성 결과를 읽지 못했습니다: ' + text.slice(0, 200));
  return { items, usage: { input: msg.usage?.input_tokens || 0, output: msg.usage?.output_tokens || 0, calls: 1 } };
}

// 검산: 정답을 숨기고 다시 풀게 해 다르면 표시만 한다(운영진이 본다)
// deno-lint-ignore no-explicit-any
async function verify(client: any, items: Item[], ctx: any) {
  try {
    const q = items.map((it, i) => ({ id: i + 1, type: it.type, passage: it.passage || undefined, stem: it.stem, choices: it.choices }));
    const stream = client.messages.stream({ model: MODEL, max_tokens: 8000, system: '당신은 채점 검산자입니다. 각 문항을 직접 풀고 정답만 JSON으로 답합니다. 형식: {"answers":{"1":"3","2":"12",...}} (객관식은 선택지 번호 "1"~"5", 단답형은 정답 문자열). 다른 말은 쓰지 않습니다.',
      messages: [{ role: 'user', content: `${ctx.grade} ${ctx.subject} ${ctx.area} 문항입니다. 풀어서 정답만 적으세요.\n${JSON.stringify(q)}` }] });
    const msg = await stream.finalMessage();
    const text = msg.content.filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('');
    const ans = parseJson(text)?.answers || {};
    items.forEach((it, i) => { const a = norm(String(ans[String(i + 1)] ?? '')); if (a && a !== norm(it.answer)) it.flag = `검산 불일치(검산 답: ${ans[String(i + 1)]})`; });
  } catch (_e) { /* 검산 실패는 생성을 막지 않는다 */ }
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '').replace(/^[①②③④⑤]/, m => String('①②③④⑤'.indexOf(m) + 1));

function clean(x: Partial<Item>): Item | null {
  if (!x || typeof x.stem !== 'string' || !x.stem.trim()) return null;
  const type = x.type === 'short' ? 'short' : 'mc';
  let answer = String(x.answer ?? '').trim();
  if (type === 'mc') {
    const choices = Array.isArray(x.choices) ? x.choices.map(c => String(c).trim()).filter(Boolean) : [];
    if (choices.length !== 5) return null;
    answer = norm(answer); if (!/^[1-5]$/.test(answer)) return null;
    return { type, stem: x.stem.trim(), passage: x.passage ? String(x.passage) : null, passage_title: x.passage_title ? String(x.passage_title) : null, choices, answer, explanation: String(x.explanation || ''), concept: String(x.concept || '') };
  }
  if (!answer) return null;
  return { type, stem: x.stem.trim(), passage: x.passage ? String(x.passage) : null, passage_title: x.passage_title ? String(x.passage_title) : null, answer, explanation: String(x.explanation || ''), concept: String(x.concept || '') };
}

// deno-lint-ignore no-explicit-any
function parseJson(text: string): any {
  const t = text.replace(/```json|```/g, '').trim();
  try { return JSON.parse(t); } catch (_e) { /* fallthrough */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (_e) { /* fallthrough */ } }
  const c = t.indexOf('['), d = t.lastIndexOf(']');
  if (c >= 0 && d > c) { try { return JSON.parse(t.slice(c, d + 1)); } catch (_e) { /* fallthrough */ } }
  return null;
}
