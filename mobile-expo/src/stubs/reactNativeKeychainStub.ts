export const ACCESSIBLE = {
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
} as const;

function unsupported(): never {
  throw new Error(
    'react-native-keychain is unavailable in Expo Go; use ExpoSecureSessionStorage.',
  );
}

export function getGenericPassword(): Promise<false> {
  return Promise.reject(new Error('Unavailable in Expo Go'));
}

export function setGenericPassword(): Promise<false> {
  return unsupported();
}

export function resetGenericPassword(): Promise<boolean> {
  return Promise.resolve(true);
}
