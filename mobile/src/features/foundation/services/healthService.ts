import {
  apiClient,
  type ApiClient,
} from '../../../infrastructure/api/apiClient';
import type {
  ApiClientResult,
  HealthLiveData,
  HealthReadyData,
} from '../../../shared/types/api';

export interface BackendHealthSummary {
  liveStatus: 'live';
  readyStatus: 'ready';
  requestId: string | undefined;
}

export async function checkBackendHealth(
  client: ApiClient = apiClient,
  signal?: AbortSignal,
): Promise<ApiClientResult<BackendHealthSummary>> {
  const liveResult = await client.probeHealthLive(signal);
  if (!liveResult.ok) {
    return liveResult;
  }

  const readyResult = await client.probeHealthReady(signal);
  if (!readyResult.ok) {
    return readyResult;
  }

  const live: HealthLiveData = liveResult.data;
  const ready: HealthReadyData = readyResult.data;

  return {
    ok: true,
    status: readyResult.status,
    message: readyResult.message,
    requestId: readyResult.requestId ?? liveResult.requestId,
    data: {
      liveStatus: live.status,
      readyStatus: ready.status,
      requestId: readyResult.requestId ?? liveResult.requestId,
    },
  };
}
