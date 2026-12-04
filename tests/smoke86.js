// smoke86: 진단 컨설팅 사이트(consulting/, 국어·수학) — 홈: 머리말 한 줄·히어로 CTA·설계기(정밀도 탐색/표준/정밀 → 문항·시간·오차·응시료 계산,
//          전 영역은 수능형 45/80, 과목 탭·교육과정·그룹 체크) → 신청 대화상자(폼 미연결) → 가격표·FAQ·샘플 차트 → 줄표 없음 → 모바일 390px.
//          하위 페이지(소개·측정 항목·가격·로그인·약관): 머리말·바닥글 주입, 내용 채워짐, 로그인 폼 검증 문구, 오류 없음. 화면 캡처 저장.
const path = require('path');
const { serveRepo, getChromium } = require('../tools/_common.js');

let fails = 0;
const check = (n, ok, x) => { console.log((ok ? 'PASS' : 'FAIL'), n, x !== undefined ? ('— ' + x) : ''); if (!ok) fails++; };
const SHOT = process.env.SHOT_DIR || '';
const shot = async (page, name, opt) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, name), ...opt }).catch(() => {}); };
// 바깥 인터넷(CDN·토스·Supabase)은 끊는다: 사람 컴퓨터·CI·샌드박스 어디서 돌려도 같은 결과(토스 위젯은 "못 불러옴" 안내, 로그인은 스텁)
const offline = ctx => ctx.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());

