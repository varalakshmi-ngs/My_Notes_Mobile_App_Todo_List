import { createHash, randomBytes, randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import { SignJWT, jwtVerify } from 'jose';
import type { AppEnv } from '../config/env.js';

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 65_536, // 64 MiB
  timeCost: 3,
  parallelism: 1,
} as const;

let dummyHashPromise: Promise<string> | undefined;

function getDummyPasswordHash(): Promise<string> {
  if (dummyHashPromise === undefined) {
    dummyHashPromise = argon2.hash('nuhvin-timing-parity-dummy-password-v1', ARGON2_OPTIONS);
  }
  return dummyHashPromise;
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, candidate: string): Promise<boolean> {
  return argon2.verify(passwordHash, candidate);
}

export async function verifyDummyPassword(candidate: string): Promise<void> {
  const dummyHash = await getDummyPasswordHash();
  await argon2.verify(dummyHash, candidate).catch(() => false);
}

export function generateOpaqueToken(byteLength = 48): string {
  return randomBytes(byteLength).toString('base64url');
}

export function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

export interface AccessJwtClaims {
  sub: string;
  sid: string;
  cv: number;
}

const textEncoder = new TextEncoder();

export async function issueAccessJwt(claims: AccessJwtClaims, env: AppEnv): Promise<string> {
  const signingKey = textEncoder.encode(env.JWT_ACCESS_SECRET);
  return new SignJWT({
    sid: claims.sid,
    cv: claims.cv,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.sub)
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(signingKey);
}

export async function verifyAccessJwt(token: string, env: AppEnv): Promise<AccessJwtClaims | null> {
  const candidateSecrets = [env.JWT_ACCESS_SECRET, ...env.JWT_ACCESS_PREVIOUS_SECRETS];

  for (const secret of candidateSecrets) {
    try {
      const { payload } = await jwtVerify(token, textEncoder.encode(secret), {
        algorithms: ['HS256'],
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
      });

      const sub = payload.sub;
      const sid = payload.sid;
      const cv = payload.cv;

      if (
        typeof sub === 'string' &&
        sub.length > 0 &&
        typeof sid === 'string' &&
        sid.length > 0 &&
        typeof cv === 'number' &&
        Number.isInteger(cv) &&
        cv >= 1
      ) {
        return { sub, sid, cv };
      }
      return null;
    } catch {
      // Try next rotated secret if signature/key failed
    }
  }

  return null;
}
