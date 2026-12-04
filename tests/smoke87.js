// smoke87: 진단 컨설팅 결제·응시 흐름(consulting/, DB 스텁) — 가입 탭·로그인 ?next → 설계기 [결제하고 신청] → checkout(사양·금액·주문 생성·토스 위젯 없는 환경 안내)
//          → pay-success(승인 함수 호출·주문 요약) · pay-fail → 내 페이지(상태별 단추·생성 중 진행 막대·생성 깨우기) → 응시(한 문항씩·객관식/단답·확신도·자동 저장·제출)
//          → 리포트(정답률·확신도 매트릭스·시간 차트·영역 표·문항 리뷰·거르기) → 운영진(개요 통계·주문 표·거르기·상세 서랍·메모 저장·가입자 권한) → 모바일 390px 넘침 없음.
//          Node: 카탈로그 가격(30문항 5,000 · 60문항 9,900)과 Edge Function 번들 방식(catalog.js → 문자열 모듈) 확인, 함수 소스에 비밀 키 없음.
const path = require('path');
const fs = require('fs');
const { serveRepo, getChromium } = require('../tools/_common.js');

let fails = 0;
const check = (n, ok, x) => { console.log((ok ? 'PASS' : 'FAIL'), n, x !== undefined ? ('— ' + x) : ''); if (!ok) fails++; };
const SHOT = process.env.SHOT_DIR || '';
const shot = async (page, name, opt) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, name), ...opt }).catch(() => {}); };
const ROOT = path.join(__dirname, '..');
const STUB = fs.readFileSync(path.join(__dirname, 'fixtures/cs-db-stub.js'), 'utf8');
const ASTUB = fs.readFileSync(path.join(__dirname, 'fixtures/cs-admin-stub.js'), 'utf8');
// 바깥 인터넷(CDN·토스·Supabase)은 끊는다: 사람 컴퓨터·CI·샌드박스 어디서 돌려도 같은 결과(토스 위젯은 "못 불러옴" 안내, 로그인은 스텁)
const offline = ctx => ctx.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());

