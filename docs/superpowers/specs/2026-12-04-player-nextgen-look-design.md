# Player look: next-gen obsidian and mint-teal replaces Pine

Status: approved · 4 Dec 2026 · Owner: Product

## Intent

The player app should look like the "next-gen theme" proposal: an obsidian slate canvas, mint-teal for actions and
selection, Inter, thin hairlines and small corners. The player frame (TRAK-690) already has the proposal's structure
and Home order with real data, and the academy's `player_look` switch (TRAK-723) already turns it dark, in Pine. This
change repaints that look in the next-gen colours and finishes. Pine goes away.

## Goals

- With `player_frame` and `player_look` on, every player section (Home, Events, Development, Matches, Stats, My card,
  Profile, and the pop-ups, sheets and toasts above them) shows the next-gen colours.
- Next-gen finishes inside the look: 8 px card corners and 6 px box corners; a mint square before each section label;
  mint big figures; the selected week day with a mint border and soft glow; a faint glow under the main button; the
  proposal's soft gradient canvas.
- Every text colour still reads at 4.5:1 on the page and on a card; input borders at 3:1.

## Non-goals

- Coach, parent and academy screens, and players whose academy has either switch off: unchanged.
- Page layouts and data: the frame already follows the proposal. No demo content.
- Switching anything on for an academy (an operator setting).

## Anti-goals

- A hard-coded colour in a screen file (`hard-coded-colours.test.ts`).
- Numbers instead of band words, or any teammate comparison.
- Mint used for anything other than "do this" or "selected".

## Approaches

| Approach | Trade-off | Decision |
| --- | --- | --- |
| Repaint the look in place: same switch, the class renamed `.trak-nextgen`, new token values and scoped finishes | Smallest; later slices of the look land in next-gen without extra work | **Chosen** |
| Build next-gen as a second look, then delete Pine | Same end state in two steps | Not chosen |
| Copy the proposal's stylesheet | Fights the role tokens; fails the colour test | Not chosen |
| Keep Pine and add next-gen beside it | Offered; Product chose to replace Pine | Not chosen |

## Design

- **Switch and hook.** `PlayerFrame` keeps reading `player_look` and sets the class on `<html>` (so portalled sheets
  take it), now `.trak-nextgen` instead of `.trak-pine`.
- **Colours** (RGB channels in `:root.trak-nextgen`, `src/index.css`):

  | Token | Colour |
  | --- | --- |
  | ground / surface / raised / rail | `#0E1116` / `#161A22` / `#1D222C` / `#10131A` |
  | ink / ink-2 / ink-3 | `#F3F6FA` / `#C5CEDB` / `#8B95A5` |
  | line / line-soft / line-strong | white at 11% and 6% on a card (`#30333A`, `#24282F`), `#6B7380` (3:1 on a card) |
  | brand / on-brand | `#3CE3C2` / `#071512` |
  | you / on-you, warning, attention | gold `#F2C94C` / `#071512` |
  | success / danger / info | `#34D399` / `#F87171` / `#7DD3FC` |
  | orange / pitch | unchanged from Pine |

  The shadcn HSL set in the same block follows those values.
- **Type.** Inter for all text in the look (Instrument Sans leaves the look; its font files and licence are removed).
  Big Shoulders stays as kit lettering (`.font-kit`): the shirt number and surname on the badge and card, scores and
  big counts, because that is the shirt's artwork.
- **Bands and event kinds.** The look's own five band colours (`PINE_BANDS`) and three event colours
  (`PINE_EVENT_COLOR`) stay; the contrast test checks them against the new ground.
- **Finishes.** Scoped to `:root.trak-nextgen` in `src/index.css`, as the coach laptop rules already scope sizes:
  corners, section-label square, figures, selected day glow, button glow, canvas gradient.

## Left to the builder

- The exact selectors for the finishes, preferring a token or a data attribute on the shared piece over matching
  utility classes.
- Whether `PINE_*` constants are renamed; renaming collides with open look slices, so the default is to keep them.

## Coordination

The look's remaining slices (TRAK-723) are in progress; their author is told before this merges.
