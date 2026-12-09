-- The daily-digest jobs called send-daily-digest, which no longer exists, so
-- they failed twice a day. Remove them.
DO $$ BEGIN PERFORM cron.unschedule('daily-digest-morning'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
DO $$ BEGIN PERFORM cron.unschedule('daily-digest-evening'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
