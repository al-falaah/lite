import { useEffect, useState } from 'react';
import { teachers as teachersApi } from '../../services/supabase';
import { Segmented } from '../common/Picker';
import { PageHead } from '../staff/ui';
import ClassCalendar, { SubscribeButton } from './ClassCalendar';

// School terms, holidays and events still live in the school Google calendar.
export const TERMS_CALENDAR = 'https://calendar.google.com/calendar/embed?height=600&wkst=1&ctz=Pacific%2FAuckland&src=ZDQ2NjdiMDUxMWI1ZDZiNTIzZmE4OGE2Y2RmZjc4MmFhYTllMTQyODlkYzc2M2QyZWE1N2U5NTRlODI4NWYwN0Bncm91cC5jYWxlbmRhci5nb29nbGUuY29t&src=ZW4ubmV3X3plYWxhbmQjaG9saWRheUBncm91cC52LmNhbGVuZGFyLmdvb2dsZS5jb20&color=%23f4511e&color=%230b8043';

export function TermsCalendar({ className = 'h-[640px]' }) {
  return (
    <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
      <iframe src={TERMS_CALENDAR} className={`w-full border-0 ${className}`} title="Terms and holidays" />
    </div>
  );
}

/** Staff calendar: every class, filter by teacher; terms and holidays. */
export default function CalendarPage() {
  const [view, setView] = useState('classes');
  const [list, setList] = useState([]);
  useEffect(() => {
    teachersApi.getAll().then(({ data }) => setList((data || []).filter((t) => t.is_active !== false)));
  }, []);
  return (
    <>
      <PageHead title="Calendar" sub="Every class, from the timetables in Scheduling.">
        <Segmented size="sm" value={view} onChange={setView} ariaLabel="View"
          options={[{ value: 'classes', label: 'Classes' }, { value: 'terms', label: 'Terms and holidays' }]} />
        <SubscribeButton />
      </PageHead>
      <div className="mt-6">
        {view === 'classes' ? <ClassCalendar scope="admin" teachers={list} /> : <TermsCalendar />}
      </div>
    </>
  );
}
