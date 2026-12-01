-- Coach–player rename 4/6 (TRAK-672, index TRAK-659; Imad's decision of 1 Dec: main takes the names in Makis's
-- contract). P13 (TRAK-601): the player reads a training's plan through child_training_plan(p_event, p_child), the
-- contract's name. It returns what my_training_plans() returns, from the same read: never "Watch for" (tell), the
-- coach's note or where a practice came from; only a published, not cancelled training of the player's own squad
-- (child_events: the roster, consent in place) where the academy has the tasks switch on.
--
-- p_event: one training; left empty, every plan the player can read (the week's "Plan ready" and past trainings stay
-- one call). p_child: the caller, or empty for the caller; any other child gets no rows (players only, as tasks: a
-- parent PR adds parents with its own migration).
--
-- my_training_plans() stays for a phone on an older copy of the app; the last rename issue (TRAK-673) drops it once
-- nothing calls it. Rollback: DROP FUNCTION public.child_training_plan(uuid, uuid).

CREATE FUNCTION public.child_training_plan(p_event uuid DEFAULT NULL, p_child uuid DEFAULT NULL)
RETURNS TABLE (
  event_id uuid, event_date date, session_id uuid, "position" smallint, part text, name text, minutes smallint, how text,
  area text, numbers text, direction text, targets text, conditions text, trak_drill text, trak_level smallint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.event_id, ce.event_date, s.id, p.position, p.part, p.name, p.minutes, p.how, p.area, p.numbers, p.direction,
    p.targets, p.conditions, p.trak_drill, p.trak_level
  FROM public.child_events((SELECT auth.uid())) ce
  JOIN public.coach_calendar_events e ON e.id = ce.id
  JOIN public.training_plan_practices p ON p.event_id = ce.id
  LEFT JOIN public.coach_sessions s ON s.event_id = ce.id
  WHERE (p_child IS NULL OR p_child = (SELECT auth.uid()))
    AND (p_event IS NULL OR ce.id = p_event)
    AND ce.event_type = 'training' AND ce.status <> 'cancelled'
    AND EXISTS (SELECT 1 FROM public.academy_features f WHERE f.organization_id = e.organization_id AND f.feature = 'tasks')
  ORDER BY ce.event_date, p.event_id, p.position;
$$;
REVOKE ALL ON FUNCTION public.child_training_plan(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.child_training_plan(uuid, uuid) TO authenticated;
COMMENT ON FUNCTION public.child_training_plan(uuid, uuid) IS
  'TRAK-672 (P13, the contract''s name): a training''s plan as its squad''s player reads it, or every plan they can read with p_event empty. Never the coaching points, the note or the source. p_child is the caller or empty; anyone else gets no rows.';
