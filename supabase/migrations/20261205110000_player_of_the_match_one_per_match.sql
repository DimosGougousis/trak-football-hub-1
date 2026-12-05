-- TRAK-746 (Awards 3/5, index TRAK-743; Imad, 4 and 5 Dec): Player of the match, given on a played match's Evaluation
-- tab. One per match, and the coach can change the pick: that moves the same award to the new player, not a second one.

-- One per match. A match deleted under its award leaves event_id NULL (20261205100000), which never collides.
CREATE UNIQUE INDEX recognition_awards_one_player_of_match ON public.recognition_awards(event_id)
  WHERE award_type = 'player_of_match';

-- 20261205100000 kept every award on its child, the 26 Sep rule for development records. Player of the match is the one
-- award a coach moves, when they change the pick. The move is still checked: trak_private.award_names_its_match() runs
-- again (the new player must be in that match's squad), and the update policy's own-squad and consent checks apply to
-- the new player.
CREATE OR REPLACE FUNCTION trak_private.award_keeps_its_player()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
AS $fn$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NEW.squad_player_id IS DISTINCT FROM OLD.squad_player_id
     AND NOT (OLD.award_type = 'player_of_match' AND NEW.award_type = 'player_of_match') THEN
    RAISE EXCEPTION 'An existing development record cannot be moved to another player' USING ERRCODE = '42501';
  END IF;
  RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION trak_private.award_keeps_its_player() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_keep_development_subject ON public.recognition_awards;
CREATE TRIGGER trg_award_keeps_its_player AFTER UPDATE ON public.recognition_awards
  FOR EACH ROW EXECUTE FUNCTION trak_private.award_keeps_its_player();
