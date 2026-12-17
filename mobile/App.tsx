import React from 'react';
import { StatusBar, useColorScheme } from 'react-native';
import { AppNavigator } from './src/app/AppNavigator';
import { AppProviders } from './src/app/providers/AppProviders';
import { AppErrorBoundary } from './src/shared/components/AppErrorBoundary';

function App() {
  const isDarkMode = useColorScheme() === 'dark';

  return (
    <AppErrorBoundary>
      <AppProviders>
        <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
        <AppNavigator />
      </AppProviders>
    </AppErrorBoundary>
  );
}

export default App;
