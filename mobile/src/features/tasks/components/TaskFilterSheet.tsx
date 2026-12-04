import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '../../../shared/components/AppIcon';
import { FilterChip } from '../../../shared/components/FilterChip';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import {
  COLORS,
  LAYOUT,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
} from '../../../shared/theme/theme';
import type {
  TaskPriority,
  TaskSortOption,
  TaskStatus,
} from '../types/task.types';

export interface TaskFilterSelection {
  status: TaskStatus | undefined;
  priority: TaskPriority | undefined;
  overdueOnly: boolean;
  sort: TaskSortOption;
}

export const DEFAULT_TASK_FILTERS: TaskFilterSelection = {
  status: undefined,
  priority: undefined,
  overdueOnly: false,
  sort: 'createdAt_desc',
};

const STATUS_OPTIONS: Array<{ label: string; value: TaskStatus | undefined }> =
  [
    { label: 'All', value: undefined },
    { label: 'Pending', value: 'pending' },
    { label: 'In Progress', value: 'in_progress' },
    { label: 'Completed', value: 'completed' },
  ];

const PRIORITY_OPTIONS: Array<{
  label: string;
  value: TaskPriority | undefined;
}> = [
  { label: 'Any', value: undefined },
  { label: 'High', value: 'high' },
  { label: 'Medium', value: 'medium' },
  { label: 'Low', value: 'low' },
];

const SORT_OPTIONS: Array<{ label: string; value: TaskSortOption }> = [
  { label: 'Newest', value: 'createdAt_desc' },
  { label: 'Oldest', value: 'createdAt_asc' },
  { label: 'Due soon', value: 'dueDate_asc' },
  { label: 'Due latest', value: 'dueDate_desc' },
];

export interface TaskFilterSheetProps {
  visible: boolean;
  current: TaskFilterSelection;
  onApply: (next: TaskFilterSelection) => void;
  onClose: () => void;
}

export function TaskFilterSheet({
  visible,
  current,
  onApply,
  onClose,
}: TaskFilterSheetProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isWide = width >= LAYOUT.wideBreakpoint;
  const [draft, setDraft] = useState<TaskFilterSelection>(current);

  useEffect(() => {
    if (visible) {
      setDraft(current);
    }
  }, [current, visible]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.backdrop,
          isWide ? styles.backdropSide : styles.backdropBottom,
          Platform.OS === 'web'
            ? ({ overscrollBehavior: 'contain' } as object)
            : null,
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close filters"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />

        <View
          accessibilityViewIsModal
          testID="task-filter-sheet"
          style={[
            styles.panel,
            isWide ? styles.panelDesktop : styles.panelMobile,
            !isWide
              ? { paddingBottom: Math.max(insets.bottom, SPACING.md) }
              : null,
          ]}
        >
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>
              Filter & sort
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close filter options"
              hitSlop={8}
              style={styles.closeBtn}
              testID="task-filter-close-btn"
            >
              <AppIcon name="close" size={18} color={COLORS.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.group}>
              <Text style={styles.groupLabel}>Status</Text>
              <View style={styles.chipRow}>
                {STATUS_OPTIONS.map(opt => {
                  const active =
                    draft.status === opt.value && !draft.overdueOnly;
                  return (
                    <FilterChip
                      key={opt.label}
                      label={opt.label}
                      selected={active}
                      onPress={() =>
                        setDraft(prev => ({
                          ...prev,
                          status: opt.value,
                          overdueOnly: false,
                        }))
                      }
                      testID={`filter-status-${opt.value ?? 'all'}`}
                    />
                  );
                })}
                <FilterChip
                  label="Overdue"
                  selected={draft.overdueOnly}
                  onPress={() =>
                    setDraft(prev => ({
                      ...prev,
                      status: undefined,
                      overdueOnly: !prev.overdueOnly,
                    }))
                  }
                  testID="filter-overdue-chip"
                />
              </View>
            </View>

            <View style={styles.group}>
              <Text style={styles.groupLabel}>Priority</Text>
              <View style={styles.chipRow}>
                {PRIORITY_OPTIONS.map(opt => (
                  <FilterChip
                    key={opt.label}
                    label={opt.label}
                    selected={draft.priority === opt.value}
                    onPress={() =>
                      setDraft(prev => ({ ...prev, priority: opt.value }))
                    }
                    testID={`filter-priority-${opt.value ?? 'any'}`}
                  />
                ))}
              </View>
            </View>

            <View style={styles.group}>
              <Text style={styles.groupLabel}>Sort</Text>
              <View style={styles.chipRow}>
                {SORT_OPTIONS.map(opt => (
                  <FilterChip
                    key={opt.value}
                    label={opt.label}
                    selected={draft.sort === opt.value}
                    onPress={() =>
                      setDraft(prev => ({ ...prev, sort: opt.value }))
                    }
                    testID={`sort-${opt.value}`}
                  />
                ))}
              </View>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <PrimaryButton
              label="Reset"
              variant="ghost"
              size="sm"
              onPress={() => setDraft(DEFAULT_TASK_FILTERS)}
              testID="task-filter-reset-btn"
            />
            <View style={styles.footerRight}>
              <PrimaryButton
                label="Cancel"
                variant="secondary"
                size="sm"
                onPress={onClose}
                testID="task-filter-cancel-btn"
              />
              <PrimaryButton
                label="Apply filters"
                size="sm"
                onPress={() => {
                  onApply(draft);
                  onClose();
                }}
                testID="task-filter-apply-btn"
              />
            </View>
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
  },
  backdropSide: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'stretch',
  },
  backdropBottom: {
    justifyContent: 'flex-end',
  },
  panel: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    boxShadow: SHADOWS.overlay,
  },
  panelDesktop: {
    width: '100%',
    maxWidth: 380,
    height: '100%',
    borderLeftWidth: 1,
    borderTopWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    padding: SPACING.lg,
    gap: SPACING.md,
    justifyContent: 'space-between',
  },
  panelMobile: {
    width: '100%',
    maxHeight: '82%',
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    ...TYPOGRAPHY.title,
    color: COLORS.textPrimary,
  },
  closeBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollArea: {
    maxHeight: 360,
  },
  scrollContent: {
    gap: SPACING.md,
  },
  group: {
    gap: SPACING.sm,
  },
  groupLabel: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.smd,
    borderTopWidth: 1,
    borderTopColor: COLORS.divider,
    gap: SPACING.sm,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
});
