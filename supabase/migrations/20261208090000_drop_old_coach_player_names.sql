-- Coach–player rename 6/6 (TRAK-673, index TRAK-659). The last step of the renames: drop the two old names that
-- TRAK-668 and TRAK-672 kept working for phones and laptops still on an older copy of the app.
--
--   post_announcement   -> publish_announcement (TRAK-668, 20261201070000)
--   my_training_plans   -> child_training_plan  (TRAK-672, 20261201050000)
--
-- Merged only after the API logs showed no call to either for 7 days in a row (from 1 Dec ~03:20 UTC, when the last
-- app copy that called them went out of date). The app on main has called neither since #863 and #864.
--
-- Rollback: a follow-up migration that recreates post_announcement (as the one-line wrapper of publish_announcement
-- in 20261201070000) and my_training_plans() from 20261127120000_player_training_plans.sql, with their grants.

DROP FUNCTION public.post_announcement(text, text, text, date);
DROP FUNCTION public.my_training_plans();
