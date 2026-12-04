// 브라우저에 주입하는 DB 스텁(네트워크 없이 페이지 흐름을 돈다)
window.__DB_STUB = (function(){
  const user = { id: 'u1', email: 'test@example.com' };
  const items = [
    { id: 1, seq: 1, area_id: 'n2-c1', area_name: '일차함수', group_name: '함수', type: 'mc', stem: '두 점 $(-1,4)$, $(2,-2)$를 지나는 직선의 $x$절편과 $y$절편의 합은?', passage: null, choices: ['1','2','3','4','-1'] },
    { id: 2, seq: 2, area_id: 'n2-c1', area_name: '일차함수', group_name: '함수', type: 'short', stem: '일차함수 $y=3x-1$의 그래프를 $y$축 방향으로 $k$만큼 평행이동한 그래프가 점 $(2,1)$을 지날 때 $k$는?', passage: null },
    { id: 3, seq: 3, area_id: 'n2-c2', area_name: '일차함수와 일차방정식', group_name: '함수', type: 'mc', stem: '직선 $2x+y-4=0$의 $y$절편은?', passage: '참고 지문입니다.\n\n둘째 단락.', passage_title: '참고', choices: ['1','2','3','4','5'] },
  ];
  const orders = [
    { id: 'o-ready', order_no: 'SP261204-READY1', title: '중2 수학 · 함수 일차함수 6문항', spec: { grade: 'm2', subj: 'math', curr: null, level: 'explore', difficulty: 'standard', areas: ['n2-c1'] }, n_items: 3, est_min: 8, amount: 1000, status: 'ready', created_at: '2026-12-04T01:00:00Z', cs_jobs: [{ status: 'done', n: 3, area_name: '일차함수' }], cs_attempts: [] },
    { id: 'o-gen', order_no: 'SP261204-GEN001', title: '고1 국어 · 문학 외 5개 영역 45문항', spec: { grade: 'h1', subj: 'kor', curr: null, level: 'standard', difficulty: 'advanced', areas: ['k-ms'] }, n_items: 45, est_min: 80, amount: 7400, status: 'generating', created_at: '2026-12-04T02:00:00Z', cs_jobs: [{ status: 'done', n: 9, area_name: '현대시' }, { status: 'pending', n: 9, area_name: '고전시가' }], cs_attempts: [] },
    { id: 'o-pend', order_no: 'SP261204-PEND01', title: '중3 수학 · 이차함수 10문항', spec: { grade: 'm3', subj: 'math', curr: null, level: 'standard', difficulty: 'basic', areas: ['n3-c1'] }, n_items: 10, est_min: 20, amount: 1700, status: 'pending', created_at: '2026-12-03T02:00:00Z', cs_jobs: [], cs_attempts: [] },
    { id: 'o-sub', order_no: 'SP261204-SUB001', title: '중2 수학 · 함수 일차함수 3문항', spec: { grade: 'm2', subj: 'math', curr: null, level: 'explore', difficulty: 'standard', areas: ['n2-c1'] }, n_items: 3, est_min: 8, amount: 1000, status: 'submitted', created_at: '2026-12-02T02:00:00Z', cs_jobs: [{ status: 'done', n: 3, area_name: '일차함수' }], cs_attempts: [{ started_at: '2026-12-02T02:10:00Z', submitted_at: '2026-12-02T02:20:00Z', result: { n: 3, correct: 2, pct: 67, total_sec: 560, exp_sec: 160, by_area: [{ area_id: 'n2-c1', area_name: '일차함수', group_name: '함수', n: 2, correct: 2, pct: 100, sec: 540 }, { area_id: 'n2-c2', area_name: '일차함수와 일차방정식', group_name: '함수', n: 1, correct: 0, pct: 0, sec: 20 }], by_conf: { sure: { n: 1, correct: 1 }, unsure: { n: 1, correct: 1 }, guess: { n: 1, correct: 0 } } } }] },
  ];
  const result = { n: 3, correct: 2, pct: 67, total_sec: 560, exp_sec: 160, submitted_at: '2026-12-02T02:20:00Z',
    by_area: [{ area_id: 'n2-c1', area_name: '일차함수', group_name: '함수', n: 2, correct: 2, pct: 100, sec: 540 }, { area_id: 'n2-c2', area_name: '일차함수와 일차방정식', group_name: '함수', n: 1, correct: 0, pct: 0, sec: 20 }],
    by_conf: { sure: { n: 1, correct: 1 }, unsure: { n: 1, correct: 1 }, guess: { n: 1, correct: 0 } },
    items: [{ id: 1, seq: 1, area_id: 'n2-c1', correct: true, sec: 40, conf: 'sure', over: false, answered: true }, { id: 2, seq: 2, area_id: 'n2-c1', correct: true, sec: 500, conf: 'unsure', over: true, answered: true }, { id: 3, seq: 3, area_id: 'n2-c2', correct: false, sec: 20, conf: 'guess', over: false, answered: true }] };
  const log = [];
  window.__STUB_LOG = log;
  const bodies = { 1: { ...items[0], answer: '3', explanation: '기울기 $-2$, $y=-2x+2$. 절편 합 3.', concept: '직선의 식' }, 2: { ...items[1], answer: '-4', explanation: '$1=6-1+k$', concept: '평행이동' }, 3: { ...items[2], answer: '4', explanation: '$x=0$이면 $y=4$', concept: '절편' } };
  return {
    load: async () => ({}), session: async () => ({ user, access_token: 't' }), user: async () => user, requireAuth: async () => user, isAdmin: async () => false,
    profile: async () => ({ id: 'u1', email: user.email, name: '테스트 학생', phone: '010-0000-0000', grade: 'm2', role: 'student' }),
    updateProfile: async p => { log.push(['updateProfile', p]); return p; },
    orders: async () => orders, order: async id => orders.find(o => o.id === id) || null, orderByNo: async no => orders.find(o => o.order_no === no) || null,
    createOrder: async o => { log.push(['createOrder', o]); return { ...o, id: 'o-new', order_no: 'SP261204-NEW001', status: 'pending' }; },
    rpc: async (fn, args) => { log.push([fn, args]);
      if (fn === 'cs_start_exam') return { order: { id: 'o-ready', order_no: 'SP261204-READY1', title: '중2 수학 · 함수 일차함수 6문항', n_items: 3, est_min: 8, spec: orders[0].spec }, attempt: { started_at: new Date().toISOString(), responses: {} }, items };
      if (fn === 'cs_save_progress') return true;
      if (fn === 'cs_submit_attempt') return result;
      if (fn === 'cs_get_report') return { order: { id: 'o-sub', order_no: 'SP261204-SUB001', title: '중2 수학 · 함수 일차함수 3문항', n_items: 3, est_min: 8, spec: orders[0].spec, paid_at: '2026-12-02T02:00:00Z' }, student: { name: '테스트 학생', grade: 'm2', email: user.email }, attempt: { started_at: '2026-12-02T02:10:00Z', submitted_at: '2026-12-02T02:20:00Z' }, result, items: items.map(it => ({ id: it.id, seq: it.seq, area_id: it.area_id, area_name: it.area_name, group_name: it.group_name, body: bodies[it.id], response: { 1: { choice: '3', sec: 40, conf: 'sure' }, 2: { choice: '-4', sec: 500, conf: 'unsure' }, 3: { choice: '5', sec: 20, conf: 'guess' } }[it.id] })) };
      if (fn === 'cs_is_admin') return false; return null; },
    invoke: async (fn, body) => { log.push(['invoke:' + fn, body]); if (fn === 'toss-confirm') return { ok: true, order: { id: 'o-new', order_no: body.orderId, title: '중2 수학 · 함수 일차함수 6문항', amount: body.amount, status: 'paid' } }; return { ok: true }; },
    signIn: async () => user, signUp: async (e, p, m) => { log.push(['signUp', e, m]); return { session: null }; }, signInOtp: async () => {}, signOut: async () => {},
  };
})();
