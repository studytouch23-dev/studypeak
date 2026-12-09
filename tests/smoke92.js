// smoke92: 수학 랩 🏫 학원 문제은행 (supabase/academy.sql 의 권한을 흉내 낸 가짜 서버 하나 + 원장·선생님·외부인 브라우저 셋)
//   · 원장: 역할 확인 → 메뉴·[학원 은행에 올리기] 보임 → 선택한 내 문제 올리기(그림·해설은 목록용 meta 에서 빠짐) → 고치면 자동 다시 올림 → 내리기
//   · 선생님: 검색(낱말 AND·과목) · 그림은 보이는 카드만 서버에서 · ⭐ 담기(번호만 bank_picks, 사본은 개인 동기화 안 함) · 🧺 학습지에
//            담은 문제는 고치기 막힘 → [✏ 내 문제로 복사](새 id, 내 계정으로 동기화) · 다시 로그인 때 바뀐 원본 새로 받기·내려간 것 빼기
//            내 DB 에서 빼면 담기 취소 · 출처 필터(내 문제만/학원 문제만) · 은행에 직접 쓰기 막힘
//   · 팀에서 빠지거나 로그아웃 → 이 기기의 학원 사본 지움(내 문제는 그대로) · 외부인은 메뉴·검색·담기 모두 안 됨 · 악성 글자 실행 없음
const path = require('path');
const { serveRepo, getChromium } = require('../tools/_common.js');
const { academyServer, academyClientStub } = require('./fixtures/sb-academy-stub.js');
let fails = 0;
const check = (n, ok, x) => { console.log((ok ? 'PASS' : 'FAIL'), n, x !== undefined ? ('— ' + x) : ''); if (!ok) fails++; };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

