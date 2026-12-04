import type { SecureSessionStorage } from '../../../mobile/src/infrastructure/storage/secureSessionStorage';
import type { MobileAppEnvironment } from '../../../mobile/src/shared/constants/env';
import { WebMemorySessionStorage } from './webMemorySessionStorage';

export function createSessionStorage(
  _appEnv: MobileAppEnvironment,
): SecureSessionStorage {
  return new WebMemorySessionStorage();
}
