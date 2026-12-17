import React, { useEffect, useId, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { useAppTheme, useReducedMotion } from '../theme/theme';

export interface GradientHeroBackgroundProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  variant?: 'hero' | 'button' | 'subtle' | 'ink';
  animateBlobs?: boolean;
}

export function GradientHeroBackground({
  children,
  style,
  variant = 'hero',
  animateBlobs = false,
}: GradientHeroBackgroundProps) {
  const { colors, isDark } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `heroGrad_${variant}_${isDark ? 'd' : 'l'}_${uid}`;
  const blob1Id = `blob1_${variant}_${isDark ? 'd' : 'l'}_${uid}`;
  const blob2Id = `blob2_${variant}_${isDark ? 'd' : 'l'}_${uid}`;
  const blob3Id = `blob3_${variant}_${isDark ? 'd' : 'l'}_${uid}`;

  const driftX = useSharedValue(0);
  const driftY = useSharedValue(0);

  useEffect(() => {
    if (!animateBlobs || reducedMotion || variant === 'button') {
      driftX.value = 0;
      driftY.value = 0;
      return;
    }
    driftX.value = withRepeat(
      withSequence(
        withTiming(10, { duration: 10000, easing: Easing.inOut(Easing.sin) }),
        withTiming(-8, { duration: 10000, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
    driftY.value = withRepeat(
      withSequence(
        withTiming(-8, { duration: 9000, easing: Easing.inOut(Easing.sin) }),
        withTiming(8, { duration: 9000, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
  }, [animateBlobs, driftX, driftY, reducedMotion, variant]);

  const blobLayerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: driftX.value }, { translateY: driftY.value }],
  }));

  const startColor =
    variant === 'ink' ? colors.inkCardStart : colors.gradientStart;
  const endColor = variant === 'ink' ? colors.inkCardEnd : colors.gradientEnd;

  return (
    <View style={[styles.container, style]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 400 300"
          preserveAspectRatio="xMidYMid slice"
        >
          <Defs>
            <LinearGradient
              id={gradId}
              x1="0"
              y1="0"
              x2="400"
              y2="300"
              gradientUnits="userSpaceOnUse"
            >
              <Stop offset="0" stopColor={startColor} />
              <Stop offset="1" stopColor={endColor} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="300" fill={`url(#${gradId})`} />
        </Svg>

        {variant !== 'button' ? (
          <Animated.View style={[StyleSheet.absoluteFill, blobLayerStyle]}>
            <Svg
              width="100%"
              height="100%"
              viewBox="0 0 400 300"
              preserveAspectRatio="xMidYMid slice"
            >
              <Defs>
                <RadialGradient id={blob1Id} cx="50%" cy="50%" r="50%">
                  <Stop
                    offset="0"
                    stopColor={colors.blobCobalt}
                    stopOpacity={variant === 'ink' ? '0.22' : '0.40'}
                  />
                  <Stop offset="1" stopColor={colors.blobCobalt} stopOpacity="0" />
                </RadialGradient>
                <RadialGradient id={blob2Id} cx="50%" cy="50%" r="50%">
                  <Stop
                    offset="0"
                    stopColor={colors.blobViolet}
                    stopOpacity={variant === 'ink' ? '0.18' : '0.35'}
                  />
                  <Stop offset="1" stopColor={colors.blobViolet} stopOpacity="0" />
                </RadialGradient>
                <RadialGradient id={blob3Id} cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor={colors.lime} stopOpacity="0.10" />
                  <Stop offset="1" stopColor={colors.lime} stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Circle cx="65" cy="48" r="150" fill={`url(#${blob1Id})`} />
              <Circle cx="335" cy="75" r="135" fill={`url(#${blob2Id})`} />
              <Circle cx="340" cy="255" r="120" fill={`url(#${blob3Id})`} />
            </Svg>
          </Animated.View>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    position: 'relative',
  },
});
