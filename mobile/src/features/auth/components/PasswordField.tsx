import React, { forwardRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  type TextInputProps,
} from 'react-native';
import { AppIcon } from '../../../shared/components/AppIcon';
import {
  FormField,
  type FormFieldRef,
} from '../../../shared/components/FormField';
import { RADII, useAppTheme } from '../../../shared/theme/theme';

export interface PasswordFieldProps
  extends Omit<TextInputProps, 'secureTextEntry'> {
  label: string;
  hint?: string;
  error?: string;
  valid?: boolean;
  testID?: string;
  toggleTestID?: string;
}

export const PasswordField = forwardRef<FormFieldRef, PasswordFieldProps>(
  ({ label, hint, error, valid, testID, toggleTestID, ...inputProps }, ref) => {
    const [visible, setVisible] = useState(false);
    const { colors } = useAppTheme();

    return (
      <FormField
        ref={ref}
        label={label}
        hint={hint}
        error={error}
        valid={valid}
        leadingIcon="lock"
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
              pressed ? { opacity: 0.7 } : null,
              Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
            ]}
          >
            <AppIcon
              name={visible ? 'eyeOff' : 'eye'}
              size={18}
              color={colors.textSecondary}
            />
          </Pressable>
        }
      />
    );
  },
);

const styles = StyleSheet.create({
  toggleBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.sm,
  },
});
