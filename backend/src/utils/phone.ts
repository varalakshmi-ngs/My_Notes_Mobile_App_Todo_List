import { parsePhoneNumberFromString } from 'libphonenumber-js';

export type PhoneParseResult = { ok: true; e164: string } | { ok: false; message: string };

/**
 * Validates and normalizes an international phone number to E.164 (e.g. +919876543210).
 * Accepts formatted input containing spaces, parentheses, or hyphens when a valid
 * international calling prefix (+) is present.
 */
export function parseAndNormalizePhone(raw: string): PhoneParseResult {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, message: 'Phone number is required' };
  }
  if (!trimmed.startsWith('+')) {
    return {
      ok: false,
      message: 'Enter an international phone number starting with + and country code',
    };
  }
  if (trimmed.length > 32) {
    return { ok: false, message: 'Enter a valid phone number' };
  }

  const parsed = parsePhoneNumberFromString(trimmed);
  if (parsed === undefined || !parsed.isValid()) {
    return { ok: false, message: 'Enter a valid phone number' };
  }

  return { ok: true, e164: parsed.number };
}
