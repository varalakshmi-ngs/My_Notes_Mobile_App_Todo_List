import type { Request, Response } from 'express';
import { requireAuthUserId } from '../middleware/authorize.js';
import type { NotificationService } from '../services/notification.service.js';
import { sendSuccess } from '../utils/ApiError.js';
import type { RegisterPushTokenBodyInput } from '../validators/device.validator.js';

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
