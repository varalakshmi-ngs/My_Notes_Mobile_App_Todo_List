import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { RADII, SPACING, useAppTheme, useReducedMotion } from '../theme/theme';

export interface SkeletonLineProps {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonLine({
  width = '100%',
  height = 14,
  borderRadius = RADII.sm,
  style,
}: SkeletonLineProps) {
  const { colors } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const pulse = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(0.75);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 750,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          backgroundColor: colors.surfaceMuted,
          width,
          height,
          borderRadius,
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

export function SkeletonCardList({
  count = 3,
  testID = 'skeleton-list',
}: {
  count?: number;
  testID?: string;
}) {
  const { colors, cardElevation, isDark } = useAppTheme();

  return (
    <View
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel="Loading content"
      style={styles.list}
    >
      {Array.from({ length: count }).map((_, index) => (
        <View
          key={index}
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: isDark ? colors.border : 'transparent',
              borderWidth: isDark ? 1 : 0,
              ...cardElevation,
            },
          ]}
        >
          <View style={styles.cardRow}>
            <SkeletonLine width={4} height={44} borderRadius={4} />
            <SkeletonLine width={24} height={24} borderRadius={12} />
            <View style={styles.cardBody}>
              <SkeletonLine width="72%" height={16} />
              <View style={styles.metaRow}>
                <SkeletonLine width={84} height={12} borderRadius={RADII.full} />
                <SkeletonLine width={60} height={12} borderRadius={RADII.full} />
              </View>
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: SPACING.smd,
  },
  card: {
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.md,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.smd,
  },
  cardBody: {
    flex: 1,
    gap: SPACING.sm,
  },
  metaRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
});
