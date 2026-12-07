// Recitation passages: Qur'an text lookup, levels and next-passage suggestion.
//
// Text comes from quran_tajweed_aya (public read). A passage is one sūrah and
// an āyah range. Levels set a target length in words; a student moves up a
// level after a Good or Excellent review and down after Needs improvement.
// Suggestions continue from where the last passage ended, in teaching order:
// Al-Fātiḥah, then An-Nās back towards Al-Baqarah (short sūrahs first).

import { supabase } from './supabase';
import { SURAH_NAMES, AYAH_COUNTS } from '../utils/quran';

export const LEVELS = [
  { level: 1, words: 10 },
  { level: 2, words: 20 },
  { level: 3, words: 40 },
  { level: 4, words: 70 },
  { level: 5, words: 120 },
  { level: 6, words: 200 },
];
export const MAX_LEVEL = LEVELS.length;
export const targetWords = (level) => LEVELS[Math.min(Math.max(level, 1), MAX_LEVEL) - 1].words;

export const TEACHING_ORDER = [1, ...Array.from({ length: 113 }, (_, i) => 114 - i)]; // 1, 114, 113 … 2

export const wordCount = (text) => String(text || '').trim().split(/\s+/).filter(Boolean).length;

const suraCache = new Map();

/** All āyāt of a sūrah: [{ aya, text, words }] */
export function fetchSura(sura) {
  const n = Number(sura);
  if (!suraCache.has(n)) {
    const p = supabase
      .from('quran_tajweed_aya')
      .select('aya_number, aya_text')
      .eq('sura_number', n)
      .order('aya_number')
      .then(({ data, error }) => {
        if (error) throw error;
        return (data || []).map((r) => ({ aya: r.aya_number, text: r.aya_text, words: wordCount(r.aya_text) }));
      })
      .catch((e) => { suraCache.delete(n); throw e; });
    suraCache.set(n, p);
  }
  return suraCache.get(n);
}

/** Āyāt from..to of a sūrah. */
export async function fetchRange(sura, from, to) {
  const rows = await fetchSura(sura);
  return rows.filter((r) => r.aya >= from && r.aya <= to);
}

export function passageLabel(sura, from, to) {
  const name = SURAH_NAMES[sura] || `Sūrah ${sura}`;
  return from === to ? `${name} ${sura}:${from}` : `${name} ${sura}:${from}–${to}`;
}

/** Level after a review. */
export function nextLevel(level, grade) {
  const l = level || 1;
  if (grade === 'excellent' || grade === 'good') return Math.min(l + 1, MAX_LEVEL);
  if (grade === 'needs_improvement') return Math.max(l - 1, 1);
  return l;
}

/** Where the next passage starts, given the last one. */
function nextStart(last) {
  if (!last?.sura) return { sura: 1, aya: 1 };
  if (last.aya_to < AYAH_COUNTS[last.sura]) return { sura: last.sura, aya: last.aya_to + 1 };
  const i = TEACHING_ORDER.indexOf(last.sura);
  const sura = TEACHING_ORDER[(i + 1) % TEACHING_ORDER.length];
  return { sura, aya: 1 };
}

/**
 * Build a passage of about targetWords(level) words starting at (sura, aya).
 * Stays within one sūrah; takes the rest of the sūrah when little is left.
 */
export async function buildPassage(sura, fromAya, level) {
  const rows = (await fetchSura(sura)).filter((r) => r.aya >= fromAya);
  const target = targetWords(level);
  let words = 0;
  let to = fromAya;
  for (const r of rows) {
    if (words > 0 && words + r.words > target * 1.25) break;
    words += r.words;
    to = r.aya;
    if (words >= target) break;
  }
  const rest = rows.filter((r) => r.aya > to).reduce((s, r) => s + r.words, 0);
  if (rest > 0 && rest <= target * 0.3) {
    words += rest;
    to = rows[rows.length - 1].aya;
  }
  return { sura, aya_from: fromAya, aya_to: to, word_count: words, level, label: passageLabel(sura, fromAya, to) };
}

/**
 * Suggest the next passage from the student's history (newest first).
 * Uses the last passage with a Qur'an reference and the last review's grade.
 */
export async function suggestPassage(history = []) {
  const last = history.find((h) => h.sura);
  const lastReviewed = history.find((h) => h.status === 'reviewed' && h.level);
  const level = lastReviewed ? nextLevel(lastReviewed.level, lastReviewed.grade) : (last?.level || 1);
  // An unreviewed last passage is repeated rather than skipped.
  const start = last && last.status !== 'reviewed' ? { sura: last.sura, aya: last.aya_from } : nextStart(last);
  return buildPassage(start.sura, start.aya, level);
}

/** Recent recitations for a student and program, newest first. */
export async function fetchHistory(studentId, programId, limit = 10) {
  const { data, error } = await supabase
    .from('recitations')
    .select('id, sura, aya_from, aya_to, word_count, level, grade, status, passage, created_at, reviewed_at, lesson_item_id')
    .eq('student_id', studentId)
    .eq('program_id', programId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

/** Columns for inserting a passage into recitations. */
export const passageColumns = (p) => ({
  passage: p.label,
  sura: p.sura,
  aya_from: p.aya_from,
  aya_to: p.aya_to,
  word_count: p.word_count,
  level: p.level,
});
