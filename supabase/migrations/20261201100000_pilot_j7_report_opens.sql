-- TRAK-533 (Reports 10/10): the pilot's weekly open count (J7, 20260926130000) counts report opens.
--
-- A report's page logs the report day it shows (metadata.evaluation_id, TRAK-530): `feedback_opened` from the player,
-- `assessment_viewed` from a parent. Its assessment_id is whichever assessment shares the report day (a coach's own
-- assessment saved that day comes first), and a report carries no coach message. So J7's player rule, a published
-- message on that assessment, never matched: a player's report opens counted 0 (seen live 30 Nov, Trak Test Academy).
--
--   * An event naming a report day is a report open, once per person, pilot week and report: the player's when that
--     report was sent to their roster row, a parent's when it was sent to a child they are linked to.
--   * It is no longer also an assessment open, so one open never counts twice.
--   * Events with no report day count exactly as before.
--
-- `evaluation_id` becomes the view's last column (CREATE OR REPLACE VIEW keeps the others where they are): NULL for an
-- assessment open; a report open has assessment_id NULL. pilot_j7_this_week counts rows per role, so it needs no change.

CREATE OR REPLACE FUNCTION public.pilot_event_evaluation_id(metadata jsonb)
RETURNS uuid
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT CASE
    WHEN metadata ->> 'evaluation_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN (metadata ->> 'evaluation_id')::uuid
  END;
$$;

REVOKE ALL ON FUNCTION public.pilot_event_evaluation_id(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pilot_event_evaluation_id(jsonb) TO service_role;

CREATE OR REPLACE VIEW public.pilot_j7_opens WITH (security_invoker = true) AS
SELECT week, role, user_id, assessment_id, min(opened_at) AS first_opened_at, evaluation_id
FROM (
  -- An assessment's message (the player) or bands (a parent), as in 20260926130000.
  SELECT
    public.pilot_week(t.created_at) AS week,
    CASE t.event_type WHEN 'feedback_opened' THEN 'player' ELSE 'parent' END AS role,
    t.user_id,
    ca.id AS assessment_id,
    NULL::uuid AS evaluation_id,
    t.created_at AS opened_at
  FROM public.telemetry_events t
  JOIN public.coach_assessments ca ON ca.id = public.pilot_event_assessment_id(t.metadata)
  JOIN public.squad_players sp ON sp.id = ca.squad_player_id
  WHERE t.event_type IN ('feedback_opened', 'assessment_viewed')
    AND t.metadata ->> 'evaluation_id' IS NULL
    AND public.pilot_counts_user(t.user_id)
    AND (
      (t.event_type = 'feedback_opened'
        AND sp.linked_player_id = t.user_id
        AND EXISTS (SELECT 1 FROM public.coach_shared_feedback f
                    WHERE f.assessment_id = ca.id AND f.published_at IS NOT NULL))
      OR
      (t.event_type = 'assessment_viewed'
        AND EXISTS (SELECT 1 FROM public.player_parent_links l
                    WHERE l.parent_user_id = t.user_id
                      AND l.player_user_id = sp.linked_player_id))
    )
  UNION ALL
  -- TRAK-533: a sent report, by its report day. Both copies (player's and parents') are written together
  -- (trak_private.send_reports), so the player's copy names the roster row for either reader.
  SELECT
    public.pilot_week(t.created_at),
    CASE t.event_type WHEN 'feedback_opened' THEN 'player' ELSE 'parent' END,
    t.user_id,
    NULL::uuid,
    r.evaluation_id,
    t.created_at
  FROM public.telemetry_events t
  JOIN public.report_for_player r ON r.evaluation_id = public.pilot_event_evaluation_id(t.metadata)
  JOIN public.squad_players sp ON sp.id = r.squad_player_id
  WHERE t.event_type IN ('feedback_opened', 'assessment_viewed')
    AND public.pilot_counts_user(t.user_id)
    AND (
      (t.event_type = 'feedback_opened' AND sp.linked_player_id = t.user_id)
      OR
      (t.event_type = 'assessment_viewed'
        AND EXISTS (SELECT 1 FROM public.player_parent_links l
                    WHERE l.parent_user_id = t.user_id
                      AND l.player_user_id = sp.linked_player_id))
    )
) opens
GROUP BY week, role, user_id, assessment_id, evaluation_id;

COMMENT ON VIEW public.pilot_j7_opens IS
  'J7. One row per person, pilot week and thing opened: an assessment (player: published message; parent: the bands) or a sent report (TRAK-533, by report day). Checked against the roster, report copies and parent links; synthetic and non-pilot accounts excluded.';
