# ClankWidget Design System

> Inspired by the VoltAgent entry in [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md/tree/main/design-md/voltagent). Adapted for a token-market companion product; this is not a brand clone.

## Visual direction
A quiet, technical market desk: near-black canvas, one electric-green signal color, editorial spacing, precise data typography, hairline separators. Dense information should feel deliberate and readable rather than like a generic crypto dashboard.

## Tokens
- Canvas: `#101010` — page and primary shell.
- Surface: `#1A1A1A` — inputs, menus, secondary panels.
- Hairline: `#3D3A39` — table rows, cards, dividers.
- Primary: `#00D992` — primary actions, live status, selected states and small signal accents only.
- Ink: `#F2F2F2` — primary text.
- Body: `#BDBDBD` — supporting copy.
- Muted: `#8B949E` — metadata and captions.
- Positive: `#00D992`; negative: muted coral `#F18476`.

## Typography
- Inter for headings, body copy, controls and navigation.
- JetBrains Mono (SF Mono / Menlo fallbacks) for addresses, counters, timestamps, market values and uppercase metadata.
- Hero display: 56–60px desktop, regular weight, tight negative tracking; responsive down to 42–48px on small screens.
- Body: 14–16px with comfortable line-height.
- Metadata: 10–12px mono, uppercase, tracked; never use it for long paragraphs.

## Layout and components
- Desktop: persistent narrow navigation rail, fluid main market column, maximum content width around 1450px.
- Mobile: compact top navigation, single-column content, horizontally resilient market rows and touch targets at least 40px tall.
- Buttons: 6px radius, green fill for the primary action; dark hairline outline for secondary actions; text-only green for tertiary actions.
- Panels: 1px hairline border, 8px radius, dark canvas. Avoid decorative shadows and unnecessary card grids.
- Tables: mono uppercase headers, subtle row separators, aligned numeric columns, restrained hover state.
- Empty and unavailable data must be explicit; never fabricate market values.
- Token imagery is content, not decoration. Preserve aspect ratio and provide a symbol fallback.

## Motion and background
- Vanta.js NET is a subtle, fixed background texture behind the interface, colored `#00D992` at low opacity.
- Keep motion slow and visually quiet. It must never compete with price, symbol, or action controls.
- Respect `prefers-reduced-motion`; disable Vanta for reduced-motion users.
- Destroy the Vanta instance on unmount. No pointer capture or blocking interaction.

## Do
- Keep the interface dark-only and high contrast.
- Reserve electric green for actionable or live states.
- Use consistent alignment for financial figures and contract addresses.
- Keep data provenance visible and missing values honest.
- Design mobile first for actual thumb reach.

## Avoid
- Multiple competing accent colors, glassmorphism, giant gradient blobs, excessive rounded cards, and oversized decorative icons.
- Heavy animation, animated backgrounds behind dense text, or motion that causes mobile jank.
- Placeholder values that look like real market data.
- Presenting the PWA as if it were already a native Android or Windows widget.
