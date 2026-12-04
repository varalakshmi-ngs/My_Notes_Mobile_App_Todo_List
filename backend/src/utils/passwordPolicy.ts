export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const PASSWORD_LENGTH_MESSAGE = `Password must be between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters`;
export const PASSWORD_COMPROMISED_MESSAGE = 'Choose a less common password that is harder to guess';

const COMMON_LONG_PASSWORDS = new Set([
  'password',
  'password1',
  'password12',
  'password123',
  'passw0rd',
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  '987654321',
  'abcdefgh',
  'qwertyui',
  'qwerty123',
  'admin123',
  'administrator',
  'welcome1',
  'letmein1',
  'football',
  'iloveyou',
  'changeme',
  'trustno1',
  'sunshine',
  'princess',
  '123456789012345',
  '1234567890123456',
  '12345678901234567',
  '12345678901234567890',
  '098765432109876',
  'password1234567',
  'password12345678',
  'password123456789',
  'passwordpassword',
  'passw0rd1234567',
  'qwertyuiop12345',
  'qwertyuiopasdfg',
  'qwerty1234567890',
  'correcthorsebatterystaple',
  'iloveyou1234567',
  'welcome12345678',
  'welcome123456789',
  'admin1234567890',
  'administrator12',
  'letmein12345678',
  'football1234567',
  'monkey123456789',
  'abc123456789012',
  'abcdefghijklmno',
  'passphrase12345',
  'changeme1234567',
  'testpassword123',
]);

function isSingleRepeatedChar(value: string): boolean {
  const chars = Array.from(value);
  if (chars.length === 0) {
    return false;
  }
  const first = chars[0];
  return chars.every((ch) => ch === first);
}

function isSequentialPattern(lower: string): boolean {
  const digits = '01234567890123456789';
  const digitsRev = '98765432109876543210';
  const alpha = 'abcdefghijklmnopqrstuvwxyz';
  const qwerty = 'qwertyuiopasdfghjklzxcvbnm';
  return (
    digits.includes(lower) ||
    digitsRev.includes(lower) ||
    alpha.includes(lower) ||
    qwerty.includes(lower)
  );
}

export function checkPasswordPolicy(
  password: string,
  context?: { email?: string; name?: string },
): { ok: true } | { ok: false; message: string } {
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    return { ok: false, message: PASSWORD_LENGTH_MESSAGE };
  }

  const trimmed = password.trim();
  if (trimmed.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, message: PASSWORD_LENGTH_MESSAGE };
  }

  const lower = password.toLowerCase();
  const collapsed = lower.replace(/[\s_-]+/g, '');

  if (
    isSingleRepeatedChar(password) ||
    isSequentialPattern(collapsed) ||
    COMMON_LONG_PASSWORDS.has(lower) ||
    COMMON_LONG_PASSWORDS.has(collapsed)
  ) {
    return { ok: false, message: PASSWORD_COMPROMISED_MESSAGE };
  }

  if (context?.email !== undefined) {
    const emailLower = context.email.trim().toLowerCase();
    const localPart = emailLower.split('@')[0] ?? '';
    if (emailLower.length >= 4 && lower.includes(emailLower)) {
      return { ok: false, message: 'Password should not include your email address' };
    }
    if (localPart.length >= 5 && lower.includes(localPart)) {
      return { ok: false, message: 'Password should not include your email address' };
    }
  }

  return { ok: true };
}
