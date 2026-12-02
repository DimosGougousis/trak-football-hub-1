-- TRAK-670 (coach–player, index TRAK-659; Imad, 1 Dec: build it; Kostas, 25 Nov: names, no "n of m" counts; Tarek's
-- mockup of 1 Dec, Kostas's OK of 2 Dec): the coach sees who answered. For anything the coach asked a squad to answer,
-- the coach reads the names of the players who answered, newest first, each with the day they did: a task sent from
-- "+" (Got it, Done, Ready for review), an announcement that asked for Got it, and a training plan's Got it. Makis's
-- rule 0.1 lets the coach read task answers, with names. Until now nothing read them back (TRAK-578: "No count of who
-- answered exists for anyone"), so a coach sent a task and never learned who answered.
--
-- Two reads, both on P01's pattern (TRAK-578): no app role gets any privilege on trak_tasks or task_responses, each
-- function makes every check itself, and a caller who fails one gets no rows.
--
-- 1. task_answers(p_about): who answered one thing the coach asked. p_about is the task (a row of Sent tasks), or the
--    announcement or the training it asks about: an announcement's Got it is one task, and a training's plan is one
--    task per squad, so a training for the coach's whole roster lists every squad's answers together. The contract had
--    no name for this read (task_progress went with the counts on 23 Nov); this migration proposes task_answers.
--    Names only: the roster name the coach gave the player, their answer and when. No count, no "n of m", and nobody
--    who hasn't answered: there is no such column, and every row is an answer.
--    Left out: an answer the player undid (its row is gone), a Got it made out of date by a change (a newer save of a
--    plan asks again; a Done or Ready for review stays, as on the player's side), a player whose consent is withdrawn,
--    a player no longer on the roster, and the silent "seen" receipts of a changed event (flow W3, not asked for).
--    A player with two roster rows under the same coach is listed once, with their latest answer.
-- 2. coach_tasks(): the coach's tasks sent from "+", newest first, past ones included, for the new Sent tasks page
--    (TRAK-670 board 3). A task for one player names them; it leaves the list once their consent is withdrawn or they
--    leave the roster, as their answers do. Announcements and training plans keep their own pages.
--
-- Who reads: only the coach who asked (the squad's coach), signed in as a coach, in the same academy, where the tasks
-- switch is on. Another coach in the academy, a coach in another academy, a player, a parent and a visitor read nothing.
--
-- Rollback: a follow-up migration that drops both functions.

CREATE FUNCTION public.task_answers(p_about uuid)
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
      AND NOT (t.answer_kind = 'got_it' AND r.source_version < t.source_version)
      AND sp.coach_user_id = t.coach_user_id
      AND sp.status = 'active'
      AND NOT trak_private.squad_player_consent_required(sp.id)
      AND public.is_coach()
      AND public.feature_on('tasks')
    ORDER BY coalesce(sp.linked_player_id, sp.id), r.responded_at DESC
  ) a
  ORDER BY a.answered_at DESC, a.player_name, a.squad_player_id;
$$;

CREATE FUNCTION public.coach_tasks()
RETURNS TABLE (
  task_id uuid, squad text, squad_player_id uuid, player_name text, answer_kind text, title text, due_at timestamptz,
  sent_at timestamptz, time_zone text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT t.id, t.squad, t.squad_player_id, btrim(sp.player_name), t.answer_kind, t.title, t.due_at, t.created_at,
    trak_private.academy_time_zone(t.organization_id)
  FROM public.trak_tasks t
  LEFT JOIN public.squad_players sp ON sp.id = t.squad_player_id
  WHERE t.coach_user_id = (SELECT auth.uid())
    AND t.organization_id = public.my_coach_organization_id()
    AND t.source_type = 'manual'
    AND (t.squad_player_id IS NULL OR (sp.coach_user_id = t.coach_user_id AND sp.status = 'active'
      AND NOT trak_private.squad_player_consent_required(sp.id)))
    AND public.is_coach()
    AND public.feature_on('tasks')
  ORDER BY t.created_at DESC, t.id;
$$;

REVOKE ALL ON FUNCTION public.task_answers(uuid), public.coach_tasks() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.task_answers(uuid), public.coach_tasks() TO authenticated;
COMMENT ON FUNCTION public.task_answers(uuid) IS
  'TRAK-670: who answered one thing the coach asked (a task, or the announcement or training it is about): names, the answer and when, newest first. No count. Only the coach who asked, with the tasks switch on; undone, outdated Got it, consent withdrawn and off the roster are left out.';
COMMENT ON FUNCTION public.coach_tasks() IS
  'TRAK-670: the caller''s tasks sent from "+", newest first, past ones included. Coaches only, their own, with the tasks switch on; a one-player task leaves once that player''s consent is withdrawn or they leave the roster.';
