import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { SPACING, useAppTheme, useReducedMotion } from '../theme/theme';
import { triggerHaptic } from '../utils/haptics';
import { AppIcon, type AppIconName } from './AppIcon';
import { GradientHeroBackground } from './GradientHeroBackground';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconName?: AppIconName;
  trailingIconName?: AppIconName;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  variant = 'primary',
  size = 'md',
  iconName,
  trailingIconName,
  accessibilityLabel,
  accessibilityHint,
  style,
  testID,
}: PrimaryButtonProps) {
  const { colors, typography } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const isBlocked = disabled || loading;
  const scale = useSharedValue(1);
  const arrowNudge = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const trailingStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: arrowNudge.value }],
  }));

  const textColor =
    variant === 'primary' || variant === 'destructive'
      ? colors.primaryText
      : variant === 'ghost'
        ? colors.primary
        : colors.primary;

  const isPrimaryGradient = variant === 'primary' && !isBlocked;

  return (
    <Animated.View style={[animatedStyle, style]}>
      <Pressable
        testID={testID}
        onPressIn={() => {
          if (!reducedMotion && !isBlocked) {
            scale.value = withSpring(0.97, { damping: 18, stiffness: 320 });
            if (trailingIconName) {
              arrowNudge.value = withSpring(4, { damping: 16, stiffness: 300 });
            }
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            scale.value = withSpring(1, { damping: 16, stiffness: 280 });
            if (trailingIconName) {
              arrowNudge.value = withSpring(0, { damping: 16, stiffness: 280 });
            }
          }
        }}
        onPress={() => {
          if (!isBlocked) {
            triggerHaptic(variant === 'destructive' ? 'medium' : 'light');
            onPress();
          }
        }}
        disabled={isBlocked}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: isBlocked, busy: loading }}
        style={({ pressed }) => [
          styles.base,
          size === 'sm'
            ? styles.sizeSm
            : size === 'lg'
              ? styles.sizeLg
              : styles.sizeMd,
          variant === 'primary'
            ? { backgroundColor: colors.primary }
            : variant === 'destructive'
              ? { backgroundColor: colors.errorSolid }
              : variant === 'ghost'
                ? styles.ghostBg
                : {
                    backgroundColor: colors.surface,
                    borderWidth: 1.5,
                    borderColor: colors.primarySoftBorder,
                  },
          pressed && !isBlocked && variant !== 'primary'
            ? variant === 'destructive'
              ? styles.pressedOpacity
              : { backgroundColor: colors.primarySoft }
            : null,
          isBlocked ? styles.disabled : null,
          Platform.OS === 'web'
            ? ({
                cursor: isBlocked ? 'not-allowed' : 'pointer',
              } as unknown as ViewStyle)
            : null,
        ]}
      >
        {isPrimaryGradient ? (
          <GradientHeroBackground variant="button" style={StyleSheet.absoluteFill} />
        ) : null}
        <View style={styles.contentRow}>
          {loading ? (
            <ActivityIndicator size="small" color={textColor} />
          ) : iconName !== undefined ? (
            <AppIcon
              name={iconName}
              size={size === 'sm' ? 16 : 18}
              color={textColor}
            />
          ) : null}
          <Text
            style={[
              size === 'sm' ? typography.label : typography.body,
              styles.labelText,
              { color: textColor },
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
          {!loading && trailingIconName !== undefined ? (
            <Animated.View style={trailingStyle}>
              <AppIcon
                name={trailingIconName}
                size={size === 'sm' ? 16 : 18}
                color={textColor}
              />
            </Animated.View>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 16,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.mld,
    overflow: 'hidden',
  },
  sizeSm: {
    minHeight: 40,
    paddingHorizontal: SPACING.md,
  },
  sizeMd: {
    minHeight: 50,
  },
  sizeLg: {
    minHeight: 56,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    zIndex: 1,
  },
  labelText: {
    fontWeight: '600',
  },
  ghostBg: {
    backgroundColor: 'transparent',
  },
  pressedOpacity: {
    opacity: 0.9,
  },
  disabled: {
    opacity: 0.5,
  },
});
