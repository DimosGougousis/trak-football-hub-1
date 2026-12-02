-- TRAK-688 (coach → player fix 10, index TRAK-681; Kostas, 2 Dec, option B): a changed training plan keeps each player's
-- Got it. Until now every save of a plan raised its task's version (TRAK-601), so every player's Got it went out of date
-- and they were asked again, even when the coach only fixed their own note or the "Watch for" points, which players never
-- see; the coach's "Who said Got it" (TRAK-670) then started over. Kostas: "If they tapped Got it, it means they will
-- probably attend training. That's enough. If the coach wants to change a drill or two, it's okay."
--
-- 1. A plan's task remembers what its players see: source_fingerprint, each drill with its part and minutes, in order
--    (the 29 Nov fixes page: "a drill, its part or its minutes"). ask_players_to_read_plan raises source_version only
--    when that changes; a save of the note or of Watch for, or a save with no change, raises nothing. Existing plan
--    tasks are filled from their plans here, so none looks changed because of this migration.
-- 2. save_training_plan writes the drills before it changes the plan row, and the plan's trigger runs on UPDATE only, so
--    it compares the drills just saved. (It ran on the plan row's write, ahead of the drills.) Only save_training_plan
--    writes plans in the app; a direct write of the row alone changes no drill, so it asks nothing new either.
-- 3. my_tasks(): outdated (asked again) is now only a "seen", or a Got it on anything but a training plan. A plan's Got
--    it whose drills changed after it is updated instead (a new column): the player sees "Updated", and the Got it
--    still counts. The new column changes the return type, so my_tasks is dropped and created again in this transaction.
-- 4. task_answers(): a plan's Got its stay on the coach's list after a change.
--
-- Rollback: a follow-up migration that restores ask_players_to_read_plan and the INSERT OR UPDATE trigger from
-- 20261127120000, save_training_plan from 20261129010000, my_tasks from 20261201130000 and task_answers from
-- 20261202100000, and drops trak_private.plan_fingerprint and trak_tasks.source_fingerprint.

ALTER TABLE public.trak_tasks ADD COLUMN source_fingerprint text;
COMMENT ON COLUMN public.trak_tasks.source_fingerprint IS
  'TRAK-688: for a training plan''s task, what its players see (each drill, its part and minutes, in order), so only a change to that raises source_version.';

-- What counts as a change to a plan for its players: each drill, its part and its minutes, in order.
CREATE FUNCTION trak_private.plan_fingerprint(p_event_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT md5(coalesce(string_agg(format('%s|%s|%s', p.part, p.name, p.minutes), E'\n' ORDER BY p.position), ''))
  FROM public.training_plan_practices p WHERE p.event_id = p_event_id;
$$;
REVOKE ALL ON FUNCTION trak_private.plan_fingerprint(uuid) FROM PUBLIC, anon, authenticated;

-- Today's plan tasks start from today's plans: nothing shows as changed until the coach changes a drill.
UPDATE public.trak_tasks t SET source_fingerprint = trak_private.plan_fingerprint(t.source_id) WHERE t.source_type = 'training_plan';

CREATE OR REPLACE FUNCTION trak_private.ask_players_to_read_plan(p_event_id uuid)
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
  INSERT INTO public.trak_tasks (organization_id, coach_user_id, squad, source_type, source_id, answer_kind, title, due_at,
    source_fingerprint)
  SELECT e.organization_id, e.coach_user_id, s.squad, 'training_plan', e.id, 'got_it',
    btrim(left('Training plan: ' || coalesce(nullif(btrim(e.title), ''), 'Training'), 80)), e.starts_at,
    trak_private.plan_fingerprint(e.id)
  FROM public.coach_calendar_events e
  CROSS JOIN LATERAL (SELECT DISTINCT btrim(sp.age_group) AS squad FROM public.squad_players sp
    WHERE sp.coach_user_id = e.coach_user_id AND sp.organization_id = e.organization_id AND sp.status = 'active'
      AND btrim(sp.age_group) <> '' AND (e.squad IS NULL OR btrim(sp.age_group) = btrim(e.squad))) s
  WHERE e.id = p_event_id AND e.published AND e.event_type = 'training' AND e.status <> 'cancelled'
    AND e.organization_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.training_plans p WHERE p.event_id = e.id)
    AND EXISTS (SELECT 1 FROM public.academy_features f WHERE f.organization_id = e.organization_id AND f.feature = 'tasks')
  ON CONFLICT (source_id, squad) WHERE source_type = 'training_plan'
  DO UPDATE SET source_version = public.trak_tasks.source_version
      + CASE WHEN public.trak_tasks.source_fingerprint IS DISTINCT FROM EXCLUDED.source_fingerprint THEN 1 ELSE 0 END,
    source_fingerprint = EXCLUDED.source_fingerprint, title = EXCLUDED.title, due_at = EXCLUDED.due_at, status = 'open';
$fn$;

-- The trigger now runs when the plan row is changed, which save_training_plan does after the drills.
DROP TRIGGER trg_plan_saved_asks_players ON public.training_plans;
CREATE TRIGGER trg_plan_saved_asks_players AFTER UPDATE ON public.training_plans
  FOR EACH ROW EXECUTE FUNCTION trak_private.plan_saved_asks_players();

CREATE OR REPLACE FUNCTION public.save_training_plan(p_event_id uuid, p_practices jsonb, p_note text DEFAULT '')
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $fn$
DECLARE
  e public.coach_calendar_events;
  p jsonb;
  v_position smallint := 0;
  v_source text;
  v_drill uuid;
BEGIN
  SELECT * INTO e FROM public.coach_calendar_events ev
  WHERE ev.id = p_event_id AND ev.coach_user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This training is not on your schedule' USING ERRCODE = 'P0001';
  END IF;
  IF e.event_type <> 'training' THEN
    RAISE EXCEPTION 'Only a training has a training plan' USING ERRCODE = 'P0001';
  END IF;
  IF e.status = 'cancelled' THEN
    RAISE EXCEPTION 'This training was cancelled' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(p_practices) IS DISTINCT FROM 'array' OR jsonb_array_length(p_practices) = 0 THEN
    RAISE EXCEPTION 'Add a practice before saving the plan' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_array_length(p_practices) > 12 THEN
    RAISE EXCEPTION 'A plan holds at most 12 practices' USING ERRCODE = 'P0001';
  END IF;

  -- TRAK-688: a new plan's row first (its drills need it), changed only once the drills are in (below).
  INSERT INTO public.training_plans (event_id, note) VALUES (e.id, COALESCE(btrim(p_note), ''))
  ON CONFLICT (event_id) DO NOTHING;
  DELETE FROM public.training_plan_practices t WHERE t.event_id = e.id;

  FOR p IN SELECT value FROM jsonb_array_elements(p_practices) LOOP
    IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'A practice must be an object' USING ERRCODE = '22023';
    END IF;
    v_position := v_position + 1;
    v_source := COALESCE(p->>'source', 'own');
    v_drill := NULLIF(p->>'drill_id', '')::uuid;
    IF v_source = 'own' AND COALESCE((p->>'save_to_drills')::boolean, false) THEN
      INSERT INTO public.coach_drills (name, minutes, how, tell, area, numbers, direction, targets, conditions,
        part_type, players_kind, group_size)
      VALUES (p->>'name', (p->>'minutes')::smallint, COALESCE(p->>'how', ''), COALESCE(p->>'tell', ''),
              COALESCE(p->>'area', ''), COALESCE(p->>'numbers', ''), COALESCE(p->>'direction', ''),
              COALESCE(p->>'targets', ''), COALESCE(p->>'conditions', ''),
              p->>'part_type', p->>'players_kind', (p->>'group_size')::smallint)
      RETURNING id INTO v_drill;
      v_source := 'drill';
    END IF;
    INSERT INTO public.training_plan_practices (event_id, position, name, minutes, how, tell, area, numbers, direction,
      targets, conditions, source, drill_id, library_session, part, part_type, trak_drill, players_kind, group_size, trak_level,
      club_drill, time_label)
    VALUES (e.id, v_position, p->>'name', (p->>'minutes')::smallint, COALESCE(p->>'how', ''), COALESCE(p->>'tell', ''),
            COALESCE(p->>'area', ''), COALESCE(p->>'numbers', ''), COALESCE(p->>'direction', ''),
            COALESCE(p->>'targets', ''), COALESCE(p->>'conditions', ''), v_source, v_drill, p->>'library_session',
            COALESCE(p->>'part', ''), p->>'part_type', p->>'trak_drill', p->>'players_kind', (p->>'group_size')::smallint,
            (p->>'trak_level')::smallint, NULLIF(p->>'club_drill', '')::uuid, NULLIF(btrim(p->>'time_label'), ''));
  END LOOP;

  -- TRAK-688: the plan row last, so its trigger (trg_plan_saved_asks_players) compares the drills just saved.
  UPDATE public.training_plans SET updated_at = now(), note = COALESCE(btrim(p_note), '') WHERE event_id = e.id;
  DELETE FROM public.training_plan_drafts d WHERE d.event_id = e.id;
END
$fn$;
REVOKE ALL ON FUNCTION public.save_training_plan(uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_training_plan(uuid, jsonb, text) TO authenticated;

DROP FUNCTION public.my_tasks(uuid);
CREATE FUNCTION public.my_tasks(p_child uuid DEFAULT NULL)
RETURNS TABLE (
  task_id uuid, title text, source_type text, source_id uuid, answer_kind text, due_at timestamptz,
  time_zone text, answered boolean, outdated boolean, coach_name text, sent_at timestamptz, updated boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT t.id, t.title, t.source_type, t.source_id, t.answer_kind, t.due_at,
    trak_private.academy_time_zone(t.organization_id),
    a.task_id IS NOT NULL,
    coalesce(a.source_version < t.source_version
      AND (t.answer_kind = 'seen' OR (t.answer_kind = 'got_it' AND t.source_type <> 'training_plan')), false),
    (SELECT nullif(btrim(pr.full_name), '') FROM public.profiles pr WHERE pr.user_id = t.coach_user_id),
    t.created_at,
    coalesce(a.source_version < t.source_version AND t.source_type = 'training_plan', false)
  FROM trak_private.readable_tasks(p_child) r
  JOIN public.trak_tasks t ON t.id = r.task_id
  LEFT JOIN public.task_responses a ON a.task_id = r.task_id AND a.squad_player_id = r.squad_player_id
  ORDER BY t.due_at NULLS LAST, t.created_at, t.id;
$$;
REVOKE ALL ON FUNCTION public.my_tasks(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_tasks(uuid) TO authenticated;
COMMENT ON FUNCTION public.my_tasks(uuid) IS
  'TRAK-578: the caller''s open tasks that aren''t due yet, with answered and outdated. Players only, for themselves. No rows with the tasks switch off, consent missing or the player off the roster. TRAK-684: and the sending coach''s name and when it was sent. TRAK-688: a training plan''s Got it is never outdated; updated says its drills changed after it.';

CREATE OR REPLACE FUNCTION public.task_answers(p_about uuid)
RETURNS TABLE (squad_player_id uuid, player_name text, answer_kind text, answered_at timestamptz, time_zone text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.squad_player_id, a.player_name, a.answer_kind, a.answered_at, a.time_zone
  FROM (
    SELECT DISTINCT ON (coalesce(sp.linked_player_id, sp.id))
      sp.id AS squad_player_id, btrim(sp.player_name) AS player_name, r.answer_kind, r.responded_at AS answered_at,
      trak_private.academy_time_zone(t.organization_id) AS time_zone
    FROM public.trak_tasks t
    JOIN public.task_responses r ON r.task_id = t.id
    JOIN public.squad_players sp ON sp.id = r.squad_player_id
    WHERE (t.id = p_about OR (t.source_id = p_about AND t.source_type IN ('announcement', 'training_plan')))
      AND t.coach_user_id = (SELECT auth.uid())
      AND t.organization_id = public.my_coach_organization_id()
      AND t.answer_kind <> 'seen'
      AND NOT (t.answer_kind = 'got_it' AND t.source_type <> 'training_plan' AND r.source_version < t.source_version)
      AND sp.coach_user_id = t.coach_user_id
      AND sp.status = 'active'
      AND NOT trak_private.squad_player_consent_required(sp.id)
      AND public.is_coach()
      AND public.feature_on('tasks')
    ORDER BY coalesce(sp.linked_player_id, sp.id), r.responded_at DESC
  ) a
  ORDER BY a.answered_at DESC, a.player_name, a.squad_player_id;
$$;
COMMENT ON FUNCTION public.task_answers(uuid) IS
  'TRAK-670: who answered one thing the coach asked (a task, or the announcement or training it is about): names, the answer and when, newest first. No count. Only the coach who asked, with the tasks switch on; undone, an outdated Got it (never a training plan''s, TRAK-688), consent withdrawn and off the roster are left out.';
