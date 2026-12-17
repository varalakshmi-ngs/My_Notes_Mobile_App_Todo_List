import React, { useId } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { RADII, SPACING, useAppTheme } from '../theme/theme';
import { triggerHaptic } from '../utils/haptics';

export interface FilterChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}

export function FilterChip({
  label,
  selected,
  onPress,
  testID,
}: FilterChipProps) {
  const { colors, typography } = useAppTheme();

  return (
    <Pressable
      onPress={() => {
        triggerHaptic('selection');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? colors.primarySoft : colors.surface,
          borderColor: selected ? colors.primarySoftBorder : colors.border,
          borderWidth: 1,
        },
        pressed ? styles.pressed : null,
        Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
      ]}
    >
      <Text
        style={[
          typography.label,
          selected ? styles.labelSelected : styles.labelDefault,
          { color: selected ? colors.primarySoftText : colors.textSecondary },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function HorizontalEdgeFade({ width = 28 }: { width?: number }) {
  const { colors, isDark } = useAppTheme();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `chipFade_${isDark ? 'd' : 'l'}_${uid}`;

  return (
    <View
      pointerEvents="none"
      style={[styles.edgeFade, { width }]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="100" y2="0" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={colors.background} stopOpacity="0" />
            <Stop offset="1" stopColor={colors.background} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${gradId})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  edgeFade: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 2,
  },
  chip: {
    height: 36,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
  labelSelected: {
    fontWeight: '700',
  },
  labelDefault: {
    fontWeight: '500',
  },
});
