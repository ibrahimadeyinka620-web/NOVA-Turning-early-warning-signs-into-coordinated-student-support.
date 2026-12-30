import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { isSupabaseConfigured, readSupabaseConfig } from '../lib/supabaseClient';
import { SidebarNav } from '../components/SidebarNav';
import { getDefaultNovaState, PersistedNovaState } from './storage';
import {
  canonicalSerializeState,
  NovaSyncCoordinator,
  RemoteDemoAdapter,
  SyncStatus,
} from './remotePersistence';

function cloneWithReorderedKeys(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(cloneWithReorderedKeys);
  const obj = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort((a, b) => b.localeCompare(a))) {
    out[key] = cloneWithReorderedKeys(obj[key]);
  }
  return out;
}

test('1. readSupabaseConfig handles missing, malformed, and valid env vars gracefully', () => {
  assert.equal(readSupabaseConfig({}), null);
  assert.equal(isSupabaseConfigured({}), false);
  assert.equal(
    readSupabaseConfig({
      VITE_SUPABASE_URL: '   ',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_123',
    }),
    null
  );
  assert.equal(
    readSupabaseConfig({
      VITE_SUPABASE_URL: 'not-a-url',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_123',
    }),
    null
  );

  const valid = readSupabaseConfig({
    VITE_SUPABASE_URL: ' https://example.supabase.co ',
    VITE_SUPABASE_PUBLISHABLE_KEY: ' sb_publishable_abc ',
  });
  assert.deepEqual(valid, {
    url: 'https://example.supabase.co',
    publishableKey: 'sb_publishable_abc',
  });
  assert.equal(
    isSupabaseConfigured({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc',
    }),
    true
  );
});

test('2. Unconfigured offline coordinator falls back cleanly to local saves without crashing', async () => {
  const localSaves: PersistedNovaState[] = [];
  const statuses: SyncStatus[] = [];

  const coordinator = new NovaSyncCoordinator({
    adapter: null,
    saveLocal: (s) => localSaves.push(s),
    loadDefault: getDefaultNovaState,
    onStatusChange: (s) => statuses.push(s),
  });

  assert.equal(coordinator.getStatus().kind, 'offline');
  assert.equal(coordinator.getStatus().isConfigured, false);

  await coordinator.bootstrap();
  assert.equal(coordinator.getStatus().kind, 'offline');

  const modified = getDefaultNovaState();
  modified.thresholds.attendanceDropThreshold = 11;
  await coordinator.queueSave(modified);

  assert.equal(localSaves.length, 1);
  assert.equal(localSaves[0].thresholds.attendanceDropThreshold, 11);
  assert.equal(coordinator.getStatus().kind, 'offline');
});

test('3. Startup initializes empty remote table with sample defaults and marks synced', async () => {
  let remoteRowState: PersistedNovaState | null = null;
  let saveCalls = 0;
  let loadedIntoApp: PersistedNovaState | null = null;
  const statuses: SyncStatus[] = [];

  const adapter: RemoteDemoAdapter = {
    async fetchState() {
      return { row: null, error: null };
    },
    async saveState(state) {
      saveCalls += 1;
      remoteRowState = structuredClone(state);
      return { updatedAt: '2026-12-25T20:45:00.000Z', error: null };
    },
  };

  const coordinator = new NovaSyncCoordinator({
    adapter,
    saveLocal: () => {},
    loadDefault: getDefaultNovaState,
    onRemoteStateLoaded: (s) => {
      loadedIntoApp = s;
    },
    onStatusChange: (s) => statuses.push(s),
  });

  await coordinator.bootstrap();

  assert.equal(saveCalls, 1);
  const initializedState = remoteRowState as PersistedNovaState | null;
  if (!initializedState) {
    assert.fail('Expected remoteRowState to be initialized');
  }
  assert.equal(initializedState.students.length, 12);
  assert.ok(loadedIntoApp);
  assert.equal(coordinator.getStatus().kind, 'synced');
  assert.equal(statuses[0].kind, 'connecting');
});

