// smoke93: 수학 랩 🔑 로그인 첫 화면 · 옆 메뉴 계정 칸 (가짜 서버 fixtures/sb-academy-stub.js)
//   · 처음 열면 로그인 첫 화면 → 이메일 + 비밀번호 [로그인](실제 마우스·Enter) → 닫힘 · 옆 메뉴에 이메일·역할(학원 선생님/원장님/개인 계정)
//   · 로그아웃 → 다시 첫 화면 · [로그인 없이 이 기기에서만 쓰기] → 다시 열어도 안 물음 · 옆 메뉴 [🔑 로그인]으로 다시 열기
//   · 처음/비밀번호 잊음: [📧 메일 받기] → 숫자 칸 → 숫자로 로그인 → [비밀번호 만들기] 단계 → 만들면 닫힘
//   · 메일 링크(#access_token)로 들어오면 [비밀번호 만들기] 단계 · [백업·데이터]의 기존 로그인 칸도 그대로 동작
//   · 자동화 브라우저에선 기본으로 안 뜸(다른 테스트·자동 등록 보호) · 휴대폰 폭 넘침 없음 · 이메일 속 악성 글자 실행 없음
const { serveRepo, getChromium } = require('../tools/_common.js');
const { academyServer, academyClientStub } = require('./fixtures/sb-academy-stub.js');
let fails = 0;
const check = (n, ok, x) => { console.log((ok ? 'PASS' : 'FAIL'), n, x !== undefined ? ('— ' + x) : ''); if (!ok) fails++; };
(async () => {
  const srv = academyServer({ admins: ['boss@a.kr'], members: ['t1@a.kr'] });
  const { server, port } = await serveRepo();
  const browser = await getChromium().launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'] });
  const errors = [];
  const URL = `http://127.0.0.1:${port}/lab/`;
  async function device(label, opt){
    const ctx = await browser.newContext(opt || {});
    await ctx.exposeFunction('__sbCall', srv.call);
    await ctx.addInitScript(academyClientStub);
    await ctx.addInitScript(() => { window.__pwned = 0; });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(label + ': ' + e.message));
    page.on('dialog', d => d.accept());
    await page.route('**/*', r => /^https?:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort());
    return page;
  }
  const ready = p => p.waitForFunction(() => typeof loginGateInit === 'function' && typeof state !== 'undefined' && window.__settingsReady);
  const gateOn = p => p.evaluate(() => getComputedStyle($('#login-gate')).display !== 'none');
  const acct = p => p.evaluate(() => $('#sb-acct').innerText.replace(/\s+/g, ' ').trim());
  const settle = p => p.waitForTimeout(250);

  // 0) 자동화 브라우저 기본: 안 뜸
  const p0 = await device('기본');
  await p0.goto(URL); await ready(p0); await settle(p0);
  check('자동화 브라우저에선 기본으로 첫 화면 안 뜸(다른 테스트 보호)', !(await gateOn(p0)));

  // 1) 처음 열기 → 첫 화면 → 비밀번호 로그인(실제 클릭·입력)
  const p = await device('선생님');
  await p.addInitScript(() => { try{ localStorage.setItem('sp-lab-gate', '1'); }catch(e){} });
  await p.goto(URL); await ready(p); await settle(p);
  const g1 = await gateOn(p), a1 = await acct(p);
  const focused = await p.evaluate(() => document.activeElement && document.activeElement.id);
  check('처음 열면 로그인 첫 화면 · 이메일 칸에 커서 · 옆 메뉴에 [🔑 로그인]', g1 && focused === 'g-email' && /🔑 로그인/.test(a1), focused + ' / ' + a1);
  await p.click('#g-login'); await settle(p);
  check('이메일 없이 [로그인] → 안내만, 첫 화면 그대로', await gateOn(p));
  await p.fill('#g-email', 't1@a.kr'); await p.fill('#g-pw-login', 'pw12345678'); await p.press('#g-pw-login', 'Enter');
  await p.waitForFunction(() => SB.user && ACAD.role === 'member', null, { timeout: 5000 }); await settle(p);
  const a2 = await acct(p);
  check('비밀번호 로그인 → 첫 화면 닫힘 · 옆 메뉴에 이메일·🏫 학원 선생님 · 학원 메뉴', !(await gateOn(p)) && /t1@a\.kr/.test(a2) && /학원 선생님/.test(a2) && await p.evaluate(() => $('#nav-bank').style.display !== 'none'), a2);
  check('비밀번호 칸은 비움', await p.evaluate(() => $('#g-pw-login').value === ''));

  // 2) 로그아웃 → 다시 첫 화면
  await p.click('#sb-acct button:has-text("로그아웃")'); await p.click('#ask-btns button:has-text("남겨 두기")'); await settle(p);
  check('옆 메뉴 [로그아웃] → [남겨 두기] → 다시 첫 화면 · 메뉴 [🔑 로그인]', await gateOn(p) && /🔑 로그인/.test(await acct(p)) && await p.evaluate(() => !SB.user));

  // 3) 로그인 없이 쓰기 → 다시 열어도 안 물음 → 옆 메뉴로 다시 열기
  await p.click('#lg-skip'); await settle(p);
  const sk = !(await gateOn(p));
  await p.reload(); await ready(p); await settle(p);
  const sk2 = !(await gateOn(p));
  await p.click('#sb-acct button:has-text("로그인")'); await settle(p);
  check('[로그인 없이 이 기기에서만 쓰기] → 닫힘 · 다시 열어도 안 물음 · 옆 메뉴 [🔑 로그인]으로 다시 열림', sk && sk2 && await gateOn(p), [sk, sk2].join());

  // 4) 처음·비밀번호 잊음: 메일 → 숫자 → 비밀번호 만들기
  await p.fill('#g-email', 'boss@a.kr');
  await p.click('#lg-step-pw button:has-text("메일 받기")'); await settle(p);
  const mail = await p.evaluate(() => ({ st: $('#g-status').textContent, code: $('#g-code-row').style.display }));
  check('[📧 메일 받기] → 안내 문구 · 숫자 칸 보임', /메일을 보냈습니다/.test(mail.st) && mail.code === 'flex', JSON.stringify(mail));
  await p.fill('#g-code', '123456'); await p.click('#g-code-row button'); await p.waitForFunction(() => SB.user, null, { timeout: 5000 }); await settle(p);
  const sp = await p.evaluate(() => ({ on: getComputedStyle($('#login-gate')).display !== 'none', pw: $('#lg-step-pw').style.display, set: $('#lg-step-setpw').style.display, skip: $('#lg-skip').style.display, f: document.activeElement.id }));
  check('숫자로 로그인 → [비밀번호 만들기] 단계(로그인 칸·건너뛰기 숨김)', sp.on && sp.pw === 'none' && sp.set === '' && sp.skip === 'none' && sp.f === 'g-pw', JSON.stringify(sp));
  await p.fill('#g-pw', 'short'); await p.click('#lg-step-setpw .lg-main'); await settle(p);
  const short = await gateOn(p);
  await p.fill('#g-pw', 'longpassword1'); await p.press('#g-pw', 'Enter'); await settle(p);
  const a4 = await acct(p);
  check('8자 미만은 거절 · 만들면 닫힘 · 원장님 표시', short && !(await gateOn(p)) && await p.evaluate(() => window.__pwSet === 1) && /원장님/.test(a4), a4);

  // 5) 메일 링크(#access_token)로 들어옴 → 비밀번호 만들기 단계 / [나중에 하기]
  await p.goto('about:blank'); await p.goto(URL + '#access_token=abc&type=magiclink'); await ready(p); await p.waitForFunction(() => SB.user); await settle(p);
  const ln = await p.evaluate(() => ({ on: getComputedStyle($('#login-gate')).display !== 'none', set: $('#lg-step-setpw').style.display }));
  await p.click('#lg-step-setpw .lg-skip'); await settle(p);
  check('메일 링크로 들어오면 [비밀번호 만들기] 단계 · [나중에 하기]로 닫힘', ln.on && ln.set === '' && !(await gateOn(p)), JSON.stringify(ln));

  // 6) [백업·데이터]의 기존 로그인 칸
  const q = await device('기존 칸');
  await q.addInitScript(() => localStorage.setItem('sp-lab-local', '1'));
  await q.goto(URL); await ready(q); await settle(q);
  await q.evaluate(() => go('data'));
  await q.fill('#sb-email', 'nobody@b.kr'); await q.fill('#sb-pw-login', 'x'); await q.click('#cloud-login button:has-text("비밀번호로 로그인")');
  await q.waitForFunction(() => SB.user, null, { timeout: 5000 }); await settle(q);
  const a6 = await acct(q);
  check('[백업·데이터]의 로그인 칸도 그대로 · 팀원 아니면 개인 계정', /nobody@b\.kr/.test(a6) && /개인 계정/.test(a6) && await q.evaluate(() => $('#sb-status').textContent.includes('로그인했습니다')), a6);

  // 7) 악성 이메일 · 휴대폰 폭
  const m = await device('휴대폰', { viewport: { width: 390, height: 780 } });
  await m.addInitScript(() => { try{ localStorage.setItem('sp-lab-gate', '1'); }catch(e){} });
  await m.goto(URL); await ready(m); await settle(m);
  const mob = await m.evaluate(() => { const c = $('#login-gate .lg-card').getBoundingClientRect(); return { w: Math.round(c.width), l: Math.round(c.left), sw: document.documentElement.scrollWidth, on: getComputedStyle($('#login-gate')).display !== 'none' }; });
  check('휴대폰 폭: 첫 화면 카드가 화면 안 · 가로 넘침 없음', mob.on && mob.l >= 12 && mob.l + mob.w <= 378 && mob.sw <= 390, JSON.stringify(mob));
  await m.fill('#g-email', 'x"><img/src=x/onerror=window.__pwned++>@b.kr'); await m.fill('#g-pw-login', 'x'); await m.click('#g-login');
  await m.waitForFunction(() => SB.user, null, { timeout: 5000 }); await settle(m);
  const pw = await m.evaluate(() => ({ p: window.__pwned, img: !!document.querySelector('#sb-acct img') }));
  check('이메일 속 악성 글자: 글자로만 보임 · 실행 없음', pw.p === 0 && !pw.img && (await p.evaluate(() => window.__pwned)) === 0, JSON.stringify(pw));
  check('페이지 오류 없음', errors.length === 0, errors.join(' / '));

  await browser.close(); server.close();
  console.log(fails ? `\n${fails}개 실패` : '\n전체 통과'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
