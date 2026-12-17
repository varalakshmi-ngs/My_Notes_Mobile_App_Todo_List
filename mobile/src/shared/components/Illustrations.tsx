import React, { useEffect, useId } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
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
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { useAppTheme, useReducedMotion } from '../theme/theme';

function FloatingContainer({
  children,
  amplitude = 6,
  duration = 2800,
}: {
  children: React.ReactNode;
  amplitude?: number;
  duration?: number;
}) {
  const reducedMotion = useReducedMotion();
  const translateY = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      translateY.value = 0;
      return;
    }
    translateY.value = withRepeat(
      withSequence(
        withTiming(-amplitude, { duration, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
  }, [amplitude, duration, reducedMotion, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={animatedStyle}>{children}</Animated.View>;
}

export type AuthHeroVariant = 'signin' | 'register' | 'forgot' | 'reset';

export function AuthHeroIllustration({
  variant = 'signin',
  width = 300,
  height = 196,
}: {
  variant?: AuthHeroVariant;
  width?: number;
  height?: number;
}) {
  const reducedMotion = useReducedMotion();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const regCardGradId = `regCardGrad_${uid}`;
  const signCardFrontId = `signCardFront_${uid}`;

  return (
    <FloatingContainer amplitude={6} duration={3000}>
      <Animated.View
        key={variant}
        entering={reducedMotion ? undefined : FadeIn.duration(240)}
        style={styles.center}
      >
        {variant === 'forgot' ? (
          <Svg width={width} height={height} viewBox="0 0 280 180" fill="none">
            <Circle cx="140" cy="90" r="68" fill="#5B7BFF" fillOpacity="0.22" />
            <Circle cx="140" cy="90" r="50" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="1.5" strokeDasharray="5 5" />
            {/* Lock body */}
            <Rect x="104" y="76" width="72" height="58" rx="18" fill="#FFFFFF" fillOpacity="0.96" />
            <Path
              d="M120 76V62C120 50.954 128.954 42 140 42C151.046 42 160 50.954 160 62V76"
              stroke="#C6F432"
              strokeWidth="7"
              strokeLinecap="round"
            />
            <Circle cx="140" cy="102" r="8" fill="#2F5BFF" />
            <Rect x="137" y="106" width="6" height="12" rx="3" fill="#2F5BFF" />
            {/* Floating key badge */}
            <Circle cx="196" cy="56" r="20" fill="#0B1020" fillOpacity="0.38" stroke="#FFFFFF" strokeOpacity="0.3" strokeWidth="1.5" />
            <Circle cx="191" cy="56" r="5.5" stroke="#C6F432" strokeWidth="2.4" />
            <Path d="M196.5 56H207M204 56V60" stroke="#C6F432" strokeWidth="2.4" strokeLinecap="round" />
            <Path d="M68 58L70.5 64.5L77 67L70.5 69.5L68 76L65.5 69.5L59 67L65.5 64.5L68 58Z" fill="#C6F432" />
          </Svg>
        ) : variant === 'reset' ? (
          <Svg width={width} height={height} viewBox="0 0 280 180" fill="none">
            <Circle cx="140" cy="90" r="68" fill="#5B7BFF" fillOpacity="0.22" />
            <Circle cx="140" cy="90" r="52" stroke="#C6F432" strokeOpacity="0.30" strokeWidth="1.5" />
            <Path
              d="M140 36L184 54V92C184 118 165 138 140 148C115 138 96 118 96 92V54L140 36Z"
              fill="#FFFFFF"
              fillOpacity="0.96"
            />
            <Circle cx="140" cy="90" r="22" fill="#2F5BFF" />
            <Path d="M130 90L137 97L151 82" stroke="#C6F432" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
            <Path d="M74 54L76.5 60.5L83 63L76.5 65.5L74 72L71.5 65.5L65 63L71.5 60.5L74 54Z" fill="#C6F432" />
            <Circle cx="206" cy="120" r="4" fill="#FFFFFF" fillOpacity="0.7" />
          </Svg>
        ) : variant === 'register' ? (
          <Svg width={width} height={height} viewBox="0 0 280 180" fill="none">
            <Defs>
              <LinearGradient id={regCardGradId} x1="0" y1="0" x2="200" y2="140" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.98" />
                <Stop offset="1" stopColor="#EEF3FF" stopOpacity="0.95" />
              </LinearGradient>
            </Defs>
            <Circle cx="140" cy="92" r="72" fill="#5B7BFF" fillOpacity="0.24" />
            <Rect
              x="56"
              y="26"
              width="168"
              height="68"
              rx="18"
              fill="#FFFFFF"
              fillOpacity="0.18"
              stroke="#FFFFFF"
              strokeOpacity="0.28"
              strokeWidth="1.5"
              transform="rotate(-5 56 26)"
            />
            <Rect x="42" y="56" width="194" height="92" rx="22" fill={`url(#${regCardGradId})`} />
            <Circle cx="72" cy="84" r="12" fill="#2F5BFF" />
            <Path d="M67 84L70.5 87.5L77.5 80.5" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            <Rect x="94" y="79" width="106" height="9" rx="4.5" fill="#0B1020" fillOpacity="0.86" />
            <Circle cx="72" cy="118" r="12" stroke="#CBD2E6" strokeWidth="2.4" />
            <Rect x="94" y="113" width="84" height="9" rx="4.5" fill="#596079" fillOpacity="0.38" />
            <Rect x="188" y="112" width="32" height="11" rx="5.5" fill="#C6F432" />
            {/* Sparkle badge */}
            <Circle cx="224" cy="48" r="21" fill="#C6F432" />
            <Path d="M224 36L226.8 45.2L236 48L226.8 50.8L224 60L221.2 50.8L212 48L221.2 45.2L224 36Z" fill="#0B1020" />
          </Svg>
        ) : (
          /* Sign In hero: layered card stack + lime progress bar + bell with 2 ripple rings + Today calendar chip */
          <Svg width={width} height={height} viewBox="0 0 300 196" fill="none">
            <Defs>
              <LinearGradient id={signCardFrontId} x1="0" y1="0" x2="220" y2="140" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.99" />
                <Stop offset="1" stopColor="#EEF3FF" stopOpacity="0.96" />
              </LinearGradient>
            </Defs>

            {/* Ambient glow */}
            <Circle cx="146" cy="100" r="82" fill="#5B7BFF" fillOpacity="0.24" />

            {/* Back tilted card */}
            <Rect
              x="54"
              y="26"
              width="178"
              height="74"
              rx="20"
              fill="#FFFFFF"
              fillOpacity="0.18"
              stroke="#FFFFFF"
              strokeOpacity="0.28"
              strokeWidth="1.5"
              transform="rotate(-5 54 26)"
            />
            <Circle cx="78" cy="52" r="9" fill="#C6F432" fillOpacity="0.92" />
            <Rect x="98" y="47" width="86" height="7" rx="3.5" fill="#FFFFFF" fillOpacity="0.58" />

            {/* Front layered card with 1 checked row, 1 unchecked row, and lime progress bar */}
            <Rect x="36" y="60" width="212" height="104" rx="22" fill={`url(#${signCardFrontId})`} />
            {/* Row 1: checked */}
            <Circle cx="66" cy="90" r="12" fill="#2F5BFF" />
            <Path d="M61 90L64.5 93.5L71.5 86.5" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <Rect x="88" y="84" width="112" height="9" rx="4.5" fill="#0B1020" fillOpacity="0.86" />
            {/* Row 2: unchecked */}
            <Circle cx="66" cy="122" r="12" stroke="#CBD2E6" strokeWidth="2.4" />
            <Rect x="88" y="117" width="86" height="8" rx="4" fill="#596079" fillOpacity="0.35" />
            {/* Lime progress bar */}
            <Rect x="54" y="146" width="176" height="6" rx="3" fill="#EAEEF8" />
            <Rect x="54" y="146" width="112" height="6" rx="3" fill="#C6F432" />

            {/* Bell badge with 2 ripple rings */}
            <Circle cx="244" cy="52" r="34" stroke="#FFFFFF" strokeOpacity="0.16" strokeWidth="1.5" />
            <Circle cx="244" cy="52" r="26" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="1.5" />
            <Circle cx="244" cy="52" r="19" fill="#0B1020" fillOpacity="0.45" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="1.5" />
            <Path
              d="M244 43.5C240.7 43.5 238 46.2 238 49.5V53.5L236 56.5H252L250 53.5V49.5C250 46.2 247.3 43.5 244 43.5Z"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <Circle cx="251" cy="44" r="4.5" fill="#C6F432" />

            {/* Floating Today calendar chip */}
            <Rect x="18" y="138" width="66" height="30" rx="12" fill="#0B1020" fillOpacity="0.82" stroke="#FFFFFF" strokeOpacity="0.24" strokeWidth="1.2" />
            <Circle cx="32" cy="153" r="4" fill="#C6F432" />
            <SvgText x="42" y="157" fill="#FFFFFF" fontSize="11" fontWeight="700">
              Today
            </SvgText>

            {/* Lime check badge & sparkles */}
            <Circle cx="256" cy="144" r="14" fill="#C6F432" />
            <Path d="M250.5 144L254 147.5L261.5 140" stroke="#0B1020" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <Path d="M28 42L30.5 48.5L37 51L30.5 53.5L28 60L25.5 53.5L19 51L25.5 48.5L28 42Z" fill="#C6F432" />
            <Circle cx="188" cy="30" r="3" fill="#FFFFFF" fillOpacity="0.7" />
          </Svg>
        )}
      </Animated.View>
    </FloatingContainer>
  );
}

export function AllDoneIllustration({ size = 84 }: { size?: number }) {
  return (
    <FloatingContainer amplitude={4} duration={2600}>
      <Svg width={size} height={size} viewBox="0 0 96 96" fill="none">
        <Circle cx="48" cy="48" r="40" fill="#C6F432" fillOpacity="0.24" />
        <Circle cx="48" cy="48" r="30" fill="#C6F432" />
        <Path
          d="M35 49L44 58L62 39"
          stroke="#0B1020"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d="M78 18L80 23L85 25L80 27L78 32L76 27L71 25L76 23L78 18Z"
          fill="#C6F432"
        />
        <Circle cx="18" cy="24" r="3.5" fill="#FFFFFF" fillOpacity="0.85" />
        <Circle cx="80" cy="72" r="3" fill="#FFFFFF" fillOpacity="0.7" />
      </Svg>
    </FloatingContainer>
  );
}

export function EmptyTasksIllustration() {
  const { colors, isDark } = useAppTheme();
  const cardBg = isDark ? '#1B2036' : '#FFFFFF';
  const track = isDark ? '#2A3150' : '#E3E7F3';

  return (
    <FloatingContainer amplitude={4} duration={3200}>
      <Svg width={140} height={116} viewBox="0 0 140 116" fill="none">
        <Circle cx="70" cy="58" r="48" fill={colors.primarySoft} />
        <Rect x="28" y="24" width="84" height="32" rx="12" fill={cardBg} stroke={track} strokeWidth="1.5" />
        <Circle cx="44" cy="40" r="7" fill={colors.primary} />
        <Path d="M40.5 40L43 42.5L47.5 37.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <Rect x="58" y="36" width="42" height="5" rx="2.5" fill={track} />
        <Rect x="22" y="56" width="96" height="36" rx="13" fill={cardBg} stroke={colors.primarySoftBorder} strokeWidth="1.5" />
        <Circle cx="40" cy="74" r="7.5" stroke={colors.primary} strokeWidth="2" />
        <Rect x="55" y="69" width="48" height="5.5" rx="2.75" fill={colors.primarySoftBorder} />
        <Rect x="55" y="79" width="30" height="4" rx="2" fill={track} />
        <Circle cx="114" cy="28" r="5" fill={colors.lime} />
      </Svg>
    </FloatingContainer>
  );
}

export function EmptyRemindersIllustration() {
  const { colors, isDark } = useAppTheme();
  const bellFill = isDark ? '#1B2036' : '#FFFFFF';

  return (
    <FloatingContainer amplitude={4} duration={3000}>
      <Svg width={140} height={116} viewBox="0 0 140 116" fill="none">
        <Circle cx="70" cy="58" r="48" fill={colors.primarySoft} />
        <Circle cx="70" cy="58" r="32" fill={bellFill} stroke={colors.primarySoftBorder} strokeWidth="1.5" />
        <Path
          d="M70 40C63.4 40 58 45.4 58 52V60.5L54.5 66H85.5L82 60.5V52C82 45.4 76.6 40 70 40Z"
          stroke={colors.primary}
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <Path d="M66 69C66.8 71.2 68.3 72.5 70 72.5C71.7 72.5 73.2 71.2 74 69" stroke={colors.primary} strokeWidth="3" strokeLinecap="round" />
        <Circle cx="86" cy="40" r="7" fill={colors.lime} />
        <Path d="M40 36L41.8 40.2L46 42L41.8 43.8L40 48L38.2 43.8L34 42L38.2 40.2L40 36Z" fill={colors.primary} fillOpacity="0.65" />
      </Svg>
    </FloatingContainer>
  );
}

export function EmptyNotificationsIllustration() {
  const { colors, isDark } = useAppTheme();
  const cardBg = isDark ? '#1B2036' : '#FFFFFF';

  return (
    <FloatingContainer amplitude={4} duration={3100}>
      <Svg width={140} height={116} viewBox="0 0 140 116" fill="none">
        <Circle cx="70" cy="58" r="48" fill={colors.primarySoft} />
        <Rect x="32" y="32" width="76" height="52" rx="16" fill={cardBg} stroke={colors.primarySoftBorder} strokeWidth="1.5" />
        <Path d="M40 44L70 64L100 44" stroke={colors.primary} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <Circle cx="104" cy="34" r="8" fill={colors.lime} />
        <Path d="M100.8 34L103 36.2L107.2 32" stroke="#0B1020" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </FloatingContainer>
  );
}

export function EmptyHomeTodayIllustration() {
  const { colors, isDark } = useAppTheme();
  const cardBg = isDark ? '#1B2036' : '#FFFFFF';

  return (
    <FloatingContainer amplitude={4} duration={2900}>
      <Svg width={140} height={112} viewBox="0 0 140 112" fill="none">
        <Circle cx="70" cy="56" r="46" fill={colors.primarySoft} />
        <Circle cx="70" cy="56" r="30" fill={cardBg} stroke={colors.primarySoftBorder} strokeWidth="1.5" />
        <Circle cx="70" cy="56" r="14" fill={colors.lime} />
        <Path
          d="M70 28V33M70 79V84M42 56H47M93 56H98M50.2 36.2L53.8 39.8M86.2 72.2L89.8 75.8M89.8 36.2L86.2 39.8M53.8 72.2L50.2 75.8"
          stroke={colors.primary}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </Svg>
    </FloatingContainer>
  );
}

export function EmptyDevicesIllustration() {
  const { colors, isDark } = useAppTheme();
  const cardBg = isDark ? '#1B2036' : '#FFFFFF';

  return (
    <FloatingContainer amplitude={4} duration={3000}>
      <Svg width={140} height={112} viewBox="0 0 140 112" fill="none">
        <Circle cx="70" cy="56" r="46" fill={colors.primarySoft} />
        <Rect x="48" y="24" width="44" height="68" rx="12" fill={cardBg} stroke={colors.primary} strokeWidth="2.5" />
        <Rect x="62" y="31" width="16" height="3.5" rx="1.75" fill={colors.primarySoftBorder} />
        <Circle cx="70" cy="56" r="10" fill={colors.lime} />
        <Path d="M66 56L69 59L75 53" stroke="#0B1020" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </FloatingContainer>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
