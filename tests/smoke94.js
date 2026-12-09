// smoke94: 수학 랩 로그인 편의 (가짜 서버 fixtures/sb-academy-stub.js)
//   · 로그인 전에 이 기기에서 만든 문제·학습지 → 로그인하면 "이 기기에만 있는 문제" 창 → [내 계정에 올리기] → 계정에 올라감 · 다시 로그인하면 안 물음
//   · [나중에] → 올리지 않고 하루 동안 다시 안 물음 · 옆 메뉴 저장 상태(저장 중 → 모두 저장됨 / 연결 대기)
//   · 같은 기기에 다른 계정으로 로그인 → "다른 계정의 문제" 창(이메일 가림) → 지우고 내 문제 받기(섞이지 않음, 남의 문제 안 올라감)
//   · 로그아웃: 남겨 두기(이메일 기억) / 지우기(공용 PC: 내 문제·AI 키·이메일 지움, 계정엔 그대로) · 연결 끊기면 지우지 않음
//   · 저장 대기 중에 창 닫기 → 한 번 더 묻고 바로 올림
const { serveRepo, getChromium } = require('../tools/_common.js');
const { academyServer, academyClientStub } = require('./fixtures/sb-academy-stub.js');
let fails = 0;
const check = (n, ok, x) => { console.log((ok ? 'PASS' : 'FAIL'), n, x !== undefined ? ('— ' + x) : ''); if (!ok) fails++; };
(async () => {
  const srv = academyServer({ admins: ['boss@a.kr'], members: ['t1@a.kr', 't2@a.kr'] });
  const { server, port } = await serveRepo();
  const browser = await getChromium().launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'] });
  const errors = [];
  const ctx = await browser.newContext();
  await ctx.exposeFunction('__sbCall', srv.call);
  await ctx.addInitScript(academyClientStub);
  await ctx.addInitScript(() => { try{ localStorage.setItem('sp-lab-gate', '1'); }catch(e){} window.__pwned = 0; });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  p.on('dialog', d => d.accept());
  await p.route('**/*', r => /^https?:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort());
  await p.goto(`http://127.0.0.1:${port}/lab/`);
  await p.waitForFunction(() => typeof sbAfterLogin === 'function' && window.__settingsReady);
  await p.waitForTimeout(300);
  const rows = (t, u) => [...srv.T[t].values()].filter(r => r.user_id === 'u-' + u).map(r => r.id).sort().join();
  const ask = () => p.evaluate(() => $('#ask-bg').classList.contains('show') ? $('#ask-title').textContent + ' | ' + $('#ask-msg').textContent : '');
  const login = async (email) => {
    await p.evaluate(() => { if(getComputedStyle($('#login-gate')).display === 'none') loginGateOpen('pw'); });
    await p.fill('#g-email', email); await p.fill('#g-pw-login', 'pw'); await p.click('#g-login');
    await p.waitForFunction(() => SB.user, null, { timeout: 5000 }); await p.waitForTimeout(400);
  };
  const mk = (id, q) => p.evaluate(async ([id, q]) => { const s = await saveProblem({ id, question: q, choices: [], answer: '1', subject: '', chapter: '', difficulty: 3, tags: [], images: [], createdAt: Date.now(), updatedAt: Date.now() }); state.problems.push(lightenProblem(s)); refreshCounts(); }, [id, q]);

  // 1) 로그인 전에 만든 문제 2 + 학습지 1 → 로그인 → 올리기
  await p.click('#lg-skip'); await p.waitForTimeout(100);
  await mk('L1', '로그인 전 문제 하나'); await mk('L2', '로그인 전 문제 둘');
  await p.evaluate(async () => { const ws = { id: 'W1', title: '로그인 전 학습지', ids: ['L1'], createdAt: Date.now() }; await DB.put('worksheets', ws); state.worksheets.push(ws); });
  await login('t1@a.kr');
  const a1 = await ask();
  check('로그인 → "이 기기에만 있는 문제" 창: 문제 2 · 학습지 1 · 내 이메일', /이 기기에만 있는 문제/.test(a1) && /문제 2개/.test(a1) && /학습지 1개/.test(a1) && /t1@a\.kr/.test(a1), a1);
  await p.click('#ask-btns button:has-text("내 계정에 올리기")');
  await p.waitForFunction(() => !SB.queue.size && !SB.busy, null, { timeout: 8000 }); await p.waitForTimeout(200);
  const sync1 = await p.evaluate(() => $('#sa-sync').textContent);
  check('[내 계정에 올리기] → 문제·학습지가 계정에 · 옆 메뉴 "모두 저장됨"', rows('problems', 't1@a.kr') === 'L1,L2' && rows('worksheets', 't1@a.kr') === 'W1' && /모두 저장됨/.test(sync1), rows('problems', 't1@a.kr') + ' / ' + rows('worksheets', 't1@a.kr') + ' / ' + sync1);

  // 2) 저장 상태 한 줄 · 창 닫기 경고
  await mk('L3', '로그인 중 문제');
  const s2 = await p.evaluate(() => { const t = $('#sa-sync').textContent; const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return { t, prevented: ev.defaultPrevented }; });
  await p.waitForFunction(() => !SB.queue.size && !SB.busy, null, { timeout: 5000 });
  check('저장하면 "계정에 저장 중… 1개" · 그때 창을 닫으면 한 번 더 묻고 바로 올림', /저장 중… 1개/.test(s2.t) && s2.prevented && rows('problems', 't1@a.kr') === 'L1,L2,L3', JSON.stringify(s2));
  const s2b = await p.evaluate(() => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; });
  check('다 올라간 뒤에는 창 닫기 경고 없음', !s2b);

  // 3) 로그아웃(남겨 두기) → 이메일 기억 · 로그아웃 중에 만든 문제 → 다시 로그인 → [나중에]
  await p.click('#sb-acct button:has-text("로그아웃")'); await p.waitForTimeout(100);
  const a3 = await ask();
  await p.click('#ask-btns button:has-text("남겨 두기")'); await p.waitForTimeout(300);
  const k3 = await p.evaluate(() => ({ gate: getComputedStyle($('#login-gate')).display !== 'none', email: $('#g-email').value, n: state.problems.length }));
  check('로그아웃 창(남겨 두기/지우기/취소) → 남겨 두기: 문제 그대로 · 로그인 화면에 이메일 미리 채움', /공용 PC/.test(a3) && k3.gate && k3.email === 't1@a.kr' && k3.n === 3, JSON.stringify(k3));
  await p.click('#lg-skip'); await mk('L4', '로그아웃 중 문제');
  await login('t1@a.kr');
  const a4 = await ask();
  await p.click('#ask-btns button:has-text("나중에")'); await p.waitForTimeout(300);
  check('로그아웃 중에 만든 1개만 물음 → [나중에]면 안 올림', /문제 1개/.test(a4) && !/학습지/.test(a4) && !rows('problems', 't1@a.kr').includes('L4'), a4);
  await p.evaluate(() => sbLogout()); await login('t1@a.kr');
  check('[나중에] 뒤 하루는 다시 안 물음', !(await ask()));

  // 4) 같은 기기에 다른 계정(t2) → 다른 계정 창 → 지우고 내 문제 받기
  srv.T.problems.set('u-t2@a.kr|T2a', { user_id: 'u-t2@a.kr', id: 'T2a', data: { id: 'T2a', question: 't2 의 문제', createdAt: 1, updatedAt: 1, choices: [], tags: [], images: [] }, updated_at: 5, deleted: false });
  await p.evaluate(() => sbLogout());
  await login('t2@a.kr');
  const a5 = await ask();
  await p.click('#ask-btns button:has-text("지우고 내 문제 받기")');
  await p.waitForFunction(() => state.problems.some(x => x.id === 'T2a'), null, { timeout: 5000 }); await p.waitForTimeout(400);
  const k5 = await p.evaluate(() => ({ ids: state.problems.map(x => x.id).sort().join(), ws: state.worksheets.length, ask: $('#ask-bg').classList.contains('show') }));
  check('다른 계정으로 로그인 → 이전 계정 이메일 가려서 안내(t1***)', /다른 계정의 문제/.test(a5) && /t1\*\*\*@a\.kr/.test(a5) && !/t1@a\.kr/.test(a5), a5);
  check('지우고 내 문제 받기 → t1 문제는 사라지고 t2 문제만 · t1 문제가 t2 계정으로 안 올라감', k5.ids === 'T2a' && k5.ws === 0 && !k5.ask && rows('problems', 't2@a.kr') === 'T2a', JSON.stringify(k5) + ' / ' + rows('problems', 't2@a.kr'));
  check('t1 의 계정 자료는 그대로', rows('problems', 't1@a.kr') === 'L1,L2,L3');

  // 5) 연결 끊김 → 지우기 로그아웃 막음 · 옆 메뉴 "연결 대기"
  await p.evaluate(() => localStorage.setItem('sp-lab-apikey', 'sk-ant-api03-test'));
  srv.flags.failWrites = true;
  await mk('T2b', '연결 끊긴 동안 문제');
  await p.evaluate(async () => { clearTimeout(SB.flushTimer); await sbFlush(); });
  const off = await p.evaluate(() => $('#sa-sync').textContent);
  await p.evaluate(() => sbLogout({ wipe: true })); await p.waitForTimeout(200);
  const k6 = await p.evaluate(() => ({ user: !!SB.user, n: state.problems.length, toast: $('#toast').textContent }));
  check('연결 끊김: 옆 메뉴 "연결 대기" · 지우기 로그아웃은 막고 문제 지키기', /연결 대기/.test(off) && k6.user && k6.n === 2 && /지우지 않았습니다/.test(k6.toast), off + ' / ' + JSON.stringify(k6));

  // 6) 연결 복구 → 지우기 로그아웃(공용 PC)
  srv.flags.failWrites = false;
  await p.click('#sb-acct button:has-text("로그아웃")'); await p.waitForTimeout(100);
  await p.click('#ask-btns button:has-text("지우기")');
  await p.waitForFunction(() => !SB.user, null, { timeout: 8000 }); await p.waitForTimeout(300);
  const k7 = await p.evaluate(() => ({ n: state.problems.length, ws: state.worksheets.length, key: localStorage.getItem('sp-lab-apikey'), email: $('#g-email').value, owner: localStorage.getItem('sp-lab-owner'), gate: getComputedStyle($('#login-gate')).display !== 'none', db: 0 }));
  k7.db = await p.evaluate(async () => (await DB.getAll('problems')).length);
  check('지우기 로그아웃: 남은 것 먼저 올림 · 이 기기의 문제·AI 키·이메일 지움 · 로그인 화면', rows('problems', 't2@a.kr') === 'T2a,T2b' && k7.n === 0 && k7.db === 0 && !k7.key && k7.email === '' && !k7.owner && k7.gate, JSON.stringify(k7));
  await login('t2@a.kr');
  const k8 = await p.evaluate(() => state.problems.map(x => x.id).sort().join());
  check('다시 로그인하면 계정에서 그대로 돌아옴 · 묻는 창 없음', k8 === 'T2a,T2b' && !(await ask()), k8);
  check('페이지 오류 없음', errors.length === 0, errors.join(' / '));
  await browser.close(); server.close();
  console.log(fails ? `\n${fails}개 실패` : '\n전체 통과'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
