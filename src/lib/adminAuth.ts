import { syncUserToSupabase } from './supabaseSync';

export interface StoredAdminCredential {
  email: string;
  name: string;
  saltHex: string;
  hashHex: string;
  updatedAt: string;
}

export interface AdminSession {
  email: string;
  name: string;
  authenticatedAt: string;
}

const ADMIN_CRED_STORAGE_KEY = 'fsd_admin_panel_credentials_v1';
const PBKDF2_ITERATIONS = 120000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePasswordHash(password: string, salt: Uint8Array): Promise<string> {
  const subtle = typeof window !== 'undefined' ? window.crypto?.subtle : undefined;
  if (!subtle) {
    throw new Error('Secure Web Crypto API is unavailable in this browser.');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltCopy = new Uint8Array(salt.byteLength);
  saltCopy.set(salt);
  const derived = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derived));
}

export function clearAdminCredential(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ADMIN_CRED_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export function loadStoredAdminCredential(): StoredAdminCredential | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ADMIN_CRED_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAdminCredential>;
    if (!parsed.email || !parsed.saltHex || !parsed.hashHex) return null;
    return {
      email: parsed.email.trim().toLowerCase(),
      name: parsed.name?.trim() || 'School Administrator',
      saltHex: parsed.saltHex,
      hashHex: parsed.hashHex,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function saveAdminCredential(params: {
  email: string;
  name: string;
  password: string;
}): Promise<{ credential: StoredAdminCredential; syncError: string | null }> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim() || 'School Administrator';
  const salt = new Uint8Array(16);
  window.crypto.getRandomValues(salt);
  const saltHex = bytesToHex(salt);
  const hashHex = await derivePasswordHash(params.password, salt);

  const credential: StoredAdminCredential = {
    email: normalizedEmail,
    name: cleanName,
    saltHex,
    hashHex,
    updatedAt: new Date().toISOString(),
  };

  window.localStorage.setItem(ADMIN_CRED_STORAGE_KEY, JSON.stringify(credential));

  const { error } = await syncUserToSupabase(
    {
      email: normalizedEmail,
      name: cleanName,
      role: 'admin',
      roleLabel: 'Admin',
    },
    { overwriteProfile: true }
  );

  return { credential, syncError: error };
}

export async function verifyAdminCredential(params: {
  email: string;
  password: string;
}): Promise<{ ok: boolean; session?: AdminSession; error?: string }> {
  const stored = loadStoredAdminCredential();
  if (!stored) {
    return {
      ok: false,
      error: 'No admin account configured yet. Please complete Admin Setup first.',
    };
  }

  const normalizedEmail = params.email.trim().toLowerCase();
  if (normalizedEmail !== stored.email) {
    return { ok: false, error: 'Invalid Admin Gmail or password.' };
  }

  const candidateHash = await derivePasswordHash(params.password, hexToBytes(stored.saltHex));
  if (!timingSafeHexEqual(candidateHash, stored.hashHex)) {
    return { ok: false, error: 'Invalid Admin Gmail or password.' };
  }

  // Ensure admin user record is synced to Supabase users table
  void syncUserToSupabase(
    {
      email: stored.email,
      name: stored.name,
      role: 'admin',
      roleLabel: 'Admin',
    },
    { overwriteProfile: false }
  );

  return {
    ok: true,
    session: {
      email: stored.email,
      name: stored.name,
      authenticatedAt: new Date().toISOString(),
    },
  };
}
