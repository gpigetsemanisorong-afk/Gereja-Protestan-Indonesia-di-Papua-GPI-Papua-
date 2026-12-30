import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { Request } from 'express';
import {
  canAccessArea,
  createAuthManager,
  extractTokenFromRequest,
} from '../server/authService.ts';
import { createMediaManager } from '../server/mediaService.ts';
import {
  extractYouTubeId,
  isRealPathInsideBase,
  isValidSegment,
  PERM_SUBFOLDER,
  resolveInsideBase,
  sanitizeAlbumFolderName,
  TEMP_SUBFOLDER,
} from '../server/storageUtils.ts';

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gpi-getsemani-test-'));
}

describe('Server Auth Service & RBAC', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir();
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('supports initial claim, case-insensitive login, wrong password 401, and no plaintext in admin-users.json', () => {
    const auth = createAuthManager({
      dataDir: tmpDir,
      sessionSecret: 'test-secret-key-1234567890abcdef',
      getEnvPasscode: () => '',
      getRoleEnvPassword: () => '',
    });

    assert.equal(auth.getStatus().ready, false);

    const claim = auth.claimInitialPasscode('SuperSandi123!', 'MultiSandi123!');
    assert.equal(claim.ok, true);
    assert.equal(auth.getStatus().ready, true);

    // Ensure passwords are hashed (never stored in plaintext)
    const usersJsonRaw = fs.readFileSync(path.join(tmpDir, 'admin-users.json'), 'utf8');
    assert.equal(usersJsonRaw.includes('SuperSandi123!'), false);
    assert.equal(usersJsonRaw.includes('MultiSandi123!'), false);

    // Case-insensitive login for superuser
    const suLogin = auth.authenticate('SuPeRuSeR', 'SuperSandi123!');
    assert.equal(suLogin.ok, true);
    if (suLogin.ok) {
      assert.equal(suLogin.user.username, 'superuser');
      assert.equal(suLogin.user.role, 'superuser');
    }

    // Case-insensitive login for multimedia
    const mmLogin = auth.authenticate('MULTIMEDIA', 'MultiSandi123!');
    assert.equal(mmLogin.ok, true);
    if (mmLogin.ok) {
      assert.equal(mmLogin.user.username, 'multimedia');
      assert.equal(mmLogin.user.role, 'multimedia');
    }

    // Wrong password returns 401
    const badLogin = auth.authenticate('multimedia', 'salah-banget');
    assert.equal(badLogin.ok, false);
    if (!badLogin.ok) {
      assert.equal(badLogin.status, 401);
    }
  });

  it('verifies HMAC token, rejects tampered token, and rejects expired token', () => {
    const auth = createAuthManager({
      dataDir: tmpDir,
      sessionSecret: 'test-secret-key-1234567890abcdef',
      tokenTtlMs: 1000,
      getEnvPasscode: () => '',
      getRoleEnvPassword: () => '',
    });

    const baseTime = 1_700_000_000_000;
    const token = auth.createToken(
      {
        username: 'multimedia',
        role: 'multimedia',
        displayName: 'Tim Multimedia',
        title: 'Admin Multimedia',
      },
      baseTime
    );

    const valid = auth.verifyToken(token, baseTime + 500);
    assert.ok(valid);
    assert.equal(valid.role, 'multimedia');

    // Tampered token signature
    const [body] = token.split('.');
    assert.equal(auth.verifyToken(`${body}.tamperedSig`, baseTime + 500), null);

    // Tampered payload
    const fakePayload = Buffer.from(
      JSON.stringify({
        username: 'superuser',
        role: 'superuser',
        exp: baseTime + 99999,
      }),
      'utf8'
    ).toString('base64url');
    const origSig = token.split('.')[1];
    assert.equal(auth.verifyToken(`${fakePayload}.${origSig}`, baseTime + 500), null);

    // Expired token
    assert.equal(auth.verifyToken(token, baseTime + 2000), null);
  });

  it('extracts tokens from Authorization Bearer and x-media-token headers', () => {
    const bearerReq = {
      headers: { authorization: 'Bearer tok-bearer-123' },
    } as unknown as Request;
    assert.equal(extractTokenFromRequest(bearerReq), 'tok-bearer-123');

    const mediaReq = {
      headers: { 'x-media-token': 'tok-media-456' },
    } as unknown as Request;
    assert.equal(extractTokenFromRequest(mediaReq), 'tok-media-456');

    const emptyReq = { headers: {} } as unknown as Request;
    assert.equal(extractTokenFromRequest(emptyReq), null);
  });

  it('enforces strict RBAC for multimedia, admin1/admin2, and superuser', () => {
    // Multimedia can ONLY access gallery, sermons, storage
    assert.equal(canAccessArea('multimedia', 'gallery'), true);
    assert.equal(canAccessArea('multimedia', 'sermons'), true);
    assert.equal(canAccessArea('multimedia', 'storage'), true);
    assert.equal(canAccessArea('multimedia', 'portal'), false);
    assert.equal(canAccessArea('multimedia', 'uploads'), false);
    assert.equal(canAccessArea('multimedia', 'users'), false);

    // admin1 & admin2 cannot access users management
    assert.equal(canAccessArea('admin1', 'portal'), true);
    assert.equal(canAccessArea('admin1', 'users'), false);
    assert.equal(canAccessArea('admin2', 'users'), false);

    // superuser can access everything
    assert.equal(canAccessArea('superuser', 'users'), true);
    assert.equal(canAccessArea('superuser', 'portal'), true);
    assert.equal(canAccessArea('superuser', 'gallery'), true);
  });

  it('syncs password reset for multimedia to data/admin-users.json', () => {
    const auth = createAuthManager({
      dataDir: tmpDir,
      sessionSecret: 'test-secret-key-1234567890abcdef',
      getEnvPasscode: () => '',
      getRoleEnvPassword: () => '',
    });

    auth.claimInitialPasscode('SuperPass123', 'OldMulti123');
    assert.equal(auth.authenticate('multimedia', 'OldMulti123').ok, true);

    const resetRes = auth.resetUserPassword('MULTIMEDIA', 'NewMulti456!');
    assert.equal(resetRes.ok, true);

    // Reload fresh manager instance simulating container restart
    const authReloaded = createAuthManager({
      dataDir: tmpDir,
      sessionSecret: 'test-secret-key-1234567890abcdef',
      getEnvPasscode: () => '',
      getRoleEnvPassword: () => '',
    });
    assert.equal(authReloaded.authenticate('multimedia', 'OldMulti123').ok, false);
    assert.equal(authReloaded.authenticate('multimedia', 'NewMulti456!').ok, true);
  });
});

