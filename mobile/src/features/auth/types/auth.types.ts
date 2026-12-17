export type UserStatus = 'active' | 'suspended' | 'deleted';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  isVerified: boolean;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokenBundle {
  user: SafeUser;
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  refreshExpiresAt: string;
}

export interface RefreshTokenBundle {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  refreshExpiresAt: string;
}

export interface StoredRefreshSession {
  refreshToken: string;
  refreshExpiresAt: string;
  user?: SafeUser;
  lastOnlineVerifiedAt?: string;
}

export type AuthSessionStatus =
  | 'bootstrapping'
  | 'authenticated'
  | 'unauthenticated'
  | 'bootstrap_error';

export interface AuthLogoutOutcome {
  serverRevoked: boolean;
  notice?: string;
}

export interface ApproximateLocationDto {
  city: string | null;
  region: string | null;
  country: string | null;
  status: 'resolved' | 'unavailable';
  displayLabel: string;
}

export interface SafeSessionDto {
  id: string;
  sessionId?: string;
  installationId?: string | null;
  deviceLabel: string;
  deviceName?: string | null;
  deviceModel?: string | null;
  platform?: 'android' | 'ios' | 'unknown';
  osVersion?: string | null;
  appVersion?: string | null;
  approximateLocation?: ApproximateLocationDto;
  initialSignInAt?: string;
  lastUsedAt: string;
  lastRefreshedAt?: string | null;
  status?: 'active';
  isCurrent: boolean;
}

export interface ActiveSessionsPage {
  items: SafeSessionDto[];
  activeCount?: number;
  maximumDevices?: number;
  page: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
}

export type LoginHistoryStatus =
  | 'active'
  | 'signed_out'
  | 'expired'
  | 'remotely_signed_out'
  | 'revoked';

export interface SafeLoginHistoryDto {
  id: string;
  sessionId: string;
  deviceName: string | null;
  deviceModel: string | null;
  platform: 'android' | 'ios' | 'unknown';
  osVersion: string | null;
  appVersion: string | null;
  approximateLocation: ApproximateLocationDto;
  loginAt: string;
  logoutAt: string | null;
  lastActiveAt: string;
  status: LoginHistoryStatus;
  isCurrent: boolean;
}

export interface LoginHistoryPage {
  items: SafeLoginHistoryDto[];
  page: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
}
