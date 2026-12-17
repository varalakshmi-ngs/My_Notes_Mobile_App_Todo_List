import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  useColorScheme,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

export interface ThemeColors {
  // Surfaces & Canvas
  background: string;
  surface: string;
  surfaceMuted: string;
  surfaceElevated: string;
  overlay: string;

  // Borders & Hairlines
  border: string;
  borderStrong: string;
  inputBorder: string;
  divider: string;
  switchTrackOff: string;

  // Typography
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  textMuted: string;

  // Brand Cobalt & Ultramarine + Lime Accent + Ink Card
  ink: string;
  inkCardStart: string;
  inkCardEnd: string;
  primary: string;
  primaryPressed: string;
  primaryDeep: string;
  primarySoft: string;
  primarySoftBorder: string;
  primarySoftText: string;
  primaryText: string;
  gradientStart: string;
  gradientEnd: string;
  blobCobalt: string;
  blobViolet: string;
  lime: string;
  limeText: string;
  limeSoft: string;

  // Hero / Overview Surface
  overviewBg: string;
  overviewBorder: string;
  overviewText: string;
  overviewTextMuted: string;
  overviewTileBg: string;
  overviewTilePressed: string;
  overviewTileBorder: string;
  overviewOverdueBg: string;
  overviewOverdueBorder: string;
  overviewOverdueText: string;

  // Semantic Status Colors
  successBg: string;
  successText: string;
  successBorder: string;
  successSolid: string;

  warningBg: string;
  warningText: string;
  warningBorder: string;
  warningSolid: string;

  errorBg: string;
  errorText: string;
  errorBorder: string;
  errorSolid: string;

  infoBg: string;
  infoText: string;
  infoBorder: string;

  // Priority Colors (Todoist-style checkbox rings)
  priorityHighBg: string;
  priorityHighText: string;
  priorityHighDot: string;
  priorityMediumBg: string;
  priorityMediumText: string;
  priorityMediumDot: string;
  priorityLowBg: string;
  priorityLowText: string;
  priorityLowDot: string;

  // Warm / Recurrence Accent
  warmBg: string;
  warmText: string;
  warmBorder: string;
}

export const LIGHT_COLORS: ThemeColors = {
  background: '#F6F7FB',
  surface: '#FFFFFF',
  surfaceMuted: '#ECEEF6',
  surfaceElevated: '#FFFFFF',
  overlay: 'rgba(21, 26, 45, 0.50)',

  border: '#E3E6F2',
  borderStrong: '#7E8AA0',
  inputBorder: '#D8DCEB',
  divider: '#E3E6F2',
  switchTrackOff: '#CBD2E6',

  textPrimary: '#151A2D',
  textSecondary: '#506078',
  textTertiary: '#6B7A93',
  textMuted: '#506078',

  ink: '#191B3A',
  inkCardStart: '#191B3A',
  inkCardEnd: '#252957',
  primary: '#3439CB',
  primaryPressed: '#2529A6',
  primaryDeep: '#1E228F',
  primarySoft: '#ECEEFE',
  primarySoftBorder: '#C7CBFA',
  primarySoftText: '#2A2FB0',
  primaryText: '#FFFFFF',
  gradientStart: '#3439CB',
  gradientEnd: '#1E228F',
  blobCobalt: '#5A5FE6',
  blobViolet: '#7A6FF0',
  lime: '#C6F432',
  limeText: '#151A2D',
  limeSoft: '#F0FCD0',

  overviewBg: '#FFFFFF',
  overviewBorder: '#E3E6F2',
  overviewText: '#151A2D',
  overviewTextMuted: '#506078',
  overviewTileBg: '#F6F7FB',
  overviewTilePressed: '#ECEEFE',
  overviewTileBorder: '#E3E6F2',
  overviewOverdueBg: '#FDECEC',
  overviewOverdueBorder: '#F7C6C8',
  overviewOverdueText: '#C5282F',

  successBg: '#E7F6EE',
  successText: '#0D7A3C',
  successBorder: '#B3E5C8',
  successSolid: '#12A150',

  warningBg: '#FEF3DC',
  warningText: '#9A5B04',
  warningBorder: '#F9D796',
  warningSolid: '#F59E0B',

  errorBg: '#FDECEC',
  errorText: '#C5282F',
  errorBorder: '#F7C6C8',
  errorSolid: '#E5484D',

  infoBg: '#EAF0FF',
  infoText: '#1B2FD6',
  infoBorder: '#C7D6FF',

  priorityHighBg: '#FDECEC',
  priorityHighText: '#C5282F',
  priorityHighDot: '#E5484D',
  priorityMediumBg: '#FEF3DC',
  priorityMediumText: '#9A5B04',
  priorityMediumDot: '#F59E0B',
  priorityLowBg: '#EEF2F8',
  priorityLowText: '#475569',
  priorityLowDot: '#64748B',

  warmBg: '#FEF3DC',
  warmText: '#9A5B04',
  warmBorder: '#F9D796',
};

