import React, { useMemo } from 'react';
import { StatusBar, useColorScheme } from 'react-native';
import { AppNavigator } from '../mobile/src/app/AppNavigator';
import { AppProviders } from '../mobile/src/app/providers/AppProviders';
import { ApiClient } from '../mobile/src/infrastructure/api/apiClient';
import { SessionManager } from '../mobile/src/infrastructure/auth/sessionManager';
import { resolveExpoDemoEnv } from './src/config/expoEnv';
import { createNotificationAdapter } from './src/notifications/createNotificationAdapter';
import { createSessionStorage } from './src/storage/createSessionStorage';

function ExpoDemoApp() {
  const isDarkMode = useColorScheme() === 'dark';

  const runtime = useMemo(() => {
    const env = resolveExpoDemoEnv();
    const client = new ApiClient({ env });
    const storage = createSessionStorage(env.appEnv);
    const sessionManager = new SessionManager({
      apiClient: client,
      storage,
    });
    const notificationAdapter = createNotificationAdapter();
    return {
      client,
      storage,
      sessionManager,
      notificationAdapter,
    };
  }, []);

  return (
    <AppProviders
      client={runtime.client}
      storage={runtime.storage}
      sessionManager={runtime.sessionManager}
      notificationAdapter={runtime.notificationAdapter}
    >
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <AppNavigator />
    </AppProviders>
  );
}

export default ExpoDemoApp;
