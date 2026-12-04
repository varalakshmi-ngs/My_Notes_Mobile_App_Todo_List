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
  AccessibilityInfo,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  COLORS,
  LAYOUT,
  MOTION,
  RADII,
  SHADOWS,
  SPACING,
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
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastShownRef = useRef<{ key: string; at: number } | null>(null);
  const idCounterRef = useRef(0);
  const opacity = useRef(new Animated.Value(0)).current;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then(enabled => {
        if (mounted) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      enabled => setReduceMotion(enabled),
    );
    return () => {
      mounted = false;
      sub?.remove?.();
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
      setToast(null);
      return;
    }
    Animated.timing(opacity, {
      toValue: 0,
      duration: MOTION.fast,
      useNativeDriver: Platform.OS !== 'web',
    }).start(() => {
      setToast(null);
    });
  }, [opacity, reduceMotion]);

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
      setToast({ id, message: trimmed, tone });

      if (reduceMotion) {
        opacity.setValue(1);
      } else {
        opacity.setValue(0);
        Animated.timing(opacity, {
          toValue: 1,
          duration: MOTION.base,
          useNativeDriver: Platform.OS !== 'web',
        }).start();
      }

      timerRef.current = setTimeout(() => {
        hideToast();
      }, durationMs);
    },
    [hideToast, opacity, reduceMotion],
  );

  const value = useMemo(
    () => ({ showToast, hideToast }),
    [hideToast, showToast],
  );

  const isWide = width >= LAYOUT.wideBreakpoint;
  const bottomOffset = insets.bottom + (hasTabBar && !isWide ? 84 : 20);

  const tonePalette =
    toast?.tone === 'error'
      ? {
          bg: COLORS.errorBg,
          border: COLORS.errorBorder,
          text: COLORS.errorText,
          icon: 'alert' as const,
        }
      : toast?.tone === 'success'
      ? {
          bg: COLORS.successBg,
          border: COLORS.successBorder,
          text: COLORS.successText,
          icon: 'check' as const,
        }
      : {
          bg: COLORS.surface,
          border: COLORS.borderStrong,
          text: COLORS.textPrimary,
          icon: 'alert' as const,
        };

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast !== null ? (
        <View
          pointerEvents="box-none"
          style={[styles.host, { bottom: bottomOffset }]}
        >
          <Animated.View
            testID="app-toast"
            accessibilityRole={toast.tone === 'error' ? 'alert' : 'summary'}
            accessibilityLiveRegion="polite"
            style={[
              styles.toast,
              {
                opacity,
                backgroundColor: tonePalette.bg,
                borderColor: tonePalette.border,
              },
            ]}
          >
            <AppIcon
              name={tonePalette.icon}
              size={18}
              color={tonePalette.text}
            />
            <Text
              selectable
              style={[styles.message, { color: tonePalette.text }]}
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
          </Animated.View>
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    paddingVertical: SPACING.sm + 4,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    boxShadow: SHADOWS.raised,
  },
  message: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  dismissBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
