import React, { useEffect, useRef, useState } from 'react';
import { Controller, useForm, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { StyleSheet, Text, View } from 'react-native';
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
import { RADII, SPACING, useAppTheme } from '../../../shared/theme/theme';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { PasswordField } from '../components/PasswordField';
import { useAuth } from '../hooks/useAuth';
import {
  loginFormSchema,
  type LoginFormValues,
} from '../validators/authSchemas';

export type SignInScreenProps = NativeStackScreenProps<
  AuthStackParamList,
  'SignIn'
>;

export function SignInScreen({ navigation, route }: SignInScreenProps) {
  const { signIn, notice } = useAuth();
  const { showToast } = useToast();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [deviceLimitReached, setDeviceLimitReached] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const emailRef = useRef<FormFieldRef | null>(null);
  const passwordRef = useRef<FormFieldRef | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: {
      email: route.params?.prefilledEmail ?? '',
      password: '',
    },
  });

  useEffect(() => {
    if (route.params?.prefilledEmail !== undefined) {
      setValue('email', route.params.prefilledEmail);
    }
  }, [route.params?.prefilledEmail, setValue]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      resetField('password');
    };
  }, [resetField]);

  const onInvalid = (fieldErrors: FieldErrors<LoginFormValues>) => {
    if (fieldErrors.email !== undefined) {
      emailRef.current?.focus();
    } else if (fieldErrors.password !== undefined) {
      passwordRef.current?.focus();
    }
  };

  const onSubmit = async (values: LoginFormValues) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitError(null);
    setDeviceLimitReached(false);

    const res = await signIn(values, controller.signal);
    if (controller.signal.aborted) {
      return;
    }

    if (!res.ok) {
      resetField('password');
      if (res.code === 'DEVICE_LIMIT_REACHED') {
        setDeviceLimitReached(true);
        setSubmitError(
          'You are currently signed in on 3 of 3 allowed devices. Sign out from one of your existing devices to continue.',
        );
        return;
      }
      const safeMessage = mapApiErrorToSafeMessage(res, 'auth_signin');
      setSubmitError(safeMessage);
      return;
    }

    showToast({ message: 'Signed in to To-Do.', tone: 'success' });
  };

  const bannerMessage = route.params?.bannerMessage ?? notice;

  const { colors, typography } = useAppTheme();

  return (
    <AuthShell
      variant="signin"
      heroRatio="tall"
      heroHeadline="Your day, sorted."
      title="Welcome back"
      subtitle="Sign in to keep track of your tasks and reminders."
      testID="signin-screen"
      footer={
        <View style={styles.footerStack}>
          <View style={[styles.dividerRow]}>
            <View style={[styles.dividerLine, { backgroundColor: colors.divider }]} />
            <Text style={[typography.caption, { color: colors.textTertiary }]}>
              New here?
            </Text>
            <View style={[styles.dividerLine, { backgroundColor: colors.divider }]} />
          </View>
          <PrimaryButton
            label="Create account"
            variant="secondary"
            size="lg"
            disabled={isSubmitting}
            onPress={() => navigation.navigate('Register')}
            testID="signin-goto-register-btn"
          />
        </View>
      }
    >
      {bannerMessage !== undefined &&
      bannerMessage !== null &&
      bannerMessage.length > 0 ? (
        <View
          style={[
            styles.noticeBox,
            {
              backgroundColor: colors.infoBg,
              borderColor: colors.infoBorder,
            },
          ]}
          accessibilityRole="summary"
          accessibilityLiveRegion="polite"
          testID="signin-notice"
        >
          <Text style={[typography.subhead, { color: colors.infoText }]}>
            {bannerMessage}
          </Text>
        </View>
      ) : null}

      {submitError !== null ? (
        <ErrorState
          title={deviceLimitReached ? 'Device limit reached' : 'Couldn’t sign in'}
          message={submitError}
          onRetry={deviceLimitReached ? handleSubmit(onSubmit) : undefined}
          retryLabel={deviceLimitReached ? 'Retry sign-in' : undefined}
          testID="signin-error"
        />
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
                returnKeyType="next"
                onSubmitEditing={() => passwordRef.current?.focus()}
                placeholder="you@example.com"
                error={errors.email?.message}
                testID="signin-email-input"
              />
            )}
          />

          <View style={styles.passwordGroup}>
            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <PasswordField
                  ref={passwordRef}
                  label="Password"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  textContentType="password"
                  autoComplete="current-password"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    handleSubmit(onSubmit, onInvalid)().catch(() => undefined);
                  }}
                  placeholder="Enter your password"
                  error={errors.password?.message}
                  testID="signin-password-input"
                />
              )}
            />
            <View style={styles.forgotAlign}>
              <PrimaryButton
                label="Forgot password?"
                variant="ghost"
                size="sm"
                disabled={isSubmitting}
                onPress={() => navigation.navigate('ForgotPassword')}
                testID="signin-goto-forgot-btn"
              />
            </View>
          </View>

          <PrimaryButton
            label={isSubmitting ? 'Signing In…' : 'Sign In'}
            size="lg"
            trailingIconName="arrowRight"
            loading={isSubmitting}
            disabled={isSubmitting}
            onPress={() => {
              handleSubmit(onSubmit, onInvalid)().catch(() => undefined);
            }}
            testID="signin-submit-btn"
          />
        </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  topSection: {
    gap: SPACING.lg,
  },
  noticeBox: {
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
  },
  form: {
    gap: SPACING.md,
  },
  passwordGroup: {
    gap: SPACING.xs,
  },
  forgotAlign: {
    alignItems: 'flex-end',
  },
  footerStack: {
    gap: SPACING.smd,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.smd,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  footerLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    paddingTop: SPACING.md,
    marginTop: SPACING.md,
    borderTopWidth: 1,
  },
});
