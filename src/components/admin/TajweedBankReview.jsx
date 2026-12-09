import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../../services/supabase';
import { Segmented } from '../common/Picker';
import OralPassage from '../oral/OralPassage';
import { SURAH_NAMES } from '../../utils/quran';

// Academic dean / director: check the questions generated from the tajweed
// notes. Only approved ones are drawn into oral tests.
// Keys: A approve · R remove · ↓/J next · ↑/K previous · U undo.

const PAGE = 20;
const STATUS = [{ value: 'pending', label: 'To check' }, { value: 'approved', label: 'Approved' }, { value: 'removed', label: 'Removed' }];
const BTN = 'inline-flex items-center justify-center rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
const BTN_PRIMARY = 'inline-flex items-center justify-center rounded-md bg-wine-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50';

export default function TajweedBankReview() {
  const [topics, setTopics] = useState([]);
  const [counts, setCounts] = useState({});
  const [topic, setTopic] = useState(null);
  const [status, setStatus] = useState('pending');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState(null);
  const [ayat, setAyat] = useState({});
  const [focus, setFocus] = useState(0);
  const [done, setDone] = useState({}); // id -> new status, this page
  const history = useRef([]); // [{ids, from}]
  const refs = useRef([]);

  const loadCounts = useCallback(async () => {
    const { data } = await supabase.rpc('tajweed_bank_counts');
    const c = {};
    (data || []).forEach((r) => { c[r.topic_id] = { ...(c[r.topic_id] || {}), [r.status]: Number(r.n) }; });
    setCounts(c);
  }, []);

  useEffect(() => {
    supabase.from('tajweed_topics').select('*').order('sort').then(({ data }) => {
      setTopics(data || []);
      if (data?.length) setTopic((t) => t || data[0].id);
    });
    loadCounts();
  }, [loadCounts]);

  const load = useCallback(async () => {
    if (!topic) return;
    setRows(null); setDone({}); setFocus(0);
    const { data, error } = await supabase.from('tajweed_bank').select('*')
      .eq('topic_id', topic).eq('status', status)
      .order('sura').order('aya').order('word_from')
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) { toast.error('Could not load questions'); setRows([]); return; }
    setRows(data || []);
    const pairs = [...new Set((data || []).map((r) => `${r.sura}:${r.aya}`))];
    if (!pairs.length) return;
    const { data: a } = await supabase.from('quran_tajweed_aya').select('sura_number, aya_number, aya_text, content')
      .or(pairs.map((p) => { const [s, n] = p.split(':'); return `and(sura_number.eq.${s},aya_number.eq.${n})`; }).join(','));
    const map = {};
    (a || []).forEach((x) => { map[`${x.sura_number}:${x.aya_number}`] = x; });
    setAyat(map);
  }, [topic, status, page]);
  useEffect(() => { load(); }, [load]);

  const review = useCallback(async (ids, to, { silent } = {}) => {
    if (!ids.length) return;
    const prev = Object.fromEntries(ids.map((id) => [id, done[id] || status]));
    setDone((d) => ({ ...d, ...Object.fromEntries(ids.map((id) => [id, to])) }));
    const { error } = await supabase.rpc('tajweed_bank_review', { p_ids: ids, p_status: to });
    if (error) { toast.error('Could not save'); setDone((d) => ({ ...d, ...prev })); return; }
    if (!silent) history.current.push(prev);
    loadCounts();
  }, [done, status, loadCounts]);

  const undo = useCallback(async () => {
    const prev = history.current.pop();
    if (!prev) return;
    const byStatus = {};
    Object.entries(prev).forEach(([id, s]) => { (byStatus[s] = byStatus[s] || []).push(id); });
    for (const [s, ids] of Object.entries(byStatus)) await review(ids, s, { silent: true });
    const first = rows?.findIndex((r) => prev[r.id]);
    if (first >= 0) setFocus(first);
  }, [review, rows]);

  const act = useCallback((i, to) => {
    const r = rows?.[i];
    if (!r) return;
    review([r.id], to);
    setFocus(Math.min(i + 1, rows.length - 1));
  }, [rows, review]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest('input, textarea, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'a') { e.preventDefault(); act(focus, 'approved'); }
      else if (k === 'r') { e.preventDefault(); act(focus, 'removed'); }
      else if (k === 'p') { e.preventDefault(); act(focus, 'pending'); }
      else if (k === 'u') { e.preventDefault(); undo(); }
      else if (k === 'arrowdown' || k === 'j') { e.preventDefault(); setFocus((f) => Math.min(f + 1, (rows?.length || 1) - 1)); }
      else if (k === 'arrowup' || k === 'k') { e.preventDefault(); setFocus((f) => Math.max(f - 1, 0)); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [act, undo, focus, rows]);

  useEffect(() => { refs.current[focus]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [focus]);

  const t = topics.find((x) => x.id === topic);
  const c = counts[topic] || {};
  const total = c[status] || 0;
  const left = rows ? rows.filter((r) => !done[r.id] || done[r.id] === status).map((r) => r.id) : [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        Questions built from the tajweed notes on each āyah. Check that the highlighted words carry the rule named.
        Only approved questions are drawn into recitation tests. Keys: <b>A</b> approve, <b>R</b> remove, <b>↓ ↑</b> move, <b>U</b> undo.
      </p>

      <div className="flex flex-wrap gap-1.5">
        {topics.map((x) => {
          const n = counts[x.id] || {};
          return (
            <button key={x.id} onClick={() => { setTopic(x.id); setPage(0); }}
              className={`rounded-md border px-2.5 py-1.5 text-left text-xs ${topic === x.id ? 'border-wine-400 bg-wine-50 text-wine-800' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}>
              <span dir="rtl" lang="ar" className="font-arabic text-sm">{x.name_ar}</span>
              <span className="ml-1.5 tabular-nums text-gray-500">{n.approved || 0}✓ · {n.pending || 0} left</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Segmented size="sm" value={status} onChange={(v) => { setStatus(v); setPage(0); }} options={STATUS} ariaLabel="Status" />
        {t && <span className="text-sm text-gray-700"><span dir="rtl" lang="ar" className="font-arabic">{t.name_ar}</span> ({t.translit}) · {total} {STATUS.find((s) => s.value === status).label.toLowerCase()}</span>}
      </div>

      {rows === null ? <p className="text-sm text-gray-500">Loading…</p> : rows.length === 0 ? (
        <p className="rounded-lg border border-gray-200 bg-white px-5 py-6 text-sm text-gray-500">Nothing here.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r, i) => {
            const a = ayat[`${r.sura}:${r.aya}`];
            const now = done[r.id];
            const changed = now && now !== status;
            return (
              <li key={r.id} ref={(el) => { refs.current[i] = el; }} onClick={() => setFocus(i)}
                className={`rounded-lg border bg-white px-4 py-3 ${i === focus ? 'border-wine-400 ring-2 ring-wine-600/15' : 'border-gray-200'} ${changed ? 'opacity-50' : ''}`}>
                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                  <span className="font-medium text-gray-700">{SURAH_NAMES[r.sura]} {r.sura}:{r.aya}</span>
                  {r.also?.length > 0 && <span>· also noted here: {r.also.map((id) => topics.find((x) => x.id === id)?.name_ar || id).join('، ')}</span>}
                  <span className="ml-auto flex gap-1.5">
                    {changed && <span className={`rounded-full px-2 py-0.5 font-medium ${now === 'approved' ? 'bg-green-50 text-green-700' : now === 'removed' ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-600'}`}>{now === 'approved' ? 'Approved' : now === 'removed' ? 'Removed' : 'To check'}</span>}
                    {status !== 'removed' && now !== 'removed' && <button onClick={(e) => { e.stopPropagation(); act(i, 'removed'); }} className={BTN}>Remove</button>}
                    {status !== 'approved' && now !== 'approved' && <button onClick={(e) => { e.stopPropagation(); act(i, 'approved'); }} className={BTN_PRIMARY}>Approve</button>}
                    {status !== 'pending' && !changed && <button onClick={(e) => { e.stopPropagation(); act(i, 'pending'); }} className={BTN}>Back to check</button>}
                  </span>
                </div>
                {a ? <OralPassage ayat={[{ aya: r.aya, text: a.aya_text }]} mark={{ aya: r.aya, from: r.word_from, to: r.word_to }} size="text-2xl" className="mt-1" />
                  : <p dir="rtl" lang="ar" className="font-quran text-2xl">{r.words}</p>}
                {a?.content && i === focus && <p dir="rtl" lang="ar" className="mt-1 whitespace-pre-line font-arabic text-sm leading-7 text-gray-600">{a.content}</p>}
              </li>
            );
          })}
        </ul>
      )}

      {rows?.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-4">
          {status === 'pending' && <button onClick={() => review(left, 'approved')} disabled={!left.length} className={BTN_PRIMARY}>Approve all {left.length} left on this page</button>}
          <button onClick={undo} className={BTN}>Undo</button>
          <span className="ml-auto flex items-center gap-2 text-sm text-gray-600">
            {status !== 'pending' && <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} className={BTN}>Previous</button>}
            {status === 'pending'
              ? <button onClick={load} className={BTN}>Next {PAGE}</button>
              : <button onClick={() => setPage((p) => p + 1)} disabled={(page + 1) * PAGE >= total} className={BTN}>Next</button>}
          </span>
        </div>
      )}
    </div>
  );
}
