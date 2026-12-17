import { useEffect, useState } from 'react';
import { syncEngine, type SyncStatusSnapshot } from './syncEngine';

export function useSyncStatus(): SyncStatusSnapshot {
  const [status, setStatus] = useState<SyncStatusSnapshot>(() =>
    syncEngine.getSnapshot(),
  );

  useEffect(() => {
    setStatus(syncEngine.getSnapshot());
    return syncEngine.subscribe(setStatus);
  }, []);

  return status;
}
