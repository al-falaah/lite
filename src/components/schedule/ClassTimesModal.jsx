import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../../services/supabase';
import { legacyFields, prefsOf, zoneOptions } from '../../services/availability';
import { SelectMenu } from '../common/Picker';
import { Modal } from '../staff/ui';
import { BTN, BTN_2, INPUT, LABEL } from '../staff/styles';
import PreferredTimesGrid from './PreferredTimesGrid';

// Student portal: the times a student can attend classes.
export default function ClassTimesModal({ student, onClose, onSaved }) {
  const start = prefsOf(student);
  const [slots, setSlots] = useState(start.slots);
  const [tz, setTz] = useState(student.preferred_slots?.length ? start.tz : (student.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone));
  const [notes, setNotes] = useState(student.availability_notes || '');
  const [busy, setBusy] = useState(false);
  const zones = useMemo(() => zoneOptions([tz, Intl.DateTimeFormat().resolvedOptions().timeZone]), [tz]);

  const save = async () => {
    if (!slots.length) { toast.error('Choose at least one time'); return; }
    setBusy(true);
    const legacy = legacyFields(slots);
    const { error } = await supabase.rpc('set_my_preferred_times', {
      p_slots: slots, p_timezone: tz, p_days: legacy.preferred_days, p_times: legacy.preferred_times, p_notes: notes,
    });
    setBusy(false);
    if (error) { toast.error('Could not save your times'); return; }
    toast.success('Saved');
    onSaved?.({ preferred_slots: slots, timezone: tz, availability_notes: notes.trim() || null, ...legacy });
    onClose();
  };

  return (
    <Modal wide title="When can you attend classes?" sub="Tap every time that suits you. The office uses this to choose your class times." onClose={onClose}
      footer={<><button className={BTN_2} onClick={onClose}>Cancel</button><button className={BTN} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <div>
        <span className={LABEL}>Your time zone</span>
        <SelectMenu value={tz} onChange={setTz} options={zones} className="w-full sm:w-80" />
      </div>
      <PreferredTimesGrid value={slots} onChange={setSlots} timezone={tz} />
      <label className="block">
        <span className={LABEL}>Anything else about your availability? (optional)</span>
        <textarea rows={2} className={INPUT} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <p className="text-xs text-gray-500">Changing these does not move classes you already have. To move a class, message the office.</p>
    </Modal>
  );
}
