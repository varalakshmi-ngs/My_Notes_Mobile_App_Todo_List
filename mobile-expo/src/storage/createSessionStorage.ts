import type { SecureSessionStorage } from '../../../mobile/src/infrastructure/storage/secureSessionStorage';
import type { MobileAppEnvironment } from '../../../mobile/src/shared/constants/env';
import { ExpoSecureSessionStorage } from './expoSecureSessionStorage';

export function createSessionStorage(
  appEnv: MobileAppEnvironment,
): SecureSessionStorage {
  return new ExpoSecureSessionStorage(appEnv);
}
