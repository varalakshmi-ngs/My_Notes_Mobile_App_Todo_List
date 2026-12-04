import React, { useEffect, useRef, useState } from 'react';
import { Controller, useForm, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../../app/AppNavigator';
import { AuthBrandHeader } from '../components/AuthBrandHeader';
import { ErrorState } from '../../../shared/components/ErrorState';
import {
  FormField,
  type FormFieldRef,
} from '../../../shared/components/FormField';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../../shared/components/ScreenLayout';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../../../shared/theme/theme';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { useAuth } from '../hooks/useAuth';
import {
  forgotPasswordFormSchema,
  type ForgotPasswordFormValues,
} from '../validators/authSchemas';

export type ForgotPasswordScreenProps = NativeStackScreenProps<
  AuthStackParamList,
  'ForgotPassword'
>;

export function ForgotPasswordScreen({
  navigation,
}: ForgotPasswordScreenProps) {
  const { forgotPassword } = useAuth();
  const [ackMessage, setAckMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const emailRef = useRef<FormFieldRef | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordFormSchema),
    defaultValues: { email: '' },
  });

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const onInvalid = (fieldErrors: FieldErrors<ForgotPasswordFormValues>) => {
    if (fieldErrors.email !== undefined) {
      emailRef.current?.focus();
    }
  };

  const onSubmit = async (values: ForgotPasswordFormValues) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitError(null);
    setAckMessage(null);

    const res = await forgotPassword(
      values.email.trim().toLowerCase(),
      controller.signal,
    );
    if (controller.signal.aborted) {
      return;
    }

    if (!res.ok) {
      setSubmitError(mapApiErrorToSafeMessage(res, 'auth_recovery'));
      return;
    }

    setAckMessage(
      'If an account exists for that email, recovery instructions have been sent.',
    );
  };

  return (
    <ScreenLayout variant="auth" testID="forgot-password-screen">
      <AuthBrandHeader
        title="Forgot Password"
        subtitle="Enter your email address to request a one-time recovery token."
      />

      {submitError !== null ? (
        <ErrorState
          title="Couldn’t send recovery instructions"
          message={submitError}
          testID="forgot-error"
        />
      ) : null}

      {ackMessage !== null ? (
        <View
          style={styles.successBox}
          accessibilityRole="summary"
          accessibilityLiveRegion="polite"
          testID="forgot-success"
        >
          <Text style={styles.successText}>{ackMessage}</Text>
        </View>
      ) : null}

      <View style={styles.form}>
        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormField
              ref={emailRef}
              label="Email"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              autoComplete="email"
              returnKeyType="done"
              onSubmitEditing={() => {
                handleSubmit(onSubmit, onInvalid)().catch(() => undefined);
              }}
              placeholder="name@example.com…"
              error={errors.email?.message}
              testID="forgot-email-input"
            />
          )}
        />

        <PrimaryButton
          label={isSubmitting ? 'Sending…' : 'Send Recovery Instructions'}
          loading={isSubmitting}
          disabled={isSubmitting}
          onPress={() => {
            handleSubmit(onSubmit, onInvalid)().catch(() => undefined);
          }}
          testID="forgot-submit-btn"
        />

        <PrimaryButton
          label="Already Have a Recovery Token?"
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => navigation.navigate('ResetPassword')}
          testID="forgot-goto-reset-btn"
        />

        <View style={styles.footerLinks}>
          <PrimaryButton
            label="Back to Sign In"
            variant="ghost"
            size="sm"
            disabled={isSubmitting}
            onPress={() => navigation.navigate('SignIn')}
            testID="forgot-back-signin-btn"
          />
        </View>
      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  successBox: {
    backgroundColor: COLORS.successBg,
    borderColor: COLORS.successBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
  },
  successText: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.successText,
    fontWeight: '500',
  },
  form: {
    gap: SPACING.md,
  },
  footerLinks: {
    alignItems: 'center',
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.divider,
  },
});
