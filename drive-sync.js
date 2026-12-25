// Google Drive Sync (appDataFolder) — 100% client-side, tanpa backend / database sendiri.
// Keamanan & Integritas:
// - Refresh token disimpan di Cloudflare Worker; access token hanya di memori
// - Database lokal diisolasi per akun Google menggunakan `sub`
// - Upload memakai `multipart/related` sesuai spesifikasi Google Drive API v3
// - Cek konflik `modifiedTime` sebelum upload agar backup antar-perangkat tidak saling menimpa diam-diam
//
(function () {
    const GOOGLE_CLIENT_ID = '102669712645-832u5gcjk1hpnb787f1fbfopig7cboe8.apps.googleusercontent.com'; // <-- PASTE CLIENT ID DI SINI

    const WORKER_URL = 'https://dompetku-pintar.achvatarch.workers.dev'; // <-- alamat Worker, tanpa / di akhir
    const SESSION_KEY = 'dompetku_session';
    const VERIFIER_KEY = 'dompetku_verifier';
    const BACKUP_FILE_NAME = 'dompetku-backup.json';

    let memoryToken = null;
    let memoryTokenExpiresAt = 0;

    const isConfigured = () => !WORKER_URL.includes('GANTI-INI');
    // "Aktif" = punya sesi; access token diambil otomatis saat dibutuhkan
    const hasActiveToken = () => Boolean(localStorage.getItem(SESSION_KEY));
    function clearMemoryToken() { memoryToken = null; memoryTokenExpiresAt = 0; }
    const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');

    function callWorker(path, { session, body } = {}) {
        const headers = {};
        if (session) headers.Authorization = 'Bearer ' + session;
        if (body) headers['Content-Type'] = 'application/json';
        return fetch(WORKER_URL + path, { method: 'POST', headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    }

    async function ensureValidToken() {
        if (memoryToken && Date.now() < memoryTokenExpiresAt) return memoryToken;
        const session = localStorage.getItem(SESSION_KEY);
        const res = session ? await callWorker('/auth/token', { session }) : null;
        if (!res || res.status === 401) {
            localStorage.removeItem(SESSION_KEY);
            throw new Error('Sesi Google berakhir. Silakan login ulang.');
        }
        if (!res.ok) throw new Error('Server login sedang bermasalah.');
        const t = await res.json();
        memoryToken = t.access_token;
        memoryTokenExpiresAt = Date.now() + t.expires_in * 1000 - 60000;
        return memoryToken;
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

    async function signIn() {
        if (!isConfigured()) throw new Error('WORKER_URL belum diisi di drive-sync.js');
        const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
        localStorage.setItem(VERIFIER_KEY, verifier);
        const challenge = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
        location.assign(WORKER_URL + '/auth/start?challenge=' + challenge);
    }

    // Dipanggil saat app dibuka: selesaikan login kalau baru balik dari Google
    async function completeSignIn() {
        const params = new URLSearchParams(location.hash.slice(1));
        const handoff = params.get('handoff');
        const error = params.get('login_error');
        if (!handoff && !error) return null;
        history.replaceState(history.state, '', location.pathname + location.search);
        if (error) throw new Error(error === 'izin' ? 'Izin Google Drive belum dicentang. Login lagi dan centang.' : 'Login Google dibatalkan atau gagal.');
        const res = await callWorker('/auth/claim', { body: { handoff, verifier: localStorage.getItem(VERIFIER_KEY) } });
        if (!res.ok) throw new Error('Login gagal, coba lagi.');
        localStorage.setItem(SESSION_KEY, (await res.json()).session);
        localStorage.removeItem(VERIFIER_KEY);
        clearMemoryToken();
        return fetchUserProfile(await ensureValidToken());
    }

    async function signOut() {
        const session = localStorage.getItem(SESSION_KEY);
        localStorage.removeItem(SESSION_KEY);
        clearMemoryToken();
        if (session) await callWorker('/auth/logout', { session }).catch(() => {});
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
        const token = await ensureValidToken();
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
        const token = await ensureValidToken();
        const remoteMeta = await getRemoteBackupMeta(token);
        if (!remoteMeta) {
            throw Object.assign(new Error('Belum ada file backup di Google Drive akun ini.'), { code: 'NO_BACKUP' });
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
        completeSignIn,
        signOut,
        pushBackup,
        pullBackup
    };
})();