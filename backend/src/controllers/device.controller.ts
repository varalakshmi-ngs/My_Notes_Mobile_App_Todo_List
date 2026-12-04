import type { Request, Response } from 'express';
import type { NotificationService } from '../services/notification.service.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import type { RegisterPushTokenBodyInput } from '../validators/device.validator.js';

function requireAuthUserId(req: Request): string {
  if (req.auth === undefined) {
    throw new ApiError(401, 'Authentication required', 'UNAUTHENTICATED');
  }
  return req.auth.userId;
}

export class DeviceController {
  constructor(private readonly notificationService: NotificationService) {}

  registerPushToken = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const body = req.body as RegisterPushTokenBodyInput;

    const device = await this.notificationService.registerPushToken({
      userId,
      body,
      requestId: req.requestId,
    });

    sendSuccess(res, {
      statusCode: 200,
      message: 'Device push token registered successfully',
      data: { device },
    });
  };

  revokePushToken = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const deviceId = String(req.params.deviceId);

    await this.notificationService.revokePushToken({
      userId,
      deviceId,
      requestId: req.requestId,
    });

    res.status(204).send();
  };
}
