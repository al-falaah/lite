import { useEffect, useState } from 'react';
import { supabase } from '../../services/supabase';
import { toast } from 'sonner';
import { PROGRAMS } from '../../config/programs';
import { Segmented } from '../common/Picker';
import { hasReadingTests } from '../../services/liveTests';

// Stored values stay 'online' (theory) and 'oral' (recitation).
const MODES = [{ value: 'online', label: 'Theory' }, { value: 'oral', label: 'Recitation' }];
// Reading tests (read live to the teacher) exist only for these programmes.
const modesFor = (program) => (hasReadingTests(program) ? [...MODES, { value: 'live', label: 'With teacher' }] : MODES);
const ORAL_DEFAULT = { topics: [], pool: 20, answer: 5 };
const num = (v, lo, hi) => Math.min(hi, Math.max(lo, parseInt(v, 10) || lo));

/** One oral test: which tajweed topics, how many numbers in the pool, how many to answer. */
function OralSetup({ label, config, topics, approved, onChange }) {
  const cfg = { ...ORAL_DEFAULT, ...(config || {}) };
  const chosen = cfg.topics.length ? cfg.topics : topics.map((t) => t.id);
  const inPool = chosen.reduce((s, id) => s + (approved[id] || 0), 0);
  const toggle = (id) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    onChange({ ...cfg, topics: next.length === topics.length ? [] : next });
  };
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-sm font-medium">{label}</p>
        <label className="flex items-center gap-1.5 text-xs text-gray-600">Student answers
          <input type="number" min="1" max={cfg.pool} value={cfg.answer} onChange={(e) => onChange({ ...cfg, answer: num(e.target.value, 1, cfg.pool) })}
            className="w-14 rounded-md border border-gray-300 px-2 py-1 text-sm" />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-gray-600">chosen from
          <input type="number" min="1" max="40" value={cfg.pool} onChange={(e) => { const pool = num(e.target.value, 1, 40); onChange({ ...cfg, pool, answer: Math.min(cfg.answer, pool) }); }}
            className="w-14 rounded-md border border-gray-300 px-2 py-1 text-sm" /> numbers
        </label>
        <span className="text-xs text-gray-500">{cfg.answer * 10} marks: each number 5 reading + 5 tajweed</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {topics.map((t) => {
          const on = chosen.includes(t.id);
          return (
            <button key={t.id} type="button" onClick={() => toggle(t.id)}
              className={`rounded-md border px-2 py-1 text-xs ${on ? 'border-wine-400 bg-wine-50 text-wine-800' : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'}`}>
              <span dir="rtl" lang="ar" className="font-arabic text-sm">{t.name_ar}</span> ({t.translit}) <span className="tabular-nums text-gray-500">{approved[t.id] || 0}</span>
            </button>
          );
        })}
      </div>
      <p className={`mt-2 text-xs ${inPool < cfg.pool * 2 ? 'text-amber-700' : 'text-gray-500'}`}>
        {inPool} approved questions in these topics.{inPool < cfg.pool * 2 ? ' Approve more under Tajweed questions so each student gets a different draw.' : ''}
      </p>
    </div>
  );
}