test('4. Existing remote state loads without overwriting with defaults and skips redundant unchanged writes', async () => {
  const savedRemote = getDefaultNovaState();
  savedRemote.thresholds.academicDropThreshold = 12;
  savedRemote.teacherCases['STU-102'].supportAction = 'Scheduled math check-in';
  // Simulate PostgreSQL JSONB returning keys in a different order
  const jsonbReordered = cloneWithReorderedKeys(savedRemote);

  let saveCalls = 0;
  let hydrated: PersistedNovaState | null = null;

  const adapter: RemoteDemoAdapter = {
    async fetchState() {
      return {
        row: {
          id: 'public-demo',
          state: jsonbReordered,
          updated_at: '2026-12-25T20:40:00.000Z',
        },
        error: null,
      };
    },
    async saveState() {
      saveCalls += 1;
      return { updatedAt: '2026-12-25T20:46:00.000Z', error: null };
    },
  };

  const coordinator = new NovaSyncCoordinator({
    adapter,
    saveLocal: () => {},
    loadDefault: getDefaultNovaState,
    onRemoteStateLoaded: (s) => {
      hydrated = s;
    },
  });

  await coordinator.bootstrap();
  assert.equal(saveCalls, 0);
  const loaded = hydrated as PersistedNovaState | null;
  if (!loaded) {
    assert.fail('Expected remote state to hydrate');
  }
  assert.equal(loaded.thresholds.academicDropThreshold, 12);
  assert.equal(loaded.teacherCases['STU-102'].supportAction, 'Scheduled math check-in');
  assert.equal(coordinator.getStatus().kind, 'synced');

  // Re-saving unchanged state (even with different object key order) must be skipped
  assert.equal(
    canonicalSerializeState(savedRemote),
    canonicalSerializeState(jsonbReordered)
  );
  await coordinator.queueSave(savedRemote);
  assert.equal(saveCalls, 0);
});

test('5. Initial load does not overwrite newer in-flight user mutations', async () => {
  let resolveFetch!: (val: {
    row: { id: string; state: unknown; updated_at: string } | null;
    error: string | null;
  }) => void;

  const staleRemote = getDefaultNovaState();
  staleRemote.thresholds.academicDropThreshold = 9;

  let persistedRemote: PersistedNovaState | null = null;
  let hydratedCalls = 0;

  const adapter: RemoteDemoAdapter = {
    fetchState() {
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
    },
    async saveState(state) {
      persistedRemote = structuredClone(state);
      return { updatedAt: '2026-12-25T20:47:00.000Z', error: null };
    },
  };

  const coordinator = new NovaSyncCoordinator({
    adapter,
    saveLocal: () => {},
    loadDefault: getDefaultNovaState,
    onRemoteStateLoaded: () => {
      hydratedCalls += 1;
    },
  });

  const bootPromise = coordinator.bootstrap();

  // User makes a mutation before initial fetch resolves
  const userState = getDefaultNovaState();
  userState.thresholds.academicDropThreshold = 14;
  const savePromise = coordinator.queueSave(userState);

  resolveFetch({
    row: {
      id: 'public-demo',
      state: staleRemote,
      updated_at: '2026-12-25T20:30:00.000Z',
    },
    error: null,
  });

  await Promise.all([bootPromise, savePromise]);

  assert.equal(hydratedCalls, 0, 'Older remote snapshot must not overwrite newer user edit');
  assert.equal(persistedRemote!.thresholds.academicDropThreshold, 14);
});

test('6. Sequential save queue prevents out-of-order saves from overwriting newer changes', async () => {
  const savedOrder: number[] = [];
  let releaseFirstSave!: () => void;
  let activeSaves = 0;
  let maxConcurrentSaves = 0;

  const adapter: RemoteDemoAdapter = {
    async fetchState() {
      return { row: null, error: null };
    },
    async saveState(state) {
      activeSaves += 1;
      maxConcurrentSaves = Math.max(maxConcurrentSaves, activeSaves);
      const val = state.thresholds.attendanceDropThreshold;
      savedOrder.push(val);

      if (savedOrder.length === 1) {
        await new Promise<void>((resolve) => {
          releaseFirstSave = resolve;
        });
      }

      activeSaves -= 1;
      return { updatedAt: '2026-12-25T20:48:00.000Z', error: null };
    },
  };

  const coordinator = new NovaSyncCoordinator({
    adapter,
    saveLocal: () => {},
    loadDefault: getDefaultNovaState,
  });

  const s1 = getDefaultNovaState();
  s1.thresholds.attendanceDropThreshold = 10;
  const s2 = getDefaultNovaState();
  s2.thresholds.attendanceDropThreshold = 11;
  const s3 = getDefaultNovaState();
  s3.thresholds.attendanceDropThreshold = 12;

  const p1 = coordinator.queueSave(s1);
  const p2 = coordinator.queueSave(s2);
  const p3 = coordinator.queueSave(s3);

  releaseFirstSave();
  await Promise.all([p1, p2, p3]);

  assert.equal(maxConcurrentSaves, 1, 'Saves must execute sequentially');
  assert.deepEqual(savedOrder, [10, 12], 'Intermediate edit coalesced; newest state saved last');
  assert.equal(coordinator.getStatus().kind, 'synced');
});

