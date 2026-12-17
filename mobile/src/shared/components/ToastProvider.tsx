import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  LAYOUT,
  MOTION,
  RADII,
  SPACING,
  useAppTheme,
  useReducedMotion,
} from '../theme/theme';
import { AppIcon } from './AppIcon';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  durationMs?: number;
}

interface ActiveToast {
  id: number;
  message: string;
  tone: ToastTone;
  durationMs: number;
}

interface ToastContextValue {
  showToast: (options: ToastOptions) => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({
  children,
  hasTabBar = false,
}: {
  children: React.ReactNode;
  hasTabBar?: boolean;
}) {
  const { colors, typography, raisedElevation } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastShownRef = useRef<{ key: string; at: number } | null>(null);
  const idCounterRef = useRef(0);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(18)).current;
  const progress = useRef(new Animated.Value(1)).current;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const hideToast = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (reduceMotion) {
      opacity.setValue(0);
      translateY.setValue(18);
      setToast(null);
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: MOTION.fast,
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(translateY, {
        toValue: 18,
        duration: MOTION.fast,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start(() => {
      setToast(null);
    });
  }, [opacity, reduceMotion, translateY]);

  const showToast = useCallback(
    ({ message, tone = 'info', durationMs = 3600 }: ToastOptions) => {
      const trimmed = message.trim();
      if (trimmed.length === 0) {
        return;
      }
      const dedupeKey = `${tone}:${trimmed}`;
      const now = Date.now();
      if (
        lastShownRef.current !== null &&
        lastShownRef.current.key === dedupeKey &&
        now - lastShownRef.current.at < 2000
      ) {
        return;
      }
      lastShownRef.current = { key: dedupeKey, at: now };

      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }

      const id = ++idCounterRef.current;
      setToast({ id, message: trimmed, tone, durationMs });

      if (reduceMotion) {
        opacity.setValue(1);
        translateY.setValue(0);
        progress.setValue(0);
      } else {
        opacity.setValue(0);
        translateY.setValue(18);
        progress.setValue(1);
        Animated.parallel([
          Animated.timing(opacity, {
            toValue: 1,
            duration: MOTION.base,
            useNativeDriver: Platform.OS !== 'web',
          }),
          Animated.spring(translateY, {
            toValue: 0,
            damping: 20,
            stiffness: 280,
            useNativeDriver: Platform.OS !== 'web',
          }),
          Animated.timing(progress, {
            toValue: 0,
            duration: durationMs,
            useNativeDriver: false,
          }),
        ]).start();
      }

      timerRef.current = setTimeout(() => {
        hideToast();
      }, durationMs);
    },
    [hideToast, opacity, progress, reduceMotion, translateY],
  );

  const value = useMemo(
    () => ({ showToast, hideToast }),
    [hideToast, showToast],
  );

  const dismissSwipe = useMemo(
    () =>
      Gesture.Pan()
        .onEnd(event => {
          if (event.translationY > 18 || Math.abs(event.translationX) > 48) {
            hideToast();
          }
        }),
    [hideToast],
  );

  const isWide = width >= LAYOUT.wideBreakpoint;
  const bottomOffset = insets.bottom + (hasTabBar && !isWide ? 84 : 20);

  const tonePalette =
    toast?.tone === 'error'
      ? {
          bg: colors.errorBg,
          border: colors.errorBorder,
          text: colors.errorText,
          bar: colors.errorSolid,
          icon: 'alert' as const,
        }
      : toast?.tone === 'success'
        ? {
            bg: colors.successBg,
            border: colors.successBorder,
            text: colors.successText,
            bar: colors.successSolid,
            icon: 'checkCircle' as const,
          }
        : {
            bg: colors.surface,
            border: colors.border,
            text: colors.textPrimary,
            bar: colors.primary,
            icon: 'info' as const,
          };

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast !== null ? (
        <View
          pointerEvents="box-none"
          style={[styles.host, { bottom: bottomOffset }]}
        >
          <GestureDetector gesture={dismissSwipe}>
            <Animated.View
              testID="app-toast"
              accessibilityRole={toast.tone === 'error' ? 'alert' : 'summary'}
              accessibilityLiveRegion="polite"
              style={[
                styles.toast,
                raisedElevation,
                {
                  opacity,
                  transform: [{ translateY }],
                  backgroundColor: tonePalette.bg,
                  borderColor: tonePalette.border,
                },
              ]}
            >
              <View style={styles.toastRow}>
                <AppIcon
                  name={tonePalette.icon}
                  size={18}
                  color={tonePalette.text}
                />
                <Text
                  selectable
                  style={[
                    typography.label,
                    styles.message,
                    { color: tonePalette.text },
                  ]}
                  testID="app-toast-message"
                >
                  {toast.message}
                </Text>
                <Pressable
                  onPress={hideToast}
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss notification"
                  hitSlop={8}
                  style={styles.dismissBtn}
                  testID="app-toast-dismiss"
                >
                  <AppIcon name="close" size={16} color={tonePalette.text} />
                </Pressable>
              </View>
              <Animated.View
                style={[
                  styles.progressTrack,
                  {
                    backgroundColor: tonePalette.bar,
                    width: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0%', '100%'],
                    }),
                  },
                ]}
              />
            </Animated.View>
          </GestureDetector>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

const FALLBACK_TOAST: ToastContextValue = {
  showToast: () => undefined,
  hideToast: () => undefined,
};

export function useToast(): ToastContextValue {
  return useContext(ToastContext) ?? FALLBACK_TOAST;
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    alignItems: 'center',
    zIndex: 999,
  },
  toast: {
    width: '100%',
    maxWidth: 480,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
  },
  toastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    paddingVertical: SPACING.smd,
    paddingHorizontal: SPACING.md,
  },
  message: {
    flex: 1,
    fontWeight: '600',
  },
  dismissBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 3,
    opacity: 0.75,
  },
});
