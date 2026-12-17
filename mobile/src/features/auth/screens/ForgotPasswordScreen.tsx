import React, { useEffect, useRef, useState } from 'react';
import { Controller, useForm, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../../app/AppNavigator';
import { AppIcon } from '../../../shared/components/AppIcon';
import { AuthShell } from '../components/AuthShell';
import { ErrorState } from '../../../shared/components/ErrorState';
import {
  FormField,
  type FormFieldRef,
} from '../../../shared/components/FormField';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import {
  RADII,
  SPACING,
  useAppTheme,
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

  const { colors, typography } = useAppTheme();

  return (
    <AuthShell
      variant="forgot"
      heroRatio="compact"
      heroHeadline="Reset access."
      title="Forgot password?"
      subtitle="Enter your email address to request a one-time recovery token."
      testID="forgot-password-screen"
      footer={
        <PrimaryButton
          label="Back to Sign In"
          variant="ghost"
          size="md"
          disabled={isSubmitting}
          onPress={() => navigation.navigate('SignIn')}
          testID="forgot-back-signin-btn"
        />
      }
    >

      {submitError !== null ? (
        <ErrorState
          title="Couldn’t send recovery instructions"
          message={submitError}
          testID="forgot-error"
        />
      ) : null}

      {ackMessage !== null ? (
        <View
          style={[
            styles.successBox,
            {
              backgroundColor: colors.successBg,
              borderColor: colors.successBorder,
            },
          ]}
          accessibilityRole="summary"
          accessibilityLiveRegion="polite"
          testID="forgot-success"
        >
          <View style={styles.successRow}>
            <AppIcon name="checkCircle" size={20} color={colors.successSolid} filled />
            <Text style={[typography.subhead, { color: colors.successText, flex: 1 }]}>
              {ackMessage}
            </Text>
          </View>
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
              leadingIcon="mail"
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
              placeholder="you@example.com"
              error={errors.email?.message}
              testID="forgot-email-input"
            />
          )}
        />

        <PrimaryButton
          label={isSubmitting ? 'Sending…' : 'Send recovery instructions'}
          size="lg"
          trailingIconName="arrowRight"
          loading={isSubmitting}
          disabled={isSubmitting}
          onPress={() => {
            handleSubmit(onSubmit, onInvalid)().catch(() => undefined);
          }}
          testID="forgot-submit-btn"
        />

        <PrimaryButton
          label="I already have a recovery token"
          variant="secondary"
          size="lg"
          disabled={isSubmitting}
          onPress={() => navigation.navigate('ResetPassword')}
          testID="forgot-goto-reset-btn"
        />
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  successBox: {
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
  },
  successRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  form: {
    gap: SPACING.md,
  },
  footerLinks: {
    alignItems: 'center',
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
  },
});
