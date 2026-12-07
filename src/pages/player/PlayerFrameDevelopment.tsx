import { Navigate } from 'react-router-dom'
import { useFeatureState } from '@/components/trak/parked'
import PlayerFrameReports from '@/pages/player/PlayerFrameReports'

/* TRAK-775 (Stats and Development 2/6, index TRAK-773): Development (/player/development) opens on Objectives with the
   player look on: Development is "what do I do next?". Without the look it opens on Reports, as TRAK-700 built it.
   Nothing until the look's switch answers, so the page never flashes Reports first. */
export default function PlayerFrameDevelopment() {
  const look = useFeatureState('player_look')
  if (!look.known) return null
  return look.on ? <Navigate to="/player/development/objectives" replace /> : <PlayerFrameReports />
}
