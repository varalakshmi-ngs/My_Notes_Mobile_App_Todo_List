import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useToast } from '../../shared/components/ToastProvider';
import { useAuth } from '../auth/hooks/useAuth';
import { createReminderService } from '../reminders/services/reminderService';
import type {
  ReminderDto,
  ReminderStatus,
} from '../reminders/types/reminder.types';

export interface NotificationInboxItem {
  id: string;
  notificationKey: string;
  title: string;
  taskId: string | null;
  taskTitle: string | null;
  triggeredAt: string;
  timezone: string;
  status: ReminderStatus;
  repeatRule: string;
  isDueNow: boolean;
  isRead: boolean;
}

interface NotificationInboxContextValue {
  items: NotificationInboxItem[];
  unreadCount: number;
  isLoading: boolean;
  isRefetching: boolean;
  isError: boolean;
  error: unknown;
  refresh: () => Promise<void>;
  markAsRead: (notificationKey: string) => void;
  markAllAsRead: () => void;
}

const NotificationInboxContext =
  createContext<NotificationInboxContextValue | null>(null);

const memoryReadStore = new Map<string, Set<string>>();

function getStorageKey(userId: string): string {
  return `todo_notification_read_${userId}`;
}

function loadReadKeys(userId: string): Set<string> {
  if (!userId) {
    return new Set();
  }
  const existing = memoryReadStore.get(userId);
  if (existing) {
    return new Set(existing);
  }
  if (Platform.OS === 'web') {
    try {
      const storage = (
        globalThis as {
          localStorage?: { getItem?: (k: string) => string | null };
        }
      ).localStorage;
      const raw = storage?.getItem?.(getStorageKey(userId));
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const next = new Set(
            parsed.filter((v): v is string => typeof v === 'string'),
          );
          memoryReadStore.set(userId, next);
          return new Set(next);
        }
      }
    } catch {
      // Ignore storage failures
    }
  }
  return new Set();
}

function persistReadKeys(userId: string, keys: Set<string>): void {
  if (!userId) {
    return;
  }
  memoryReadStore.set(userId, new Set(keys));
  if (Platform.OS === 'web') {
    try {
      const storage = (
        globalThis as {
          localStorage?: { setItem?: (k: string, v: string) => void };
        }
      ).localStorage;
      const trimmed = Array.from(keys).slice(-200);
      storage?.setItem?.(getStorageKey(userId), JSON.stringify(trimmed));
    } catch {
      // Ignore storage failures
    }
  }
}

export function deriveNotificationItems(
  reminders: ReminderDto[],
  readKeys: Set<string>,
  nowMs: number,
): NotificationInboxItem[] {
  const byId = new Map<string, ReminderDto>();
  for (const r of reminders) {
    byId.set(r.id, r);
  }

  const items: NotificationInboxItem[] = [];
  for (const r of byId.values()) {
    const scheduledMs = Date.parse(r.scheduledAt);
    const isDueScheduled =
      r.status === 'scheduled' &&
      Number.isFinite(scheduledMs) &&
      scheduledMs <= nowMs;
    const hasTriggered = r.status === 'sent' || r.lastTriggeredAt !== null;

    if (!hasTriggered && !isDueScheduled) {
      continue;
    }

    const triggeredAt = r.lastTriggeredAt ?? r.scheduledAt;
    const notificationKey = `${r.id}:${triggeredAt}`;
    const resolvedTitle =
      r.taskTitle ??
      r.title ??
      (r.taskId !== null ? 'Task Reminder' : 'Reminder');
    items.push({
      id: r.id,
      notificationKey,
      title: resolvedTitle,
      taskId: r.taskId,
      taskTitle: r.taskTitle,
      triggeredAt,
      timezone: r.timezone,
      status: r.status,
      repeatRule: r.repeatRule,
      isDueNow: isDueScheduled && !hasTriggered,
      isRead: readKeys.has(notificationKey),
    });
  }

  items.sort((a, b) => Date.parse(b.triggeredAt) - Date.parse(a.triggeredAt));
  return items;
}

export function notificationInboxKeys(userId: string) {
  return ['notifications', userId, 'inbox'] as const;
}

