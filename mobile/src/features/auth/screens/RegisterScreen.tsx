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
import { PhoneInputField } from '../components/PhoneInputField';
import { useAuth } from '../hooks/useAuth';
import {
  registerFormSchema,
  type RegisterFormValues,
} from '../validators/authSchemas';
import {
  DEFAULT_COUNTRY_OPTION,
  parsePhoneWithCountry,
} from '../validators/phoneUtils';

export type RegisterScreenProps = NativeStackScreenProps<
  AuthStackParamList,
  'Register'
>;

export function RegisterScreen({ navigation }: RegisterScreenProps) {
  const { register } = useAuth();
  const { showToast } = useToast();
  const [submitError, setSubmitError] = useState<{
    message: string;
    isDuplicateConflict: boolean;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const nameRef = useRef<FormFieldRef | null>(null);
  const emailRef = useRef<FormFieldRef | null>(null);
  const phoneRef = useRef<FormFieldRef | null>(null);
  const passwordRef = useRef<FormFieldRef | null>(null);
  const confirmPasswordRef = useRef<FormFieldRef | null>(null);

  const {
    control,
    handleSubmit,
    watch,
    getValues,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: {
      name: '',
      email: '',
      countryCode: DEFAULT_COUNTRY_OPTION.code,
      phone: '',
      password: '',
      confirmPassword: '',
    },
  });

  const watchedPassword = watch('password');
  const watchedEmail = watch('email');
  const watchedConfirmPassword = watch('confirmPassword');

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      resetField('password');
      resetField('confirmPassword');
    };
  }, [resetField]);

  const onInvalid = (fieldErrors: FieldErrors<RegisterFormValues>) => {
    if (fieldErrors.name !== undefined) {
      nameRef.current?.focus();
    } else if (fieldErrors.email !== undefined) {
      emailRef.current?.focus();
    } else if (fieldErrors.phone !== undefined) {
      phoneRef.current?.focus();
    } else if (fieldErrors.password !== undefined) {
      passwordRef.current?.focus();
    } else if (fieldErrors.confirmPassword !== undefined) {
      confirmPasswordRef.current?.focus();
    }
  };

  const onSubmit = async (values: RegisterFormValues) => {
    if (isSubmitting) {
      return;
    }

    const parsedPhone = parsePhoneWithCountry(values.phone, values.countryCode);
    if (!parsedPhone.ok) {
      phoneRef.current?.focus();
      setSubmitError({
        message: 'Enter a valid phone number.',
        isDuplicateConflict: false,
      });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitError(null);

    const res = await register(
      {
        name: values.name.trim(),
        email: values.email.trim().toLowerCase(),
        password: values.password,
        phone: parsedPhone.e164,
      },
      controller.signal,
    );

    if (controller.signal.aborted) {
      return;
    }

    if (!res.ok) {
      const isConflict =
        res.status === 409 || res.code === 'EMAIL_ALREADY_EXISTS';
      setSubmitError({
        message: mapApiErrorToSafeMessage(res, 'auth_register'),
        isDuplicateConflict: isConflict,
      });
      return;
    }

    resetField('password');
    resetField('confirmPassword');
    showToast({
      message: 'Account created. Sign in to continue.',
      tone: 'success',
    });
    navigation.navigate('SignIn', {
      prefilledEmail: res.data.user.email,
      bannerMessage: 'Account created. Sign in with your new password.',
    });
  };

  return (
    <AuthShell
      variant="register"
      heroRatio="compact"
      heroHeadline="Start fresh."
      title="Create your account"
      subtitle="Set up your To-Do account to organize tasks and reminders."
      testID="register-screen"
      footer={
        <PrimaryButton
          label="Already have an account? Sign In"
          variant="secondary"
          size="lg"
          disabled={isSubmitting}
          onPress={() => navigation.navigate('SignIn')}
          testID="register-back-signin-btn"
        />
      }
    >

      {submitError !== null ? (
        <ErrorState
          title={
            submitError.isDuplicateConflict
              ? 'Unable to register'
              : 'Couldn’t create account'
          }
          message={submitError.message}
          onRetry={
            submitError.isDuplicateConflict
              ? () =>
                  navigation.navigate('SignIn', {
                    prefilledEmail: getValues('email').trim().toLowerCase(),
                  })
              : undefined
          }
          retryLabel={submitError.isDuplicateConflict ? 'Sign In' : undefined}
          secondaryActionLabel={
            submitError.isDuplicateConflict ? 'Forgot Password?' : undefined
          }
          onSecondaryAction={
            submitError.isDuplicateConflict
              ? () => navigation.navigate('ForgotPassword')
              : undefined
          }
          testID="register-error"
        />
      ) : null}

      <View style={styles.form}>
        <Controller
          control={control}
          name="name"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormField
              ref={nameRef}
              label="Full name"
              leadingIcon="user"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              textContentType="name"
              autoComplete="name"
              returnKeyType="next"
              onSubmitEditing={() => emailRef.current?.focus()}
              placeholder="Jordan Patel"
              error={errors.name?.message}
              testID="register-name-input"
            />
          )}
        />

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
              onSubmitEditing={() => phoneRef.current?.focus()}
              placeholder="you@example.com"
              error={errors.email?.message}
              testID="register-email-input"
            />
          )}
        />

        <Controller
          control={control}
          name="countryCode"
          render={({
            field: { onChange: onCountryChange, value: countryVal },
          }) => (
            <Controller
              control={control}
              name="phone"
              render={({ field: { onChange, onBlur, value } }) => (
                <PhoneInputField
                  ref={phoneRef}
                  label="Phone number"
                  countryCode={countryVal}
                  onChangeCountryCode={onCountryChange}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.phone?.message}
                  testID="register-phone-input"
                  countryTestID="register-country-btn"
                />
              )}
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
                textContentType="newPassword"
                autoComplete="new-password"
                returnKeyType="next"
                onSubmitEditing={() => confirmPasswordRef.current?.focus()}
                placeholder="At least 8 characters"
                error={errors.password?.message}
                testID="register-password-input"
              />
            )}
          />
          <PasswordStrengthMeter
            password={watchedPassword}
            email={watchedEmail}
            testID="register-password-strength"
          />
        </View>

        <Controller
          control={control}
          name="confirmPassword"
          render={({ field: { onChange, onBlur, value } }) => (
            <PasswordField
              ref={confirmPasswordRef}
              label="Confirm password"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              textContentType="newPassword"
              autoComplete="new-password"
              returnKeyType="done"
              onSubmitEditing={() => {
                handleSubmit(onSubmit, onInvalid)().catch(() => undefined);
              }}
              placeholder="Re-enter your password"
              valid={
                watchedConfirmPassword.length > 0 &&
                watchedConfirmPassword === watchedPassword
              }
              error={errors.confirmPassword?.message}
              testID="register-confirm-password-input"
            />
          )}
        />

        <PrimaryButton
          label={isSubmitting ? 'Creating Account…' : 'Create Account'}
          size="lg"
          trailingIconName="arrowRight"
          loading={isSubmitting}
          disabled={isSubmitting}
          onPress={() => {
            handleSubmit(onSubmit, onInvalid)().catch(() => undefined);
          }}
          testID="register-submit-btn"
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
