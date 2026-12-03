# Phase E owner fixes (11, 12, 15, 16) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, inline, no subagents. Steps use checkbox syntax.

**Goal:** Fix the four Phase E differences the owner approved (11 carousel alignment, 12 header button size, 15 search placeholder fit, 16 "Δες όλα →" spacing). Items 4 and 7 are untouched.

**Architecture:** One task per fix, each with a failing Playwright test first (new `e2e/landing.spec.ts`, project `landing` on the preview server :5174 with the v2 fixtures), one commit per fix. Then baseline probes, a11y/web-guidelines pass, :3020 rebuild.

**Tech Stack:** React, Tailwind, Playwright, Vitest.

**Spec:** the owner's message of 2026-12-03 and `docs/qa/phase-e/differences.md`.

## Global Constraints
- Branch `redesign`; no push, no AI attribution; Conventional Commits; `docs/qa/`, `docs/seed/`, `.claude/` stay out of commits; :3010 untouched.
- Widths: 320, 375, 768, 1024, 1280, 1600. Both themes, keyboard focus, reduced motion.
- Header: only the public header changes; height stays 48.
- Placeholder: ask the owner before changing the desktop text.

## Review Focus
- Carousel with 1 or 2 items (no arrows, no scroll): first card still at the title x.
- Autoplay wrap from the last card must still work (next at end goes to start).
- RTL-free, but zoomed/long-name data must not push "Δες όλα →" off screen at 320.
- Signed-in header ("Ο πίνακάς μου") keeps its size.

### Task 1 (11): carousel track aligned to the title
**Files:** modify `frontend/src/components/public/WorkCarousel.tsx`; create `frontend/e2e/landing.spec.ts`; modify `frontend/playwright.config.ts` (project `landing`).
- [ ] Test `first card starts at the title x` at each width: `li:first-child` left == `#recent-work` left (±1) after load; prev button `disabled` at start; next click moves scrollLeft so the next card's left == title x (±1); last card right == title right (±1) at the end.
- [ ] Run, see FAIL (card at x=0).
- [ ] Add `scroll-pl-4 scroll-pr-4 md:scroll-pl-16 md:scroll-pr-16` to the track; track `atStart` state from the scroll event; prev button `disabled` + `aria-disabled` while `atStart`; `move(-1)` no longer wraps.
- [ ] Run PASS (light, dark, reduced motion). Commit `fix(landing): align the work carousel to the page grid`.

### Task 2 (12): public header buttons at 16px
**Files:** modify `frontend/src/layouts/PublicLayout.tsx`; test in `landing.spec.ts`.
- [ ] Test: at 1024 to 1600, header buttons computed font-size 16px, height 48, no horizontal overflow, nav/buttons do not overlap; at 375 the mobile menu opens and its buttons fit.
- [ ] FAIL, then `className="text-base"` on the two Buttons in AuthButtons, PASS, commit `fix(layout): set the public header buttons at 16px`.

### Task 3 (15): search placeholder fits
**Files:** `frontend/src/i18n/el.ts`, `frontend/src/pages/public/Landing.tsx`; test in `landing.spec.ts`.
- [ ] Measure the input width at 320 and 375 and the text width of each candidate; record in the commit body.
- [ ] Test: `input.scrollWidth <= input.clientWidth` proxy via canvas measureText of the placeholder at the input font, for every width.
- [ ] If a short text fits all widths and keeps "π.χ.", propose it to the owner first, because it changes desktop too. If only a viewport switch works, use a small `useMediaQuery` hook (none exists; `usePrefersReducedMotion` is the pattern).
- [ ] Commit `fix(landing): make the search placeholder fit on small screens`.

### Task 4 (16): "Δες όλα →" under the title below 640px
**Files:** `frontend/src/pages/public/Landing.tsx`; test in `landing.spec.ts`.
- [ ] Test: below 640 the link top >= title bottom, link height >= 44, gap to title >= 10; at 640+ same row as the title. Other landing sections (Reviews) have no such link, so none to align.
- [ ] Heading becomes `flex-col items-start gap-2 sm:flex-row sm:items-end sm:justify-between`; link `min-h-11 inline-flex items-center`. Commit `fix(landing): stack the see-all link under the title on phones`.

### Task 5: baseline and checks
- [ ] Add probes to `e2e/visual.spec.ts`: first work card x within the title, header button font-size.
- [ ] Run accessibility-review and vercel-web-design-guidelines on the diff; screenshots 1600 and 375 from :3020 into `docs/qa/phase-e/`; tick the audit-closure plan; commit.
