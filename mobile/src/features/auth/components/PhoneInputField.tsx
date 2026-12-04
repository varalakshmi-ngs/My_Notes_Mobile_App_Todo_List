import React, {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AppIcon } from '../../../shared/components/AppIcon';
import type { FormFieldRef } from '../../../shared/components/FormField';
import {
  COLORS,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
} from '../../../shared/theme/theme';
import {
  COUNTRY_DIAL_OPTIONS,
  type CountryDialOption,
} from '../validators/phoneUtils';

export interface PhoneInputFieldProps {
  label?: string;
  countryCode: string;
  onChangeCountryCode: (nextCode: string) => void;
  value: string;
  onChangeText: (nextText: string) => void;
  onBlur?: () => void;
  error?: string;
  testID?: string;
  countryTestID?: string;
}

export const PhoneInputField = forwardRef<FormFieldRef, PhoneInputFieldProps>(
  (
    {
      label = 'Phone number',
      countryCode,
      onChangeCountryCode,
      value,
      onChangeText,
      onBlur,
      error,
      testID = 'register-phone-input',
      countryTestID = 'register-country-btn',
    },
    ref,
  ) => {
    const [pickerOpen, setPickerOpen] = useState(false);
    const [focused, setFocused] = useState(false);
    const innerRef = useRef<{ focus?: () => void } | null>(null);
    useImperativeHandle(ref, () => ({
      focus: () => {
        innerRef.current?.focus?.();
      },
    }));
    const selectedOption =
      COUNTRY_DIAL_OPTIONS.find(opt => opt.code === countryCode) ??
      COUNTRY_DIAL_OPTIONS[0];
    const hasError = error !== undefined && error.length > 0;

    const handleSelectCountry = (option: CountryDialOption) => {
      onChangeCountryCode(option.code);
      setPickerOpen(false);
    };

    return (
      <View style={styles.wrapper}>
        <Text style={styles.label}>{label}</Text>
        <View style={styles.row}>
          <Pressable
            onPress={() => setPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Country code ${selectedOption.name} ${selectedOption.dialCode}`}
            testID={countryTestID}
            style={({ pressed }) => [
              styles.countryBtn,
              pressed ? styles.pressed : null,
              Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
            ]}
          >
            <Text style={styles.countryCode}>{selectedOption.code}</Text>
            <Text style={styles.dialCode}>{selectedOption.dialCode}</Text>
            <AppIcon
              name="chevronDown"
              size={14}
              color={COLORS.textSecondary}
            />
          </Pressable>

          <View
            style={[
              styles.inputWrap,
              focused ? styles.inputFocused : null,
              hasError ? styles.inputError : null,
            ]}
          >
            <TextInput
              ref={innerRef as never}
              value={value}
              onChangeText={onChangeText}
              onFocus={() => setFocused(true)}
              onBlur={() => {
                setFocused(false);
                onBlur?.();
              }}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel-national"
              placeholder={selectedOption.example}
              placeholderTextColor={COLORS.textMuted}
              accessibilityLabel={label}
              testID={testID}
              style={[
                styles.input,
                Platform.OS === 'web'
                  ? ({ outlineStyle: 'none' } as object)
                  : null,
              ]}
            />
          </View>
        </View>

        {hasError ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID={`${testID}-error`}
            style={styles.errorText}
          >
            {error}
          </Text>
        ) : (
          <Text style={styles.hintText}>
            Select a country code or enter a full international number (+…).
          </Text>
        )}

        <Modal
          visible={pickerOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setPickerOpen(false)}
        >
          <View
            style={[
              styles.backdrop,
              Platform.OS === 'web'
                ? ({ overscrollBehavior: 'contain' } as object)
                : null,
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close country code selector"
              style={StyleSheet.absoluteFill}
              onPress={() => setPickerOpen(false)}
            />
            <View
              accessibilityViewIsModal
              testID="country-picker-modal"
              style={styles.modalCard}
            >
              <View style={styles.modalHeader}>
                <Text accessibilityRole="header" style={styles.modalTitle}>
                  Select country code
                </Text>
                <Pressable
                  onPress={() => setPickerOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  hitSlop={8}
                  style={styles.closeBtn}
                >
                  <AppIcon
                    name="close"
                    size={18}
                    color={COLORS.textSecondary}
                  />
                </Pressable>
              </View>

              <FlatList
                data={COUNTRY_DIAL_OPTIONS}
                keyExtractor={item => item.code}
                style={styles.list}
                renderItem={({ item }) => {
                  const active = item.code === countryCode;
                  return (
                    <Pressable
                      onPress={() => handleSelectCountry(item)}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.name} (${item.dialCode})`}
                      accessibilityState={{ selected: active }}
                      testID={`country-option-${item.code}`}
                      style={({ pressed }) => [
                        styles.optionRow,
                        active ? styles.optionRowActive : null,
                        pressed ? styles.pressed : null,
                      ]}
                    >
                      <View style={styles.optionTextWrap}>
                        <Text
                          style={[
                            styles.optionName,
                            active ? styles.optionNameActive : null,
                          ]}
                        >
                          {item.name}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.optionDial,
                          active ? styles.optionNameActive : null,
                        ]}
                      >
                        {item.dialCode}
                      </Text>
                    </Pressable>
                  );
                }}
              />
            </View>
          </View>
        </Modal>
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
  row: {
    flexDirection: 'row',
    gap: SPACING.sm,
    alignItems: 'center',
  },
  countryBtn: {
    minHeight: 46,
    paddingHorizontal: SPACING.sm + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.borderStrong,
    borderWidth: 1,
    borderRadius: RADII.sm,
    borderCurve: 'continuous',
  },
  countryCode: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  dialCode: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  inputWrap: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.borderStrong,
    borderWidth: 1,
    borderRadius: RADII.sm,
    borderCurve: 'continuous',
    justifyContent: 'center',
  },
  inputFocused: {
    borderColor: COLORS.primary,
    borderWidth: 1.5,
  },
  inputError: {
    borderColor: COLORS.errorSolid,
  },
  input: {
    minHeight: 44,
    paddingHorizontal: SPACING.md - 2,
    paddingVertical: SPACING.sm + 2,
    fontSize: 15,
    color: COLORS.textPrimary,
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
  pressed: {
    opacity: 0.78,
  },
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '75%',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    boxShadow: SHADOWS.overlay,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  modalTitle: {
    ...TYPOGRAPHY.headline,
    color: COLORS.textPrimary,
  },
  closeBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    maxHeight: 380,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surfaceMuted,
  },
  optionRowActive: {
    backgroundColor: COLORS.primarySoft,
  },
  optionTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  optionName: {
    ...TYPOGRAPHY.body,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  optionNameActive: {
    color: COLORS.primarySoftText,
    fontWeight: '600',
  },
  optionDial: {
    ...TYPOGRAPHY.subhead,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
