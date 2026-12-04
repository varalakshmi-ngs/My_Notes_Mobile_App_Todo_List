import React from 'react';
import { StatusBar, useColorScheme } from 'react-native';
import { AppNavigator } from './src/app/AppNavigator';
import { AppProviders } from './src/app/providers/AppProviders';

function App() {
  const isDarkMode = useColorScheme() === 'dark';

  return (
    <AppProviders>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <AppNavigator />
    </AppProviders>
  );
}

export default App;
