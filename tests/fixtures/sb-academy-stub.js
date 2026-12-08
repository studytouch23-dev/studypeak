// 학원 문제은행 테스트용 가짜 Supabase — 표는 Node 쪽 한 곳(여러 브라우저가 같은 서버를 씀), 권한은 supabase/academy.sql 의 RLS 를 흉내.
// 쓰는 법: const srv = academyServer({ admins:['boss@a.kr'], members:['t1@a.kr'] });
//          await ctx.exposeFunction('__sbCall', srv.call); await ctx.addInitScript(academyClientStub);
// 지원(auth 에 메일 숫자 코드 verifyOtp·비밀번호 설정 updateUser 포함): from(t).select(cols,{count}).eq/gt/in/ilike/order/range · upsert(rows) · delete().in/eq · rpc('academy_role') · auth(비밀번호 로그인·세션 복원·로그아웃)
function academyServer(opt){
  const admins = new Set((opt.admins || []).map(s => s.toLowerCase())), members = new Set((opt.members || []).map(s => s.toLowerCase()));
  const T = { problems: new Map(), worksheets: new Map(), team_config: new Map(), bank_problems: new Map(), bank_picks: new Map() };
  const users = new Map();                                            // id → email
  const role = uid => { const e = (users.get(uid) || '').toLowerCase(); return admins.has(e) ? 'admin' : members.has(e) ? 'member' : ''; };
  const keyOf = (t, r) => t === 'bank_problems' ? r.id : t === 'bank_picks' ? r.user_id + '|' + r.bank_id : t === 'team_config' ? r.id : r.user_id + '|' + r.id;
  const gen = r => {                                                  // academy.sql 의 generated 칸
    const d = r.data || {}, meta = { ...d }; delete meta.images; delete meta.solImg; delete meta.figSpecs; delete meta.solution;
    const s = v => v == null ? '' : (typeof v === 'string' ? v : JSON.stringify(v));
    return { ...r, meta, subject: d.subject ?? null, chapter: d.chapter ?? null, grade: d.grade ?? '', difficulty: /^\d+$/.test(String(d.difficulty ?? '')) ? +d.difficulty : null,
      created: /^\d{1,15}$/.test(String(d.createdAt ?? '')) ? +d.createdAt : null,
      search: ['question', 'choices', 'answer', 'solution', 'srcName', 'subject', 'chapter', 'section', 'subsection', 'utype', 'udetail', 'tags'].map(k => s(d[k])).join(' ').toLowerCase() };
  };
  const canRead = (t, r, uid) => {
    const ro = role(uid);
    if(t === 'bank_problems') return !!ro;
    if(t === 'team_config') return false;
    if(t === 'problems' && r.user_id !== uid) return ro === 'admin' && !!role(r.user_id);
    return r.user_id === uid;
  };
  const canWrite = (t, r, uid) => {
    const ro = role(uid);
    if(t === 'bank_problems') return ro === 'admin';
    if(t === 'bank_picks') return r.user_id === uid && !!ro;
    if(t === 'team_config') return false;
    return r.user_id === uid;
  };
  const likeRe = p => { let o = ''; for(let i = 0; i < p.length; i++){ const ch = p[i]; if(ch === '\\'){ o += (p[++i] || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); } else if(ch === '%') o += '.*'; else if(ch === '_') o += '.'; else o += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); } return new RegExp('^' + o + '$', 'is'); };
  const match = (r, f) => {
    const v = r[f.col];
    if(f.op === 'eq') return v === f.val || (v != null && String(v) === String(f.val));
    if(f.op === 'gt') return +v > +f.val;
    if(f.op === 'in') return f.val.map(String).includes(String(v));
    if(f.op === 'ilike') return likeRe(f.val).test(String(v ?? ''));
    throw new Error('stub: 모르는 조건 ' + f.op);
  };
  const pick = (r, cols) => {
    if(!cols || cols === '*') return { ...r };
    const o = {};
    for(const c of cols.split(',').map(s => s.trim()).filter(Boolean)){
      const m = c.match(/^(?:(\w+):)?(\w+)(?:->>?(\w+))?$/); if(!m) throw new Error('stub: 모르는 칸 ' + c);
      const [, alias, col, key] = m; o[alias || key || col] = key ? (r[col] || {})[key] : r[col];
    }
    return JSON.parse(JSON.stringify(o));
  };
  const log = [], flags = { failWrites: false };
  async function call(qs, uid, email){
    const q = JSON.parse(qs); if(uid) users.set(uid, email);
    log.push(q.rpc || (q.op + ' ' + q.table));
    if(q.rpc){ if(!uid) return { data: null, error: { message: 'permission denied for function ' + q.rpc } };
      if(q.rpc === 'academy_role') return { data: role(uid), error: null };
      return { data: null, error: { message: 'stub: 모르는 rpc ' + q.rpc } }; }
    const t = T[q.table]; if(!t) return { data: null, error: { message: 'relation "' + q.table + '" does not exist' } };
    if(!uid) return { data: [], error: null };
    if(q.op === 'upsert' && flags.failWrites) return { data: null, error: { message: 'Failed to fetch' } };   // 연결 끊김 흉내
    if(q.op === 'upsert'){
      for(const raw of q.rows){
        let r = { ...raw }; if(q.table !== 'bank_problems' && q.table !== 'team_config') r.user_id = r.user_id || uid; else if(q.table === 'bank_problems') r.owner = r.owner || uid;
        if(!canWrite(q.table, r, uid)) return { data: null, error: { message: 'new row violates row-level security policy for table "' + q.table + '"' } };
        const k = keyOf(q.table, r), old = t.get(k);
        if(old && !canWrite(q.table, old, uid)) return { data: null, error: { message: 'new row violates row-level security policy for table "' + q.table + '"' } };
        if(q.table === 'bank_problems') r = gen({ ...(old || {}), ...r });
        t.set(k, r);
      }
      return { data: null, error: null };
    }
    let rows = [...t.values()].filter(r => canRead(q.table, r, uid)).filter(r => (q.filters || []).every(f => match(r, f)));
    if(q.op === 'delete'){ for(const r of rows) if(canWrite(q.table, r, uid)) t.delete(keyOf(q.table, r)); return { data: null, error: null }; }
    const count = rows.length;
    for(const o of (q.order || []).slice().reverse()) rows.sort((a, b) => { const x = a[o.col], y = b[o.col]; if(x == null && y == null) return 0; if(x == null) return 1; if(y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * (o.asc ? 1 : -1); });
    if(q.range) rows = rows.slice(q.range[0], q.range[1] + 1);
    return { data: rows.map(r => pick(r, q.cols)), error: null, count: q.count ? count : null };
  }
  return { T, call, log, admins, members, role, users, flags };
}