describe('Gallery 180-Day Cleanup Isolation & Media Security', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir();
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('deletes ONLY >=180-day files inside semua foto and NEVER touches upload/', () => {
    const media = createMediaManager(tmpDir);
    const created = media.createAlbum({
      title: 'Ibadah Natal 2026',
      category: 'Ibadah Minggu',
      date: '2026-12-25',
      description: 'Dokumentasi natal',
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    const dirs = media.ensureAlbumDirs(created.album.folderName);
    assert.ok(dirs);

    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    // 1. Expired temp file (200 days old) -> MUST be deleted
    const oldTemp = path.join(dirs.tempDir, 'old-temp.jpg');
    fs.writeFileSync(oldTemp, 'old-temp-bytes');
    const t200 = new Date(nowMs - 200 * dayMs);
    fs.utimesSync(oldTemp, t200, t200);

    // 2. Fresh temp file (10 days old) -> MUST remain
    const freshTemp = path.join(dirs.tempDir, 'fresh-temp.jpg');
    fs.writeFileSync(freshTemp, 'fresh-temp-bytes');
    const t10 = new Date(nowMs - 10 * dayMs);
    fs.utimesSync(freshTemp, t10, t10);

    // 3. Very old permanent upload file (500 days old) -> MUST remain untouched forever
    const oldPermanent = path.join(dirs.permDir, 'forever-upload.jpg');
    fs.writeFileSync(oldPermanent, 'permanent-bytes');
    const t500 = new Date(nowMs - 500 * dayMs);
    fs.utimesSync(oldPermanent, t500, t500);

    assert.equal(path.basename(dirs.tempDir), TEMP_SUBFOLDER);
    assert.equal(path.basename(dirs.permDir), PERM_SUBFOLDER);

    const log = media.runGalleryRetentionCleanup({ trigger: 'manual', nowMs });
    assert.equal(log.deletedCount, 1);
    assert.equal(log.deletedFiles[0].fileName, 'old-temp.jpg');

    assert.equal(fs.existsSync(oldTemp), false);
    assert.equal(fs.existsSync(freshTemp), true);
    assert.equal(fs.existsSync(oldPermanent), true);

    // Public album listing strictly omits tempFiles
    const publicAlbums = media.listAlbums({ includeTemp: false, nowMs });
    assert.equal(publicAlbums.length, 1);
    assert.equal(publicAlbums[0].publishedFiles.length, 1);
    assert.equal(publicAlbums[0].publishedFiles[0].fileName, 'forever-upload.jpg');
    assert.equal(publicAlbums[0].tempFiles, undefined);
  });

  it('rejects path traversal segments and external symlinks', () => {
    assert.equal(isValidSegment('..'), false);
    assert.equal(isValidSegment('../secret'), false);
    assert.equal(isValidSegment('folder\\evil'), false);
    assert.equal(isValidSegment('.env'), false);
    assert.equal(isValidSegment('ok\0bad'), false);
    assert.equal(isValidSegment('semua foto'), true);
    assert.equal(isValidSegment('upload'), true);

    const base = path.join(tmpDir, 'Galeri');
    fs.mkdirSync(base, { recursive: true });
    assert.equal(resolveInsideBase(base, '../outside.jpg'), null);
    assert.equal(resolveInsideBase(base, 'album', '..', '..', 'etc', 'passwd'), null);
    assert.ok(resolveInsideBase(base, 'Natal 2026', 'upload', 'foto.jpg'));

    // Folder sanitizer strips unsafe traversal/separator chars
    const safeName = sanitizeAlbumFolderName('../../Paskah:2027*');
    assert.ok(safeName);
    assert.equal(safeName.includes('..'), false);
    assert.equal(safeName.includes('/'), false);

    // Symlink escape detection
    const outsideDir = makeTempDir();
    try {
      const outsideFile = path.join(outsideDir, 'secret.jpg');
      fs.writeFileSync(outsideFile, 'secret');
      const linkPath = path.join(base, 'evil-link.jpg');
      fs.symlinkSync(outsideFile, linkPath);
      assert.equal(isRealPathInsideBase(base, linkPath), false);
    } finally {
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }
  });

  it('validates strict YouTube URL allowlist and extracts 11-char ID', () => {
    assert.equal(extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ?t=10'), 'dQw4w9WgXcQ');
    assert.equal(extractYouTubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(
      extractYouTubeId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'),
      'dQw4w9WgXcQ'
    );
    assert.equal(extractYouTubeId('https://evil.example.com/watch?v=dQw4w9WgXcQ'), null);
    assert.equal(extractYouTubeId('javascript:alert(1)'), null);
    assert.equal(extractYouTubeId('https://youtube.com/watch?v=short'), null);
  });
});
