---
name: Orbitarr
description: A night-time watch post for the talent behind what you watch. Dark, calm, teal accent with a peach glow.
colors:
  ink: "#0A0B0C"
  sidebar: "#0D0F11"
  panel: "#14181C"
  panel-raised: "#161A1E"
  hero: "#101417"
  line: "#1E262C"
  paper: "#F2F4F5"
  muted: "#8B9398"
  accent: "#3ECFC0"
  glow: "#F4B183"
  ok: "#8FD4B2"
  warn: "#E2C48A"
  danger: "#E8A0A0"
  role-cinematographer: "#7AA8D6"
  role-composer: "#B092D6"
  role-editor: "#D692B0"
  role-creator: "#6FC6BA"
typography:
  page-title:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.15rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.04em"
  section-heading:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.15rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  body:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.92rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 400
    lineHeight: 1.3
  kicker:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.72rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.08em"
  caption:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.72rem"
    fontWeight: 400
    lineHeight: 1.25
rounded:
  sm: "0.6rem"
  md: "0.85rem"
  poster: "1.15rem"
  panel: "1.35rem"
  hero: "1.6rem"
  pill: "999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.75rem"
  xl: "2.25rem"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0.55rem 1.05rem"
  button-ghost:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    padding: "0.55rem 1.05rem"
  button-line:
    backgroundColor: "transparent"
    textColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    padding: "0.55rem 1.05rem"
  input:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    padding: "0.7rem 1.05rem"
  panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.paper}"
    rounded: "{rounded.panel}"
    padding: "1.1rem 1.15rem"
  filter-tab:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    padding: "0.4rem 0.9rem"
  filter-tab-active:
    textColor: "{colors.accent}"
    rounded: "{rounded.pill}"
  poster-art:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.poster}"
  poster-badge:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0.15rem 0.45rem"
  hero:
    backgroundColor: "{colors.hero}"
    rounded: "{rounded.hero}"
    padding: "1.5rem 1.6rem"
  sidebar-link-active:
    textColor: "{colors.accent}"
    rounded: "{rounded.md}"
    padding: "0.5rem 0.55rem"
---

# Design System: Orbitarr

## Overview

**Creative North Star: "The night observation post"**

Orbitarr is a calm console for following people (actors, directors, composers) and deciding what goes into Radarr and Sonarr. You use it alone, in the evening, in front of a dark screen: the black is almost pure (`#0A0B0C`), panels rise by barely one step, and only two lights exist: teal (`#3ECFC0`) to act, and peach (`#F4B183`) to announce.

The system is dark only (`color-scheme: dark`) and round only: pills for everything you touch (buttons, fields, filters, badges), large radii (18-26 px) for the surfaces that contain (posters, panels, heroes). A single typeface, Figtree, speaks softly with tight letter-spacing on headings.

**Key Characteristics:**
- Near-pure black, panels barely lighter, 1 px lines.
- Teal = action and active state; peach = editorial marker and title hover.
- Pills for controls, large radii for containers.
- One family, Figtree, three weights (400, 600, 700).
- Posters are ringed with a 12% peach hairline, never shadowed.
- Each active filter takes the tint of what it filters.

## Colors

A blue-tinged black, a cool white ink, and two complementary lights (cool teal, warm peach); desaturated pastel tints for statuses and roles.

### Primary
- **Night Teal** (`#3ECFC0`): primary button, active navigation link, "Following" poster badge, field focus (1 px ring), highlighted values. Active link background: teal at 10%.

### Secondary
- **Peach Glow** (`#F4B183`): uppercase section kickers, chevron and hover of section titles, poster ring, the Movies / Director filter. Never a solid button background.

### Tertiary
- **Sage Green** (`#8FD4B2`, ok status, Series, Producer, present in Arr), **Golden Sand** (`#E2C48A`, warning, Writer), **Powder Rose** (`#E8A0A0`, danger, hidden).
- Role filter tints: **Mist Blue** (`#7AA8D6`, cinematographer), **Lilac** (`#B092D6`, composer), **Ash Rose** (`#D692B0`, editor), **Mint** (`#6FC6BA`, creator).

### Neutral
- **Ink** (`#0A0B0C`): page background. **Sidebar** (`#0D0F11`) one step above.
- **Panel** (`#14181C`): panels, fields, inactive tabs, poster background. **Raised Panel** (`#161A1E`): search field. **Hero** (`#101417`).
- **Line** (`#1E262C`): panel borders. Light separators use white at 6-12%.
- **Paper** (`#F2F4F5`): primary text. **Mist** (`#8B9398`): secondary text, captions, muted links.

### Named Rules
**The Two Lights Rule.** Teal acts, peach signals. If both end up on the same button, it is a defect.

**The Pastel Status Rule.** All status and role tints are desaturated and bright (L ≈ 65-85%) to stay readable on black; never introduce a saturated one.

**The Tinted Filter Rule.** An active filter tab takes its tint at 14-18% for the background, 35-42% for the border, and 100% for the text. The color says what you are filtering.

## Typography

**Display / Body Font:** Figtree (400, 600, 700, `font-display: swap`, self-hosted in `/fonts`, fallback `ui-sans-serif, system-ui`).

**Character:** a soft geometric sans, tight (letter-spacing -0.03 to -0.04em) on headings, open at small sizes. The scale is deliberately tight and small: you read lists of names, not prose.

