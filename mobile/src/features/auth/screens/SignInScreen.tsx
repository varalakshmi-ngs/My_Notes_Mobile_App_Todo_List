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
import { useToast } from '../../../shared/components/ToastProvider';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../../../shared/theme/theme';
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

    const res = await signIn(values, controller.signal);
    if (controller.signal.aborted) {
      return;
    }

    if (!res.ok) {
      resetField('password');
      const safeMessage = mapApiErrorToSafeMessage(res, 'auth_signin');
      setSubmitError(safeMessage);
      return;
    }

    showToast({ message: 'Signed in to To-Do.', tone: 'success' });
  };

  const bannerMessage = route.params?.bannerMessage ?? notice;

  return (
    <ScreenLayout variant="auth" testID="signin-screen">
      <AuthBrandHeader
        title="Sign In"
        subtitle="Sign in to manage your personal tasks and reminders."
      />

      {bannerMessage !== undefined &&
      bannerMessage !== null &&
      bannerMessage.length > 0 ? (
        <View
          style={styles.noticeBox}
          accessibilityRole="summary"
          accessibilityLiveRegion="polite"
          testID="signin-notice"
        >
          <Text style={styles.noticeText}>{bannerMessage}</Text>
        </View>
      ) : null}

      {submitError !== null ? (
        <ErrorState
          title="Couldn’t sign in"
          message={submitError}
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
              placeholder="name@example.com…"
              error={errors.email?.message}
              testID="signin-email-input"
            />
          )}
        />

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
              placeholder="Enter your password…"
              error={errors.password?.message}
              testID="signin-password-input"
            />
          )}
        />

        <PrimaryButton
          label={isSubmitting ? 'Signing In…' : 'Sign In'}
          loading={isSubmitting}
          disabled={isSubmitting}
          onPress={() => {
            handleSubmit(onSubmit, onInvalid)().catch(() => undefined);
          }}
          testID="signin-submit-btn"
        />
      </View>

      <View style={styles.footerLinks}>
        <PrimaryButton
          label="Create Account"
          variant="ghost"
          size="sm"
          disabled={isSubmitting}
          onPress={() => navigation.navigate('Register')}
          testID="signin-goto-register-btn"
        />
        <Text style={styles.footerDot} accessibilityElementsHidden>
          ·
        </Text>
        <PrimaryButton
          label="Forgot Password?"
          variant="ghost"
          size="sm"
          disabled={isSubmitting}
          onPress={() => navigation.navigate('ForgotPassword')}
          testID="signin-goto-forgot-btn"
        />
      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  noticeBox: {
    backgroundColor: COLORS.infoBg,
    borderColor: COLORS.infoBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
  },
  noticeText: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.infoText,
    fontWeight: '500',
  },
  form: {
    gap: SPACING.md,
  },
  footerLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.divider,
  },
  footerDot: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
});
