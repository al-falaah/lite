import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { toast } from 'sonner';
import StaffShell from '../components/layout/StaffShell';
import { Segmented, SelectMenu } from '../components/common/Picker';
import { supabase } from '../services/supabase';
import { PageHead, Toolbar, TableCard, Pill, SidePanel, Modal, Facts } from '../components/staff/ui';
import { BTN, BTN_2, INPUT, LABEL, THEAD, ROW, ROW_ON, ago } from '../components/staff/styles';

// Store: orders (side panel to move an order through review, invoice,
// payment and shipping) and products (add, edit, hide, delete).

const CATEGORIES = ['Books', 'Souvenirs', 'Other'];
const STATUS = {
  pending: ['Pending review', 'amber'],
  invoice_sent: ['Invoice sent', 'blue'],
  paid: ['Paid', 'green'],
  shipped: ['Shipped', 'wine'],
  delivered: ['Delivered', 'gray'],
  cancelled: ['Cancelled', 'red'],
};
const FLOW = ['pending', 'invoice_sent', 'paid', 'shipped', 'delivered'];
const TODO = ['pending', 'invoice_sent', 'paid'];
const nzd = (n) => (n == null || n === '' ? '–' : `$${Number(n).toFixed(2)}`);
const EMPTY_PRODUCT = { name: '', slug: '', description: '', price_nzd: '', image_url: '', category: 'Books', stock_quantity: 0, is_active: true };
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-');

