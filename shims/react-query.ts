/*
 * `@tanstack/react-query` for the shared modules: everything from query-core
 * (the classes and helpers they use outside components), plus the React hooks
 * as stand-ins that fail loudly. Zenith never calls those hooks.
 */
export * from '@tanstack/query-core'

function hook(name: string) {
  return (): never => {
    throw new Error(`React Query ${name} called in Zenith`)
  }
}

/** react-query's identity helper for typed query options; plain at runtime. */
export function queryOptions<T>(options: T): T {
  return options
}
export function infiniteQueryOptions<T>(options: T): T {
  return options
}

export const useQueryClient = hook('useQueryClient')
export const useQuery = hook('useQuery')
export const useQueries = hook('useQueries')
export const useInfiniteQuery = hook('useInfiniteQuery')
export const useMutation = hook('useMutation')
export const useIsFetching = hook('useIsFetching')
export const useIsMutating = hook('useIsMutating')
export const useSuspenseQuery = hook('useSuspenseQuery')
export const QueryClientProvider = hook('QueryClientProvider')
