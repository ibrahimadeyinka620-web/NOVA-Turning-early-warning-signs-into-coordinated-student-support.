import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseEnvConfig {
  url: string;
  publishableKey: string;
}

type EnvRecord = Record<string, unknown> | undefined;

function getDefaultImportMetaEnv(): EnvRecord {
  try {
    return (import.meta as unknown as { env?: Record<string, unknown> }).env;
  } catch {
    return undefined;
  }
}

export function readSupabaseConfig(env?: EnvRecord): SupabaseEnvConfig | null {
  const source = env ?? getDefaultImportMetaEnv();
  if (!source) return null;

  const rawUrl = source.VITE_SUPABASE_URL;
  const rawKey = source.VITE_SUPABASE_PUBLISHABLE_KEY;

  if (typeof rawUrl !== 'string' || typeof rawKey !== 'string') {
    return null;
  }

  const url = rawUrl.trim();
  const publishableKey = rawKey.trim();

  if (!url || !publishableKey) {
    return null;
  }

  if (!/^https?:\/\/.+/i.test(url)) {
    return null;
  }

  return { url, publishableKey };
}

export function isSupabaseConfigured(env?: EnvRecord): boolean {
  return readSupabaseConfig(env) !== null;
}

export function createSupabaseBrowserClient(
  config: SupabaseEnvConfig
): SupabaseClient {
  return createClient(config.url, config.publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey: string | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  const config = readSupabaseConfig();
  if (!config) {
    return null;
  }

  const nextKey = `${config.url}::${config.publishableKey}`;
  if (!cachedClient || cachedConfigKey !== nextKey) {
    cachedClient = createSupabaseBrowserClient(config);
    cachedConfigKey = nextKey;
  }

  return cachedClient;
}
