// IndexedDB Local Database untuk Dompetku Pintar (100% di perangkat user)
// Mendukung isolasi database per akun Google (berdasarkan `sub`).
(function () {
    const GUEST_DB_NAME = 'dompetku_local_db';
    const DB_KEY = 'dompetku_active_db';
    const DB_VERSION = 1;

    let currentDbName = localStorage.getItem(DB_KEY) || GUEST_DB_NAME;
    let dbPromise = null;
    let dbInstance = null;

    const DEFAULT_CATEGORIES = [
        { name: 'Makan & Minum', type: 'expense' },
        { name: 'Transport', type: 'expense' },
        { name: 'Belanja', type: 'expense' },
        { name: 'Tagihan', type: 'expense' },
        { name: 'Kesehatan', type: 'expense' },
        { name: 'Hiburan', type: 'expense' },
        { name: 'Pendidikan', type: 'expense' },
        { name: 'Gaji', type: 'income' },
        { name: 'Bonus', type: 'income' },
        { name: 'Lainnya', type: 'both' }
    ];

    function sanitizeSub(sub) {
        return String(sub || '').replace(/[^a-zA-Z0-9_-]/g, '');
    }

    function getUserDbName(sub) {
        const clean = sanitizeSub(sub);
        return clean ? `dompetku_user_${clean}` : GUEST_DB_NAME;
    }

    function getActiveDbName() {
        return currentDbName;
    }

    function isGuestDb() {
        return currentDbName === GUEST_DB_NAME;
    }

    function openDB(name = currentDbName) {
        if (dbPromise && name === currentDbName) return dbPromise;
        const p = new Promise((resolve, reject) => {
            const req = indexedDB.open(name, DB_VERSION);
            req.onupgradeneeded = e => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('wallets')) {
                    db.createObjectStore('wallets', { keyPath: 'id', autoIncrement: true });
                }
                if (!db.objectStoreNames.contains('categories')) {
                    db.createObjectStore('categories', { keyPath: 'id', autoIncrement: true });
                }
                if (!db.objectStoreNames.contains('transactions')) {
                    const txStore = db.createObjectStore('transactions', { keyPath: 'id', autoIncrement: true });
                    txStore.createIndex('by_date', 'transaction_date', { unique: false });
                    txStore.createIndex('by_wallet', 'wallet_id', { unique: false });
                }
                if (!db.objectStoreNames.contains('settings')) {
                    db.createObjectStore('settings', { keyPath: 'key' });
                }
            };
            req.onsuccess = () => {
                if (name === currentDbName) dbInstance = req.result;
                resolve(req.result);
            };
            req.onerror = () => reject(req.error);
        });
        if (name === currentDbName) dbPromise = p;
        return p;
    }

    function closeActiveDB() {
        if (dbInstance) {
            try { dbInstance.close(); } catch (_) {}
            dbInstance = null;
        }
        dbPromise = null;
    }

    async function switchDatabase(targetName) {
        const nextName = targetName || GUEST_DB_NAME;
        if (nextName === currentDbName && dbInstance) {
            await seedIfEmpty();
            return nextName;
        }
        closeActiveDB();
        currentDbName = nextName;
        localStorage.setItem(DB_KEY, currentDbName);
        await openDB(currentDbName);
        await seedIfEmpty();
        return currentDbName;
    }

    async function switchToGuest() {
        return switchDatabase(GUEST_DB_NAME);
    }

    async function switchToUser(sub) {
        return switchDatabase(getUserDbName(sub));
    }

    function reqToPromise(req) {
        return new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async function getAll(storeName) {
        const db = await openDB();
        const tx = db.transaction(storeName, 'readonly');
        return reqToPromise(tx.objectStore(storeName).getAll());
    }

    async function getById(storeName, id) {
        const db = await openDB();
        const tx = db.transaction(storeName, 'readonly');
        return reqToPromise(tx.objectStore(storeName).get(id));
    }

    async function addItem(storeName, item) {
        const db = await openDB();
        const tx = db.transaction(storeName, 'readwrite');
        return reqToPromise(tx.objectStore(storeName).add(item));
    }

    async function putItem(storeName, item) {
        const db = await openDB();
        const tx = db.transaction(storeName, 'readwrite');
        return reqToPromise(tx.objectStore(storeName).put(item));
    }

    async function deleteItem(storeName, id) {
        const db = await openDB();
        const tx = db.transaction(storeName, 'readwrite');
        return reqToPromise(tx.objectStore(storeName).delete(id));
    }

    async function getSetting(key, fallback = null) {
        const row = await getById('settings', key);
        return row ? row.value : fallback;
    }

    async function setSetting(key, value) {
        return putItem('settings', { key, value });
    }

    async function deleteSetting(key) {
        return deleteItem('settings', key);
    }

    async function seedIfEmpty() {
        const seeded = await getSetting('seeded', false);
        if (seeded) return;

        const existingWallets = await getAll('wallets');
        if (existingWallets.length === 0) {
            await addItem('wallets', {
                name: 'Tunai',
                type: 'cash',
                balance: 0,
                is_default: true,
                is_active: true,
                created_at: new Date().toISOString()
            });
            await addItem('wallets', {
                name: 'Non-Tunai',
                type: 'non_cash',
                balance: 0,
                is_default: true,
                is_active: true,
                created_at: new Date().toISOString()
            });
        }

        const existingCats = await getAll('categories');
        if (existingCats.length === 0) {
            for (const c of DEFAULT_CATEGORIES) {
                await addItem('categories', { name: c.name, type: c.type });
            }
        }

        await setSetting('display_name', 'Kamu');
        await setSetting('hide_balance', false);
        await setSetting('seeded', true);
    }

    async function restoreDefaultCategories() {
        const existing = await getAll('categories');
        const names = new Set(existing.map(c => c.name.trim().toLowerCase()));
        let added = 0;
        for (const c of DEFAULT_CATEGORIES) {
            if (!names.has(c.name.toLowerCase())) {
                await addItem('categories', { name: c.name, type: c.type });
                added++;
            }
        }
        return added;
    }

    async function hasUserData(dbName = currentDbName) {
        const db = dbName === currentDbName ? await openDB() : await openDB(dbName);
        const [wallets, transactions] = await Promise.all([
            new Promise((res, rej) => { const r = db.transaction('wallets', 'readonly').objectStore('wallets').getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }),
            new Promise((res, rej) => { const r = db.transaction('transactions', 'readonly').objectStore('transactions').getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })
        ]);
        if (dbName !== currentDbName) {
            try { db.close(); } catch (_) {}
        }
        return transactions.length > 0 || wallets.some(w => !w.is_default || Number(w.balance) > 0);
    }

    // Export isi DB aktif (tanpa token / secret)
    async function exportAll() {
        const [wallets, categories, transactions, settings] = await Promise.all([
            getAll('wallets'),
            getAll('categories'),
            getAll('transactions'),
            getAll('settings')
        ]);
        const safeSettings = settings.filter(s =>
            s.key !== 'google_access_token' &&
            s.key !== 'google_token_expires' &&
            s.key !== 'drive_last_remote_modified'
        );
        return {
            app: 'Dompetku Pintar Local',
            version: 1,
            exported_at: new Date().toISOString(),
            data: { wallets, categories, transactions, settings: safeSettings }
        };
    }

    // Import ke DB aktif (mempertahankan key lokal tertentu jika diminta)
    async function importAll(payload) {
        if (!payload || !payload.data || !Array.isArray(payload.data.wallets)) {
            throw new Error('Format file backup tidak valid.');
        }
        const db = await openDB();
        const preservedKeys = ['google_profile', 'drive_last_remote_modified', 'google_last_sync', 'pin_enabled', 'pin_hash', 'pin_salt'];
        const preserved = {};
        for (const k of preservedKeys) {
            const v = await getSetting(k, undefined);
            if (v !== undefined) preserved[k] = v;
        }
        return new Promise((resolve, reject) => {
            const tx = db.transaction(['wallets', 'categories', 'transactions', 'settings'], 'readwrite');
            for (const name of ['wallets', 'categories', 'transactions', 'settings']) {
                const store = tx.objectStore(name);
                store.clear();
                for (const item of (payload.data[name] || [])) {
                    if (name === 'settings' && (item.key === 'google_access_token' || item.key === 'google_token_expires')) continue;
                    store.put(item);
                }
            }
            const sStore = tx.objectStore('settings');
            for (const [key, value] of Object.entries(preserved)) {
                sStore.put({ key, value });
            }
            sStore.put({ key: 'seeded', value: true });
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error || new Error('Gagal mengimpor backup.'));
        });
    }

    // Atomic: tambah transaksi + update saldo dompet
    async function addTransaction(data) {
        const db = await openDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(['wallets', 'transactions'], 'readwrite');
            const wStore = tx.objectStore('wallets');
            const tStore = tx.objectStore('transactions');

            const getFrom = wStore.get(Number(data.wallet_id));
            getFrom.onerror = () => reject(new Error('Gagal membaca dompet.'));
            getFrom.onsuccess = () => {
                const wFrom = getFrom.result;
                if (!wFrom || !wFrom.is_active) {
                    tx.abort();
                    return reject(new Error('Dompet tidak ditemukan.'));
                }

                const amount = Number(data.amount);
                if (!amount || amount <= 0) {
                    tx.abort();
                    return reject(new Error('Nominal harus lebih dari 0.'));
                }

                if (data.type === 'transfer') {
                    const toId = Number(data.to_wallet_id);
                    if (!toId || toId === wFrom.id) {
                        tx.abort();
                        return reject(new Error('Dompet tujuan tidak valid.'));
                    }
                    if (wFrom.balance < amount) {
                        tx.abort();
                        return reject(new Error('Saldo tidak cukup. Tersedia: Rp ' + Math.round(wFrom.balance).toLocaleString('id-ID')));
                    }
                    const getTo = wStore.get(toId);
                    getTo.onsuccess = () => {
                        const wTo = getTo.result;
                        if (!wTo || !wTo.is_active) {
                            tx.abort();
                            return reject(new Error('Dompet tujuan tidak ditemukan.'));
                        }
                        wFrom.balance = Number(wFrom.balance) - amount;
                        wTo.balance = Number(wTo.balance) + amount;
                        wStore.put(wFrom);
                        wStore.put(wTo);
                        tStore.add({
                            type: 'transfer',
                            wallet_id: wFrom.id,
                            to_wallet_id: wTo.id,
                            category_id: null,
                            amount,
                            note: (data.note || '').slice(0, 255),
                            transaction_date: data.transaction_date,
                            receipt_data: null,
                            created_at: new Date().toISOString()
                        });
                    };
                } else {
                    if (data.type === 'expense' && wFrom.balance < amount) {
                        tx.abort();
                        return reject(new Error('Saldo tidak cukup. Tersedia: Rp ' + Math.round(wFrom.balance).toLocaleString('id-ID')));
                    }
                    wFrom.balance = Number(wFrom.balance) + (data.type === 'income' ? amount : -amount);
                    wStore.put(wFrom);
                    tStore.add({
                        type: data.type,
                        wallet_id: wFrom.id,
                        to_wallet_id: null,
                        category_id: data.category_id ? Number(data.category_id) : null,
                        amount,
                        note: (data.note || '').slice(0, 255),
                        transaction_date: data.transaction_date,
                        receipt_data: data.receipt_data || null,
                        created_at: new Date().toISOString()
                    });
                }
            };

            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan transaksi.'));
        });
    }

    // Atomic: edit transaksi + rollback & apply saldo dompet
    async function updateTransaction(id, updates) {
        const db = await openDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(['wallets', 'transactions'], 'readwrite');
            const wStore = tx.objectStore('wallets');
            const tStore = tx.objectStore('transactions');

            const getOld = tStore.get(Number(id));
            getOld.onsuccess = () => {
                const old = getOld.result;
                if (!old) {
                    tx.abort();
                    return reject(new Error('Transaksi tidak ditemukan.'));
                }
                const newAmount = Number(updates.amount);
                if (!newAmount || newAmount <= 0) {
                    tx.abort();
                    return reject(new Error('Nominal harus lebih dari 0.'));
                }

                if (old.type === 'transfer') {
                    const diff = newAmount - Number(old.amount);
                    const gA = wStore.get(old.wallet_id);
                    const gB = wStore.get(old.to_wallet_id);
                    gA.onsuccess = () => {
                        const wA = gA.result;
                        gB.onsuccess = () => {
                            const wB = gB.result;
                            if (!wA || !wB) { tx.abort(); return reject(new Error('Dompet tidak ditemukan.')); }
                            if (wA.balance < diff) { tx.abort(); return reject(new Error('Saldo dompet asal tidak cukup.')); }
                            wA.balance = Number(wA.balance) - diff;
                            wB.balance = Number(wB.balance) + diff;
                            wStore.put(wA);
                            wStore.put(wB);
                            old.amount = newAmount;
                            old.note = (updates.note || '').slice(0, 255);
                            old.transaction_date = updates.transaction_date || old.transaction_date;
                            tStore.put(old);
                        };
                    };
                } else {
                    const newWalletId = Number(updates.wallet_id || old.wallet_id);
                    const gOldW = wStore.get(old.wallet_id);
                    gOldW.onsuccess = () => {
                        const wOld = gOldW.result;
                        if (wOld) {
                            wOld.balance = Number(wOld.balance) + (old.type === 'income' ? -Number(old.amount) : Number(old.amount));
                        }
                        if (newWalletId === old.wallet_id) {
                            if (old.type === 'expense' && wOld.balance < newAmount) {
                                tx.abort();
                                return reject(new Error('Saldo tidak cukup.'));
                            }
                            wOld.balance = Number(wOld.balance) + (old.type === 'income' ? newAmount : -newAmount);
                            wStore.put(wOld);
                            applyAndPut();
                        } else {
                            wStore.put(wOld);
                            const gNewW = wStore.get(newWalletId);
                            gNewW.onsuccess = () => {
                                const wNew = gNewW.result;
                                if (!wNew) { tx.abort(); return reject(new Error('Dompet baru tidak ditemukan.')); }
                                if (old.type === 'expense' && wNew.balance < newAmount) {
                                    tx.abort();
                                    return reject(new Error('Saldo dompet baru tidak cukup.'));
                                }
                                wNew.balance = Number(wNew.balance) + (old.type === 'income' ? newAmount : -newAmount);
                                wStore.put(wNew);
                                applyAndPut();
                            };
                        }
                        function applyAndPut() {
                            old.amount = newAmount;
                            old.wallet_id = newWalletId;
                            old.category_id = updates.category_id ? Number(updates.category_id) : null;
                            old.note = (updates.note || '').slice(0, 255);
                            old.transaction_date = updates.transaction_date || old.transaction_date;
                            tStore.put(old);
                        }
                    };
                }
            };

            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error || new Error('Gagal memperbarui transaksi.'));
        });
    }

    // Atomic: hapus transaksi + kembalikan saldo dompet
    async function deleteTransaction(id) {
        const db = await openDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(['wallets', 'transactions'], 'readwrite');
            const wStore = tx.objectStore('wallets');
            const tStore = tx.objectStore('transactions');

            const getOld = tStore.get(Number(id));
            getOld.onsuccess = () => {
                const old = getOld.result;
                if (!old) { tx.abort(); return reject(new Error('Transaksi tidak ditemukan.')); }

                if (old.type === 'transfer') {
                    const gA = wStore.get(old.wallet_id);
                    const gB = wStore.get(old.to_wallet_id);
                    gA.onsuccess = () => {
                        const wA = gA.result;
                        gB.onsuccess = () => {
                            const wB = gB.result;
                            if (wA) { wA.balance = Number(wA.balance) + Number(old.amount); wStore.put(wA); }
                            if (wB) { wB.balance = Number(wB.balance) - Number(old.amount); wStore.put(wB); }
                            tStore.delete(old.id);
                        };
                    };
                } else {
                    const gW = wStore.get(old.wallet_id);
                    gW.onsuccess = () => {
                        const w = gW.result;
                        if (w) {
                            w.balance = Number(w.balance) + (old.type === 'income' ? -Number(old.amount) : Number(old.amount));
                            wStore.put(w);
                        }
                        tStore.delete(old.id);
                    };
                }
            };

            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error || new Error('Gagal menghapus transaksi.'));
        });
    }

    async function resetAll() {
        const db = await openDB();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(['wallets', 'categories', 'transactions', 'settings'], 'readwrite');
            for (const name of ['wallets', 'categories', 'transactions', 'settings']) {
                tx.objectStore(name).clear();
            }
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
        });
        await seedIfEmpty();
    }

    window.DompetkuDB = {
        GUEST_DB_NAME,
        getActiveDbName,
        getUserDbName,
        isGuestDb,
        switchDatabase,
        switchToGuest,
        switchToUser,
        hasUserData,
        init: seedIfEmpty,
        getAll,
        getById,
        addItem,
        putItem,
        deleteItem,
        getSetting,
        setSetting,
        deleteSetting,
        restoreDefaultCategories,
        addTransaction,
        updateTransaction,
        deleteTransaction,
        exportAll,
        importAll,
        resetAll
    };
})();
