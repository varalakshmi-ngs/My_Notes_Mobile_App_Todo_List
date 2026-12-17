import { Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import * as Keychain from 'react-native-keychain';
import { MOBILE_ENV } from '../../shared/constants/env';
import { generateSecureUuid } from '../../shared/security/idGenerator';

export interface DeviceMetadataPayload {
  installationId: string;
  deviceId: string;
  deviceName: string;
  deviceModel: string;
  platform: 'android' | 'ios' | 'unknown';
  osVersion: string;
  appVersion: string;
}

const INSTALLATION_ACCOUNT = 'nuhvin-installation-id';
const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getInstallationServiceName(): string {
  return `com.nuhvin.todo.installation.${MOBILE_ENV.appEnv}`;
}

class DeviceIdentityService {
  private cachedInstallationId: string | null = null;
  private inflightPromise: Promise<string> | null = null;

  public async getOrCreateInstallationId(): Promise<string> {
    if (this.cachedInstallationId !== null) {
      return this.cachedInstallationId;
    }
    if (this.inflightPromise !== null) {
      return this.inflightPromise;
    }

    this.inflightPromise = (async () => {
      const service = getInstallationServiceName();
      try {
        const existing = await Keychain.getGenericPassword({ service });
        if (existing !== false && UUID_V4_PATTERN.test(existing.password)) {
          this.cachedInstallationId = existing.password;
          return existing.password;
        }
      } catch {
        // Fall through to generate a new secure installation UUID
      }

      const freshId = generateSecureUuid();
      try {
        await Keychain.setGenericPassword(INSTALLATION_ACCOUNT, freshId, {
          service,
          accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
        });
      } catch {
        // Keep in-memory for this session even if Keychain write is temporarily unavailable
      }
      this.cachedInstallationId = freshId;
      return freshId;
    })().finally(() => {
      this.inflightPromise = null;
    });

    return this.inflightPromise;
  }

  public async getDeviceMetadata(): Promise<DeviceMetadataPayload> {
    const installationId = await this.getOrCreateInstallationId();
    const platform: 'android' | 'ios' | 'unknown' =
      Platform.OS === 'android'
        ? 'android'
        : Platform.OS === 'ios'
          ? 'ios'
          : 'unknown';

    let deviceName = platform === 'ios' ? 'iPhone' : 'Android device';
    try {
      const resolvedName = await DeviceInfo.getDeviceName();
      if (typeof resolvedName === 'string' && resolvedName.trim().length > 0) {
        deviceName = resolvedName.trim().slice(0, 128);
      }
    } catch {
      // Safe fallback
    }

    const deviceModel = (DeviceInfo.getModel() || 'Unknown model').slice(0, 128);
    const osVersion = (DeviceInfo.getSystemVersion() || 'Unknown').slice(0, 64);
    const appVersion = (DeviceInfo.getVersion() || '0.0.1').slice(0, 64);

    return {
      installationId,
      deviceId: installationId,
      deviceName,
      deviceModel,
      platform,
      osVersion,
      appVersion,
    };
  }
}

export const deviceIdentityService = new DeviceIdentityService();