export default function TestSettingsPanel({ settings, onSettingsUpdate }) {
  const [saving, setSaving] = useState(null); // program_id being saved
  const [topics, setTopics] = useState([]);
  const [approved, setApproved] = useState({});

  useEffect(() => {
    supabase.from('tajweed_topics').select('id, name_ar, translit, sort').order('sort').then(({ data }) => setTopics(data || []));
    supabase.rpc('tajweed_bank_counts').then(({ data }) => {
      const a = {};
      (data || []).filter((r) => r.status === 'approved').forEach((r) => { a[r.topic_id] = Number(r.n); });
      setApproved(a);
    });
  }, []);

  const handleOralChange = (programId, key, cfg) => {
    const setting = settings.find(s => s.program_id === programId);
    handleChange(programId, 'oral_config', { ...(setting?.oral_config || {}), [key]: cfg });
  };

  const handleChange = (programId, field, value) => {
    const updated = settings.map(s =>
      s.program_id === programId ? { ...s, [field]: value } : s
    );
    onSettingsUpdate(updated);
  };

  const handleTestModeChange = (programId, key, mode) => {
    const setting = settings.find(s => s.program_id === programId);
    if (!setting) return;
    const modes = { ...(setting.milestone_test_modes || {}) };
    if (mode === 'online') {
      delete modes[key]; // online is default, no need to store
    } else {
      modes[key] = mode;
    }
    handleChange(programId, 'milestone_test_modes', modes);
  };

  const handleSave = async (programId) => {
    const setting = settings.find(s => s.program_id === programId);
    if (!setting) return;

    // Validate weights sum to 100
    if (setting.milestone_test_weight + setting.final_exam_weight !== 100) {
      toast.error('Milestone weight + Final exam weight must equal 100%');
      return;
    }

    setSaving(programId);
    try {
      const { error } = await supabase
        .from('program_test_settings')
        .update({
          milestone_test_weight: setting.milestone_test_weight,
          final_exam_weight: setting.final_exam_weight,
          pass_mark: setting.pass_mark,
          milestone_question_count: setting.milestone_question_count,
          exam_question_count: setting.exam_question_count,
          milestone_time_limit: setting.milestone_time_limit,
          exam_time_limit: setting.exam_time_limit,
          allow_exam_retake: setting.allow_exam_retake,
          max_exam_retakes: setting.max_exam_retakes,
          show_correct_answers: setting.show_correct_answers,
          show_wrong_answers: setting.show_wrong_answers,
          show_explanations: setting.show_explanations,
          milestone_test_modes: setting.milestone_test_modes || {},
          oral_config: setting.oral_config || {},
        })
        .eq('program_id', programId);

      if (error) throw error;
      toast.success(`Settings saved for ${PROGRAMS[programId]?.shortName || programId}`);
    } catch (error) {
      console.error('Error saving settings:', error);
      toast.error('Failed to save settings');
    } finally {
      setSaving(null);
    }
  };

  if (!settings || settings.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500">
        <p>Loading…</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {settings.map((setting) => {
        const program = PROGRAMS[setting.program_id];
        if (!program) return null;

        return (
          <div key={setting.program_id} className="rounded-lg border border-gray-200 bg-white p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="font-medium">{program.name}</h3>
                <p className="text-sm text-gray-500">{program.shortName} · {program.milestones.length} milestones</p>
              </div>
              <button
                onClick={() => handleSave(setting.program_id)}
                disabled={saving === setting.program_id}
                className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50"
              >
                {saving === setting.program_id ? 'Saving…' : 'Save'}
              </button>
            </div>

            {/* Weights & Pass Mark */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 mb-1">
                  Milestone weight (%)
                </label>
                <input
                  type="number" min="0" max="100"
                  value={setting.milestone_test_weight}
                  onChange={(e) => {
                    const val = parseInt(e.target.value) || 0;
                    handleChange(setting.program_id, 'milestone_test_weight', val);
                    handleChange(setting.program_id, 'final_exam_weight', 100 - val);
                  }}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 mb-1">
                  Final exam weight (%)
                </label>
                <input
                  type="number" min="0" max="100"
                  value={setting.final_exam_weight}
                  onChange={(e) => {
                    const val = parseInt(e.target.value) || 0;
                    handleChange(setting.program_id, 'final_exam_weight', val);
                    handleChange(setting.program_id, 'milestone_test_weight', 100 - val);
                  }}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 mb-1">
                  Pass mark (%)
                </label>
                <input
                  type="number" min="0" max="100"
                  value={setting.pass_mark}
                  onChange={(e) => handleChange(setting.program_id, 'pass_mark', parseInt(e.target.value) || 0)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Question Counts & Time Limits */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
              <div className="rounded-md bg-gray-50 p-4">
                <p className="mb-3 text-sm font-medium">Milestone tests</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-gray-500">Questions per test</label>
                    <input
                      type="number" min="1"
                      value={setting.milestone_question_count}
                      onChange={(e) => handleChange(setting.program_id, 'milestone_question_count', parseInt(e.target.value) || 1)}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none mt-1"
                    />
                  </div>
                  <div>
                    <label className="flex items-center gap-1 text-xs text-gray-500">
                      Time limit (mins)
                    </label>
                    <input
                      type="number" min="1"
                      value={setting.milestone_time_limit}
                      onChange={(e) => handleChange(setting.program_id, 'milestone_time_limit', parseInt(e.target.value) || 1)}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none mt-1"
                    />
                  </div>
                </div>
              </div>
              <div className="rounded-md bg-gray-50 p-4">
                <p className="mb-3 text-sm font-medium">Final exam</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-gray-500">Questions per exam</label>
                    <input
                      type="number" min="1"
                      value={setting.exam_question_count}
                      onChange={(e) => handleChange(setting.program_id, 'exam_question_count', parseInt(e.target.value) || 1)}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none mt-1"
                    />
                  </div>
                  <div>
                    <label className="flex items-center gap-1 text-xs text-gray-500">
                      Time limit (mins)
                    </label>
                    <input
                      type="number" min="1"
                      value={setting.exam_time_limit}
                      onChange={(e) => handleChange(setting.program_id, 'exam_time_limit', parseInt(e.target.value) || 1)}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-wine-600 focus:outline-none mt-1"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Retake & Review Settings */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-md bg-gray-50 p-4">
                <p className="mb-3 text-sm font-medium flex items-center gap-1.5">
                  Retakes
                </p>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={setting.allow_exam_retake}
                      onChange={(e) => handleChange(setting.program_id, 'allow_exam_retake', e.target.checked)}
                      className="rounded border-gray-300 text-wine-600"
                    />
                    Allow a final exam retake
                  </label>
                  {setting.allow_exam_retake && (
                    <div className="ml-6">
                      <label className="text-xs text-gray-500">Max retakes</label>
                      <input
                        type="number" min="1" max="5"
                        value={setting.max_exam_retakes}
                        onChange={(e) => handleChange(setting.program_id, 'max_exam_retakes', parseInt(e.target.value) || 1)}
                        className="w-20 px-2 py-1 border border-gray-300 rounded-lg text-sm ml-2"
                      />
                    </div>
                  )}
                </div>
              </div>
              <div className="rounded-md bg-gray-50 p-4">
                <p className="mb-3 text-sm font-medium flex items-center gap-1.5">
                  Answer review
                </p>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={setting.show_wrong_answers}
                      onChange={(e) => handleChange(setting.program_id, 'show_wrong_answers', e.target.checked)}
                      className="rounded border-gray-300 text-wine-600"
                    />
                    Show wrong answers
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={setting.show_correct_answers}
                      onChange={(e) => handleChange(setting.program_id, 'show_correct_answers', e.target.checked)}
                      className="rounded border-gray-300 text-wine-600"
                    />
                    Show correct answers
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={setting.show_explanations}
                      onChange={(e) => handleChange(setting.program_id, 'show_explanations', e.target.checked)}
                      className="rounded border-gray-300 text-wine-600"
                    />
                    
                    Show explanations
                  </label>
                </div>
              </div>
            </div>

            {/* Test Mode per Milestone/Exam */}
            <div className="mt-5 rounded-md bg-gray-50 p-4">
              <p className="mb-3 text-sm font-medium flex items-center gap-1.5">
                Theory or recitation
              </p>
              <p className="text-xs text-gray-500 mb-3">
                Theory: questions on screen from the theory question bank, marked automatically. Recitation: the student reads and records passages and answers tajweed questions on them; the teacher marks the readings.{hasReadingTests(setting.program_id) ? ' With teacher: the student reads in a live session and the teacher marks it.' : ''}
              </p>
              <div className={`grid gap-2 ${hasReadingTests(setting.program_id) ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'}`}>
                {program.milestones.map((milestone, idx) => {
                  const mode = (setting.milestone_test_modes || {})[String(idx)] || 'online';
                  return (
                    <div key={idx} className="flex items-center justify-between bg-white border border-gray-200 rounded-lg px-3 py-2">
                      <span className="text-xs font-medium text-gray-700 truncate mr-2">M{idx + 1}</span>
                      <Segmented size="sm" value={mode} onChange={(v) => handleTestModeChange(setting.program_id, String(idx), v)} options={modesFor(setting.program_id)} ariaLabel="Mode" />
                    </div>
                  );
                })}
                {/* Final Exam mode */}
                <div className="flex items-center justify-between bg-white border border-gray-200 rounded-lg px-3 py-2">
                  <span className="text-xs font-medium text-gray-700 truncate mr-2">Final exam</span>
                  <Segmented size="sm" value={(setting.milestone_test_modes || {})['final_exam'] || 'online'} onChange={(v) => handleTestModeChange(setting.program_id, 'final_exam', v)} options={modesFor(setting.program_id)} ariaLabel="Mode" />
                </div>
              </div>
              {[...program.milestones.map((m, i) => [String(i), `Milestone ${i + 1} · ${m.name}`]), ['final_exam', 'Final exam']]
                .filter(([k]) => (setting.milestone_test_modes || {})[k] === 'oral').length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="text-sm font-medium">Recitation tests</p>
                  {[...program.milestones.map((m, i) => [String(i), `Milestone ${i + 1} · ${m.name}`]), ['final_exam', 'Final exam']]
                    .filter(([k]) => (setting.milestone_test_modes || {})[k] === 'oral')
                    .map(([k, label]) => (
                      <OralSetup key={k} label={label} config={(setting.oral_config || {})[k]} topics={topics} approved={approved}
                        onChange={(cfg) => handleOralChange(setting.program_id, k, cfg)} />
                    ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
