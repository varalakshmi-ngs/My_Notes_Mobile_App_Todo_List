import React from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '../theme/theme';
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
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!loading) {
          onCancel();
        }
      }}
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
          accessibilityLabel="Close dialog"
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!loading) {
              onCancel();
            }
          }}
        />
        <View testID={testID} accessibilityViewIsModal style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          <Text style={styles.description}>{description}</Text>
          <View style={styles.actions}>
            <PrimaryButton
              label={cancelLabel}
              variant="secondary"
              size="md"
              disabled={loading}
              onPress={onCancel}
              testID={cancelTestID}
              style={styles.actionBtn}
            />
            <PrimaryButton
              label={confirmLabel}
              variant={destructive ? 'destructive' : 'primary'}
              size="md"
              loading={loading}
              onPress={onConfirm}
              testID={confirmTestID}
              style={styles.actionBtn}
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
    backgroundColor: COLORS.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
    boxShadow: SHADOWS.overlay,
  },
  title: {
    ...TYPOGRAPHY.title,
    fontSize: 19,
    color: COLORS.textPrimary,
  },
  description: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  actionBtn: {
    minWidth: 112,
  },
});
