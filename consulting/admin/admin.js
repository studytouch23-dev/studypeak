/* ═══ 운영진 대시보드: 개요 · 주문(상세 서랍: 사양·결제·생성 작업·문항·응시 결과·메모·상태·환불) · 가입자(권한) ═══
 * 데이터는 전부 Supabase RPC(cs_admin_*)와 RLS(운영진만 읽기/수정)로 지킨다. 환불·재생성은 Edge Function 호출.
 */
(async function () {
  const $ = s => document.querySelector(s), esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const won = n => Number(n || 0).toLocaleString('ko-KR'), C = window.CATALOG;
  const ST = { pending: '미결제', paid: '결제됨', generating: '생성 중', ready: '응시 가능', in_progress: '응시 중', submitted: '제출', failed: '생성 실패', cancelled: '취소', refunded: '환불' };
  const fmt = d => d ? new Date(d).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2200); }

  const user = await DB.requireAuth('admin/index.html');
  if (!(await DB.isAdmin())) { $('#g-p').textContent = '운영진 권한이 없는 계정입니다 (' + user.email + '). 운영진 지정은 Supabase에서 cs_profiles.role 을 admin 으로 바꾸거나, 기존 운영진이 가입자 화면에서 지정합니다.'; return; }
  $('#gate').hidden = true; $('#shell').hidden = false; $('#who').textContent = user.email;
  $('#out').addEventListener('click', async () => { await DB.signOut(); location.href = '../index.html'; });

  // 보기 전환
  document.querySelectorAll('.sb nav button').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));
  function show(v) { document.querySelectorAll('.sb nav button').forEach(b => b.classList.toggle('on', b.dataset.view === v)); document.querySelectorAll('.view').forEach(s => s.hidden = s.id !== 'v-' + v); if (v === 'orders') loadOrders(); if (v === 'users') loadUsers(); if (v === 'home') loadHome(); }

  // ── 개요: 매출 카드(14일 막대) · 진행 깔때기 · 숫자 띠 · 처리 중/최근 리포트 ──
  const day = d => { const x = new Date(d); return `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`; };
  const PAID = ['paid', 'generating', 'ready', 'in_progress', 'submitted', 'failed'];   // 결제가 살아 있는 주문(환불·취소 제외)
  function revCard(s, all) {
    const now = new Date(), days = [...Array(14)].map((_, i) => { const d = new Date(now); d.setDate(now.getDate() - 13 + i); return d; });
    const sum = Object.fromEntries(days.map(d => [day(d), 0]));
    all.filter(o => o.paid_at && PAID.includes(o.status)).forEach(o => { const k = day(o.paid_at); if (k in sum) sum[k] += Number(o.amount || 0); });
    const vals = days.map(d => sum[day(d)]), max = Math.max(1, ...vals), W = 14 * 20, H = 64;
    const bars = vals.map((v, i) => { const h = v ? Math.max(4, Math.round(v / max * (H - 6))) : 2; return `<rect class="growy" x="${i * 20 + 3}" y="${H - h}" width="14" height="${h}" rx="3" fill="${i === 13 ? '#9BE3C6' : v ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.14)'}" style="--d:${i * 25}ms"><title>${days[i].getMonth() + 1}/${days[i].getDate()} · ${won(v)}원</title></rect>`; }).join('');
    const paid = all.filter(o => PAID.includes(o.status)), avg = paid.length ? Math.round(paid.reduce((a, o) => a + Number(o.amount || 0), 0) / paid.length) : 0, last14 = vals.reduce((a, v) => a + v, 0);
    $('#rev').innerHTML = `<div class="ttl"><b>이번 달 매출</b><span>누적 ${won(s.revenue_total)}원</span></div>
      <div class="big">${won(s.revenue_month)}<small>원</small></div>
      <p class="cap">결제 ${paid.length}건 · 객단가 ${won(avg)}원 · 최근 14일 ${won(last14)}원</p>
      <div class="chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="최근 14일 결제 금액">${bars}</svg><div class="axis"><span>${days[0].getMonth() + 1}/${days[0].getDate()}</span><span>최근 14일 결제</span><span>오늘</span></div></div>`;
  }
  function funnel(all) {
    const live = all.filter(o => PAID.includes(o.status) || o.status === 'refunded'), n = live.length;
    const steps = [['결제 완료', n], ['문항 준비', live.filter(o => ['ready', 'in_progress', 'submitted'].includes(o.status)).length], ['응시 시작', live.filter(o => ['in_progress', 'submitted'].includes(o.status)).length], ['리포트 완료', live.filter(o => o.status === 'submitted').length]];
    $('#funnel').innerHTML = `<div class="ph"><h2>진행 단계</h2><span class="cnt">결제 기준 ${n}건</span></div><ol class="fsteps">${steps.map(([k, v], i) => { const p = n ? Math.round(v / n * 100) : 0; return `<li><div class="fk"><span><em>${i + 1}</em>${k}</span><b>${v}<small>건 · ${p}%</small></b></div><div class="fbar"><i class="grow" style="--w:${p}%;--d:${i * 70}ms"></i></div></li>`; }).join('')}</ol>
      <p class="fnote">${n ? (steps[1][1] < n ? `문항 준비 전 ${n - steps[1][1]}건(생성 중·실패·환불 포함)` : '결제한 진단은 모두 문항이 준비됐습니다') : '아직 결제된 진단이 없습니다'}</p>`;
  }
  async function loadHome() {
    try {
      const s = await DB.rpc('cs_admin_stats');
      const all = await DB.rpc('cs_admin_orders', { p_status: null, p_q: null, p_limit: 200 });
      const sub = all.filter(o => o.score_pct != null), avgPct = sub.length ? Math.round(sub.reduce((a, o) => a + o.score_pct, 0) / sub.length) : null;
      $('#today').textContent = new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });
      revCard(s, all); funnel(all);
      $('#stats').innerHTML = [
        ['오늘 신청', s.orders_today, '건', `전체 ${s.orders_total || 0}건`, ''], ['가입자', s.users, '명', '학생·운영진 포함', ''],
        ['생성 중', s.generating, '건', '보통 1~3분', s.generating ? 'warn' : ''], ['생성 실패', s.failed, '건', s.failed ? '상세에서 이어가기' : '없음', s.failed ? 'bad' : ''],
        ['응시 대기', s.ready, '건', '문항 준비 완료', ''], ['평균 정답률', avgPct == null ? '–' : avgPct, avgPct == null ? '' : '%', `리포트 ${s.submitted || 0}건 기준`, ''],
      ].map(([k, v, u, c, cls]) => `<div class="stat ${cls}"><div class="k">${k}</div><div class="v">${v}<small>${u}</small></div><div class="c">${c}</div></div>`).join('');
      $('#n-orders').textContent = s.orders_total || ''; $('#n-users').textContent = s.users || '';
      const line = o => `<div class="oline" data-open="${o.id}"><span class="badge ${o.status}">${ST[o.status] || o.status}</span><span><b>${esc(o.user_name || o.user_email || '')}</b><small>${esc(o.title)}${o.status === 'generating' || o.status === 'paid' ? ` · ${o.jobs_done}/${o.jobs_total} 영역` : ''}</small></span><span class="r">${o.status === 'submitted' && o.score_pct != null ? `<b class="pct">${o.score_pct}<small>%</small></b>` : ''}${fmt(o.submitted_at || o.paid_at || o.created_at)}</span></div>`;
      const attn = all.filter(o => ['paid', 'generating', 'failed'].includes(o.status));
      $('#attn').innerHTML = attn.length ? attn.map(line).join('') : '<p class="empty">처리 중이거나 실패한 주문이 없습니다.</p>';
      $('#attn-n').textContent = attn.length ? attn.length + '건' : '';
      const recent = all.filter(o => o.status === 'submitted').slice(0, 8);
      $('#recent').innerHTML = recent.length ? recent.map(line).join('') : '<p class="empty">아직 제출된 리포트가 없습니다.</p>';
      $('#recent-n').textContent = recent.length ? recent.length + '건' : '';
      cache = Object.fromEntries(all.map(o => [o.id, o]));
    } catch (e) { toast(e.message); }
  }
  $('#refresh').addEventListener('click', loadHome);

  // ── 주문 ──
  let cache = {}, filter = '', q = '';
  async function loadOrders() {
    try {
      const rows = await DB.rpc('cs_admin_orders', { p_status: null, p_q: q || null, p_limit: 500 });
      const keep = filter ? filter.split(',') : null;
      const list = rows.filter(o => !keep || keep.includes(o.status));
      cache = { ...cache, ...Object.fromEntries(rows.map(o => [o.id, o])) };
      $('#orders-tb tbody').innerHTML = list.length ? list.map(o => `<tr data-open="${o.id}">
        <td class="mono">${o.order_no}</td>
        <td><b>${esc(o.user_name || '')}</b><span class="sub">${esc(o.user_email || '')}</span></td>
        <td>${esc(o.title)}<span class="sub">${C.grades[o.spec && o.spec.grade] ? C.grades[o.spec.grade].name : ''} · ${o.n_items}문항 · ${(C.difficulty[o.spec && o.spec.difficulty] || {}).name || ''}</span></td>
        <td class="r">${won(o.amount)}원</td>
        <td><span class="badge ${o.status}">${ST[o.status] || o.status}</span></td>
        <td class="r">${o.jobs_total ? `${o.jobs_done}/${o.jobs_total}${o.jobs_failed ? ` <span style="color:var(--bad)">실패 ${o.jobs_failed}</span>` : ''}` : ''}</td>
        <td class="r">${o.score_pct != null ? o.score_pct + '%' : ''}</td>
        <td class="mono">${fmt(o.created_at)}</td></tr>`).join('') : '<tr><td colspan="8" class="empty">주문이 없습니다.</td></tr>';
    } catch (e) { toast(e.message); }
  }
  $('#status-filter').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; document.querySelectorAll('#status-filter button').forEach(x => x.classList.toggle('on', x === b)); filter = b.dataset.s; loadOrders(); });
  let qt = 0; $('#q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { q = e.target.value.trim(); loadOrders(); }, 300); });
  document.addEventListener('click', e => { const t = e.target.closest('[data-open]'); if (t) openOrder(t.dataset.open); });

  // ── 주문 상세 서랍 ──
  async function openOrder(id) {
    const o = cache[id]; if (!o) return;
    $('#drawer').hidden = false; $('#scrim').hidden = false;
    $('#d-status').className = 'badge ' + o.status; $('#d-status').textContent = ST[o.status] || o.status;
    $('#d-title').textContent = o.title; $('#d-sub').textContent = `${o.order_no} · ${o.user_name || ''} ${o.user_email || ''} ${o.user_phone ? '· ' + o.user_phone : ''}`;
    $('#d-body').innerHTML = '<p class="empty">불러오는 중…</p>';
    try {
      const c = await DB.load();
      const [{ data: jobs }, { data: items }, { data: att }] = await Promise.all([
        c.from('cs_jobs').select('*').eq('order_id', id).order('id'),
        c.from('cs_items').select('id,seq,area_name,group_name,body').eq('order_id', id).order('seq'),
        c.from('cs_attempts').select('started_at,submitted_at,result,responses').eq('order_id', id).maybeSingle(),
      ]);
      const sp = o.spec || {}, g = C.grades[sp.grade] || {}, areas = (window.CAT.areas(sp.subj, sp.grade, sp.curr) || []).filter(a => (sp.areas || []).includes(a.id));
      const usage = (jobs || []).reduce((a, j) => { const u = j.usage || {}; a.i += u.input || 0; a.o += u.output || 0; a.c += u.calls || 0; return a; }, { i: 0, o: 0, c: 0 });
      const cost = usage.i / 1e6 * 2 + usage.o / 1e6 * 10;   // Sonnet 5.5 $2/$10 per MTok
      const pay = o.payment || {};
      const res = att && att.result;
      $('#d-body').innerHTML = `
        <section class="dsec"><h3>사양</h3><dl class="kv"><dt>학년·과목</dt><dd>${g.name || sp.grade} ${(C.subjects[sp.subj] || {}).name || ''} ${sp.curr ? '(' + sp.curr + ' 개정)' : ''}</dd><dt>정밀도·난도</dt><dd>${(C.levels[sp.level] || {}).name || sp.level} · ${(C.difficulty[sp.difficulty] || {}).name || ''}</dd><dt>영역</dt><dd>${areas.map(a => `${a.group} ${a.name}`).join(', ') || (sp.areas || []).join(', ')}</dd><dt>문항·시간</dt><dd>${o.n_items}문항 · 약 ${o.est_min}분</dd></dl></section>
        <section class="dsec"><h3>결제</h3><dl class="kv"><dt>금액</dt><dd><b>${won(o.amount)}원</b></dd><dt>수단</dt><dd>${esc(pay.method || '')} ${pay.easyPay ? '(' + esc(pay.easyPay) + ')' : ''}</dd><dt>승인</dt><dd>${fmt(o.paid_at)} ${pay.receiptUrl ? `· <a href="${esc(pay.receiptUrl)}" target="_blank" rel="noopener" style="color:var(--g);font-weight:600">영수증</a>` : ''}</dd><dt>결제키</dt><dd class="mono" style="font-size:12px">${esc(pay.paymentKey || '')}</dd>${o.refund ? `<dt>환불</dt><dd>${fmt(o.refund.canceledAt)} · ${esc(o.refund.reason || '')} · ${esc(o.refund.by || '')}</dd>` : ''}</dl>
          <div class="acts" style="margin-top:10px">${['paid', 'generating', 'ready', 'in_progress', 'failed'].includes(o.status) && pay.paymentKey ? `<button class="btn sm bad" id="d-refund">환불 (토스 취소)</button>` : ''}</div></section>
        <section class="dsec"><h3>문항 생성 ${jobs && jobs.length ? `· ${jobs.filter(j => j.status === 'done').length}/${jobs.length} 영역 · ${items ? items.length : 0}문항 · AI 비용 약 $${cost.toFixed(3)} (${usage.c}회 호출)` : ''}</h3>
          <div class="jobs">${(jobs || []).map(j => `<div class="job"><span>${esc(j.group_name)} › <b>${esc(j.area_name)}</b> · ${j.n}문항</span><span class="u">${j.model || ''} ${j.usage ? `${(j.usage.input || 0) + (j.usage.output || 0)} tok` : ''}</span><span class="badge ${j.status === 'done' ? 'submitted' : j.status === 'failed' ? 'failed' : 'generating'}">${{ pending: '대기', running: '실행 중', done: '완료', failed: '실패 ' + j.attempts + '회' }[j.status]}</span>${j.error ? `<span class="err">${esc(j.error)}</span>` : ''}</div>`).join('') || '<p class="empty">결제 전이라 작업이 없습니다.</p>'}</div>
          <div class="acts" style="margin-top:10px">${['paid', 'generating', 'failed'].includes(o.status) ? `<button class="btn sm pri" id="d-kick">생성 이어가기</button>` : ''}${['ready', 'failed', 'generating', 'paid'].includes(o.status) && jobs && jobs.length ? `<button class="btn sm" id="d-regen">처음부터 다시 만들기</button>` : ''}</div></section>
        ${res ? `<section class="dsec"><h3>응시 결과 · ${fmt(att.submitted_at)} 제출</h3><div class="res"><div><b>${res.pct}%</b><small>${res.correct}/${res.n} 정답</small></div><div><b>${Math.round(res.total_sec / 60)}분</b><small>예상 ${o.est_min}분</small></div><div><b>${(res.items || []).filter(x => x.conf === 'sure' && !x.correct).length}</b><small>확신 오답</small></div></div><div class="acts" style="margin-top:10px"><a class="btn sm" href="../report.html?order=${o.id}" target="_blank" rel="noopener">리포트 열기</a></div></section>` : att && att.started_at ? `<section class="dsec"><h3>응시</h3><p class="empty">${fmt(att.started_at)} 시작, 아직 제출 전 · 답한 문항 ${Object.keys(att.responses || {}).length}개</p></section>` : ''}
        <section class="dsec"><h3>메모 · 상태</h3><textarea class="note" id="d-note" placeholder="상담 기록, 학부모 연락 등">${esc(o.note || '')}</textarea>
          <div class="acts" style="margin-top:8px"><select class="st" id="d-st">${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${v}</option>`).join('')}</select><button class="btn sm pri" id="d-save">저장</button></div>
          <p class="empty" style="font-size:12px">상태는 특별한 경우(수동 환불 처리, 응시 다시 열기)에만 손으로 바꿉니다. 응시를 다시 열려면 "응시 가능"으로 바꾸세요(응시 기록은 남습니다).</p></section>
        <section class="dsec"><h3>문항 ${items ? items.length : 0}개 ${items && items.some(i => i.body.flag) ? `· <span class="flag" style="background:var(--warn-bg);color:var(--warn);padding:1px 7px;border-radius:5px">검산 불일치 ${items.filter(i => i.body.flag).length}</span>` : ''}</h3>
          <div class="items">${(items || []).map(i => `<div class="item"><div class="ih"><b>${i.seq}</b><span>${esc(i.area_name)}</span><span>${i.body.type === 'mc' ? '객관식' : '단답형'}</span>${i.body.flag ? `<span class="flag">${esc(i.body.flag)}</span>` : ''}</div><div class="stem">${esc(i.body.stem)}</div>${i.body.choices ? `<div class="ans">${i.body.choices.map((c, k) => `${'①②③④⑤'[k]} ${esc(c)}`).join(' &nbsp; ')}</div>` : ''}<div class="ans">정답 <b>${esc(i.body.answer)}</b> · ${esc(i.body.concept || '')}</div><details><summary>해설</summary><div style="white-space:pre-wrap;margin-top:4px">${esc(i.body.explanation)}</div>${i.body.passage ? `<div style="white-space:pre-wrap;margin-top:8px;color:var(--ink2)"><b>지문</b> ${esc(i.body.passage_title || '')}\n${esc(i.body.passage)}</div>` : ''}</details></div>`).join('') || '<p class="empty">아직 만들어진 문항이 없습니다.</p>'}</div></section>`;
      const kick = $('#d-kick'); if (kick) kick.addEventListener('click', async () => { kick.disabled = true; try { const r = await DB.invoke('generate-exam', { order_id: id }); toast(r.busy ? '이미 실행 중입니다' : r.done ? '생성 완료' : '생성을 이어갑니다'); setTimeout(() => { loadOrders(); openOrder(id); }, 1500); } catch (e) { toast(e.message); kick.disabled = false; } });
      const regen = $('#d-regen'); if (regen) regen.addEventListener('click', async () => { if (!confirm('기존 문항을 모두 지우고 처음부터 다시 만듭니다. AI 비용이 다시 듭니다. 계속할까요?')) return; regen.disabled = true; try { await DB.invoke('generate-exam', { order_id: id, reset: true }); toast('다시 만들기 시작'); setTimeout(() => { loadOrders(); openOrder(id); }, 1500); } catch (e) { toast(e.message); regen.disabled = false; } });
      const refund = $('#d-refund'); if (refund) refund.addEventListener('click', async () => { const reason = prompt('환불 사유(학생에게 보이지 않음, 토스 기록용)', '응시 전 취소 요청'); if (reason == null) return; refund.disabled = true; try { await DB.invoke('toss-confirm', { action: 'cancel', orderId: o.order_no, reason }); toast('환불했습니다'); await loadHome(); loadOrders(); openOrder(id); } catch (e) { toast(e.message); refund.disabled = false; } });
      $('#d-save').addEventListener('click', async () => { try { const { error } = await c.from('cs_orders').update({ note: $('#d-note').value, status: $('#d-st').value }).eq('id', id); if (error) throw error; toast('저장했습니다'); cache[id] = { ...o, note: $('#d-note').value, status: $('#d-st').value }; loadOrders(); loadHome(); } catch (e) { toast(e.message); } });
    } catch (e) { $('#d-body').innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
  }
  function closeDrawer() { $('#drawer').hidden = true; $('#scrim').hidden = true; }
  $('#d-close').addEventListener('click', closeDrawer); $('#scrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });

  // ── 가입자 ──
  let uq = '';
  async function loadUsers() {
    try {
      const rows = await DB.rpc('cs_admin_users', { p_q: uq || null, p_limit: 500 });
      $('#users-tb tbody').innerHTML = rows.length ? rows.map(u => `<tr data-uid="${u.id}" style="cursor:default">
        <td><b>${esc(u.name || '')}</b></td><td class="mono">${esc(u.email || '')}</td><td class="mono">${esc(u.phone || '')}</td><td>${(C.grades[u.grade] || {}).name || ''}</td>
        <td class="r">${u.orders}</td><td class="r">${won(u.spent)}원</td><td class="mono">${fmt(u.created_at)}</td>
        <td><span class="role ${u.role}">${u.role === 'admin' ? '운영진' : '학생'}</span> <button class="btn sm" data-role="${u.id}" data-to="${u.role === 'admin' ? 'student' : 'admin'}" ${u.id === user.id ? 'disabled title="본인 권한은 못 바꿉니다"' : ''}>${u.role === 'admin' ? '해제' : '운영진 지정'}</button></td></tr>`).join('') : '<tr><td colspan="8" class="empty">가입자가 없습니다.</td></tr>';
    } catch (e) { toast(e.message); }
  }
  let ut = 0; $('#uq').addEventListener('input', e => { clearTimeout(ut); ut = setTimeout(() => { uq = e.target.value.trim(); loadUsers(); }, 300); });
  $('#users-tb').addEventListener('click', async e => {
    const b = e.target.closest('[data-role]'); if (!b) return;
    if (b.dataset.to === 'admin' && !confirm('이 계정을 운영진으로 지정합니다. 모든 주문·가입자 정보를 보고 환불할 수 있게 됩니다. 계속할까요?')) return;
    try { const c = await DB.load(); const { error } = await c.from('cs_profiles').update({ role: b.dataset.to }).eq('id', b.dataset.role); if (error) throw error; toast('바꿨습니다'); loadUsers(); } catch (err) { toast(err.message); }
  });

  // 처음: ?order=id 가 있으면 주문 화면 + 상세
  const want = new URLSearchParams(location.search).get('order');
  await loadHome();
  if (want) { show('orders'); await loadOrders(); openOrder(want); }
  window.ADMIN = { loadHome, loadOrders, loadUsers, openOrder, show };
})().catch(e => DB.fail(e));
