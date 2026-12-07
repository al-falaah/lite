import { useState, useEffect } from 'react';
import { supabase } from '../../services/supabase';
import { toast } from 'sonner';
import { CARD, THEAD, BTN_SM } from '../staff/styles';

const PROGRAM_LABELS = {
  qari: { name: "QARI – Qur'an & Arabic Reading Literacy", short: 'QARI' },
  tajweed: { name: 'TMP – Tajweed Mastery Program', short: 'TMP' },
  essentials: { name: 'EASI – Essential Arabic & Islamic Studies', short: 'EASI' },
};

const PROGRAM_ORDER = ['qari', 'tajweed', 'essentials'];

export default function PricingSettings() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(null); // program_id being saved

  useEffect(() => {
    fetchPricing();
  }, []);

  const fetchPricing = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('program_pricing')
      .select('*');
    if (error) {
      toast.error('Failed to load pricing');
      console.error(error);
    } else {
      // Sort by defined order
      const sorted = PROGRAM_ORDER
        .map(id => data.find(r => r.program_id === id))
        .filter(Boolean);
      setRows(sorted);
    }
    setLoading(false);
  };

  const updateField = (programId, field, value) => {
    setRows(prev =>
      prev.map(r =>
        r.program_id === programId ? { ...r, [field]: value } : r
      )
    );
  };

  const handleSave = async (row) => {
    setSaving(row.program_id);
    try {
      const updates = {
        hourly_rate: parseFloat(row.hourly_rate),
        hours_per_week: parseFloat(row.hours_per_week),
        total_weeks: parseInt(row.total_weeks, 10),
        updated_at: new Date().toISOString(),
      };

      if (row.pricing_type === 'one-time') {
        updates.current_price = parseFloat(row.current_price);
      } else {
        updates.current_price_monthly = parseFloat(row.current_price_monthly);
        updates.current_price_annual = parseFloat(row.current_price_annual);
      }

      // Validate
      if (Object.values(updates).some(v => typeof v === 'number' && isNaN(v))) {
        toast.error('Please enter valid numbers');
        return;
      }

      const { error } = await supabase
        .from('program_pricing')
        .update(updates)
        .eq('program_id', row.program_id);

      if (error) throw error;
      toast.success(`${PROGRAM_LABELS[row.program_id]?.short || row.program_id} fees saved`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to save: ' + (err.message || 'Unknown error'));
    } finally {
      setSaving(null);
    }
  };

  const calcFullPrice = (row) => {
    const hr = parseFloat(row.hourly_rate) || 0;
    const hpw = parseFloat(row.hours_per_week) || 0;
    const tw = parseInt(row.total_weeks, 10) || 0;
    return hr * hpw * tw;
  };

  const calcDiscount = (row) => {
    const full = calcFullPrice(row);
    if (full <= 0) return 0;
    if (row.pricing_type === 'one-time') {
      const current = parseFloat(row.current_price) || 0;
      return Math.round((1 - current / full) * 100);
    }
    const months = Math.max(1, Math.round((parseInt(row.total_weeks, 10) || 0) / 4.33));
    const totalPaid = (parseFloat(row.current_price_monthly) || 0) * months;
    return Math.round((1 - totalPaid / full) * 100);
  };

  const num = 'w-24 rounded-md border border-gray-300 px-2 py-1.5 text-right text-sm tabular-nums focus:border-wine-600 focus:outline-none';
  const field = (row, key) => (
    <input type="number" step="0.01" min="0" value={row[key] ?? ''} onChange={(e) => updateField(row.program_id, key, e.target.value)} className={num} />
  );

  return (
    <section className={`${CARD} overflow-x-auto`}>
      <div className="border-b border-gray-100 px-5 py-3.5">
        <h2 className="font-medium">Fees</h2>
        <p className="mt-0.5 text-sm text-gray-500">Changes show on the website and in Stripe straight away. Market rate is hourly rate × hours a week × weeks.</p>
      </div>
      {loading ? <p className="px-5 py-6 text-sm text-gray-500">Loading…</p> : (
        <table className="w-full min-w-[900px] text-sm">
          <thead className={THEAD}>
            <tr>
              <th className="px-5 py-2.5">Program</th>
              <th className="px-2 text-right">Hourly rate</th>
              <th className="px-2 text-right">Hours a week</th>
              <th className="px-2 text-right">Weeks</th>
              <th className="px-2 text-right">Fee</th>
              <th className="px-2 text-right">Yearly fee</th>
              <th className="px-3 text-right">Market rate</th>
              <th className="px-5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row) => {
              const label = PROGRAM_LABELS[row.program_id] || { name: row.program_id, short: row.program_id };
              const discount = calcDiscount(row);
              const once = row.pricing_type === 'one-time';
              return (
                <tr key={row.program_id}>
                  <td className="px-5 py-3 font-medium">{label.name}<div className="text-xs font-normal text-gray-500">{once ? 'One payment' : 'Monthly or yearly'}</div></td>
                  <td className="px-2 text-right">{field(row, 'hourly_rate')}</td>
                  <td className="px-2 text-right">{field(row, 'hours_per_week')}</td>
                  <td className="px-2 text-right">{field(row, 'total_weeks')}</td>
                  <td className="px-2 text-right">{once ? field(row, 'current_price') : <span className="inline-flex items-center gap-1">{field(row, 'current_price_monthly')}<span className="text-xs text-gray-500">/mo</span></span>}</td>
                  <td className="px-2 text-right">{once ? <span className="text-gray-400">–</span> : field(row, 'current_price_annual')}</td>
                  <td className="px-3 text-right tabular-nums">
                    ${calcFullPrice(row).toLocaleString()}
                    {discount > 0 && <div className="text-xs text-wine-700">{discount}% subsidised</div>}
                  </td>
                  <td className="px-5 text-right">
                    <button onClick={() => handleSave(row)} disabled={saving === row.program_id} className={BTN_SM}>{saving === row.program_id ? 'Saving…' : 'Save'}</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
