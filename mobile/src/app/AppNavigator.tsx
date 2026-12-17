import React from 'react';
import { useWindowDimensions } from 'react-native';
import type { NavigatorScreenParams } from '@react-navigation/native';
import {
  createBottomTabNavigator,
  type BottomTabBarProps,
} from '@react-navigation/bottom-tabs';
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { useAuth } from '../features/auth/hooks/useAuth';
import { ForgotPasswordScreen } from '../features/auth/screens/ForgotPasswordScreen';
import { RegisterScreen } from '../features/auth/screens/RegisterScreen';
import { ResetPasswordScreen } from '../features/auth/screens/ResetPasswordScreen';
import { SignInScreen } from '../features/auth/screens/SignInScreen';
import { DashboardScreen } from '../features/dashboard/screens/DashboardScreen';
import { BootstrapScreen } from '../features/foundation/screens/BootstrapScreen';
import { NotificationsScreen } from '../features/notifications/NotificationsScreen';
import { ProfileSettingsScreen } from '../features/profile/screens/ProfileSettingsScreen';
import { SignedInDevicesScreen } from '../features/profile/screens/SignedInDevicesScreen';
import { NotificationPreferencesScreen } from '../features/reminders/screens/NotificationPreferencesScreen';
import { ReminderEditorScreen } from '../features/reminders/screens/ReminderEditorScreen';
import { ReminderListScreen } from '../features/reminders/screens/ReminderListScreen';
import type { ReminderDto } from '../features/reminders/types/reminder.types';
import { TaskDetailScreen } from '../features/tasks/screens/TaskDetailScreen';
import { TaskFormScreen } from '../features/tasks/screens/TaskFormScreen';
import { TaskListScreen } from '../features/tasks/screens/TaskListScreen';
import type { TaskDto, TaskStatus } from '../features/tasks/types/task.types';
import { LAYOUT, useAppTheme } from '../shared/theme/theme';
import { ResponsiveTabBar } from './ResponsiveTabBar';

export type BootstrapStackParamList = {
  Bootstrap: undefined;
};

export type AuthStackParamList = {
  SignIn: { prefilledEmail?: string; bannerMessage?: string } | undefined;
  Register: undefined;
  ForgotPassword: undefined;
  ResetPassword: undefined;
  DevHealth: undefined;
};

export type MainTabParamList = {
  HomeTab: undefined;
  TasksTab:
    | {
        initialOverdueOnly?: boolean;
        initialStatusFilter?: TaskStatus | 'all';
        filterNonce?: number;
      }
    | undefined;
  RemindersTab: { taskId?: string; taskTitle?: string } | undefined;
  ProfileTab: undefined;
};

export type AppStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  TaskDetail: { taskId: string };
  TaskForm:
    | { mode: 'create' }
    | { mode: 'edit'; taskId: string; initialTask?: TaskDto };
  ReminderList: { taskId?: string; taskTitle?: string } | undefined;
  ReminderEditor:
    | { mode: 'create'; taskId?: string; taskTitle?: string }
    | { mode: 'edit'; reminderId: string; initialReminder?: ReminderDto };
  Notifications: undefined;
  NotificationPreferences: undefined;
  SignedInDevices: undefined;
};

const BootstrapStack = createNativeStackNavigator<BootstrapStackParamList>();
const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const MainTabs = createBottomTabNavigator<MainTabParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();

