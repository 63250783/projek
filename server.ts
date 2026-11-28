import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db, hashPassword, initSchema, logAudit, verifyPassword } from './server/db';
import { ensureProduksiRoleAndPermissions, seedDatabaseIfEmpty } from './server/seed';
import {
  AuthenticatedRequest,
  getPermissionsForRole,
  getUserFromRequest,
  handleLogin,
  handleLogout,
  requireAuth,
} from './server/auth';
import { masterRouter } from './server/routes/master';
import { operasionalRouter } from './server/routes/operasional';
import { akuntansiLaporanRouter } from './server/routes/akuntansiLaporan';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  initSchema();
  seedDatabaseIfEmpty();
  ensureProduksiRoleAndPermissions();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'SIA PT Sinar Mulya Teknika' });
  });

  // Auth routes
  app.post('/api/auth/login', handleLogin);
  app.post('/api/auth/logout', (req, res) => {
    const user = getUserFromRequest(req);
    (req as AuthenticatedRequest).user = user || undefined;
    handleLogout(req as AuthenticatedRequest, res);
  });
  app.get('/api/auth/me', (req, res) => {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ error: 'Tidak terautentikasi.' });
      return;
    }
    res.json({
      user,
      permissions: getPermissionsForRole(user.peran),
    });
  });
  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const { old_password, new_password } = req.body || {};
    if (!old_password || !new_password || String(new_password).length < 6) {
      res.status(400).json({ error: 'Password lama dan password baru (minimal 6 karakter) wajib diisi.' });
      return;
    }
    const row = db.prepare('SELECT password_hash FROM pengguna WHERE id = ?').get(req.user!.id) as any;
    if (!row || !verifyPassword(String(old_password), row.password_hash)) {
      res.status(400).json({ error: 'Password lama tidak sesuai.' });
      return;
    }
    db.prepare(`UPDATE pengguna SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
      hashPassword(String(new_password)),
      req.user!.id
    );
    logAudit(req.user!.id, req.user!.username, 'CHANGE_PASSWORD', 'auth', req.user!.username, 'Pengguna mengubah password');
    res.json({ success: true });
  });

  // Domain API routers
  app.use('/api', masterRouter);
  app.use('/api', operasionalRouter);
  app.use('/api', akuntansiLaporanRouter);

  // Serve frontend (Vite dev middleware in dev, static dist/ in prod)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const idx = path.join(distDir, 'index.html');
      if (fs.existsSync(idx)) {
        res.sendFile(idx);
      } else {
        res.status(404).send('Build belum tersedia.');
      }
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SIA PT Sinar Mulya Teknika berjalan di port ${PORT}`);
  });
}

startServer();
