// smoke95: 수학 랩 🏫 학원 관리(원장 화면) · 활동 기록 · 선생님별 사용량 · 가입 신청 (가짜 서버 fixtures/sb-academy-stub.js)
//   · 선생님(t1): 로그인·새 문제·수정·AI 사용(토큰·추정 비용)·학습지 저장·출력·학원 문제 담기가 활동 기록에 남음
//   · 팀원이 아닌 새 선생님(n1): 학원 문제은행 화면에 가입 신청서 → 신청 → 승인 대기 · 기록은 안 남음
//   · 원장(boss): 옆 메뉴 [학원 관리] · 대시보드 "우리 학원 한눈에" · 승인 → n1 바로 학원 문제은행 · 선생님별 사용량 표(새 문제·AI 비용)
//     · 활동 기록(선생님·종류 거르기) · 선생님 추가·이름·원장 권한 주기/빼기·빼기 · 선생님 문제 보기 → 학원 은행에 올리기 · 많이 담긴 문제
//   · 선생님은 학원 관리 화면·기록을 못 봄 · 휴대폰 폭에서 화면이 옆으로 넘치지 않음
const { serveRepo, getChromium } = require('../tools/_common.js');
const { academyServer, academyClientStub } = require('./fixtures/sb-academy-stub.js');
let fails = 0;
const check = (n, ok, x) => { console.log((ok ? 'PASS' : 'FAIL'), n, x !== undefined ? ('— ' + x) : ''); if (!ok) fails++; };
(async () => {
  const srv = academyServer({ admins: ['boss@a.kr'], members: ['t1@a.kr'] });
  const { server, port } = await serveRepo();
  const browser = await getChromium().launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'] });
  const errors = [];
  const open = async (viewport) => {
    const ctx = await browser.newContext(viewport ? { viewport } : {});
    await ctx.exposeFunction('__sbCall', srv.call);
    await ctx.addInitScript(academyClientStub);
    await ctx.addInitScript(() => { try{ localStorage.setItem('sp-lab-gate', '1'); }catch(e){} });
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', d => d.type() === 'prompt' ? d.accept('김일번') : d.accept());
    await p.route('**/*', r => {
      const u = r.request().url();
      if(u.startsWith('https://api.anthropic.com/')) return r.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ content: [{ type: 'text', text: '{"ok":1}' }], usage: { input_tokens: 10000, output_tokens: 2000 }, stop_reason: 'end_turn' }) });
      return /^https?:\/\/(127\.0\.0\.1|localhost)/.test(u) ? r.continue() : r.abort();
    });
    await p.goto(`http://127.0.0.1:${port}/lab/`);
    await p.waitForFunction(() => typeof sbAfterLogin === 'function' && window.__settingsReady);
    await p.waitForTimeout(200);
    return p;
  };
  const login = async (p, email) => {
    await p.evaluate(() => { if(getComputedStyle($('#login-gate')).display === 'none') loginGateOpen('pw'); });
    await p.fill('#g-email', email); await p.fill('#g-pw-login', 'pw'); await p.click('#g-login');
    await p.waitForFunction(() => SB.user && !ACAD.pending, null, { timeout: 5000 }); await p.waitForTimeout(400);
  };
  const acts = (email, kind) => srv.acts.filter(a => a.user_id === 'u-' + email && (!kind || a.kind === kind));
  const vis = (p, sel) => p.evaluate(s => { const e = $(s); return !!e && getComputedStyle(e).display !== 'none' && e.offsetParent !== null; }, sel);

  // 원장이 학원 은행에 문제 하나를 올려 둠
  await srv.call(JSON.stringify({ table: 'bank_problems', op: 'upsert', rows: [{ id: 'B1', data: { id: 'B1', question: '학원 은행 문제 하나', subject: '수학Ⅱ', chapter: '미분', choices: [], tags: [], images: [], createdAt: 1 }, updated_at: 1, deleted: false }] }), 'u-boss@a.kr', 'boss@a.kr');

  // 1) 선생님 t1: 로그인 → 활동이 기록됨
  const t = await open();
  await login(t, 't1@a.kr');
  await t.waitForTimeout(300);
  check('선생님 로그인 → 활동 기록 "로그인"(기기 종류 포함)', acts('t1@a.kr', 'login').length === 1 && acts('t1@a.kr', 'login')[0].detail.how === 'login' && acts('t1@a.kr', 'login')[0].detail.dev === 'PC', JSON.stringify(acts('t1@a.kr')));
  check('선생님에게는 [학원 관리] 메뉴 없음', !(await vis(t, '#nav-academy')) && await vis(t, '#nav-bank'));
  await t.evaluate(async () => {
    const now = Date.now();
    for(const [id, q] of [['P1', '선생님 새 문제 하나'], ['P2', '선생님 새 문제 둘']]){ const s = await saveProblem({ id, question: q, choices: [], answer: '1', subject: '수학Ⅱ', chapter: '미분', difficulty: 3, tags: [], images: [], createdAt: now, updatedAt: now }); state.problems.push(lightenProblem(s)); }
    clearTimeout(SB.flushTimer); await sbFlush();
    const p1 = state.problems.find(x => x.id === 'P1'); p1.updatedAt = now + 120000; await saveProblem(p1);      // 2분 뒤 고침 → 수정
    clearTimeout(SB.flushTimer); await sbFlush();
    localStorage.setItem('sp-lab-apikey', 'sk-ant-api03-test');
    await aiJsonCall([{ type: 'text', text: '테스트' }], 100);
    state.cart = ['P1', 'P2']; $('#s-title').value = '1주차 학습지'; await saveWorksheet();
    logJob('학습지 출력', '1주차 학습지', '2문항 · 학생용 · 인쇄/PDF');
    await bankPick(['B1'], false);
    await acadFlushTally();
  });
  await t.waitForTimeout(300);
  const pr = acts('t1@a.kr', 'problems').reduce((o, a) => ({ new: o.new + (a.detail.new || 0), edit: o.edit + (a.detail.edit || 0) }), { new: 0, edit: 0 });
  check('새 문제 2개 · 수정 1번이 기록됨(단원 이름 포함)', pr.new === 2 && pr.edit === 1 && acts('t1@a.kr', 'problems').some(a => (a.detail.ch || []).includes('수학Ⅱ 미분')), JSON.stringify(acts('t1@a.kr', 'problems').map(a => a.detail)));
  const ai = acts('t1@a.kr', 'ai')[0];
  check('AI 사용: 호출 1 · 토큰 10,000/2,000 · 추정 비용(Haiku 5.5: 2,000 백만분의 1달러) · 본인 키', ai && ai.detail.calls === 1 && ai.detail.tin === 10000 && ai.detail.tout === 2000 && ai.detail.u === 2000 && ai.detail.team === 0 && ai.detail.m['claude-haiku-5-5'] === 1, JSON.stringify(ai && ai.detail));
  check('학습지 저장 · 출력 · 학원 문제 담기 기록', acts('t1@a.kr', 'sheets')[0]?.detail.title === '1주차 학습지' && acts('t1@a.kr', 'print')[0]?.detail.name === '1주차 학습지' && acts('t1@a.kr', 'bank').some(a => a.detail.act === 'pick' && a.detail.n === 1), JSON.stringify(acts('t1@a.kr').map(a => a.kind)));
  const tOff = await t.evaluate(async () => { go('academy'); await new Promise(r => setTimeout(r, 200)); const c = await sbLoad(); const r = await c.rpc('academy_activity_list', {}); return { off: $('#ad-off').textContent, main: getComputedStyle($('#ad-main')).display, rows: (r.data || []).length }; });
  check('선생님이 학원 관리를 열면 막힘 · 서버도 기록을 안 줌', /원장 계정만/.test(tOff.off) && tOff.main === 'none' && tOff.rows === 0, JSON.stringify(tOff));
  const cost = await t.evaluate(() => [aiCostMicro('claude-sonnet-5-5', 1e6, 1e6), aiCostMicro('claude-opus-5-5', 1e6, 0), aiCostMicro('claude-haiku-5-5', 200000, 0), aiCostMicro('모르는모델', 1e6, 0)]);
  check('추정 비용 단가: Sonnet $2+$10 · Opus 입력 $4 · Haiku 10만 토큰 넘으면 $0.5 · 모르는 모델은 Opus 값', cost.join() === '12000000,4000000,100000,4000000', cost.join());

  // 2) 새 선생님 n1: 가입 신청
  const n = await open();
  await login(n, 'n1@a.kr');
  const nAcct = await n.evaluate(() => $('#sb-acct').textContent);
  check('팀원이 아닌 계정: 옆 메뉴에 [학원 가입 신청] · 학원 문제은행 메뉴는 보임', /학원 가입 신청/.test(nAcct) && await vis(n, '#nav-bank'), nAcct.replace(/\s+/g, ' '));
  await n.evaluate(() => go('bank')); await n.waitForTimeout(200);
  check('학원 문제은행 화면 = 가입 신청서(검색 도구 숨김)', await vis(n, '#join-name') && !(await vis(n, '#bank-tools')));
  await n.click('#join-go'); await n.waitForTimeout(150);
  check('이름 없이 보내면 안내만', srv.reqs.size === 0 && /이름을 적어/.test(await n.evaluate(() => $('#toast').textContent)));
  await n.fill('#join-name', '김새봄'); await n.fill('#join-note', '고1 담당'); await n.click('#join-go'); await n.waitForTimeout(300);
  const nPend = await n.evaluate(() => ({ h: $('#bank-join').textContent, acct: $('#sb-acct').textContent }));
  check('가입 신청 → "신청을 보냈습니다" · 옆 메뉴 "승인 대기 중"', srv.reqs.get('u-n1@a.kr')?.status === 'pending' && srv.reqs.get('u-n1@a.kr')?.name === '김새봄' && /신청을 보냈습니다/.test(nPend.h) && /승인 대기 중/.test(nPend.acct), JSON.stringify(nPend).replace(/\s+/g, ' ').slice(0, 200));
  await n.evaluate(() => { logJob('학습지 출력', 'x', 'y'); acadNoteAi('claude-haiku-5-5', { input_tokens: 5, output_tokens: 5 }); return acadFlushTally(); });
  check('팀원이 아닌 동안의 활동은 기록 안 됨', acts('n1@a.kr').length === 0, JSON.stringify(acts('n1@a.kr')));

  // 2-1) 서버에 academy.sql 새 함수가 아직 없을 때(실제 사용자 오류 'Could not find the function … in the schema cache')
  srv.flags.missing = new Set(['academy_my_request', 'academy_request_join']);
  const x = await open();
  await login(x, 'n2@a.kr');
  const xAcct = await x.evaluate(() => $('#sb-acct').textContent);
  check('서버 함수 없음 → 옆 메뉴 "학원 서버 설정 전" · [학원 가입 신청] 버튼 숨김', /학원 서버 설정 전/.test(xAcct) && !/학원 가입 신청/.test(xAcct), xAcct.replace(/\s+/g, ' '));
  await x.evaluate(() => go('bank')); await x.waitForTimeout(200);
  const xBank = await x.evaluate(() => $('#bank-join').textContent);
  check('학원 문제은행 화면 = 원장님께 academy.sql ① 다시 [Run] 안내(신청서 대신)', /academy\.sql/.test(xBank) && /\[Run\]/.test(xBank) && !(await vis(x, '#join-name')), xBank.replace(/\s+/g, ' ').slice(0, 160));
  const xMsg = await x.evaluate(() => sbErrKo({ code: 'PGRST202', message: 'Could not find the function public.academy_request_join(p_name, p_note) in the schema cache' }));
  check('그 오류 글은 한국어 안내로 바뀜', /academy\.sql/.test(xMsg) && /SQL Editor/.test(xMsg) && !/schema cache/.test(xMsg), xMsg);
  srv.flags.missing = new Set();
  await x.close();

  // 3) 원장: 학원 관리
  const b = await open();
  await login(b, 'boss@a.kr');
  await b.waitForFunction(() => /우리 학원 한눈에/.test($('#dash-acad').textContent) && !/불러오는 중/.test($('#dash-acad').textContent), null, { timeout: 5000 });
  const dash = await b.evaluate(() => $('#dash-acad').textContent.replace(/\s+/g, ' '));
  check('원장 대시보드 "우리 학원 한눈에": 승인 대기 1명(김새봄) · 새 문제 2 · AI 1번 · 최근 활동', /가입 승인을 기다립니다/.test(dash) && /김새봄/.test(dash) && /새로 만든 문제2/.test(dash) && /AI 사용1번/.test(dash) && /학원 문제 1개 담기|학습지 출력/.test(dash), dash.slice(0, 300));
  check('원장 옆 메뉴 [학원 관리] + 승인 대기 숫자', await vis(b, '#nav-academy') && await b.evaluate(() => $('#nav-acad-req').textContent === '1' && getComputedStyle($('#nav-acad-req')).display !== 'none'));
  await b.click('#nav-academy'); await b.waitForTimeout(500);
  const k = await b.evaluate(() => ({ ks: $('#ad-kstrip').textContent.replace(/\s+/g, ' '), req: $('#ad-req').textContent.replace(/\s+/g, ' '), title: $('#topbar-title').textContent }));
  check('학원 관리 화면: 요약 띠 · 승인 대기 목록(이름·한마디)', /승인 대기/.test(k.ks) && /김새봄/.test(k.req) && /고1 담당/.test(k.req) && k.title === '학원 관리', JSON.stringify(k));
  await b.click('#ad-req button:has-text("승인")'); await b.waitForTimeout(100);
  await b.click('#ask-btns button:has-text("승인")'); await b.waitForTimeout(500);
  check('[승인] → 선생님 명단에 들어감 · 이름도 · 원장 관리 기록', srv.members.has('n1@a.kr') && srv.names.get('n1@a.kr') === '김새봄' && srv.acts.some(a => a.kind === 'admin' && a.detail.act === 'approve' && a.detail.email === 'n1@a.kr') && !(await vis(b, '#ad-req-card')));
  await n.evaluate(() => acadJoinCheck()); await n.waitForTimeout(300);
  check('새 선생님: [승인됐는지 확인] → 바로 학원 문제은행 검색 화면', await n.evaluate(() => ACAD.role) === 'member' && await vis(n, '#bank-tools') && !(await vis(n, '#join-name')));

  // 사용량 표
  const U = await b.evaluate(() => AD.usage.find(r => r.email === 't1@a.kr'));
  const uHtml = await b.evaluate(() => $('#ad-usage').textContent.replace(/\s+/g, ' '));
  check('선생님별 사용량(이번 달): t1 새 문제 2 · 수정 1 · AI 1번 · 비용 2,000 · 학습지 1 · 출력 1 · 담기 1', U && U.p_new === 2 && U.p_edit === 1 && U.ai_calls === 1 && U.ai_usd_micro === 2000 && U.sheets === 1 && U.prints === 1 && U.picks === 1 && U.logins === 1 && U.n_problems === 2, JSON.stringify(U));
  check('사용량 표에 원화 추정 비용·합계 줄', /약 3원/.test(uHtml) && /\$0\.00/.test(uHtml) && /합계/.test(uHtml), uHtml.slice(0, 260));
  await b.selectOption('#ad-period', 'prev'); await b.waitForTimeout(300);
  check('기간 "지난 달" → 이번 달 기록은 0', await b.evaluate(() => AD.usage.every(r => !r.p_new && !r.ai_calls)));
  await b.selectOption('#ad-period', 'month'); await b.waitForTimeout(300);

  // 활동 기록
  const feed = await b.evaluate(() => $('#ad-acts').textContent.replace(/\s+/g, ' '));
  check('활동 기록: 날짜 묶음 · 누가 무엇을(로그인·새 문제·AI·학습지·담기·승인)', /로그인/.test(feed) && /새 문제 2개/.test(feed) && /AI 1번 사용/.test(feed) && /학습지 저장 「1주차 학습지」/.test(feed) && /학원 문제 1개 담기/.test(feed) && /가입 승인/.test(feed) && /월|일/.test(feed), feed.slice(0, 300));
  await b.selectOption('#ad-act-kind', 'ai'); await b.waitForTimeout(300);
  const fAi = await b.evaluate(() => [...$$('#ad-acts .ad-act')].map(e => e.textContent));
  check('종류 거르기 "AI 사용" → AI 줄만(토큰·본인 키)', fAi.length === 1 && /AI 1번 사용/.test(fAi[0]) && /토큰 입력 10,000/.test(fAi[0]) && /본인 키/.test(fAi[0]), JSON.stringify(fAi));
  await b.selectOption('#ad-act-kind', ''); await b.evaluate(() => adShowActs('u-n1@a.kr')); await b.waitForTimeout(300);
  const fN1 = await b.evaluate(() => ({ who: [...$$('#ad-acts .ad-act .w')].map(e => e.textContent), sel: $('#ad-act-user').value }));
  check('선생님 [활동] → 그 선생님 기록만(승인 뒤 첫 접속)', fN1.sel === 'u-n1@a.kr' && fN1.who.length === 1 && fN1.who[0] === '김새봄', JSON.stringify(fN1));
  await b.selectOption('#ad-act-user', ''); await b.waitForTimeout(200);

  // 명단·권한
  const mem = await b.evaluate(() => $('#ad-members').textContent.replace(/\s+/g, ' '));
  check('명단: 원장·선생님 역할 · 가입 여부 · 문제 수', /원장/.test(mem) && /김새봄/.test(mem) && /t1@a\.kr/.test(mem), mem.slice(0, 260));
  const selfBtns = await b.evaluate(() => { const tr = [...$$('#ad-members tr')].find(r => /boss@a\.kr/.test(r.textContent)); return tr ? tr.textContent : ''; });
  check('원장 본인 줄에는 [원장 권한 빼기]·[빼기] 없음', !/권한 빼기|빼기/.test(selfBtns.replace('원장', '')), selfBtns.replace(/\s+/g, ' '));
  await b.fill('#ad-add-email', 'later@a.kr'); await b.fill('#ad-add-name', '박나중'); await b.click('button:has-text("선생님 추가")'); await b.waitForTimeout(400);
  check('이메일로 선생님 추가 → 명단에 "아직 가입 전"', srv.members.has('later@a.kr') && /박나중/.test(await b.evaluate(() => $('#ad-members').textContent)) && /아직 가입 전/.test(await b.evaluate(() => $('#ad-members').textContent)));
  await b.fill('#ad-add-email', 'not-an-email'); await b.click('button:has-text("선생님 추가")'); await b.waitForTimeout(150);
  check('잘못된 이메일은 안내만', /정확히/.test(await b.evaluate(() => $('#toast').textContent)) && !srv.members.has('not-an-email'));
  await b.evaluate(() => adRename('t1@a.kr', '')); await b.waitForTimeout(400);
  check('[이름] → t1 표시 이름 "김일번"', srv.names.get('t1@a.kr') === '김일번');
  await b.evaluate(() => { adSetAdmin('t1@a.kr', true); }); await b.waitForTimeout(100); await b.click('#ask-btns button:has-text("원장 권한 주기")'); await b.waitForTimeout(400);
  check('[원장 권한 주기] → t1 원장', srv.admins.has('t1@a.kr') && /원장 권한 빼기/.test(await b.evaluate(() => $('#ad-members').textContent)));
  await b.evaluate(() => { adSetAdmin('t1@a.kr', false); }); await b.waitForTimeout(100); await b.click('#ask-btns button:has-text("권한 빼기")'); await b.waitForTimeout(400);
  check('[원장 권한 빼기] → 선생님으로 남음', !srv.admins.has('t1@a.kr') && srv.members.has('t1@a.kr'));
  const selfOff = await b.evaluate(async () => { try{ await adRpc('academy_admin_set', { p_email: 'boss@a.kr', p_on: false }); return 'ok'; }catch(e){ return e.message; } });
  check('본인 원장 권한은 서버에서도 못 뺌', /본인의 원장 권한/.test(selfOff), selfOff);
  await b.evaluate(() => { adRemove('later@a.kr'); }); await b.waitForTimeout(100); await b.click('#ask-btns button:has-text("명단에서 빼기")'); await b.waitForTimeout(400);
  check('[빼기] → 명단에서 빠짐', !srv.members.has('later@a.kr') && !/박나중/.test(await b.evaluate(() => $('#ad-members').textContent)));

  // 선생님 문제 보기 → 학원 은행에 올리기
  await b.evaluate(() => adShowTeacher('u-t1@a.kr', '김일번')); await b.waitForTimeout(400);
  const tp = await b.evaluate(() => ({ title: $('#ad-tp-title').textContent, rows: [...$$('#ad-tp .ad-tp-row')].map(r => r.textContent.replace(/\s+/g, ' ')) }));
  check('선생님 [문제 보기] → 그 선생님 문제 목록(단원·문제 글)', /김일번/.test(tp.title) && tp.rows.length === 2 && tp.rows.some(r => /선생님 새 문제 하나/.test(r) && /수학Ⅱ › 미분/.test(r)), JSON.stringify(tp));
  await b.evaluate(() => { const i = [...$$('#ad-tp input')].find(x => x.value === 'P2'); i.checked = true; });
  await b.evaluate(() => adPublishTeacherSel()); await b.waitForTimeout(500);
  const bp = srv.T.bank_problems.get('P2');
  check('[선택한 문제 학원 은행에 올리기] → 학원 은행에 들어감 · 목록에 "학원 은행에 있음"', bp && !bp.deleted && bp.data.question === '선생님 새 문제 둘' && /학원 은행에 있음/.test(await b.evaluate(() => $('#ad-tp').textContent)) && srv.T.problems.has('u-t1@a.kr|P2'));
  const top = await b.evaluate(() => $('#ad-top').textContent.replace(/\s+/g, ' '));
  check('많이 담긴 학원 문제: B1 (1명이 담음)', /학원 은행 문제 하나/.test(top) && /1명이 담음/.test(top), top.slice(0, 160));

  // 4) 휴대폰 폭
  const m = await open({ width: 390, height: 800 });
  await login(m, 'boss@a.kr');
  await m.evaluate(() => go('academy')); await m.waitForTimeout(600);
  const ov = await m.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: innerWidth }));
  check('휴대폰 폭(390px): 학원 관리 화면이 옆으로 넘치지 않음(표는 안에서 밀기)', ov.doc <= ov.win + 1, JSON.stringify(ov));
  const shots = process.env.SMOKE_SHOTS;                               // 화면 확인용(선택): SMOKE_SHOTS=폴더
  if(shots){ await m.screenshot({ path: shots + '/s95-mobile.png' }); await b.setViewportSize({ width: 1280, height: 900 }); await b.evaluate(() => { go('academy'); }); await b.waitForTimeout(700); await b.screenshot({ path: shots + '/s95-desktop.png', fullPage: true }); await b.evaluate(() => go('dashboard')); await b.waitForTimeout(500); await b.screenshot({ path: shots + '/s95-dash.png', fullPage: true }); }

  check('페이지 오류 없음', errors.length === 0, errors.join(' / '));
  await browser.close(); server.close();
  console.log(fails ? `\n${fails}개 실패` : '\n전체 통과'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
