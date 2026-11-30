import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/* TRAK-455 (11 Nov walk-through): a rule for the whole app. Edit is a pencil, never the word; removing a part of a
   training is a bin, not an × (an × reads as "close"). Each says its full name to a screen reader and as a tooltip
   ("Edit warm-up", "Remove warm-up"), and its tap area is 44 px. */
const BOX = 'inline-flex h-11 w-11 flex-none items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none disabled:opacity-50'

type Props = { label: string; className?: string; disabled?: boolean; haspopup?: boolean }

/** A pencil. `to` makes it a link (a page), else `onClick` (a sheet, a step). TRAK-565: as a button it takes a ref and
 *  further props, so a menu can open from it (Radix's trigger, asChild, sets its own handlers and state on it). */
export const EditIcon = forwardRef<HTMLButtonElement, Props & { to?: string; onClick?: () => void } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'className' | 'disabled'>>(
  function EditIcon({ label, to, onClick, className, disabled, haspopup, ...rest }, ref) {
    const look = cn(BOX, 'text-brand hover:bg-raised', className)
    const icon = <Pencil aria-hidden size={18} strokeWidth={1.75} />
    return to
      ? <Link to={to} aria-label={label} title={label} className={look}>{icon}</Link>
      : <button ref={ref} type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} aria-haspopup={haspopup ? 'dialog' : undefined} {...rest} className={look}>{icon}</button>
  })

/** A bin that removes something at once (an Undo, where there is one, puts it back). */
export function RemoveIcon({ label, onClick, className, disabled }: Props & { onClick: () => void }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}
    className={cn(BOX, 'text-ink-2 hover:bg-raised hover:text-danger', className)}>
    <Trash2 aria-hidden size={18} strokeWidth={1.75} />
  </button>
}

/** An arrow that moves something one place earlier or later in a list. */
export function MoveIcon({ label, direction, onClick, className, disabled }: Props & { direction: 'earlier' | 'later'; onClick: () => void }) {
  const Arrow = direction === 'earlier' ? ChevronLeft : ChevronRight
  return <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}
    className={cn(BOX, 'text-ink-2 hover:bg-raised', className)}>
    <Arrow aria-hidden size={18} strokeWidth={1.75} />
  </button>
}
