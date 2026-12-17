module.exports = {
  preset: '@react-native/jest-preset',
  testTimeout: 15000,
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testMatch: ['**/__tests__/**/*.test.[jt]s?(x)', '**/src/**/*.test.[jt]s?(x)'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|react-native-screens|react-native-safe-area-context|react-native-svg|phosphor-react-native|lucide-react-native|react-native-reanimated|react-native-gesture-handler|react-native-worklets|uuid|@op-engineering/op-sqlite|react-native-device-info|@react-native-firebase)/)',
  ],
};
