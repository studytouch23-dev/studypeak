// smoke89: 국어 랩 개념어 태그 — 백업에 실린 tags(직유·은유 …)를 가져오고, 문제 검색에서 개념어로 좁히고, 문항에 #태그 칩, 고치기에서 태그 편집, 백업으로 다시 나감
//          악성 태그(따옴표·꺾쇠)는 글자만 남겨 스크립트가 돌지 않는다
const { openKor } = require('../tools/_common.js');
let fails = 0;
const check = (n, ok, x) => { console.log((ok?'PASS':'FAIL'), n, x!==undefined?('— '+x):''); if(!ok) fails++; };
(async () => {
  const lab = await openKor(); const page = lab.page; const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  const r = await page.evaluate(async () => {
    window.__pwned = 0; const out = {};
    const src = { name: '2024학년도 6월 학력평가 (고2)', kind: '학력평가', year: '2024', month: 6, grade: '고2' };
    const bk = { app: 'sp-korlab', version: 2, passages: [{ id: 'gp1', title: '김광균 「추일서정」', cat: '문학', sub: '현대시', body: '낙엽은 폴-란드 망명정부의 지폐', range: [16, 18], src, tags: ['직유', '은유'] }],
      items: [{ id: 'gi1', passageId: 'gp1', num: 16, stem: '윗글의 표현상 특징으로 적절한 것은?', choices: ['① 직유', '② 은유', '③ 반어', '④ 역설', '⑤ 설의'], answer: '②', typeId: 'L03', src, tags: ['은유', '직유', '은유'] },
              { id: 'gi2', passageId: 'gp1', num: 17, stem: '㉠의 의미로 적절한 것은?', choices: ['① 가', '② 나', '③ 다', '④ 라', '⑤ 마'], answer: '①', typeId: 'L05', src, tags: ['감각적 심상', `x'><img src=x onerror=window.__pwned++>`] },
              { id: 'gi3', passageId: 'gp1', num: 18, stem: '<보기>를 참고하여 감상한 것은?', choices: ['① 가', '② 나', '③ 다', '④ 라', '⑤ 마'], answer: '③', typeId: 'L07', src }] };
    await importBackup(new File([JSON.stringify(bk)], 'b.json'));
    const i1 = K.items.find(i => i.id === 'gi1'), i2 = K.items.find(i => i.id === 'gi2');
    out.imp = { t1: (i1.tags || []).join(), t2: (i2.tags || []).join('|'), p: (K.passages[0].tags || []).join(), none: !('tags' in K.items.find(i => i.id === 'gi3')) };
    go('items');
    out.opts = [...document.querySelectorAll('#if-tag option')].map(o => o.textContent).join('|');
    out.chips = document.querySelectorAll('#view-items .chip.tag').length;
    const sel = $('#if-tag'); sel.value = '직유'; sel.onchange();
    out.byTag = document.querySelectorAll('#view-items .qitem').length + '/' + K.fiList.map(i => i.num).join();
    K.fi.tag = ''; go('set', 'gp1');
    const chip = [...document.querySelectorAll('#view-set .chip.tag')].find(c => c.textContent === '#감각적 심상'); chip.click();
    out.chipClick = K.view + ':' + K.fi.tag + ':' + K.fiList.length;
    K.fi.tag = ''; K.fi.q = '은유'; renderItems(); out.search = K.fiList.length + ':' + K.fiList[0].id + ':' + $('#if-n').textContent; K.fi.q = '';
    go('set', 'gp1'); K.editing = true; renderSet();
    const box = document.querySelector('[data-edit="gi3"]'); $('.e-tags', box).value = '반어, 역설 ,반어,'; 
    const box1 = document.querySelector('[data-edit="gi1"]'); $('.e-tags', box1).value = '';
    await saveSetEdit();
    out.edit = { t3: (K.items.find(i => i.id === 'gi3').tags || []).join(), t1: 'tags' in K.items.find(i => i.id === 'gi1') };
    out.exp = ((await DB.get('items', 'gi3')).tags || []).join();      // 백업 내려받기는 K.items 를 그대로 싣는다
    out.pwned = window.__pwned;
    await wipeAll(); return out;
  });
  check('가져오기: 태그는 겹치지 않게, 악성 글자는 걷어 냄(30자까지), 태그 없는 문항은 그대로', r.imp.t1 === '은유,직유' && r.imp.t2 === '감각적 심상|ximg src=x onerror=window.__pw' &&  r.imp.p === '직유,은유' && r.imp.none, JSON.stringify(r.imp));
  check('문제 검색: 개념어 고르기(문항 수 함께) · 문항마다 #태그 칩', r.opts === '개념어 전체|감각적 심상 (1)|은유 (1)|직유 (1)|ximg src=x onerror=window.__pw (1)' && r.chips === 4, r.opts + ' / ' + r.chips);
  check('개념어로 좁히기', r.byTag === '1/16', r.byTag);
  check('세트 화면의 #태그 칩을 누르면 그 개념어 문항 검색으로', r.chipClick === 'items:감각적 심상:1', r.chipClick);
  check('낱말 검색에 태그도 걸림 — 태그가 붙은 문항이 맨 앞, 지문 색인어로 걸린 문항은 뒤에', r.search.startsWith('3:gi1:3문항 (문항 글 1 · 딸린 지문 2)'), r.search);
  check('고치기: 쉼표로 태그 편집(겹침·빈칸 정리), 비우면 태그 칸 지움', r.edit.t3 === '반어,역설' && r.edit.t1 === false, JSON.stringify(r.edit));
  check('저장소(IndexedDB)에 태그가 저장됨 → 백업에도 실림', r.exp === '반어,역설', r.exp);
  check('스크립트 실행 없음 · 페이지 오류 없음', r.pwned === 0 && errors.length === 0, r.pwned + ' ' + errors.join(' / '));
  await lab.close();
  console.log(fails ? `\n${fails}개 실패` : '\n전체 통과'); process.exit(fails ? 1 : 0);
})();
