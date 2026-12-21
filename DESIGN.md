# Design: Calm operator console

A quiet, precise admin surface that stays out of the way of real work; one warm Cloudflare-orange accent marks the next action, while generous spacing and a single inset upload well make the optional logo step feel intentional rather than technical.

This extends the established tokens in `design/tokens.md` and `web/src/app/globals.css`; it does not replace the product's type system.

## Palette (max 3 hues)

- Dominant: `oklch(98.75% 0 0)` page canvas and white surfaces (≈60% of the surface)
- Neutral ramp: warm-neutral text `oklch(20.5% 0 0)`, muted `oklch(55.6% 0 0)`, hairline `oklch(93.5% 0 0)` (≈30%)
- Accent: Cloudflare orange `#f6821f` / hover `#e5740f`, dark ink on accent, used for focus, drag-over and the single primary Save action (≈10%)
- Semantic: success/ready `oklch(43.2% 0.095 166.913)`, warning `oklch(59.7% 0.144 57.5)`, error `oklch(50.5% 0.213 27.518)`; never reused as decoration

Dark mode uses the existing `.dark` overrides in `globals.css`.

## Type

- Display: inherited Inter semibold for section titles and the uploader prompt; weights 500, 600, 700
- Body: inherited Inter at 14px for dense admin chrome, 16px line-height for helper copy
- Scale: existing app scale; uploader prompt 15px/600, helper 12px/400, target label 11px/500
- Data/mono: receipt preview keeps the existing monospace stack; no monospace elsewhere

## Form

- Radius scale: 8px base controls/cards, 12px uploader shell, 10px inner well, 16px logo proof tile
- Spacing: 4px half-step, 8px rhythm; uploader padding 12–24px; section gap 12px
- Elevation: none by default; a single 1px hairline and background shift separate the upload well
- Borders: hairline neutral for the shell; a dashed inner stroke marks the drop target; orange is reserved for hover, drag-over and focus states

## Motion

- Personality: brisk, reassuring, mechanical
- Durations: 140–180ms UI transitions; ease-out for state changes
- Reduced-motion: all non-essential transitions disabled under `prefers-reduced-motion: reduce`

## Composition

- Single focal point: the logo upload well in the Business section.
- Primary action: drag/drop, click to browse, review the proof, then press Save.
- Tension: the softly rounded, spacious upload well sits inside the otherwise compact, square-cornered admin form, drawing the eye without adding decoration.
- Uploaded state: replace the empty prompt with a paper-like logo proof, a quiet Ready badge, and clearly ranked Change / Remove actions.

## This design will NOT use

- Native `<input type="file">` chrome or unstyled "Choose File" controls
- Gradients, glass blur, floating orbs, or stock illustration
- Icon-only decoration that does not explain an action or state
- A second accent color, heavy shadows, or borders around every nested element
