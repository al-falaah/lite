// The owner's recordings of each sākin syllable, kept in the public `makharij-audio` bucket (one file per letter,
// named `<id>-sakin`). Staff record or upload them on the Recordings page; the explorer lists the bucket once and
// plays a letter's file when the animation reaches the makhraj. Letters with no file stay silent.
import { supabase } from '../../services/supabase';

export const BUCKET = 'makharij-audio';
export const MAX_BYTES = 5 * 1024 * 1024;
export const ALLOWED = ['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav'];
export const pathFor = (id) => `${id}-sakin`;

// { [letterId]: { url, updated } } for every letter that has a recording. The URL carries the file's update time,
// so a re-recorded syllable is not served from the browser's cache.
export async function listRecordings() {
  const { data, error } = await supabase.storage.from(BUCKET).list('', { limit: 200 });
  if (error) throw error;
  const out = {};
  for (const f of data || []) {
    const m = /^(.+)-sakin$/.exec(f.name);
    if (!m) continue;
    const updated = f.updated_at || f.created_at || '';
    const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(f.name);
    out[m[1]] = { url: `${pub.publicUrl}?v=${encodeURIComponent(updated)}`, updated };
  }
  return out;
}

export async function saveRecording(id, blob) {
  const type = (blob.type || 'audio/webm').split(';')[0];
  const { error } = await supabase.storage.from(BUCKET).upload(pathFor(id), blob, { upsert: true, contentType: type, cacheControl: '3600' });
  if (error) throw error;
}

export async function deleteRecording(id) {
  const { error } = await supabase.storage.from(BUCKET).remove([pathFor(id)]);
  if (error) throw error;
}
