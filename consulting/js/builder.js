/* ═══ 진단 설계기: 과목 → (교육과정) → 정밀도 → 영역 체크 → 문항·시간·오차·응시료 ═══ */
(function () {
  const C = window.CATALOG, P = window.PRICING, $ = s => document.querySelector(s);
  if (!$('#builder-root')) return;
  const state = { subj: 'kor', curr: '2022', level: C.defaultLevel, sel: new Set() };
  const won = n => n.toLocaleString('ko-KR');
  const groupsOf = () => { const s = C.subjects[state.subj]; return s.curricula ? s.curricula[state.curr] : s.groups; };
  const areasOf = () => groupsOf().flatMap(g => g.areas.map(a => ({ ...a, group: g.name, mpi: g.mpi })));
  const presetsOf = () => { const p = C.presets[state.subj]; return Array.isArray(p) ? p : p[state.curr]; };
  const perLeaf = () => C.levels[state.level].n[state.subj];

  function summary() {
    const areas = areasOf().filter(a => state.sel.has(a.id)), k = perLeaf();
    const full = C.subjects[state.subj].full, isFull = !!full && areas.length > 0 && areas.length === areasOf().length;
    let n = areas.length * k, min = Math.round(areas.reduce((s, a) => s + k * a.mpi, 0));
    if (isFull) { n = full.n; min = full.min; }
    const price = areas.length ? P.total(state.subj, n) : 0;
    return { areas, n, min, price, isFull, perLeaf: k, seLeaf: P.se(isFull ? Math.round(full.n / areas.length) : k), seAll: P.se(n), ai: P.aiCost(n) };
  }
  function renderTabs() {
    $('#tabs').innerHTML = Object.entries(C.subjects).map(([k, s]) => `<button role="tab" data-subj="${k}" aria-selected="${k === state.subj}">${s.name}</button>`).join('');
    $('#curr-wrap').hidden = !C.subjects[state.subj].curricula;
    $('#subj-note').textContent = C.subjects[state.subj].note || '';
  }
  function renderLevel() {
    $('#level').innerHTML = '<i class="hl" aria-hidden="true"></i>' + Object.entries(C.levels).map(([k, l]) => `<button data-level="${k}" aria-pressed="${k === state.level}" title="${l.desc}">${l.name} ${l.n[state.subj]}문항</button>`).join('');
    moveHl();
  }
  function moveHl() {                                      // 켜진 버튼 자리로 하이라이트를 옮긴다(글자색은 버튼, 배경은 하이라이트가 담당)
    const on = $('#level [aria-pressed=true]'), hl = $('#level .hl'); if (!on || !hl) return;
    hl.style.width = on.offsetWidth + 'px'; hl.style.transform = `translateX(${on.offsetLeft - 3}px)`;
    requestAnimationFrame(() => $('#level').classList.add('ready'));
  }
  function renderPresets() { $('#presets').innerHTML = presetsOf().map((p, i) => `<button class="chip" data-preset="${i}">${p.name}</button>`).join(''); }
  function renderGroups() {
    const k = perLeaf();
    $('#groups').innerHTML = groupsOf().map((g, gi) => {
      const allOn = g.areas.every(a => state.sel.has(a.id));
      return `<div class="grp"><label class="gh"><input type="checkbox" data-group="${gi}" ${allOn ? 'checked' : ''}> ${g.name}<span class="cnt num">세부 ${g.areas.length}개 · 영역당 ${k}문항 ${Math.round(k * g.mpi)}분</span></label>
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
  function renderAll() { renderTabs(); renderLevel(); renderPresets(); renderGroups(); renderSummary(); }
  function summaryText() {
    const s = summary(), subj = C.subjects[state.subj];
    return ['[스터디피크 진단 설계]', `과목: ${subj.name}${subj.curricula ? ` (${state.curr} 개정)` : ''}`,
      `영역: ${s.isFull ? '전 영역 (수능형)' : s.areas.map(a => `${a.group} › ${a.name}`).join(', ')}`,
      `정밀도: ${C.levels[state.level].name} (세부 영역당 ${s.perLeaf}문항)`,
      `구성: ${s.n}문항 · 약 ${s.min}분 · 오차 ±${s.seAll.toFixed(0)}%p`, `응시료: ${won(s.price)}원`].join('\n');
  }
  let toastT;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
  async function copyText(txt) { try { await navigator.clipboard.writeText(txt); return true; } catch (e) { return false; } }
  function openDialog(title, desc, text) {
    $('#dlg-title').textContent = title; $('#dlg-desc').textContent = desc; $('#dlg-text').value = text;
    const d = $('#apply-dialog'); d.showModal ? d.showModal() : d.setAttribute('open', '');
  }
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-subj]'); if (!b) return; state.subj = b.dataset.subj; state.sel.clear(); renderAll(); });
  $('#curr').addEventListener('change', e => { state.curr = e.target.value; state.sel.clear(); renderPresets(); renderGroups(); renderSummary(); });
  $('#level').addEventListener('click', e => { const b = e.target.closest('[data-level]'); if (!b) return; state.level = b.dataset.level; document.querySelectorAll('#level [data-level]').forEach(x => x.setAttribute('aria-pressed', x === b)); moveHl(); renderGroups(); renderSummary(); });
  window.addEventListener('resize', moveHl);
  $('#presets').addEventListener('click', e => { const b = e.target.closest('[data-preset]'); if (!b) return; const p = presetsOf()[+b.dataset.preset]; state.sel = new Set(p.all ? areasOf().map(a => a.id) : p.ids); renderGroups(); renderSummary(); });
  $('#groups').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.area) { t.checked ? state.sel.add(t.dataset.area) : state.sel.delete(t.dataset.area); }
    else if (t.dataset.group) { groupsOf()[+t.dataset.group].areas.forEach(a => t.checked ? state.sel.add(a.id) : state.sel.delete(a.id)); }
    renderGroups(); renderSummary();
  });
  $('#copy-btn').addEventListener('click', async () => toast((await copyText(summaryText())) ? '구성 요약을 복사했습니다' : '복사하지 못했습니다. 신청 창에서 직접 복사해 주세요'));
  $('#apply-btn').addEventListener('click', async () => {
    const txt = summaryText();
    if (C.formUrl) { await copyText(txt); window.open(C.formUrl, '_blank', 'noopener'); toast('구성 요약을 복사했습니다. 신청서의 희망 영역 칸에 붙여 넣어 주세요'); }
    else openDialog('신청 양식 연결 전입니다', '아래 구성 요약을 복사해 문의 채널로 보내 주시면 같은 내용으로 접수합니다.', txt);
  });
  document.querySelectorAll('[data-consult]').forEach(b => b.addEventListener('click', () => {
    const c = C.consult[b.dataset.consult], url = C.consultUrl || C.formUrl;
    const txt = `[스터디피크 컨설팅 신청]\n상품: ${c.name} (${c.min}분)\n비용: ${won(c.price)}원`;
    if (url) window.open(url, '_blank', 'noopener'); else openDialog('컨설팅 신청 양식 연결 전입니다', '아래 내용을 복사해 문의 채널로 보내 주세요.', txt);
  }));
  $('#dlg-copy').addEventListener('click', async () => toast((await copyText($('#dlg-text').value)) ? '복사했습니다' : '복사하지 못했습니다. 글을 직접 선택해 복사해 주세요'));
  $('#dlg-close').addEventListener('click', () => $('#apply-dialog').close());
  document.querySelectorAll('[data-consult-price]').forEach(el => { const c = C.consult[el.dataset.consultPrice]; el.innerHTML = `${won(c.price)}원<small>${c.min}분</small>`; });
  window.BUILDER = { state, summary, renderAll };
  renderAll();
})();
