import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getDefaultNovaState,
  normalizePersistedNovaState,
  PersistedNovaState,
  saveNovaState,
} from './storage';

export const DEMO_TABLE_NAME = 'nova_demo_state';
export const DEMO_RECORD_ID = 'public-demo';

export type SyncStatusKind = 'connecting' | 'synced' | 'offline' | 'save_failed';

export interface SyncStatus {
  kind: SyncStatusKind;
  message: string;
  lastSyncedAt: string | null;
  isConfigured: boolean;
}

export interface RemoteDemoRow {
  id: string;
  state: unknown;
  updated_at: string | null;
}

export interface RemoteDemoAdapter {
  fetchState: () => Promise<{ row: RemoteDemoRow | null; error: string | null }>;
  saveState: (
    state: PersistedNovaState
  ) => Promise<{ updatedAt: string | null; error: string | null }>;
}

export function canonicalSerializeState(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalSerializeState(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((key) => obj[key] !== undefined)
    .sort();
  const entries = keys.map(
    (key) => `${JSON.stringify(key)}:${canonicalSerializeState(obj[key])}`
  );
  return `{${entries.join(',')}}`;
}

export function createSupabaseDemoAdapter(
  client: SupabaseClient
): RemoteDemoAdapter {
  return {
    async fetchState() {
      try {
        const { data, error } = await client
          .from(DEMO_TABLE_NAME)
          .select('id, state, updated_at')
          .eq('id', DEMO_RECORD_ID)
          .maybeSingle();

        if (error) {
          return { row: null, error: error.message };
        }
        return {
          row: data
            ? {
                id: String(data.id),
                state: data.state,
                updated_at:
                  typeof data.updated_at === 'string' ? data.updated_at : null,
              }
            : null,
          error: null,
        };
      } catch (err) {
        return {
          row: null,
          error: err instanceof Error ? err.message : 'Network error loading demo state',
        };
      }
    },

    async saveState(state: PersistedNovaState) {
      try {
        const { data, error } = await client
          .from(DEMO_TABLE_NAME)
          .upsert(
            {
              id: DEMO_RECORD_ID,
              state,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'id' }
          )
          .select('updated_at')
          .single();

        if (error) {
          return { updatedAt: null, error: error.message };
        }
        return {
          updatedAt:
            typeof data?.updated_at === 'string'
              ? data.updated_at
              : new Date().toISOString(),
          error: null,
        };
      } catch (err) {
        return {
          updatedAt: null,
          error: err instanceof Error ? err.message : 'Network error saving demo state',
        };
      }
    },
  };
}

interface QueuedSave {
  version: number;
  state: PersistedNovaState;
  serialized: string;
  force: boolean;
}

export interface NovaSyncCoordinatorOptions {
  adapter: RemoteDemoAdapter | null;
  saveLocal?: (state: PersistedNovaState) => void;
  loadDefault?: () => PersistedNovaState;
  onRemoteStateLoaded?: (state: PersistedNovaState) => void;
  onStatusChange?: (status: SyncStatus) => void;
}

export class NovaSyncCoordinator {
  private readonly adapter: RemoteDemoAdapter | null;
  private readonly saveLocal: (state: PersistedNovaState) => void;
  private readonly loadDefault: () => PersistedNovaState;
  private readonly onRemoteStateLoaded?: (state: PersistedNovaState) => void;
  private readonly onStatusChange?: (status: SyncStatus) => void;

  private disposed = false;
  private mutationVersion = 0;
  private latestDesiredVersion = 0;
  private lastSyncedHash: string | null = null;
  private inFlightSerialized: string | null = null;
  private pendingSave: QueuedSave | null = null;
  private lastFailedSave: QueuedSave | null = null;
  private flushPromise: Promise<void> | null = null;
  private bootstrapPromise: Promise<void> | null = null;
  private status: SyncStatus;

  constructor(options: NovaSyncCoordinatorOptions) {
    this.adapter = options.adapter;
    this.saveLocal = options.saveLocal ?? saveNovaState;
    this.loadDefault = options.loadDefault ?? getDefaultNovaState;
    this.onRemoteStateLoaded = options.onRemoteStateLoaded;
    this.onStatusChange = options.onStatusChange;

    this.status = this.adapter
      ? {
          kind: 'connecting',
          message: 'Connecting to School Workspace…',
          lastSyncedAt: null,
          isConfigured: true,
        }
      : {
          kind: 'offline',
          message: 'Supabase not configured — using local browser fallback',
          lastSyncedAt: null,
          isConfigured: false,
        };
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  dispose(): void {
    this.disposed = true;
  }

  private setStatus(next: SyncStatus): void {
    if (this.disposed) return;
    this.status = next;
    this.onStatusChange?.(next);
  }

  async bootstrap(): Promise<void> {
    if (!this.adapter) {
      this.setStatus({
        kind: 'offline',
        message: 'Supabase not configured — using local browser fallback',
        lastSyncedAt: null,
        isConfigured: false,
      });
      return;
    }

    if (this.bootstrapPromise) {
      return this.bootstrapPromise;
    }

    this.bootstrapPromise = this.runBootstrap().finally(() => {
      this.bootstrapPromise = null;
    });
    return this.bootstrapPromise;
  }

  private async runBootstrap(): Promise<void> {
    if (!this.adapter || this.disposed) return;

    this.setStatus({
      kind: 'connecting',
      message: 'Connecting to School Workspace…',
      lastSyncedAt: this.status.lastSyncedAt,
      isConfigured: true,
    });

    const { row, error } = await this.adapter.fetchState();
    if (this.disposed) return;

    if (error) {
      this.setStatus({
        kind: 'offline',
        message: 'Database unreachable — running in local fallback mode',
        lastSyncedAt: this.status.lastSyncedAt,
        isConfigured: true,
      });
      return;
    }

    if (row) {
      const normalized = normalizePersistedNovaState(row.state);
      if (normalized) {
        if (this.mutationVersion === 0) {
          this.lastSyncedHash = canonicalSerializeState(normalized);
          this.saveLocal(normalized);
          this.onRemoteStateLoaded?.(normalized);
          this.setStatus({
            kind: 'synced',
            message: 'Synced with School Workspace',
            lastSyncedAt: row.updated_at ?? new Date().toISOString(),
            isConfigured: true,
          });
        }
        return;
      }
    }

    // Either no record exists yet or existing payload was invalid -> initialize with NOVA defaults
    // only if the user has not already made a newer local mutation during startup.
    if (this.mutationVersion === 0) {
      const initial = this.loadDefault();
      const serialized = canonicalSerializeState(initial);
      const saveResult = await this.adapter.saveState(initial);
      if (this.disposed) return;

      if (saveResult.error) {
        this.lastFailedSave = {
          version: 0,
          state: initial,
          serialized,
          force: true,
        };
        this.setStatus({
          kind: 'save_failed',
          message: 'Loaded local fallback — could not initialize School Workspace',
          lastSyncedAt: this.status.lastSyncedAt,
          isConfigured: true,
        });
        return;
      }

      if (this.mutationVersion === 0) {
        this.lastSyncedHash = serialized;
        this.saveLocal(initial);
        this.onRemoteStateLoaded?.(initial);
        this.setStatus({
          kind: 'synced',
          message: 'Initialized & synced with School Workspace',
          lastSyncedAt: saveResult.updatedAt ?? new Date().toISOString(),
          isConfigured: true,
        });
      }
    }
  }

  queueSave(
    nextState: PersistedNovaState,
    options?: { force?: boolean }
  ): Promise<void> {
    this.saveLocal(nextState);

    const force = Boolean(options?.force);
    const serialized = canonicalSerializeState(nextState);

    if (!force) {
      if (this.pendingSave && this.pendingSave.serialized === serialized) {
        return this.flushPromise ?? Promise.resolve();
      }
      if (
        !this.pendingSave &&
        this.inFlightSerialized === serialized
      ) {
        return this.flushPromise ?? Promise.resolve();
      }
      if (
        !this.pendingSave &&
        !this.flushPromise &&
        this.lastSyncedHash === serialized
      ) {
        return Promise.resolve();
      }
    }

    this.mutationVersion += 1;
    const version = this.mutationVersion;
    this.latestDesiredVersion = version;
    this.lastFailedSave = null;

    if (!this.adapter) {
      this.setStatus({
        kind: 'offline',
        message: 'Saved locally (Supabase not configured)',
        lastSyncedAt: null,
        isConfigured: false,
      });
      return Promise.resolve();
    }

    this.pendingSave = { version, state: nextState, serialized, force };
    return this.ensureFlush();
  }

  restoreSampleData(): { state: PersistedNovaState; syncPromise: Promise<void> } {
    const fresh = this.loadDefault();
    const syncPromise = this.queueSave(fresh, { force: true });
    return { state: fresh, syncPromise };
  }

  retrySync(): Promise<void> {
    if (!this.adapter) {
      return Promise.resolve();
    }
    if (this.lastFailedSave && !this.pendingSave) {
      this.pendingSave = this.lastFailedSave;
      this.lastFailedSave = null;
      return this.ensureFlush();
    }
    if (this.pendingSave) {
      return this.ensureFlush();
    }
    return this.bootstrap();
  }

  private ensureFlush(): Promise<void> {
    if (this.flushPromise) {
      return this.flushPromise;
    }

    this.flushPromise = this.runFlushLoop().finally(() => {
      this.flushPromise = null;
    });
    return this.flushPromise;
  }

  private async runFlushLoop(): Promise<void> {
    if (!this.adapter) return;

    while (this.pendingSave && !this.disposed) {
      const current = this.pendingSave;
      this.pendingSave = null;

      if (
        !current.force &&
        this.lastSyncedHash === current.serialized &&
        this.pendingSave === null
      ) {
        if (current.version === this.latestDesiredVersion) {
          this.setStatus({
            kind: 'synced',
            message: 'Synced with School Workspace',
            lastSyncedAt: this.status.lastSyncedAt ?? new Date().toISOString(),
            isConfigured: true,
          });
        }
        continue;
      }

      this.inFlightSerialized = current.serialized;
      this.setStatus({
        kind: 'connecting',
        message: 'Saving changes to School Workspace…',
        lastSyncedAt: this.status.lastSyncedAt,
        isConfigured: true,
      });

      const result = await this.adapter.saveState(current.state);
      this.inFlightSerialized = null;

      if (this.disposed) return;

      if (result.error) {
        if (this.pendingSave) {
          // A newer mutation arrived while this save was in flight; continue immediately to save newer state.
          continue;
        }
        if (current.version === this.latestDesiredVersion) {
          this.lastFailedSave = current;
          this.setStatus({
            kind: 'save_failed',
            message: 'Saved locally — remote sync failed',
            lastSyncedAt: this.status.lastSyncedAt,
            isConfigured: true,
          });
        }
        break;
      }

      this.lastSyncedHash = current.serialized;
      this.lastFailedSave = null;

      if (!this.pendingSave && current.version === this.latestDesiredVersion) {
        this.setStatus({
          kind: 'synced',
          message: 'Synced with School Workspace',
          lastSyncedAt: result.updatedAt ?? new Date().toISOString(),
          isConfigured: true,
        });
      }
    }
  }
}
