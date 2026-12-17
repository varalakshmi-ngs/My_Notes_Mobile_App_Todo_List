import React, { useEffect, useRef, useState, type ComponentRef } from 'react';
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
  LAYOUT,
  RADII,
  SPACING,
  useAppTheme,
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

interface WebDomElement {
  focus?: () => void;
  hasAttribute?: (name: string) => boolean;
  querySelectorAll?: (selector: string) => ArrayLike<WebDomElement>;
}

interface WebKeyEvent {
  key?: string;
  shiftKey?: boolean;
  preventDefault?: () => void;
}

interface WebDocLike {
  activeElement?: WebDomElement | null;
  addEventListener?: (type: string, cb: (e: WebKeyEvent) => void) => void;
  removeEventListener?: (type: string, cb: (e: WebKeyEvent) => void) => void;
}

export function TaskFilterSheet({
  visible,
  current,
  onApply,
  onClose,
}: TaskFilterSheetProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors, typography, shadows, isDark } = useAppTheme();
  const isWide = width >= LAYOUT.wideBreakpoint;
  const [draft, setDraft] = useState<TaskFilterSelection>(current);
  const panelRef = useRef<ComponentRef<typeof View>>(null);
  const openerRef = useRef<WebDomElement | null>(null);

  useEffect(() => {
    if (visible) {
      setDraft(current);
    }
  }, [current, visible]);

  useEffect(() => {
    const webDoc = (globalThis as { document?: WebDocLike }).document;
    if (Platform.OS !== 'web' || webDoc === undefined) {
      return;
    }
    if (!visible) {
      openerRef.current?.focus?.();
      openerRef.current = null;
      return;
    }
    openerRef.current = webDoc.activeElement ?? null;
    const timer = setTimeout(() => {
      const panelNode = panelRef.current as unknown as WebDomElement | null;
      const focusables = panelNode?.querySelectorAll?.(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusables && focusables.length > 0) {
        focusables[0]?.focus?.();
      }
    }, 30);

    const onKeyDown = (e: WebKeyEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault?.();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const panelNode = panelRef.current as unknown as WebDomElement | null;
      const raw = panelNode?.querySelectorAll?.(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      const focusables = raw
        ? Array.from(raw).filter(el => !el.hasAttribute?.('disabled'))
        : [];
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && webDoc.activeElement === first) {
        e.preventDefault?.();
        last?.focus?.();
      } else if (!e.shiftKey && webDoc.activeElement === last) {
        e.preventDefault?.();
        first?.focus?.();
      }
    };

    webDoc.addEventListener?.('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      webDoc.removeEventListener?.('keydown', onKeyDown);
    };
  }, [onClose, visible]);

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
          { backgroundColor: colors.overlay },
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
          ref={panelRef}
          accessibilityViewIsModal
          testID="task-filter-sheet"
          style={[
            styles.panel,
            isWide ? styles.panelDesktop : styles.panelMobile,
            {
              backgroundColor: colors.surface,
              borderColor: isDark ? colors.border : 'transparent',
              ...(Platform.OS === 'web'
                ? ({ boxShadow: shadows.overlay } as object)
                : null),
            },
            !isWide
              ? { paddingBottom: Math.max(insets.bottom, SPACING.md) }
              : null,
          ]}
        >
          {!isWide ? (
            <View
              style={[styles.handle, { backgroundColor: colors.divider }]}
            />
          ) : null}
          <View style={styles.header}>
            <Text
              accessibilityRole="header"
              style={[typography.title, { color: colors.textPrimary }]}
            >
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
              <AppIcon name="close" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.group}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Status
              </Text>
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
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Priority
              </Text>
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
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                Sort
              </Text>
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

          <View style={[styles.footer, { borderTopColor: colors.divider }]}>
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
    borderWidth: 1,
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
    maxHeight: '84%',
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderCurve: 'continuous',
    padding: SPACING.mld,
    paddingTop: SPACING.smd,
    gap: SPACING.md,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: RADII.full,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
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
    gap: SPACING.sm,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
});
