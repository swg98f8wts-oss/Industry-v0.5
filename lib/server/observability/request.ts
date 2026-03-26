import { observeAsync } from '@/lib/server/observability/store'

export async function observeRoute<T>(routeName: string, run: () => Promise<T>) {
  return observeAsync(`route.${routeName}`, run)
}

