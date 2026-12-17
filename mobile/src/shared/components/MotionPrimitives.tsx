import React, { useEffect, useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { useAppTheme, useReducedMotion } from '../theme/theme';
import { triggerHaptic, type HapticKind } from '../utils/haptics';

const AnimatedSvgCircle = Animated.createAnimatedComponent(Circle);

export interface AnimatedPressableProps extends Omit<PressableProps, 'style'> {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: HapticKind | false;
}

export function AnimatedPressable({
  children,
  style,
  containerStyle,
  scaleTo = 0.97,
  haptic = false,
  onPressIn,
  onPressOut,
  onPress,
  disabled,
  ...rest
}: AnimatedPressableProps) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <Animated.View style={[containerStyle, animatedStyle]}>
      <Pressable
        disabled={disabled}
        onPressIn={event => {
          if (!reducedMotion && !disabled) {
            scale.value = withSpring(scaleTo, { damping: 18, stiffness: 320 });
            opacity.value = withTiming(0.92, { duration: 100 });
          }
          onPressIn?.(event);
        }}
        onPressOut={event => {
          if (!reducedMotion) {
            scale.value = withSpring(1, { damping: 16, stiffness: 280 });
            opacity.value = withTiming(1, { duration: 140 });
          }
          onPressOut?.(event);
        }}
        onPress={event => {
          if (haptic !== false && !disabled) {
            triggerHaptic(haptic);
          }
          onPress?.(event);
        }}
        style={style}
        {...rest}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

export interface AnimatedProgressRingProps {
  size?: number;
  strokeWidth?: number;
  progress: number; // 0..1
  trackColor?: string;
  progressColor?: string;
  children?: ReactNode;
}

export function AnimatedProgressRing({
  size = 92,
  strokeWidth = 9,
  progress,
  trackColor,
  progressColor,
  children,
}: AnimatedProgressRingProps) {
  const { colors } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(1, progress));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const animatedProgress = useSharedValue(reducedMotion ? clamped : 0);

  useEffect(() => {
    if (reducedMotion) {
      animatedProgress.value = clamped;
      return;
    }
    animatedProgress.value = withTiming(clamped, {
      duration: 700,
      easing: Easing.out(Easing.cubic),
    });
  }, [animatedProgress, clamped, reducedMotion]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - animatedProgress.value),
  }));

  const resolvedTrack = trackColor ?? colors.surfaceMuted;
  const resolvedProgress =
    progressColor ?? (clamped >= 1 ? colors.lime : colors.primary);

  return (
    <View style={[styles.ringContainer, { width: size, height: size }]}>
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={{ transform: [{ rotate: '-90deg' }] }}
      >
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={resolvedTrack}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <AnimatedSvgCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={resolvedProgress}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          animatedProps={animatedProps}
          fill="none"
        />
      </Svg>
      <View style={styles.ringCenter}>{children}</View>
    </View>
  );
}

export function CountUpNumber({
  value,
  style,
  testID,
}: {
  value: number;
  style?: StyleProp<TextStyle>;
  testID?: string;
}) {
  const reducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (reducedMotion || value <= 0 || typeof requestAnimationFrame !== 'function') {
      setDisplay(value);
      return;
    }
    let rafId = 0;
    const duration = 420;
    const start = Date.now();
    const step = () => {
      const elapsed = Date.now() - start;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(value * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
    };
  }, [reducedMotion, value]);

  return (
    <Text testID={testID} style={style}>
      {display}
    </Text>
  );
}

export function ConfettiBurst({ active }: { active: boolean }) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(0.4);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (!active || reducedMotion) {
      opacity.value = 0;
      return;
    }
    scale.value = 0.4;
    opacity.value = 1;
    scale.value = withSpring(1.18, { damping: 12, stiffness: 220 });
    opacity.value = withTiming(0, { duration: 550 });
  }, [active, opacity, reducedMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  if (!active || reducedMotion) {
    return null;
  }

  return (
    <Animated.View pointerEvents="none" style={[styles.confettiWrap, animatedStyle]}>
      <Svg width={44} height={44} viewBox="0 0 44 44" fill="none">
        <Circle cx="22" cy="4" r="2.5" fill="#C6F432" />
        <Circle cx="38" cy="14" r="2" fill="#2F5BFF" />
        <Circle cx="38" cy="32" r="2.5" fill="#C6F432" />
        <Circle cx="22" cy="40" r="2" fill="#12A150" />
        <Circle cx="6" cy="30" r="2.5" fill="#C6F432" />
        <Circle cx="7" cy="12" r="2" fill="#2F5BFF" />
        <Path d="M22 8L23 11M34 22L31 22M22 36L22 33M10 22L13 22" stroke="#C6F432" strokeWidth="1.8" strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
}

export function StaggeredItem({
  index,
  children,
  style,
}: {
  index: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();
  if (reducedMotion || index > 10) {
    return <View style={style}>{children}</View>;
  }
  return (
    <Animated.View
      entering={FadeInDown.duration(240).delay(Math.min(index, 8) * 35)}
      style={style}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ringContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ringCenter: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confettiWrap: {
    position: 'absolute',
    left: -10,
    top: -10,
    zIndex: 10,
  },
});
