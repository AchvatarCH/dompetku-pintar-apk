// Google Drive Sync (appDataFolder) — 100% client-side, tanpa backend / database sendiri.
// Keamanan & Integritas:
// - Access token hanya disimpan di MEMORI (tidak pernah disimpan di IndexedDB/localStorage)
// - Database lokal diisolasi per akun Google menggunakan `sub`
// - Upload memakai `multipart/related` sesuai spesifikasi Google Drive API v3
// - Cek konflik `modifiedTime` sebelum upload agar backup antar-perangkat tidak saling menimpa diam-diam
//
// CARA SETUP (sekali saja, gratis):
// 1. Buka https://console.cloud.google.com/
// 2. Buat Project baru & aktifkan "Google Drive API"
// 3. OAuth consent screen: External + scope drive.appdata, userinfo.email, userinfo.profile
// 4. Credentials > OAuth client ID > Web application
//    Authorized JavaScript origins: https://USERNAME.github.io (dan http://localhost untuk tes)
// 5. Paste Client ID ke GOOGLE_CLIENT_ID di bawah ini:
(function () {
    const GOOGLE_CLIENT_ID = '102669712645-832u5gcjk1hpnb787f1fbfopig7cboe8.apps.googleusercontent.com'; // <-- PASTE CLIENT ID DI SINI

    const SCOPES = [
        'https://www.googleapis.com/auth/drive.appdata',
        'https://www.googleapis.com/auth/userinfo.email',
        'https://www.googleapis.com/auth/userinfo.profile'
    ].join(' ');
    const BACKUP_FILE_NAME = 'dompetku-backup.json';

    // Access token HANYA di memori sesi ini (aman dari pembacaan DB lokal setelah reload)
    let memoryToken = null;
    let memoryTokenExpiresAt = 0;
    let gisLoaded = false;

    function isConfigured() {
        return Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_ID.includes('.apps.googleusercontent.com'));
    }

    function hasActiveToken() {
        return Boolean(memoryToken && Date.now() < memoryTokenExpiresAt);
    }

    function clearMemoryToken() {
        memoryToken = null;
        memoryTokenExpiresAt = 0;
    }

    function loadGisScript() {
        if (gisLoaded && window.google?.accounts?.oauth2) return Promise.resolve();
        return new Promise((resolve, reject) => {
            if (window.google?.accounts?.oauth2) {
                gisLoaded = true;
                return resolve();
            }
            const existing = document.getElementById('gisScript');
            if (existing) {
                existing.addEventListener('load', () => { gisLoaded = true; resolve(); }, { once: true });
                existing.addEventListener('error', () => reject(new Error('Gagal memuat layanan Google.')), { once: true });
                return;
            }
            const s = document.createElement('script');
            s.id = 'gisScript';
            s.src = 'https://accounts.google.com/gsi/client';
            s.async = true;
            s.defer = true;
            s.onload = () => { gisLoaded = true; resolve(); };
            s.onerror = () => reject(new Error('Tidak dapat memuat Google Login. Periksa koneksi internet.'));
            document.head.appendChild(s);
        });
    }

    async function requestAccessToken(promptMode = '', loginHint = '') {
        if (!isConfigured()) {
            throw new Error('GOOGLE_CLIENT_ID belum diisi di drive-sync.js');
        }
        await loadGisScript();
        return new Promise((resolve, reject) => {
            const client = google.accounts.oauth2.initTokenClient({
                client_id: GOOGLE_CLIENT_ID,
                scope: SCOPES,
                callback: resp => {
                    if (resp.error || !resp.access_token) {
                        return reject(new Error('Login Google dibatalkan atau gagal.'));
                    }
                    memoryToken = resp.access_token;
                    memoryTokenExpiresAt = Date.now() + (Number(resp.expires_in) || 3600) * 1000 - 60000;
                    resolve(memoryToken);
                }
            });
            const opts = {};
            if (promptMode) opts.prompt = promptMode;
            if (loginHint) opts.login_hint = loginHint;
            client.requestAccessToken(opts);
        });
    }

    async function ensureValidToken(interactive = true) {
        if (memoryToken && Date.now() < memoryTokenExpiresAt) return memoryToken;
        if (!interactive) throw new Error('Sesi Google berakhir. Silakan login ulang.');
        const profile = await DompetkuDB.getSetting('google_profile', null);
        return requestAccessToken('', profile?.email || '');
    }

    async function fetchUserProfile(token) {
        const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: 'Bearer ' + token }
        });
        if (!res.ok) throw new Error('Gagal mengambil info akun Google.');
        const info = await res.json();
        if (!info.sub) throw new Error('ID akun Google (sub) tidak ditemukan.');
        return {
            sub: String(info.sub),
            email: info.email || '',
            name: info.name || info.email || 'Akun Google',
            picture: info.picture || ''
        };
    }

    // Login: mengembalikan { sub, email, name, picture } tanpa menulis token ke DB lokal
    async function signIn() {
        const token = await requestAccessToken('select_account');
        return fetchUserProfile(token);
    }

    async function signOut() {
        if (memoryToken && window.google?.accounts?.oauth2) {
            try { google.accounts.oauth2.revoke(memoryToken, () => {}); } catch (_) {}
        }
        clearMemoryToken();
    }

    async function getRemoteBackupMeta(token) {
        const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id,name,modifiedTime)&q=${encodeURIComponent(`name='${BACKUP_FILE_NAME}' and trashed=false`)}`;
        const res = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
        if (!res.ok) throw new Error('Gagal memeriksa Google Drive.');
        const data = await res.json();
        return data.files && data.files.length > 0 ? data.files[0] : null;
    }

    // Bangun body `multipart/related` sesuai spesifikasi Google Drive API v3
    function buildMultipartRelatedBody(metadata, contentJson, boundary) {
        const delimiter = `\r\n--${boundary}\r\n`;
        const closeDelimiter = `\r\n--${boundary}--`;
        return (
            `--${boundary}\r\n` +
            `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
            JSON.stringify(metadata) +
            delimiter +
            `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
            contentJson +
            closeDelimiter
        );
    }

    async function pushBackup(payload, { force = false } = {}) {
        const token = await ensureValidToken(true);
        const remoteMeta = await getRemoteBackupMeta(token);
        const lastKnownRemoteMod = await DompetkuDB.getSetting('drive_last_remote_modified', null);

        // Deteksi konflik: file di Drive berubah sejak terakhir kali perangkat ini sinkronisasi
        if (!force && remoteMeta && remoteMeta.modifiedTime) {
            if (!lastKnownRemoteMod || remoteMeta.modifiedTime !== lastKnownRemoteMod) {
                const err = new Error('Backup di Google Drive lebih baru atau berasal dari perangkat lain.');
                err.code = 'SYNC_CONFLICT';
                err.remoteModifiedTime = remoteMeta.modifiedTime;
                err.hasKnownBaseline = Boolean(lastKnownRemoteMod);
                throw err;
            }
        }

        const existingId = remoteMeta ? remoteMeta.id : null;
        const metadata = existingId
            ? { name: BACKUP_FILE_NAME }
            : { name: BACKUP_FILE_NAME, parents: ['appDataFolder'] };

        const boundary = 'dompetku_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2);
        const body = buildMultipartRelatedBody(metadata, JSON.stringify(payload), boundary);

        const endpoint = existingId
            ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart&fields=id,name,modifiedTime`
            : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime';

        const res = await fetch(endpoint, {
            method: existingId ? 'PATCH' : 'POST',
            headers: {
                Authorization: 'Bearer ' + token,
                'Content-Type': `multipart/related; boundary=${boundary}`
            },
            body
        });
        if (!res.ok) throw new Error('Gagal mengunggah backup ke Google Drive.');

        const result = await res.json();
        const syncedAt = result.modifiedTime || new Date().toISOString();
        await Promise.all([
            DompetkuDB.setSetting('drive_last_remote_modified', syncedAt),
            DompetkuDB.setSetting('google_last_sync', syncedAt)
        ]);
        return syncedAt;
    }

    async function pullBackup() {
        const token = await ensureValidToken(true);
        const remoteMeta = await getRemoteBackupMeta(token);
        if (!remoteMeta) {
            throw new Error('Belum ada file backup di Google Drive akun ini.');
        }
        const res = await fetch(`https://www.googleapis.com/drive/v3/files/${remoteMeta.id}?alt=media`, {
            headers: { Authorization: 'Bearer ' + token }
        });
        if (!res.ok) throw new Error('Gagal mengunduh backup dari Google Drive.');
        const payload = await res.json();
        return { payload, modifiedTime: remoteMeta.modifiedTime || new Date().toISOString() };
    }

    window.DompetkuDrive = {
        isConfigured,
        hasActiveToken,
        clearMemoryToken,
        signIn,
        signOut,
        pushBackup,
        pullBackup
    };
})();