export const DARK_COLORS: ThemeColors = {
  background: '#090B13',
  surface: '#131728',
  surfaceMuted: '#1B2036',
  surfaceElevated: '#1B2036',
  overlay: 'rgba(5, 7, 14, 0.76)',

  border: '#242A45',
  borderStrong: '#525B80',
  inputBorder: '#2C3454',
  divider: '#242A45',
  switchTrackOff: '#2C3454',

  textPrimary: '#F4F6FC',
  textSecondary: '#A8B0CA',
  textTertiary: '#77809E',
  textMuted: '#A8B0CA',

  ink: '#151A2D',
  inkCardStart: '#191B3A',
  inkCardEnd: '#242856',
  primary: '#5C61F0',
  primaryPressed: '#454AD8',
  primaryDeep: '#2529A6',
  primarySoft: '#1D214A',
  primarySoftBorder: '#343980',
  primarySoftText: '#B7BCFF',
  primaryText: '#FFFFFF',
  gradientStart: '#2A2FB5',
  gradientEnd: '#15186B',
  blobCobalt: '#5A5FE6',
  blobViolet: '#7A6FF0',
  lime: '#C6F432',
  limeText: '#151A2D',
  limeSoft: '#222F10',

  overviewBg: '#131728',
  overviewBorder: '#242A45',
  overviewText: '#F4F6FC',
  overviewTextMuted: '#A8B0CA',
  overviewTileBg: '#1B2036',
  overviewTilePressed: '#232945',
  overviewTileBorder: '#242A45',
  overviewOverdueBg: '#36171A',
  overviewOverdueBorder: '#63282D',
  overviewOverdueText: '#FCA5A5',

  successBg: '#112E20',
  successText: '#6EE7A8',
  successBorder: '#1E5438',
  successSolid: '#2ECC71',

  warningBg: '#33250B',
  warningText: '#FCD34D',
  warningBorder: '#614612',
  warningSolid: '#FBBF24',

  errorBg: '#36171A',
  errorText: '#FCA5A5',
  errorBorder: '#63282D',
  errorSolid: '#F87171',

  infoBg: '#192552',
  infoText: '#A6BCFF',
  infoBorder: '#2C3F86',

  priorityHighBg: '#36171A',
  priorityHighText: '#FCA5A5',
  priorityHighDot: '#F87171',
  priorityMediumBg: '#33250B',
  priorityMediumText: '#FCD34D',
  priorityMediumDot: '#FBBF24',
  priorityLowBg: '#1D243C',
  priorityLowText: '#9EB1CC',
  priorityLowDot: '#9EB1CC',

  warmBg: '#33250B',
  warmText: '#FCD34D',
  warmBorder: '#614612',
};

export const COLORS = LIGHT_COLORS;

export const SPACING = {
  xs: 4,
  sm: 8,
  smd: 12,
  md: 16,
  mld: 20,
  lg: 24,
  section: 28,
  xl: 32,
  xxl: 48,
} as const;

export const RADII = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 28,
  full: 9999,
} as const;

export const SHADOWS = {
  card: '0 6px 20px rgba(11, 16, 32, 0.06), 0 1px 3px rgba(11, 16, 32, 0.04)',
  dock: '0 -4px 24px rgba(11, 16, 32, 0.08)',
  raised: '0 12px 32px rgba(11, 16, 32, 0.14), 0 2px 6px rgba(11, 16, 32, 0.06)',
  overlay: '0 20px 48px rgba(11, 16, 32, 0.24)',
} as const;

export const DARK_SHADOWS = {
  card: '0 6px 20px rgba(0, 0, 0, 0.36), 0 1px 3px rgba(0, 0, 0, 0.24)',
  dock: '0 -4px 24px rgba(0, 0, 0, 0.48)',
  raised: '0 12px 32px rgba(0, 0, 0, 0.50), 0 2px 6px rgba(0, 0, 0, 0.30)',
  overlay: '0 20px 48px rgba(0, 0, 0, 0.64)',
} as const;

export function getCardElevation(isDark: boolean): ViewStyle {
  if (Platform.OS === 'web') {
    return {
      boxShadow: isDark ? DARK_SHADOWS.card : SHADOWS.card,
    } as unknown as ViewStyle;
  }
  return {
    shadowColor: '#0B1020',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: isDark ? 0.34 : 0.07,
    shadowRadius: 12,
    elevation: isDark ? 4 : 3,
  };
}

export function getRaisedElevation(isDark: boolean): ViewStyle {
  if (Platform.OS === 'web') {
    return {
      boxShadow: isDark ? DARK_SHADOWS.raised : SHADOWS.raised,
    } as unknown as ViewStyle;
  }
  return {
    shadowColor: '#0B1020',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: isDark ? 0.46 : 0.14,
    shadowRadius: 20,
    elevation: 7,
  };
}

export const MOTION = {
  fast: 120,
  tabIndicator: 220,
  base: 220,
  slow: 380,
} as const;

export const LAYOUT = {
  authMaxWidth: 400,
  contentMaxWidth: 960,
  mobileShellMaxWidth: 540,
  sidebarWidth: 236,
  wideBreakpoint: 840,
  minTouchTarget: 48,
  primaryButtonHeight: 56,
  dockReserveHeight: 112,
} as const;

