-- TRAK-702 (Player frame 9/14, index TRAK-690): the player frame's Matches lists each published evaluation of the
-- player's squad, played or not. A player reads only the matches they played today (game_review_for_family and
-- game_review_for_player hold no row for the others), and the score, who played and who started in a starter's place
-- (TRAK-519) are the coach's alone. This read adds those for the caller's own roster rows, under the same rule as their
-- review copies (trak_private.family_reads_game_copy): a published, uncancelled match of their squad, the academy's
-- games switch on, consent in place, still on the coach's roster. A read over existing tables (R3): no new data, the
-- player only (not a guardian), nothing about a teammate. A match from before the player joined the roster is left out
-- unless the coach evaluated them in it.
CREATE FUNCTION public.matches_for_player()
RETURNS TABLE (
  event_id uuid, event_date date, starts_at timestamptz, title text, opponent text, home_away text,
  our_score integer, their_score integer, published_at timestamptz,
  played boolean, started boolean, goals integer, assists integer,
  job text, did_job text, against_expectation text, note text, coach_name text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT e.id, e.event_date, e.starts_at, e.title, e.opponent, e.home_away,
    g.our_score, g.their_score, g.published_at,
    coalesce(p.played, false),
    coalesce(p.played AND (gp.role = 'starter' OR p.started_for IS NOT NULL), false),
    (SELECT count(*) FROM jsonb_array_elements(g.goals) x WHERE x->>'scorer' = sp.id::text)::integer,
    (SELECT count(*) FROM jsonb_array_elements(g.goals) x WHERE x->>'assist' = sp.id::text)::integer,
    rp.job, rp.did_job, r.against_expectation, rp.note, r.coach_name
  FROM public.squad_players sp
  JOIN public.coach_calendar_events e ON e.coach_user_id = sp.coach_user_id AND e.organization_id = sp.organization_id
    AND (e.squad IS NULL OR sp.age_group = e.squad)
  JOIN public.game_evaluations g ON g.event_id = e.id AND g.published_at IS NOT NULL
  LEFT JOIN public.game_evaluation_players p ON p.event_id = e.id AND p.squad_player_id = sp.id
  LEFT JOIN public.game_plan_players gp ON gp.event_id = e.id AND gp.squad_player_id = sp.id
  LEFT JOIN public.game_review_for_family r ON r.event_id = e.id AND r.squad_player_id = sp.id
  LEFT JOIN public.game_review_for_player rp ON rp.event_id = e.id AND rp.squad_player_id = sp.id
  WHERE sp.linked_player_id = (SELECT auth.uid())
    AND sp.status <> 'coach_departed'
    AND e.published AND e.event_type = 'match' AND e.status <> 'cancelled'
    AND EXISTS (SELECT 1 FROM public.academy_features f WHERE f.organization_id = e.organization_id AND f.feature = 'games')
    AND NOT public.player_consent_required(sp.linked_player_id)
    AND (p.squad_player_id IS NOT NULL OR coalesce(sp.created_at <= e.starts_at, true))
  ORDER BY e.starts_at DESC, e.id;
$$;
REVOKE ALL ON FUNCTION public.matches_for_player() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.matches_for_player() TO authenticated;
COMMENT ON FUNCTION public.matches_for_player() IS
  'TRAK-702: the caller''s own published match evaluations, played or not, for the player frame''s Matches. The caller''s roster rows only, under the rule of their review copies; nothing for a guardian, a child without consent or an academy with games off.';
