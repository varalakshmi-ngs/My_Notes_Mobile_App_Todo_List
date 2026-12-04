import type { Request, Response } from 'express';
import type { AuthService } from '../services/auth.service.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import type {
  ForgotPasswordBodyInput,
  LoginBodyInput,
  LogoutBodyInput,
  RefreshBodyInput,
  RegisterBodyInput,
  ResetPasswordBodyInput,
} from '../validators/auth.validator.js';

function setNoStoreHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
}

export class AuthController {
  constructor(private readonly authService: AuthService) {}

  register = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as RegisterBodyInput;
    const user = await this.authService.register({
      name: body.name,
      email: body.email,
      password: body.password,
      phone: body.phone,
      requestId: req.requestId,
    });

    sendSuccess(res, {
      statusCode: 201,
      message: 'Account created successfully',
      data: { user },
    });
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as LoginBodyInput;
    const rawUserAgent = req.headers['user-agent'];
    const userAgent =
      typeof rawUserAgent === 'string' && rawUserAgent.trim().length > 0
        ? rawUserAgent.trim().slice(0, 256)
        : undefined;

    const bundle = await this.authService.login({
      email: body.email,
      password: body.password,
      ...(body.deviceId !== undefined ? { deviceId: body.deviceId } : {}),
      ...(userAgent !== undefined ? { userAgent } : {}),
      requestId: req.requestId,
    });

    setNoStoreHeaders(res);
    sendSuccess(res, {
      statusCode: 200,
      message: 'Signed in successfully',
      data: bundle,
    });
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as RefreshBodyInput;
    const bundle = await this.authService.refresh({
      refreshToken: body.refreshToken,
      requestId: req.requestId,
    });

    setNoStoreHeaders(res);
    sendSuccess(res, {
      statusCode: 200,
      message: 'Session refreshed successfully',
      data: bundle,
    });
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as LogoutBodyInput;
    await this.authService.logout({
      refreshToken: body.refreshToken,
      requestId: req.requestId,
    });

    setNoStoreHeaders(res);
    res.status(204).send();
  };

  me = (req: Request, res: Response): void => {
    if (req.auth === undefined) {
      throw new ApiError(401, 'Authentication required', 'UNAUTHENTICATED');
    }

    setNoStoreHeaders(res);
    sendSuccess(res, {
      statusCode: 200,
      message: 'Current user fetched successfully',
      data: { user: req.auth.user },
    });
  };

  forgotPassword = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as ForgotPasswordBodyInput;
    await this.authService.forgotPassword({
      email: body.email,
      requestId: req.requestId,
    });

    sendSuccess(res, {
      statusCode: 200,
      message:
        'If an eligible account exists for that email, recovery instructions have been sent.',
    });
  };

  resetPassword = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as ResetPasswordBodyInput;
    await this.authService.resetPassword({
      token: body.token,
      newPassword: body.newPassword,
      requestId: req.requestId,
    });

    setNoStoreHeaders(res);
    sendSuccess(res, {
      statusCode: 200,
      message: 'Password has been reset. Please sign in again.',
    });
  };
}
