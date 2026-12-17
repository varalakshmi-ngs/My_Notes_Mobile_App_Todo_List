import type { ReactNode } from 'react';

jest.mock('react-native-safe-area-context', () => {
  const mockReact = require('react');
  const actual = jest.requireActual('react-native-safe-area-context');
  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  const frame = { x: 0, y: 0, width: 390, height: 844 };
  return {
    ...actual,
    SafeAreaProvider: ({ children }: { children: ReactNode }) =>
      mockReact.createElement(
        actual.SafeAreaInsetsContext.Provider,
        { value: insets },
        mockReact.createElement(actual.SafeAreaFrameContext.Provider, { value: frame }, children),
      ),
    useSafeAreaInsets: () => insets,
    useSafeAreaFrame: () => frame,
  };
});

jest.mock('react-native-screens', () => {
  const actual = jest.requireActual('react-native-screens');
  return {
    ...actual,
    enableScreens: jest.fn(),
  };
});

jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'AccessibleWhenUnlockedThisDeviceOnly',
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AccessibleAfterFirstUnlockThisDeviceOnly',
  },
  getGenericPassword: jest.fn().mockResolvedValue(false),
  setGenericPassword: jest.fn().mockResolvedValue(true),
  resetGenericPassword: jest.fn().mockResolvedValue(true),
}));

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn().mockResolvedValue({
    isConnected: true,
    isInternetReachable: true,
  }),
}));

jest.mock('react-native-device-info', () => ({
  getDeviceName: jest.fn().mockResolvedValue('Test Device'),
  getModel: jest.fn(() => 'Test Model'),
  getSystemVersion: jest.fn(() => '16'),
  getVersion: jest.fn(() => '0.0.1'),
}));

jest.mock('@react-native-firebase/messaging', () => ({
  AuthorizationStatus: { AUTHORIZED: 1, PROVISIONAL: 2, DENIED: 0 },
  getMessaging: jest.fn(() => ({})),
  requestPermission: jest.fn().mockResolvedValue(0),
  getToken: jest.fn().mockResolvedValue(''),
  onTokenRefresh: jest.fn(() => jest.fn()),
  onMessage: jest.fn(() => jest.fn()),
  onNotificationOpenedApp: jest.fn(() => jest.fn()),
  getInitialNotification: jest.fn().mockResolvedValue(null),
}));

jest.mock('@op-engineering/op-sqlite', () => ({
  open: jest.fn(() => ({
    execute: jest.fn().mockResolvedValue({ rows: [] }),
    transaction: jest.fn(async (fn: (tx: unknown) => Promise<void>) => {
      await fn({ execute: jest.fn().mockResolvedValue({ rows: [] }) });
    }),
    close: jest.fn(),
  })),
}));

jest.mock('./src/database/accountDatabaseManager', () => ({
  accountDatabaseManager: {
    getActiveUserId: jest.fn(() => null),
    isOpenForUser: jest.fn(() => false),
    openForAccount: jest.fn().mockResolvedValue({}),
    requireDbForUser: jest.fn(() => {
      throw new Error('Mocked DB not open');
    }),
    runSerializedWrite: jest.fn(),
    closeCurrent: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('react-native-haptic-feedback', () => ({
  trigger: jest.fn(),
  HapticFeedbackTypes: {
    impactLight: 'impactLight',
    impactMedium: 'impactMedium',
    notificationSuccess: 'notificationSuccess',
    selection: 'selection',
  },
}));

jest.mock('react-native-reanimated', () => {
  const { View, Text, ScrollView } = require('react-native');
  const createAnimatedComponent = (Component: unknown) => Component;
  return {
    __esModule: true,
    default: {
      View,
      Text,
      ScrollView,
      createAnimatedComponent,
    },
    View,
    Text,
    ScrollView,
    createAnimatedComponent,
    useSharedValue: (initial: unknown) => ({ value: initial }),
    useAnimatedStyle: (fn: () => Record<string, unknown>) => fn(),
    useAnimatedProps: (fn: () => Record<string, unknown>) => fn(),
    useAnimatedScrollHandler: () => jest.fn(),
    useReducedMotion: () => false,
    withTiming: (val: unknown) => val,
    withSpring: (val: unknown) => val,
    withDelay: (_delay: number, val: unknown) => val,
    withRepeat: (val: unknown) => val,
    withSequence: (...vals: unknown[]) => vals[vals.length - 1],
    interpolate: (val: number) => val,
    interpolateColor: (val: number, _input: number[], output: string[]) =>
      val >= 0.5 ? output[1] : output[0],
    Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend' },
    Easing: {
      inOut: () => jest.fn(),
      out: () => jest.fn(),
      in: () => jest.fn(),
      cubic: jest.fn(),
      sin: jest.fn(),
      linear: jest.fn(),
    },
    FadeIn: { duration: () => ({ delay: () => undefined }), delay: () => undefined },
    FadeInDown: { duration: () => ({ delay: () => undefined }), delay: () => undefined },
    FadeInUp: { duration: () => ({ delay: () => undefined }), delay: () => undefined },
    SlideInRight: { duration: () => ({ delay: () => undefined }), delay: () => undefined },
    FadeOut: { duration: () => undefined },
    Layout: { springify: () => undefined },
    LinearTransition: { springify: () => undefined },
    runOnJS: (fn: (...args: unknown[]) => unknown) => fn,
  };
});

jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const { View } = require('react-native');
  const chainable = () => {
    const obj: Record<string, unknown> = {};
    const fn = () => obj;
    obj.onBegin = fn;
    obj.onUpdate = fn;
    obj.onEnd = fn;
    obj.onFinalize = fn;
    obj.activeOffsetX = fn;
    obj.failOffsetY = fn;
    obj.enabled = fn;
    return obj;
  };
  return {
    GestureHandlerRootView: ({ children, ...props }: { children?: React.ReactNode }) =>
      React.createElement(View, props, children),
    GestureDetector: ({ children }: { children?: React.ReactNode }) => children,
    Gesture: {
      Pan: chainable,
      Tap: chainable,
    },
    Directions: {},
    State: {},
  };
});

jest.mock('react-native-svg', () => {
  const React = require('react');
  const { View, Text } = require('react-native');
  const SvgMock = ({ children, ...props }: { children?: React.ReactNode }) =>
    React.createElement(View, props, children);
  const SvgTextMock = ({ children, ...props }: { children?: React.ReactNode }) =>
    React.createElement(Text, props, children);
  return {
    __esModule: true,
    default: SvgMock,
    Svg: SvgMock,
    Circle: SvgMock,
    Rect: SvgMock,
    Path: SvgMock,
    Text: SvgTextMock,
    Defs: SvgMock,
    LinearGradient: SvgMock,
    RadialGradient: SvgMock,
    Stop: SvgMock,
  };
});

jest.mock('lucide-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') {
          return true;
        }
        return (props: Record<string, unknown>) =>
          React.createElement(View, props);
      },
    },
  );
});

jest.mock('phosphor-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') {
          return true;
        }
        return (props: Record<string, unknown>) =>
          React.createElement(View, props);
      },
    },
  );
});
