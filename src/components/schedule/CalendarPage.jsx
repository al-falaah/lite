import { useEffect, useState } from 'react';
import { teachers as teachersApi } from '../../services/supabase';
import { PageHead } from '../staff/ui';
import ClassCalendar, { SubscribeButton } from './ClassCalendar';
import { TimeAwayOverview } from './TimeAway';

/** Staff calendar: every class, filter by teacher. NZ public holidays show on each day. */
export default function CalendarPage() {
  const [list, setList] = useState([]);
  useEffect(() => {
    teachersApi.getAll().then(({ data }) => setList((data || []).filter((t) => t.is_active !== false)));
  }, []);
  return (
    <>
      <PageHead title="Calendar" sub="Every class, from the timetables in Scheduling.">
        <SubscribeButton />
      </PageHead>
      <div className="mt-6 space-y-5">
        <TimeAwayOverview />
        <ClassCalendar scope="admin" teachers={list} />
      </div>
    </>
  );
}
