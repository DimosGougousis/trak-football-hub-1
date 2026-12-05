import { forwardRef } from 'react'
import type { LucideIcon, LucideProps } from 'lucide-react'

/** TRAK-766 (Kostas, 5 Dec): the player's Development tab, a little player running onto the ball, in place of the
 *  rising arrow, which read as a stock chart. Drawn on lucide's 24 grid; the body is drawn thicker than the arms and
 *  legs, and the head and ball are filled, as in the 5 Dec icon mockup, so it still reads at 16 px. */
export const PlayerRunIcon = forwardRef<SVGSVGElement, LucideProps>(function PlayerRunIcon(
  { size = 24, strokeWidth = 2, color = 'currentColor', className, ...rest }, ref,
) {
  const stroke = Number(strokeWidth)
  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} {...rest}>
      <g stroke={color} strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" fill={color} strokeWidth={stroke} />
        <path d="M12.3 8.6 10 13.5" strokeWidth={stroke * 1.6} />
        <path d="M7 10.5 9.5 8h3l3 2.5L18 9M10 13.5 7.5 16H4M10 13.5l3.8 2.4.9 3.6" strokeWidth={stroke * 1.2} />
        <path d="M20.2 21.5a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z" fill={color} strokeWidth={stroke} />
      </g>
    </svg>
  )
}) as unknown as LucideIcon