export function NotificationInboxProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { status, user, client } = useAuth();
  const { showToast } = useToast();
  const userId = user?.id ?? '';
  const isAuthenticated = status === 'authenticated' && userId.length > 0;
  const service = useMemo(() => createReminderService(client), [client]);

  const [readKeys, setReadKeys] = useState<Set<string>>(() =>
    loadReadKeys(userId),
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const seenSessionKeysRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    setReadKeys(loadReadKeys(userId));
    seenSessionKeysRef.current = null;
  }, [userId]);

  const inboxQuery = useQuery({
    queryKey: notificationInboxKeys(userId),
    queryFn: async ({ signal }) => {
      const [sentPage, scheduledPage] = await Promise.all([
        service.fetchRemindersPage(
          { status: 'sent', sort: 'scheduledAt_desc', limit: 30 },
          signal,
        ),
        service.fetchRemindersPage(
          { status: 'scheduled', sort: 'scheduledAt_asc', limit: 30 },
          signal,
        ),
      ]);
      return [...sentPage.items, ...scheduledPage.items];
    },
    enabled: isAuthenticated,
    refetchInterval: isAuthenticated ? 15_000 : false,
  });

  const refetchInbox = inboxQuery.refetch;

  // Refresh due-time evaluation every 15s and on app foreground
  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    const maybeUnref = timer as unknown as { unref?: () => void };
    if (typeof maybeUnref.unref === 'function') {
      maybeUnref.unref();
    }
    const sub = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        setNowMs(Date.now());
        refetchInbox().catch(() => undefined);
      }
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [isAuthenticated, refetchInbox]);

  const items = useMemo(() => {
    if (!isAuthenticated || !inboxQuery.data) {
      return [];
    }
    return deriveNotificationItems(inboxQuery.data, readKeys, nowMs);
  }, [isAuthenticated, inboxQuery.data, readKeys, nowMs]);

  // Show an in-app toast when a new reminder notification arrives after initial load
  useEffect(() => {
    if (!isAuthenticated || !inboxQuery.isSuccess) {
      return;
    }
    if (seenSessionKeysRef.current === null) {
      seenSessionKeysRef.current = new Set(items.map(i => i.notificationKey));
      return;
    }
    const newlyArrived = items.filter(
      item =>
        !item.isRead && !seenSessionKeysRef.current?.has(item.notificationKey),
    );
    for (const item of items) {
      seenSessionKeysRef.current.add(item.notificationKey);
    }
    if (newlyArrived.length === 1) {
      showToast({
        message: `Reminder: ${newlyArrived[0].title}`,
        tone: 'info',
      });
    } else if (newlyArrived.length > 1) {
      showToast({
        message: `${newlyArrived.length} new reminder notifications`,
        tone: 'info',
      });
    }
  }, [isAuthenticated, inboxQuery.isSuccess, items, showToast]);

  const unreadCount = useMemo(
    () => items.filter(item => !item.isRead).length,
    [items],
  );

  const markAsRead = useCallback(
    (notificationKey: string) => {
      if (!userId) {
        return;
      }
      setReadKeys(prev => {
        if (prev.has(notificationKey)) {
          return prev;
        }
        const next = new Set(prev);
        next.add(notificationKey);
        persistReadKeys(userId, next);
        return next;
      });
    },
    [userId],
  );

  const markAllAsRead = useCallback(() => {
    if (!userId) {
      return;
    }
    setReadKeys(prev => {
      const next = new Set(prev);
      for (const item of items) {
        next.add(item.notificationKey);
      }
      persistReadKeys(userId, next);
      return next;
    });
  }, [userId, items]);

  const refresh = useCallback(async () => {
    setNowMs(Date.now());
    await refetchInbox();
  }, [refetchInbox]);

  const value = useMemo<NotificationInboxContextValue>(
    () => ({
      items,
      unreadCount,
      isLoading: inboxQuery.isPending,
      isRefetching: inboxQuery.isRefetching,
      isError: inboxQuery.isError,
      error: inboxQuery.error,
      refresh,
      markAsRead,
      markAllAsRead,
    }),
    [
      items,
      unreadCount,
      inboxQuery.isPending,
      inboxQuery.isRefetching,
      inboxQuery.isError,
      inboxQuery.error,
      refresh,
      markAsRead,
      markAllAsRead,
    ],
  );

  return (
    <NotificationInboxContext.Provider value={value}>
      {children}
    </NotificationInboxContext.Provider>
  );
}

export function useNotificationInbox(): NotificationInboxContextValue {
  const ctx = useContext(NotificationInboxContext);
  if (!ctx) {
    throw new Error(
      'useNotificationInbox must be used within a NotificationInboxProvider',
    );
  }
  return ctx;
}
