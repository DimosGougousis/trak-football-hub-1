/* TRAK-424: Schedule has no "+" of its own now; the frame's "+" is the one way to add an event. It still opens New event
   on the day the coach picked in Schedule's calendar (TRAK-270), which the page leaves here while it is showing. */
let day: string | null = null
export const setCreateDay = (next: string | null) => { day = next }
export const createDay = () => day

/* TRAK-689: Matches' Add match and Training's Add training open the frame's "+" on New event, with their type selected.
   The "+" lives in the coach's frame, so a page asks for it with an event the "+" listens for. */
export const NEW_EVENT = 'trak:new-event'
export const openNewEvent = (kind: 'training' | 'match') => { window.dispatchEvent(new CustomEvent(NEW_EVENT, { detail: kind })) }
