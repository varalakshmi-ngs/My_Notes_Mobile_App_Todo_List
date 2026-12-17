import { QueryClient } from '@tanstack/react-query';

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => {
          const status = (error as { apiError?: { status?: number } })?.apiError
            ?.status;
          if (
            status !== undefined &&
            status >= 400 &&
            status < 500 &&
            status !== 429
          ) {
            return false;
          }
          return failureCount < 1;
        },
        staleTime: 15_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
}