(async () => {
  const { server, port } = await serveRepo();
  const base = `http://127.0.0.1:${port}/consulting/`;
  const browser = await getChromium().launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' }); await offline(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base, { waitUntil: 'load' });

  check('제목', /스터디피크 진단 컨설팅/.test(await page.title()));
  const nav = await page.evaluate(() => {
    const h = document.querySelector('header.site').getBoundingClientRect().height;
    const ys = [...document.querySelectorAll('header.site nav a')].map(a => Math.round(a.getBoundingClientRect().top));
    return { h, oneLine: new Set(ys).size === 1, n: ys.length, login: !!document.querySelector('header .login'), footer: document.querySelectorAll('footer.site a').length };
  });
  check('머리말 ≤ 80px · 메뉴 6개 한 줄 · 로그인 · 바닥글 링크', nav.h <= 80 && nav.oneLine && nav.n === 6 && nav.login && nav.footer >= 10, JSON.stringify(nav));
  const hero = await page.evaluate(() => {
    const b = document.querySelector('.hero .btn.pri').getBoundingClientRect();
    const h1 = document.querySelector('.hero h1'); const lh = parseFloat(getComputedStyle(h1).lineHeight);
    return { ctaBottom: b.bottom, h1Lines: h1.querySelectorAll('.ln').length || Math.round(h1.getBoundingClientRect().height / lh), up: h1.classList.contains('up'), chartRects: document.querySelectorAll('#hero-chart rect').length };
  });
  check('히어로 CTA 첫 화면 안 · 제목 2줄(줄 가림 등장 완료) · 예시 차트', hero.ctaBottom < 900 && hero.h1Lines <= 2 && hero.up && hero.chartRects >= 10, JSON.stringify(hero));

  const read = () => page.evaluate(() => ({ n: +document.querySelector('#k-n').textContent, min: parseInt(document.querySelector('#k-min').textContent),
    price: parseInt(document.querySelector('#k-price').textContent.replace(/,/g, '')), chips: document.querySelectorAll('#sel span').length,
    applyOff: document.querySelector('#apply-btn').disabled, empty: !!document.querySelector('#sel .empty'), acc: document.querySelector('#acc').textContent.replace(/\s+/g, ' ') }));
  let s = await read();
  check('처음엔 빈 상태', s.n === 0 && s.applyOff && s.empty, JSON.stringify(s));
  await page.click('#presets .chip:has-text("운문만")'); s = await read();
  check('운문만(표준 12×2) → 24문항 36분 4,000원 · 오차 ±14/±10', s.n === 24 && s.min === 36 && s.price === 4000 && s.chips === 2 && /±14%p/.test(s.acc) && /±10%p/.test(s.acc) && /수준 구분/.test(s.acc), JSON.stringify(s));
  await page.click('#level [data-level="precise"]'); s = await read();
  check('정밀(20×2) → 40문항 60분 6,600원 · ±11 단독 판정', s.n === 40 && s.min === 60 && /±11%p/.test(s.acc) && /단독 판정/.test(s.acc) && s.price === 6600, JSON.stringify(s));
  await page.click('#level [data-level="explore"]'); s = await read();
  check('탐색(8×2) → 16문항 · ±18 경향', s.n === 16 && /±18%p/.test(s.acc) && /경향 파악/.test(s.acc), JSON.stringify(s));
  await page.click('#level [data-level="standard"]');
  await page.click('#presets .chip:has-text("문학만")'); s = await read();
  check('문학만 → 60문항 90분 9,900원', s.n === 60 && s.min === 90 && s.price === 9900 && s.chips === 5, JSON.stringify(s));
  await page.click('#presets .chip:has-text("국어 전 영역")'); s = await read();
  check('국어 전 영역 → 수능형 45문항 80분 7,400원', s.n === 45 && s.min === 80 && s.price === 7400 && s.chips === 14, JSON.stringify(s));
  await page.click('#groups .grp:nth-child(1) .gh input'); s = await read();
  check('그룹 체크 끄기 → 문학 5칸 빠짐(9칸, 108문항)', s.chips === 9 && s.n === 108, JSON.stringify(s));
  await page.click('#groups .grp:nth-child(1) .gh input'); s = await read();
  check('그룹 체크 켜기 → 다시 전 영역', s.chips === 14 && s.n === 45, JSON.stringify(s));

  await page.click('#tabs [data-subj="math"]');
  check('수학 탭 → 교육과정 선택 보임 · 선택 초기화', !(await page.isHidden('#curr-wrap')) && (await read()).n === 0);
  await page.click('#presets .chip:has-text("미적분Ⅰ 미분만")'); s = await read();
  check('미적분Ⅰ 미분만(표준 10) → 10문항 35분 1,700원 · ±16', s.n === 10 && s.min === 35 && s.price === 1700 && /±16%p/.test(s.acc), JSON.stringify(s));
  await page.click('#grades [data-grade="h3"]');
  check('고3 → 2015 개정 자동 선택', (await page.inputValue('#curr')) === '2015');
  const pre2015 = await page.$$eval('#presets .chip', cs => cs.map(c => c.textContent));
  check('2015 개정 추천 구성', pre2015.includes('수학Ⅱ 미분만') && pre2015.includes('수학Ⅰ 전체'), pre2015.join('|'));
  const grpNames = await page.$$eval('#groups .gh', gs => gs.map(g => g.childNodes[1].textContent.trim()));
  check('2015 개정 과목 목록', grpNames.includes('수학(상)') && grpNames.includes('미적분') && !grpNames.includes('공통수학1'), grpNames.join(','));
  await page.click('#grades [data-grade="h2"]'); await page.click('#tabs [data-subj="math"]');
  check('고2 → 2022 개정으로 복귀', (await page.inputValue('#curr')) === '2022');
  const tabs = await page.$$eval('#tabs button', bs => bs.map(b => b.textContent));
  check('과목 탭은 국어·수학 두 개(영어 없음)', tabs.join() === '국어,수학', tabs.join());
  await page.click('#presets .chip:has-text("미적분Ⅰ 전체")'); s = await read();
  check('미적분Ⅰ 전체(표준 10×3) → 30문항 105분 5,000원', s.n === 30 && s.min === 105 && s.price === 5000, JSON.stringify(s));

  await page.click('#diff [data-difficulty="advanced"]'); s = await read();
  check('심화 난도 → 시간 1.3배(137분), 가격 그대로', s.min === 137 && s.price === 5000, JSON.stringify(s));
  await page.click('#diff [data-difficulty="standard"]');
  await page.click('#grades [data-grade="m2"]');
  const midGroups = await page.$$eval('#groups .gh', gs => gs.map(g => g.childNodes[1].textContent.trim()));
  check('중2 → 중등 단원 그룹(수와 연산…확률과 통계) · 교육과정 선택 숨김', midGroups.join() === '수와 연산,문자와 식,함수,기하,확률과 통계' && (await page.isHidden('#curr-wrap')), midGroups.join());
  await page.click('#presets .chip:has-text("일차함수만")'); s = await read();
  check('중2 일차함수만(표준 10×2) → 20문항 52분 3,300원', s.n === 20 && s.min === 52 && s.price === 3300, JSON.stringify(s));
  await page.click('#grades [data-grade="h2"]'); await page.click('#tabs [data-subj="math"]'); await page.click('#presets .chip:has-text("미적분Ⅰ 전체")');
  await page.click('#apply-btn'); await page.waitForURL(/checkout\.html/, { timeout: 8000 }).catch(() => {});
  const spec = await page.evaluate(() => JSON.parse(localStorage.getItem('cs-spec') || 'null'));
  check('신청 → 사양 저장(고2 수학 2022 표준 30문항) · 결제 페이지로 이동', /checkout\.html/.test(page.url()) && spec && spec.grade === 'h2' && spec.subj === 'math' && spec.curr === '2022' && spec.areas.length === 3 && /30문항/.test(spec.summary) && /정밀도: 표준/.test(spec.summary), JSON.stringify(spec));
  await page.waitForFunction(() => window.CHECKOUT || document.querySelector('.msg.err') || /login\.html/.test(location.href), null, { timeout: 8000 }).catch(() => {}); // 결제 페이지의 로그인 확인이 끝날 때까지(끝나기 전에 홈으로 가면 이동이 서로 끼어든다)
  await page.goto(base, { waitUntil: 'load' }); await page.waitForTimeout(400);
  await page.click('[data-consult="sub"]');
  const dlg2 = await page.evaluate(() => document.querySelector('#dlg-text').value);
  check('컨설팅 신청 → 상품명·비용', /세부 영역 컨설팅/.test(dlg2) && /79,000원/.test(dlg2), dlg2.replace(/\n/g, ' / '));
  await page.click('#dlg-close');

  // 리포트 예시 과목 토글: 기본 수학(다항식…) → 국어(현대시…) → 다시 수학. 차트 셋이 같은 크기로 다시 그려진다
  const samp0 = await page.evaluate(() => ({ on: document.querySelector('[data-sample].on').dataset.sample, rows: [...document.querySelectorAll('#matrix-chart text')].slice(4, 5).map(t => t.textContent), cap: document.querySelector('#cap-matrix').textContent, name: document.querySelector('[data-sample-name]').textContent }));
  await page.click('[data-sample="kor"]'); await page.waitForTimeout(200);
  const samp1 = await page.evaluate(() => ({ on: document.querySelector('[data-sample].on').dataset.sample, rows: [...document.querySelectorAll('#matrix-chart text')].slice(4, 5).map(t => t.textContent), cap: document.querySelector('#cap-matrix').textContent, m: document.querySelectorAll('#matrix-chart rect').length, t: document.querySelectorAll('#time-chart rect').length, c: document.querySelectorAll('#conf-chart rect').length, inn: document.querySelectorAll('#report .grow-host.in').length }));
  check('리포트 예시: 수학 기본(다항식, 계산…) → 국어 토글(현대시, 문학 유형) · 차트 20/12/6 · 모션 호스트 다시 켜짐', samp0.on === 'math' && samp0.rows[0] === '다항식' && /수학 문항을 푸는 방식/.test(samp0.cap) && /수학 · 고1/.test(samp0.name) && samp1.on === 'kor' && samp1.rows[0] === '현대시' && /문학 유형/.test(samp1.cap) && samp1.m === 20 && samp1.t === 12 && samp1.c === 8 && samp1.inn >= 2, JSON.stringify([samp0, samp1]));
  await page.click('[data-sample="math"]'); await page.waitForTimeout(200);
  const home = await page.evaluate(() => ({
    priceRows: document.querySelectorAll('#price-table tbody tr').length, hiRow: (document.querySelector('#price-table tr.hi td:last-child') || {}).textContent,
    dots: document.querySelectorAll('.prec .dots i.on').length, faq: document.querySelectorAll('#faq details').length,
    m: document.querySelectorAll('#matrix-chart rect').length, t: document.querySelectorAll('#time-chart rect').length, c: document.querySelectorAll('#conf-chart rect').length,
    caps: [...document.querySelectorAll('#report .cap')].every(c => /샘플 데이터/.test(c.textContent)),
    consult: [...document.querySelectorAll('[data-consult-price]')].map(e => e.textContent).join('|'),
    rv: document.querySelectorAll('.rv').length, rvIn: document.querySelectorAll('.rv.in').length,
    dash: (document.body.innerText.match(/[—–]/g) || []).length, eng: /영어/.test(document.body.innerText), arrows: document.querySelectorAll('.btn.arrow').length,
    ctas: [...document.querySelectorAll('a.btn, button.btn')].map(b => b.textContent.trim())
  }));
  check('대표 가격표 9줄 · 운문 4,000원 강조', home.priceRows === 9 && /4,000원/.test(home.hiRow), JSON.stringify([home.priceRows, home.hiRow]));
  check('정밀도 점 격자(8+12+20=40) · FAQ 6', home.dots === 40 && home.faq === 6, JSON.stringify([home.dots, home.faq]));
  check('샘플 차트 3종 · 샘플 데이터 표기', home.m === 20 && home.t === 12 && home.c >= 6 && home.caps, JSON.stringify([home.m, home.t, home.c]));
  check('컨설팅 가격 79,000 / 190,000', /79,000원/.test(home.consult) && /190,000원/.test(home.consult), home.consult);
  check('보이는 글에 줄표 없음 · 영어 언급 없음 · 버튼 화살표 없음', home.dash === 0 && !home.eng && home.arrows === 0, JSON.stringify([home.dash, home.eng, home.arrows]));
  check('CTA 의도별 문구 하나씩', !home.ctas.some(t => /문의|상담하기|시작하기/.test(t)), home.ctas.join('|'));
  for (let y = 0; y < await page.evaluate(() => document.body.scrollHeight); y += 600) { await page.evaluate(y => window.scrollTo(0, y), y); await page.waitForTimeout(60); }
  await page.waitForTimeout(300);
  const rvAfter = await page.evaluate(() => ({ rv: document.querySelectorAll('.rv').length, inn: document.querySelectorAll('.rv.in').length,
    big: document.querySelector('.rep [data-count]').textContent, se: [...document.querySelectorAll('.prec [data-count]')].map(e => e.textContent).join(','),
    pops: document.querySelectorAll('#matrix-chart .pop').length, growy: document.querySelectorAll('#time-chart .growy').length, steps: document.querySelectorAll('.step.in').length,
    hl: !!document.querySelector('#level .hl') && getComputedStyle(document.querySelector('#level .hl')).width !== '0px' }));
  check('등장 모션: 끝까지 스크롤하면 전부 표시', rvAfter.inn === rvAfter.rv && rvAfter.rv > 20, JSON.stringify([rvAfter.rv, rvAfter.inn]));
  check('카운트업 최종값(68, ±18/±14/±11) · 매트릭스 20칸 · 시간 막대 12 · 절차 4단계 선 · 정밀도 토글 하이라이트', rvAfter.big === '68' && rvAfter.se === '±18,±14,±11' && rvAfter.pops === 20 && rvAfter.growy === 12 && rvAfter.steps === 4 && rvAfter.hl, JSON.stringify(rvAfter));
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
  await shot(page, 'consulting-desktop.png', { fullPage: true });

  for (const [f, sel, re] of [['about.html', '.prose h2', /세 가지 전제/], ['measure.html', '#tree > div', /현대시/], ['pricing.html', '#ai-table tbody tr', /원/], ['policy.html', '#privacy', /개인정보/]]) {
    const p = await ctx.newPage(); p.on('pageerror', e => errors.push(f + ':' + e.message));
    await p.goto(base + f, { waitUntil: 'load' });
    const r = await p.evaluate(sel => ({ title: document.title, hdr: document.querySelectorAll('header.site nav a').length, ftr: document.querySelectorAll('footer.site a').length, el: document.querySelectorAll(sel).length, txt: document.body.innerText.slice(0, 4000) }), sel);
    check(`${f}: 머리말·바닥글·내용`, /스터디피크/.test(r.title) && r.hdr === 6 && r.ftr >= 10 && r.el > 0 && re.test(r.txt), JSON.stringify([r.title, r.hdr, r.ftr, r.el]));
    if (f === 'pricing.html') { const ai = await p.$$eval('#ai-table tbody tr', rs => rs.map(r => r.textContent.replace(/\s+/g, ' ').trim())); check('가격 페이지 AI 비용표(6줄, 비중 %, 영어 없음)', ai.length === 6 && ai.every(t => /%$/.test(t) && !/영어/.test(t)), ai[0]); await shot(p, 'consulting-pricing.png', { fullPage: true }); }
    if (f === 'measure.html') { const tree = await p.$$eval('#tree > div h3', hs => hs.map(h => h.textContent)); check('측정 항목: 국어·수학 지도', tree.join() === '국어,수학', tree.join()); await shot(p, 'consulting-measure.png', { fullPage: true }); }
    await p.close();
  }
  const lp = await ctx.newPage(); lp.on('pageerror', e => errors.push('login:' + e.message));
  await lp.goto(base + 'login.html', { waitUntil: 'load' });
  await lp.fill('#email', 'bad'); await lp.click('#pw-btn');
  const m1 = await lp.textContent('#msg');
  await lp.fill('#email', 'a@b.co'); await lp.click('#pw-btn');
  const m2 = await lp.textContent('#msg');
  await lp.click('#otp-btn'); await lp.waitForTimeout(800);
  const m3 = await lp.evaluate(() => ({ t: document.querySelector('#msg').textContent, cls: document.querySelector('#msg').className }));
  check('로그인: 이메일 검사 → 비밀번호 비면 안내 → 링크 요청은 CDN 차단 환경에서 오류 안내(죽지 않음)', /이메일 주소/.test(m1) && /링크 받기/.test(m2) && /err|info|ok/.test(m3.cls), JSON.stringify([m1, m2, m3]));
  await shot(lp, 'consulting-login.png');
  await lp.close();

  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' }); await offline(m);
  const mp = await m.newPage(); mp.on('pageerror', e => errors.push('m:' + e.message));
  await mp.goto(base, { waitUntil: 'load' });
  const mob = await mp.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, navHidden: getComputedStyle(document.querySelector('header.site nav')).display === 'none',
    burger: getComputedStyle(document.querySelector('.burger')).display !== 'none', cols: getComputedStyle(document.querySelector('.bgrid')).gridTemplateColumns.split(' ').length }));
  check('모바일: 가로 넘침 없음 · 메뉴 숨김 · 햄버거 · 설계기 한 칸', mob.sw <= mob.iw && mob.navHidden && mob.burger && mob.cols === 1, JSON.stringify(mob));
  await mp.click('.burger');
  const mnav = await mp.evaluate(() => ({ open: document.querySelector('header.site').classList.contains('open'), links: document.querySelectorAll('.mnav a').length, shown: getComputedStyle(document.querySelector('.mnav')).display }));
  check('햄버거 → 모바일 메뉴 펼침', mnav.open && mnav.links === 8 && mnav.shown === 'block', JSON.stringify(mnav));
  await mp.click('.burger');
  await mp.click('#presets .chip:has-text("운문만")');
  const ms = await mp.evaluate(() => +document.querySelector('#k-n').textContent);
  check('모바일에서도 설계기 동작(운문 24문항)', ms === 24, ms);
  await shot(mp, 'consulting-mobile.png', { fullPage: true });

  check('페이지 오류 없음', errors.length === 0, errors.join(' | '));
  await browser.close(); server.close();
  console.log(fails ? `\n❌ ${fails}개 실패` : '\n✅ smoke86 전체 통과');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
