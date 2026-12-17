import React, { useId } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { DISPLAY_FONT_EXTRABOLD, useAppTheme } from '../theme/theme';

export interface BrandLogoProps {
  size?: number;
  showWordmark?: boolean;
  wordmarkTone?: 'light' | 'dark' | 'auto';
  style?: ViewStyle;
}

export function BrandLogo({
  size = 48,
  showWordmark = false,
  wordmarkTone = 'auto',
  style,
}: BrandLogoProps) {
  const { colors, isDark } = useAppTheme();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const logoGradId = `todoLogoGrad_${uid}`;

  const textColor =
    wordmarkTone === 'light'
      ? '#FFFFFF'
      : wordmarkTone === 'dark'
        ? '#0B1020'
        : colors.textPrimary;

  const gradStart = isDark ? '#3B62F6' : '#2F5BFF';
  const gradEnd = isDark ? '#14239E' : '#1B2FD6';

  return (
    <View style={[styles.row, style]}>
      <View
        style={[styles.markWrap, { width: size, height: size }]}
        accessibilityRole="image"
        accessibilityLabel="To-Do brand mark"
      >
        <Svg width={size} height={size} viewBox="0 0 100 100" fill="none">
          <Defs>
            <LinearGradient id={logoGradId} x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={gradStart} />
              <Stop offset="1" stopColor={gradEnd} />
            </LinearGradient>
          </Defs>
          <Rect x="4" y="4" width="92" height="92" rx="28" fill={`url(#${logoGradId})`} />
          <Rect
            x="5.5"
            y="5.5"
            width="89"
            height="89"
            rx="26.5"
            stroke="#FFFFFF"
            strokeOpacity="0.22"
            strokeWidth="2"
          />
          <Circle cx="28" cy="24" r="18" fill="#FFFFFF" fillOpacity="0.10" />
          <Path
            d="M30 52.5L43.5 66L71 36.5"
            stroke="#FFFFFF"
            strokeWidth="10"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Lime spark / reminder dot motif */}
          <Circle cx="75" cy="25" r="9.5" fill="#C6F432" />
          <Path
            d="M75 11.5V14.5M75 35.5V38.5M61.5 25H64.5M85.5 25H88.5"
            stroke="#C6F432"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </Svg>
      </View>

      {showWordmark ? (
        <View style={styles.wordmarkWrap}>
          <Text
            style={[
              styles.wordmark,
              {
                color: textColor,
                fontSize: Math.round(size * 0.52),
                lineHeight: Math.round(size * 0.62),
              },
            ]}
          >
            To-Do
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  markWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmarkWrap: {
    justifyContent: 'center',
  },
  wordmark: {
    fontFamily: DISPLAY_FONT_EXTRABOLD,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
});
