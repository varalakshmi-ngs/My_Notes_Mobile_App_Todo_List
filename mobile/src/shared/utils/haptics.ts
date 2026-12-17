import { Platform } from 'react-native';

export type HapticKind = 'light' | 'medium' | 'selection' | 'success';

type HapticModule = {
  trigger: (
    type: string,
    options?: { enableVibrateFallback?: boolean; ignoreAndroidSystemSettings?: boolean },
  ) => void;
};

let cachedHaptics: HapticModule | null | undefined;

function getHaptics(): HapticModule | null {
  if (Platform.OS === 'web') {
    return null;
  }
  if (cachedHaptics !== undefined) {
    return cachedHaptics;
  }
  try {
    cachedHaptics = require('react-native-haptic-feedback') as HapticModule;
  } catch {
    cachedHaptics = null;
  }
  return cachedHaptics;
}

const TYPE_MAP: Record<HapticKind, string> = {
  light: 'impactLight',
  medium: 'impactMedium',
  selection: 'selection',
  success: 'notificationSuccess',
};

export function triggerHaptic(kind: HapticKind = 'light'): void {
  const mod = getHaptics();
  if (!mod || typeof mod.trigger !== 'function') {
    return;
  }
  try {
    mod.trigger(TYPE_MAP[kind], {
      enableVibrateFallback: true,
      ignoreAndroidSystemSettings: false,
    });
  } catch {
    // Ignore haptic failures on unsupported devices.
  }
}
