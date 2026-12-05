import { AsyncLocalStorage } from 'node:async_hooks';

export interface DatabaseRequestScope {
  database?: unknown;
  close: Set<() => Promise<void>>;
}

// entrypoint را Wrangler و برنامه را Next جدا bundle می‌کنند؛ این کلید مشترک
// تضمین می‌کند هر دو از همان AsyncLocalStorage استفاده کنند.
const globals = globalThis as unknown as {
  __ppmpDatabaseRequestStorage?: AsyncLocalStorage<DatabaseRequestScope>;
};
export const databaseRequestStorage = globals.__ppmpDatabaseRequestStorage ??=
  new AsyncLocalStorage<DatabaseRequestScope>();
