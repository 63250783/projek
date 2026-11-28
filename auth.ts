import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, verifyPassword, logAudit } from './db';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
export const COOKIE_NAME = 'smt_session';

export interface AuthUser {
  id: number;
  username: string;
  nama_lengkap: string;
  email: string | null;
  peran: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

interface TokenPayload {
  uid: number;
  exp: number;
}

export function signSessionToken(userId: number, rememberMe: boolean): string {
  const ttlMs = rememberMe ? 7 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
  const payload: TokenPayload = { uid: userId, exp: Date.now() + ttlMs };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      out[k] = v;
    }
  }
  return out;
}

export function getUserFromRequest(req: Request): AuthUser | null {
  let token = '';
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies[COOKIE_NAME] || '';
  }
  if (!token) return null;
  const payload = verifySessionToken(token);
  if (!payload) return null;

  const user = db
    .prepare(`
      SELECT id, username, nama_lengkap, email, peran, status_aktif
      FROM pengguna
      WHERE id = ? AND deleted_at IS NULL
    `)
    .get(payload.uid) as (AuthUser & { status_aktif: number }) | undefined;

  if (!user || user.status_aktif !== 1) return null;
  return {
    id: user.id,
    username: user.username,
    nama_lengkap: user.nama_lengkap,
    email: user.email,
    peran: user.peran,
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Sesi berakhir atau tidak terautentikasi. Silakan login kembali.' });
    return;
  }

  // CSRF check for mutating requests using cookie auth without Bearer header
  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (isMutating && !hasBearer && req.headers['x-requested-with'] !== 'XMLHttpRequest') {
    res.status(403).json({ error: 'Permintaan tidak valid (header keamanan hilang).' });
    return;
  }

  req.user = user;
  next();
}

export function requirePermission(modul: string, aksi: 'lihat' | 'tambah' | 'edit' | 'hapus' = 'lihat') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Tidak terautentikasi.' });
      return;
    }
    if (req.user.peran === 'Admin') {
      next();
      return;
    }
    const perm = db
      .prepare('SELECT * FROM hak_akses_peran WHERE peran = ? AND modul = ?')
      .get(req.user.peran, modul) as any;

    const colMap = {
      lihat: 'dapat_lihat',
      tambah: 'dapat_tambah',
      edit: 'dapat_edit',
      hapus: 'dapat_hapus',
    };
    if (!perm || perm[colMap[aksi]] !== 1) {
      res.status(403).json({
        error: `Akses ditolak. Peran "${req.user.peran}" tidak memiliki izin ${aksi} pada modul ${modul}.`,
      });
      return;
    }
    next();
  };
}

export function getPermissionsForRole(peran: string) {
  return db
    .prepare('SELECT modul, dapat_lihat, dapat_tambah, dapat_edit, dapat_hapus FROM hak_akses_peran WHERE peran = ?')
    .all(peran);
}

export function handleLogin(req: Request, res: Response): void {
  const { username, password, rememberMe } = req.body || {};
  if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Username dan password wajib diisi.' });
    return;
  }

  const user = db
    .prepare('SELECT * FROM pengguna WHERE username = ? AND deleted_at IS NULL')
    .get(username.trim()) as any;

  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Username atau password salah. Silakan periksa kembali kredensial Anda.' });
    return;
  }

  if (user.status_aktif !== 1) {
    res.status(403).json({ error: 'Akun Anda dinonaktifkan. Hubungi Administrator untuk mengaktifkan kembali.' });
    return;
  }

  db.prepare(`UPDATE pengguna SET terakhir_login = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(user.id);
  logAudit(user.id, user.username, 'LOGIN', 'auth', user.username, `Login berhasil (ingat sesi: ${Boolean(rememberMe)})`);

  const token = signSessionToken(user.id, Boolean(rememberMe));
  const cookieAttrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
  ];
  if (rememberMe) {
    cookieAttrs.push(`Max-Age=${7 * 24 * 60 * 60}`);
  }
  res.setHeader('Set-Cookie', cookieAttrs.join('; '));

  const authUser: AuthUser = {
    id: user.id,
    username: user.username,
    nama_lengkap: user.nama_lengkap,
    email: user.email,
    peran: user.peran,
  };

  res.json({
    token,
    user: authUser,
    permissions: getPermissionsForRole(user.peran),
  });
}

export function handleLogout(req: AuthenticatedRequest, res: Response): void {
  if (req.user) {
    logAudit(req.user.id, req.user.username, 'LOGOUT', 'auth', req.user.username, 'Pengguna keluar dari sistem');
  }
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
  res.json({ success: true });
}
