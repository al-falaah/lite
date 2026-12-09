import { INPUT } from '../staff/styles';

// "Email the student and teacher" with an optional note.
// value: { send: boolean, note: string }
export default function NoticeFields({ value, onChange, who = 'the student and teacher' }) {
  return (
    <div className="space-y-2 rounded-md border border-gray-200 p-3">
      <label className="flex cursor-pointer items-center gap-2.5">
        <input type="checkbox" className="accent-wine-700" checked={value.send} onChange={(e) => onChange({ ...value, send: e.target.checked })} />
        <span>Email {who}</span>
      </label>
      {value.send && (
        <textarea rows={2} className={INPUT} value={value.note} placeholder="Note for the email (optional)"
          onChange={(e) => onChange({ ...value, note: e.target.value })} />
      )}
    </div>
  );
}
