// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { renderEmail, esc, p, h, details, panel, orderTable, button } from '../_shared/layout.ts'

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const ADMIN_EMAIL = Deno.env.get('ADMIN_EMAIL') || 'admin@tftmadrasah.nz'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const formatNZD = (n) =>
  `NZ$${Number(n || 0).toFixed(2)}`

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { orderId } = await req.json()

    if (!orderId) {
      return new Response(
        JSON.stringify({ error: 'Order ID is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const { data: order, error: orderErr } = await supabaseClient
      .from('store_orders')
      .select('*')
      .eq('id', orderId)
      .single()

    if (orderErr || !order) {
      throw new Error('Order not found')
    }

    const { data: items, error: itemsErr } = await supabaseClient
      .from('store_order_items')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true })

    if (itemsErr) {
      throw new Error(`Failed to load order items: ${itemsErr.message}`)
    }


    const addressLines = [
      order.delivery_address_line1,
      order.delivery_address_line2,
      [order.delivery_city, order.delivery_postal_code].filter(Boolean).join(' '),
      order.delivery_country,
    ].filter(Boolean).map(escapeHtml).join('<br>')

    const appUrl = Deno.env.get('APP_URL') || 'https://tftmadrasah.nz'

    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: 'The FastTrack Madrasah <noreply@tftmadrasah.nz>',
        to: [ADMIN_EMAIL],
        subject: `New order #${order.order_number}: ${order.customer_name}`,
        html: renderEmail({
          preheader: `Order #${order.order_number} from ${order.customer_name}, ${formatNZD(order.total_nzd)}.`,
          heading: `New order #${esc(order.order_number)}`,
          body: [
            p(`<strong>${esc(order.customer_name)}</strong> placed an order for <strong>${formatNZD(order.total_nzd)}</strong>. Payment: ${esc((order.payment_method || 'not set').replace(/_/g, ' '))}.`),
            button('Manage orders', `${appUrl}/store/admin`),
            h('Items'),
            orderTable(
              (items || []).map((it) => ({ name: it.product_name, qty: it.quantity, unit: formatNZD(it.product_price_nzd), line: formatNZD(it.subtotal_nzd) })),
              { subtotal: formatNZD(order.subtotal_nzd), shipping: formatNZD(order.shipping_cost_nzd), total: formatNZD(order.total_nzd) },
            ),
            h('Customer'),
            details([
              ['Name', esc(order.customer_name)],
              ['Email', esc(order.customer_email)],
              order.customer_phone ? ['Phone', esc(order.customer_phone)] : null,
              order.customer_whatsapp ? ['WhatsApp', esc(order.customer_whatsapp)] : null,
              ['Address', addressLines || 'Not provided'],
              ['Placed', new Date(order.created_at).toLocaleString('en-NZ', { timeZone: 'Pacific/Auckland' })],
            ]),
            order.customer_notes ? h('Notes') + panel(`<span style="white-space:pre-wrap;">${esc(order.customer_notes)}</span>`) : '',
          ].join(''),
          footerNote: 'Automatic notification for the store.',
        }),
      }),
    })

    if (!emailRes.ok) {
      const errText = await emailRes.text()
      throw new Error(`Failed to send email: ${errText}`)
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Admin notification sent successfully' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    console.error('Error:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
