/* TRAK-674 (Kostas, 30 Nov): the age group a player and their parent see is the squad the coach put the player in,
   from the player's active roster rows. player_details.age_group is a copy taken at sign-up that never follows the
   roster: Paolo Maldini's profile said U17 while his coach had him in U18. The sign-up value shows only while the
   player is on no roster. Players and parents already read their own roster rows (RLS "Players read own squad
   record", "Parents read squad players for child"). */

export type RosterRow = { age_group?: string | null; status?: string | null }

/** "U18", or "U16 / U18" on two squads, youngest first; the sign-up value when no active roster row names a squad. */
export function rosterSquad(rows: readonly RosterRow[] | null | undefined, signUp?: string | null): string | null {
  const squads = [...new Set((rows ?? [])
    .filter(row => row.status === 'active')
    .map(row => row.age_group?.trim())
    .filter((squad): squad is string => !!squad))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  return squads.length ? squads.join(' / ') : signUp?.trim() || null
}