export default function StoreAdmin() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'products' ? 'products' : 'orders';
  const [orders, setOrders] = useState(null);
  const [products, setProducts] = useState(null);
  const [filter, setFilter] = useState(params.get('status') || 'todo');
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(null); // product form

  const loadOrders = useCallback(async () => {
    const { data, error } = await supabase.from('store_orders').select('*, items:store_order_items(*)').order('created_at', { ascending: false });
    if (error) toast.error('Could not load orders');
    setOrders(data || []);
  }, []);
  const loadProducts = useCallback(async () => {
    const { data, error } = await supabase.from('store_products').select('*').order('created_at', { ascending: false });
    if (error) toast.error('Could not load products');
    setProducts(data || []);
  }, []);
  useEffect(() => { loadOrders(); loadProducts(); }, [loadOrders, loadProducts]);

  const todo = (orders || []).filter((o) => TODO.includes(o.status)).length;
  const shown = (orders || []).filter((o) => (filter === 'all' ? true : filter === 'todo' ? TODO.includes(o.status) : o.status === filter));
  const open = (orders || []).find((o) => o.id === openId);

  return (
    <StaffShell>
      <Helmet><title>Store | The FastTrack Madrasah</title></Helmet>
      <div className={open ? 'lg:pr-[440px]' : ''}>
        <PageHead title="Store" sub={orders ? `${todo} order${todo === 1 ? '' : 's'} to send` : ''}>
          {tab === 'products' && <button className={BTN} onClick={() => setEditing({ ...EMPTY_PRODUCT })}>Add product</button>}
        </PageHead>

        <Toolbar>
          <Segmented size="sm" value={tab} onChange={(v) => { setParams({ tab: v }); setOpenId(null); }} ariaLabel="Section"
            options={[{ value: 'orders', label: 'Orders' }, { value: 'products', label: `Products${products ? ` · ${products.length}` : ''}` }]} />
          {tab === 'orders' && (
            <Segmented size="sm" value={filter} onChange={setFilter} ariaLabel="Status"
              options={[
                { value: 'todo', label: `To do${todo ? ` · ${todo}` : ''}` },
                { value: 'shipped', label: 'Shipped' },
                { value: 'delivered', label: 'Delivered' },
                { value: 'cancelled', label: 'Cancelled' },
                { value: 'all', label: 'All' },
              ]} />
          )}
        </Toolbar>

        {tab === 'orders' ? (
          <TableCard loading={!orders} empty={!shown.length} emptyText="No orders.">
            <table className="w-full min-w-[720px] text-sm">
              <thead className={THEAD}>
                <tr><th className="px-5 py-2.5">Order</th><th className="px-3">Customer</th><th className="px-3">Items</th><th className="px-3">Total</th><th className="px-3">Placed</th><th className="px-5 text-right">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {shown.map((o) => {
                  const [label, tone] = STATUS[o.status] || [o.status, 'gray'];
                  return (
                    <tr key={o.id} onClick={() => setOpenId(o.id)} className={openId === o.id ? ROW_ON : ROW}>
                      <td className="px-5 py-3 font-medium">#{o.order_number || o.id.slice(0, 6)}</td>
                      <td className="px-3"><div>{o.customer_name}</div><div className="text-xs text-gray-500">{o.delivery_city || o.customer_email}</div></td>
                      <td className="max-w-xs truncate px-3 text-gray-600">{(o.items || []).map((i) => `${i.product_name}${i.quantity > 1 ? ` × ${i.quantity}` : ''}`).join(', ')}</td>
                      <td className="px-3 tabular-nums">{nzd(o.total_nzd ?? o.subtotal_nzd)}</td>
                      <td className="px-3 text-gray-500">{ago(o.created_at)}</td>
                      <td className="px-5 text-right"><Pill tone={tone}>{label}</Pill></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableCard>
        ) : (
          <TableCard loading={!products} empty={!products?.length} emptyText="No products yet.">
            <table className="w-full min-w-[640px] text-sm">
              <thead className={THEAD}>
                <tr><th className="px-5 py-2.5">Product</th><th className="px-3">Category</th><th className="px-3">Price</th><th className="px-3">Stock</th><th className="px-5 text-right">Shown</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(products || []).map((p) => (
                  <tr key={p.id} onClick={() => setEditing({ ...EMPTY_PRODUCT, ...p })} className={ROW}>
                    <td className="px-5 py-2.5">
                      <div className="flex items-center gap-3">
                        {p.image_url ? <img src={p.image_url} alt="" className="h-10 w-10 rounded object-cover" /> : <div className="h-10 w-10 rounded bg-gray-100" />}
                        <span className="font-medium">{p.name}</span>
                      </div>
                    </td>
                    <td className="px-3 text-gray-600">{p.category}</td>
                    <td className="px-3 tabular-nums">{nzd(p.price_nzd)}</td>
                    <td className={`px-3 tabular-nums ${p.stock_quantity <= 0 ? 'text-red-700' : ''}`}>{p.stock_quantity}</td>
                    <td className="px-5 text-right">{p.is_active ? <Pill tone="green">In store</Pill> : <Pill>Hidden</Pill>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
        )}
      </div>

      {open && <OrderPanel key={open.id} order={open} onClose={() => setOpenId(null)} onSaved={loadOrders} />}
      {editing && <ProductForm product={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); loadProducts(); }} />}
    </StaffShell>
  );
}

function OrderPanel({ order: o, onClose, onSaved }) {
  const [f, setF] = useState({
    status: o.status,
    shipping_cost_nzd: o.shipping_cost_nzd ?? '',
    payment_method: o.payment_method || '',
    payment_reference: o.payment_reference || '',
    tracking_number: o.tracking_number || '',
    admin_notes: o.admin_notes || '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const total = Number(o.subtotal_nzd || 0) + Number(f.shipping_cost_nzd || 0);

  const save = async (over = {}) => {
    const u = { ...f, ...over };
    u.shipping_cost_nzd = u.shipping_cost_nzd === '' ? null : Number(u.shipping_cost_nzd);
    u.total_nzd = Number(o.subtotal_nzd || 0) + Number(u.shipping_cost_nzd || 0);
    const now = new Date().toISOString();
    if (u.status === 'invoice_sent' && !o.invoice_sent_at) u.invoice_sent_at = now;
    if (u.status === 'paid' && !o.paid_at) u.paid_at = now;
    if (u.status === 'shipped' && !o.shipped_at) u.shipped_at = now;
    setBusy(true);
    const { error } = await supabase.from('store_orders').update(u).eq('id', o.id);
    setBusy(false);
    if (error) { toast.error('Could not save the order'); return; }
    toast.success('Order saved');
    setF((x) => ({ ...x, status: u.status }));
    onSaved();
  };

  const next = FLOW[FLOW.indexOf(o.status) + 1];
  const nextLabel = { invoice_sent: 'Mark invoice sent', paid: 'Mark paid', shipped: 'Mark shipped', delivered: 'Mark delivered' }[next];
  const address = [o.delivery_address_line, o.delivery_city, o.delivery_postal_code, o.delivery_country].filter(Boolean).join(', ');

  return (
    <SidePanel
      kicker={`Order · ${ago(o.created_at)}`}
      title={`#${o.order_number || o.id.slice(0, 6)} · ${o.customer_name}`}
      onClose={onClose}
      footer={(
        <>
          {nextLabel && o.status !== 'cancelled' && <button className={BTN} disabled={busy} onClick={() => save({ status: next })}>{nextLabel}</button>}
          <button className={BTN_2} disabled={busy} onClick={() => save()}>Save</button>
          {!['cancelled', 'delivered'].includes(o.status) && (
            <button className={`${BTN_2} ml-auto text-red-700`} disabled={busy} onClick={() => { if (window.confirm('Cancel this order?')) save({ status: 'cancelled' }); }}>Cancel order</button>
          )}
        </>
      )}
    >
      <div>
        <span className={LABEL}>Status</span>
        <SelectMenu size="sm" value={f.status} onChange={(v) => setF((x) => ({ ...x, status: v }))} className="w-48"
          options={Object.entries(STATUS).map(([value, [label]]) => ({ value, label }))} />
      </div>

      <Facts rows={[
        ['Email', o.customer_email && <a key="e" href={`mailto:${o.customer_email}`} className="hover:underline">{o.customer_email}</a>],
        ['Phone', o.customer_phone],
        ['WhatsApp', o.customer_whatsapp && <a key="w" href={`https://wa.me/${o.customer_whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" className="hover:underline">{o.customer_whatsapp}</a>],
        ['Deliver to', address],
        ['Invoice sent', o.invoice_sent_at && ago(o.invoice_sent_at)],
        ['Paid', o.paid_at && ago(o.paid_at)],
        ['Shipped', o.shipped_at && ago(o.shipped_at)],
      ]} />

      {o.customer_notes && <div><p className={LABEL}>Customer's note</p><p className="whitespace-pre-wrap text-gray-700">{o.customer_notes}</p></div>}

      <table className="w-full text-sm">
        <tbody className="divide-y divide-gray-100">
          {(o.items || []).map((i) => (
            <tr key={i.id}><td className="py-2">{i.product_name} × {i.quantity}</td><td className="text-right tabular-nums">{nzd(i.subtotal_nzd ?? i.product_price_nzd * i.quantity)}</td></tr>
          ))}
          <tr><td className="py-2 text-gray-500">Subtotal</td><td className="text-right tabular-nums text-gray-500">{nzd(o.subtotal_nzd)}</td></tr>
          <tr>
            <td className="py-2 text-gray-500">Shipping</td>
            <td className="text-right"><input type="number" step="0.01" min="0" value={f.shipping_cost_nzd} onChange={set('shipping_cost_nzd')} placeholder="0.00" className={`${INPUT} ml-auto w-28 py-1 text-right`} /></td>
          </tr>
          <tr><td className="py-2 font-medium">Total</td><td className="text-right font-medium tabular-nums">{nzd(total)}</td></tr>
        </tbody>
      </table>

      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className={LABEL}>Payment method</span><input className={INPUT} value={f.payment_method} onChange={set('payment_method')} placeholder="Bank transfer" /></label>
        <label className="block"><span className={LABEL}>Payment reference</span><input className={INPUT} value={f.payment_reference} onChange={set('payment_reference')} placeholder="Transaction ID" /></label>
        <label className="col-span-2 block"><span className={LABEL}>Tracking number</span><input className={INPUT} value={f.tracking_number} onChange={set('tracking_number')} /></label>
        <label className="col-span-2 block"><span className={LABEL}>Notes (staff only)</span><textarea rows={3} className={INPUT} value={f.admin_notes} onChange={set('admin_notes')} /></label>
      </div>
    </SidePanel>
  );
}

function ProductForm({ product, onClose, onSaved }) {
  const [f, setF] = useState(product);
  const [busy, setBusy] = useState(false);
  const isNew = !product.id;
  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setF((x) => ({ ...x, [k]: v, ...(k === 'name' && isNew ? { slug: slugify(v) } : {}) }));
  };

  const save = async () => {
    if (!f.name || f.price_nzd === '') { toast.error('Name and price are needed'); return; }
    const row = {
      name: f.name, slug: f.slug || slugify(f.name), description: f.description, image_url: f.image_url, category: f.category,
      price_nzd: parseFloat(f.price_nzd), stock_quantity: parseInt(f.stock_quantity, 10) || 0, is_active: !!f.is_active,
    };
    setBusy(true);
    const { error } = isNew
      ? await supabase.from('store_products').insert(row)
      : await supabase.from('store_products').update(row).eq('id', product.id);
    setBusy(false);
    if (error) { toast.error('Could not save the product'); return; }
    toast.success(isNew ? 'Product added' : 'Product saved');
    onSaved();
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${product.name}?`)) return;
    setBusy(true);
    const { error } = await supabase.from('store_products').delete().eq('id', product.id);
    setBusy(false);
    if (error) { toast.error('Could not delete. Hide it instead if it has orders.'); return; }
    toast.success('Product deleted');
    onSaved();
  };

  return (
    <Modal title={isNew ? 'Add product' : 'Edit product'} onClose={onClose}
      footer={(
        <>
          {!isNew && <button className={`${BTN_2} mr-auto text-red-700`} disabled={busy} onClick={remove}>Delete</button>}
          <button className={BTN_2} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={BTN} onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </>
      )}>
      <label className="block"><span className={LABEL}>Name</span><input className={INPUT} value={f.name} onChange={set('name')} /></label>
      <label className="block"><span className={LABEL}>Link</span><input className={INPUT} value={f.slug} onChange={set('slug')} /></label>
      <label className="block"><span className={LABEL}>Description</span><textarea rows={3} className={INPUT} value={f.description || ''} onChange={set('description')} /></label>
      <div className="grid grid-cols-3 gap-3">
        <label className="block"><span className={LABEL}>Price (NZD)</span><input type="number" step="0.01" min="0" className={INPUT} value={f.price_nzd} onChange={set('price_nzd')} /></label>
        <label className="block"><span className={LABEL}>Stock</span><input type="number" min="0" className={INPUT} value={f.stock_quantity} onChange={set('stock_quantity')} /></label>
        <div><span className={LABEL}>Category</span><SelectMenu size="sm" value={f.category} onChange={(v) => setF((x) => ({ ...x, category: v }))} options={CATEGORIES.map((c) => ({ value: c, label: c }))} className="w-full" /></div>
      </div>
      <label className="block"><span className={LABEL}>Image link</span><input className={INPUT} value={f.image_url || ''} onChange={set('image_url')} placeholder="https://" /></label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={!!f.is_active} onChange={set('is_active')} /> Show in the store</label>
    </Modal>
  );
}
