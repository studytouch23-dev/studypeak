// 학원 문제은행 테스트용 가짜 Supabase — 표는 Node 쪽 한 곳(여러 브라우저가 같은 서버를 씀), 권한은 supabase/academy.sql 의 RLS 를 흉내.
// 쓰는 법: const srv = academyServer({ admins:['boss@a.kr'], members:['t1@a.kr'] });
//          await ctx.exposeFunction('__sbCall', srv.call); await ctx.addInitScript(academyClientStub);
// 지원(auth 에 메일 숫자 코드 verifyOtp·비밀번호 설정 updateUser 포함): from(t).select(cols,{count}).eq/gt/in/ilike/order/range · upsert(rows) · delete().in/eq · auth(비밀번호 로그인·세션 복원·로그아웃)
// rpc: academy_role · 학원 관리(academy_log/activity_list/request_join/my_request/requests_list/decide/members/member_add/member_remove/admin_set/bank_top/usage) — supabase/academy.sql 과 같은 규칙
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
  const log = [], flags = { failWrites: false, missing: new Set() };   // missing: 서버에 아직 없는 함수(academy.sql 안 돌림) 흉내
  const acts = [], reqs = new Map(), names = new Map(), lastLogin = new Map(); let actSeq = 0;
  const uidOf = em => { for(const [u, e] of users) if(String(e).toLowerCase() === em) return u; return null; };
  const err = m => ({ data: null, error: { message: m } });
  const audit = (uid, act, email) => acts.push({ id: ++actSeq, user_id: uid, kind: 'admin', detail: { act, email }, at: new Date().toISOString() });
  const num = (d, k) => /^\d{1,15}$/.test(String(d && d[k] != null ? d[k] : '')) ? +d[k] : 0;
  const people = () => { const m = new Map(); for(const e of members) m.set(e, { em: e, adm: false }); for(const e of admins) m.set(e, { em: e, adm: true }); return [...m.values()].sort((a, b) => (b.adm - a.adm) || (a.em < b.em ? -1 : 1)); };
  const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  function rpc(name, a, uid){
    if(flags.missing.has(name)) return { data: null, error: { code: 'PGRST202', message: `Could not find the function public.${name}(p_name, p_note) in the schema cache` } };
    a = a || {}; const ro = role(uid), me = (users.get(uid) || '').toLowerCase(), isAdm = ro === 'admin';
    switch(name){
      case 'academy_role': return { data: ro, error: null };
      case 'academy_log':
        if(!ro || !/^[a-z_]{1,20}$/.test(a.p_kind || '') || a.p_kind === 'admin') return { data: null, error: null };
        acts.push({ id: ++actSeq, user_id: uid, kind: a.p_kind, detail: (a.p_detail && typeof a.p_detail === 'object' && JSON.stringify(a.p_detail).length <= 2000) ? a.p_detail : {}, at: new Date().toISOString() });
        return { data: null, error: null };
      case 'academy_activity_list': {
        if(!isAdm) return { data: [], error: null };
        const kinds = a.p_kinds ? String(a.p_kinds).split(',') : null;
        const out = acts.filter(x => (!a.p_user || x.user_id === a.p_user) && (!kinds || kinds.includes(x.kind)) && (a.p_before == null || x.id < a.p_before))
          .sort((x, y) => y.id - x.id).slice(0, Math.min(Math.max(a.p_limit || 50, 1), 200))
          .map(x => { const em = users.get(x.user_id) || null; return { ...x, email: em, name: names.get(String(em).toLowerCase()) || '' }; });
        return { data: JSON.parse(JSON.stringify(out)), error: null };
      }
      case 'academy_request_join':
        if(!uid) return { data: 'no_account', error: null };
        if(ro) return { data: 'member', error: null };
        { const old = reqs.get(uid); reqs.set(uid, { user_id: uid, email: users.get(uid), name: String(a.p_name || '').trim().slice(0, 40), note: String(a.p_note || '').trim().slice(0, 200), status: 'pending', created_at: old && old.status === 'pending' ? old.created_at : new Date().toISOString() }); }
        return { data: 'pending', error: null };
      case 'academy_my_request': return { data: (reqs.get(uid) || {}).status || '', error: null };
      case 'academy_requests_list':
        return { data: isAdm ? [...reqs.values()].filter(r => r.status === 'pending').map(r => ({ user_id: r.user_id, email: r.email, name: r.name, note: r.note, created_at: r.created_at })) : [], error: null };
      case 'academy_decide': {
        if(!isAdm) return err('원장 계정만 할 수 있습니다');
        const r = reqs.get(a.p_user); if(!r) return err('신청을 찾지 못했습니다');
        if(a.p_approve){ const em = r.email.toLowerCase(); members.add(em); const nm = (a.p_name || '').trim() || r.name; if(nm) names.set(em, nm); }
        r.status = a.p_approve ? 'approved' : 'rejected'; audit(uid, a.p_approve ? 'approve' : 'reject', r.email);
        return { data: null, error: null };
      }
      case 'academy_members':
        if(!isAdm) return { data: [], error: null };
        return { data: people().map(p => { const u = uidOf(p.em), mine = acts.filter(x => x.user_id === u);
          return { email: p.em, name: names.get(p.em) || '', role: p.adm ? 'admin' : 'member', user_id: u, added_at: null, last_login: u ? (lastLogin.get(u) || null) : null,
            last_active: mine.length ? mine[mine.length - 1].at : null, n_problems: [...T.problems.values()].filter(r => r.user_id === u && !r.deleted).length,
            n_picks: [...T.bank_picks.values()].filter(r => r.user_id === u).length, n_week: mine.filter(x => Date.now() - Date.parse(x.at) < 7 * 864e5).length }; }), error: null };
      case 'academy_member_add': {
        if(!isAdm) return err('원장 계정만 할 수 있습니다');
        const em = String(a.p_email || '').trim().toLowerCase(); if(!EMAIL_RE.test(em)) return err('이메일 형식이 아닙니다');
        members.add(em); if(String(a.p_name || '').trim()) names.set(em, String(a.p_name).trim().slice(0, 40));
        for(const r of reqs.values()) if(r.status === 'pending' && r.email.toLowerCase() === em) r.status = 'approved';
        audit(uid, 'add', em); return { data: null, error: null };
      }
      case 'academy_member_remove': {
        if(!isAdm) return err('원장 계정만 할 수 있습니다');
        const em = String(a.p_email || '').trim().toLowerCase(); members.delete(em); audit(uid, 'remove', em); return { data: null, error: null };
      }
      case 'academy_admin_set': {
        if(!isAdm) return err('원장 계정만 할 수 있습니다');
        const em = String(a.p_email || '').trim().toLowerCase();
        if(a.p_on){ if(!EMAIL_RE.test(em)) return err('이메일 형식이 아닙니다'); admins.add(em); members.add(em); audit(uid, 'admin_on', em); }
        else{ if(em === me) return err('본인의 원장 권한은 뺄 수 없습니다'); if([...admins].filter(x => x !== em).length < 1) return err('원장이 한 명은 있어야 합니다'); admins.delete(em); audit(uid, 'admin_off', em); }
        return { data: null, error: null };
      }
      case 'academy_bank_top': {
        if(!isAdm) return { data: [], error: null };
        const cnt = new Map(); for(const k of T.bank_picks.values()){ const b = T.bank_problems.get(k.bank_id); if(b && !b.deleted) cnt.set(b.id, (cnt.get(b.id) || 0) + 1); }
        return { data: [...cnt.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, a.p_limit || 10).map(([id, n]) => { const b = T.bank_problems.get(id);
          return { id, n, subject: b.subject, chapter: b.chapter, question: String((b.meta || {}).question || '').slice(0, 120) }; }), error: null };
      }
      case 'academy_usage': {
        if(!isAdm) return { data: [], error: null };
        const from = Date.parse(a.p_from), to = a.p_to ? Date.parse(a.p_to) : Date.now() + 1;
        return { data: people().map(p => { const u = uidOf(p.em), A = acts.filter(x => x.user_id === u && Date.parse(x.at) >= from && Date.parse(x.at) < to);
          const S = (kind, k) => A.filter(x => x.kind === kind).reduce((s, x) => s + num(x.detail, k), 0);
          return { email: p.em, name: names.get(p.em) || '', role: p.adm ? 'admin' : 'member', user_id: u,
            ai_calls: S('ai', 'calls'), ai_in: S('ai', 'tin'), ai_out: S('ai', 'tout'), ai_usd_micro: S('ai', 'u'), ai_team_calls: S('ai', 'team'),
            p_new: S('problems', 'new'), p_edit: S('problems', 'edit'), p_del: S('problems', 'del'),
            sheets: A.filter(x => x.kind === 'sheets').reduce((s, x) => s + Math.max(num(x.detail, 'n'), 1), 0), prints: A.filter(x => x.kind === 'print').length,
            picks: A.filter(x => x.kind === 'bank' && x.detail.act === 'pick').reduce((s, x) => s + num(x.detail, 'n'), 0), logins: A.filter(x => x.kind === 'login').length,
            active_days: new Set(A.map(x => x.at.slice(0, 10))).size, n_problems: [...T.problems.values()].filter(r => r.user_id === u && !r.deleted).length }; })
          .sort((x, y) => (y.ai_usd_micro - x.ai_usd_micro) || (y.p_new - x.p_new) || (x.email < y.email ? -1 : 1)), error: null };
      }
    }
    return err('stub: 모르는 rpc ' + name);
  }
  async function call(qs, uid, email){
    const q = JSON.parse(qs); if(uid){ if(!users.has(uid)) lastLogin.set(uid, new Date().toISOString()); users.set(uid, email); }
    log.push(q.rpc || (q.op + ' ' + q.table));
    if(q.rpc){ if(!uid) return { data: null, error: { message: 'permission denied for function ' + q.rpc } };
      return rpc(q.rpc, q.args, uid); }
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
  return { T, call, log, admins, members, role, users, flags, acts, reqs, names };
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
    rpc: (name, args) => { const s = sess(); return window.__sbCall(JSON.stringify({ rpc: name, args: args || {} }), s ? s.user.id : '', s ? s.user.email : ''); }
  }) };
}
module.exports = { academyServer, academyClientStub };