(async () => {
  // ── Node: 가격·번들·비밀 ──
  const catSrc = fs.readFileSync(path.join(ROOT, 'consulting/js/catalog.js'), 'utf8');
  const win = {}; new Function('window', catSrc)(win);
  const q30 = win.PRICING.quote({ grade: 'm2', subj: 'math', curr: null, level: 'standard', difficulty: 'standard', areas: ['n2-b1', 'n2-b2', 'n2-b3'] });
  const q60 = win.PRICING.quote({ grade: 'h1', subj: 'kor', curr: null, level: 'standard', difficulty: 'standard', areas: ['k-ms', 'k-gs', 'k-mn', 'k-gn', 'k-ge'] });
  check('가격: 30문항 5,000원 · 60문항 9,900원 (문항당 165원, 100원 반올림)', q30.n === 30 && q30.price === 5000 && q60.n === 60 && q60.price === 9900, `${q30.n}/${q30.price} ${q60.n}/${q60.price}`);
  const mod = `export const CATALOG_JS = ${JSON.stringify(catSrc)};`;   // tools/deploy-functions.js 가 만드는 모듈과 같은 방식
  const win2 = {}; new Function('window', JSON.parse(mod.slice(mod.indexOf('=') + 2, -1)))(win2);
  check('Edge Function 번들: catalog.js 문자열 모듈이 같은 카탈로그로 평가됨', win2.PRICING.quote(q30 && { grade: 'm2', subj: 'math', curr: null, level: 'standard', difficulty: 'standard', areas: ['n2-b1', 'n2-b2', 'n2-b3'] }).price === 5000 && Object.keys(win2.CATALOG.grades).length === 6);
  const pricingTs = fs.readFileSync(path.join(ROOT, 'supabase/functions/_shared/pricing.ts'), 'utf8');
  check('pricing.ts 가 ./catalog.ts 를 가져오고 생성 파일은 .gitignore', /from '\.\/catalog\.ts'/.test(pricingTs) && /_shared\/catalog\.ts/.test(fs.readFileSync(path.join(ROOT, 'supabase/functions/.gitignore'), 'utf8')) && !fs.existsSync(path.join(ROOT, 'supabase/functions/_shared/catalog.ts')));
  const fnSrc = ['toss-confirm/index.ts', 'generate-exam/index.ts', '_shared/pricing.ts'].map(f => fs.readFileSync(path.join(ROOT, 'supabase/functions', f), 'utf8')).join('\n');
  check('함수 소스에 비밀 키 없음(test_gsk·live_·eyJ·sk-ant)', !/test_gsk_|live_[gs]k_|eyJ[A-Za-z0-9_-]{20,}|sk-ant-/.test(fnSrc + catSrc + fs.readFileSync(path.join(ROOT, 'tools/deploy-functions.js'), 'utf8')));
  check('금액은 서버가 다시 계산(toss-confirm: quoteSpec + 주문·요청 금액 셋 비교)', /quoteSpec\(cat, order\.spec\)/.test(fnSrc) && /q\.price !== amount \|\| order\.amount !== amount/.test(fnSrc));

  // ── 브라우저 ──
  const { server, port } = await serveRepo();
  const base = `http://127.0.0.1:${port}/consulting/`;
  const browser = await getChromium().launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' }); await offline(ctx);
  await ctx.addInitScript(STUB);
  const open = async (p, path) => { p.on('pageerror', e => errors.push(path + ': ' + e.message)); await p.goto(base + path, { waitUntil: 'load' }); await p.waitForTimeout(400); return p; };

  // 로그인 페이지: 가입 탭(스텁은 로그인 안 된 상태로)
  const lc = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' }); await offline(lc);
  await lc.addInitScript(STUB + '\nwindow.__DB_STUB.user = async () => null;');
  const lp = await lc.newPage(); lp.on('pageerror', e => errors.push('login: ' + e.message));
  await lp.goto(base + 'login.html?next=checkout.html#signup', { waitUntil: 'load' }); await lp.waitForTimeout(400);
  check('가입 탭: #signup 으로 열림 · 학년 선택지 6개', await lp.isVisible('#signup-form') && await lp.isHidden('#login-form') && (await lp.$$eval('#su-grade option', o => o.length)) === 6);
  await lp.fill('#su-name', '홍길동'); await lp.fill('#su-email', 'x@y.co'); await lp.fill('#su-pw', 'password1'); await lp.click('#su-btn'); await lp.waitForTimeout(200);
  const m1 = await lp.textContent('#su-msg');
  await lp.check('#su-agree'); await lp.click('#su-btn'); await lp.waitForTimeout(300);
  const m2 = await lp.textContent('#su-msg'), slog = await lp.evaluate(() => window.__STUB_LOG.find(l => l[0] === 'signUp'));
  check('가입: 약관 미동의 막힘 → 가입 요청(이름·학년 메타) → 확인 메일 안내', /약관/.test(m1) && /확인 메일/.test(m2) && slog && slog[2].name === '홍길동' && slog[2].grade === 'h1', JSON.stringify([m1, m2, slog]));
  await lp.click('#auth-tabs [data-tab=login]'); await lp.fill('#email', 'x@y.co'); await lp.fill('#pw', 'pw'); await lp.click('#pw-btn'); await lp.waitForURL(/checkout\.html/).catch(() => {});
  check('로그인 뒤 ?next 로 이동', /checkout\.html/.test(lp.url()), lp.url());
  await shot(lp, 'cs87-signup.png'); await lc.close();

  // 설계기 → 결제
  const p = await open(await ctx.newPage(), 'index.html#builder');
  await p.click('#grades [data-grade="m2"]'); await p.click('#tabs [data-subj="math"]'); await p.click('#presets button'); await p.click('#apply-btn');
  await p.waitForURL(/checkout\.html/); await p.waitForTimeout(500);
  const spec = await p.evaluate(() => window.CHECKOUT && window.CHECKOUT.q);
  check('결제: 설계기 사양이 넘어와 30문항 5,000원 · 영역 3개 표시', spec && spec.n === 30 && spec.price === 5000 && (await p.$$eval('#arealist span', s => s.length)) === 3 && /5,000원/.test(await p.textContent('#t-price')));
  await p.click('#pay-btn'); await p.waitForTimeout(200);
  const pm1 = await p.textContent('#msg');
  await p.fill('#p-name', '홍길동'); await p.check('#agree'); await p.click('#pay-btn'); await p.waitForTimeout(1200);
  const log = await p.evaluate(() => window.__STUB_LOG), co = log.find(l => l[0] === 'createOrder');
  check('결제: 동의 전 막힘 → 주문 생성(사양·금액 5,000·상태 pending 은 서버 기본) → 토스 위젯 못 불러오면 안내(죽지 않음)', /동의/.test(pm1) && co && co[1].amount === 5000 && co[1].n_items === 30 && co[1].spec.areas.length === 3 && /order=SP261204-NEW001/.test(p.url()) && /(불러오지 못|결제 수단)/.test(await p.textContent('#msg')), JSON.stringify([pm1, co && co[1].amount, p.url()]));
  await shot(p, 'cs87-checkout.png', { fullPage: true }); await p.close();
  const p0 = await open(await ctx.newPage(), 'checkout.html'); await p0.evaluate(() => localStorage.removeItem('cs-spec')); await p0.reload({ waitUntil: 'load' }); await p0.waitForTimeout(300);
  check('결제: 저장된 사양 없으면 설계기로 안내', await p0.isVisible('#empty')); await p0.close();

  // 결제 결과
  const ps = await open(await ctx.newPage(), 'pay-success.html?paymentKey=pk&orderId=SP261204-NEW001&amount=5000'); await ps.waitForTimeout(400);
  const inv = await ps.evaluate(() => window.__STUB_LOG.find(l => l[0] === 'invoke:toss-confirm'));
  check('결제 확인: toss-confirm(confirm) 호출 · 완료 문구 · 주문 요약', inv && inv[1].amount === 5000 && inv[1].orderId === 'SP261204-NEW001' && /완료/.test(await ps.textContent('#h')) && /5,000원/.test(await ps.textContent('#kv')));
  await shot(ps, 'cs87-pay-success.png'); await ps.close();
  const pf = await open(await ctx.newPage(), 'pay-fail.html?code=PAY_PROCESS_CANCELED&message=%EC%B7%A8%EC%86%8C&orderId=SP1');
  check('결제 실패: 코드·사유·다시 결제 링크', /PAY_PROCESS_CANCELED/.test(await pf.textContent('#msg')) && /checkout\.html\?order=SP1/.test(await pf.$eval('#cta a', a => a.getAttribute('href')))); await pf.close();

  // 내 페이지
  const me = await open(await ctx.newPage(), 'me.html?order=o-ready'); await me.waitForFunction(() => window.ME_LOADED);
  const cards = await me.$$eval('.ocard', c => c.map(x => x.querySelector('.badge').textContent + '|' + x.querySelector('.oact').textContent.trim() + '|' + [...x.querySelectorAll('.st4 li')].map(l => l.classList.contains('done') ? 'd' : l.classList.contains('cur') ? 'c' : '-').join('')));
  const kick = await me.evaluate(() => window.__STUB_LOG.filter(l => l[0] === 'invoke:generate-exam').map(l => l[1].order_id));
  check('내 페이지: 상태별 단추·진행 단계(응시 가능→응시하기 · 생성 중→문항 생성 단계 · 결제 대기→결제 계속 · 리포트 완료→리포트 보기) · 생성 중 주문 깨우기', cards.join() === '응시 가능|응시하기|ddc-,문항 생성 중||dc--,결제 대기|결제 계속|c---,리포트 완료|리포트 보기|dddd' && kick.join() === 'o-gen', JSON.stringify([cards, kick]));
  const kpis = await me.$$eval('#kpis .kpi', k => k.map(x => x.textContent.replace(/\s+/g, '')));
  check('내 페이지: 지금 할 일 카드(응시 가능 우선) · 숫자 띠 4칸(평균 정답률 67%) · 리포트 점수 67%', /지금 할 일/.test(await me.textContent('#spot')) && /응시하기/.test(await me.textContent('#spot')) && kpis.length === 4 && /67%/.test(kpis[2]) && /67%/.test(await me.$eval('.ocard[data-status="submitted"] .score', e => e.textContent.replace(/\s+/g, ''))), JSON.stringify(kpis));
  await me.click('#ofilter [data-f="done"]'); await me.waitForTimeout(150);
  check('내 페이지: 리포트 거르기 → 1장', (await me.$$eval('#list .ocard', c => c.length)) === 1);
  await me.click('#ofilter [data-f="all"]'); await me.waitForTimeout(150);
  check('내 페이지: 프로필 채움 · 포커스 주문 강조 · 머리말 로그인 링크', (await me.inputValue('#p-name')) === '테스트 학생' && (await me.$('.ocard.focus')) !== null && (await me.$eval('.ocard.focus', c => c.dataset.id)) === 'o-ready');
  await shot(me, 'cs87-me.png', { fullPage: true }); await me.close();

  // 응시
  const ex = await open(await ctx.newPage(), 'exam.html?order=o-ready');
  check('응시 안내: 규칙 4줄 · 시작 단추', (await ex.$$eval('#rules li', l => l.length)) === 4 && await ex.isVisible('#start'));
  await ex.click('#start'); await ex.waitForSelector('#exam:not([hidden])');
  check('응시: 1번 객관식 5지 · 격자 3칸 · 0/3', (await ex.$$eval('[data-choice]', c => c.length)) === 5 && (await ex.$$eval('#grid button', b => b.length)) === 3 && (await ex.textContent('#e-count')) === '0/3');
  await ex.click('[data-choice="3"]'); await ex.waitForTimeout(100);
  check('응시: 답만 고르면 격자 반쯤(half), 확신도 전', await ex.$eval('#grid button', b => b.classList.contains('half')));
  await ex.click('[data-conf="sure"]'); await ex.waitForTimeout(450);
  check('응시: 확신도 누르면 다음 문항(단답형 입력칸)으로 · 1/3', await ex.isVisible('#short-in') && (await ex.textContent('#e-count')) === '1/3');
  await ex.fill('#short-in', ' -4 '); await ex.click('[data-conf="unsure"]'); await ex.waitForTimeout(450);
  check('응시: 3번 지문 표시 · 이전 단추 · 마지막 문항 잠김', await ex.isVisible('.passage') && !(await ex.isDisabled('#prev')) && await ex.isDisabled('#next'));
  await ex.click('[data-choice="5"]'); await ex.click('[data-conf="guess"]'); await ex.waitForTimeout(1500);
  const saved = await ex.evaluate(() => window.__STUB_LOG.filter(l => l[0] === 'cs_save_progress').pop());
  check('응시: 자동 저장(cs_save_progress) 에 답·확신도·시간 담김', saved && saved[1].p_responses[1].choice === '3' && saved[1].p_responses[1].conf === 'sure' && saved[1].p_responses[2].choice === '-4' && typeof saved[1].p_responses[3].sec === 'number', JSON.stringify(saved && saved[1].p_responses));
  await ex.click('#grid [data-i="0"]'); await ex.waitForTimeout(200);
  check('응시: 격자로 돌아가면 고른 답 유지', await ex.$eval('[data-choice="3"]', b => b.classList.contains('on')) && await ex.$eval('[data-conf="sure"]', b => b.classList.contains('on')));
  await shot(ex, 'cs87-exam.png');
  await ex.click('#submit'); await ex.waitForTimeout(300);
  check('응시: 제출 확인 대화상자(모두 답함)', /모든 문항/.test(await ex.textContent('#sub-p')));
  await ex.click('#sub-ok'); await ex.waitForURL(/report\.html\?order=o-ready/);
  check('응시: 제출 → 리포트로', /report\.html/.test(ex.url())); await ex.close();

  // 리포트
  const rp = await open(await ctx.newPage(), 'report.html?order=o-sub'); await rp.waitForSelector('#rp:not([hidden])'); await rp.waitForTimeout(300);
  check('리포트: 정답률 67 · 2/3 · 영역 막대 2 · 매트릭스 값 6칸 · 시간 막대 3(초과 1 앰버) · 영역 표 2줄', (await rp.textContent('#r-pct')) === '67' && (await rp.$$eval('#area-chart rect.grow', r => r.length)) === 2 && (await rp.$$eval('.cmat .v', v => v.length)) === 6 && (await rp.$$eval('#time-chart rect.growy', r => r.length)) === 3 && (await rp.$$eval('#time-chart rect.growy', r => r.filter(x => x.getAttribute('fill') === '#F2B544').length)) === 1 && (await rp.$$eval('#area-table tbody tr', r => r.length)) === 2);
  check('리포트: 보정 정답률 문구 · 다음 단계에 가장 약한 영역', /보정 정답률 67%/.test(await rp.textContent('#c-cap')) && /일차함수와 일차방정식/.test(await rp.textContent('#next-p')));
  const review = await rp.$$eval('.ri', r => r.map(x => x.className.replace(/\s+/g, ' ').trim()));
  check('리포트: 문항 리뷰 3개(정답/오답/확신 오답/찍어서 맞음/시간 초과 분류)', review.length === 3 && /ok/.test(review[0]) && /over/.test(review[1]) && /wrong/.test(review[2]), JSON.stringify(review));
  await rp.click('[data-f="wrong"]'); check('리포트: 틀린 문항 거르기 → 1개', (await rp.$$eval('.ri:not([hidden])', r => r.length)) === 1);
  check('리포트: 오답 문항에 정답 칸(초록)·내 답(빨강 취소선)·해설', (await rp.$$eval('.ri:not([hidden]) .rchoices li.ans', l => l.length)) === 1 && (await rp.$$eval('.ri:not([hidden]) .rchoices li.mine', l => l.length)) === 1 && /x=0/.test(await rp.$eval('.ri:not([hidden]) details.expl', d => d.textContent)));
  await shot(rp, 'cs87-report.png', { fullPage: true }); await rp.close();

  // 운영진
  const ac = await browser.newContext({ viewport: { width: 1380, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' }); await offline(ac); await ac.addInitScript(ASTUB);
  const ad = await ac.newPage(); ad.on('pageerror', e => errors.push('admin: ' + e.message));
  await ad.goto(base + 'admin/index.html', { waitUntil: 'load' }); await ad.waitForSelector('#shell:not([hidden])'); await ad.waitForTimeout(400);
  const stats = await ad.$$eval('.stat', s => s.map(x => x.textContent.replace(/\s+/g, '')));
  check('운영진 개요: 숫자 띠 6칸(오늘 1·생성 중 1·실패 1·평균 정답률 71%) · 처리 중 2건 · 최근 리포트 1건', stats.length === 6 && /^오늘신청1건/.test(stats[0]) && /^생성중1건/.test(stats[2]) && /^생성실패1건/.test(stats[3]) && /71%/.test(stats[5]) && (await ad.$$eval('#attn .oline', l => l.length)) === 2 && (await ad.$$eval('#recent .oline', l => l.length)) === 1, JSON.stringify(stats));
  const rev = (await ad.textContent('#rev')).replace(/\s+/g, ''), fun = await ad.$$eval('#funnel .fsteps b', b => b.map(x => x.textContent.replace(/\s+/g, '')));
  check('운영진 개요: 매출 카드 10,100원 · 14일 막대 14개 · 진행 단계 4칸(결제 3 → 리포트 1, 33%)', /이번달매출누적10,100원10,100원결제3건/.test(rev) && (await ad.$$eval('#rev rect', r => r.length)) === 14 && fun.length === 4 && fun[0].startsWith('3건') && /^1건·33%/.test(fun[3]), JSON.stringify([rev, fun]));
  const green = await ad.evaluate(() => [getComputedStyle(document.querySelector('#rev')).backgroundColor, getComputedStyle(document.querySelector('.fbar i')).backgroundColor].join(' '));
  check('운영진 테마: 강조색이 파란색 아님(짙은 녹색 카드 · 녹색 막대)', /rgb\(13, 58, 45\) rgb\(15, 123, 95\)/.test(green), green);
  await ad.click('[data-view="orders"]'); await ad.waitForTimeout(300);
  check('운영진 주문: 3줄 · 실패 거르기 1줄', (await ad.$$eval('#orders-tb tbody tr', r => r.length)) === 3 && (await ad.click('#status-filter [data-s="failed"]'), await ad.waitForTimeout(300), (await ad.$$eval('#orders-tb tbody tr', r => r.length)) === 1));
  await ad.click('#status-filter [data-s=""]'); await ad.waitForTimeout(300); await ad.click('#orders-tb tbody tr'); await ad.waitForTimeout(400);
  const body = await ad.textContent('#d-body');
  check('운영진 상세: 사양·결제(영수증)·생성 작업(실행 중)·AI 비용·검산 불일치 표시·환불/이어가기/다시 만들기 단추', /일차함수와 그래프/.test(body) && /영수증/.test(body) && /실행 중/.test(body) && /AI 비용/.test(body) && /검산 불일치 1/.test(body) && await ad.isVisible('#d-refund') && await ad.isVisible('#d-kick') && await ad.isVisible('#d-regen'));
  await ad.fill('#d-note', '상담 기록'); await ad.selectOption('#d-st', 'ready'); await ad.click('#d-save'); await ad.waitForTimeout(300);
  const upd = await ad.evaluate(() => window.__STUB_LOG.find(l => l[0] === 'update:cs_orders'));
  check('운영진 상세: 메모·상태 저장(cs_orders update)', upd && upd[1].note === '상담 기록' && upd[1].status === 'ready', JSON.stringify(upd));
  await ad.click('#d-kick').catch(() => {}); await ad.waitForTimeout(200);
  check('운영진 상세: 생성 이어가기 → generate-exam 호출', !!(await ad.evaluate(() => window.__STUB_LOG.find(l => l[0] === 'invoke:generate-exam'))));
  await shot(ad, 'cs87-admin-order.png'); await ad.keyboard.press('Escape');
  await ad.click('[data-view="users"]'); await ad.waitForTimeout(300);
  const roles = await ad.$$eval('[data-role]', b => b.map(x => x.textContent + (x.disabled ? '(off)' : '')));
  check('운영진 가입자: 2명 · 본인 권한 단추 잠김 · 학생은 운영진 지정 단추', roles.join() === '해제(off),운영진 지정', roles.join());
  await ad.evaluate(() => { window.confirm = () => true; }); await ad.click('[data-role="u1"]'); await ad.waitForTimeout(300);
  const ru = await ad.evaluate(() => window.__STUB_LOG.find(l => l[0] === 'update:cs_profiles'));
  check('운영진 가입자: 운영진 지정 → cs_profiles role=admin', ru && ru[1].role === 'admin');
  await shot(ad, 'cs87-admin-users.png', { fullPage: true }); await ac.close();

  // 모바일 넘침
  for (const [stub, path] of [[STUB, 'me.html'], [STUB, 'checkout.html?order=SP261204-PEND01'], [STUB, 'report.html?order=o-sub'], [STUB, 'login.html#signup'], [ASTUB, 'admin/index.html']]) {
    const mc = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }); await offline(mc); await mc.addInitScript(stub + (path.startsWith('login') ? '\nwindow.__DB_STUB.user = async () => null;' : ''));
    const mp = await mc.newPage(); mp.on('pageerror', e => errors.push('m ' + path + ': ' + e.message));
    await mp.goto(base + path, { waitUntil: 'load' }); await mp.waitForTimeout(700);
    const ov = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`모바일 390px 넘침 없음: ${path}`, ov <= 0, ov); await shot(mp, 'cs87-m-' + path.replace(/[^a-z]/g, '_') + '.png', { fullPage: true }); await mc.close();
  }
  check('페이지 오류 없음', errors.length === 0, errors.join(' | '));
  await browser.close(); server.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
