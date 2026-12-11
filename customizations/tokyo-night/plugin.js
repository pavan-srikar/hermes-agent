import { THEMES_AREA } from '@hermes/plugin-sdk'

const tokyoNight = {
  name: 'tokyo-night',
  label: 'Tokyo Night',
  description: 'Tokyo Night palette with matched dark and light variants',
  colors: {
    background: '#f2f3f7',
    foreground: '#252d49',
    card: '#fafbfc',
    cardForeground: '#252d49',
    muted: '#e5e7ee',
    mutedForeground: '#454f70',
    popover: '#ffffff',
    popoverForeground: '#252d49',
    primary: '#27477d',
    primaryForeground: '#ffffff',
    secondary: '#e4e7ef',
    secondaryForeground: '#252d49',
    accent: '#e6e9f2',
    accentForeground: '#252d49',
    border: '#77839f',
    input: '#77839f',
    ring: '#0f4b6e',
    midground: '#0f4b6e',
    midgroundForeground: '#ffffff',
    composerRing: '#0f4b6e',
    destructive: '#8c4351',
    destructiveForeground: '#ffffff',
    sidebarBackground: '#ebedf4',
    sidebarBorder: '#77839f',
    userBubble: '#e8eaf2',
    userBubbleBorder: '#77839f'
  },
  darkColors: {
    background: '#1a1b26',
    foreground: '#c0caf5',
    card: '#24283b',
    cardForeground: '#c0caf5',
    muted: '#292e42',
    mutedForeground: '#a9b1d6',
    popover: '#343b58',
    popoverForeground: '#c0caf5',
    primary: '#7aa2f7',
    primaryForeground: '#1a1b26',
    secondary: '#24283b',
    secondaryForeground: '#c0caf5',
    accent: '#292e42',
    accentForeground: '#c0caf5',
    border: '#7885ad',
    input: '#8791b8',
    ring: '#7dcfff',
    midground: '#7dcfff',
    midgroundForeground: '#16161e',
    composerRing: '#7dcfff',
    destructive: '#ff757f',
    destructiveForeground: '#1a1b26',
    sidebarBackground: '#16161e',
    sidebarBorder: '#7885ad',
    userBubble: '#24283b',
    userBubbleBorder: '#7885ad'
  },
  customCSS: `
    :root[data-hermes-theme='tokyo-night'] {
      --radius-scalar: 0.8;
    }

    :root[data-hermes-theme='tokyo-night'][data-hermes-mode='light'] {
      --ui-text-secondary: color-mix(in srgb, var(--ui-base) 88%, transparent);
      --ui-text-tertiary: color-mix(in srgb, var(--ui-base) 78%, transparent);
      --ui-text-quaternary: color-mix(in srgb, var(--ui-base) 72%, transparent);
      --conversation-scaffold-text: color-mix(in srgb, var(--ui-base) 78%, transparent);
      --conversation-scaffold-meta: color-mix(in srgb, var(--ui-base) 72%, transparent);
    }

    :root[data-hermes-theme='tokyo-night'][data-hermes-mode='dark'] {
      --ui-text-secondary: color-mix(in srgb, var(--ui-base) 88%, transparent);
      --ui-text-tertiary: color-mix(in srgb, var(--ui-base) 82%, transparent);
      --ui-text-quaternary: color-mix(in srgb, var(--ui-base) 76%, transparent);
      --conversation-scaffold-text: color-mix(in srgb, var(--ui-base) 82%, transparent);
      --conversation-scaffold-meta: color-mix(in srgb, var(--ui-base) 76%, transparent);
    }

    @keyframes tokyo-night-working-spin {
      to { transform: rotate(360deg); }
    }

    /* Replace the travelling outline with compact activity indicators. */
    :root[data-hermes-theme='tokyo-night'] .arc-border {
      display: none !important;
    }

    /* The HUD composer is genuinely busy, so keep a small spinner at its edge. */
    :root[data-hermes-theme='tokyo-night'] .arc-border.arc-composer {
      display: block !important;
      inset: auto;
      top: 0.45rem;
      right: 0.55rem;
      width: 0.625rem;
      height: 0.625rem;
      padding: 0;
      overflow: visible;
      border: 1.5px solid color-mix(in srgb, var(--ui-accent) 28%, transparent);
      border-top-color: var(--ui-accent);
      border-right-color: var(--ui-accent);
      border-radius: 50%;
      mask: none;
      -webkit-mask: none;
      z-index: 7;
      animation: tokyo-night-working-spin 0.8s linear infinite;
    }

    :root[data-hermes-theme='tokyo-night'] .arc-border.arc-composer::before {
      display: none;
      content: none;
      animation: none;
    }

    /* Put the row spinner where its "now" timestamp normally sits. Keeping the
       time element preserves its dateTime and accessible label. */
    :root[data-hermes-theme='tokyo-night'] [data-working='true'] .session-row-tail time {
      display: inline-flex;
      width: 1.25rem;
      height: 1.25rem;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      font-size: 0 !important;
      line-height: 0;
      position: relative;
      top: 0.15rem;
    }

    :root[data-hermes-theme='tokyo-night'] [data-working='true'] .session-row-tail time::before {
      content: '';
      display: block;
      flex: none;
      box-sizing: border-box;
      width: 0.8rem;
      height: 0.8rem;
      border: 1.5px solid color-mix(in srgb, var(--ui-accent) 28%, transparent);
      border-top-color: var(--ui-accent);
      border-right-color: var(--ui-accent);
      border-radius: 50%;
      animation: tokyo-night-working-spin 0.8s linear infinite;
    }

    @media (prefers-reduced-motion: reduce) {
      :root[data-hermes-theme='tokyo-night'] .arc-border.arc-composer,
      :root[data-hermes-theme='tokyo-night'] [data-working='true'] .session-row-tail time::before {
        animation: none;
      }
    }
  `,
  terminal: {
    foreground: '#343b58',
    cursor: '#343b58',
    selectionBackground: '#27477d66',
    black: '#0f0f14',
    red: '#8c4351',
    green: '#33635c',
    yellow: '#8f5e15',
    blue: '#34548a',
    magenta: '#5a4a78',
    cyan: '#0f4b6e',
    white: '#343b58',
    brightBlack: '#9699a3',
    brightRed: '#8c4351',
    brightGreen: '#33635c',
    brightYellow: '#8f5e15',
    brightBlue: '#34548a',
    brightMagenta: '#5a4a78',
    brightCyan: '#0f4b6e',
    brightWhite: '#272e4b'
  },
  darkTerminal: {
    foreground: '#c0caf5',
    cursor: '#c0caf5',
    selectionBackground: '#3d59a166',
    black: '#414868',
    red: '#ff757f',
    green: '#9ece6a',
    yellow: '#e0af68',
    blue: '#7aa2f7',
    magenta: '#bb9af7',
    cyan: '#7dcfff',
    white: '#c0caf5',
    brightBlack: '#565f89',
    brightRed: '#db4b4b',
    brightGreen: '#9ece6a',
    brightYellow: '#e0af68',
    brightBlue: '#7aa2f7',
    brightMagenta: '#bb9af7',
    brightCyan: '#7dcfff',
    brightWhite: '#c0caf5'
  }
}

export default {
  id: 'tokyo-night',
  name: 'Tokyo Night Theme',
  register(ctx) {
    ctx.register({
      id: 'tokyo-night',
      area: THEMES_AREA,
      data: tokyoNight
    })
  }
}
