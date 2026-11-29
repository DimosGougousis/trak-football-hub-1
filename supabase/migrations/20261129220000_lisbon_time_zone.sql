-- An academy can run on Lisbon time (Portugal), beside Dubai, Athens and Madrid (TRAK-646, under TRAK-175). Kostas, 29 Nov
-- 2026: a demo academy in Portugal, an hour behind Madrid all year. The list stays closed: it is the zones the calendar
-- feed can describe (supabase/functions/_shared/ical-feed.ts), which this change extends too. Nothing else in the
-- database names a zone; academy_time_zone() and every deadline read the setting. Moving an academy that already has
-- events onto a new clock is a one-off operator job (TRAK-647), not this migration.

ALTER TABLE public.organizations
  DROP CONSTRAINT organizations_time_zone_supported,
  ADD CONSTRAINT organizations_time_zone_supported
    CHECK (time_zone IN ('Asia/Dubai', 'Europe/Athens', 'Europe/Madrid', 'Europe/Lisbon'));
