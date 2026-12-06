// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
// Edge Function: Send Store Order Confirmation Email to the Customer

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { sendEmail } from '../_shared/email.ts';
import { renderEmail, esc, p, h, details, orderTable, a, signoff } from '../_shared/layout.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const formatNZD = (n) => `NZ$${Number(n || 0).toFixed(2)}`;

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

function paymentInstructions(method) {
  if (method === 'bank_transfer') {
    return p('<strong>Payment:</strong> bank transfer, with your order number as the reference. We will email you the bank details and confirm when the transfer arrives.');
  }
  if (method === 'cash_on_delivery') {
    return p('<strong>Payment:</strong> cash on delivery.');
  }
  return p('We will contact you with payment and delivery details.');
}

function generateEmailHTML(order, items) {
  const addressLines = [
    order.delivery_address_line1,
    order.delivery_address_line2,
    [order.delivery_city, order.delivery_postal_code].filter(Boolean).join(' '),
    order.delivery_country,
  ].filter(Boolean).map(esc).join('<br>');

  const body = [
    p(`As-salāmu ʿalaykum ${esc(order.customer_name)},`),
    p(`Jazākumullāhu khayran for your order. We have received order <strong>#${esc(order.order_number)}</strong>.`),
    orderTable(
      (items || []).map((it) => ({ name: it.product_name, qty: it.quantity, unit: formatNZD(it.product_price_nzd), line: formatNZD(it.subtotal_nzd) })),
      { subtotal: formatNZD(order.subtotal_nzd), shipping: formatNZD(order.shipping_cost_nzd), total: formatNZD(order.total_nzd) },
    ),
    h('Delivery'),
    details([['Address', addressLines || 'Not provided']]),
    paymentInstructions(order.payment_method),
    p(`Questions: reply to this email or write to ${a('admin@tftmadrasah.nz', 'mailto:admin@tftmadrasah.nz')}.`),
    signoff(),
  ].join('');

  return renderEmail({ preheader: `Order #${order.order_number} received.`, heading: `Order #${esc(order.order_number)} received`, body });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { orderId } = await req.json();

    if (!orderId) {
      return new Response(
        JSON.stringify({ error: 'Order ID is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { data: order, error: orderErr } = await supabaseClient
      .from('store_orders')
      .select('*')
      .eq('id', orderId)
      .single();

    if (orderErr || !order) {
      throw new Error('Order not found');
    }

    if (!order.customer_email) {
      throw new Error('Order has no customer email');
    }

    const { data: items, error: itemsErr } = await supabaseClient
      .from('store_order_items')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true });

    if (itemsErr) {
      throw new Error(`Failed to load order items: ${itemsErr.message}`);
    }

    const emailHTML = generateEmailHTML(order, items || []);

    const result = await sendEmail({
      to: order.customer_email,
      subject: `Order #${order.order_number} received | The FastTrack Madrasah`,
      html: emailHTML,
    });

    if (!result.success) {
      throw new Error(result.error || 'Failed to send email');
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Customer confirmation sent' }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in send-store-order-confirmation:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
