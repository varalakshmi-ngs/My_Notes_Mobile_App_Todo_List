import React from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RADII, SPACING, useAppTheme } from '../theme/theme';
import { PrimaryButton } from './PrimaryButton';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  testID?: string;
  confirmTestID?: string;
  cancelTestID?: string;
}

export function ConfirmDialog({
  visible,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = true,
  loading = false,
  onConfirm,
  onCancel,
  testID = 'confirm-dialog',
  confirmTestID = 'confirm-dialog-confirm',
  cancelTestID = 'confirm-dialog-cancel',
}: ConfirmDialogProps) {
  const { colors, typography, shadows, isDark } = useAppTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isSheet = width < 600;

  return (
    <Modal
      visible={visible}
      transparent
      animationType={isSheet ? 'slide' : 'fade'}
      onRequestClose={() => {
        if (!loading) {
          onCancel();
        }
      }}
    >
      <View
        style={[
          styles.backdrop,
          isSheet ? styles.backdropSheet : styles.backdropCenter,
          { backgroundColor: colors.overlay },
          Platform.OS === 'web'
            ? ({ overscrollBehavior: 'contain' } as object)
            : null,
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close dialog"
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!loading) {
              onCancel();
            }
          }}
        />
        <View
          testID={testID}
          accessibilityViewIsModal
          style={[
            styles.card,
            isSheet ? styles.sheetCard : styles.modalCard,
            {
              backgroundColor: colors.surface,
              borderColor: isDark ? colors.border : 'transparent',
              borderWidth: isDark ? 1 : 0,
              paddingBottom: isSheet
                ? Math.max(insets.bottom, SPACING.lg)
                : SPACING.lg,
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
          <Text
            accessibilityRole="header"
            style={[typography.title, { color: colors.textPrimary }]}
          >
            {title}
          </Text>
          <Text style={[typography.body, { color: colors.textSecondary }]}>
            {description}
          </Text>
          <View
            style={[
              styles.actions,
              isSheet ? styles.actionsSheet : styles.actionsCenter,
            ]}
          >
            <PrimaryButton
              label={cancelLabel}
              variant="secondary"
              size={isSheet ? 'lg' : 'md'}
              disabled={loading}
              onPress={onCancel}
              testID={cancelTestID}
              style={isSheet ? styles.sheetBtn : styles.actionBtn}
            />
            <PrimaryButton
              label={confirmLabel}
              variant={destructive ? 'destructive' : 'primary'}
              size={isSheet ? 'lg' : 'md'}
              loading={loading}
              onPress={onConfirm}
              testID={confirmTestID}
              style={isSheet ? styles.sheetBtn : styles.actionBtn}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  backdropCenter: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  backdropSheet: {
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    gap: SPACING.md,
  },
  modalCard: {
    maxWidth: 420,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.lg,
  },
  sheetCard: {
    maxWidth: 520,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderCurve: 'continuous',
    paddingHorizontal: SPACING.mld,
    paddingTop: SPACING.smd,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: RADII.full,
    alignSelf: 'center',
    marginBottom: SPACING.xs,
  },
  actions: {
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  actionsCenter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
  },
  actionsSheet: {
    flexDirection: 'column-reverse',
  },
  actionBtn: {
    minWidth: 112,
  },
  sheetBtn: {
    width: '100%',
  },
});
