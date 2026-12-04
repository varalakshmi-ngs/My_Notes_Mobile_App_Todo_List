import React, { forwardRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type TextInputProps,
} from 'react-native';
import { AppIcon } from '../../../shared/components/AppIcon';
import {
  FormField,
  type FormFieldRef,
} from '../../../shared/components/FormField';
import { COLORS, SPACING } from '../../../shared/theme/theme';

export interface PasswordFieldProps
  extends Omit<TextInputProps, 'secureTextEntry'> {
  label: string;
  hint?: string;
  error?: string;
  testID?: string;
  toggleTestID?: string;
}

export const PasswordField = forwardRef<FormFieldRef, PasswordFieldProps>(
  ({ label, hint, error, testID, toggleTestID, ...inputProps }, ref) => {
    const [visible, setVisible] = useState(false);

    return (
      <FormField
        ref={ref}
        label={label}
        hint={hint}
        error={error}
        testID={testID}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        {...inputProps}
        rightAdornment={
          <Pressable
            onPress={() => setVisible(prev => !prev)}
            accessibilityRole="button"
            accessibilityLabel={
              visible
                ? `Hide ${label.toLowerCase()}`
                : `Show ${label.toLowerCase()}`
            }
            accessibilityState={{ expanded: visible }}
            hitSlop={6}
            testID={
              toggleTestID ??
              (testID !== undefined ? `${testID}-toggle` : undefined)
            }
            style={({ pressed }) => [
              styles.toggleBtn,
              pressed ? styles.pressed : null,
              Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
            ]}
          >
            <AppIcon
              name={visible ? 'eyeOff' : 'eye'}
              size={18}
              color={COLORS.textSecondary}
            />
            <Text style={styles.toggleText}>{visible ? 'Hide' : 'Show'}</Text>
          </Pressable>
        }
      />
    );
  },
);

const styles = StyleSheet.create({
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    minHeight: 36,
    paddingHorizontal: SPACING.sm,
    borderRadius: 6,
  },
  pressed: {
    opacity: 0.7,
  },
  toggleText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
