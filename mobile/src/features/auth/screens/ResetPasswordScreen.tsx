import React, { useEffect, useRef, useState } from 'react';
import { Controller, useForm, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../../app/AppNavigator';
import { AuthShell } from '../components/AuthShell';
import { ErrorState } from '../../../shared/components/ErrorState';
import {
  FormField,
  type FormFieldRef,
} from '../../../shared/components/FormField';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { useToast } from '../../../shared/components/ToastProvider';
import { SPACING } from '../../../shared/theme/theme';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { PasswordField } from '../components/PasswordField';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter';
import { useAuth } from '../hooks/useAuth';
import {
  resetPasswordFormSchema,
  type ResetPasswordFormValues,
} from '../validators/authSchemas';

export type ResetPasswordScreenProps = NativeStackScreenProps<
  AuthStackParamList,
  'ResetPassword'
>;

export function ResetPasswordScreen({ navigation }: ResetPasswordScreenProps) {
  const { resetPassword } = useAuth();
  const { showToast } = useToast();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const tokenRef = useRef<FormFieldRef | null>(null);
  const passwordRef = useRef<FormFieldRef | null>(null);
  const confirmPasswordRef = useRef<FormFieldRef | null>(null);

  const {
    control,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: { token: '', newPassword: '', confirmNewPassword: '' },
  });

  const watchedNewPassword = watch('newPassword');
  const watchedConfirmNewPassword = watch('confirmNewPassword');

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      reset({ token: '', newPassword: '', confirmNewPassword: '' });
    };
  }, [reset]);

  const onInvalid = (fieldErrors: FieldErrors<ResetPasswordFormValues>) => {
    if (fieldErrors.token !== undefined) {
      tokenRef.current?.focus();
    } else if (fieldErrors.newPassword !== undefined) {
      passwordRef.current?.focus();
    } else if (fieldErrors.confirmNewPassword !== undefined) {
      confirmPasswordRef.current?.focus();
    }
  };

  const onSubmit = async (values: ResetPasswordFormValues) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitError(null);

    const res = await resetPassword(
      {
        token: values.token.trim(),
        newPassword: values.newPassword,
      },
      controller.signal,
    );

    if (controller.signal.aborted) {
      return;
    }

    if (!res.ok) {
      setSubmitError(mapApiErrorToSafeMessage(res, 'auth_recovery'));
      return;
    }

    reset({ token: '', newPassword: '', confirmNewPassword: '' });
    showToast({
      message: 'Password updated. Sign in with your new password.',
      tone: 'success',
    });
    navigation.navigate('SignIn', {
      bannerMessage: 'Password updated. Sign in with your new password.',
    });
  };

  return (
    <AuthShell
      variant="reset"
      heroRatio="compact"
      heroHeadline="Almost back."
      title="Reset Password"
      subtitle="Enter your one-time recovery token and choose a new password."
      testID="reset-password-screen"
      footer={
        <PrimaryButton
          label="Back to Sign In"
          variant="secondary"
          size="lg"
          disabled={isSubmitting}
          onPress={() => navigation.navigate('SignIn')}
          testID="reset-back-signin-btn"
        />
      }
    >

      {submitError !== null ? (
        <ErrorState
          title="Couldn’t reset password"
          message={submitError}
          testID="reset-error"
        />
      ) : null}

      <View style={styles.form}>
        <Controller
          control={control}
          name="token"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormField
              ref={tokenRef}
              label="Recovery token"
              leadingIcon="key"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              autoComplete="off"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
              placeholder="Paste your one-time recovery token…"
              error={errors.token?.message}
              testID="reset-token-input"
            />
          )}
        />

        <View style={styles.passwordGroup}>
          <Controller
            control={control}
            name="newPassword"
            render={({ field: { onChange, onBlur, value } }) => (
              <PasswordField
                ref={passwordRef}
                label="New password"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                textContentType="newPassword"
                autoComplete="new-password"
                returnKeyType="next"
                onSubmitEditing={() => confirmPasswordRef.current?.focus()}
                placeholder="At least 8 characters…"
                error={errors.newPassword?.message}
                testID="reset-password-input"
              />
            )}
          />
          <PasswordStrengthMeter
            password={watchedNewPassword}
            testID="reset-password-strength"
          />
        </View>

        <Controller
          control={control}
          name="confirmNewPassword"
          render={({ field: { onChange, onBlur, value } }) => (
            <PasswordField
              ref={confirmPasswordRef}
              label="Confirm new password"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              textContentType="newPassword"
              autoComplete="new-password"
              returnKeyType="done"
              onSubmitEditing={() => {
                handleSubmit(onSubmit, onInvalid)().catch(() => undefined);
              }}
              placeholder="Re-enter your new password"
              valid={
                watchedConfirmNewPassword.length > 0 &&
                watchedConfirmNewPassword === watchedNewPassword
              }
              error={errors.confirmNewPassword?.message}
              testID="reset-confirm-password-input"
            />
          )}
        />

        <PrimaryButton
          label={isSubmitting ? 'Updating…' : 'Reset Password'}
          size="lg"
          trailingIconName="arrowRight"
          loading={isSubmitting}
          disabled={isSubmitting}
          onPress={() => {
            handleSubmit(onSubmit, onInvalid)().catch(() => undefined);
          }}
          testID="reset-submit-btn"
        />
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: SPACING.md,
  },
  passwordGroup: {
    gap: SPACING.xs + 2,
  },
  footerLinks: {
    alignItems: 'center',
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
  },
});
