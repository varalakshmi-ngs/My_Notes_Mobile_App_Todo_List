import nodemailer, { type Transporter } from 'nodemailer';
import type { AppEnv } from '../config/env.js';

export interface PasswordResetDeliveryPayload {
  toEmail: string;
  recipientName: string;
  resetToken: string;
  expiresAt: Date;
  requestId: string;
}

export interface RecoveryDeliveryAdapter {
  readonly isEnabled: boolean;
  sendPasswordReset(payload: PasswordResetDeliveryPayload): Promise<void>;
}

export class DisabledRecoveryDeliveryAdapter implements RecoveryDeliveryAdapter {
  public readonly isEnabled = false;

  sendPasswordReset(): Promise<void> {
    return Promise.reject(new Error('Password recovery delivery is disabled'));
  }
}

export class InMemoryRecoveryDeliveryAdapter implements RecoveryDeliveryAdapter {
  public readonly isEnabled = true;
  private readonly delivered: PasswordResetDeliveryPayload[] = [];

  sendPasswordReset(payload: PasswordResetDeliveryPayload): Promise<void> {
    this.delivered.push(payload);
    return Promise.resolve();
  }

  getDeliveries(): readonly PasswordResetDeliveryPayload[] {
    return this.delivered;
  }

  getLatestForEmail(email: string): PasswordResetDeliveryPayload | undefined {
    const normalized = email.trim().toLowerCase();
    for (let i = this.delivered.length - 1; i >= 0; i -= 1) {
      const item = this.delivered[i];
      if (item !== undefined && item.toEmail === normalized) {
        return item;
      }
    }
    return undefined;
  }

  clear(): void {
    this.delivered.length = 0;
  }
}

export class SmtpRecoveryDeliveryAdapter implements RecoveryDeliveryAdapter {
  public readonly isEnabled = true;
  private readonly transporter: Transporter;
  private readonly fromAddress: string;

  constructor(options: {
    host: string;
    port: number;
    secure: boolean;
    user: string | undefined;
    pass: string | undefined;
    from: string;
  }) {
    this.fromAddress = options.from;
    this.transporter = nodemailer.createTransport({
      host: options.host,
      port: options.port,
      secure: options.secure,
      ...(options.user !== undefined && options.pass !== undefined
        ? { auth: { user: options.user, pass: options.pass } }
        : {}),
    });
  }

  async sendPasswordReset(payload: PasswordResetDeliveryPayload): Promise<void> {
    await this.transporter.sendMail({
      from: this.fromAddress,
      to: payload.toEmail,
      subject: 'To-Do Password Recovery',
      text: [
        `Hello ${payload.recipientName},`,
        '',
        'Use the one-time recovery token below in the To-Do app to reset your password:',
        '',
        payload.resetToken,
        '',
        `This token expires at ${payload.expiresAt.toISOString()} and can only be used once.`,
        'If you did not request this, you can safely ignore this message.',
      ].join('\n'),
    });
  }
}

export function createRecoveryDeliveryAdapter(env: AppEnv): RecoveryDeliveryAdapter {
  if (env.PASSWORD_RECOVERY_MODE === 'disabled') {
    return new DisabledRecoveryDeliveryAdapter();
  }

  if (env.PASSWORD_RECOVERY_MODE === 'smtp') {
    if (env.SMTP_HOST === undefined || env.SMTP_FROM === undefined) {
      return new DisabledRecoveryDeliveryAdapter();
    }
    return new SmtpRecoveryDeliveryAdapter({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
      from: env.SMTP_FROM,
    });
  }

  return new InMemoryRecoveryDeliveryAdapter();
}
