# Hireginie — Design System

## Vibe
- Editorial Swiss modernism applied to a hiring broadsheet: ink-navy mastheads, hairline rules, brass index marks, warm paper stock, generous whitespace.

## Color
- Primary: #101A2B
- On Primary: #FFFFFF
- Accent: #A87A2C
- On Accent: #0F172A
- Background: #FAF9F6
- Foreground: #101A2B
- Muted: #F1EFE9
- Border: #E2DED4
- Secondary: #1E2A3D

## Typography
- Heading: Fraunces (family: 'Fraunces', Georgia, serif, weight: 600, url: https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400..700&display=swap)
- Body: Inter (family: 'Inter', system-ui, sans-serif, weight: 400, url: https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap)

## Visual Language
- Core visual signature: a hairline rule system — every section is introduced by a 2px ink rule over a 1px border rule, with a brass two-digit index number set in the left margin; data surfaces use 1px row rules only.
- Material & depth: flat paper surfaces with a faint warm grain; exactly one soft shadow tier reserved for floating layers (dialogs, drawers, assistant, map popups).
- Containers & buttons: cards are paper with a 1px border and a 10px radius; primary actions are ink-filled rectangles with a 3px radius and a brass focus ring; accent appears only on active states, match rings, and small marks.
- Layout rhythm: 12-column editorial grid, wide section spacing, dense tables with hairline rules, and a persistent left-aligned masthead that anchors every screen.

## Animation
- Entrance: page sections fade and rise 12px over 420ms cubic-bezier(0.22, 1, 0.36, 1), staggered 40ms per block.
- Interaction: cards lift 2px with a shadow over 200ms; buttons depress 1px on press; match rings draw from zero over 900ms; map pins scale in on a spring.
- Scroll / transition: route changes cross-fade over 180ms; commute rings expand with a 600ms ease-out when the radius changes.

## Forbidden
- No decorative gradients, glassmorphism, or blurred colour fields.
- No emoji, no cartoon illustration, no pill-shaped everything.
- No more than one shadow tier; never stack shadows on nested cards.

## Additional Notes
- All user-visible copy is English.
- Sign-in uses a split-screen: editorial masthead and brand statement on the left, the single Google action on the right.
- Light and dark themes are both first-class; dark mode swaps paper for ink and keeps brass as the only chromatic accent.
