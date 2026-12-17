import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Reanimated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { AppIcon } from '../../../shared/components/AppIcon';
import { ConfettiBurst } from '../../../shared/components/MotionPrimitives';
import {
  MOTION,
  RADII,
  SPACING,
  getCategoryTone,
  useAppTheme,
  useReducedMotion,
} from '../../../shared/theme/theme';
import {
  formatDisplayDateTime,
  isTaskOverdue,
} from '../../../shared/utils/dateTime';
import { triggerHaptic } from '../../../shared/utils/haptics';
import type { TaskDto, TaskPriority, TaskStatus } from '../types/task.types';

export interface TaskCardProps {
  task: TaskDto;
  onPress: (task: TaskDto) => void;
  onToggleComplete?: (task: TaskDto) => void;
  onDelete?: (task: TaskDto) => void;
  testID?: string;
}

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  completed: 'Completed',
};

export function TaskCard({
  task,
  onPress,
  onToggleComplete,
  onDelete,
  testID,
}: TaskCardProps) {
  const { colors, typography, cardElevation, isDark } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const overdue = isTaskOverdue(task);
  const isCompleted = task.status === 'completed';

  const checkScale = useRef(new Animated.Value(isCompleted ? 1 : 0)).current;
  const wasCompletedRef = useRef(isCompleted);
  const [burstActive, setBurstActive] = useState(false);

  const swipeX = useSharedValue(0);

  useEffect(() => {
    if (isCompleted && !wasCompletedRef.current) {
      setBurstActive(true);
      const t = setTimeout(() => setBurstActive(false), 600);
      wasCompletedRef.current = isCompleted;
      return () => clearTimeout(t);
    }
    wasCompletedRef.current = isCompleted;
    return undefined;
  }, [isCompleted]);

  useEffect(() => {
    if (reduceMotion) {
      checkScale.setValue(isCompleted ? 1 : 0);
      return;
    }
    Animated.spring(checkScale, {
      toValue: isCompleted ? 1 : 0,
      useNativeDriver: Platform.OS !== 'web',
      friction: 6,
      tension: 160,
    }).start();
  }, [checkScale, isCompleted, reduceMotion]);

  // One signal for priority: checkbox ring color (Todoist style)
  const priorityRingColor =
    task.priority === 'high'
      ? colors.priorityHighDot
      : task.priority === 'medium'
        ? colors.priorityMediumDot
        : colors.priorityLowDot;

  const categoryTone =
    task.category !== null && task.category.length > 0
      ? getCategoryTone(task.category, isDark)
      : null;

  const triggerComplete = useCallback(() => {
    if (!isCompleted && onToggleComplete !== undefined) {
      triggerHaptic('success');
      onToggleComplete(task);
    }
  }, [isCompleted, onToggleComplete, task]);

  const triggerDelete = useCallback(() => {
    if (onDelete !== undefined) {
      triggerHaptic('medium');
      onDelete(task);
    }
  }, [onDelete, task]);

  const panGesture = useMemo(() => {
    const canSwipeRight = !isCompleted && onToggleComplete !== undefined;
    const canSwipeLeft = onDelete !== undefined;
    return Gesture.Pan()
      .enabled(Platform.OS !== 'web' && (canSwipeRight || canSwipeLeft))
      .activeOffsetX([-20, 20])
      .failOffsetY([-12, 12])
      .onUpdate(e => {
        if (e.translationX > 0 && !canSwipeRight) {
          swipeX.value = 0;
          return;
        }
        if (e.translationX < 0 && !canSwipeLeft) {
          swipeX.value = 0;
          return;
        }
        swipeX.value = Math.max(-110, Math.min(110, e.translationX));
      })
      .onEnd(e => {
        if (e.translationX > 72 && canSwipeRight) {
          runOnJS(triggerComplete)();
        } else if (e.translationX < -72 && canSwipeLeft) {
          runOnJS(triggerDelete)();
        }
        swipeX.value = withSpring(0, { damping: 18, stiffness: 240 });
      });
  }, [
    isCompleted,
    onDelete,
    onToggleComplete,
    swipeX,
    triggerComplete,
    triggerDelete,
  ]);

  const swipeCardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: swipeX.value }],
  }));

  const content = (
    <Reanimated.View style={swipeCardStyle}>
      <View
        style={[
          styles.rowContainer,
          cardElevation,
          {
            backgroundColor: colors.surface,
            borderColor: isDark ? colors.border : 'transparent',
            borderWidth: isDark ? 1 : 0,
            opacity: isCompleted ? 0.55 : 1,
          },
        ]}
      >
        {onToggleComplete !== undefined ? (
          <Pressable
            onPress={triggerComplete}
            disabled={isCompleted}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isCompleted, disabled: isCompleted }}
            accessibilityLabel={
              isCompleted
                ? `${task.title} completed`
                : `Mark ${task.title} completed`
            }
            testID={`task-complete-toggle-${task.id}`}
            style={({ pressed }) => [
              styles.checkTouchTarget,
              pressed && !isCompleted ? styles.checkPressed : null,
              Platform.OS === 'web' && !isCompleted
                ? ({ cursor: 'pointer' } as object)
                : null,
            ]}
          >
            <View style={styles.checkWrap}>
              <ConfettiBurst active={burstActive} />
              <View
                style={[
                  styles.checkCircle,
                  {
                    borderColor: isCompleted
                      ? colors.primary
                      : priorityRingColor,
                    backgroundColor: isCompleted
                      ? colors.primary
                      : 'transparent',
                  },
                ]}
              >
                {isCompleted ? (
                  <Animated.View style={{ transform: [{ scale: checkScale }] }}>
                    <AppIcon name="check" size={15} color={colors.primaryText} />
                  </Animated.View>
                ) : null}
              </View>
            </View>
          </Pressable>
        ) : null}

        <Pressable
          testID={testID ?? `task-card-${task.id}`}
          onPress={() => onPress(task)}
          accessibilityRole="button"
          accessibilityLabel={`${task.title}, ${STATUS_LABELS[task.status]}, ${
            PRIORITY_LABELS[task.priority]
          } priority${overdue ? ', overdue' : ''}`}
          style={({ pressed }) => [
            styles.mainPress,
            onToggleComplete === undefined ? styles.mainPressNoCheck : null,
            pressed
              ? {
                  backgroundColor: colors.surfaceMuted,
                  transform: [{ scale: 0.98 }],
                }
              : null,
            Platform.OS === 'web'
              ? ({
                  cursor: 'pointer',
                  transition: `background-color ${MOTION.fast}ms ease-out`,
                } as object)
              : null,
          ]}
        >
          <Text
            style={[
              styles.title,
              { color: colors.textPrimary },
              isCompleted
                ? [styles.titleCompleted, { color: colors.textSecondary }]
                : null,
            ]}
            numberOfLines={2}
          >
            {task.title}
          </Text>

          {/* Max 2 metadata items: due time + category dot/label */}
          <View style={styles.metaRow}>
            <Text
              style={[
                typography.caption,
                styles.dueText,
                { color: overdue ? colors.errorText : colors.textTertiary },
                overdue ? styles.overdueText : null,
              ]}
              numberOfLines={1}
            >
              {formatDisplayDateTime(task.dueDate)}
            </Text>

            {task.category !== null &&
            task.category.length > 0 &&
            categoryTone !== null ? (
              <View style={styles.categoryInline}>
                <View
                  style={[
                    styles.categoryDot,
                    { backgroundColor: categoryTone.dot },
                  ]}
                />
                <Text
                  style={[typography.caption, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {task.category}
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>
      </View>
    </Reanimated.View>
  );

  if (Platform.OS === 'web') {
    return content;
  }

  return (
    <View style={styles.swipeOuter}>
      <GestureDetector gesture={panGesture}>{content}</GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  swipeOuter: {
    position: 'relative',
  },
  rowContainer: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  checkTouchTarget: {
    minWidth: 52,
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: SPACING.sm,
  },
  checkPressed: {
    opacity: 0.7,
  },
  checkWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircle: {
    width: 28,
    height: 28,
    borderRadius: RADII.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainPress: {
    flex: 1,
    paddingVertical: SPACING.md,
    paddingRight: SPACING.md,
    paddingLeft: SPACING.xs,
    gap: 5,
  },
  mainPressNoCheck: {
    paddingLeft: SPACING.md,
  },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  titleCompleted: {
    textDecorationLine: 'line-through',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.smd,
  },
  dueText: {
    fontWeight: '500',
  },
  overdueText: {
    fontWeight: '700',
  },
  categoryInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  categoryDot: {
    width: 7,
    height: 7,
    borderRadius: RADII.full,
  },
});
