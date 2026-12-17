import { useCallback, useEffect, useRef, useState } from 'react';
import {
  apiClient,
  type ApiClient,
} from '../../../infrastructure/api/apiClient';
import type { NormalizedApiError } from '../../../shared/types/api';
import {
  checkBackendHealth,
  type BackendHealthSummary,
} from '../services/healthService';

export type HealthProbeState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; summary: BackendHealthSummary }
  | { status: 'error'; error: NormalizedApiError };

export function useBackendHealthProbe(client: ApiClient = apiClient) {
  const [state, setState] = useState<HealthProbeState>({ status: 'idle' });
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const runProbe = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setState({ status: 'loading' });
    const result = await checkBackendHealth(client, controller.signal);

    if (controller.signal.aborted) {
      return;
    }

    if (result.ok) {
      setState({ status: 'success', summary: result.data });
      return;
    }

    setState({ status: 'error', error: result });
  }, [client]);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setState({ status: 'idle' });
  }, []);

  return {
    state,
    runProbe,
    reset,
  };
}
