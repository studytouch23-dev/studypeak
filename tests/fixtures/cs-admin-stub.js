window.__DB_STUB = (function(){
  const user = { id: 'adm', email: 'admin@example.com' };
  const orders = [
    { id: 'o1', order_no: 'SP261204-A1', user_id: 'u1', title: '중2 수학 · 함수 일차함수 6문항', n_items: 6, est_min: 16, amount: 1000, status: 'generating', paid_at: '2026-12-04T02:00:00Z', created_at: '2026-12-04T01:50:00Z', note: '', spec: { grade: 'm2', subj: 'math', curr: null, level: 'explore', difficulty: 'standard', areas: ['n2-c1'] }, payment: { paymentKey: 'pk1', method: '간편결제', easyPay: '토스페이', receiptUrl: 'https://example.com/r' }, user_name: '김학생', user_email: 'k@example.com', user_phone: '010-1', user_grade: 'm2', jobs_total: 1, jobs_done: 0, jobs_failed: 0, items_count: 3, score_pct: null, submitted_at: null },
    { id: 'o2', order_no: 'SP261204-A2', user_id: 'u2', title: '고1 국어 · 문학 외 5개 영역 45문항', n_items: 45, est_min: 80, amount: 7400, status: 'submitted', paid_at: '2026-12-03T02:00:00Z', created_at: '2026-12-03T01:50:00Z', note: '상담 예정', spec: { grade: 'h1', subj: 'kor', curr: null, level: 'standard', difficulty: 'advanced', areas: ['k-ms', 'k-gs'] }, payment: { paymentKey: 'pk2', method: '카드' }, user_name: '이학생', user_email: 'l@example.com', user_phone: '', user_grade: 'h1', jobs_total: 2, jobs_done: 2, jobs_failed: 0, items_count: 24, score_pct: 71, submitted_at: '2026-12-03T03:00:00Z' },
    { id: 'o3', order_no: 'SP261204-A3', user_id: 'u1', title: '중3 수학 · 이차함수 10문항', n_items: 10, est_min: 20, amount: 1700, status: 'failed', paid_at: '2026-12-02T02:00:00Z', created_at: '2026-12-02T01:50:00Z', note: '', spec: { grade: 'm3', subj: 'math', curr: null, level: 'standard', difficulty: 'basic', areas: ['n3-c1'] }, payment: { paymentKey: 'pk3', method: '카드' }, user_name: '김학생', user_email: 'k@example.com', user_phone: '010-1', user_grade: 'm2', jobs_total: 1, jobs_done: 0, jobs_failed: 1, items_count: 0, score_pct: null, submitted_at: null },
  ];
  const tables = {
    cs_jobs: [{ id: 1, order_id: 'o1', area_id: 'n2-c1', area_name: '일차함수', group_name: '함수', n: 6, status: 'running', attempts: 1, error: '', model: 'claude-sonnet-5-5', usage: { input: 1012, output: 2619, calls: 1 } }, { id: 2, order_id: 'o3', area_id: 'n3-c1', area_name: '이차함수', group_name: '함수', n: 10, status: 'failed', attempts: 3, error: 'AI 키가 없습니다', model: '', usage: null }],
    cs_items: [{ id: 1, order_id: 'o1', seq: 1, area_name: '일차함수', group_name: '함수', body: { type: 'mc', stem: '두 점을 지나는 직선', choices: ['1','2','3','4','5'], answer: '3', explanation: '풀이', concept: '직선의 식' } }, { id: 2, order_id: 'o1', seq: 2, area_name: '일차함수', group_name: '함수', body: { type: 'short', stem: '평행이동', answer: '-4', explanation: '풀이', concept: '평행이동', flag: '검산 불일치(검산 답: 4)' } }],
    cs_attempts: [{ order_id: 'o2', started_at: '2026-12-03T02:30:00Z', submitted_at: '2026-12-03T03:00:00Z', result: { pct: 71, correct: 17, n: 24, total_sec: 3900, items: [{ conf: 'sure', correct: false }, { conf: 'sure', correct: true }] }, responses: {} }],
  };
  const log = []; window.__STUB_LOG = log;
  function from(t) { let rows = (tables[t] || []).slice(), single = false, upd = null; const api = {
    select() { return api; }, eq(k, v) { rows = rows.filter(r => r[k] === v); return api; }, order() { return api; }, maybeSingle() { single = true; return api; },
    update(p) { upd = p; log.push(['update:' + t, p]); return api; },
    then(res) { res({ data: single ? (rows[0] || null) : rows, error: null }); } }; return api; }
  return {
    load: async () => ({ from }), session: async () => ({ user }), user: async () => user, requireAuth: async () => user, isAdmin: async () => true, signOut: async () => {},
    rpc: async (fn, args) => { log.push([fn, args]);
      if (fn === 'cs_admin_stats') return { orders_total: 3, orders_today: 1, revenue_total: 10100, revenue_month: 10100, generating: 1, failed: 1, ready: 0, submitted: 1, users: 2, by_status: {} };
      if (fn === 'cs_admin_orders') return orders.filter(o => !args.p_q || o.user_name.includes(args.p_q) || o.order_no.includes(args.p_q));
      if (fn === 'cs_admin_users') return [{ id: 'adm', email: user.email, name: '운영자', phone: '', grade: '', role: 'admin', created_at: '2026-11-01T00:00:00Z', orders: 0, spent: 0 }, { id: 'u1', email: 'k@example.com', name: '김학생', phone: '010-1', grade: 'm2', role: 'student', created_at: '2026-12-01T00:00:00Z', orders: 2, spent: 2700 }];
      return null; },
    invoke: async (fn, body) => { log.push(['invoke:' + fn, body]); return { ok: true }; },
  };
})();