test('7. Save errors surface save_failed while preserving local fallback, and retrySync + restoreSampleData recover cleanly', async () => {
  let shouldFail = true;
  let lastSavedToRemote: PersistedNovaState | null = null;
  const localHistory: PersistedNovaState[] = [];

  const adapter: RemoteDemoAdapter = {
    async fetchState() {
      return { row: { id: 'public-demo', state: getDefaultNovaState(), updated_at: null }, error: null };
    },
    async saveState(state) {
      if (shouldFail) {
        return { updatedAt: null, error: 'Simulated network timeout' };
      }
      lastSavedToRemote = structuredClone(state);
      return { updatedAt: '2026-12-25T20:49:00.000Z', error: null };
    },
  };

  const coordinator = new NovaSyncCoordinator({
    adapter,
    saveLocal: (s) => localHistory.push(s),
    loadDefault: getDefaultNovaState,
  });

  await coordinator.bootstrap();

  const updated = getDefaultNovaState();
  updated.parentOutreach['STU-102'].responseStatus = 'responded';
  updated.parentOutreach['STU-102'].selectedChoiceCode = '1';
  await coordinator.queueSave(updated);

  assert.equal(coordinator.getStatus().kind, 'save_failed');
  assert.equal(
    localHistory[localHistory.length - 1].parentOutreach['STU-102'].responseStatus,
    'responded'
  );

  // Network recovers and user retries
  shouldFail = false;
  await coordinator.retrySync();
  assert.equal(coordinator.getStatus().kind, 'synced');
  assert.equal(lastSavedToRemote!.parentOutreach['STU-102'].responseStatus, 'responded');

  // Restore Sample Data forces a remote reset even back to default values
  const { syncPromise } = coordinator.restoreSampleData();
  await syncPromise;
  assert.equal(coordinator.getStatus().kind, 'synced');
  assert.equal(lastSavedToRemote!.parentOutreach['STU-102'].responseStatus, 'awaiting');
});

test('8. Startup network failure degrades gracefully to offline fallback', async () => {
  const adapter: RemoteDemoAdapter = {
    async fetchState() {
      return { row: null, error: 'Failed to fetch' };
    },
    async saveState() {
      return { updatedAt: null, error: 'Failed to fetch' };
    },
  };

  const coordinator = new NovaSyncCoordinator({
    adapter,
    saveLocal: () => {},
    loadDefault: getDefaultNovaState,
  });

  await coordinator.bootstrap();
  assert.equal(coordinator.getStatus().kind, 'offline');
  assert.equal(coordinator.getStatus().isConfigured, true);
});

test('9. SidebarNav renders all connection states and Retry button unobtrusively', () => {
  const cases: Array<{ status: SyncStatus; expected: RegExp; hasRetry: boolean }> = [
    {
      status: {
        kind: 'connecting',
        message: 'Connecting to School Workspace…',
        lastSyncedAt: null,
        isConfigured: true,
      },
      expected: /Connecting/,
      hasRetry: false,
    },
    {
      status: {
        kind: 'synced',
        message: 'Synced with School Workspace',
        lastSyncedAt: '2026-12-25T20:50:00.000Z',
        isConfigured: true,
      },
      expected: /Connected \/ Synced.*School Workspace · Illustrative fictional records/,
      hasRetry: false,
    },
    {
      status: {
        kind: 'offline',
        message: 'Database unreachable — running in local fallback mode',
        lastSyncedAt: null,
        isConfigured: true,
      },
      expected: /Offline/,
      hasRetry: true,
    },
    {
      status: {
        kind: 'save_failed',
        message: 'Saved locally — remote sync failed',
        lastSyncedAt: null,
        isConfigured: true,
      },
      expected: /Save failed/,
      hasRetry: true,
    },
  ];

  for (const item of cases) {
    const html = renderToStaticMarkup(
      React.createElement(SidebarNav, {
        activeTab: 'overview',
        onSelectTab: () => {},
        flaggedCount: 5,
        awaitingFollowUpCount: 3,
        awaitingParentCount: 2,
        mobileOpen: false,
        onToggleMobile: () => {},
        onRestoreSampleData: () => {},
        syncStatus: item.status,
        onRetrySync: () => {},
      })
    );
    assert.match(html, item.expected);
    assert.equal(html.includes('Retry'), item.hasRetry);
  }
});
