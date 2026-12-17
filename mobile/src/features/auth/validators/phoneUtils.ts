import {
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';

export interface CountryDialOption {
  code: CountryCode | 'OTHER';
  name: string;
  dialCode: string;
  example: string;
}

export const COUNTRY_DIAL_OPTIONS: CountryDialOption[] = [
  { code: 'IN', name: 'India', dialCode: '+91', example: '98765 43210' },
  {
    code: 'US',
    name: 'United States',
    dialCode: '+1',
    example: '415 555 2671',
  },
  { code: 'CA', name: 'Canada', dialCode: '+1', example: '416 555 0198' },
  {
    code: 'GB',
    name: 'United Kingdom',
    dialCode: '+44',
    example: '20 7946 0958',
  },
  {
    code: 'AE',
    name: 'United Arab Emirates',
    dialCode: '+971',
    example: '50 123 4567',
  },
  { code: 'SG', name: 'Singapore', dialCode: '+65', example: '8123 4567' },
  { code: 'AU', name: 'Australia', dialCode: '+61', example: '412 345 678' },
  { code: 'DE', name: 'Germany', dialCode: '+49', example: '151 23456789' },
  { code: 'FR', name: 'France', dialCode: '+33', example: '6 12 34 56 78' },
  { code: 'JP', name: 'Japan', dialCode: '+81', example: '90 1234 5678' },
  { code: 'BR', name: 'Brazil', dialCode: '+55', example: '11 91234 5678' },
  { code: 'ZA', name: 'South Africa', dialCode: '+27', example: '82 123 4567' },
  { code: 'NG', name: 'Nigeria', dialCode: '+234', example: '802 123 4567' },
  { code: 'KE', name: 'Kenya', dialCode: '+254', example: '712 345678' },
  {
    code: 'OTHER',
    name: 'Other international (+)',
    dialCode: '+',
    example: '+821012345678',
  },
];

export const DEFAULT_COUNTRY_OPTION = COUNTRY_DIAL_OPTIONS[0];

export function parsePhoneWithCountry(
  rawInput: string,
  countryCode: string,
): { ok: true; e164: string } | { ok: false; message: string } {
  const trimmed = rawInput.trim();
  if (trimmed.length === 0) {
    return { ok: false, message: 'Phone number is required' };
  }

  const normalized = trimmed.replace(/[\s().-]+/g, '');
  if (normalized.startsWith('+')) {
    const parsed = parsePhoneNumberFromString(normalized);
    if (parsed !== undefined && parsed.isValid()) {
      return { ok: true, e164: parsed.number };
    }
    return { ok: false, message: 'Enter a valid phone number' };
  }

  if (countryCode === 'OTHER') {
    const withPlus = `+${normalized.replace(/^\+/, '')}`;
    const parsed = parsePhoneNumberFromString(withPlus);
    if (parsed !== undefined && parsed.isValid()) {
      return { ok: true, e164: parsed.number };
    }
    return {
      ok: false,
      message: 'Include country code starting with + (e.g. +821012345678)',
    };
  }

  const parsed = parsePhoneNumberFromString(
    trimmed,
    countryCode as CountryCode,
  );
  if (parsed !== undefined && parsed.isValid()) {
    return { ok: true, e164: parsed.number };
  }
  return { ok: false, message: 'Enter a valid phone number' };
}
