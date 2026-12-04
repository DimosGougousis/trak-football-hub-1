# Player next-gen look Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Repaint the player look (academy switch `player_look`) from dark Pine to the next-gen obsidian and mint-teal design.

**Architecture:** The look is a class on `<html>` set by `PlayerFrame` and a token block in `src/index.css`. Rename the class
to `.trak-nextgen`, replace the token values and text font, and add the finishes as rules scoped to that class, hooked on
data attributes added to three shared pieces.

**Tech Stack:** React 18, Tailwind with role tokens (`--t-*` RGB channels), Arc components, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-04-player-nextgen-look-design.md`

## Global Constraints

- Colours live only in `src/index.css` (and the allowed colour files); `hard-coded-colours.test.ts` must stay green.
- Every text token reads at 4.5:1 on ground and surface; `ink-3` also on raised; `line-strong` 3:1 on surface.
- Nothing changes outside `:root.trak-nextgen`: coach, parent and switch-off players keep today's look.
- Inter is the text font everywhere; Big Shoulders only as `:root.trak-nextgen .font-kit`.
- Keep `PINE_BANDS` and `PINE_EVENT_COLOR` names and values (open look slices use them).

## Review Focus

- A sheet or toast portalled to `<body>` while the look is on: it takes the next-gen colours (class stays on `<html>`). Covered by the existing TRAK-724 render tests once renamed.
- Leaving the frame (sign out, coach route): the class is removed. Existing TRAK-724 tests, renamed.
- A coach page with `data-layout="coach"`: the look's rule still comes after the coach grey. Existing ordering test, renamed.
- A Greek name in kit lettering: falls back to Inter in bold. Existing TRAK-725 test, renamed.
- Arc pieces inside the look (tab bar, sheets) take 8 px / 6 px corners, not 16 px: Task 2's CSS test.

---

### Task 1: Next-gen colours, class name and font

**Files:**
- Modify: `src/index.css` (Instrument Sans `@font-face` rules and comment ~170-190; `:root.trak-pine` block ~377-406)
- Modify: `src/components/player/PlayerFrame.tsx:116-125` (class name and comment)
- Modify: `src/components/trak/parked.ts:32` (comment wording)
- Delete: `public/fonts/instrument-sans-normal-variable-latin.woff2`, `public/fonts/instrument-sans-normal-variable-latin-ext.woff2`, `public/fonts/Instrument-Sans-OFL.txt`
- Test: `src/components/player/__tests__/player-look-trak724.test.tsx`, `src/__tests__/inter-typeface.test.ts`, `src/components/player/__tests__/player-frame-badge-trak726.test.tsx`, `src/components/player/__tests__/my-card-look-trak727.test.tsx`

**Interfaces:**
- Produces: the class `trak-nextgen` on `document.documentElement` while the look is on; token block selector `:root.trak-nextgen`.

- [ ] **Step 1: Update the tests to the new look**
  - In all four test files replace `trak-pine` with `trak-nextgen` (class, regex `/:root\.trak-nextgen\s*\{…/`, ordering search `/^:root\.trak-nextgen \{/m`).
  - `player-look-trak724`: "sets the issue's colours" expects
    `ground #0E1116, surface #161A22, raised #1D222C, rail #10131A, ink #F3F6FA, ink-2 #C5CEDB, ink-3 #8B95A5,
    line #30333A, line-soft #24282F, line-strong #6B7380, brand #3CE3C2, on-brand #071512, you #F2C94C, on-you #071512,
    attention #F2C94C, warning #F2C94C, success #34D399, danger #F87171, info #7DD3FC`. The contrast and band tests stay as written.
  - `inter-typeface`: inside the look `--t-font` and `--t-font-mono` are `'Inter', system-ui, sans-serif` (the same as everywhere,
    so the special case goes); no rule uses `Instrument Sans`; `Big Shoulders` is used only by `:root.trak-nextgen .font-kit`;
    the look-fonts `describe` checks Big Shoulders' files only.
- [ ] **Step 2: Run them and see them fail**
  Run: `npx vitest run src/components/player/__tests__/player-look-trak724.test.tsx src/__tests__/inter-typeface.test.ts`
  Expected: FAIL on the colour values and the class name.
- [ ] **Step 3: Repaint**
  - Rename the block to `:root.trak-nextgen` (keep its position after the coach laptop rules) and set the RGB channels above;
    `orange` and `pitch` keep Pine's values. Shadcn HSL set: background `217.5 22.2% 7.1%`, foreground `214.3 41.2% 96.7%`,
    card/popover `220 21.4% 11%`, primary/accent/ring `168.1 74.9% 56.3%`, primary/accent-foreground `167.1 50% 5.5%`,
    secondary/muted `220 20.5% 14.3%`, muted-foreground `216.9 12.6% 59.6%`, destructive `0 90.7% 70.8%`,
    destructive-foreground `217.5 22.2% 7.1%`, border `0 0% 100% / 0.11`, input `217.1 8.9% 46.1%`; foregrounds on secondary,
    card and popover equal foreground.
  - Font lines: `--t-font: 'Inter', system-ui, sans-serif;` (same for mono). Rename `.font-kit` rule's selector.
  - Remove the two Instrument Sans `@font-face` rules and the three files; reword the comments to "next-gen look".
  - `PlayerFrame`: `classList.add/remove('trak-nextgen')`.
- [ ] **Step 4: Run the four test files and the colour test; all pass**
  Run: `npx vitest run src/components/player/__tests__ src/__tests__/inter-typeface.test.ts src/__tests__/hard-coded-colours.test.ts src/__tests__/design-standard-tokens.test.ts`
- [ ] **Step 5: Commit** `TRAK-# [UI] Player look: next-gen colours replace Pine`

### Task 2: Next-gen finishes

**Files:**
- Modify: `src/components/trak/standard/SectionLabel.tsx` (heading gets `data-section-label`)
- Modify: `src/components/trak/standard/NumberBlock.tsx:17` and `src/components/player/SeasonSoFar.tsx` (`number` element) — add `data-figure`
- Modify: `src/components/arc/button/button.tsx:99` area — add `data-variant={variant}` on the rendered button
- Modify: `src/index.css` (rules after the look block)
- Create: `src/components/player/__tests__/player-nextgen-finishes.test.tsx`

**Interfaces:**
- Consumes: `:root.trak-nextgen` from Task 1.
- Produces: attributes `data-section-label`, `data-figure`, `data-variant` on those pieces in every look (they style nothing outside the look).

- [ ] **Step 1: Write the failing test** `player-nextgen-finishes.test.tsx`
  - Renders `<SectionLabel>Season</SectionLabel>` → heading has `data-section-label`; `<NumberBlock value={3} caption="matches" />` → the value has `data-figure`; `SeasonSoFarTiles` with `{ matches: 4, starts: 2 }` → each number has `data-figure`; Arc `<Button>` → `data-variant="primary"`.
  - Reads `src/index.css` and expects these rules to exist, each starting `:root.trak-nextgen`:
    `.arc` setting `--radius-control: 6px`, `--radius-panel: 8px`, `--radius-surface: 8px`; `.rounded-2xl` → `border-radius: 8px`;
    `.rounded-xl` → `border-radius: 6px`; `[data-section-label]::before` (6 px square, `rgb(var(--t-brand))`);
    `[data-figure]` → `color: rgb(var(--t-brand))`; `.arc-week button[aria-pressed="true"]` with a brand border and a box-shadow;
    `[data-variant="primary"]` with a box-shadow; `.bg-ground` with a `background-image` of radial gradients.
  - Expects no rule outside `:root.trak-nextgen` to use `[data-section-label]`, `[data-figure]` or `[data-variant`.
- [ ] **Step 2: Run it; it fails**
  Run: `npx vitest run src/components/player/__tests__/player-nextgen-finishes.test.tsx`
- [ ] **Step 3: Add the attributes and the scoped rules.** Values from the proposal: label square 6 px with 1 px corners and an 8 px gap
  (label becomes `inline-flex; align-items: center`); selected day border `1.5px solid rgb(var(--t-brand))`, background
  `rgb(var(--t-brand) / 0.16)`, shadow `0 0 18px -8px rgb(var(--t-brand) / 0.30)`; primary shadow `0 6px 20px -8px rgb(var(--t-brand) / 0.30)`;
  canvas `radial-gradient(55% 45% at 92% 96%, rgb(var(--t-brand) / 0.09), transparent 68%), radial-gradient(45% 38% at 6% 4%, rgb(var(--t-info) / 0.05), transparent 65%)`.
- [ ] **Step 4: Run the new test, the TRAK-724–727 tests and the colour test; all pass**
- [ ] **Step 5: Commit** `TRAK-# [UI] Player look: next-gen finishes`

### Task 3: See it, then the PR

- [ ] **Step 1:** Start the dev server; sign in as a local dev player whose academy has `player_frame` and `player_look` on (local
  database only), and screenshot Home, Events with a pop-up open, Development, Stats and My card at 390, 834 and 1280 px.
  Compare with the proposal file; fix any token that reads wrong.
- [ ] **Step 2:** `npm run build` passes (the merge gate's only check).
- [ ] **Step 3:** Push the branch and open a draft PR titled `TRAK-# [UI] Player look: next-gen replaces Pine`, with the
  behaviour summary, the screenshots, the switch dependency, and the note that the look's open slices need the new class.
