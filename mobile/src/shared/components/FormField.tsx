import React, {
  forwardRef,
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
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '../theme/theme';

export interface FormFieldRef {
  focus: () => void;
}

export interface FormFieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string;
  rightAdornment?: React.ReactNode;
  testID?: string;
}

export const FormField = forwardRef<FormFieldRef, FormFieldProps>(
  (
    {
      label,
      hint,
      error,
      rightAdornment,
      testID,
      style,
      onFocus,
      onBlur,
      ...inputProps
    },
    ref,
  ) => {
    const [focused, setFocused] = useState(false);
    const innerRef = useRef<{ focus?: () => void } | null>(null);
    useImperativeHandle(ref, () => ({
      focus: () => {
        innerRef.current?.focus?.();
      },
    }));
    const hasError = error !== undefined && error.length > 0;

    return (
      <View style={styles.wrapper}>
        <Text style={styles.label}>{label}</Text>
        <View
          style={[
            styles.inputRow,
            focused ? styles.inputFocused : null,
            hasError ? styles.inputError : null,
          ]}
        >
          <TextInput
            ref={innerRef as never}
            {...inputProps}
            testID={testID}
            accessibilityLabel={inputProps.accessibilityLabel ?? label}
            placeholderTextColor={COLORS.textMuted}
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
              inputProps.multiline ? styles.multilineInput : null,
              Platform.OS === 'web'
                ? ({ outlineStyle: 'none' } as object)
                : null,
              style,
            ]}
          />
          {rightAdornment !== undefined ? (
            <View style={styles.adornment}>{rightAdornment}</View>
          ) : null}
        </View>
        {hint !== undefined && hint.length > 0 && !hasError ? (
          <Text style={styles.hintText}>{hint}</Text>
        ) : null}
        {hasError ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID={testID !== undefined ? `${testID}-error` : undefined}
            style={styles.errorText}
          >
            {error}
          </Text>
        ) : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  wrapper: {
    gap: SPACING.xs + 2,
  },
  label: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
  },
  inputRow: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.borderStrong,
    borderWidth: 1,
    borderRadius: RADII.sm,
    borderCurve: 'continuous',
  },
  inputFocused: {
    borderColor: COLORS.primary,
    borderWidth: 1.5,
  },
  inputError: {
    borderColor: COLORS.errorSolid,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    paddingHorizontal: SPACING.md - 2,
    paddingVertical: SPACING.sm + 2,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  multilineInput: {
    minHeight: 92,
    textAlignVertical: 'top',
  },
  adornment: {
    paddingRight: SPACING.xs,
    justifyContent: 'center',
  },
  hintText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: COLORS.errorText,
    fontWeight: '500',
  },
});
