export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const PASSWORD_POLICY_HINT =
  'Use at least 8 characters (phrases and spaces are welcome).';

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
  return chars.every(ch => ch === first);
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

export function validateNewPassword(
  password: string,
  context?: { email?: string },
): { ok: true } | { ok: false; message: string } {
  if (
    password.length < PASSWORD_MIN_LENGTH ||
    password.trim().length < PASSWORD_MIN_LENGTH
  ) {
    return {
      ok: false,
      message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
    };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return {
      ok: false,
      message: `Password must not exceed ${PASSWORD_MAX_LENGTH} characters`,
    };
  }

  const lower = password.toLowerCase();
  const collapsed = lower.replace(/[\s_-]+/g, '');
  if (
    isSingleRepeatedChar(password) ||
    isSequentialPattern(collapsed) ||
    COMMON_LONG_PASSWORDS.has(lower) ||
    COMMON_LONG_PASSWORDS.has(collapsed)
  ) {
    return {
      ok: false,
      message: 'Choose a less common password that is harder to guess',
    };
  }

  if (context?.email !== undefined) {
    const emailLower = context.email.trim().toLowerCase();
    const localPart = emailLower.split('@')[0] ?? '';
    if (emailLower.length >= 4 && lower.includes(emailLower)) {
      return {
        ok: false,
        message: 'Password should not include your email address',
      };
    }
    if (localPart.length >= 5 && lower.includes(localPart)) {
      return {
        ok: false,
        message: 'Password should not include your email address',
      };
    }
  }

  return { ok: true };
}

export interface PasswordStrengthAssessment {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  guidance: string;
}

export function assessPasswordStrength(
  password: string,
  email?: string,
): PasswordStrengthAssessment {
  if (password.length === 0) {
    return {
      score: 0,
      label: 'Not set',
      guidance: PASSWORD_POLICY_HINT,
    };
  }

  const check = validateNewPassword(password, { email });
  if (password.length < PASSWORD_MIN_LENGTH) {
    return {
      score: 1,
      label: 'Too short',
      guidance: `Add ${PASSWORD_MIN_LENGTH - password.length} more character${
        PASSWORD_MIN_LENGTH - password.length === 1 ? '' : 's'
      } (${password.length}/${PASSWORD_MIN_LENGTH} minimum).`,
    };
  }

  if (!check.ok) {
    return {
      score: 1,
      label: 'Weak',
      guidance: check.message,
    };
  }

  const uniqueChars = new Set(Array.from(password)).size;
  const wordCount = password
    .trim()
    .split(/[\s_-]+/)
    .filter(w => w.length >= 2).length;

  if (
    password.length >= 16 ||
    (password.length >= 12 && uniqueChars >= 9) ||
    wordCount >= 3
  ) {
    return {
      score: 4,
      label: 'Strong',
      guidance: 'Strong length and variety.',
    };
  }

  if (password.length >= 12 || uniqueChars >= 8 || wordCount >= 2) {
    return {
      score: 3,
      label: 'Good',
      guidance: 'Good length. Adding extra words makes it even stronger.',
    };
  }

  return {
    score: 2,
    label: 'Fair',
    guidance: 'Meets minimum length. Longer passphrases are harder to guess.',
  };
}