function MainTabNavigator() {
  const { width } = useWindowDimensions();
  const { colors } = useAppTheme();
  const isWide = width >= LAYOUT.wideBreakpoint;

  const renderTabBar = (props: BottomTabBarProps) => (
    <ResponsiveTabBar {...props} isWide={isWide} />
  );

  return (
    <MainTabs.Navigator
      initialRouteName="HomeTab"
      tabBar={renderTabBar}
      screenOptions={{
        headerShown: false,
        tabBarPosition: isWide ? 'left' : 'bottom',
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <MainTabs.Screen
        name="HomeTab"
        component={DashboardScreen}
        options={{ title: 'Home', tabBarAccessibilityLabel: 'Home' }}
      />
      <MainTabs.Screen
        name="TasksTab"
        component={TaskListScreen}
        options={{ title: 'Tasks', tabBarAccessibilityLabel: 'Tasks' }}
      />
      <MainTabs.Screen
        name="RemindersTab"
        component={ReminderListScreen}
        options={{ title: 'Reminders', tabBarAccessibilityLabel: 'Reminders' }}
      />
      <MainTabs.Screen
        name="ProfileTab"
        component={ProfileSettingsScreen}
        options={{ title: 'Profile', tabBarAccessibilityLabel: 'Profile' }}
      />
    </MainTabs.Navigator>
  );
}

export interface AppNavigatorProps {
  enableHealthProbe?: boolean;
}

export function AppNavigator({ enableHealthProbe }: AppNavigatorProps) {
  const { status } = useAuth();
  const { colors, typography } = useAppTheme();
  const isDevDiagnosticEnabled =
    enableHealthProbe ?? (typeof __DEV__ !== 'undefined' ? __DEV__ : false);

  if (status === 'bootstrapping' || status === 'bootstrap_error') {
    return (
      <BootstrapStack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <BootstrapStack.Screen name="Bootstrap" options={{ title: 'To-Do' }}>
          {() => (
            <BootstrapScreen
              mode="bootstrap"
              enableHealthProbe={isDevDiagnosticEnabled}
            />
          )}
        </BootstrapStack.Screen>
      </BootstrapStack.Navigator>
    );
  }

  if (status === 'authenticated') {
    return (
      <AppStack.Navigator
        initialRouteName="MainTabs"
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.textPrimary,
          headerTitleStyle: {
            color: colors.textPrimary,
            fontFamily: typography.headline.fontFamily,
            fontSize: 17,
            fontWeight: '600',
          },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <AppStack.Screen
          name="MainTabs"
          component={MainTabNavigator}
          options={{ headerShown: false, title: 'To-Do' }}
        />
        <AppStack.Screen
          name="TaskDetail"
          component={TaskDetailScreen}
          options={{ title: 'Task Details' }}
        />
        <AppStack.Screen
          name="TaskForm"
          component={TaskFormScreen}
          options={({ route }) => ({
            title: route.params.mode === 'edit' ? 'Edit Task' : 'New Task',
          })}
        />
        <AppStack.Screen
          name="ReminderList"
          component={
            ReminderListScreen as unknown as React.ComponentType<
              NativeStackScreenProps<AppStackParamList, 'ReminderList'>
            >
          }
          options={{ title: 'Task Reminders' }}
        />
        <AppStack.Screen
          name="ReminderEditor"
          component={ReminderEditorScreen}
          options={({ route }) => ({
            title:
              route.params.mode === 'edit' ? 'Edit Reminder' : 'New Reminder',
          })}
        />
        <AppStack.Screen
          name="Notifications"
          component={NotificationsScreen}
          options={{ title: 'Notifications' }}
        />
        <AppStack.Screen
          name="NotificationPreferences"
          component={NotificationPreferencesScreen}
          options={{ title: 'Notification Settings' }}
        />
        <AppStack.Screen
          name="SignedInDevices"
          component={SignedInDevicesScreen}
          options={{ title: 'Signed-in devices' }}
        />
      </AppStack.Navigator>
    );
  }

  return (
    <AuthStack.Navigator
      initialRouteName="SignIn"
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: {
          color: colors.textPrimary,
          fontFamily: typography.headline.fontFamily,
          fontSize: 17,
          fontWeight: '600',
        },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <AuthStack.Screen
        name="SignIn"
        component={SignInScreen}
        options={{ headerShown: false, title: 'Sign In' }}
      />
      <AuthStack.Screen
        name="Register"
        component={RegisterScreen}
        options={{ title: 'Create account' }}
      />
      <AuthStack.Screen
        name="ForgotPassword"
        component={ForgotPasswordScreen}
        options={{ title: 'Forgot password' }}
      />
      <AuthStack.Screen
        name="ResetPassword"
        component={ResetPasswordScreen}
        options={{ title: 'Reset password' }}
      />
      {isDevDiagnosticEnabled ? (
        <AuthStack.Screen name="DevHealth" options={{ title: 'Diagnostics' }}>
          {() => <BootstrapScreen mode="devHealth" enableHealthProbe />}
        </AuthStack.Screen>
      ) : null}
    </AuthStack.Navigator>
  );
}