### Hierarchy
- **Page Title** (600, 1.85rem / 2.15rem from 768 px, 1.15, -0.04em): one per page.
- **Section Heading** (600, 1.15rem, -0.03em): row title, may be a link with a peach chevron.
- **Kicker** (600, 0.72rem, 0.08em, uppercase, peach): section or hero kicker.
- **Body** (400, 0.92rem, 1.5; 1.65 in synopses): descriptions, 38-42 rem wide at most.
- **Label** (400, 0.85rem): buttons, navigation (0.86rem).
- **Caption** (0.62-0.78rem): poster titles (600, 2 lines), subtitles, mobile bar captions.

### Named Rules
**The Quiet Voice Rule.** Tight headings, modest body, no weight above 700. Hierarchy comes from size and color (paper vs mist), not from mass.

## Layout

Shell: an 11.75 rem sticky sidebar from 768 px (grid `11.75rem 1fr`), sub-navigation indented by 2.15 rem. Below 768 px the sidebar becomes a right-hand drawer (`min(16rem, 86vw)`) opened by the "More" button of the bottom bar (4 entries + More, bottom safe area); a 55% black scrim covers the content. Content area: 0.85 rem margin on mobile, 1.75 rem on tablet, 2.25 rem above 1280 px; bottom padding of 4.75 rem + safe area for the bar.

Posters follow a fixed-width template (`--poster-cover-width` 8.25 rem; 6.75 rem below 640 px). On mobile, catalog grids switch to 3 compact columns. Home rows show a 1-row preview (2 on mobile), then "see all". Horizontal rows (`media-row`) scroll freely.

### Named Rules
**The Three Columns Rule.** On phones, the catalog is 3 columns of posters, always. Do not drop to 1 or 2 columns to "breathe": you browse, you do not read.

## Elevation & Depth

A tonal, line-based system with no drop shadows. Depth comes from the levels of black (ink → sidebar → panel → raised) and 1 px lines. Posters carry no shadow but a 12% peach hairline (`box-shadow: 0 0 0 1px`). The hero uses an inner 18% teal hairline and a 135° black → panel → black gradient over a 22% backdrop masked at the edges. The only floating elements (rating pill, mobile bar) use a light blur (6-10 px) over translucent black.

### Named Rules
**The Glow Not Shadow Rule.** Luminous outlines (low-opacity peach or teal hairlines) replace drop shadows. No black shadow on a black background.

## Shapes

Two languages: the **pill** (`999px`) for everything that is clicked or typed into (buttons, search fields, filter tabs, badges, carousel buttons); **large radii** for containers: poster 1.15 rem, panel 1.35 rem, hero 1.6 rem, stat 0.85 rem, sidebar link 0.75 rem. People are always **circles** (1:1 avatar) while titles are 2:3 rectangles: the shape tells talent from title.

## Components

### Buttons
- **Primary:** teal pill, ink text, 0.85rem, 0.55×1.05rem padding.
- **Ghost:** panel pill, paper text. **Line:** transparent pill with an inner 12% white hairline.
- **Disabled:** 65% opacity, default cursor. **Mobile:** card actions are at least 2.75 rem tall.

### Inputs / Fields
- **Style:** pill (field) or 0.8 rem (select), panel background, no border; search on `#161A1E`.
- **Focus:** 1 px teal ring (`box-shadow`); the native outline is removed.

### Filter Tabs
- **Style:** panel pill, mist text, 1 px transparent border.
- **Active:** the filter's tint (see The Tinted Filter Rule). A filter panel is a collapsible `<details>` with an active-filter count.

### Poster Card (signature)
2:3 poster, 1.15 rem radius, 12% peach hairline, slate gradient fallback background. Title 0.78rem 600 on 2 lines, mist subtitle on 1 line. Teal "following" badge top left, rating as a glass pill bottom left, quick actions (Hide, Add to Arr) top right and bottom, **visible on focus-within, on hover, and permanently on touch devices**. On hover, the image drops to 82% opacity.

### Person Card
Same skeleton, circular avatar, initials on slate as fallback, stacked-talent badge on posters that list several people.

### Hero (signature)
A 1.6 rem container with a dimmed backdrop, peach kicker, title, original title, a stats grid (glassy cells at 3.5% white), pill tags, credits as a definition list (7 rem column). A column on mobile, a row from 768 px.

### Navigation
- **Sidebar:** brand at 1.05 rem 600; links at 0.86 rem in mist; active: teal on 10% teal; sub-links at 0.8 rem.
- **Bottom nav (mobile):** 0.62 rem 600 captions, `rgba(13,15,17,.96)` background with a 10 px blur, a "More" button opening the drawer.

### Search
Pill field, results dropdown with thumbnail, name, and meta; Titles / People scope tabs; "More results" link.

## Do's and Don'ts

### Do:
- **Do** keep the background at `#0A0B0C` and rise one step per level (`#0D0F11`, `#14181C`, `#161A1E`).
- **Do** reserve teal (`#3ECFC0`) for action and active state, and peach (`#F4B183`) for kickers and markers.
- **Do** give controls a pill shape and containers a large radius.
- **Do** expose card actions on focus and touch, not only on hover.
- **Do** keep the global `:focus-visible` (2 px teal, 2 px offset) and never remove it without an equivalent.
- **Do** plan for an unavailable external service: keep local data, show "Last sync 15 minutes ago" and "Sync now".

### Don't:
- **Don't** introduce a light theme.
- **Don't** use a black drop shadow; use a low-opacity luminous hairline.
- **Don't** hardcode hex values in components; add the token to `@theme` first (for example `#7AA8D6` and `#B092D6` should become role variables).
- **Don't** put teal and peach on the same button.
- **Don't** change the number of poster columns on phones (3, no more, no fewer).
- **Don't** put critical information in text under 0.7 rem; that size is for captions (rating, metadata).
