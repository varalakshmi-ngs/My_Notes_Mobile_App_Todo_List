import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { RADII, SPACING, useAppTheme, useReducedMotion } from '../theme/theme';
import { AppIcon, type AppIconName } from './AppIcon';

export interface FormFieldRef {
  focus: () => void;
}

export interface FormFieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string;
  valid?: boolean;
  leadingIcon?: AppIconName;
  rightAdornment?: React.ReactNode;
  testID?: string;
}

export const FormField = forwardRef<FormFieldRef, FormFieldProps>(
  (
    {
      label,
      hint,
      error,
      valid = false,
      leadingIcon,
      rightAdornment,
      testID,
      style,
      onFocus,
      onBlur,
      ...inputProps
    },
    ref,
  ) => {
    const { colors, typography, isDark } = useAppTheme();
    const reducedMotion = useReducedMotion();
    const [focused, setFocused] = useState(false);
    const innerRef = useRef<{ focus?: () => void } | null>(null);
    const shakeX = useSharedValue(0);
    const prevErrorRef = useRef(false);

    useImperativeHandle(ref, () => ({
      focus: () => {
        innerRef.current?.focus?.();
      },
    }));

    const hasError = error !== undefined && error.length > 0;

    useEffect(() => {
      if (hasError && !prevErrorRef.current && !reducedMotion) {
        shakeX.value = withSequence(
          withTiming(-6, { duration: 40 }),
          withTiming(6, { duration: 40 }),
          withTiming(-4, { duration: 40 }),
          withTiming(4, { duration: 40 }),
          withTiming(0, { duration: 40 }),
        );
      }
      prevErrorRef.current = hasError;
    }, [hasError, reducedMotion, shakeX]);

    const shakeStyle = useAnimatedStyle(() => ({
      transform: [{ translateX: shakeX.value }],
    }));

    const focusShadowStyle =
      Platform.OS === 'web' && focused && !hasError
        ? ({ boxShadow: `0 0 0 3px ${colors.primarySoft}` } as object)
        : null;

    return (
      <Animated.View style={[styles.wrapper, shakeStyle]}>
        <Text style={[typography.label, { color: colors.textPrimary }]}>
          {label}
        </Text>
        <View
          style={[
            styles.inputRow,
            {
              backgroundColor: isDark ? colors.surfaceElevated : colors.surface,
              borderColor: hasError
                ? colors.errorSolid
                : focused
                  ? colors.primary
                  : colors.inputBorder,
              borderWidth: focused || hasError ? 2 : 1.5,
            },
            focusShadowStyle,
          ]}
        >
          {leadingIcon !== undefined ? (
            <View style={styles.leadingIcon}>
              <AppIcon
                name={leadingIcon}
                size={18}
                color={
                  hasError
                    ? colors.errorSolid
                    : focused
                      ? colors.primary
                      : colors.textTertiary
                }
              />
            </View>
          ) : null}
          <TextInput
            ref={innerRef as never}
            {...inputProps}
            testID={testID}
            accessibilityLabel={inputProps.accessibilityLabel ?? label}
            placeholderTextColor={colors.textTertiary}
            onFocus={event => {
              setFocused(true);
              onFocus?.(event);
            }}
            onBlur={event => {
              setFocused(false);
              onBlur?.(event);
            }}
            style={[
              styles.input,
              typography.body,
              { color: colors.textPrimary },
              leadingIcon !== undefined ? styles.inputWithLeading : null,
              inputProps.multiline ? styles.multilineInput : null,
              Platform.OS === 'web'
                ? ({ outlineStyle: 'none' } as object)
                : null,
              style,
            ]}
          />
          {valid && !hasError && rightAdornment === undefined ? (
            <View style={styles.rightAdornment}>
              <AppIcon
                name="checkCircle"
                size={18}
                color={colors.successSolid}
                filled
              />
            </View>
          ) : null}
          {rightAdornment !== undefined ? (
            <View style={styles.rightAdornment}>{rightAdornment}</View>
          ) : null}
        </View>
        {hasError ? (
          <View style={styles.errorRow}>
            <AppIcon name="alert" size={14} color={colors.errorText} />
            <Text
              accessibilityLiveRegion="polite"
              style={[typography.caption, { color: colors.errorText, flex: 1 }]}
              testID={testID !== undefined ? `${testID}-error` : undefined}
            >
              {error}
            </Text>
          </View>
        ) : hint !== undefined ? (
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {hint}
          </Text>
        ) : null}
      </Animated.View>
    );
  },
);

FormField.displayName = 'FormField';

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  inputRow: {
    minHeight: 56,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    gap: SPACING.sm,
  },
  leadingIcon: {
    width: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 52,
    paddingVertical: SPACING.sm,
  },
  inputWithLeading: {
    paddingLeft: 2,
  },
  multilineInput: {
    minHeight: 108,
    textAlignVertical: 'top',
    paddingTop: SPACING.md,
  },
  rightAdornment: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
