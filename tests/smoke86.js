// smoke86: 진단 컨설팅 페이지(consulting/index.html) — 머리말 한 줄·히어로 CTA 보임·설계기(추천 구성 → 문항·시간·응시료 계산,
//          정밀 1.6배, 전 영역은 수능형 45/80, 과목 탭·교육과정 바꾸기, 그룹 체크 전체 선택) → 신청 대화상자(폼 미연결 상태) →
//          FAQ 접기·펴기 → 샘플 차트 그려짐 → 보이는 글에 줄표(—·–) 없음 → 모바일(390px) 가로 넘침 없음. 화면 두 장 저장.
const path = require('path');
const { serveRepo, getChromium } = require('../tools/_common.js');

let fails = 0;
const check = (n, ok, x) => { console.log((ok ? 'PASS' : 'FAIL'), n, x !== undefined ? ('— ' + x) : ''); if (!ok) fails++; };
const SHOT = process.env.SHOT_DIR || path.join(__dirname, '..', '..', 'shots');

(async () => {
  const { server, port } = await serveRepo();
  const browser = await getChromium().launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/consulting/`, { waitUntil: 'load' });

  check('제목', /스터디피크 진단 컨설팅/.test(await page.title()));
  const nav = await page.evaluate(() => {
    const h = document.querySelector('header').getBoundingClientRect().height;
    const ys = [...document.querySelectorAll('header nav a')].map(a => Math.round(a.getBoundingClientRect().top));
    return { h, oneLine: new Set(ys).size === 1, n: ys.length };
  });
  check('머리말 높이 ≤ 80 · 메뉴 한 줄', nav.h <= 80 && nav.oneLine && nav.n === 5, JSON.stringify(nav));
  const hero = await page.evaluate(() => {
    const b = document.querySelector('.hero .btn.acc').getBoundingClientRect();
    const h1 = document.querySelector('.hero h1'); const lh = parseFloat(getComputedStyle(h1).lineHeight);
    return { ctaBottom: b.bottom, h1Lines: Math.round(h1.getBoundingClientRect().height / lh), chartRects: document.querySelectorAll('#hero-chart rect').length };
  });
  check('히어로 CTA가 첫 화면 안 · 제목 2줄 · 예시 차트 그려짐', hero.ctaBottom < 900 && hero.h1Lines <= 2 && hero.chartRects >= 10, JSON.stringify(hero));

  const read = () => page.evaluate(() => ({ n: +document.querySelector('#k-n').textContent, min: parseInt(document.querySelector('#k-min').textContent),
    price: parseInt(document.querySelector('#k-price').textContent.replace(/,/g, '')), chips: document.querySelectorAll('#sel span').length,
    applyOff: document.querySelector('#apply-btn').disabled, empty: !!document.querySelector('#sel .empty') }));
  let s = await read();
  check('처음엔 빈 상태(0문항 · 신청 버튼 잠김 · 안내문)', s.n === 0 && s.applyOff && s.empty, JSON.stringify(s));
  await page.click('#presets .chip:has-text("문학만")'); s = await read();
  check('문학만 → 25문항 41분 26,500원 · 칩 5개', s.n === 25 && s.min === 41 && s.price === 26500 && s.chips === 5 && !s.applyOff, JSON.stringify(s));
  await page.check('#deep'); s = await read();
  check('정밀(1.6배) → 40문항 66분 37,000원', s.n === 40 && s.min === 66 && s.price === 37000, JSON.stringify(s));
  await page.uncheck('#deep');
  await page.click('#presets .chip:has-text("국어 전 영역")'); s = await read();
  check('국어 전 영역 → 수능형 45문항 80분', s.n === 45 && s.min === 80 && s.chips === 14, JSON.stringify(s));
  await page.click('#groups .grp:nth-child(1) .gh input'); s = await read();        // 문학 그룹 체크 끄기 → 9칸 남음
  check('그룹 체크 끄기 → 문학 5칸 빠짐', s.chips === 9, JSON.stringify(s));
  await page.click('#groups .grp:nth-child(1) .gh input'); s = await read();
  check('그룹 체크 켜기 → 다시 14칸(전 영역)', s.chips === 14 && s.n === 45, JSON.stringify(s));

  await page.click('#tabs [data-subj="math"]');
  check('수학 탭 → 교육과정 선택 보임 · 선택 초기화', !(await page.isHidden('#curr-wrap')) && (await read()).n === 0);
  await page.click('#presets .chip:has-text("미적분Ⅰ 미분만")'); s = await read();
  check('미적분Ⅰ 미분만 → 8문항 16분 14,600원', s.n === 8 && s.min === 16 && s.price === 14600, JSON.stringify(s));
  await page.selectOption('#curr', '2015');
  const pre2015 = await page.$$eval('#presets .chip', cs => cs.map(c => c.textContent));
  check('2015 개정 → 수학Ⅰ·Ⅱ 이름의 추천 구성', pre2015.includes('수학Ⅱ 미분만') && pre2015.includes('수학Ⅰ 전체'), pre2015.join('|'));
  const grpNames = await page.$$eval('#groups .gh', gs => gs.map(g => g.childNodes[1].textContent.trim()));
  check('2015 개정 과목 목록', grpNames.includes('수학(상)') && grpNames.includes('미적분') && !grpNames.includes('공통수학1'), grpNames.join(','));
  await page.click('#presets .chip:has-text("수학Ⅱ 미분만")');
  await page.click('#tabs [data-subj="eng"]');
  check('영어 탭 → 교육과정 숨김', await page.isHidden('#curr-wrap'));
  await page.click('#presets .chip:has-text("빈칸 · 순서 · 삽입만")'); s = await read();
  check('영어 빈칸·순서·삽입 → 10문항 20분', s.n === 10 && s.min === 20, JSON.stringify(s));

  await page.click('#apply-btn');
  const dlg = await page.evaluate(() => ({ open: document.querySelector('#apply-dialog').open, text: document.querySelector('#dlg-text').value }));
  check('폼 미연결 → 신청 대화상자에 구성 요약', dlg.open && /\[스터디피크 진단 설계\]/.test(dlg.text) && /영어/.test(dlg.text) && /10문항/.test(dlg.text) && /예시/.test(dlg.text), dlg.text.replace(/\n/g, ' / '));
  await page.click('#dlg-close');
  check('대화상자 닫힘', !(await page.evaluate(() => document.querySelector('#apply-dialog').open)));
  await page.click('[data-consult="sub"]');
  const dlg2 = await page.evaluate(() => document.querySelector('#dlg-text').value);
  check('컨설팅 신청 → 상품명·예시 비용', /세부 영역 컨설팅/.test(dlg2) && /90,000원/.test(dlg2), dlg2.replace(/\n/g, ' / '));
  await page.click('#dlg-close');

  const faq = await page.evaluate(() => { const d = document.querySelector('#faq details'); d.querySelector('summary').click(); const o = d.open; d.querySelector('summary').click(); return { o, c: d.open, n: document.querySelectorAll('#faq details').length }; });
  check('FAQ 펴기·접기', faq.o && !faq.c && faq.n === 6, JSON.stringify(faq));
  const charts = await page.evaluate(() => ({ m: document.querySelectorAll('#matrix-chart rect').length, t: document.querySelectorAll('#time-chart rect').length, c: document.querySelectorAll('#conf-chart rect').length,
    caps: [...document.querySelectorAll('#report .cap')].every(c => /샘플 데이터/.test(c.textContent)) }));
  check('리포트 샘플 차트 3종 그려짐 · 샘플 데이터 표기', charts.m === 20 && charts.t === 12 && charts.c >= 6 && charts.caps, JSON.stringify(charts));
  const dash = await page.evaluate(() => (document.body.innerText.match(/[—–]/g) || []).length);
  check('보이는 글에 줄표(—·–) 없음', dash === 0, dash);
  const ctas = await page.evaluate(() => [...document.querySelectorAll('a.btn, button.btn')].map(b => b.textContent.trim()));
  check('CTA 문구 의도별 하나씩', new Set(ctas.filter(t => /신청/.test(t))).size <= 2 && !ctas.some(t => /문의|상담하기/.test(t)), ctas.join('|'));
  const prices = await page.evaluate(() => [document.querySelector('#c-sub-price').textContent, document.querySelector('#c-full-price').textContent]);
  check('컨설팅 가격에 예시 표기', prices.every(p => /예시 가격/.test(p)), prices.join(' / '));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(SHOT, 'consulting-desktop.png'), fullPage: true }).catch(() => {});

  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const mp = await m.newPage(); mp.on('pageerror', e => errors.push('m:' + e.message));
  await mp.goto(`http://127.0.0.1:${port}/consulting/`, { waitUntil: 'load' });
  const mob = await mp.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, navHidden: getComputedStyle(document.querySelector('header nav')).display === 'none',
    cols: getComputedStyle(document.querySelector('.bgrid')).gridTemplateColumns.split(' ').length }));
  check('모바일: 가로 넘침 없음 · 메뉴 숨김 · 설계기 한 칸', mob.sw <= mob.iw && mob.navHidden && mob.cols === 1, JSON.stringify(mob));
  await mp.click('#presets .chip:has-text("운문만 (현대시 + 고전시가)")');
  const ms = await mp.evaluate(() => +document.querySelector('#k-n').textContent);
  check('모바일에서도 설계기 동작(운문 10문항)', ms === 10, ms);
  await mp.screenshot({ path: path.join(SHOT, 'consulting-mobile.png'), fullPage: true }).catch(() => {});

  check('페이지 오류 없음', errors.length === 0, errors.join(' | '));
  await browser.close(); server.close();
  console.log(fails ? `\n❌ ${fails}개 실패` : '\n✅ smoke86 전체 통과');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
