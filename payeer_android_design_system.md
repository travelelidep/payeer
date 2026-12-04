---
name: "Payeer Android Design System"
description: "Modern light-mode fintech design system for the Payeer Android payment gateway and multi-provider mobile app."
---

## Overview

Payeer Android is a modern, trustworthy fintech interface for merchants, freelancers, and developers managing multi-provider payments (Stripe, OrcaRail, Circle, BTCPay Server, and Mock Demo Mode) from their phone. Drawing inspiration from Payeer's clean official web presence and Material 3 Android ergonomics, the visual language pairs airy `#F6FAF8` surfaces with deep teal-emerald authority (`#005F56` and `#0D7A6F`), soft `20px` elevated cards, and crisp tabular numbers.

## Colors

The palette centers on Payeer's signature electric blue (`#005E9F` primary, `#0077C8` primary-container) for trust, active navigation tabs, and primary actions, paired with a bright `#0095E8` accent and `#15803D` semantic success green. Surfaces stay crisp and light (`#F8F9FF` background, `#FFFFFF` elevated cards) just like the official Payeer Android app.

- **Primary & Primary Container:** Used for main CTAs, active bottom navigation items, and selected filter pills.
- **Accent & Semantic Status:** `accent` (`#0095E8`) and `success` (`#15803D`) signal confirmed payments, live rates, and active providers; `warning` (`#B45309`) signals pending intents; `error` (`#BA1A1A`) signals failed or canceled intents.

```yaml
colors:
  accent: "#0095E8"
  on-accent: "#001D36"
  success: "#15803D"
  on-success: "#FFFFFF"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  light:
    primary: "#005E9F"
    on-primary: "#FFFFFF"
    primary-container: "#0077C8"
    on-primary-container: "#FBFBFF"
    secondary: "#456080"
    on-secondary: "#FFFFFF"
    secondary-container: "#BED9FF"
    on-secondary-container: "#143250"
    tertiary: "#904700"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#B55B00"
    on-tertiary-container: "#FFFAF9"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F8F9FF"
    on-background: "#181C21"
    surface: "#F8F9FF"
    surface-dim: "#D7DAE1"
    surface-bright: "#F8F9FF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F1F3FB"
    surface-container: "#EBEEF5"
    surface-container-high: "#E6E8EF"
    surface-container-highest: "#E0E2EA"
    on-surface: "#181C21"
    surface-variant: "#DCE3EF"
    on-surface-variant: "#404751"
    outline: "#717783"
    outline-variant: "#C0C7D3"
    inverse-surface: "#2D3136"
    inverse-on-surface: "#EEF1F8"
    inverse-primary: "#9FCAFF"
    shadow: "#000000"
    scrim: "#000000"
  dark:
    primary: "#9FCAFF"
    on-primary: "#003259"
    primary-container: "#0077C8"
    on-primary-container: "#FBFBFF"
    secondary: "#ADC9EE"
    on-secondary: "#143250"
    secondary-container: "#2F4B6A"
    on-secondary-container: "#9FBBDF"
    tertiary: "#FFB785"
    on-tertiary: "#502500"
    tertiary-container: "#B55B00"
    on-tertiary-container: "#FFFAF9"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#101419"
    on-background: "#E0E2EA"
    surface: "#101419"
    surface-dim: "#101419"
    surface-bright: "#36393F"
    surface-container-lowest: "#0B0E13"
    surface-container-low: "#181C21"
    surface-container: "#1C2025"
    surface-container-high: "#272A30"
    surface-container-highest: "#31353B"
    on-surface: "#E0E2EA"
    surface-variant: "#404751"
    on-surface-variant: "#C0C7D3"
    outline: "#8A919D"
    outline-variant: "#404751"
    inverse-surface: "#E0E2EA"
    inverse-on-surface: "#2D3136"
    inverse-primary: "#0061A5"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

**Manrope** drives all headlines, balances, and metric numbers with tight geometric authority and tabular alignment. **Instrument Sans** handles UI labels, descriptions, and form controls for maximum legibility on Android screens. **Source Code Pro** is reserved for payment intent IDs (`pi_mock_...`), webhook hashes, and API endpoint paths.

```yaml
typography:
  display-lg:
    fontFamily: "Manrope"
    fontSize: 40px
    fontWeight: 800
    lineHeight: 46px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Manrope"
    fontSize: 32px
    fontWeight: 800
    lineHeight: 38px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Manrope"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg-mobile:
    fontFamily: "Manrope"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.25px
  headline-sm:
    fontFamily: "Manrope"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Mobile-first Android layout (`390px` viewport) using a fluid single-column grid with `16px` horizontal page margins and `16px` vertical section rhythm. Cards use `16px`–`20px` internal padding so content breathes without crowding.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 24px
  page-margin: 16px
```

## Elevation & Depth

Cards use **soft ambient shadows** (`0 4px 20px -2px rgba(0, 32, 28, 0.06)`) on pure white (`surface-container-lowest`) over the `#F6FAF8` canvas, with zero heavy borders. Tonal layering (`surface-container-low` / `surface-container`) distinguishes nested chips, provider pills, and inactive segmented tabs.

## Shapes

Elevated `20px` (`xl`) radius for primary cards and bottom sheets, `14px` (`md`) for buttons and input fields, and `9999px` (`full`) for status badges, filter chips, and segmented switcher pills.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 14px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp and immediate, matching native Android Material 3 expectations. Tap feedback and tab switches complete in `120ms`, while bottom sheets and detail panels decelerate smoothly over `240ms`.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Direct, reassuring, and operational in Spanish ("Volumen procesado", "Modo Demo activo", "Cobro creado"). Avoid marketing fluff.
- **Capitalisation:** Sentence case across all headings, buttons, and labels.
- **Button labels:** Action-oriented verb phrases ("Crear cobro", "Confirmar pago", "Cambiar proveedor").
- **Numbers & IDs:** Use `tabular-nums` for all currency amounts (`$1,480.50 USD`, `245.00 USDC`, `0.0142 BTC`) and monospace for intent IDs (`pi_mock_9482`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
