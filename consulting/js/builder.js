/* ═══ 진단 설계기: 학년 → 과목 → (교육과정) → 난도·정밀도 → 영역 체크 → 문항·시간·오차·응시료 → 결제 ═══ */
(function () {
  const C = window.CATALOG, P = window.PRICING, K = window.CAT, $ = s => document.querySelector(s);
  if (!$('#builder-root')) return;
  const state = { grade: C.defaultGrade, subj: 'kor', curr: C.grades[C.defaultGrade].curr || '2022', level: C.defaultLevel, difficulty: C.defaultDifficulty, sel: new Set() };
  const won = n => n.toLocaleString('ko-KR');
  const groupsOf = () => K.groups(state.subj, state.grade, state.curr);
  const areasOf = () => K.areas(state.subj, state.grade, state.curr);
  const presetsOf = () => K.presets(state.subj, state.grade, state.curr);
  const perLeaf = () => C.levels[state.level].n[state.subj];
  const spec = () => ({ grade: state.grade, subj: state.subj, curr: state.curr, level: state.level, difficulty: state.difficulty, areas: [...state.sel] });
  const summary = () => P.quote(spec());
  const isHighMath = () => state.subj === 'math' && K.band(state.grade) === 'high';

  function renderGrades() {
    $('#grades').innerHTML = Object.entries(C.grades).map(([k, g]) => `<button class="chip ${k === state.grade ? 'on' : ''}" data-grade="${k}" aria-pressed="${k === state.grade}">${g.name}</button>`).join('');
  }
  function renderTabs() {
    $('#tabs').innerHTML = Object.entries(C.subjects).map(([k, s]) => `<button role="tab" data-subj="${k}" aria-selected="${k === state.subj}">${s.name}</button>`).join('');
    $('#curr-wrap').hidden = !isHighMath();
    if (isHighMath()) $('#curr').value = state.curr;
  }
  function renderSeg(id, key, entries, label) {                    // 정밀도·난도 공용 토글(먹색 배경이 미끄러진다)
    $(id).innerHTML = '<i class="hl" aria-hidden="true"></i>' + entries.map(([k, l]) => `<button data-${key}="${k}" aria-pressed="${k === state[key]}" title="${l.desc}">${label(k, l)}</button>`).join('');
    moveHl(id);
  }
  function renderLevel() { renderSeg('#level', 'level', Object.entries(C.levels), (k, l) => `${l.name} ${l.n[state.subj]}문항`); }
  function renderDiff() { renderSeg('#diff', 'difficulty', Object.entries(C.difficulty), (k, l) => l.name); }
  function moveHl(id) {
    const box = $(id), on = box && box.querySelector('[aria-pressed=true]'), hl = box && box.querySelector('.hl'); if (!on || !hl) return;
    hl.style.width = on.offsetWidth + 'px'; hl.style.transform = `translateX(${on.offsetLeft - 3}px)`;
    requestAnimationFrame(() => box.classList.add('ready'));
  }
  function renderPresets() { $('#presets').innerHTML = presetsOf().map((p, i) => `<button class="chip" data-preset="${i}">${p.name}</button>`).join(''); }
  function renderGroups() {
    const k = perLeaf(), tf = C.difficulty[state.difficulty].time;
    $('#groups').innerHTML = groupsOf().map((g, gi) => {
      const allOn = g.areas.every(a => state.sel.has(a.id));
      return `<div class="grp"><label class="gh"><input type="checkbox" data-group="${gi}" ${allOn ? 'checked' : ''}> ${g.name}<span class="cnt num">세부 ${g.areas.length}개 · 영역당 ${k}문항 ${Math.round(k * g.mpi * tf)}분</span></label>
        <div class="areas">${g.areas.map(a => `<label class="area ${state.sel.has(a.id) ? 'on' : ''}"><input type="checkbox" data-area="${a.id}" ${state.sel.has(a.id) ? 'checked' : ''}> ${a.name} ${a.tag ? `<span class="tag">${a.tag}</span>` : ''}<span class="m num">${k}문항</span></label>`).join('')}</div></div>`;
    }).join('');
  }
  let shown = { n: 0, min: 0, price: 0 };
  function tween(key, to, el, fmt) {                       // 숫자가 굴러가며 바뀜(모션 줄이기면 즉시)
    const from = shown[key]; shown[key] = to;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || from === to) { el.innerHTML = fmt(to); return; }
    const t0 = performance.now(), dur = 420;
    (function step(t) { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.innerHTML = fmt(Math.round(from + (to - from) * e)); if (p < 1) requestAnimationFrame(step); })(t0);
  }
  function renderSummary() {
    const s = summary();
    $('#sel').innerHTML = s.areas.length ? s.areas.map(a => `<span>${a.group} › ${a.name}</span>`).join('') : '<p class="empty">아직 고른 영역이 없습니다. 왼쪽에서 영역에 표시하거나 추천 구성을 눌러 보세요.</p>';
    $('#sel-meta').textContent = `${C.grades[state.grade].name} · ${C.subjects[state.subj].name}${isHighMath() ? ` (${state.curr} 개정)` : ''} · ${C.difficulty[state.difficulty].name} 난도 · ${C.levels[state.level].name} 정밀도`;
    tween('n', s.n, $('#k-n'), v => v);
    tween('min', s.min, $('#k-min'), v => `${v}<small>분</small>`);
    tween('price', s.price, $('#k-price'), v => `${won(v)}<small>원</small>`);
    const acc = $('#acc');
    if (!s.areas.length) acc.innerHTML = '영역을 고르면 측정 오차가 계산됩니다.';
    else {
      const grade = s.seLeaf <= 11.5 ? '<span class="tag ok">단독 판정</span>' : s.seLeaf <= 15 ? '<span class="tag">수준 구분</span>' : '<span class="tag warn">경향 파악</span>';
      acc.innerHTML = `세부 영역당 <b>${s.isFull ? '약 ' : ''}${s.isFull ? Math.round(s.n / s.areas.length) : s.perLeaf}문항</b> → 정답률 오차 <span class="v">±${s.seLeaf.toFixed(0)}%p</span> ${grade}<br>선택 전체 <b>${s.n}문항</b> → 오차 <span class="v">±${s.seAll.toFixed(0)}%p</span>`;
    }
    $('#apply-btn').disabled = $('#copy-btn').disabled = !s.areas.length;
    document.querySelectorAll('#presets .chip').forEach((c, i) => {
      const p = presetsOf()[i], ids = p.all ? areasOf().map(a => a.id) : p.ids;
      c.classList.toggle('on', ids.length === s.areas.length && ids.every(id => state.sel.has(id)));
    });
  }
  function renderAll() { renderGrades(); renderTabs(); renderLevel(); renderDiff(); renderPresets(); renderGroups(); renderSummary(); }
  function summaryText() {
    const s = summary(), subj = C.subjects[state.subj];
    return ['[스터디피크 진단 설계]', `학년: ${C.grades[state.grade].name}`, `과목: ${subj.name}${isHighMath() ? ` (${state.curr} 개정)` : ''}`,
      `영역: ${s.isFull ? '전 영역 (수능형)' : s.areas.map(a => `${a.group} › ${a.name}`).join(', ')}`,
      `난도: ${C.difficulty[state.difficulty].name}`, `정밀도: ${C.levels[state.level].name} (세부 영역당 ${s.perLeaf}문항)`,
      `구성: ${s.n}문항 · 약 ${s.min}분 · 오차 ±${s.seAll.toFixed(0)}%p`, `응시료: ${won(s.price)}원`].join('\n');
  }
  let toastT;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
  async function copyText(txt) { try { await navigator.clipboard.writeText(txt); return true; } catch (e) { return false; } }
  function openDialog(title, desc, text) {
    $('#dlg-title').textContent = title; $('#dlg-desc').textContent = desc; $('#dlg-text').value = text;
    const d = $('#apply-dialog'); d.showModal ? d.showModal() : d.setAttribute('open', '');
  }
  function setGrade(g) {
    state.grade = g; state.curr = C.grades[g].curr || state.curr; state.sel.clear(); renderAll();
  }
  $('#grades').addEventListener('click', e => { const b = e.target.closest('[data-grade]'); if (!b) return; setGrade(b.dataset.grade); });
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-subj]'); if (!b) return; state.subj = b.dataset.subj; state.sel.clear(); renderAll(); });
  $('#curr').addEventListener('change', e => { state.curr = e.target.value; state.sel.clear(); renderPresets(); renderGroups(); renderSummary(); });
  function segClick(id, key, after) {
    $(id).addEventListener('click', e => { const b = e.target.closest(`[data-${key}]`); if (!b) return; state[key] = b.dataset[key]; $(id).querySelectorAll(`[data-${key}]`).forEach(x => x.setAttribute('aria-pressed', x === b)); moveHl(id); after(); });
  }
  segClick('#level', 'level', () => { renderGroups(); renderSummary(); });
  segClick('#diff', 'difficulty', () => { renderGroups(); renderSummary(); });
  window.addEventListener('resize', () => { moveHl('#level'); moveHl('#diff'); });
  $('#presets').addEventListener('click', e => { const b = e.target.closest('[data-preset]'); if (!b) return; const p = presetsOf()[+b.dataset.preset]; state.sel = new Set(p.all ? areasOf().map(a => a.id) : p.ids); renderGroups(); renderSummary(); });
  $('#groups').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.area) { t.checked ? state.sel.add(t.dataset.area) : state.sel.delete(t.dataset.area); }
    else if (t.dataset.group) { groupsOf()[+t.dataset.group].areas.forEach(a => t.checked ? state.sel.add(a.id) : state.sel.delete(a.id)); }
    renderGroups(); renderSummary();
  });
  $('#copy-btn').addEventListener('click', async () => toast((await copyText(summaryText())) ? '구성 요약을 복사했습니다' : '복사하지 못했습니다. 신청 창에서 직접 복사해 주세요'));
  // 신청: 설계 사양을 저장하고 결제 페이지로. (예전 방식) formUrl이 있으면 요약을 복사해 폼을 연다
  $('#apply-btn').addEventListener('click', async () => {
    if (C.formUrl) { const txt = summaryText(); await copyText(txt); window.open(C.formUrl, '_blank', 'noopener'); toast('구성 요약을 복사했습니다. 신청서의 희망 영역 칸에 붙여 넣어 주세요'); return; }
    const sp = spec(); sp.summary = summaryText(); sp.savedAt = Date.now();
    try { localStorage.setItem('cs-spec', JSON.stringify(sp)); } catch (e) {}
    location.href = 'checkout.html';
  });
  document.querySelectorAll('[data-consult]').forEach(b => b.addEventListener('click', () => {
    const c = C.consult[b.dataset.consult], url = C.consultUrl || C.formUrl;
    const txt = `[스터디피크 컨설팅 신청]\n상품: ${c.name} (${c.min}분)\n비용: ${won(c.price)}원`;
    if (url) window.open(url, '_blank', 'noopener'); else openDialog('컨설팅 신청 양식 연결 전입니다', '아래 내용을 복사해 문의 채널로 보내 주세요. 진단 결제 뒤 내 페이지에서도 신청할 수 있습니다.', txt);
  }));
  $('#dlg-copy').addEventListener('click', async () => toast((await copyText($('#dlg-text').value)) ? '복사했습니다' : '복사하지 못했습니다. 글을 직접 선택해 복사해 주세요'));
  $('#dlg-close').addEventListener('click', () => $('#apply-dialog').close());
  document.querySelectorAll('[data-consult-price]').forEach(el => { const c = C.consult[el.dataset.consultPrice]; el.innerHTML = `${won(c.price)}원<small>${c.min}분</small>`; });
  window.BUILDER = { state, summary, renderAll, setGrade, spec };
  // 결제 페이지에서 "구성 바꾸기"로 돌아온 경우 저장된 사양을 복원한다
  try {
    const saved = JSON.parse(localStorage.getItem('cs-spec') || 'null');
    if (saved && location.hash === '#builder' && C.grades[saved.grade] && C.subjects[saved.subj]) {
      state.grade = saved.grade; state.subj = saved.subj; state.curr = saved.curr || state.curr; state.level = C.levels[saved.level] ? saved.level : state.level;
      state.difficulty = C.difficulty[saved.difficulty] ? saved.difficulty : state.difficulty; state.sel = new Set(saved.areas || []);
    }
  } catch (e) {}
  renderAll();
})();
