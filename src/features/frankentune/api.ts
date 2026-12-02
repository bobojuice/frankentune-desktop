import { invoke } from '@tauri-apps/api/core';
import { getAuthParams } from '@/lib/api/subsonicClient';
import { useAuthStore } from '@/store/authStore';
import type { FrankentuneSession } from './types';

const ENGINE_URL_STORAGE_KEY = 'frankentune:engine-url';
const SESSION_STORAGE_KEY = 'frankentune:engine-session';
const API_PATH = '/frankentune/api';

export class FrankentuneError extends Error {
  status: number;
  detail?: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

export function deriveDefaultEngineUrl(): string {
  const { activeServerId, servers } = useAuthStore.getState();
  const active = servers.find(s => s.id === activeServerId) ?? servers[0];
  if (active?.url) {
    try {
      const parsed = new URL(active.url.startsWith('http') ? active.url : `http://${active.url}`);
      return `${parsed.protocol}//${parsed.hostname}:9181`;
    } catch {
      // fall through to default
    }
  }
  return 'http://192.168.1.122:9181';
}

export function getEngineUrl(): string {
  try {
    const saved = localStorage.getItem(ENGINE_URL_STORAGE_KEY)?.trim();
    if (saved) {
      const cleaned = saved.replace(/\/+$/, '');
      // Migrate the earlier :9190 default (loopback-only on audio-ops01) to :9181.
      if (cleaned.endsWith(':9190')) {
        const migrated = `${cleaned.slice(0, -5)}:9181`;
        localStorage.setItem(ENGINE_URL_STORAGE_KEY, migrated);
        return migrated;
      }
      return cleaned;
    }
  } catch {
    // ignore storage errors
  }
  return deriveDefaultEngineUrl();
}

export function setEngineUrl(url: string): void {
  const cleaned = url.trim().replace(/\/+$/, '');
  try {
    if (cleaned) localStorage.setItem(ENGINE_URL_STORAGE_KEY, cleaned);
    else localStorage.removeItem(ENGINE_URL_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  clearFrankentuneSession();
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function rawHttp(
  method: string,
  url: string,
  opts: { bearerToken?: string; body?: string } = {},
): Promise<{ status: number; text: string }> {
  if (isTauriRuntime()) {
    const [status, text] = await invoke<[number, string]>('frankentune_http_request', {
      method,
      url,
      bearerToken: opts.bearerToken ?? null,
      body: opts.body ?? null,
    });
    return { status, text };
  }
  const res = await fetch(url, {
    method,
    headers: {
      ...(opts.bearerToken ? { Authorization: `Bearer ${opts.bearerToken}` } : {}),
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.body,
  });
  return { status: res.status, text: await res.text() };
}

function getActiveAccount() {
  const { activeServerId, servers } = useAuthStore.getState();
  const server = servers.find(s => s.id === activeServerId) ?? servers[0] ?? null;
  if (!server || !server.username || !server.password) return null;
  return server;
}

function currentIdentity(): string | null {
  const server = getActiveAccount();
  return server ? JSON.stringify([server.id, server.username, getEngineUrl()]) : null;
}

let memorySession: FrankentuneSession | null = null;
let memoryIdentity: string | null = null;
let loginInFlight: { identity: string; promise: Promise<FrankentuneSession> } | null = null;

export function clearFrankentuneSession(): void {
  memorySession = null;
  memoryIdentity = null;
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

async function login(): Promise<FrankentuneSession> {
  const server = getActiveAccount();
  const id = currentIdentity();
  if (!server || !id) {
    throw new FrankentuneError(0, 'Not signed in to Navidrome');
  }
  if (loginInFlight?.identity === id) return loginInFlight.promise;

  const { u, s, t } = getAuthParams(server.username, server.password);
  const url = `${getEngineUrl()}${API_PATH}/login`;

  const promise = rawHttp('POST', url, {
    body: JSON.stringify({ username: u, s, t }),
  })
    .then(({ status, text }) => {
      if (status < 200 || status >= 300) {
        throw new FrankentuneError(
          status,
          status === 401 ? 'Frankentune engine refused the login' : `Engine error (${status})`,
        );
      }
      const body = JSON.parse(text) as { token?: string; username?: string; admin?: boolean };
      if (typeof body.token !== 'string' || !body.token || !body.username) {
        throw new FrankentuneError(0, 'Invalid login response from engine');
      }
      const session: FrankentuneSession = {
        token: body.token,
        username: body.username,
        admin: Boolean(body.admin),
      };
      memorySession = session;
      memoryIdentity = id;
      try {
        sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      } catch {
        // ignore
      }
      return session;
    })
    .finally(() => {
      if (loginInFlight?.promise === promise) loginInFlight = null;
    });

  loginInFlight = { identity: id, promise };
  return promise;
}

export async function ensureSession(): Promise<FrankentuneSession> {
  const id = currentIdentity();
  if (!id) throw new FrankentuneError(0, 'Not signed in to Navidrome');
  if (memorySession && memoryIdentity === id) return memorySession;
  return login();
}

export async function checkEngineHealth(): Promise<{ ok: boolean; version?: string; error?: string }> {
  try {
    const { status, text } = await rawHttp('GET', `${getEngineUrl()}${API_PATH}/health`);
    if (status < 200 || status >= 300) return { ok: false, error: `HTTP ${status}` };
    const data = JSON.parse(text) as { version?: string; db?: string };
    return { ok: data.db === 'ok', version: data.version };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unreachable' };
  }
}

export async function frankentuneFetch<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
  retried = false,
): Promise<T> {
  const session = await ensureSession();
  const reqId = currentIdentity();
  let status: number;
  let text: string;
  try {
    const res = await rawHttp(init.method ?? 'GET', `${getEngineUrl()}${API_PATH}${path}`, {
      bearerToken: session.token,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    status = res.status;
    text = res.text;
  } catch (err) {
    throw new FrankentuneError(
      0,
      err instanceof Error ? err.message : `Frankentune engine unreachable at ${getEngineUrl()}`,
    );
  }

  if (currentIdentity() !== reqId) {
    throw new FrankentuneError(0, 'Account changed');
  }

  if (status === 401 && !retried) {
    clearFrankentuneSession();
    return frankentuneFetch<T>(path, init, true);
  }

  if (status < 200 || status >= 300) {
    let detail: unknown;
    try {
      detail = (JSON.parse(text) as { detail?: unknown }).detail;
    } catch {
      detail = undefined;
    }
    throw new FrankentuneError(
      status,
      typeof detail === 'string' ? detail : `Engine error (${status})`,
      detail,
    );
  }

  return JSON.parse(text) as T;
}
