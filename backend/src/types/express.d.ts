import 'express';
import type { SafeUserDto } from '../models/User.model.js';

export interface AuthenticatedUserContext {
  userId: string;
  sessionFamilyId: string;
  credentialVersion: number;
  user: SafeUserDto;
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthenticatedUserContext;
    }
  }
}

export {};
