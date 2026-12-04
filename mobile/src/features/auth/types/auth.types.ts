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
