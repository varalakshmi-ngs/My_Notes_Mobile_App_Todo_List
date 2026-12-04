import { Platform, type TextStyle } from 'react-native';

export const COLORS = {
  // Surfaces & Canvas (Warm off-white + crisp white panels)
  background: '#F7F7F3',
  surface: '#FFFFFF',
  surfaceMuted: '#F0F1EC',
  surfaceElevated: '#FFFFFF',
  overlay: 'rgba(24, 29, 39, 0.48)',

  // Borders & Hairlines
  border: '#E3E5E2',
  borderStrong: '#707A8B',
  divider: '#E3E5E2',

  // Typography
  textPrimary: '#181D27',
  textSecondary: '#566071',
  textMuted: '#566071',

  // Deep Plum Primary & Selected Surface
  primary: '#493581',
  primaryPressed: '#372665',
  primarySoft: '#EEE9FA',
  primarySoftBorder: '#D5C9F4',
  primarySoftText: '#493581',
  primaryText: '#FFFFFF',

  // Strong Overview Surface (Home Task Overview panel)
  overviewBg: '#172033',
  overviewBorder: '#27334D',
  overviewText: '#F8FAFC',
  overviewTextMuted: '#CBD5E1',
  overviewTileBg: 'rgba(255, 255, 255, 0.08)',
  overviewTilePressed: 'rgba(255, 255, 255, 0.16)',
  overviewTileBorder: 'rgba(255, 255, 255, 0.14)',
  overviewOverdueBg: 'rgba(244, 63, 94, 0.18)',
  overviewOverdueBorder: 'rgba(253, 164, 175, 0.35)',
  overviewOverdueText: '#FECDD3',

  // Warm Accent (subtle neutral/plum-compatible)
  warmBg: '#FFF2DF',
  warmText: '#8A4A12',
  warmBorder: '#F2D3A4',

  // Semantic Status Colors
  successBg: '#E9F5EF',
  successText: '#17664C',
  successBorder: '#B7DFCC',
  successSolid: '#17664C',

  warningBg: '#FFF2DF',
  warningText: '#8A4A12',
  warningBorder: '#F2D3A4',
  warningSolid: '#8A4A12',

  errorBg: '#FCEBF0',
  errorText: '#A02742',
  errorBorder: '#F1C1CE',
  errorSolid: '#A02742',

  // Informational (aligned with plum/lavender system)
  infoBg: '#EEE9FA',
  infoText: '#493581',
  infoBorder: '#D5C9F4',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  smd: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  full: 9999,
} as const;

export const SHADOWS = {
  card: 'none',
  dock: '0 8px 24px rgba(24, 29, 39, 0.12)',
  raised: '0 6px 18px rgba(24, 29, 39, 0.10)',
  overlay: '0 16px 40px rgba(24, 29, 39, 0.18)',
} as const;

export const MOTION = {
  fast: 150,
  tabIndicator: 240,
  base: 240,
  slow: 320,
} as const;

export const LAYOUT = {
  authMaxWidth: 440,
  contentMaxWidth: 1080,
  sidebarWidth: 224,
  wideBreakpoint: 840,
  minTouchTarget: 44,
  dockReserveHeight: 88,
} as const;

export const TYPOGRAPHY = {
  display: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.5,
  },
  title: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  headline: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
    color: COLORS.textPrimary,
  },
  subhead: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: COLORS.textSecondary,
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  caption: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: COLORS.textSecondary,
  },
  statNumber: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
} as const satisfies Record<string, TextStyle>;

export const WEB_FOCUS_RING =
  Platform.OS === 'web'
    ? ({
        outlineStyle: 'solid',
        outlineWidth: 2,
        outlineColor: COLORS.primary,
        outlineOffset: 2,
      } as const)
    : undefined;
