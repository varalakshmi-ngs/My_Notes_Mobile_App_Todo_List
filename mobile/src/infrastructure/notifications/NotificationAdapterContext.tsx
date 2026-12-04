import React, { createContext, useContext, type ReactNode } from 'react';
import {
  defaultNotificationAdapter,
  type NotificationAdapter,
} from './notificationAdapter';

const NotificationAdapterContext = createContext<NotificationAdapter>(
  defaultNotificationAdapter,
);

export function NotificationAdapterProvider({
  adapter = defaultNotificationAdapter,
  children,
}: {
  adapter?: NotificationAdapter;
  children: ReactNode;
}) {
  return (
    <NotificationAdapterContext.Provider value={adapter}>
      {children}
    </NotificationAdapterContext.Provider>
  );
}

export function useNotificationAdapter(): NotificationAdapter {
  return useContext(NotificationAdapterContext);
}
