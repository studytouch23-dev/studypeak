// smoke96: 강사 요청 묶음 — ① 눕혀서 스캔된 PDF 쪽 회전(쪽마다 ↻ · 전체 회전 · 영역 화면에서 이 쪽 회전)
//   ② HWP(구버전 한글)·HWPX 그림 깨짐: 그림 자르기·원본 크기를 그림 픽셀 기준(1px = 75)으로
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const { openLab } = require('../tools/_common.js');

let fails = 0;
const check = (n, ok, x) => { console.log((ok?'PASS':'FAIL'), n, x!==undefined?('— '+x):''); if(!ok) fails++; };

// 쪽 내용 전체에 변환 행렬(cm)을 걸 수 있는 작은 PDF 생성기 — box: MediaBox, cm: 내용 변환(눕힌 스캔 흉내)
function makePdf(pages){
  const n = pages.length, objs = [];
  objs[1] = `<< /Type /Catalog /Pages 2 0 R >>`;
  objs[2] = `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i*2} 0 R`).join(' ')}] /Count ${n} >>`;
  const fontId = 3 + n*2;
  pages.forEach((pg, i) => {
    const content = (pg.cm ? `q ${pg.cm} cm\n` : '') + pg.ops.join('\n') + (pg.cm ? '\nQ' : '');
    objs[3 + i*2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pg.box[0]} ${pg.box[1]}] /Contents ${4 + i*2} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`;
    objs[4 + i*2] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });
  objs[fontId] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`;
  let out = '%PDF-1.4\n'; const offs = [0];
  for(let i=1;i<=fontId;i++){ offs[i] = out.length; out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const xref = out.length;
  out += `xref\n0 ${fontId+1}\n0000000000 65535 f \n` + offs.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('');
  out += `trailer\n<< /Size ${fontId+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
const T = (x, y, size, s) => `BT /F1 ${size} Tf ${x} ${y} Td (${s}) Tj ET`;
const prob = (x, num, y, n, tag) => [T(x, y, 10, num+'.'), ...Array.from({length:n}, (_, k) => T(x+16, y - k*13, 9, `${tag} line ${k+1}`))];
const L = 40, R = 320;
const BODY = [ ...prob(L, 5, 720, 3, 'Q5'), ...prob(L, 6, 600, 3, 'Q6'), ...prob(R, 7, 720, 3, 'Q7'), ...prob(R, 11, 600, 3, 'Q11'),
  '2 w 40 430 200 60 re S' ];                               // 5·6번 아래 가로로 긴 상자(방향 확인용)
// 세로 종이(612×792)를 왼쪽으로 90° 눕혀 스캔한 모양: 가로 쪽(792×612) 안에 내용이 돌아가 있다 → 오른쪽으로 90° 돌려야 바로 섬
const SIDEWAYS = { box: [792, 612], cm: '0 1 -1 0 792 0', ops: BODY };
const UPRIGHT = { box: [612, 792], ops: BODY };

// ── HWP 5.0 그림 레코드 읽기 (CFB → BodyText/Section → SHAPE_COMPONENT_PICTURE) ──
function cfbRead(buf){
  const ss = 1 << buf.readUInt16LE(30), mss = 1 << buf.readUInt16LE(32);
  const nFat = buf.readUInt32LE(44), dirStart = buf.readUInt32LE(48), miniCut = buf.readUInt32LE(56);
  const miniFatStart = buf.readUInt32LE(60), difStart = buf.readUInt32LE(68);
  const sec = n => buf.slice((n + 1) * ss, (n + 2) * ss);
  const difat = []; for (let i = 0; i < 109; i++) difat.push(buf.readUInt32LE(76 + i * 4));
  let d = difStart; while (d < 0xFFFFFFFA) { const s = sec(d); for (let i = 0; i < ss / 4 - 1; i++) difat.push(s.readUInt32LE(i * 4)); d = s.readUInt32LE(ss - 4); }
  const fat = []; difat.filter(x => x < 0xFFFFFFFA).slice(0, nFat).forEach(n => { const s = sec(n); for (let i = 0; i < ss / 4; i++) fat.push(s.readUInt32LE(i * 4)); });
  const chain = (start, tbl) => { const o = []; let n = start, g = 0; while (n < 0xFFFFFFFA && g++ < 1e6) { o.push(n); n = tbl[n]; } return o; };
  const stream = start => Buffer.concat(chain(start, fat).map(sec));
  const dir = stream(dirStart), ents = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nl = dir.readUInt16LE(o + 64); if (!nl) { ents.push(null); continue; }
    ents.push({ name: dir.slice(o, o + nl - 2).toString('utf16le'), type: dir[o + 66], left: dir.readInt32LE(o + 68), right: dir.readInt32LE(o + 72), child: dir.readInt32LE(o + 76), start: dir.readUInt32LE(o + 116), size: dir.readUInt32LE(o + 120) });
  }
  const miniFat = []; if (miniFatStart < 0xFFFFFFFA) { const m = stream(miniFatStart); for (let i = 0; i < m.length / 4; i++) miniFat.push(m.readUInt32LE(i * 4)); }
  const mini = stream(ents[0].start), files = {};
  const walk = (i, pre) => { if (i < 0 || !ents[i]) return; const e = ents[i]; walk(e.left, pre); walk(e.right, pre);
    if (e.type === 1) walk(e.child, pre + e.name + '/');
    else if (e.type === 2) files[pre + e.name] = (e.size < miniCut ? Buffer.concat(chain(e.start, miniFat).map(n => mini.slice(n * mss, (n + 1) * mss))) : stream(e.start)).slice(0, e.size); };
  walk(ents[0].child, '');
  return files;
}
function hwpPics(buf){
  const f = cfbRead(buf), out = [];
  const comp = f['FileHeader'].readUInt32LE(36) & 1;
  for (const n of Object.keys(f).filter(n => /^BodyText\/Section\d+$/.test(n))) {
    let b = f[n]; if (comp) b = zlib.inflateRawSync(b);
    let o = 0, cur = null;
    while (o + 4 <= b.length) {
      const h = b.readUInt32LE(o); o += 4; const tag = h & 0x3FF; let size = h >>> 20; if (size === 0xFFF) { size = b.readUInt32LE(o); o += 4; }
      const d = b.slice(o, o + size); o += size;
      if (tag === 76) { const k = d.readUInt32LE(0) === d.readUInt32LE(4) ? 8 : 4; cur = { curW: d.readUInt32LE(k + 20), curH: d.readUInt32LE(k + 24) }; }   // SHAPE_COMPONENT
      if (tag === 85) out.push({ ...cur, crop: [44, 48, 52, 56].map(i => d.readInt32LE(i)) });                                                              // SHAPE_COMPONENT_PICTURE
    }
  }
  return out;
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-96-'));
  const F = name => path.join(tmp, name);
  fs.writeFileSync(F('sideways.pdf'), makePdf([SIDEWAYS, SIDEWAYS, UPRIGHT]));

  const lab = await openLab({ stub: true });
  const page = lab.page;
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.addScriptTag({ path: path.join(__dirname, 'node_modules/katex/dist/katex.min.js') }).catch(() => {});

  // ── ① PDF 쪽 회전 ──
  await page.evaluate(() => go('add'));
  await page.setInputFiles('#bulk-files', [F('sideways.pdf')]);
  await page.waitForSelector('#pdfed-bg.show', { timeout: 60000 });
  await page.waitForFunction(() => PDFED.pages.length === 3 && PDFED.pages.every(p => p.thumb), null, { timeout: 30000 });
  const thumbWH = i => page.evaluate(i => new Promise(res => { const im = new Image(); im.onload = () => res([im.naturalWidth, im.naturalHeight]); im.src = PDFED.pages[i].thumb; }), i);
  const S0 = await page.evaluate(() => ({ wh: PDFED.pages.map(p => [Math.round(p.w), Math.round(p.h)]), anch: PDFED.pages.map(p => p.anchors.length), btns: document.querySelectorAll('#pdfed-pages .prot').length,
    all: !!document.querySelector('#pdfed-rot-all-r') && !!document.querySelector('#pdfed-rot-all-l') }));
  const t0 = await thumbWH(0);
  check('회전: 눕힌 쪽은 처음에 가로(792×612)로 보임', S0.wh[0].join() === '792,612' && S0.wh[2].join() === '612,792' && t0[0] > t0[1], JSON.stringify({ ...S0, t0 }));
  check('회전: 쪽마다 ↻ 단추 + [전체 회전] 단추', S0.btns === 3 && S0.all, JSON.stringify(S0));

  // 쪽 오른쪽 위 ↻ : 그 쪽만 돌고, 쪽 종류(문제/해설/제외)는 그대로
  await page.click('#pdfed-pages .pdfed-thumb[data-i="0"] .prot');
  await page.waitForFunction(() => PDFED.pages[0].rot === 90, null, { timeout: 5000 });
  await page.waitForTimeout(500);
  const S1 = await page.evaluate(() => ({ wh: PDFED.pages.map(p => [Math.round(p.w), Math.round(p.h)]), rot: PDFED.pages.map(p => p.rot || 0), mode: PDFED.pages.map(p => p.mode).join(),
    anch: PDFED.pages[0].anchors.map(a => a.num).join() }));
  const t1 = await thumbWH(0);
  check('회전: ↻ 한 번 → 그 쪽만 세로(612×792)로, 미리보기도 세로', S1.wh[0].join() === '612,792' && S1.wh[1].join() === '792,612' && S1.rot.join() === '90,0,0' && t1[1] > t1[0], JSON.stringify({ ...S1, t1 }));
  check('회전: 돌려도 쪽 종류(문제)는 바뀌지 않음', S1.mode === 'prob,prob,prob', S1.mode);
  check('회전: 돌린 쪽에서 문항 번호를 찾음(5·6·7·11)', S1.anch.split(',').sort((a, b) => a - b).join() === '5,6,7,11', S1.anch);

  // 네 번 돌리면 원래대로(원래 좌표 복원)
  await page.evaluate(async () => { await pdfedRotate(0, 90); await pdfedRotate(0, 90); await pdfedRotate(0, 90); });
  const S2 = await page.evaluate(() => ({ wh: [Math.round(PDFED.pages[0].w), Math.round(PDFED.pages[0].h)].join(), rot: PDFED.pages[0].rot, frame: !!PDFED.pages[0].frame, anch: PDFED.pages[0].anchors.length }));
  check('회전: 네 번 돌리면 처음 상태로', S2.wh === '792,612' && S2.rot === 0 && !S2.frame && S2.anch === S0.anch[0], JSON.stringify(S2));

  // [↻ 전체 오른쪽으로] → 모두 돌고, 원래 바로 선 3쪽은 [↺]로 되돌린다(= 3쪽 ↻ 세 번)
  await page.click('#pdfed-rot-all-r');
  await page.waitForFunction(() => PDFED.pages.every(p => p.rot === 90), null, { timeout: 5000 });
  await page.evaluate(() => pdfedRotate(2, -90));
  await page.waitForTimeout(600);
  const S3 = await page.evaluate(() => ({ wh: PDFED.pages.map(p => [Math.round(p.w), Math.round(p.h)].join('x')).join(' '), rot: PDFED.pages.map(p => p.rot || 0).join() }));
  check('회전: [전체 오른쪽으로] + 한 쪽만 되돌리기', S3.wh === '612x792 612x792 612x792' && S3.rot === '90,90,0', JSON.stringify(S3));

  // 영역 인식: 돌린 쪽에서도 바로 선 쪽과 같은 자리·같은 번호
  await page.evaluate(() => pdfedToRegions());
  await page.waitForTimeout(300);
  const G = await page.evaluate(() => {
    const by = i => PDFED.regions.filter(r => r.page === i).sort((a, b) => (+a.num) - (+b.num)).map(r => ({ num: String(r.num), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) }));
    const cv = document.querySelector('#pdfed-canvas');
    return { p0: by(0), p1: by(1), p2: by(2), cv: [cv.width, cv.height], txt: pdfTextInRect(PDFED.pages[0], 30, 50, 260, 60) };
  });
  const near = (a, b) => a.length === b.length && a.every((r, k) => r.num === b[k].num && Math.abs(r.x - b[k].x) <= 3 && Math.abs(r.y - b[k].y) <= 3 && Math.abs(r.w - b[k].w) <= 4 && Math.abs(r.h - b[k].h) <= 4);
  check('회전: 돌린 쪽의 영역 = 바로 선 쪽의 영역(번호·자리)', G.p2.length === 4 && near(G.p0, G.p2) && near(G.p1, G.p2), JSON.stringify({ p0: G.p0, p2: G.p2 }));
  check('회전: 영역 화면도 세로로 그려짐', G.cv[1] > G.cv[0], G.cv.join('x'));
  check('회전: 돌린 쪽의 글자층도 제자리에서 읽힘', /Q5 line 1/.test(G.txt) && !/Q7/.test(G.txt), JSON.stringify(G.txt));

  // 영역 화면의 [↻ 이 쪽 회전]: 돌리면 영역을 다시 잡고, 세 번 더 돌리면 다시 4문항
  await page.click('#pdfed-rot-cur');
  await page.waitForFunction(() => PDFED.pages[0].rot === 180, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  const C1 = await page.evaluate(() => ({ rot: PDFED.pages[0].rot, cv: [document.querySelector('#pdfed-canvas').width, document.querySelector('#pdfed-canvas').height], others: PDFED.regions.filter(r => r.page !== 0).length }));
  check('회전(영역 화면): 이 쪽만 돌고 다른 쪽 영역은 그대로', C1.rot === 180 && C1.others === 8, JSON.stringify(C1));
  await page.evaluate(async () => { await pdfedRotateCur(90); await pdfedRotateCur(90); await pdfedRotateCur(90); });
  const C2 = await page.evaluate(() => ({ rot: PDFED.pages[0].rot, nums: PDFED.regions.filter(r => r.page === 0).map(r => +r.num).sort((a, b) => a - b).join() }));
  check('회전(영역 화면): 바로 세우면 다시 5·6·7·11', C2.rot === 90 && C2.nums === '5,6,7,11', JSON.stringify(C2));

  // 문항 추출: 잘린 그림이 바로 선 방향(가로로 긴 상자가 가로로)
  await page.evaluate(() => { PDFED.regions = PDFED.regions.filter(r => r.page === 0); const r = PDFED.regions.find(r => +r.num === 6); r.h = 792 - 430 + 10 - r.y; r.w = 212; r.exact = true; });   // 6번 영역을 상자까지 넓힘
  await page.evaluate(() => pdfedFinish());
  await page.waitForFunction(() => !document.querySelector('#pdfed-bg').classList.contains('show'), null, { timeout: 60000 });
  await page.waitForTimeout(500);
  const D = await page.evaluate(async () => {
    const ds = (state.bulkDrafts || []).filter(d => d && d.img);
    const d6 = ds.find(d => String(d.origNo || d.num || '') === '6') || ds[1];
    if (!d6) return { n: ds.length };
    const im = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = d6.img; });
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const cx = c.getContext('2d'); cx.drawImage(im, 0, 0);
    const px = cx.getImageData(0, 0, c.width, c.height).data;
    let longest = 0;                                            // 가장 긴 가로 검은 줄(상자 윗변) 길이
    for (let y = 0; y < c.height; y++) { let run = 0; for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (px[i] < 110 && px[i + 1] < 110 && px[i + 2] < 110) { run++; if (run > longest) longest = run; } else run = 0; } }
    return { n: ds.length, wh: [c.width, c.height], longest };
  });
  check('회전: 추출된 문항 그림이 바로 선 방향(상자가 가로로 길게)', D.n === 4 && D.longest >= 380, JSON.stringify(D));

  // ── ② HWP·HWPX 그림: 자르기·원본 크기는 그림 픽셀 × 75, 놓이는 크기와 무관 ──
  await page.evaluate(async () => {
    state.bulkDrafts = []; state.problems = []; state.cart = [];
    const mk = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const cx = cv.getContext('2d');
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.strokeStyle = '#000'; cx.lineWidth = 3; cx.strokeRect(4, 4, w - 8, h - 8);
      cx.beginPath(); cx.moveTo(4, 4); cx.lineTo(w - 4, h - 4); cx.stroke(); return cv.toDataURL('image/png'); };
    const imgs = [mk(400, 260), mk(1200, 700)];                  // 작은 그림 · 본문 폭보다 큰 그림(줄여서 놓임)
    for (let k = 1; k <= 2; k++) {
      const p = { id: 'h' + k, question: '그림과 같이 도형이 있다.\n[그림]\n' + k + '번 문제: 값을 구하시오.', choices: [], answer: '3', solution: '풀이', images: [imgs[k - 1]], imgN: 1,
        subject: '공통수학1', chapter: '다항식', section: '', grade: '고1', srcType: '기출', srcName: '그림', srcYear: '', difficulty: 3, tags: [], origNo: String(k), reviewed: true, createdAt: Date.now() + k, updatedAt: Date.now() + k };
      await saveProblem(p); state.problems.push(lightenProblem(p)); state.cart.push(p.id);
    }
    persistCart(); go('sheet'); renderSheet(); document.querySelector('#s-title').value = '그림 테스트';
  });
  const JSZip = require('jszip');
  const grab = async (sel, name) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(sel)]); const f = F(name); await dl.saveAs(f); return fs.readFileSync(f); };
  const zx = await JSZip.loadAsync(await grab('#btn-hwpx', 'pic.hwpx'));
  let xml = ''; for (const n of Object.keys(zx.files).filter(n => /section\d+\.xml$/.test(n))) xml += await zx.file(n).async('string');
  const xp = [...xml.matchAll(/<hp:pic [\s\S]*?<\/hp:pic>/g)].map(m => { const g = re => (m[0].match(re) || []).slice(1).map(Number);
    return { cur: g(/curSz width="(\d+)" height="(\d+)"/), clip: g(/imgClip left="(\d+)" top="(\d+)" right="(\d+)" bottom="(\d+)"/), dim: g(/imgDim dimwidth="(\d+)" dimheight="(\d+)"/) }; });
  const okPx = (pic, w, h) => pic && pic.clip.join() === [0, 0, w * 75, h * 75].join() && (!pic.dim || pic.dim.join() === [w * 75, h * 75].join());
  check('HWPX 그림: 자르기·원본 크기 = 픽셀 × 75 (400×260 → 30000×19500)', xp.length === 2 && okPx(xp[0], 400, 260) && okPx(xp[1], 1200, 700), JSON.stringify(xp));
  check('HWPX 그림: 놓이는 크기는 그대로(픽셀 × 50, 본문 폭 42000 이내)', xp.length === 2 && xp[0].cur.join() === '20000,13000' && xp[1].cur.join() === '42000,24500', JSON.stringify(xp.map(x => x.cur)));
  const hp = hwpPics(await grab('#btn-hwp', 'pic.hwp'));
  check('HWP(구버전 한글): 그림 레코드의 자르기 범위가 그림 전체(예전엔 놓이는 크기라 왼쪽 위만 확대됨)', hp.length === 2 && hp[0].crop.join() === '0,0,30000,19500' && hp[1].crop.join() === '0,0,90000,52500' && hp[0].curW === 20000 && hp[1].curW === 42000, JSON.stringify(hp));

  // ── ③ 중등·초등 과목 학기별 세분화 ──
  const P1 = await page.evaluate(() => {
    const subs = Object.keys(CURRICULUM), sel = document.querySelector('#b-subject');
    return { mid: subs.filter(s => /^중\d-\d$/.test(s)).join(), el: subs.filter(s => /^초\d-\d$/.test(s)).length, legacy: subs.includes('중등 수학') || subs.includes('초등 수학'),
      geo12: (CURRICULUM['중1-2']['기하'] || []).join(), groups: [...sel.querySelectorAll('optgroup')].map(g => g.label + ':' + g.children.length).join(' '), first: sel.options[0].value,
      units: unitSubs('중1-2', '기하', '기본 도형과 작도').length, el51: unitSubs('초5-1', '수와 연산', '약수와 배수').join() };
  });
  check('세분화: 과목 목록에 중1-1 … 중3-2, 초1-1 … 초6-2 (예전 한 덩어리 과목은 없음)', P1.mid === '중1-1,중1-2,중2-1,중2-2,중3-1,중3-2' && P1.el === 12 && !P1.legacy, JSON.stringify(P1));
  check('세분화: 중1-2 › 기하에 기본 도형·평면도형·입체도형, 유형도 딸려 옴', /기본 도형과 작도/.test(P1.geo12) && /입체도형의 겉넓이와 부피/.test(P1.geo12) && !/피타고라스/.test(P1.geo12) && P1.units >= 1 && P1.el51 === '2단원', JSON.stringify(P1));
  check('세분화: 과목 고르기가 고등/중등/초등 묶음으로', P1.groups === '고등:12 중등:6 초등:12' && P1.first === '수학(상)', P1.groups);

  // 예전 데이터(중등 수학·초등 수학)로 저장된 교육과정·단원 DB·문제 → 새로 열면 학기 과목으로
  await page.evaluate(async () => {
    const mk = (id, subject, chapter, section, more) => ({ id, question: id + ' 문제', choices: [], answer: '1', solution: '', images: [], subject, chapter, section, grade: '', srcType: '기출', srcName: '예전', srcYear: '',
      difficulty: 3, tags: [], origNo: '', reviewed: true, createdAt: 1000, updatedAt: 1000, ...(more || {}) });
    for (const p of [mk('m1', '중등 수학', '기하', '기본 도형과 작도'), mk('m2', '중등 수학', '기하', '피타고라스 정리'), mk('m3', '중등 수학', '문자와 식', '연립일차부등식'),
      mk('m4', '중등 수학', '기하', '내가 만든 단원'), mk('e1', '초등 수학', '수와 연산', '약수와 배수', { subsection: '5학년', utype: '공약수와 최대공약수' }), mk('e2', '초등 수학', '수와 연산', '덧셈과 뺄셈')]) await DB.put('problems', p);
    const cur = JSON.parse(JSON.stringify(CURRICULUM));
    Object.keys(cur).filter(s => /^[초중]\d-\d$/.test(s)).forEach(s => delete cur[s]);
    cur['중등 수학'] = { '기하': ['기본 도형과 작도', '피타고라스 정리', '내가 만든 단원'], '문자와 식': ['일차방정식', '연립일차부등식'] };
    cur['초등 수학'] = { '수와 연산': ['약수와 배수', '덧셈과 뺄셈'] };
    localStorage.setItem('sp-lab-curriculum', JSON.stringify(cur));
    const U = unitsOwnPreset(); Object.keys(U).filter(k => /^[초중]\d-\d\|/.test(k)).forEach(k => delete U[k]);
    U['중등 수학|기하|기본 도형과 작도'] = { '내 소단원': { '내 유형': [] } };
    U['초등 수학|수와 연산|약수와 배수'] = { '5학년': { '약수와 배수': [] } };
    localStorage.setItem('sp-lab-units', JSON.stringify(U));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof state !== 'undefined' && state.problems.some(p => p.id === 'm1' && p.subject === '중1-2'), null, { timeout: 15000 });
  await page.waitForTimeout(600);
  const M = await page.evaluate(async () => {
    const g = id => state.problems.find(p => p.id === id), d = async id => await DB.get('problems', id);
    const stored = JSON.parse(localStorage.getItem('sp-lab-curriculum')), U = JSON.parse(localStorage.getItem('sp-lab-units'));
    return { m1: [g('m1').subject, g('m1').chapter, (await d('m1')).subject, (await d('m1')).updatedAt > 1000].join(), m2: g('m2').subject, m3: [g('m3').subject, g('m3').chapter, g('m3').section].join('>'),
      m4: g('m4').subject, e1: [g('e1').subject, g('e1').subsection, (await d('e1')).subject].join(), e2: g('e2').subject,
      keepJD: JSON.stringify(CURRICULUM['중등 수학'] || null), keepEL: JSON.stringify(CURRICULUM['초등 수학'] || null),
      storedJD: JSON.stringify(stored['중등 수학'] || null), storedNew: !!stored['중1-2'] && !!stored['초5-1'],
      uMoved: Object.keys(U['중1-2|기하|기본 도형과 작도'] || {}).join(), uOld: !!U['중등 수학|기하|기본 도형과 작도'], uFill: Object.keys(U['중2-2|기하|피타고라스 정리'] || {}).length, uEl: Object.keys(U['초5-1|수와 연산|약수와 배수'] || {}).join(),
      toast: (document.querySelector('#toast') || {}).textContent || '' };
  });
  check('옮기기: 중등 수학 문제 → 중단원에 맞는 학기 과목(기본 도형 중1-2 · 피타고라스 중2-2), DB에도 저장', M.m1 === '중1-2,기하,중1-2,true' && M.m2 === '중2-2', JSON.stringify(M));
  check('옮기기: 연립일차부등식(지금은 고1) → 공통수학1 › 방정식과 부등식', M.m3 === '공통수학1>방정식과 부등식>연립일차부등식', M.m3);
  check('옮기기: 초등 수학 문제는 유형표 태그로 학기를 찾아(초5-1 · 2단원), 못 찾으면 그대로', M.e1 === '초5-1,2단원,초5-1' && M.e2 === '초등 수학', JSON.stringify([M.e1, M.e2]));
  check('옮기기: 직접 만든 중단원의 문제는 그대로 두고 그 과목만 목록에 남김', M.m4 === '중등 수학' && M.keepJD === '{"기하":["내가 만든 단원"]}' && /덧셈과 뺄셈/.test(M.keepEL || ''), JSON.stringify([M.keepJD, M.keepEL]));
  check('옮기기: 저장된 교육과정·단원 DB도 학기 과목으로(내가 고친 유형은 따라옴, 새 과목 유형 보충)', M.storedNew && M.uMoved === '내 소단원' && !M.uOld && M.uFill >= 1 && M.uEl === '2단원', JSON.stringify({ s: M.storedNew, a: M.uMoved, o: M.uOld, f: M.uFill, e: M.uEl }));
  check('옮기기: 옮긴 개수를 알려 줌', /학기별로 나뉘었습니다/.test(M.toast) && /4개/.test(M.toast), M.toast);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof state !== 'undefined' && state.problems.length >= 6, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  const M2 = await page.evaluate(async () => ({ at: (await DB.get('problems', 'm1')).updatedAt, subj: state.problems.map(p => p.subject).sort().join(), toast: (document.querySelector('#toast') || {}).textContent || '' }));
  check('옮기기: 한 번만(다시 열어도 또 옮기지 않음)', !/학기별로 나뉘었습니다/.test(M2.toast) && /중1-2/.test(M2.subj) && /중등 수학/.test(M2.subj), JSON.stringify(M2));

  // AI 분류 범위·해설 수준
  await page.addScriptTag({ path: path.join(__dirname, 'node_modules/katex/dist/katex.min.js') }).catch(() => {});
  const A = await page.evaluate(async () => {
    go('add'); setAddMode('bulk');
    const sel = document.querySelector('#b-subject'), box = document.querySelector('#b-scope');
    const set = v => { sel.value = v; sel.dispatchEvent(new Event('change')); };
    const out = {};
    set('수학Ⅰ'); out.autoOff = !box.checked && clsScope() === '';
    set('중1-2'); out.autoOn = box.checked && clsScope() === '중1-2';
    const pr = aiClassifyPrompt([{ i: 0, text: '직선 AB 와 반직선 AB' }], '', '중1-2'), prAll = aiClassifyPrompt([{ i: 0, text: 'x' }], '');
    out.scoped = /중1-2 > 기하/.test(pr) && !/공통수학1 >/.test(pr) && !/중2-2 >/.test(pr) && /반드시 "중1-2"/.test(pr) && /중학교 수학/.test(pr);
    out.all = /공통수학1 >/.test(prAll) && /중2-2 > 기하/.test(prAll) && /초5-1 >/.test(prAll) && /벡터가 아닙니다/.test(prAll);
    out.force = JSON.stringify(validClassify({ subject: '기하', chapter: '평면벡터', section: '벡터의 연산', difficulty: 2 }, '중1-2'));
    out.inScope = JSON.stringify(validClassify({ subject: '중등 수학', chapter: '기하', section: '기본 도형과 작도' }, '중1-2'));
    out.clueMid = unitKeywordOk('$\\overrightarrow{AB}$ 는 반직선이다', { subject: '중1-2', chapter: '기하' });          // 예전엔 벡터 단서에 걸려 평면벡터로 몰아감
    out.clueHigh = unitKeywordOk("$f'(1)$ 의 값", { subject: '수학Ⅱ', chapter: '함수의 극한과 연속' });
    // 일괄 저장: 범위가 켜져 있으면 다른 과목 추천·키워드는 쓰지 않고 공통 과목으로, 학년은 학기 과목에서
    const calls = []; const real = aiJsonCall;
    window.aiJsonCall = async (content) => { calls.push(content[0].text); return { items: [{ key: 'A', head: '', subject: '기하', chapter: '평면벡터', section: '벡터의 연산', difficulty: 2 }] }; };
    const res = await aiClassifyItems([{ i: 0, text: '직선 AB 위의 점' }], clsScope());
    const d1 = { text: '1. 직선 AB 위의 점', aiDone: true, choices: [] }; applyAiClassifyResult(d1, res.get(0), clsScope());
    window.aiJsonCall = real;
    out.callScoped = calls.length === 1 && /반드시 "중1-2"/.test(calls[0]);
    out.draft = [d1.aiSub, d1.aiChap || '', d1.aiSect || ''].join('|');
    state.bulkDrafts = [d1, { text: '2. 피타고라스 정리를 이용하여 빗변의 길이를 구하시오.', choices: [] }];
    document.querySelector('#b-srcname').value = '중1 프린트'; document.querySelector('#b-grade').value = '미지정';
    await saveBulk();
    const sv = state.problems.filter(p => p.srcName === '중1 프린트').map(p => [p.subject, p.grade].join('/'));
    out.saved = sv.join(' ');
    set('중1-2'); box.checked = false;                                  // 범위를 끄면 예전처럼 키워드·AI 추천 과목을 따른다
    state.bulkDrafts = [{ text: '3. 피타고라스 정리를 이용하여 높이를 구하시오.', choices: [] }];
    document.querySelector('#b-srcname').value = '섞인 자료';
    await saveBulk();
    out.free = state.problems.filter(p => p.srcName === '섞인 자료').map(p => p.subject).join();
    // 해설·쌍둥이·생성 프롬프트
    const q = { subject: '중1-2', chapter: '기하', section: '기본 도형과 작도', question: '삼각형의 넓이', choices: [] };
    const s1 = aiSolvePrompt(q), s2 = aiSolvePrompt({ ...q, subject: '공통수학1' }), s3 = srcFillPrompt({ ...q, subject: '초3-1' }), s4 = twinPrompt(q, 1, 0, 'same'), s5 = aiSolvePrompt({ ...q, subject: '중등 수학' });
    out.solveMid = /한국 중학교 수학/.test(s1) && /중학교 1학년 2학기 과정/.test(s1) && /아직 배우지 않은 단원/.test(s1) && /중2-2\([^)]*피타고라스 정리/.test(s1) && !/중1-1\(/.test(s1);
    out.solveHigh = /한국 고등학교 수학/.test(s2) && !/학기 과정/.test(s2);
    out.fillEl = /한국 초등학교 수학/.test(s3) && /초등학교 3학년 1학기 과정/.test(s3);
    out.twin = /한국 중학교 수학/.test(s4) && /중학교 1학년 2학기 과정/.test(s4);
    const s6 = twinRepairPrompt({ kind: '쌍둥이', question: '삼각형의 넓이', choices: [] }, null, null, null, { subject: '중1-2' }), s7 = twinRepairPrompt({ kind: '쌍둥이', question: 'q', choices: [] }, null, null, null, { subject: '대수' });
    out.repair = /중학교 1학년 2학기 과정/.test(s6) && !/학기 과정/.test(s7);
    out.legacy = /한국 중학교 수학/.test(s5) && /중학교에서 배우는 내용만/.test(s5);
    // LMS·한글 수식
    out.lms = [lmsLevel({ subject: '중1-2' }), lmsLevel({ subject: '초3-1' }), lmsLevel({ subject: '중등 수학' }), lmsLevel({ subject: '초등 수학' }), lmsLevel({ subject: '대수' })].join();
    const cands = lmsCandidates({ subject: '중1-2', chapter: '기하', section: '기본 도형과 작도' });
    out.cand = cands.length; out.tag = cands.length ? lmsTag({ subject: '중1-2' }, cands[0][0], cands[0][1]) : '';
    EQ_DIAG.unknown.clear();
    out.eq = latexToHwpEq('\\overleftrightarrow{AB} \\perp \\overrightarrow{CD}'); out.eqUnknown = [...EQ_DIAG.unknown].join();
    out.eqBack = hwpEqToLatex('dyad{AB}');
    return out;
  });
  check('분류 범위: 학기 과목을 고르면 [이 과목 안에서만 분류]가 자동으로 켜지고, 고등 과목은 꺼짐', A.autoOff && A.autoOn, JSON.stringify([A.autoOff, A.autoOn]));
  check('분류 범위: 켜면 AI에 그 과목 분류표만 보내고 과목을 고정', A.scoped && A.callScoped, JSON.stringify([A.scoped, A.callScoped]));
  check('분류 범위: 끄면 전체 과목(학기 과목 포함) + 반직선은 벡터가 아니라는 안내', A.all);
  check('분류 범위: AI가 다른 과목(기하 › 평면벡터)을 답해도 공통 과목으로', /"subject":"중1-2"/.test(A.force) && !/평면벡터/.test(A.force) && /기본 도형과 작도/.test(A.inScope) && A.draft === '중1-2||', JSON.stringify([A.force, A.inScope, A.draft]));
  check('분류 점검: 중등 과목엔 고등용 단서표를 쓰지 않음(반직선 화살표 ≠ 벡터), 고등은 그대로', A.clueMid === true && A.clueHigh === false, JSON.stringify([A.clueMid, A.clueHigh]));
  check('일괄 저장: 범위가 켜져 있으면 모두 공통 과목(중1-2) + 학년 자동(중1)', A.saved === '중1-2/중1 중1-2/중1', A.saved);
  check('일괄 저장: 범위를 끄면 예전처럼 키워드 추천 과목(피타고라스 → 중2-2)', A.free === '중2-2', A.free);
  check('AI 해설: 중1-2 문제는 "중학교 1학년 2학기까지 배운 내용만" + 아직 안 배운 단원 목록', A.solveMid && A.twin && A.fillEl && A.repair, JSON.stringify([A.solveMid, A.twin, A.fillEl, A.repair]));
  check('AI 해설: 고등 과목은 예전과 같고, 예전 중등 수학 문제도 중학교 수준으로', A.solveHigh && A.legacy, JSON.stringify([A.solveHigh, A.legacy]));
  check('LMS: 학기 과목도 학교급(중등·초등)으로 유형표를 찾음', A.lms === '중등,초등,중등,초등,고등' && A.cand >= 5 && A.tag === '중1', JSON.stringify([A.lms, A.cand, A.tag]));
  check('한글 수식: 직선 AB(\\overleftrightarrow) → dyad, 경고 없음, 되읽기', /dyad\s*\{\s*AB\s*\}/.test(A.eq) && /vec\s*\{\s*CD\s*\}/.test(A.eq) && A.eqUnknown === '' && /overleftrightarrow\{AB\}/.test(A.eqBack), JSON.stringify([A.eq, A.eqUnknown, A.eqBack]));

  check('페이지 JS 에러 없음', errors.length === 0, errors.join(' | ').slice(0, 300));
  console.log(fails ? `\n${fails}개 실패` : '\n전체 통과');
  await lab.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('TEST CRASH:', e); process.exit(2); });
