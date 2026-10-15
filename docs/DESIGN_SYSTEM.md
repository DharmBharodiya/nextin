# Nextin design system

This records the approved rules in MASTER_SPEC.md and the existing implementation
in `src/app/globals.css`; it introduces no new visual direction.

- Geist Sans: interface, navigation, controls, and most headings.
- Instrument Serif: expressive emphasis and editorial headings.
- Geist Mono: queue numbers, timestamps, and small technical labels.
- Dark: background `#0D0D0E`, text `#F3F3F1`, border `#303033`.
- Warm light: background `#FAFAF9`, text `#121212`, border `#E3E3E1`.
- Marketing is dark; organizer/auth screens are light. Public launch and waiting
  rooms use the saved theme: Minimal/Editorial are light, Poster is dark.

Use existing CSS tokens and typography/button primitives. Keep spacious editorial
alignment, oversized deliberate headings, hairline dividers, flat rows, small
button radii, keyboard focus visibility, native semantics, and restrained motion.
Maintain responsive gutters and the existing mobile breakpoints; verify at 320px.
No gradients, glow, glassmorphism, blue/purple SaaS styling, decorative dashboards,
invented counters, progress percentages, or estimated waits.

Waiting rooms emphasize the real immutable assigned number. Actual waiting-ahead
and join time use quiet divided rows. Loading, failed updates, offline connections,
expired sessions, and launch closures must remain readable and actionable.

Admission reuses the flat layout: a prominent native claim button, monospaced
deadline countdown and durable confirmation reference, followed by quiet help text.
Only server responses establish expiry or confirmation. Organizer metrics use six
facts in the existing divided grid (three columns on desktop, two on small screens).
Loading boundaries retain native main landmarks, headings and distinct IDs; status
belongs on a paragraph. Preserve the unique resolved main-content target.
