-- Coach–player rename 5/6 (TRAK-668, index TRAK-659; Imad's decision of 1 Dec: main takes the names in Makis's
-- contract). Announcements, P16 (TRAK-602) and P17 (TRAK-603):
--
-- 1. publish_announcement(p_squad, p_body, p_link, p_got_it_by) is the contract's name for post_announcement. It does
--    what post_announcement did, and post_announcement now runs the same code, so a phone on an older copy of the app
--    keeps working until the last rename issue (TRAK-673) drops it.
-- 2. Every refusal is 42501, as the contract's write guard (rule 0.3) says, and writes nothing. A body that's empty or
--    over 500 characters, a link that isn't https:// (or is over 2,000 characters) and a past day were 23514 and 22023.
--    The table keeps its own checks behind these. The coach's form shows the same "Couldn't post it" for any refusal.
-- 3. announcements.ask_got_it, the contract's column: true when the coach asked for Got it. It is worked out from
--    got_it_by (generated), so it can't disagree with it and nothing writes it twice; got_it_by stays, because the coach
--    picks the day.
--
-- Rollback: a follow-up migration that drops publish_announcement and announcements.ask_got_it, and restores
-- post_announcement from 20261128090000.

ALTER TABLE public.announcements ADD COLUMN ask_got_it boolean GENERATED ALWAYS AS (got_it_by IS NOT NULL) STORED;
COMMENT ON COLUMN public.announcements.ask_got_it IS
  'TRAK-668: the contract''s flag, true when the coach asked for Got it (got_it_by is set). Generated, never written.';

CREATE FUNCTION public.publish_announcement(p_squad text, p_body text, p_link text DEFAULT NULL, p_got_it_by date DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
 v_squad text := btrim(p_squad);
 v_body text := btrim(p_body, E' \t\r\n');
 v_link text := nullif(btrim(p_link), '');
 v_org uuid := public.my_coach_organization_id();
 v_id uuid;
 v_title text;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT public.is_coach() OR v_org IS NULL OR NOT trak_private.coaches_squad(v_squad) THEN
  RAISE EXCEPTION 'This squad isn''t one of yours' USING ERRCODE = '42501';
 END IF;
 IF NOT public.feature_on('announcements') THEN
  RAISE EXCEPTION 'Announcements are switched off for your academy' USING ERRCODE = '42501';
 END IF;
 IF p_got_it_by IS NOT NULL AND NOT public.feature_on('tasks') THEN
  RAISE EXCEPTION 'Tasks are switched off for your academy, so players can''t answer Got it' USING ERRCODE = '42501';
 END IF;
 IF v_body IS NULL OR char_length(v_body) NOT BETWEEN 1 AND 500 THEN
  RAISE EXCEPTION 'Write 1 to 500 characters' USING ERRCODE = '42501';
 END IF;
 IF v_link IS NOT NULL AND (v_link !~ '^https://[^[:space:]]+$' OR char_length(v_link) > 2000) THEN
  RAISE EXCEPTION 'A link starts with https://' USING ERRCODE = '42501';
 END IF;
 IF p_got_it_by < trak_private.academy_today(v_org) THEN
  RAISE EXCEPTION 'Select a day from today on' USING ERRCODE = '42501';
 END IF;
 INSERT INTO public.announcements (organization_id, coach_user_id, squad, body, link, got_it_by)
 VALUES (v_org, (SELECT auth.uid()), v_squad, v_body, v_link, p_got_it_by)
 RETURNING id INTO v_id;
 IF p_got_it_by IS NOT NULL THEN
  -- My tasks' title: the message on one line, cut to a task title's 80 characters.
  v_title := regexp_replace(v_body, '[[:space:]]+', ' ', 'g');
  IF char_length(v_title) > 80 THEN v_title := rtrim(left(v_title, 79)) || '…'; END IF;
  INSERT INTO public.trak_tasks (organization_id, coach_user_id, squad, source_type, source_id, answer_kind, title, due_at)
  VALUES (v_org, (SELECT auth.uid()), v_squad, 'announcement', v_id, 'got_it', v_title,
    (p_got_it_by + 1)::timestamp AT TIME ZONE trak_private.academy_time_zone(v_org));
 END IF;
 RETURN v_id;
END $$;

-- The old name runs the same code, for a phone on an older copy of the app.
CREATE OR REPLACE FUNCTION public.post_announcement(p_squad text, p_body text, p_link text DEFAULT NULL, p_got_it_by date DEFAULT NULL)
RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.publish_announcement(p_squad, p_body, p_link, p_got_it_by);
$$;

REVOKE ALL ON FUNCTION public.publish_announcement(text, text, text, date) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.publish_announcement(text, text, text, date) TO authenticated;
COMMENT ON FUNCTION public.publish_announcement(text, text, text, date) IS
  'TRAK-668 (P16, the contract''s name): a coach publishes an announcement (1 to 500 characters, an optional https:// link) to their own squad; with p_got_it_by, each player is asked Got it by the end of that day on the academy''s clock. Every refusal is 42501 and writes nothing.';
COMMENT ON FUNCTION public.post_announcement(text, text, text, date) IS
  'TRAK-602: the old name of publish_announcement (TRAK-668), kept for older copies of the app; runs the same code. TRAK-673 drops it.';