(async () => {
  const srv = academyServer({ admins: ['boss@a.kr'], members: ['t1@a.kr'] });
  const { server, port } = await serveRepo();
  const browser = await getChromium().launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'] });
  const errors = [];
  async function device(label){
    const ctx = await browser.newContext();
    await ctx.exposeFunction('__sbCall', srv.call);
    await ctx.addInitScript(academyClientStub);
    await ctx.addInitScript(() => { window.__pwned = 0; });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(label + ': ' + e.message));
    page.on('dialog', d => d.accept());
    await page.route('**/*', r => /^https?:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort());
    await page.goto(`http://127.0.0.1:${port}/lab/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof acadLoadRole === 'function' && typeof state !== 'undefined' && Array.isArray(state.problems) && !!$('#nav-bank'));
    await page.evaluate(() => {
      window.__toasts = []; const t0 = toast; window.toast = m => { __toasts.push(String(m)); t0(m); };
      window.__flush = async () => { for(let i = 0; i < 100 && (SB.queue.size || SB.busy); i++){ clearTimeout(SB.flushTimer); if(!SB.busy) await sbFlush(); else await new Promise(r => setTimeout(r, 30)); } };
      window.__login = async email => { localStorage.setItem('sp-lab-cloud', '1'); await sbInit(); const c = await sbLoad();
        await c.auth.signInWithPassword({ email, password: 'x' }); await acadLoadRole(); await new Promise(r => setTimeout(r, 100)); };
      window.__vis = sel => { const el = $(sel); return !!el && el.style.display !== 'none'; };
    });
    return page;
  }

  // ── 1) 원장: 로그인 → 문제 3개 만들기 → 학원 은행에 올리기
  const boss = await device('원장');
  const a = await boss.evaluate(async (PNG) => {
    await __login('boss@a.kr');
    const out = { role: ACAD.role, nav: __vis('#nav-bank'), up: __vis('#cb-bank-up'), down: __vis('#cb-bank-down') };
    const sub = Object.keys(CURRICULUM)[0], ch = Object.keys(CURRICULUM[sub])[0], now = Date.now();
    out.sub = sub; out.ch = ch;
    const mk = async o => { const s = await saveProblem({ choices: [], answer: '3', solution: '비밀 해설', subject: sub, chapter: ch, grade: '고1', difficulty: 3, tags: [], reviewed: true, images: [], createdAt: now, updatedAt: now, ...o }); state.problems.push(lightenProblem(s)); };
    await mk({ id: 'a1', question: '이차방정식 x^2-5x+6=0 의 두 근의 합은?', images: [PNG], createdAt: now + 3 });
    await mk({ id: 'a2', question: '이차함수의 꼭짓점을 구하시오.', createdAt: now + 2, difficulty: 4 });
    await mk({ id: 'a3', question: '<img src=x onerror=window.__pwned++> 집합 문제', srcName: '"><img src=x onerror=window.__pwned++>', srcType: '<b>x</b>', subject: '없는과목', chapter: '', createdAt: now + 1 });
    await __flush();
    state.cart = ['a1', 'a2', 'a3']; persistCart();
    await bankPublishSel();
    const la = state.problems.find(p => p.id === 'a1');
    out.bankAt = state.problems.filter(p => p.bankAt).length; out.a1At = la.bankAt;
    out.queueAfter = SB.queue.size;                          // bankAt 표시만으로 개인 동기화가 다시 일어나지 않음
    go('db'); out.badge = [...document.querySelectorAll('#view-db .tag.bank')].map(t => t.textContent).join('|');
    state.cart = []; persistCart();
    return out;
  }, PNG);
  check('원장: 역할 admin · 메뉴/올리기/내리기 단추 보임', a.role === 'admin' && a.nav && a.up && a.down, JSON.stringify(a));
  const b1 = srv.T.bank_problems.get('a1');
  check('원장: 3개 올림 · 목록용 meta 에 그림·해설 없음 · 검색 칸·과목 칸 자동', srv.T.bank_problems.size === 3 && b1 && !b1.meta.images && !b1.meta.solution && b1.meta.imgN === 1 && b1.subject === a.sub && /두 근의 합/.test(b1.search) && /비밀 해설/.test(b1.search) && b1.data.images.length === 1 && !('bankAt' in b1.data), JSON.stringify(b1 && { m: Object.keys(b1.meta), s: b1.subject }));
  check('원장: 내 문제에 🏫 학원 공개 표시 · 개인 동기화 다시 안 함', a.bankAt === 3 && a.queueAfter === 0 && a.badge.split('|').filter(x => x === '🏫 학원 공개').length === 3, JSON.stringify(a));
  check('원장 개인 문제는 problems 표에(그대로)', [...srv.T.problems.values()].filter(r => r.user_id === 'u-boss@a.kr').length === 3);

  // ── 2) 선생님: 로그인 → 검색 → 담기
  const t1 = await device('선생님');
  const b = await t1.evaluate(async ({ sub }) => {
    await __login('t1@a.kr');
    const out = { role: ACAD.role, nav: __vis('#nav-bank'), up: __vis('#cb-bank-up') };
    go('bank'); await new Promise(r => setTimeout(r, 300));
    const cards = () => [...document.querySelectorAll('#bank-list .bcard')].map(c => c.dataset.bid);
    out.all = cards().join(); out.count = $('#bank-count').textContent;
    for(let i = 0; i < 30; i++){ const im = document.querySelector('#bank-list img[data-bimg="a1"]'); if(im && im.src.startsWith('data:image/png')) break; await new Promise(r => setTimeout(r, 50)); }
    out.img = (document.querySelector('#bank-list img[data-bimg="a1"]') || {}).src || '';
    $('#bank-q').value = '이차 근의'; await bankSearch(1); out.q1 = cards().join();
    $('#bank-q').value = '이차'; await bankSearch(1); out.q2 = cards().join();
    $('#bank-q').value = '100%'; await bankSearch(1); out.q3 = cards().join();
    $('#bank-q').value = ''; $('#bank-subject').value = sub; bankFillChapters(); await bankSearch(1); out.s1 = cards().join();
    $('#bank-subject').value = ''; bankFillChapters(); $('#bank-diff').value = '4'; await bankSearch(1); out.d4 = cards().join();
    $('#bank-diff').value = ''; await bankSearch(1);
    // 담기
    document.querySelector('#bank-list .bcard[data-bid="a1"] button').click();
    for(let i = 0; i < 40 && !state.problems.some(p => p.id === 'a1'); i++) await new Promise(r => setTimeout(r, 50));
    await bankPick(['a3'], true);
    const p1 = state.problems.find(p => p.id === 'a1'), full = await DB.get('problems', 'a1');
    out.local = state.problems.filter(p => p.bank).map(p => p.id).sort().join();
    out.a1 = { bank: p1.bank, upd: p1.bankUpd > 0, imgs: full.images.length, sol: full.solution };
    out.cart = state.cart.join();
    out.badge = document.querySelector('#bank-list .bcard[data-bid="a1"] .tag.bank')?.textContent;
    await new Promise(r => setTimeout(r, 1500)); await __flush();
    out.queue = SB.queue.size;
    go('db'); out.dbBadge = [...document.querySelectorAll('#view-db .tag.bank')].map(t => t.textContent).join('|');
    out.ownerFilter = __vis('#filter-owner');
    return out;
  }, { sub: a.sub });
  check('선생님: 역할 member · 메뉴 보임 · 올리기 단추 숨김', b.role === 'member' && b.nav && !b.up, JSON.stringify(b));
  check('선생님: 학원 문제 목록(최근 것 먼저) · 개수', b.all === 'a1,a2,a3' && /학원 문제 3개/.test(b.count), b.all + ' / ' + b.count);
  check('선생님: 그림은 서버에서 카드별로 받아 보임', b.img.startsWith('data:image/png'), b.img.slice(0, 30));
  check('선생님: 낱말 검색(모두 포함) · % 는 글자 그대로 · 과목·난이도 필터', b.q1 === 'a1' && b.q2 === 'a1,a2' && b.q3 === '' && b.s1 === 'a1,a2' && b.d4 === 'a2', [b.q1, b.q2, b.q3, b.s1, b.d4].join(' | '));
  check('선생님: ⭐ 담기 → 이 기기에 전체 사본(그림·해설 포함) · 🧺 학습지에도', b.local === 'a1,a3' && b.a1.bank && b.a1.upd && b.a1.imgs === 1 && b.a1.sol === '비밀 해설' && b.cart === 'a3' && b.badge === '⭐ 내 DB에 있음', JSON.stringify(b));
  const picks = [...srv.T.bank_picks.values()].filter(r => r.user_id === 'u-t1@a.kr').map(r => r.bank_id).sort().join();
  check('선생님: 담기 목록은 서버 bank_picks(번호만)', picks === 'a1,a3', picks);
  check('선생님: 학원 사본은 내 개인 동기화(problems 표)에 올라가지 않음', b.queue === 0 && ![...srv.T.problems.values()].some(r => r.user_id === 'u-t1@a.kr'), b.queue);
  check('선생님: 문제 검색·작업에 🏫 학원 표시 · 출처 필터 보임', b.dbBadge === '🏫 학원|🏫 학원' && b.ownerFilter, b.dbBadge);

  // ── 3) 선생님: 고치기 막힘 → 복사해서 고치기
  const c = await t1.evaluate(async () => {
    const out = {};
    openDetail('a1'); await new Promise(r => setTimeout(r, 150));
    out.note = !!document.querySelector('#modal-body .bank-note'); out.saveBtn = [...document.querySelectorAll('#modal-body button')].some(x => x.textContent.trim() === '수정 저장');
    const before = (await DB.get('problems', 'a1')).question;
    await saveDetail('a1'); out.blocked = __toasts.some(t => /원장님만 고칠 수/.test(t)) && (await DB.get('problems', 'a1')).question === before;
    await bankCopyToMine('a1');
    const cp = state.problems.find(p => p.copiedFrom === 'a1');
    out.copy = cp && { id: cp.id !== 'a1', bank: !!cp.bank, imgN: cp.imgN, q: /두 근의 합/.test(cp.question) };
    out.copyId = cp && cp.id;
    out.modalSave = [...document.querySelectorAll('#modal-body button')].some(x => x.textContent.trim() === '수정 저장');
    closeModal(); await new Promise(r => setTimeout(r, 1300)); await __flush();
    // 출처 필터
    go('db'); $('#filter-owner').value = 'bank'; renderDB(); out.fBank = problemsFiltered().map(p => p.id).sort().join();
    $('#filter-owner').value = 'mine'; renderDB(); out.fMine = problemsFiltered().map(p => p.id).join();
    $('#filter-owner').value = ''; renderDB();
    // 은행에 직접 쓰기 시도
    const cl = await sbLoad(); const { error } = await cl.from('bank_problems').upsert([{ id: 'a1', data: { question: '해킹' }, updated_at: Date.now(), deleted: false }]);
    out.write = !!error;
    return out;
  });
  check('선생님: 담은 문제 열면 안내 띠 · [수정 저장] 대신 [복사해서 고치기]', c.note && !c.saveBtn, JSON.stringify(c));
  check('선생님: 담은 문제 저장 시도 → 막힘(원본 그대로)', c.blocked);
  check('선생님: 내 문제로 복사 → 새 id · 학원 표시 없음 · 그림 유지 · 바로 고칠 수 있음', c.copy && c.copy.id && !c.copy.bank && c.copy.imgN === 1 && c.copy.q && c.modalSave, JSON.stringify(c.copy));
  check('선생님: 복사본은 내 계정(problems 표)으로 동기화', srv.T.problems.has('u-t1@a.kr|' + c.copyId));
  check('출처 필터: 학원 문제만 / 내 문제만', c.fBank === 'a1,a3' && c.fMine === c.copyId, c.fBank + ' / ' + c.fMine);
  check('선생님은 학원 은행에 직접 못 씀(서버 규칙)', c.write && !/해킹/.test(JSON.stringify(srv.T.bank_problems.get('a1').data)));

  // ── 4) 원장: a1 고치기 → 자동 다시 올림 · a2 내리기
  const upd0 = srv.T.bank_problems.get('a1').updated_at;
  const d = await boss.evaluate(async () => {
    const rec = await DB.get('problems', 'a1'); rec.question = '고친 문제: 두 근의 곱은?'; rec.updatedAt = Date.now() + 5;
    const s = await saveProblem(rec); Object.assign(state.problems.find(p => p.id === 'a1'), lightenProblem(s));
    await new Promise(r => setTimeout(r, 50)); await __flush();
    const out = { at: state.problems.find(p => p.id === 'a1').bankAt >= rec.updatedAt };
    await bankUnpublishOne('a2');
    out.a2At = state.problems.find(p => p.id === 'a2').bankAt; out.a2Still = state.problems.some(p => p.id === 'a2');
    return out;
  });
  const ba1 = srv.T.bank_problems.get('a1'), ba2 = srv.T.bank_problems.get('a2');
  check('원장: 올린 문제를 고치면 학원 은행에도 자동 반영', ba1.updated_at > upd0 && /두 근의 곱/.test(ba1.data.question) && d.at, JSON.stringify(d));
  check('원장: 내리기 → 은행에서 지움(글·그림 비움) · 내 문제는 그대로(공개 표시만 뺌)', ba2.deleted && !ba2.data.question && !d.a2At && d.a2Still, JSON.stringify(d));

  // ── 5) 선생님: 다시 로그인(역할 확인) → 바뀐 원본 받기 · 내린 것 빼기
  srv.T.bank_picks.set('u-t1@a.kr|a2', { user_id: 'u-t1@a.kr', bank_id: 'a2', added_at: 1 });   // 다른 기기에서 a2 를 담아 둔 상태
  const e = await t1.evaluate(async () => {
    state.cart.push('a1'); persistCart();
    await acadLoadRole();
    const out = { q: (await DB.get('problems', 'a1')).question, has2: state.problems.some(p => p.id === 'a2'), ids: state.problems.filter(p => p.bank).map(p => p.id).sort().join() };
    // 내 DB 에서 빼기 → 담기 취소
    await removeProblem('a3'); await new Promise(r => setTimeout(r, 100));
    out.after = state.problems.filter(p => p.bank).map(p => p.id).join(); out.queue = [...SB.queue.keys()].join();
    return out;
  });
  const picks2 = [...srv.T.bank_picks.values()].filter(r => r.user_id === 'u-t1@a.kr').map(r => r.bank_id).sort().join();
  check('선생님: 다시 확인할 때 바뀐 원본을 새로 받음', /두 근의 곱/.test(e.q), e.q);
  check('선생님: 내려간 문제는 받지 않고 담기 목록에서도 지움', !e.has2 && e.ids === 'a1,a3', JSON.stringify(e));
  check('선생님: 학원 문제를 내 DB에서 빼면 담기 취소(개인 동기화 삭제 없음)', e.after === 'a1' && picks2 === 'a1' && !/a3/.test(e.queue), picks2 + ' / ' + e.queue);

  // ── 6) 외부인: 메뉴·검색·담기 모두 안 됨
  const x = await device('외부인');
  const f = await x.evaluate(async () => {
    await __login('nobody@b.kr');
    const out = { role: ACAD.role, nav: __vis('#nav-bank') };
    go('bank'); out.msg = $('#bank-intro').textContent; out.join = !!$('#join-name'); out.tools = __vis('#bank-tools'); out.cards = document.querySelectorAll('#bank-list .bcard').length;
    out.pick = await bankPick(['a1']);
    const cl = await sbLoad(); const { data } = await cl.from('bank_problems').select('id'); out.rows = (data || []).length;
    out.local = state.problems.length;
    return out;
  });
  check('외부인: 역할 없음 · 메뉴는 가입 신청용으로만 · 검색 도구 숨김 · 가입 신청서 · 0줄 · 담기 안 됨', f.role === '' && f.nav && !f.tools && f.join && /원장님이 승인한 학원 선생님만/.test(f.msg) && f.cards === 0 && f.pick === 0 && f.rows === 0 && f.local === 0, JSON.stringify(f));

  // ── 7) 팀에서 빠짐 → 사본 지움 / 다시 넣으면 받음 / 로그아웃 → 사본 지움(복사본은 그대로)
  srv.members.delete('t1@a.kr');
  const g = await t1.evaluate(async () => {
    await acadLoadRole(); const out = { role: ACAD.role, bank: state.problems.filter(p => p.bank).length, mine: state.problems.filter(p => !p.bank).length, nav: __vis('#nav-bank') };
    return out;
  });
  check('팀에서 빠진 선생님: 역할 없음(메뉴는 가입 신청용) · 학원 사본 지움 · 내 문제는 그대로', g.role === '' && g.bank === 0 && g.mine === 1 && g.nav, JSON.stringify(g));
  srv.members.add('t1@a.kr');
  const h = await t1.evaluate(async () => {
    await acadLoadRole(); const out = { back: state.problems.filter(p => p.bank).map(p => p.id).join() };
    await sbLogout(); out.after = state.problems.filter(p => p.bank).length; out.mine = state.problems.length; out.nav = __vis('#nav-bank');
    go('bank'); out.msg = $('#bank-intro').textContent;
    return out;
  });
  check('다시 팀에 넣으면 담아 둔 문제를 다시 받음', h.back === 'a1', h.back);
  check('로그아웃: 학원 사본 지움 · 메뉴 숨김 · 로그인 안내', h.after === 0 && h.mine === 1 && !h.nav && /로그인한 학원 선생님/.test(h.msg), JSON.stringify(h));

  // ── 8) 원장 화면의 은행 목록(악성 글자) · 실행 없음
  const k = await boss.evaluate(async () => {
    go('bank'); await new Promise(r => setTimeout(r, 300));
    const out = { cards: [...document.querySelectorAll('#bank-list .bcard')].map(c => c.dataset.bid).join(), mineTag: document.querySelector('#bank-list .bcard[data-bid="a1"] .tag.bank')?.textContent,
      unpub: [...document.querySelectorAll('#bank-list .bcard[data-bid="a1"] button')].some(x => x.textContent === '내리기') };
    out.pwned = window.__pwned; return out;
  });
  const pw = await t1.evaluate(() => window.__pwned) + await x.evaluate(() => window.__pwned);
  check('원장 은행 화면: 내린 것 빠짐 · 원장님 문제 표시 · 내리기 단추', k.cards === 'a1,a3' && k.mineTag === '원장님 문제' && k.unpub, JSON.stringify(k));
  check('스크립트 실행 없음 · 페이지 오류 없음', k.pwned + pw === 0 && errors.length === 0, (k.pwned + pw) + ' ' + errors.join(' / '));

  await browser.close(); server.close();
  console.log(fails ? `\n${fails}개 실패` : '\n전체 통과'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