// 페이지에 넣는 쪽(addInitScript) — 질의를 모아 window.__sbCall 로 Node 에 보낸다
function academyClientStub(){
  const SKEY = '__stub_sess';
  const sess = () => { try{ return JSON.parse(localStorage.getItem(SKEY) || 'null'); }catch(e){ return null; } };
  let authCb = null;
  function Q(table){ this.q = { table, op: 'select', filters: [], order: [] }; }
  Q.prototype.select = function(cols, o){ if(this.q.op !== 'delete' && this.q.op !== 'upsert') this.q.op = 'select'; this.q.cols = cols; this.q.count = !!(o && o.count); return this; };
  for(const op of ['eq', 'gt', 'ilike']) Q.prototype[op] = function(col, val){ this.q.filters.push({ op, col, val }); return this; };
  Q.prototype.in = function(col, val){ this.q.filters.push({ op: 'in', col, val: Array.from(val) }); return this; };
  Q.prototype.order = function(col, o){ this.q.order.push({ col, asc: !o || o.ascending !== false }); return this; };
  Q.prototype.range = function(a, b){ this.q.range = [a, b]; return this; };
  Q.prototype.upsert = function(rows){ this.q.op = 'upsert'; this.q.rows = Array.isArray(rows) ? rows : [rows]; return this; };
  Q.prototype.delete = function(){ this.q.op = 'delete'; return this; };
  Q.prototype.then = function(res, rej){ const s = sess(); return window.__sbCall(JSON.stringify(this.q), s ? s.user.id : '', s ? s.user.email : '').then(res, rej); };
  window.supabase = { createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: sess() } }),
      onAuthStateChange: cb => { authCb = cb; },
      signInWithPassword: async ({ email }) => { const s = { user: { id: 'u-' + email.toLowerCase(), email } }; localStorage.setItem(SKEY, JSON.stringify(s)); if(authCb) authCb('SIGNED_IN', s); return { data: { session: s }, error: null }; },
      signInWithOtp: async () => ({ error: null }),
      verifyOtp: async ({ email }) => { const s = { user: { id: 'u-' + email.toLowerCase(), email } }; localStorage.setItem(SKEY, JSON.stringify(s)); if(authCb) authCb('SIGNED_IN', s); return { data: { session: s }, error: null }; },
      signOut: async () => { localStorage.removeItem(SKEY); if(authCb) authCb('SIGNED_OUT', null); return {}; },
      updateUser: async (o) => { window.__pwSet = (window.__pwSet || 0) + 1; return { error: null }; }
    },
    from: t => new Q(t),
    rpc: (name) => { const s = sess(); return window.__sbCall(JSON.stringify({ rpc: name }), s ? s.user.id : '', s ? s.user.email : ''); }
  }) };
}
module.exports = { academyServer, academyClientStub };
