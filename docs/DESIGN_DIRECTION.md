# Design direction: "Banknote"

Approved by Barath on 2026-12-11. It replaces the earlier navy look. FinSight should feel like *your rupees*, not a generic dashboard. Its visual language comes from the Mahatma Gandhi New Series rupee notes:

- each denomination's colour;
- the guilloché security print;
- the bank passbook.

## Principles

1. **One bold moment.** The Overview hero, "Safe to spend", is set in huge condensed figures over a fine guilloché print. Everything else is calm.
2. **Figures are the hero.** Every rupee amount uses Anek Latin with tabular figures and the Indian grouping (₹1,23,456). Big figures use the condensed width (`wdth` 75–85); UI text uses the normal width.
3. **No "every box is the same card" look.** Separate sections with hairline rules and spacing. Use a surface only where grouping matters, and vary the radius by role: hero 20px, panel 12px, control 10px, chip full.
4. **The passbook.** Recent entries render as passbook rows: date, narration, amount, running balance. Rows are tabular, with hairline separators.
5. **Colour carries identity, never meaning alone.** Status colours (good, warning, critical) are reserved for state and always come with an icon and a label.
6. **Honest copy.** Computed output is never labelled AI ("Worked out from your records by fixed rules").
7. **Phone first.** On phones there is a bottom tab bar with a centre "Spend" action, and controls are thumb-sized (≥ 44px).

## Tokens

### Light

| Role | Value | Source |
|---|---|---|
| Ink (text, brand) | `#241E4E` | violet printing ink |
| Stone (page background) | `#EEEEEA` | ₹500 stone grey |
| Paper (surfaces) | `#FBFBF9` | |
| Lavender tint (hero, selected) | `#D9D2F2` | ₹100 |
| Lavender (interactive, focus) | `#6A58B8` | ₹100, deep |
| Muted text | ink at about 62% on stone; must reach AA 4.5:1 | |
| Hairline | ink at 10% | |

### Dark

- **Ink background:** `#141129`.
- **Surface:** `#1A1636`.
- **Text:** `#ECE8FA`.
- **Lavender:** `#B3A6F0`.
- **Dark mode is chosen, not flipped.** Its steps come from the same hues.

### Chart and category palette

The validator ran on 2026-12-11 with `dataviz/scripts/validate_palette.js`. Every check PASSED in both modes: lightness band, chroma floor, CVD (colour-blind) separation for adjacent pairs, the normal-vision floor, and contrast of at least 3:1.

| Slot | Note | Light (on `#FBFBF9`) | Dark (on `#1A1636`) |
|---|---|---|---|
| 1 | ₹50 fluorescent blue | `#1F8FC6` | `#4A9FD6` |
| 2 | ₹10 chocolate | `#A3522A` | `#CF7648` |
| 3 | ₹100 lavender | `#6A58B8` | `#9A88E4` |
| 4 | ₹200 bright yellow (ochre) | `#A87C00` | `#C4921A` |
| 5 | ₹2000 magenta | `#B8236F` | `#DD5296` |
| 6 | ₹20 greenish yellow | `#5E8A1A` | `#78A834` |
| Other | ₹500 stone | `#7E8279` | `#8D9088` |

Rules for the palette:

- **Fixed order, never cycled.** A 7th or later category folds into "Other".
- **Colour follows the category, not its rank.** Filtering must not repaint the categories that remain.

## Type

**Anek Latin**, from Ek Type (Mumbai). Load it through `next/font/google` as a variable font with axes `wght` 100–800 and `wdth` 75–125. It is the only family.

| Role | Size and weight |
|---|---|
| Hero figure | `clamp(3rem, 12vw, 6rem)`, `wdth` 75, `wght` 700, tabular numbers |
| Page title | 28–32px, `wdth` 90, `wght` 650 |
| Section title | 17px, `wght` 600 |
| Body | 15px/1.55, `wdth` 100, `wght` 400 |
| Small or meta | 13px, muted |

Use sentence case. Don't put all-caps eyebrow labels above headings.

## Overview layout (phone)

```
Safe to spend            ← guilloché print behind, lavender tint
₹18,400                  ← hero figure
until salary on 1 Jan ⓘ  ← slip
─────────────────────────
Money health 72 · Steady ← 0–100 bar with band ticks at 40/60/80
─────────────────────────
Passbook                 ← last 6 entries with a running balance
─────────────────────────
Bills this week · Budgets
[Home] [Money] (+Spend) [Plan] [More]
```

On desktop the hero spans the full content width. Below it go two columns: Passbook and Health on the left, Bills/Budgets/Goals on the right.

## Motion

There is a single page-load reveal for the hero figure: a count-up of at most 600ms, which respects `prefers-reduced-motion`. Otherwise, motion only answers user actions, such as opening, expanding or confirming.
