// 토스페이먼츠 결제 승인·취소 (Supabase Edge Function)
//
// POST { action: 'confirm', paymentKey, orderId, amount }   ← pay-success.html (로그인한 본인)
// POST { action: 'cancel', orderId, reason }                 ← 운영진 대시보드(환불)
//
// 금액은 클라이언트 값을 믿지 않는다: 주문의 사양(spec)으로 가격을 다시 계산해 셋(주문·요청·토스)이 같을 때만 승인한다.
// 시크릿 키는 Supabase 비밀 설정 TOSS_SECRET_KEY 에만 있다(저장소에 적지 않는다).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { loadCatalog, quoteSpec, corsHeaders, json } from '../_shared/pricing.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const TOSS_SECRET = Deno.env.get('TOSS_SECRET_KEY') || '';
const TOSS_AUTH = 'Basic ' + btoa(TOSS_SECRET + ':');

async function toss(path: string, body: unknown, idem?: string) {
  const r = await fetch('https://api.tosspayments.com/v1' + path, {
    method: 'POST', headers: { 'Authorization': TOSS_AUTH, 'Content-Type': 'application/json', ...(idem ? { 'Idempotency-Key': idem } : {}) }, body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data };
}

function summarizePayment(p: Record<string, unknown>) {
  const pick = (k: string) => p[k];
  return { paymentKey: pick('paymentKey'), orderId: pick('orderId'), method: pick('method'), status: pick('status'), totalAmount: pick('totalAmount'),
    approvedAt: pick('approvedAt'), requestedAt: pick('requestedAt'), receiptUrl: (p.receipt as Record<string, unknown> | undefined)?.url,
    easyPay: (p.easyPay as Record<string, unknown> | undefined)?.provider, card: (p.card as Record<string, unknown> | undefined)?.issuerCode };
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405, cors);
  try {
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!jwt) return json({ error: '로그인이 필요합니다' }, 401, cors);
    const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
    const { data: { user }, error: uerr } = await userClient.auth.getUser(jwt);
    if (uerr || !user) return json({ error: '로그인이 필요합니다' }, 401, cors);
    const db = createClient(SUPABASE_URL, SERVICE_KEY);
    const body = await req.json().catch(() => ({}));
    const action = body.action || 'confirm';

    if (action === 'confirm') {
      const { paymentKey, orderId } = body; const amount = Number(body.amount);
      if (!paymentKey || !orderId || !Number.isFinite(amount)) return json({ error: '결제 정보가 비어 있습니다' }, 400, cors);
      const { data: order, error } = await db.from('cs_orders').select('*').eq('order_no', orderId).maybeSingle();
      if (error || !order) return json({ error: '주문을 찾지 못했습니다' }, 404, cors);
      if (order.user_id !== user.id) return json({ error: '내 주문이 아닙니다' }, 403, cors);
      if (order.status !== 'pending') return json({ ok: true, already: true, order: strip(order) }, 200, cors);   // 새로고침 등 재호출

      const cat = loadCatalog();
      const q = quoteSpec(cat, order.spec);
      if (q.price !== amount || order.amount !== amount) return json({ error: `금액이 맞지 않습니다 (주문 ${order.amount}원, 계산 ${q.price}원, 요청 ${amount}원)` }, 400, cors);

      let pay = await toss('/payments/confirm', { paymentKey, orderId, amount }, `confirm-${orderId}`);
      if (!pay.ok && pay.data?.code === 'ALREADY_PROCESSED_PAYMENT') {        // 이미 승인된 결제: 조회해서 같은 주문이면 성공으로
        const r = await fetch('https://api.tosspayments.com/v1/payments/' + encodeURIComponent(paymentKey), { headers: { Authorization: TOSS_AUTH } });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.orderId === orderId && d.status === 'DONE') pay = { ok: true, status: 200, data: d };
      }
      if (!pay.ok) return json({ error: pay.data?.message || '결제 승인에 실패했습니다', code: pay.data?.code || 'CONFIRM_FAILED' }, 402, cors);
      if (Number(pay.data.totalAmount) !== amount) return json({ error: '승인 금액이 다릅니다' }, 400, cors);

      // 주문 → 결제 완료, 영역별 문항 생성 작업 등록
      const payment = summarizePayment(pay.data);
      await db.from('cs_orders').update({ status: 'paid', payment, paid_at: pay.data.approvedAt || new Date().toISOString(), n_items: q.n, est_min: q.min }).eq('id', order.id);
      const { count } = await db.from('cs_jobs').select('id', { count: 'exact', head: true }).eq('order_id', order.id);
      if (!count) await db.from('cs_jobs').insert(q.jobs.map((j: Record<string, unknown>) => ({ order_id: order.id, ...j })));
      kickGenerate(order.id);
      return json({ ok: true, order: { ...strip(order), status: 'paid', payment } }, 200, cors);
    }

    if (action === 'cancel') {
      const { data: isAdmin } = await userClient.rpc('cs_is_admin');
      if (!isAdmin) return json({ error: '운영진만 환불할 수 있습니다' }, 403, cors);
      const { data: order } = await db.from('cs_orders').select('*').eq('order_no', body.orderId).maybeSingle();
      if (!order) return json({ error: '주문을 찾지 못했습니다' }, 404, cors);
      const key = order.payment?.paymentKey;
      if (!key) return json({ error: '결제 정보가 없는 주문입니다' }, 400, cors);
      const r = await toss(`/payments/${encodeURIComponent(key)}/cancel`, { cancelReason: (body.reason || '운영진 환불').slice(0, 200) }, `cancel-${order.order_no}`);
      if (!r.ok) return json({ error: r.data?.message || '환불에 실패했습니다', code: r.data?.code }, 402, cors);
      const refund = { canceledAt: new Date().toISOString(), reason: body.reason || '', by: user.email, cancels: r.data?.cancels };
      await db.from('cs_orders').update({ status: 'refunded', refund }).eq('id', order.id);
      return json({ ok: true, refund }, 200, cors);
    }
    return json({ error: 'unknown action' }, 400, cors);
  } catch (e) {
    return json({ error: (e as Error).message || String(e) }, 500, cors);
  }
});

function strip(o: Record<string, unknown>) { const { id, order_no, title, amount, status, n_items, est_min, paid_at } = o; return { id, order_no, title, amount, status, n_items, est_min, paid_at }; }

// 문항 생성 함수를 깨운다(응답을 기다리지 않는다). 실패해도 내 페이지가 다시 깨운다
function kickGenerate(orderId: string) {
  const p = fetch(`${SUPABASE_URL}/functions/v1/generate-exam`, { method: 'POST', headers: { Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ order_id: orderId }) }).catch(() => {});
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime; if (rt?.waitUntil) rt.waitUntil(p);
}