export const DISPLAY_FONT_FAMILY = Platform.select({
  web: "'Bricolage Grotesque', 'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
  default: 'BricolageGrotesque-Bold',
});

export const DISPLAY_FONT_EXTRABOLD = Platform.select({
  web: "'Bricolage Grotesque', 'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
  default: 'BricolageGrotesque-ExtraBold',
});

export const FONT_FAMILY = Platform.select({
  web: "'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  default: 'PlusJakartaSans-Regular',
});

export const FONT_MEDIUM = Platform.select({
  web: "'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  default: 'PlusJakartaSans-Medium',
});

export const FONT_SEMIBOLD = Platform.select({
  web: "'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  default: 'PlusJakartaSans-SemiBold',
});

export const FONT_BOLD = Platform.select({
  web: "'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  default: 'PlusJakartaSans-Bold',
});

export function buildTypography(colors: ThemeColors) {
  return {
    display: {
      fontFamily: DISPLAY_FONT_FAMILY,
      fontSize: 34,
      lineHeight: 40,
      fontWeight: '700',
      color: colors.textPrimary,
      letterSpacing: -0.7,
    },
    title: {
      fontFamily: DISPLAY_FONT_FAMILY,
      fontSize: 26,
      lineHeight: 32,
      fontWeight: '700',
      color: colors.textPrimary,
      letterSpacing: -0.4,
    },
    headline: {
      fontFamily: FONT_BOLD,
      fontSize: 18,
      lineHeight: 24,
      fontWeight: '700',
      color: colors.textPrimary,
      letterSpacing: -0.2,
    },
    body: {
      fontFamily: FONT_FAMILY,
      fontSize: 15,
      lineHeight: 22,
      fontWeight: '400',
      color: colors.textPrimary,
    },
    subhead: {
      fontFamily: FONT_FAMILY,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '400',
      color: colors.textSecondary,
    },
    label: {
      fontFamily: FONT_SEMIBOLD,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    caption: {
      fontFamily: FONT_MEDIUM,
      fontSize: 12,
      lineHeight: 16,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    statNumber: {
      fontFamily: DISPLAY_FONT_FAMILY,
      fontSize: 24,
      lineHeight: 30,
      fontWeight: '700',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      letterSpacing: -0.5,
    },
  } as const satisfies Record<string, TextStyle>;
}

export const TYPOGRAPHY = buildTypography(LIGHT_COLORS);

const CATEGORY_HUES_LIGHT = [
  { dot: '#2F5BFF', text: '#1B2FD6', bg: '#EAF0FF' },
  { dot: '#7C3AED', text: '#5B21B6', bg: '#EFEAFE' },
  { dot: '#0D9488', text: '#0B6E4F', bg: '#E6F7F1' },
  { dot: '#EA580C', text: '#B44408', bg: '#FFF1E6' },
  { dot: '#DB2777', text: '#9D174D', bg: '#FCEAF4' },
  { dot: '#0284C7', text: '#0369A1', bg: '#E6F4FE' },
] as const;

const CATEGORY_HUES_DARK = [
  { dot: '#557AFF', text: '#A6BCFF', bg: '#192552' },
  { dot: '#A78BFA', text: '#C4B5FD', bg: '#261D47' },
  { dot: '#34D399', text: '#6EE7B7', bg: '#102E24' },
  { dot: '#FB923C', text: '#FDBA74', bg: '#331F12' },
  { dot: '#F472B6', text: '#F9A8D4', bg: '#361729' },
  { dot: '#38BDF8', text: '#7DD3FC', bg: '#12293D' },
] as const;

export function getCategoryTone(
  category: string,
  isDark: boolean,
): { dot: string; text: string; bg: string } {
  let hash = 0;
  for (let i = 0; i < category.length; i += 1) {
    hash = (hash * 31 + category.charCodeAt(i)) % 997;
  }
  const palette = isDark ? CATEGORY_HUES_DARK : CATEGORY_HUES_LIGHT;
  return palette[hash % palette.length];
}

export function getWebFocusRing(_colors: ThemeColors): ViewStyle | undefined {
  return undefined;
}

export const WEB_FOCUS_RING = undefined;

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (mounted) {
          setReduced(Boolean(enabled));
        }
      })
      .catch(() => undefined);

    const sub = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      enabled => {
        if (mounted) {
          setReduced(Boolean(enabled));
        }
      },
    );

    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  return reduced;
}

export function useAppTheme() {
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  const colors = isDark ? DARK_COLORS : LIGHT_COLORS;
  const typography = buildTypography(colors);
  const shadows = isDark ? DARK_SHADOWS : SHADOWS;
  const webFocusRing = getWebFocusRing(colors);

  return {
    isDark,
    colors,
    typography,
    shadows,
    spacing: SPACING,
    radii: RADII,
    motion: MOTION,
    layout: LAYOUT,
    webFocusRing,
    cardElevation: getCardElevation(isDark),
    raisedElevation: getRaisedElevation(isDark),
  };
}
