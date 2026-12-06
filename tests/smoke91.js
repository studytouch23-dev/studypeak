// smoke91: 국어 랩 검색·색인 — 본문의 제재·인물·개념어·시어가 통합 검색·지문·작품·문제 검색에 모두 걸린다
//   · 밑줄·형광펜·줄 이음 표시가 낱말 사이에 끼어도, 띄어쓰기가 달라도(정 반 합), 낱말 여러 개(헤겔 칸트 = 둘 다 있는 것)
//   · 지문의 요약·색인어(tags)도 검색, 문제 검색은 딸린 지문까지(문항 글에 있는 것이 앞)
//   · 색인어: 고치기에서 적기(직접 적은 것은 AI가 덮지 않음) · 세트 화면 칩 → 통합 검색 · 빈 검색 = 색인(가나다)
//   · AI(스텁): 🤖 유형 분류가 색인어를 채움 · [🤖 색인어 채우기]가 색인어 없는 지문만 4개씩 묶어 채움 · 악성 글자는 걷어 냄
const { openKor } = require('../tools/_common.js');
let fails = 0;
const check = (n, ok, x) => { console.log((ok ? 'PASS' : 'FAIL'), n, x !== undefined ? ('— ' + x) : ''); if (!ok) fails++; };
(async () => {
  const lab = await openKor(); const page = lab.page; const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  const r = await page.evaluate(async () => {
    window.__pwned = 0; const out = {};
    const src = { name: '2025학년도 9월 모의평가 (고3)', kind: '모의평가', year: '2025', month: 9, grade: '고3' };
    const ch = ['① 가', '② 나', '③ 다', '④ 라', '⑤ 마'];
    const bk = { app: 'sp-korlab', version: 2, passages: [
      { id: 'p1', title: '변증법의 구조', cat: '독서', sub: '인문', range: [1, 2], src, summary: '절대정신의 자기 전개를 설명한 글',
        body: '근대 철학에서 칸트는 이성의 한계를 물었다. 헤\uE001겔은 이를 넘어 {u}정{h1#2}반{/h}합{/u}의 변증법을 내세웠다.\n그는 대립이 더 높은 단계에서 {[:A}지양{/[}된다고 보았다.' },
      { id: 'p2', title: '정지용 「유리창 1」', author: '정지용', cat: '문학', sub: '현대시', range: [3, 4], src,
        body: '유리에 차고 슬픈 것이 어른거린다.\n열없이 붙어 서서 입김을 흐리우니\n물먹은 별이, 반짝, {b}보석{/b}처럼 박힌다.' },
      { id: 'p3', title: '빛의 굴절', cat: '독서', sub: '과학/기술', range: [5, 6], src, body: '빛은 매질이 바뀌면 꺾인다. 스넬의 법칙이 이를 설명한다.' } ],
      items: [
        { id: 'i1', passageId: 'p1', num: 1, stem: '윗글의 내용과 일치하지 않는 것은?', choices: ch, answer: '①', typeId: 'R01', src },
        { id: 'i2', passageId: 'p1', num: 2, stem: '헤겔의 입장에서 칸트를 비판한 것으로 적절한 것은?', choices: ch, answer: '②', typeId: 'R05', src },
        { id: 'i3', passageId: 'p2', num: 3, stem: '윗글에 대한 이해로 적절한 것은?', choices: ch, answer: '②', typeId: 'L01', src },
        { id: 'i5', passageId: 'p3', num: 5, stem: '윗글을 이해한 내용으로 적절한 것은?', choices: ch, answer: '③', typeId: 'R01', src } ] };
    await importBackup(new File([JSON.stringify(bk)], 'b.json'));
    const gs = q => { $('#gsearch').value = q; $('#gsearch').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      return [document.querySelectorAll('#s-passages .todo').length, document.querySelectorAll('#s-items .qitem').length].join('/'); };
    const pf = q => { K.f.q = q; go('passages'); const n = document.querySelectorAll('#view-passages .pcard').length; K.f.q = ''; return n; };
    const fi = q => { K.fi.q = q; go('items'); const v = K.fiList.map(i => i.num).join(); K.fi.q = ''; return v; };
    // 1) 본문 낱말 — 표시 기호·줄 이음 사이에 끼어도
    out.g = {}; for (const q of ['헤겔', '정반합', '칸트', '지양', '입김', '보석', '물먹은 별', '스넬']) out.g[q] = gs(q);
    out.head = $('#view-search .vd').textContent.replace(/\s+/g, ' ');
    out.sp = [gs('정 반 합'), gs('헤겔 칸트'), gs('헤겔 보석'), gs('절대정신')];
    out.pf = ['헤겔', '정반합', '보석', '헤겔 칸트', '헤겔 보석'].map(pf).join();
    out.fi = ['헤겔', '보석', '칸트 비판', '스넬'].map(fi).join(' | ');
    // 2) 색인어 고치기 → 세트 화면 칩 → 통합 검색 / 빈 검색 = 색인
    go('set', 'p3'); K.editing = true; renderSet();
    $('#ed-tags').value = '굴절, 스넬의 법칙 ,굴절,, 광학'; await saveSetEdit();
    const p3 = K.passages.find(p => p.id === 'p3'); out.edit = [p3.tags.join('|'), p3.tagsBy].join(';');
    out.setChips = [...document.querySelectorAll('#set-index .chip.ix')].map(c => c.textContent).join('|');
    document.querySelector('#set-index .chip.ix').click();
    out.chipGo = K.view + ':' + K.gq + ':' + document.querySelectorAll('#s-passages .todo').length + ':' + document.querySelectorAll('#s-index .chip.ix').length;
    out.optics = gs('광학');                                     // 본문에 없는 낱말도 색인어로
    gs(''); out.ix = { view: K.view, chips: [...document.querySelectorAll('#s-index .chip.ix')].map(c => c.firstChild.textContent).join('|'), fill: !!$('#btn-ixfill') };
    // 3) AI 스텁: 유형 분류가 색인어 채움 · 색인어 채우기는 색인어 없는 지문만, 직접 적은 것은 그대로
    localStorage.setItem('sp-lab-apikey', 'sk-ant-api03-test');
    const calls = [];
    SPAI.json = async (content, max, opts) => {
      const t = content[0].text; calls.push(t);
      if (/22유형/.test(t)) return { cat: '독서', sub: '인문', title: '헤겔의 변증법', tags: ['헤겔', '변증법', '정반합', '독일 관념론'], items: [{ num: 1, type: 'R01' }, { num: 2, type: 'R05' }] };
      if (/색인을 만든다/.test(t)) {
        const n = (t.match(/\[지문 \d\]/g) || []).length;
        return { sets: Array.from({ length: n }, (_, k) => ({ no: k + 1, tags: /유리창/.test(t) ? ['정지용', '유리창', '별', `x"><img src=x onerror=window.__pwned++>`] : ['?'] })) };
      }
      return {};
    };
    await classifySetBtn('p1');
    const p1 = K.passages.find(p => p.id === 'p1'); out.cls = [(p1.tags || []).join('|'), p1.tagsBy, /\[색인어 규칙\]/.test(calls[0])].join(';');
    out.clsSearch = gs('독일 관념론');
    gs(''); $('#btn-ixfill').click(); await new Promise(res => { const w = () => SPAI.state.running ? setTimeout(w, 30) : res(); setTimeout(w, 30); });
    await new Promise(res => setTimeout(res, 100));
    const p2 = K.passages.find(p => p.id === 'p2');
    out.fill = { calls: calls.length, batchHasP1: /칸트/.test(calls[1] || ''), p2: (p2.tags || []).join('|'), by: p2.tagsBy, p3: K.passages.find(p => p.id === 'p3').tags.join('|'), btn: !!$('#btn-ixfill') };
    out.fillSearch = gs('유리창');
    // 4) 백업으로 다시 나가고 들어와도 색인어·누가 적었는지 남음
    const back = { app: 'sp-korlab', version: 2, passages: K.passages, items: K.items };
    await wipeAll(); await importBackup(new File([JSON.stringify(back)], 'b2.json'));
    out.round = K.passages.map(p => p.id + ':' + (p.tagsBy || '-') + ':' + (p.tags || []).length).sort().join(' ');
    out.pwned = window.__pwned;
    await wipeAll(); return out;
  });
  const g = r.g;
  check('통합 검색: 본문의 인물·제재(밑줄·형광펜·줄 이음 표시 사이에 끼어도)', g['헤겔'] === '1/2' && g['정반합'] === '1/2' && g['칸트'] === '1/2' && g['지양'] === '1/2' && g['스넬'] === '1/1', JSON.stringify(g));
  check('통합 검색: 시어(문학 본문)', g['입김'] === '1/1' && g['보석'] === '1/1' && g['물먹은 별'] === '1/1', JSON.stringify(g));
  check('통합 검색 머리말: 시험지·색인어·지문·문항 수', r.head.includes('“스넬” — 시험지 0 · 색인어 0 · 지문·작품 1 · 문항 1'), r.head);
  check('띄어쓰기 무시 · 낱말 여러 개는 모두 들어 있는 것만 · 요약도 검색', r.sp.join() === '1/2,1/2,0/0,1/2', r.sp.join());
  check('지문·작품 목록 검색도 같은 규칙', r.pf === '1,1,1,1,0', r.pf);
  check('문제 검색: 딸린 지문 본문으로도 찾고, 발문에 낱말이 있는 문항이 앞', r.fi === '2,1 | 3 | 2 | 5', r.fi);
  check('고치기: 색인어 쉼표로 적기(겹침·빈칸 정리), 직접 적음 표시', r.edit === '굴절|스넬의 법칙|광학;user', r.edit);
  check('세트 화면: 색인어 칩', r.setChips === '🔖 굴절|🔖 스넬의 법칙|🔖 광학', r.setChips);
  check('색인어 칩을 누르면 그 낱말로 통합 검색', r.chipGo === 'search:굴절:1:1', r.chipGo);
  check('본문에 없는 낱말도 색인어로 찾음', r.optics === '1/1', r.optics);
  check('빈 검색 = 색인(가나다순) · 색인어 채우기 단추', r.ix.view === 'search' && r.ix.chips === '🔖 광학|🔖 굴절|🔖 스넬의 법칙' && r.ix.fill, JSON.stringify(r.ix));
  check('🤖 유형 분류가 색인어도 채움(프롬프트에 색인어 규칙)', r.cls === '헤겔|변증법|정반합|독일 관념론;ai;true', r.cls);
  check('AI 색인어(본문에 없는 낱말)로도 찾음', r.clsSearch === '1/2', r.clsSearch);
  check('🤖 색인어 채우기: 색인어 없는 지문만 · 직접 적은 색인어는 그대로 · 악성 글자 걷어 냄(AI 색인어는 15자까지)', r.fill.calls === 2 && !r.fill.batchHasP1 && r.fill.p2 === '정지용|유리창|별|ximg src=x o' && r.fill.by === 'ai' && r.fill.p3 === '굴절|스넬의 법칙|광학' && !r.fill.btn, JSON.stringify(r.fill));
  check('채운 색인어로 검색', r.fillSearch === '1/1', r.fillSearch);
  check('백업을 거쳐도 색인어와 누가 적었는지 남음', r.round === 'p1:ai:4 p2:ai:4 p3:user:3', r.round);
  check('스크립트 실행 없음 · 페이지 오류 없음', r.pwned === 0 && errors.length === 0, r.pwned + ' ' + errors.join(' / '));
  await lab.close();
  console.log(fails ? `\n${fails}개 실패` : '\n전체 통과'); process.exit(fails ? 1 : 0);
})();
