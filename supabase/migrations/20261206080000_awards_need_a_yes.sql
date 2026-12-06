-- TRAK-767 (index TRAK-743; Tarek chose A on 6 Dec): the consent screen's optional "Recognition awards" choice is now
-- enforced. Until now the award policies (20261205100000) checked only general consent, so a family that left the
-- choice off still got awards and saw them.
--
-- A child can get, and their family can see, an award only when consent is in place (as before) and:
--   * an active guardian consent for the child says yes to Recognition awards (purposes.recognition = true), or
--   * nobody can choose for them: an adult player (18 or over), or a squad row with no account that counts as
--     consented without a family (the demo academy, an adult squad).
-- A consent saved without the choice counts as no. A 15-17 player on their own consent can't get awards until a
-- guardian said yes: their own consent screen doesn't offer the choice.
--
-- Writes and family reads get a restrictive policy each, as the awards switch has, so no permissive policy can go
-- around them. Coaches and academy admins keep reading the awards they can read today. Nothing is deleted: a later yes
-- shows a child's awards again.

CREATE FUNCTION trak_private.squad_player_awards_allowed(p_squad_player_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $fn$
  SELECT coalesce((
    SELECT NOT public.squad_player_consent_required(sp.id)
      AND (sp.linked_player_id IS NULL
           OR public.player_age_years(sp.linked_player_id) >= public.consent_threshold_age()
           OR EXISTS (SELECT 1 FROM public.parental_consents c
                      WHERE c.player_user_id = sp.linked_player_id
                        AND c.withdrawn_at IS NULL AND c.superseded_by IS NULL
                        AND c.purposes->'recognition' = 'true'::jsonb))
    FROM public.squad_players sp WHERE sp.id = p_squad_player_id), false);
$fn$;
REVOKE ALL ON FUNCTION trak_private.squad_player_awards_allowed(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION trak_private.squad_player_awards_allowed(uuid) TO authenticated, service_role;
COMMENT ON FUNCTION trak_private.squad_player_awards_allowed(uuid) IS
  'RLS-only (TRAK-767): this squad player has consent and, where a family chooses, a yes to Recognition awards.';

-- True when the caller is the child on this squad row, or a parent linked to them, and the child can't have awards.
CREATE FUNCTION trak_private.family_award_read_blocked(p_squad_player_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $fn$
  SELECT coalesce((
    SELECT sp.linked_player_id IS NOT NULL
      AND (sp.linked_player_id = auth.uid()
           OR EXISTS (SELECT 1 FROM public.player_parent_links ppl
                      WHERE ppl.player_user_id = sp.linked_player_id AND ppl.parent_user_id = auth.uid()))
      AND NOT trak_private.squad_player_awards_allowed(sp.id)
    FROM public.squad_players sp WHERE sp.id = p_squad_player_id), false);
$fn$;
REVOKE ALL ON FUNCTION trak_private.family_award_read_blocked(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION trak_private.family_award_read_blocked(uuid) TO authenticated, service_role;
COMMENT ON FUNCTION trak_private.family_award_read_blocked(uuid) IS
  'RLS-only (TRAK-767): the caller is this child or their linked parent, and the child can''t have awards.';

CREATE POLICY "Awards need the family's yes to give" ON public.recognition_awards
  AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (trak_private.squad_player_awards_allowed(squad_player_id));
CREATE POLICY "Awards need the family's yes to change" ON public.recognition_awards
  AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (trak_private.squad_player_awards_allowed(squad_player_id))
  WITH CHECK (trak_private.squad_player_awards_allowed(squad_player_id));
CREATE POLICY "Family reads awards only after a yes" ON public.recognition_awards
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT trak_private.family_award_read_blocked(squad_player_id));

-- The award screens offer only the players this returns nothing for. Built as coach_squad_players_consent_pending
-- (20261116090000): ids from the list the coach can't give an award to, and any id not on their roster (fails closed).
CREATE FUNCTION public.coach_squad_players_awards_blocked(p_squad_player_ids uuid[])
RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_coach() THEN
    RAISE EXCEPTION 'Not authorized for this squad player' USING ERRCODE = '42501';
  END IF;
  IF coalesce(cardinality(p_squad_player_ids), 0) > 1000 THEN
    RAISE EXCEPTION 'Too many squad players in one awards check' USING ERRCODE = '22023';
  END IF;
  RETURN coalesce((
    SELECT array_agg(DISTINCT ids.id)
    FROM unnest(coalesce(p_squad_player_ids, '{}'::uuid[])) AS ids(id)
    WHERE ids.id IS NOT NULL
      AND (NOT public.squad_player_is_mine(ids.id)
           OR NOT trak_private.squad_player_awards_allowed(ids.id))
  ), '{}'::uuid[]);
END;
$fn$;
REVOKE ALL ON FUNCTION public.coach_squad_players_awards_blocked(uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.coach_squad_players_awards_blocked(uuid[]) TO authenticated;
COMMENT ON FUNCTION public.coach_squad_players_awards_blocked(uuid[]) IS
  'TRAK-767: the ids from the list the signed-in coach can''t give an award to (no consent, no yes to Recognition awards, or not on their roster). The policies still gate every write.';
