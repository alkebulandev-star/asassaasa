/* Backup to Nestling's own server (server.js + SQLite). Offline-first: the app always works
   from localStorage; this only mirrors the record to the server when signed in and online.
   If SYNC_ENABLED is false every function is a safe no-op and Nestling stays 100% local.
   Same exported API as the old Supabase version, so app.js didn't need to change. */
import { SYNC_ENABLED, API_BASE } from './config.js';

// Backup needs server.js. On hosts without it (e.g. Vercel, which only runs the api/ functions)
// /api/auth/me doesn't exist → we switch backup off so mothers never see a broken sign-in.
let backendUp = null; // null = not checked yet / offline, true, false
try { const c = sessionStorage.getItem('nestling.backend'); if (c) backendUp = c === '1'; } catch (e) {}
export const cloudConfigured = () => !!SYNC_ENABLED && backendUp !== false;
export async function probeBackend() {
  if (!SYNC_ENABLED) return false;
  try {
    const r = await fetch(API_BASE + '/api/auth/me', { cache: 'no-store' });
    backendUp = r.status !== 404 && r.status !== 405; // 401 = server is there, just not signed in
    try { sessionStorage.setItem('nestling.backend', backendUp ? '1' : '0'); } catch (e) {}
  } catch (e) { /* offline: keep whatever we knew */ }
  return backendUp !== false;
}

const TOKEN_KEY = 'nestling.auth.v1'; // kept apart from the app state so it is never uploaded
const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } };
const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch (e) {} };

async function api(method, route, body) {
  const headers = { 'Content-Type': 'application/json' };
  const t = getToken(); if (t) headers.authorization = 'Bearer ' + t;
  const res = await fetch(API_BASE + route, { method, headers, cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null; try { json = await res.json(); } catch (e) {}
  return { status: res.status, ok: res.ok, json: json || {} };
}

let _user = null;
export async function currentUser() {
  if (!cloudConfigured() || !getToken()) return null;
  if (_user) return _user;
  try {
    const r = await api('GET', '/api/auth/me');
    if (r.ok) { _user = r.json.user; return _user; }
    if (r.status === 401) setToken(''); // expired or revoked session
  } catch (e) {} // offline: unknown, treat as signed out for now
  return null;
}
export async function onAuth(cb) {
  if (!cloudConfigured()) { cb(null); return; }
  cb(await currentUser());
}
async function authCall(route, email, password) {
  if (!cloudConfigured()) return { error: 'cloud-off' };
  try {
    const r = await api('POST', route, { email: (email || '').trim(), password });
    if (!r.ok) return { error: r.json.error || 'Something went wrong — please try again.' };
    setToken(r.json.token); _user = r.json.user;
    return { user: _user, session: true };
  } catch (e) { return { error: 'Can’t reach the Nestling server — check your connection.' }; }
}
export const signUp = (email, password) => authCall('/api/auth/signup', email, password);
export const signIn = (email, password) => authCall('/api/auth/signin', email, password);
/* Permanently delete the account and its backup on the server (needs the password). */
export async function deleteAccount(password) {
  try {
    const r = await api('POST', '/api/auth/delete', { password });
    if (r.ok) { setToken(''); _user = null; return { ok: true }; }
    return { error: r.json.error || 'Something went wrong — please try again.' };
  } catch (e) { return { error: 'Can’t reach the Nestling server — check your connection.' }; }
}
export async function signOut() {
  try { if (getToken()) await api('POST', '/api/auth/signout'); } catch (e) {}
  setToken(''); _user = null;
}

/* Pull the server record for the signed-in user. Returns:
   - { data: <state>, updated_at }  when a record exists,
   - { data: null, updated_at: 0 }  when the read SUCCEEDED but there is no record yet (safe to back up local),
   - null                            when we could NOT read reliably (caller must NOT overwrite the server). */
export async function pullState() {
  if (!cloudConfigured() || !getToken()) return null;
  try {
    const r = await api('GET', '/api/record');
    if (!r.ok) return null;
    return { data: r.json.data || null, updated_at: r.json.updated_at || 0 };
  } catch (e) { return null; }
}
/* Clobber-proof first backup: INSERT only. 'inserted' = server was empty and we backed this
   device up; 'exists' = a record already existed (caller should restore, never overwrite). */
export async function backupIfAbsent(state) {
  if (!cloudConfigured() || !getToken()) return 'error';
  try {
    const r = await api('POST', '/api/record/backup', { data: state });
    if (r.ok) return 'inserted';
    if (r.status === 409) return 'exists';
    return 'error';
  } catch (e) { return 'error'; }
}
/* Save the whole state for the signed-in user. Returns true on success. */
export async function pushState(state) {
  if (!cloudConfigured() || !getToken()) return false;
  try { return (await api('PUT', '/api/record', { data: state })).ok; } catch (e) { return false; }
}
