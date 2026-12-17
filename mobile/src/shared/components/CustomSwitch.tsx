import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, type ViewStyle } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { RADII, useAppTheme, useReducedMotion } from '../theme/theme';
import { triggerHaptic } from '../utils/haptics';

export interface CustomSwitchProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

export function CustomSwitch({
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel,
  testID,
}: CustomSwitchProps) {
  const { colors } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      progress.value = value ? 1 : 0;
      return;
    }
    progress.value = withSpring(value ? 1 : 0, {
      damping: 18,
      stiffness: 320,
      mass: 0.7,
    });
  }, [progress, reducedMotion, value]);

  const trackAnimatedStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [colors.switchTrackOff, colors.primary],
    ),
  }));

  const thumbAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.value * 20 }],
  }));

  const handleToggle = () => {
    if (disabled) {
      return;
    }
    triggerHaptic('selection');
    onValueChange(!value);
  };

  const testBridgeProps =
    Platform.OS !== 'web' ? ({ onValueChange, value } as Record<string, unknown>) : undefined;

  return (
    <Pressable
      testID={testID}
      onPress={handleToggle}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      hitSlop={8}
      {...testBridgeProps}
      style={[
        styles.touchTarget,
        disabled ? styles.disabled : null,
        Platform.OS === 'web'
          ? ({ cursor: disabled ? 'not-allowed' : 'pointer' } as unknown as ViewStyle)
          : null,
      ]}
    >
      <Animated.View style={[styles.track, trackAnimatedStyle]}>
        <Animated.View style={[styles.thumb, thumbAnimatedStyle]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touchTarget: {
    minWidth: 50,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: {
    width: 50,
    height: 30,
    borderRadius: RADII.full,
    padding: 3,
    justifyContent: 'center',
  },
  thumb: {
    width: 24,
    height: 24,
    borderRadius: RADII.full,
    backgroundColor: '#FFFFFF',
    shadowColor: '#0B1020',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 3,
    elevation: 2,
  },
  disabled: {
    opacity: 0.5,
  },
});
