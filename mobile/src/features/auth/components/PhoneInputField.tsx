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
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '../../../shared/components/AppIcon';
import type { FormFieldRef } from '../../../shared/components/FormField';
import {
  RADII,
  SPACING,
  useAppTheme,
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
    const [countryQuery, setCountryQuery] = useState('');
    const [focused, setFocused] = useState(false);
    const { colors, typography, shadows, isDark } = useAppTheme();
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const isSheet = width < 600;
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

    const filteredCountries = React.useMemo(() => {
      const q = countryQuery.trim().toLowerCase();
      if (!q) {
        return COUNTRY_DIAL_OPTIONS;
      }
      return COUNTRY_DIAL_OPTIONS.filter(
        opt =>
          opt.name.toLowerCase().includes(q) ||
          opt.code.toLowerCase().includes(q) ||
          opt.dialCode.includes(q),
      );
    }, [countryQuery]);

    const handleSelectCountry = (option: CountryDialOption) => {
      onChangeCountryCode(option.code);
      setCountryQuery('');
      setPickerOpen(false);
    };

    return (
      <View style={styles.wrapper}>
        <Text style={[typography.label, { color: colors.textPrimary }]}>
          {label}
        </Text>
        <View
          style={[
            styles.unifiedControl,
            {
              backgroundColor: isDark ? colors.surfaceElevated : colors.surface,
              borderColor: hasError
                ? colors.errorSolid
                : focused
                  ? colors.primary
                  : colors.inputBorder,
              borderWidth: focused || hasError ? 2 : 1.5,
            },
            Platform.OS === 'web' && focused && !hasError
              ? ({ boxShadow: `0 0 0 3px ${colors.primarySoft}` } as object)
              : null,
          ]}
        >
          <Pressable
            onPress={() => setPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Country code ${selectedOption.name} ${selectedOption.dialCode}`}
            testID={countryTestID}
            style={({ pressed }) => [
              styles.countryBtn,
              pressed ? { opacity: 0.7 } : null,
              Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
            ]}
          >
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {selectedOption.code}
            </Text>
            <Text
              style={[
                typography.subhead,
                styles.tabular,
                { color: colors.textSecondary },
              ]}
            >
              {selectedOption.dialCode}
            </Text>
            <AppIcon
              name="chevronDown"
              size={14}
              color={colors.textTertiary}
            />
          </Pressable>

          <View
            style={[styles.vDivider, { backgroundColor: colors.divider }]}
          />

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
            placeholderTextColor={colors.textTertiary}
            accessibilityLabel={label}
            testID={testID}
            style={[
              styles.input,
              typography.body,
              { color: colors.textPrimary },
              Platform.OS === 'web'
                ? ({ outlineStyle: 'none' } as object)
                : null,
            ]}
          />
        </View>

        {hasError ? (
          <View style={styles.errorRow}>
            <AppIcon name="alert" size={14} color={colors.errorText} />
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              testID={`${testID}-error`}
              style={[
                typography.caption,
                styles.errorText,
                { color: colors.errorText },
              ]}
            >
              {error}
            </Text>
          </View>
        ) : (
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Select a country code or enter a full international number.
          </Text>
        )}

        <Modal
          visible={pickerOpen}
          transparent
          animationType={isSheet ? 'slide' : 'fade'}
          onRequestClose={() => setPickerOpen(false)}
        >
          <View
            style={[
              styles.backdrop,
              isSheet ? styles.backdropSheet : null,
              { backgroundColor: colors.overlay },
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
              style={[
                styles.modalCard,
                isSheet ? styles.sheetCard : null,
                {
                  backgroundColor: colors.surface,
                  borderColor: isDark ? colors.border : 'transparent',
                  borderWidth: isDark ? 1 : 0,
                  paddingBottom: isSheet
                    ? Math.max(insets.bottom, SPACING.md)
                    : SPACING.md,
                  ...(Platform.OS === 'web'
                    ? ({ boxShadow: shadows.overlay } as object)
                    : null),
                },
              ]}
            >
              {isSheet ? (
                <View
                  style={[styles.handle, { backgroundColor: colors.divider }]}
                />
              ) : null}
              <View style={styles.modalHeader}>
                <Text
                  accessibilityRole="header"
                  style={[typography.headline, { color: colors.textPrimary }]}
                >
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
                    color={colors.textSecondary}
                  />
                </Pressable>
              </View>

              <View
                style={[
                  styles.searchBox,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.inputBorder,
                  },
                ]}
              >
                <AppIcon name="search" size={16} color={colors.textTertiary} />
                <TextInput
                  value={countryQuery}
                  onChangeText={setCountryQuery}
                  placeholder="Search country or code…"
                  placeholderTextColor={colors.textTertiary}
                  style={[
                    typography.body,
                    styles.searchInput,
                    { color: colors.textPrimary },
                    Platform.OS === 'web'
                      ? ({ outlineStyle: 'none' } as object)
                      : null,
                  ]}
                />
              </View>

              <FlatList
                data={filteredCountries}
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
                        active
                          ? { backgroundColor: colors.primarySoft }
                          : null,
                        pressed ? { opacity: 0.78 } : null,
                      ]}
                    >
                      <View style={styles.optionTextWrap}>
                        <Text
                          style={[
                            typography.body,
                            {
                              color: active
                                ? colors.primarySoftText
                                : colors.textPrimary,
                              fontWeight: active ? '700' : '500',
                            },
                          ]}
                        >
                          {item.name}
                        </Text>
                      </View>
                      <Text
                        style={[
                          typography.subhead,
                          styles.tabular,
                          {
                            color: active
                              ? colors.primarySoftText
                              : colors.textSecondary,
                            fontWeight: active ? '700' : '500',
                          },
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
  unifiedControl: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginHorizontal: SPACING.md,
    marginBottom: SPACING.sm,
    paddingHorizontal: SPACING.smd,
    minHeight: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    minHeight: 40,
    paddingVertical: 6,
  },
  countryBtn: {
    minHeight: 48,
    paddingHorizontal: SPACING.smd,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  vDivider: {
    width: 1,
    height: 24,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    paddingHorizontal: SPACING.smd,
    paddingVertical: SPACING.smd,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  errorText: {
    flex: 1,
    fontWeight: '500',
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  backdropSheet: {
    justifyContent: 'flex-end',
    padding: 0,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '75%',
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  sheetCard: {
    maxWidth: 520,
    borderRadius: 0,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    paddingTop: SPACING.smd,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: RADII.full,
    alignSelf: 'center',
    marginBottom: SPACING.xs,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.smd,
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    maxHeight: 380,
  },
  optionRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.smd,
  },
  optionTextWrap: {
    flex: 1,
    minWidth: 0,
  },
});
