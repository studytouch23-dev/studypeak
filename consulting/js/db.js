/* ═══ DB: Supabase 묶음(로그인·내 주문·함수 호출). 공개 키만 쓰고 RLS가 지킨다 ═══
 * 테스트는 window.__DB_STUB 에 같은 모양의 객체를 넣어 바꿔 끼운다(네트워크 없이).
 * 쓰는 법:  const u = await DB.requireAuth();   // 없으면 login.html?next=… 로 보냄
 *          const orders = await DB.orders();   const r = await DB.rpc('cs_get_report', { p_order: id });
 *          const res = await DB.invoke('toss-confirm', { action: 'confirm', … });
 */
(function () {
  if (window.__DB_STUB) { window.DB = window.__DB_STUB; return; }
  const C = window.CATALOG || {}, URL_ = (C.supabase && C.supabase.url) || 'https://vtbpeznvampiisadinjy.supabase.co', KEY = (C.supabase && C.supabase.key) || 'sb_publishable_-1ixpk3wNhXvPJzc71k_zg_aaarZDoD';
  let client = null, loading = null;
  function load() {
    if (client) return Promise.resolve(client);
    if (loading) return loading;
    loading = (async () => {
      if (!window.supabase) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.0/dist/umd/supabase.min.js'; s.onload = res; s.onerror = () => rej(new Error('구성요소를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요')); document.head.appendChild(s); });
      client = window.supabase.createClient(URL_, KEY); return client;
    })();
    return loading;
  }
  const here = () => location.pathname.split('/').pop() + location.search + location.hash;
  async function session() { const c = await load(); const { data } = await c.auth.getSession(); return data.session || null; }
  async function user() { const s = await session(); return s ? s.user : null; }
  const LOGIN = window.__LOGIN_URL || 'login.html';   // admin/ 처럼 하위 폴더 페이지는 미리 지정
  async function requireAuth(next) { const u = await user(); if (u) return u; location.replace(LOGIN + '?next=' + encodeURIComponent(next || here())); return new Promise(() => {}); }
  async function rpc(fn, args) { const c = await load(); const { data, error } = await c.rpc(fn, args || {}); if (error) throw new Error(error.message); return data; }
  async function invoke(fn, body) {
    const s = await session(); if (!s) throw new Error('로그인이 필요합니다');
    const r = await fetch(`${URL_}/functions/v1/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + s.access_token, apikey: KEY }, body: JSON.stringify(body || {}) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || `요청 실패 (${r.status})`); e.code = data.code; e.status = r.status; throw e; }
    return data;
  }
  async function profile() { const c = await load(); const u = await user(); if (!u) return null; const { data } = await c.from('cs_profiles').select('*').eq('id', u.id).maybeSingle(); return data || { id: u.id, email: u.email, name: '', phone: '', grade: '', role: 'student' }; }
  async function updateProfile(p) { return rpc('cs_update_profile', { p_name: p.name || '', p_phone: p.phone || '', p_grade: p.grade || '' }); }
  async function orders() { const c = await load(); const { data, error } = await c.from('cs_orders').select('id,order_no,title,spec,n_items,est_min,amount,status,paid_at,created_at,cs_jobs(status,n,area_name),cs_attempts(submitted_at,result)').order('created_at', { ascending: false }); if (error) throw new Error(error.message); return data || []; }
  async function order(id) { const c = await load(); const { data, error } = await c.from('cs_orders').select('*,cs_jobs(id,status,n,area_name,group_name,error),cs_attempts(started_at,submitted_at)').eq('id', id).maybeSingle(); if (error) throw new Error(error.message); return data; }
  async function orderByNo(no) { const c = await load(); const { data, error } = await c.from('cs_orders').select('*').eq('order_no', no).maybeSingle(); if (error) throw new Error(error.message); return data; }
  async function createOrder(o) { const c = await load(); const { data, error } = await c.from('cs_orders').insert({ ...o, status: 'pending' }).select().single(); if (error) throw new Error(error.message); return data; }
  async function signIn(email, password) { const c = await load(); const { data, error } = await c.auth.signInWithPassword({ email, password }); if (error) throw error; return data.user; }
  async function signUp(email, password, meta, redirectTo) { const c = await load(); const { data, error } = await c.auth.signUp({ email, password, options: { data: meta, emailRedirectTo: redirectTo } }); if (error) throw error; return data; }
  async function signInOtp(email, redirectTo) { const c = await load(); const { error } = await c.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } }); if (error) throw error; }
  async function signOut() { try { const c = await load(); await c.auth.signOut(); } catch (e) { /* 오프라인 */ } }
  async function isAdmin() { try { return !!(await rpc('cs_is_admin')); } catch (e) { return false; } }
  // 페이지 시작부(비동기)가 실패했을 때: 화면 맨 위에 안내 상자(죽지 않게)
  function fail(e) { const m = document.querySelector('main') || document.body; const d = document.createElement('div'); d.className = 'msg err'; d.style.cssText = 'display:block;margin:24px auto;max-width:640px'; d.setAttribute('role', 'alert'); d.textContent = (e && e.message) || String(e); m.prepend(d); console.error(e); }
  window.DB = { fail, load, session, user, requireAuth, rpc, invoke, profile, updateProfile, orders, order, orderByNo, createOrder, signIn, signUp, signInOtp, signOut, isAdmin, url: URL_, key: KEY };
})();
