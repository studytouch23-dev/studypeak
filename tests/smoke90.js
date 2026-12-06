// smoke90: 강사 요청 묶음 — ① PDF 영역 번호 자동 맞춤(새 영역은 읽는 순서 번호, 뒤 번호 밀기·당기기, 파일별)
//   ② 학습지 문항 끌어서 옮기기 ③ 잘못 인식된 그림 삭제(분할 화면·상세) ④ 인쇄 배치 화면(쪽 나눔·간격·끌기·다음 단/쪽)
//   ⑤ 등록 묶음 합치기 ⑥ HWP(구버전 한글용) 다운로드
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { serveRepo } = require('../tools/_common.js');

let fails = 0;
const check = (n, ok, x) => { console.log((ok?'PASS':'FAIL'), n, x!==undefined?('— '+x):''); if(!ok) fails++; };
const SHOT = process.env.SHOT_DIR || '';
const shot = async (page, name, opt) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, name), ...opt }).catch(() => {}); };

(async () => {
  const { server, port } = await serveRepo();
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1400, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto(`http://127.0.0.1:${port}/lab/`, { waitUntil: 'domcontentloaded' });
  await page.addScriptTag({ path: path.join(__dirname, 'node_modules/jszip/dist/jszip.min.js') });
  await page.addScriptTag({ path: path.join(__dirname, 'node_modules/katex/dist/katex.min.js') });
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__dl = []; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function(){ if (this.download) window.__dl.push(this.download); return c.call(this); }; });
  const lastName = () => page.evaluate(() => window.__dl[window.__dl.length - 1] || '');

  // 공용: 그림 하나 + 문제 12개
  await page.evaluate(async () => {
    const cv = document.createElement('canvas'); cv.width = 400; cv.height = 260;
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0,0,400,260); cx.strokeStyle = '#000'; cx.lineWidth = 3; cx.strokeRect(40,40,300,160);
    cx.beginPath(); cx.arc(190,120,60,0,7); cx.stroke();
    window.__IMG = cv.toDataURL('image/png');
    const ids = [];
    for(let k=1; k<=12; k++){
      const p = { id:'t'+k, question: (k%3===0 ? '그림과 같이 원이 있다.\n[그림]\n' : '') + `${k}번 문제: 함수 $f(x)=x^2+${k}x$ 에 대하여 $f(${k})$ 의 값을 구하시오.`,
        choices: k%2 ? ['① 1','② 2','③ 3','④ 4','⑤ 5'] : [], answer: '③', solution: '풀이 '+k, images: k%3===0 ? [window.__IMG] : [], imgN: k%3===0 ? 1 : 0,
        subject:'공통수학1', chapter:'다항식', section:'', grade:'고1', srcType:'기출', srcName:'묶음A', srcYear:'', difficulty:3, tags:[], origNo:String(k),
        reviewed:true, createdAt: Date.now()+k, updatedAt: Date.now()+k, batch: k<=6 ? 'bA' : 'bB', batchName: k<=6 ? '묶음A · 12/5 17:00' : '묶음B · 12/5 16:58' };
      await saveProblem(p); state.problems.push(lightenProblem(p)); ids.push(p.id);
    }
    state.cart = ids; persistCart(); go('sheet'); renderSheet();
    document.querySelector('#s-title').value = '배치 테스트';
    document.querySelector('#s-doctype').value = 'student';
  });

  // ── ④ 인쇄 배치 ──
  await page.evaluate(() => localStorage.removeItem('sp-lab-printadj'));
  await page.click('#btn-print');
  await page.waitForSelector('#pl-ov .pp-page', { timeout: 8000 });
  await page.waitForTimeout(300);
  const L1 = await page.evaluate(() => ({ pages: PL.pages.length, nq: document.querySelectorAll('#pl-pages .pp-q').length, cols: PL.pages[0].length, firstCol: PL.pages[0][0].map(b=>b.i) }));
  check('인쇄 배치: 화면이 열리고 12문항이 쪽·단으로 나뉨', L1.nq === 12 && L1.cols === 2 && L1.pages >= 1, JSON.stringify(L1));
  await shot(page, 'pl-1.png');
  check('인쇄 배치: 화면 그대로 인쇄 영역에', await page.evaluate(() => { plPrint(); return document.querySelectorAll('#print-area .pp-page').length === PL.pages.length && document.querySelectorAll('#print-area .pp-q').length === 12; }));

  // 간격 조절: [더 띄우기]·[다음 단부터]·끌기·전체 초기화
  const L2 = await page.evaluate(() => {
    const g0 = parseFloat(document.querySelector('#pl-pages .pp-gap[data-i="0"]')?.style.height) || 0;
    plNudge(0, 20);
    const g1 = parseFloat(document.querySelector('#pl-pages .pp-gap[data-i="0"]')?.style.height) || 0;
    plBreak(1, 'col');
    const col2first = PL.pages[0][1] && PL.pages[0][1][0] && PL.pages[0][1][0].i;
    return { g0, g1, adj: plAdj()[PL.list[0].id], col2first };
  });
  check('인쇄 배치: [간격 넓히기]로 1번 뒤 간격 +20mm', Math.abs(L2.g1 - L2.g0 - 20) < 0.6 && L2.adj && L2.adj.extra === 20, JSON.stringify(L2));
  check('인쇄 배치: [다음 단부터]로 2번이 오른쪽 단 첫 문항', L2.col2first === 1, L2.col2first);
  const gapEl = await page.$('#pl-pages .pp-gap[data-i="2"]');
  if (gapEl) {
    const b = await gapEl.boundingBox();
    await page.mouse.move(b.x + b.width/2, b.y + b.height/2); await page.mouse.down();
    await page.mouse.move(b.x + b.width/2, b.y + b.height/2 + 40, { steps: 5 }); await page.mouse.up();
    await page.waitForTimeout(150);
  }
  const L3 = await page.evaluate(() => (plAdj()[PL.list[2].id] || {}).extra || 0);
  check('인쇄 배치: 문항 사이 간격을 마우스로 끌어 넓힘', !!gapEl && L3 > 5, L3);
  await shot(page, 'pl-2.png');
  const L4 = await page.evaluate(() => { plResetAll(); return { n: Object.keys(plAdj()).length, col2first: PL.pages[0][1] && PL.pages[0][1][0] && PL.pages[0][1][0].i }; });
  check('인쇄 배치: [모두 처음대로]', L4.n === 0 && L4.col2first !== 1, JSON.stringify(L4));
  await page.evaluate(() => plClose());

  // ── ② 끌어서 옮기기 ──
  await page.evaluate(() => { cartMoveTo('t10', 0); renderSheet(); });
  check('끌어 옮기기: cartMoveTo(10번 → 맨 앞)', await page.evaluate(() => state.cart[0] === 't10' && state.cart.length === 12 && state.cart.indexOf('t1') === 1));
  await page.evaluate(() => { const r = document.querySelector('#sheet-list .sheet-item').getBoundingClientRect(); window.scrollBy(0, r.top - 110); });
  await page.waitForTimeout(100);
  const items = await page.$$('#sheet-list .sheet-item');
  const b0 = await items[0].boundingBox(), b3 = await items[3].boundingBox();
  await page.mouse.move(b0.x + b0.width/2, b0.y + 12); await page.mouse.down();
  await page.mouse.move(b0.x + b0.width/2, b0.y + 40, { steps: 4 });
  await page.mouse.move(b3.x + b3.width/2, b3.y + b3.height - 4, { steps: 8 });
  await shot(page, 'drag.png');
  await page.mouse.up(); await page.waitForTimeout(200);
  const ord = await page.evaluate(() => state.cart.slice(0, 5));
  check('끌어 옮기기: 마우스로 맨 앞 문제를 4번째 아래로', ord[0] === 't1' && ord.indexOf('t10') === 3, ord.join(','));
  check('끌어 옮기기: 화면 순서도 같음', await page.evaluate(() => [...document.querySelectorAll('#sheet-list .sheet-item')].map(e => e.dataset.id).join() === state.cart.join()));

  // ── ③ 그림 삭제: 분할 확인 화면 + 문제 상세 ──
  const F1 = await page.evaluate(() => {
    go('add');
    state.bulkDrafts = [{ text: '그림을 보고 답하시오.\n[그림]\n값은?', img: window.__IMG, aiDone: true, subject:'공통수학1' }];
    rerenderBulk();
    const btn = !!document.querySelector('[onclick^="deleteDraftFig(0)"]');
    deleteDraftFig(0);
    const d = state.bulkDrafts[0], after = { img: d.img, text: d.text, undoBtn: !!document.querySelector('[onclick^="undoDeleteDraftFig(0)"]') };
    undoDeleteDraftFig(0);
    const back = { img: !!state.bulkDrafts[0].img, slot: /\[그림\]/.test(state.bulkDrafts[0].text) };
    state.bulkDrafts = []; rerenderBulk();
    return { btn, after, back };
  });
  check('분할 화면: 🗑 그림 삭제 버튼', F1.btn);
  check('분할 화면: 삭제하면 그림·[그림] 자리 표시가 빠지고 되살리기 버튼', F1.after.img === null && !/\[그림\]/.test(F1.after.text) && F1.after.undoBtn, JSON.stringify(F1.after));
  check('분할 화면: ↶ 그림 되살리기', F1.back.img && F1.back.slot, JSON.stringify(F1.back));
  await page.evaluate(() => openDetail('t3'));
  await page.waitForSelector('[onclick^="deleteProblemImage(\'t3\'"]', { timeout: 5000 });
  await page.click('[onclick^="deleteProblemImage(\'t3\'"]');
  await page.waitForTimeout(500);
  const F2 = await page.evaluate(async () => { const r = await DB.get('problems', 't3'); const l = state.problems.find(p => p.id === 't3');
    return { n: (r.images||[]).length, imgN: r.imgN, slot: /\[그림\]/.test(r.question), lightN: l.imgN, q: r.question.slice(0, 30) }; });
  check('문제 상세: 그림 삭제 → 저장된 그림 0장·[그림] 표시 제거', F2.n === 0 && F2.imgN === 0 && !F2.slot && F2.lightN === 0, JSON.stringify(F2));
  await page.evaluate(() => { if (typeof closeModal === 'function') closeModal(); document.querySelectorAll('.modal-bg.open, .modal.open').forEach(e => e.classList.remove('open')); });

  // ── ① PDF 영역 번호 자동 맞춤 ──
  const R = await page.evaluate(() => {
    const cols = [{ x0: 20, x1: 290 }, { x0: 310, x1: 580 }];
    PDFED.fileName = 'a.pdf';
    PDFED.pages = [{ idx: 0, w: 600, h: 800, cols, selected: true }, { idx: 1, w: 600, h: 800, cols, selected: true, srcName: 'b.pdf' }];
    const mk = (page, x, y, num) => ({ page, x, y, w: 260, h: 120, num: String(num), kind: 'prob' });
    PDFED.regions = [mk(0, 25, 50, 1), mk(0, 25, 500, 2), mk(0, 315, 50, 3), mk(0, 315, 400, 4), mk(0, 315, 600, 5), mk(1, 25, 50, 1), mk(1, 25, 300, 2)];
    PDFED.cur = 0; PDFED.nextNum = 6;
    const nums = () => PDFED.regions.filter(r => r.page === 0).slice().sort((a, b) => pdfedBefore(a, b) ? -1 : 1).map(r => r.num).join(',');
    const ins = pdfedInsertRegion({ page: 0, x: 25, y: 250, w: 260, h: 120, kind: 'prob' });
    const a = { got: ins.num, order: nums(), other: PDFED.regions.filter(r => r.page === 1).map(r => r.num).join(',') };
    pdfedDelRegion(PDFED.regions.findIndex(r => r.page === 0 && r.y === 500));
    const b = nums();
    const ins2 = pdfedInsertRegion({ page: 0, x: 315, y: 750, w: 260, h: 40, kind: 'prob' });
    const c = ins2.num;
    document.getElementById('pdfed-autonum').checked = false;
    const ins3 = pdfedInsertRegion({ page: 0, x: 25, y: 10, w: 260, h: 30, kind: 'prob' });
    const d = { got: ins3.num, order: nums() };
    document.getElementById('pdfed-autonum').checked = true;
    PDFED.regions = []; PDFED.pages = [];
    return { a, b, c, d };
  });
  check('영역 번호: 빠진 2번 자리에 그리면 2번 + 뒤 번호 한 칸씩 밀림', R.a.got === '2' && R.a.order === '1,2,3,4,5,6', JSON.stringify(R.a));
  check('영역 번호: 다른 PDF 파일 번호는 그대로', R.a.other === '1,2', R.a.other);
  check('영역 번호: 앞 번호 삭제 → 뒤 번호 당겨짐', R.b === '1,2,3,4,5', R.b);
  check('영역 번호: 맨 끝에 그리면 다음 번호', R.c === '6', R.c);
  check('영역 번호: [번호 자동 맞춤] 끄면 예전처럼 끝 번호', R.d.got === '7' && R.d.order.startsWith('7,1,2'), JSON.stringify(R.d));

  // ── ⑤ 등록 묶음 합치기 ──
  const M = await page.evaluate(async () => {
    const base = Date.now() - 86400e3;
    const mk = (id, no, batch, name, t) => ({ id, question: id+' 문제', choices: [], answer: '', solution: '', images: [], imgN: 0, subject:'공통수학1', chapter:'다항식', section:'', grade:'고1',
      srcType:'기출', srcName:'합치기', srcYear:'', difficulty:3, tags:[], origNo: String(no), reviewed:true, createdAt: t, updatedAt: t, batch, batchName: name });
    const ps = [mk('c1', 1, 'bC', '시험C · 12/4 10:00', base), mk('c2', 2, 'bC', '시험C · 12/4 10:00', base+1), mk('d1', 1, 'bD', '시험D · 12/4 11:00', base+5000), mk('d2', 2, 'bD', '시험D · 12/4 11:00', base+5001)];
    for (const p of ps) { await saveProblem(p); state.problems.push(lightenProblem(p)); }
    go('dashboard'); renderDashContinue();
    const chks = document.querySelectorAll('#dash-cont .bt-chk').length;
    const k1 = await batchMerge(['bA', 'bB'], '합본 테스트');
    const g1 = batchProblems(k1).map(p => p.id);
    const k2 = await batchMerge(['bD', 'bC'], '시험 합본');
    const g2 = batchProblems(k2).map(p => p.id);
    const saved = await DB.get('problems', 'd2');
    renderDashContinue();
    const undoBtn = !!document.querySelector('#dash-cont [onclick^="batchUnmerge"]');
    await batchUnmerge(k2);
    const back = ['c1','c2','d1','d2'].map(id => { const p = state.problems.find(x => x.id === id); return batchKeyOf(p) + (p.batchOrd ? '#' + p.batchOrd : ''); }).join(',');
    return { chks, k1, g1: g1.join(','), name: (state.problems.find(p => p.id === 't1') || {}).batchName, g2: g2.join(','), savedBatch: saved.batch === k2, undoBtn, back };
  });
  check('묶음 합치기: 대시보드에 묶음 고르기 칸', M.chks >= 4, M.chks);
  check('묶음 합치기: 두 묶음 → 한 묶음 12문항(번호 순)', M.g1 === 't1,t2,t3,t4,t5,t6,t7,t8,t9,t10,t11,t12' && /^합본 테스트 · /.test(M.name || ''), M.g1 + ' / ' + M.name);
  check('묶음 합치기: 번호가 겹치면 오래된 묶음 먼저(섞이지 않음)', M.g2 === 'c1,c2,d1,d2', M.g2);
  check('묶음 합치기: DB에 저장 + 되돌리기 버튼', M.savedBatch && M.undoBtn, JSON.stringify({ s: M.savedBatch, u: M.undoBtn }));
  check('묶음 합치기: ↶ 합치기 취소 → 원래 묶음', M.back === 'bC,bC,bD,bD', M.back);
  await shot(page, 'dash.png');

  // ── ⑥ HWP(구버전 한글용) ──
  await page.evaluate(() => { go('sheet'); renderSheet(); document.querySelector('#s-doctype').value = 'teacher'; });
  const R0 = await import(path.join(__dirname, '..', 'lab/vendor/rhwp/rhwp.js'));
  R0.initSync({ module: fs.readFileSync(path.join(__dirname, '..', 'lab/vendor/rhwp/rhwp_bg.wasm')) });
  const JSZip = require('jszip');
  const hwpCheck = async (sel, label) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(sel)]);
    const name = await lastName();
    const f = path.join(__dirname, 'hwp-' + label + '.hwp'); await dl.saveAs(f);
    const buf = fs.readFileSync(f);
    const isCfb = buf.slice(0, 8).equals(Buffer.from([0xD0,0xCF,0x11,0xE0,0xA1,0xB1,0x1A,0xE1]));
    const doc = new R0.HwpDocument(new Uint8Array(buf));
    const fmt = doc.getSourceFormat(), pages = doc.pageCount();
    const z = await JSZip.loadAsync(doc.exportHwpx());
    let xml = ''; for (const n of Object.keys(z.files).filter(n => /section\d+\.xml$/.test(n))) xml += await z.file(n).async('string');
    return { name, isCfb, fmt, pages, eq: (xml.match(/<hp:equation/g) || []).length, pic: (xml.match(/<hp:pic /g) || []).length, txt: xml.includes('번 문제') };
  };
  const H1 = await hwpCheck('#btn-hwp', 'normal');
  check('HWP: .hwp 파일로 받아짐(한글 바이너리 형식)', /\.hwp$/.test(H1.name) && H1.isCfb && H1.fmt === 'hwp', JSON.stringify(H1));
  check('HWP: 다시 열면 글·수식·그림이 그대로', H1.pages >= 1 && H1.txt && H1.eq >= 12 && H1.pic >= 3, JSON.stringify(H1));
  const H2 = await hwpCheck('#btn-mock-hwp', 'mock');
  check('모의고사 HWP: .hwp + 수식·그림 유지', /\.hwp$/.test(H2.name) && H2.isCfb && H2.pages >= 2 && H2.eq >= 12 && H2.pic >= 3, JSON.stringify(H2));
  const [dlx] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('#btn-hwpx')]);
  const nx = await lastName();
  check('HWPX 버튼은 그대로 .hwpx', !!dlx && /\.hwpx$/.test(nx), nx);

  check('페이지 JS 에러 없음', errors.length === 0, errors.join(' | ').slice(0, 300));
  console.log(fails ? `\n${fails}개 실패` : '\n전체 통과');
  await browser.close(); server.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('TEST CRASH:', e); process.exit(2); });
