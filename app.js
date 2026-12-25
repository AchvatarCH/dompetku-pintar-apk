// Dompetku Pintar — Full-Local Offline PWA (IndexedDB)
(function () {
    const state = {
        view: 'dashboard',
        trxType: 'expense',
        trxDetailId: null,
        hideBalance: false,
        displayName: 'Kamu',
        wallets: [],
        categories: [],
        transactions: [],
        history: { range: 'all', month: curMonth(), type: '', wallet: 0 },
        report: { period: 'monthly', month: curMonth(), year: new Date().getFullYear() },
        receiptTemp: null,
        editingCatId: null,
        showAddWallet: false,
        showEditTrx: false,
        googleProfile: null,
        googleLastSync: null,
        pinEnabled: false,
        localDirty: false,
        isSyncing: false
    };

    const ICONS = {
        sun: `<svg class="icon-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`,
        moon: `<svg class="icon-moon" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
        back: `<svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>`,
        cash: `<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M22 10H2"/></svg>`,
        card: `<svg viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>`,
        up: `<svg viewBox="0 0 24 24"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>`,
        down: `<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>`,
        transfer: `<svg viewBox="0 0 24 24"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`,
        eye: `<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
        eyeOff: `<svg viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`
    };

    const MONTH_NAMES = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
    const MONTH_FULL = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
    const TYPE_LABELS = { income: 'Pemasukan', expense: 'Pengeluaran', both: 'Keduanya' };

    function esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
    }
    function today() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    function curMonth() {
        return today().slice(0, 7);
    }
    function fmtRp(n) {
        return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
    }
    function fmtShort(n) {
        n = Number(n) || 0;
        if (n >= 1000000) return 'Rp ' + (n / 1000000).toFixed(1) + 'jt';
        if (n >= 1000) return 'Rp ' + Math.round(n / 1000) + 'rb';
        return 'Rp ' + Math.round(n);
    }
    function fmtDate(iso) {
        if (!iso) return '';
        const [y, m, d] = iso.split('-');
        return `${parseInt(d, 10)} ${MONTH_NAMES[parseInt(m, 10) - 1]} ${y}`;
    }
    function fmtDateShort(iso) {
        if (!iso) return '';
        const [, m, d] = iso.split('-');
        return `${parseInt(d, 10)} ${MONTH_NAMES[parseInt(m, 10) - 1]}`;
    }
    function parseAmount(str) {
        return Number(String(str || '').replace(/\D/g, '')) || 0;
    }

    let toastTimer = null;
    function toast(msg, isError = false) {
        const el = document.getElementById('toast');
        el.textContent = msg;
        el.className = 'toast show' + (isError ? ' error' : '');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
    }

    function showConfirm({ title = 'Konfirmasi', message = '', confirmText = 'Ya, Lanjutkan', cancelText = 'Batal', danger = true } = {}) {
        return new Promise(resolve => {
            const old = document.getElementById('confirmModal');
            if (old) old.remove();

            const backdrop = document.createElement('div');
            backdrop.id = 'confirmModal';
            backdrop.setAttribute('aria-labelledby', 'confirmTitle');
            backdrop.setAttribute('aria-describedby', 'confirmMessage');
            const previous = document.activeElement;
            backdrop.className = 'confirm-backdrop';
            backdrop.setAttribute('role', 'dialog');
            backdrop.setAttribute('aria-modal', 'true');
            const iconSvg = danger
                ? `<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`
                : `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
            backdrop.innerHTML = `
                <div class="confirm-sheet">
                    <div class="confirm-handle"></div>
                    <div class="confirm-icon ${danger ? '' : 'neutral'}">${iconSvg}</div>
                    <div id="confirmTitle" class="confirm-title">${esc(title)}</div>
                    <div id="confirmMessage" class="confirm-msg">${esc(message)}</div>
                    <div class="confirm-actions">
                        <button type="button" class="confirm-btn cancel">${esc(cancelText)}</button>
                        <button type="button" class="confirm-btn ok ${danger ? 'danger' : ''}">${esc(confirmText)}</button>
                    </div>
                </div>
            `;
            document.body.appendChild(backdrop);

            let settled = false;
            const close = result => {
                if (settled) return;
                settled = true;
                document.removeEventListener('keydown', onKey);
                previous?.focus({ preventScroll: true });
                backdrop.classList.remove('open');
                setTimeout(() => backdrop.remove(), 220);
                resolve(result);
            };

            backdrop.querySelector('.confirm-btn.cancel').addEventListener('click', () => close(false));
            backdrop.querySelector('.confirm-btn.ok').addEventListener('click', () => close(true));
            backdrop.addEventListener('click', e => { if (e.target === backdrop) close(false); });
            const cancel = backdrop.querySelector('.cancel');
            const ok = backdrop.querySelector('.ok');
            function onKey(event) {
                if (event.key === 'Escape') close(false);
                if (event.key === 'Tab') {
                    event.preventDefault();
                    (document.activeElement === cancel ? ok : cancel).focus();
                }
            }
            document.addEventListener('keydown', onKey);
            requestAnimationFrame(() => {
                if (settled) return;
                backdrop.classList.add('open');
                cancel.focus({ preventScroll: true });
            });
        });
    }

    // Form dibuat ulang saat berpindah layar. Hanya tombol yang menerima tap.
    const appRoot = document.getElementById('app');
    function initPickers() {
        for (const select of appRoot.querySelectorAll('.form-field select:not([hidden])')) {
            const label = select.closest('.form-field').querySelector('label')?.textContent.trim() || 'Tahun';
            const trigger = document.createElement('button');
            trigger.type = 'button';
            trigger.className = 'picker-trigger';
            trigger.setAttribute('aria-haspopup', 'dialog');
            trigger.disabled = select.disabled;
            function sync() {
                trigger.textContent = select.selectedOptions[0]?.textContent.trim() || 'Pilih opsi';
                trigger.setAttribute('aria-label', label + ', ' + trigger.textContent);
            }
            sync();
            select.hidden = true;
            select.before(trigger);
            select.addEventListener('change', sync);
            trigger.addEventListener('click', () => openSelectPicker(select, label));
        }
    }
    new MutationObserver(initPickers).observe(appRoot, { childList: true, subtree: true });

    function openSelectPicker(select, label) {
        const backdrop = document.createElement('dialog');
        backdrop.className = 'select-picker-backdrop';
        backdrop.setAttribute('aria-label', label);
        const sheet = document.createElement('section');
        sheet.className = 'select-picker-sheet';
        const heading = document.createElement('h2');
        heading.className = 'select-picker-title';
        heading.textContent = label;
        const list = document.createElement('div');
        list.className = 'select-picker-list';
        for (const option of select.options) {
            const item = document.createElement('button');
            item.type = 'button';
            item.disabled = option.disabled;
            item.className = 'select-picker-option';
            item.setAttribute('aria-pressed', String(option.selected));
            const text = document.createElement('span');
            text.textContent = option.textContent.trim();
            item.append(text);
            if (option.selected) {
                item.classList.add('selected');
                item.autofocus = true;
                const check = document.createElement('span');
                check.className = 'select-picker-check';
                check.setAttribute('aria-hidden', 'true');
                check.textContent = '✓';
                item.append(check);
            }
            item.addEventListener('click', () => {
                backdrop.close();
                select.value = option.value;
                select.dispatchEvent(new Event('change', { bubbles: true }));
            });
            list.append(item);
        }
        sheet.append(heading, list);
        backdrop.append(sheet);
        backdrop.addEventListener('click', e => { if (e.target === backdrop) backdrop.close(); });
        backdrop.addEventListener('close', () => backdrop.remove(), { once: true });
        document.body.append(backdrop);
        backdrop.showModal();
        requestAnimationFrame(() => backdrop.classList.add('open'));
    }

    function applyTheme(t) {
        document.documentElement.setAttribute('data-theme', t);
        localStorage.setItem('theme', t);
    }
    window.toggleTheme = function () {
        const cur = document.documentElement.getAttribute('data-theme');
        applyTheme(cur === 'dark' ? 'light' : 'dark');
    };

    async function refreshData() {
        const [wallets, categories, transactions, hideBalance, displayName, googleProfile, googleLastSync, pinEnabled, localDirty] = await Promise.all([
            DompetkuDB.getAll('wallets'),
            DompetkuDB.getAll('categories'),
            DompetkuDB.getAll('transactions'),
            DompetkuDB.getSetting('hide_balance', false),
            DompetkuDB.getSetting('display_name', 'Kamu'),
            DompetkuDB.getSetting('google_profile', null),
            DompetkuDB.getSetting('google_last_sync', null),
            window.DompetkuPin ? DompetkuPin.isEnabled() : Promise.resolve(false),
            DompetkuDB.getSetting('local_dirty', false)
        ]);
        state.wallets = wallets.sort((a, b) => (b.is_active - a.is_active) || a.type.localeCompare(b.type) || a.id - b.id);
        state.categories = categories.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
        state.transactions = transactions.sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || (b.created_at || '').localeCompare(a.created_at || ''));
        state.hideBalance = Boolean(hideBalance);
        state.displayName = displayName || 'Kamu';
        state.googleProfile = googleProfile;
        state.googleLastSync = googleLastSync;
        state.pinEnabled = Boolean(pinEnabled);
        state.localDirty = Boolean(localDirty);
    }

    function getWalletMap() {
        const m = {};
        state.wallets.forEach(w => { m[w.id] = w; });
        return m;
    }
    function getCatMap() {
        const m = {};
        state.categories.forEach(c => { m[c.id] = c; });
        return m;
    }
    function getActiveWallets() {
        return state.wallets.filter(w => w.is_active);
    }

    // Dompet Non-Tunai default hanya menjadi parent agregat, bukan tujuan transaksi.
    function getSelectableWallets() {
        return getActiveWallets().filter(w => !(w.type === 'non_cash' && w.is_default));
    }
    function getNonCashTotal() {
        return getActiveWallets().filter(w => w.type === 'non_cash').reduce((s, w) => s + Number(w.balance), 0);
    }
    function getDefaultNonCashId() {
        const w = state.wallets.find(x => x.type === 'non_cash' && x.is_default);
        return w ? w.id : null;
    }
    function getTotalSaldo() {
        return getActiveWallets().reduce((s, w) => s + Number(w.balance), 0);
    }

    let autoSaveTimer = null;

    function getSyncPillInfo() {
        if (state.isSyncing) {
            return { text: 'Menyimpan...', cls: 'saving' };
        }
        if (state.localDirty && state.googleProfile) {
            return { text: 'Belum tersimpan', cls: 'unsaved' };
        }
        if (state.localDirty && !navigator.onLine) {
            return { text: 'Belum tersimpan', cls: 'unsaved' };
        }
        if (state.googleProfile) {
            return { text: 'Tersimpan ✓', cls: '' };
        }
        return { text: 'Lokal', cls: 'local' };
    }

    function updateSyncPill() {
        const pill = document.getElementById('syncStatusPill');
        if (!pill) return;
        const info = getSyncPillInfo();
        pill.textContent = info.text;
        pill.className = 'offline-pill' + (info.cls ? ' ' + info.cls : '');
    }

    window.onSyncPillClick = async function () {
        if (state.isSyncing) return;

        if (!navigator.onLine && state.localDirty) {
            await showConfirm({
                title: 'Nyalakan Internet',
                message: 'Nyalakan data seluler atau WiFi untuk menyimpan perubahan ke Google Drive. Tenang, data kamu sudah aman tersimpan di perangkat ini.',
                confirmText: 'Mengerti',
                cancelText: 'Tutup',
                danger: false
            });
            return;
        }

        if (!state.googleProfile) {
            await showConfirm({
                title: 'Penyimpanan Lokal',
                message: 'Data tersimpan di perangkat ini. Hubungkan akun Google di menu Profil jika ingin backup otomatis ke Google Drive.',
                confirmText: 'Buka Profil',
                cancelText: 'Tutup',
                danger: false
            }).then(go => { if (go) navigate('profile'); });
            return;
        }

        if (!DompetkuDrive.hasActiveToken()) {
            await window.googleSignIn();
        } else if (state.localDirty) {
            await window.googlePush(false, false);
        } else {
            toast('Semua data sudah tersimpan di Google Drive.');
        }
    };

    let autoSaveTokenHintShown = false;

    function scheduleAutoSave() {
        clearTimeout(autoSaveTimer);
        if (!state.googleProfile || !state.localDirty) return;
        if (!navigator.onLine) return;
        if (!window.DompetkuDrive || !DompetkuDrive.hasActiveToken()) {
            if (!autoSaveTokenHintShown) {
                autoSaveTokenHintShown = true;
                toast('Ketuk "Belum tersimpan" untuk aktifkan auto-save sesi ini.');
            }
            return;
        }
        autoSaveTokenHintShown = false;

        autoSaveTimer = setTimeout(() => {
            if (state.localDirty && state.googleProfile && navigator.onLine && DompetkuDrive.hasActiveToken()) {
                window.googlePush(false, true);
            }
        }, 1000);
    }

    let changeSeq = 0;
    async function markDirty() {
        changeSeq++;
        state.localDirty = true;
        await DompetkuDB.setSetting('local_dirty', true);
        updateSyncPill();
        scheduleAutoSave();
    }

    window.addEventListener('online', () => {
        updateSyncPill();
        if (state.localDirty && state.googleProfile) {
            if (window.DompetkuDrive && DompetkuDrive.hasActiveToken()) {
                scheduleAutoSave();
            } else {
                toast('Online kembali — ketuk "Belum tersimpan" untuk sync ke Drive.');
            }
        }
    });
    window.addEventListener('offline', () => {
        clearTimeout(autoSaveTimer);
        updateSyncPill();
    });

    function setTopbar(title, backTarget = null) {
        const tb = document.getElementById('topbar');
        const info = getSyncPillInfo();
        tb.innerHTML = `
            ${backTarget
                ? `<button class="icon-btn" onclick="goBack('${backTarget}')" aria-label="Kembali">${ICONS.back}</button>`
                : `<button type="button" id="syncStatusPill" class="offline-pill ${info.cls}" onclick="onSyncPillClick()">${esc(info.text)}</button>`}
            <span class="topbar-brand">${esc(title)}</span>
            <button class="icon-btn" onclick="toggleTheme()" aria-label="Toggle tema">${ICONS.sun}${ICONS.moon}</button>
        `;
    }

    function updateNav(view) {
        const nav = document.getElementById('bottomNav');
        const hideNav = ['transaction', 'detail', 'wallet', 'categories'].includes(view);
        nav.style.display = hideNav ? 'none' : 'flex';
        nav.querySelectorAll('.nav-item').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.view === view);
        });
    }

    function saveNavigationState(replace = false) {
        const entry = { dompetkuView: state.view, trxDetailId: state.trxDetailId, trxType: state.trxType };
        if (replace) window.history.replaceState(entry, '');
        else window.history.pushState(entry, '');
    }

    async function showView(view, restore = {}) {
        if (window.DompetkuNumpad) DompetkuNumpad.close();
        state.view = view;
        state.trxDetailId = restore.trxDetailId !== undefined ? restore.trxDetailId : state.trxDetailId;
        state.trxType = restore.trxType || state.trxType;
        state.showEditTrx = false;
        state.editingCatId = null;
        if (view !== 'transaction') state.receiptTemp = null;
        await refreshData();
        render();
        window.scrollTo({ top: 0, behavior: 'instant' });
    }

    window.navigate = async function (view, replace = false) {
        state.view = view;
        saveNavigationState(replace);
        await showView(view);
    };

    window.goBack = function (fallback = 'dashboard') {
        if (window.history.state?.dompetkuView) window.history.back();
        else window.navigate(fallback, true);
    };

    window.addEventListener('popstate', async event => {
        const entry = event.state;
        if (entry?.dompetkuView) await showView(entry.dompetkuView, entry);
        else {
            state.trxDetailId = null;
            await showView('dashboard');
            saveNavigationState(true);
        }
    });

    window.openTransaction = async function (type = 'expense') {
        state.trxType = type;
        state.receiptTemp = null;
        await navigate('transaction');
    };

    window.openDetail = async function (id) {
        state.trxDetailId = Number(id);
        state.showEditTrx = false;
        await navigate('detail');
    };

    window.toggleHideBalance = async function () {
        state.hideBalance = !state.hideBalance;
        await DompetkuDB.setSetting('hide_balance', state.hideBalance);
        render();
    };

    function fmtTime(iso) {
        if (!iso) return '';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return '';
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }

    function renderTrxItem(t, wMap, cMap) {
        const isTransfer = t.type === 'transfer';
        const wFrom = wMap[t.wallet_id];
        const wTo = wMap[t.to_wallet_id];
        const cat = cMap[t.category_id];
        const label = isTransfer
            ? `${wFrom ? wFrom.name : '?'} → ${wTo ? wTo.name : '?'}`
            : (t.note || (cat ? cat.name : t.type));
        const timeStr = fmtTime(t.created_at);
        const dateTime = timeStr ? `${fmtDateShort(t.transaction_date)}, ${timeStr}` : fmtDateShort(t.transaction_date);
        const meta = isTransfer
            ? dateTime
            : `${wFrom ? wFrom.name : ''}${cat ? ' · ' + cat.name : ''} · ${dateTime}`;
        const prefix = t.type === 'income' ? '+' : (isTransfer ? '' : '-');
        const icon = t.type === 'income' ? ICONS.up : (t.type === 'expense' ? ICONS.down : ICONS.transfer);
        return `
            <button type="button" class="trx-item" onclick="openDetail(${t.id})">
                <div class="trx-icon ${esc(t.type)}">${icon}</div>
                <div class="trx-info">
                    <div class="trx-name">${esc(label)}</div>
                    <div class="trx-meta">${esc(meta)}</div>
                </div>
                <div class="trx-amount ${esc(t.type)}">${prefix}${fmtShort(t.amount)}</div>
            </button>`;
    }

    function renderDashboard() {
        setTopbar('Dompetku Pintar');
        const wMap = getWalletMap();
        const cMap = getCatMap();
        const month = curMonth();
        let mIncome = 0, mExpense = 0;
        for (const t of state.transactions) {
            if ((t.transaction_date || '').startsWith(month)) {
                if (t.type === 'income') mIncome += Number(t.amount);
                else if (t.type === 'expense') mExpense += Number(t.amount);
            }
        }
        const total = getTotalSaldo();
        const nonCashTotal = getNonCashTotal();
        const defNonCashId = getDefaultNonCashId();
        const active = getActiveWallets();
        const cashW = active.filter(w => w.type === 'cash');
        const defNonCashW = active.find(w => w.id === defNonCashId) || active.find(w => w.type === 'non_cash');
        const extraEwallets = active.filter(w => w.type === 'non_cash' && (!defNonCashW || w.id !== defNonCashW.id));
        const recent = state.transactions.slice(0, 5);
        const mask = v => state.hideBalance ? '••••••••' : v;

        document.getElementById('app').innerHTML = `
            <p style="font-size:12.5px;color:var(--text-muted);margin-bottom:2px;font-weight:500;">${fmtDate(today())}</p>
            <h2 style="font-size:18px;font-weight:700;letter-spacing:-0.3px;margin-bottom:16px;">Halo, ${esc(state.displayName)}</h2>

            <div class="hero-card">
                <div class="hero-top">
                    <span class="hero-label">Total Saldo</span>
                    <button class="hero-eye" onclick="toggleHideBalance()" aria-label="Sembunyikan saldo">
                        ${state.hideBalance ? ICONS.eyeOff : ICONS.eye}
                    </button>
                </div>
                <div class="hero-amount">${mask(fmtRp(total))}</div>
                <div class="hero-row">
                    <div class="hero-stat">
                        <div class="hero-stat-label">Masuk</div>
                        <div class="hero-stat-value income">${mask(fmtShort(mIncome))}</div>
                    </div>
                    <div class="hero-stat">
                        <div class="hero-stat-label">Keluar</div>
                        <div class="hero-stat-value expense">${mask(fmtShort(mExpense))}</div>
                    </div>
                </div>
            </div>

            <div class="section-header">
                <span class="section-title">Dompet</span>
                <button class="section-action" onclick="navigate('wallet')">Kelola</button>
            </div>
            <div class="wallet-scroll">
                ${cashW.map(w => `
                    <button class="wallet-card" onclick="navigate('wallet')">
                        <div class="wallet-icon">${ICONS.cash}</div>
                        <div class="wallet-name">${esc(w.name)}</div>
                        <div class="wallet-balance">${mask(fmtRp(w.balance))}</div>
                    </button>`).join('')}
                ${defNonCashW ? `
                    <button class="wallet-card" onclick="navigate('wallet')">
                        <div class="wallet-icon">${ICONS.card}</div>
                        <div class="wallet-name">Non-Tunai</div>
                        <div class="wallet-balance">${mask(fmtRp(nonCashTotal))}</div>
                    </button>` : ''}
            </div>

            ${extraEwallets.length ? `
                <div class="section-header">
                    <span class="section-title">E-Wallet</span>
                    <button class="section-action" onclick="navigate('wallet')">Kelola</button>
                </div>
                <div class="ewallet-grid">
                    ${extraEwallets.map(ew => `
                        <button class="ew-mini" onclick="navigate('wallet')" style="text-align:left;cursor:pointer;">
                            <div class="ew-mini-avatar">${esc((ew.name || '?')[0].toUpperCase())}</div>
                            <div style="min-width:0;">
                                <div style="font-size:12.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(ew.name)}</div>
                                <div style="font-size:11px;color:var(--text-muted);">${mask(fmtShort(ew.balance))}</div>
                            </div>
                        </button>`).join('')}
                </div>` : ''}

            <div class="section-header"><span class="section-title">Aksi Cepat</span></div>
            <div class="quick-actions">
                <button class="qa-btn" onclick="openTransaction('income')"><div class="qa-icon">${ICONS.up}</div><span class="qa-label">Pemasukan</span></button>
                <button class="qa-btn" onclick="openTransaction('expense')"><div class="qa-icon">${ICONS.down}</div><span class="qa-label">Pengeluaran</span></button>
                <button class="qa-btn" onclick="openTransaction('transfer')"><div class="qa-icon">${ICONS.transfer}</div><span class="qa-label">Transfer</span></button>
            </div>

            <div class="section-header">
                <span class="section-title">Transaksi Terbaru</span>
                <button class="section-action" onclick="navigate('history')">Semua</button>
            </div>
            <div class="trx-list">
                ${recent.length ? recent.map(t => renderTrxItem(t, wMap, cMap)).join('') : '<div class="empty-state">Belum ada transaksi. Tekan + untuk mulai mencatat.</div>'}
            </div>
        `;
    }

    function renderWallet() {
        setTopbar('Dompet', 'dashboard');
        const total = getTotalSaldo();
        const nonCashTotal = getNonCashTotal();
        const defNonCashId = getDefaultNonCashId();
        const cashW = state.wallets.filter(w => w.type === 'cash');
        const defNonCash = state.wallets.find(w => w.id === defNonCashId);
        const subEwallets = state.wallets.filter(w => w.type === 'non_cash' && (!defNonCash || w.id !== defNonCash.id));
        const activeSubCount = subEwallets.filter(w => w.is_active).length;

        document.getElementById('app').innerHTML = `
            <div class="hero-card" style="padding:20px 18px;">
                <div class="hero-label">Total Saldo</div>
                <div class="hero-amount" style="margin-bottom:0;">${fmtRp(total)}</div>
            </div>

            ${cashW.map(w => `
                <div class="card-flush">
                    <div style="padding:16px;display:flex;align-items:center;gap:14px;">
                        <div class="wallet-icon" style="margin:0;width:40px;height:40px;">${ICONS.cash}</div>
                        <div style="flex:1;">
                            <div style="font-size:15px;font-weight:700;">${esc(w.name)}</div>
                            <div style="font-size:12px;color:var(--text-muted);">Tunai</div>
                        </div>
                        <div style="font-size:16px;font-weight:700;">${fmtRp(w.balance)}</div>
                    </div>
                </div>`).join('')}

            <div class="card-flush">
                <div style="padding:16px;display:flex;align-items:center;gap:14px;">
                    <div class="wallet-icon" style="margin:0;width:40px;height:40px;">${ICONS.card}</div>
                    <div style="flex:1;">
                        <div style="font-size:15px;font-weight:700;">Non-Tunai</div>
                        <div style="font-size:12px;color:var(--text-muted);">Total semua saldo non-tunai${activeSubCount ? ` · ${activeSubCount} e-wallet` : ''}</div>
                    </div>
                    <div style="font-size:16px;font-weight:700;">${fmtRp(nonCashTotal)}</div>
                </div>
                <div class="sub-wrap">
                    <div class="card-title" style="margin-bottom:8px;">E-Wallet & Rekening</div>
                    ${defNonCash && Number(defNonCash.balance) > 0 ? `
                        <div class="sub-item">
                            <div class="sub-avatar" style="background:var(--surface-3);color:var(--text-secondary);">N</div>
                            <div style="flex:1;">
                                <div style="font-size:14px;font-weight:700;">${esc(defNonCash.name)}</div>
                                <div style="font-size:11.5px;color:var(--text-muted);">Dompet non-tunai umum</div>
                            </div>
                            <div style="font-size:14px;font-weight:700;">${fmtRp(defNonCash.balance)}</div>
                        </div>` : ''}
                    ${subEwallets.length === 0 && (!defNonCash || Number(defNonCash.balance) === 0)
                        ? `<p style="font-size:13px;color:var(--text-muted);text-align:center;padding:8px 0 12px;">Belum ada e-wallet. Tambahkan GoPay, DANA, ShopeePay, atau rekening bank.</p>`
                        : subEwallets.map(ew => `
                            <div class="sub-item ${ew.is_active ? '' : 'inactive'}">
                                <div class="sub-avatar">${esc((ew.name || '?')[0].toUpperCase())}</div>
                                <div style="flex:1;min-width:0;">
                                    <div style="font-size:14px;font-weight:700;">${esc(ew.name)} ${!ew.is_active ? '<span class="badge both">Nonaktif</span>' : ''}</div>
                                    <div style="font-size:11.5px;color:var(--text-muted);">E-Wallet</div>
                                </div>
                                <div style="text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                                    <div style="font-size:14px;font-weight:700;">${fmtRp(ew.balance)}</div>
                                    ${ew.is_active ? `<button class="btn-xs del" onclick="deactivateWallet(${ew.id}, '${esc(ew.name)}', ${Number(ew.balance)})">Nonaktifkan</button>` : ''}
                                </div>
                            </div>`).join('')}

                    <button class="btn-outline" style="border-style:dashed;margin-top:4px;" onclick="toggleAddWalletForm()">+ Tambah E-Wallet</button>
                    ${state.showAddWallet ? `
                        <form class="card" style="margin:10px 0 0;padding:14px;" onsubmit="submitAddWallet(event)">
                            <div class="form-row">
                                <div class="form-field"><label>Nama</label><input type="text" id="newWName" placeholder="GoPay, BCA, DANA..." maxlength="100" required></div>
                                <div class="form-field"><label>Saldo Awal</label><input type="text" id="newWBal" placeholder="0" readonly inputmode="none"></div>
                            </div>
                            <button type="submit" class="btn-primary">Simpan E-Wallet</button>
                        </form>` : ''}
                </div>
            </div>
        `;
        if (state.showAddWallet) DompetkuNumpad.bind('#newWBal');
    }

    window.toggleAddWalletForm = function () {
        state.showAddWallet = !state.showAddWallet;
        renderWallet();
    };
    window.submitAddWallet = async function (e) {
        e.preventDefault();
        const name = document.getElementById('newWName').value.trim().slice(0, 100);
        const balance = parseAmount(document.getElementById('newWBal').value);
        if (!name) return toast('Nama e-wallet wajib diisi.', true);
        await DompetkuDB.addItem('wallets', {
            name, type: 'non_cash', balance, is_default: false, is_active: true, created_at: new Date().toISOString()
        });
        state.showAddWallet = false;
        DompetkuNumpad.close();
        await markDirty();
        await refreshData();
        renderWallet();
        toast(`"${name}" ditambahkan.`);
    };
    window.deactivateWallet = async function (id, name, bal) {
        if (bal > 0) return toast(`Saldo masih ${fmtRp(bal)}. Pindahkan dulu.`, true);
        const ok = await showConfirm({
            title: 'Nonaktifkan E-Wallet?',
            message: `Dompet "${name}" akan dinonaktifkan dari daftar aktif. Riwayat transaksi tetap tersimpan.`,
            confirmText: 'Nonaktifkan',
            danger: true
        });
        if (!ok) return;
        const w = await DompetkuDB.getById('wallets', id);
        if (!w) return;
        w.is_active = false;
        await DompetkuDB.putItem('wallets', w);
        await markDirty();
        await refreshData();
        renderWallet();
        toast('E-wallet dinonaktifkan.');
    };

    function renderTransaction() {
        setTopbar('Tambah Transaksi', 'dashboard');
        const activeW = getSelectableWallets();
        const cats = state.categories.filter(c => c.type === 'both' || c.type === state.trxType);
        const t = state.trxType;

        document.getElementById('app').innerHTML = `
            <div class="seg-tabs cols-3">
                <button class="seg-tab ${t === 'income' ? 'active income' : ''}" onclick="setTrxType('income')">Pemasukan</button>
                <button class="seg-tab ${t === 'expense' ? 'active expense' : ''}" onclick="setTrxType('expense')">Pengeluaran</button>
                <button class="seg-tab ${t === 'transfer' ? 'active transfer' : ''}" onclick="setTrxType('transfer')">Transfer</button>
            </div>

            <form onsubmit="submitTransaction(event)">
                <div class="amount-input-wrap">
                    <span class="currency-label">Rp</span>
                    <input type="text" id="trxAmount" class="amount-input" placeholder="0" readonly inputmode="none" required>
                </div>

                <div class="quick-nominals">
                    ${[10000, 50000, 100000, 200000, 300000, 500000].map(v => `
                        <button type="button" class="qn-btn" onclick="DompetkuNumpad.setAmount('#trxAmount', ${v})"><span>Rp</span>${(v).toLocaleString('id-ID')}</button>
                    `).join('')}
                </div>

                <div class="form-field">
                    <label>Dompet ${t === 'transfer' ? 'Asal' : ''}</label>
                    <select id="trxWallet" required>
                        <option value="">Pilih dompet</option>
                        ${activeW.map(w => `<option value="${w.id}">${esc(w.name)} — ${fmtRp(w.balance)}</option>`).join('')}
                    </select>
                </div>

                ${t === 'transfer' ? `
                    <div class="form-field">
                        <label>Dompet Tujuan</label>
                        <select id="trxToWallet" required>
                            <option value="">Pilih dompet tujuan</option>
                            ${activeW.map(w => `<option value="${w.id}">${esc(w.name)} — ${fmtRp(w.balance)}</option>`).join('')}
                        </select>
                    </div>` : `
                    <div class="form-field">
                        <label>Kategori</label>
                        <select id="trxCategory">
                            <option value="">Tanpa kategori</option>
                            ${cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}
                        </select>
                    </div>`}

                <div class="form-field">
                    <label>Tanggal</label>
                    <input type="date" id="trxDate" value="${today()}" max="${today()}" required>
                </div>
                <div class="form-field">
                    <label>Catatan (opsional)</label>
                    <input type="text" id="trxNote" placeholder="Tambah catatan..." maxlength="255">
                </div>

                ${t !== 'transfer' ? `
                    <div class="form-field">
                        <label>Foto Struk (opsional, tersimpan lokal)</label>
                        <label class="upload-area">
                            <span id="receiptLabel">${state.receiptTemp ? 'Struk siap disimpan ✓' : 'Pilih foto struk (otomatis dikompres)'}</span>
                            <input type="file" accept="image/*" capture="environment" style="display:none;" onchange="handleReceiptUpload(this)">
                        </label>
                    </div>` : ''}

                <button type="submit" class="btn-primary ${t}">Simpan Transaksi</button>
            </form>
        `;
        DompetkuNumpad.bind('#trxAmount');
    }

    window.setTrxType = function (type) {
        state.trxType = type;
        renderTransaction();
    };
    window.handleReceiptUpload = function (input) {
        const file = input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = ev => {
            const img = new Image();
            img.onload = () => {
                const maxW = 900;
                const scale = img.width > maxW ? maxW / img.width : 1;
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                state.receiptTemp = canvas.toDataURL('image/webp', 0.72);
                const lbl = document.getElementById('receiptLabel');
                if (lbl) lbl.textContent = `${file.name} ✓`;
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    };
    window.submitTransaction = async function (e) {
        e.preventDefault();
        const amount = parseAmount(document.getElementById('trxAmount').value);
        const wallet_id = document.getElementById('trxWallet').value;
        const to_wallet_id = document.getElementById('trxToWallet')?.value || null;
        const category_id = document.getElementById('trxCategory')?.value || null;
        const transaction_date = document.getElementById('trxDate').value || today();
        const note = document.getElementById('trxNote').value.trim();

        if (amount <= 0) return toast('Nominal harus lebih dari 0.', true);
        if (!wallet_id) return toast('Pilih dompet terlebih dahulu.', true);
        try {
            await DompetkuDB.addTransaction({
                type: state.trxType, wallet_id, to_wallet_id, category_id,
                amount, note, transaction_date, receipt_data: state.receiptTemp
            });
            state.receiptTemp = null;
            DompetkuNumpad.close();
            await markDirty();
            toast('Transaksi berhasil disimpan.');
            await navigate('dashboard', true);
        } catch (err) {
            toast(err.message || 'Gagal menyimpan.', true);
        }
    };

    function renderDetail() {
        setTopbar('Detail Transaksi', 'history');
        const t = state.transactions.find(x => x.id === state.trxDetailId);
        if (!t) return navigate('history');
        const wMap = getWalletMap();
        const cMap = getCatMap();
        const isTransfer = t.type === 'transfer';
        const activeW = getActiveWallets();
        const cats = state.categories.filter(c => c.type === 'both' || c.type === t.type);

        document.getElementById('app').innerHTML = `
            <div class="card" style="text-align:center;padding:22px 18px;">
                <div class="trx-icon ${esc(t.type)}" style="width:52px;height:52px;margin:0 auto 12px;border-radius:14px;">
                    ${t.type === 'income' ? ICONS.up : (t.type === 'expense' ? ICONS.down : ICONS.transfer)}
                </div>
                <div style="font-size:30px;font-weight:700;letter-spacing:-1px;" class="trx-amount ${esc(t.type)}">
                    ${t.type === 'income' ? '+' : (isTransfer ? '' : '-')}${fmtRp(t.amount)}
                </div>
                <div style="font-size:13px;color:var(--text-muted);margin-top:4px;">${fmtDate(t.transaction_date)}${fmtTime(t.created_at) ? ` · ${fmtTime(t.created_at)}` : ''}</div>

                <div style="margin-top:16px;text-align:left;">
                    <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border);font-size:13.5px;">
                        <span style="color:var(--text-muted);">Tipe</span>
                        <strong>${t.type === 'income' ? 'Pemasukan' : (t.type === 'expense' ? 'Pengeluaran' : 'Transfer')}</strong>
                    </div>
                    <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border);font-size:13.5px;">
                        <span style="color:var(--text-muted);">${isTransfer ? 'Dari' : 'Dompet'}</span>
                        <strong>${esc(wMap[t.wallet_id]?.name || '-')}</strong>
                    </div>
                    ${isTransfer ? `
                        <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border);font-size:13.5px;">
                            <span style="color:var(--text-muted);">Ke</span>
                            <strong>${esc(wMap[t.to_wallet_id]?.name || '-')}</strong>
                        </div>` : `
                        <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border);font-size:13.5px;">
                            <span style="color:var(--text-muted);">Kategori</span>
                            <strong>${esc(cMap[t.category_id]?.name || 'Tanpa Kategori')}</strong>
                        </div>`}
                    ${t.note ? `
                        <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border);font-size:13.5px;">
                            <span style="color:var(--text-muted);">Catatan</span>
                            <strong>${esc(t.note)}</strong>
                        </div>` : ''}
                    ${t.receipt_data ? `<img src="${t.receipt_data}" alt="Struk" class="receipt-img">` : ''}
                </div>
            </div>

            <div class="form-row" style="margin-bottom:14px;">
                <button class="btn-outline" onclick="toggleEditTrx()">Edit</button>
                <button class="btn-danger" onclick="removeTransaction(${t.id})">Hapus</button>
            </div>

            ${state.showEditTrx ? `
                <form class="card" onsubmit="saveEditTrx(event, ${t.id})">
                    <div class="form-field"><label>Nominal</label><input type="text" id="editAmount" value="${Math.round(t.amount).toLocaleString('id-ID')}" readonly inputmode="none" required></div>
                    ${!isTransfer ? `
                        <div class="form-field"><label>Dompet</label><select id="editWallet">${activeW.map(w => `<option value="${w.id}" ${w.id === t.wallet_id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></div>
                        <div class="form-field"><label>Kategori</label><select id="editCat"><option value="">Tanpa kategori</option>${cats.map(c => `<option value="${c.id}" ${c.id === t.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>` : ''}
                    <div class="form-field"><label>Tanggal</label><input type="date" id="editDate" value="${esc(t.transaction_date)}" max="${today()}" required></div>
                    <div class="form-field"><label>Catatan</label><input type="text" id="editNote" value="${esc(t.note || '')}" maxlength="255"></div>
                    <button type="submit" class="btn-primary">Simpan Perubahan</button>
                </form>` : ''}
        `;
        if (state.showEditTrx) DompetkuNumpad.bind('#editAmount');
    }

    window.toggleEditTrx = function () {
        state.showEditTrx = !state.showEditTrx;
        renderDetail();
    };
    window.saveEditTrx = async function (e, id) {
        e.preventDefault();
        try {
            await DompetkuDB.updateTransaction(id, {
                amount: parseAmount(document.getElementById('editAmount').value),
                wallet_id: document.getElementById('editWallet')?.value,
                category_id: document.getElementById('editCat')?.value || null,
                transaction_date: document.getElementById('editDate').value,
                note: document.getElementById('editNote').value.trim()
            });
            state.showEditTrx = false;
            DompetkuNumpad.close();
            await markDirty();
            await refreshData();
            renderDetail();
            toast('Perubahan disimpan.');
        } catch (err) {
            toast(err.message || 'Gagal menyimpan.', true);
        }
    };
    window.removeTransaction = async function (id) {
        const ok = await showConfirm({
            title: 'Hapus Transaksi?',
            message: 'Transaksi ini akan dihapus permanen dan saldo dompet akan dikembalikan otomatis.',
            confirmText: 'Hapus',
            danger: true
        });
        if (!ok) return;
        try {
            await DompetkuDB.deleteTransaction(id);
            await markDirty();
            toast('Transaksi dihapus.');
            await navigate('history', true);
        } catch (err) {
            toast(err.message || 'Gagal menghapus.', true);
        }
    };

    function renderHistory() {
        setTopbar('Riwayat');
        const h = state.history;
        const wMap = getWalletMap();
        const cMap = getCatMap();

        let start = null, end = null;
        const now = new Date();
        const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (h.range === '7d') { const d = new Date(now); d.setDate(d.getDate() - 6); start = iso(d); }
        else if (h.range === '30d') { const d = new Date(now); d.setDate(d.getDate() - 29); start = iso(d); }
        else if (h.range === '1y') { const d = new Date(now); d.setFullYear(d.getFullYear() - 1); start = iso(d); }
        else if (h.range === 'month') {
            start = h.month + '-01';
            const [y, m] = h.month.split('-').map(Number);
            const e = new Date(y, m, 0);
            end = iso(e);
        }

        const filtered = state.transactions.filter(t => {
            if (start && t.transaction_date < start) return false;
            if (end && t.transaction_date > end) return false;
            if (h.type && t.type !== h.type) return false;
            if (h.wallet && t.wallet_id !== h.wallet && t.to_wallet_id !== h.wallet) return false;
            return true;
        });

        let sumIn = 0, sumOut = 0;
        filtered.forEach(t => {
            if (t.type === 'income') sumIn += Number(t.amount);
            else if (t.type === 'expense') sumOut += Number(t.amount);
        });

        const grouped = {};
        filtered.forEach(t => { (grouped[t.transaction_date] = grouped[t.transaction_date] || []).push(t); });

        document.getElementById('app').innerHTML = `
            <div class="card-title" style="margin-bottom:5px;">Periode</div>
            <div class="filter-row">
                ${[['all','Semua'],['7d','7 Hari'],['30d','30 Hari'],['1y','1 Tahun'],['month','Pilih Bulan']].map(([k,lbl]) =>
                    `<button class="filter-chip ${h.range === k ? 'active' : ''}" onclick="setHistoryFilter('range','${k}')">${lbl}</button>`
                ).join('')}
            </div>
            ${h.range === 'month' ? `<div class="form-field"><input type="month" value="${esc(h.month)}" onchange="setHistoryFilter('month', this.value)"></div>` : ''}

            <div class="summary-row">
                <div class="summary-card"><div class="summary-label">Masuk</div><div class="summary-val" style="color:var(--green);">${fmtRp(sumIn)}</div></div>
                <div class="summary-card"><div class="summary-label">Keluar</div><div class="summary-val" style="color:var(--red);">${fmtRp(sumOut)}</div></div>
            </div>

            <div class="card-title" style="margin-bottom:5px;">Tipe</div>
            <div class="filter-row">
                ${[['','Semua'],['income','Masuk'],['expense','Keluar'],['transfer','Transfer']].map(([k,lbl]) =>
                    `<button class="filter-chip ${h.type === k ? 'active' : ''}" onclick="setHistoryFilter('type','${k}')">${lbl}</button>`
                ).join('')}
            </div>

            ${getActiveWallets().length > 1 ? `
                <div class="card-title" style="margin-bottom:5px;">Dompet</div>
                <div class="filter-row">
                    <button class="filter-chip ${!h.wallet ? 'active' : ''}" onclick="setHistoryFilter('wallet',0)">Semua</button>
                    ${getActiveWallets().map(w => `<button class="filter-chip ${h.wallet === w.id ? 'active' : ''}" onclick="setHistoryFilter('wallet',${w.id})">${esc(w.name)}</button>`).join('')}
                </div>` : ''}

            ${Object.keys(grouped).length === 0
                ? '<div class="empty-state">Tidak ada transaksi pada filter ini.</div>'
                : Object.entries(grouped).map(([date, items]) => `
                    <div class="sec-title">${fmtDate(date)}</div>
                    <div class="trx-list">${items.map(t => renderTrxItem(t, wMap, cMap)).join('')}</div>
                `).join('')}
        `;
    }

    window.setHistoryFilter = function (key, val) {
        state.history[key] = key === 'wallet' ? Number(val) : val;
        renderHistory();
    };

    function renderReport() {
        setTopbar('Laporan');
        const r = state.report;
        const cMap = getCatMap();
        const isYearly = r.period === 'yearly';

        const trxInRange = state.transactions.filter(t => {
            if (t.type !== 'income' && t.type !== 'expense') return false;
            return isYearly
                ? (t.transaction_date || '').startsWith(String(r.year) + '-')
                : (t.transaction_date || '').startsWith(r.month + '-');
        });

        let sumIn = 0, sumOut = 0;
        const catTotals = {};
        trxInRange.forEach(t => {
            if (t.type === 'income') sumIn += Number(t.amount);
            else {
                sumOut += Number(t.amount);
                const cname = cMap[t.category_id]?.name || 'Tanpa Kategori';
                catTotals[cname] = (catTotals[cname] || 0) + Number(t.amount);
            }
        });
        const net = sumIn - sumOut;
        const catList = Object.entries(catTotals).sort((a, b) => b[1] - a[1]).slice(0, 8);
        const maxCat = catList.length ? catList[0][1] : 1;

        let bars = [];
        let maxBar = 1;
        if (isYearly) {
            for (let m = 1; m <= 12; m++) {
                const prefix = `${r.year}-${String(m).padStart(2, '0')}`;
                let inc = 0, exp = 0;
                trxInRange.forEach(t => {
                    if (t.transaction_date.startsWith(prefix)) {
                        if (t.type === 'income') inc += Number(t.amount);
                        else exp += Number(t.amount);
                    }
                });
                maxBar = Math.max(maxBar, inc, exp);
                bars.push({ label: MONTH_NAMES[m - 1], inc, exp });
            }
        } else {
            const byDay = {};
            trxInRange.forEach(t => {
                if (!byDay[t.transaction_date]) byDay[t.transaction_date] = { inc: 0, exp: 0 };
                if (t.type === 'income') byDay[t.transaction_date].inc += Number(t.amount);
                else byDay[t.transaction_date].exp += Number(t.amount);
            });
            bars = Object.keys(byDay).sort().map(d => {
                const item = { label: d.slice(8), inc: byDay[d].inc, exp: byDay[d].exp };
                maxBar = Math.max(maxBar, item.inc, item.exp);
                return item;
            });
        }

        const curYear = new Date().getFullYear();
        const years = [];
        let minY = curYear;
        state.transactions.forEach(t => { const y = parseInt((t.transaction_date || '').slice(0, 4), 10); if (y && y < minY) minY = y; });
        for (let y = curYear; y >= minY; y--) years.push(y);

        const [my, mm] = r.month.split('-').map(Number);
        const titlePeriod = isYearly ? `Ringkasan Tahun ${r.year}` : `Ringkasan ${MONTH_FULL[mm - 1]} ${my}`;

        document.getElementById('app').innerHTML = `
            <div class="seg-tabs cols-2">
                <button class="seg-tab ${!isYearly ? 'active' : ''}" onclick="setReport('period','monthly')">Bulanan</button>
                <button class="seg-tab ${isYearly ? 'active' : ''}" onclick="setReport('period','yearly')">Tahunan</button>
            </div>
            <div class="form-field">
                ${isYearly
                    ? `<select onchange="setReport('year', Number(this.value))">${years.map(y => `<option value="${y}" ${y === r.year ? 'selected' : ''}>Tahun ${y}</option>`).join('')}</select>`
                    : `<input type="month" value="${esc(r.month)}" onchange="setReport('month', this.value)">`}
            </div>

            <div class="card">
                <div class="card-title">${esc(titlePeriod)}</div>
                <div style="display:flex;justify-content:space-between;margin-bottom:8px;font-size:14px;">
                    <span style="color:var(--text-secondary);">Total Masuk</span><strong style="color:var(--green);">${fmtRp(sumIn)}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;margin-bottom:10px;font-size:14px;">
                    <span style="color:var(--text-secondary);">Total Keluar</span><strong style="color:var(--red);">${fmtRp(sumOut)}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;padding-top:10px;border-top:1px solid var(--border);font-size:15px;">
                    <strong>Selisih</strong>
                    <strong style="color:${net >= 0 ? 'var(--green)' : 'var(--red)'};">${net >= 0 ? '+' : '-'}${fmtRp(Math.abs(net))}</strong>
                </div>
            </div>

            <div class="card">
                <div class="card-title">${isYearly ? `Grafik Bulanan ${r.year}` : 'Grafik Harian'}</div>
                ${bars.length === 0 ? '<div class="empty-state" style="padding:18px 0;">Belum ada transaksi di periode ini.</div>' : `
                    <div class="chart-scroll">
                        <div class="bar-grid">
                            ${bars.map(b => `
                                <div class="m-group" title="${esc(b.label)}: +${fmtShort(b.inc)} / -${fmtShort(b.exp)}">
                                    <div class="m-pair">
                                        <div class="m-bar i" style="height:${b.inc > 0 ? Math.max(4, Math.round(b.inc / maxBar * 100)) : 0}%;"></div>
                                        <div class="m-bar e" style="height:${b.exp > 0 ? Math.max(4, Math.round(b.exp / maxBar * 100)) : 0}%;"></div>
                                    </div>
                                    <span class="m-label">${esc(b.label)}</span>
                                </div>`).join('')}
                        </div>
                    </div>
                    <div class="chart-legend">
                        <span><span class="legend-dot" style="background:var(--green);"></span>Masuk</span>
                        <span><span class="legend-dot" style="background:var(--red);"></span>Keluar</span>
                    </div>`}
            </div>

            <div class="card">
                <div class="card-title">Pengeluaran per Kategori</div>
                ${catList.length === 0 ? '<div class="empty-state" style="padding:18px 0;">Belum ada pengeluaran.</div>' :
                    catList.map(([name, total]) => `
                        <div style="margin-bottom:12px;">
                            <div style="display:flex;justify-content:space-between;font-size:13px;">
                                <strong>${esc(name)}</strong>
                                <strong style="color:var(--red);">${fmtRp(total)}</strong>
                            </div>
                            <div class="cat-bar-bg"><div class="cat-bar-fill" style="width:${Math.round(total / maxCat * 100)}%;"></div></div>
                        </div>`).join('')}
            </div>
        `;
        const period = isYearly ? String(r.year) : r.month;
        const target = document.createElement('div');
        appRoot.append(target);
        DompetkuDB.getAll('settings').then(entries => {
            if (!target.isConnected || !period) return;
            const settings = Object.fromEntries(entries.map(entry => [entry.key,entry.value]));
            reportDetails(target, period, state, settings, (key,value,expected) =>
                key.startsWith('opening:') ? DompetkuDB.saveOpening(key,value,expected) :
                value === null ? DompetkuDB.deleteItem('settings',key) : DompetkuDB.setSetting(key,value),
                window.openDetail);
        }).catch(() => { target.textContent = 'Rincian gagal dimuat. Buka ulang laporan.'; });
    }

    window.setReport = function (key, val) {
        state.report[key] = val;
        renderReport();
    };

    function renderCategories() {
        setTopbar('Kategori', 'profile');
        document.getElementById('app').innerHTML = `
            <form class="card" onsubmit="addCategory(event)">
                <div class="card-title">Tambah Kategori Baru</div>
                <div class="form-row">
                    <div class="form-field"><label>Nama</label><input type="text" id="newCatName" placeholder="Contoh: Freelance" maxlength="100" required></div>
                    <div class="form-field"><label>Tipe</label><select id="newCatType"><option value="both">Keduanya</option><option value="income">Pemasukan</option><option value="expense">Pengeluaran</option></select></div>
                </div>
                <button type="submit" class="btn-primary">Tambah Kategori</button>
            </form>

            <div class="card-flush">
                <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid var(--border);">
                    <span class="card-title" style="margin:0;">Daftar Kategori (${state.categories.length})</span>
                    <button class="btn-xs" onclick="restoreCats()">Pulihkan Bawaan</button>
                </div>
                ${state.categories.length === 0 ? '<div class="empty-state">Belum ada kategori.</div>' :
                    state.categories.map(c => `
                        <div style="border-bottom:1px solid var(--border);">
                            <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;">
                                <div><strong style="font-size:14px;">${esc(c.name)}</strong><span class="badge ${c.type}">${TYPE_LABELS[c.type]}</span></div>
                                <div style="display:flex;gap:6px;">
                                    <button class="btn-xs" onclick="editCatToggle(${c.id})">Edit</button>
                                    <button class="btn-xs del" onclick="deleteCategory(${c.id}, '${esc(c.name)}')">Hapus</button>
                                </div>
                            </div>
                            ${state.editingCatId === c.id ? `
                                <form style="padding:12px 16px;background:var(--surface-2);border-top:1px solid var(--border);" onsubmit="saveCategoryEdit(event, ${c.id})">
                                    <div class="form-row">
                                        <div class="form-field" style="margin-bottom:8px;"><input type="text" id="editCatName" value="${esc(c.name)}" maxlength="100" required></div>
                                        <div class="form-field" style="margin-bottom:8px;"><select id="editCatType">
                                            <option value="both" ${c.type === 'both' ? 'selected' : ''}>Keduanya</option>
                                            <option value="income" ${c.type === 'income' ? 'selected' : ''}>Pemasukan</option>
                                            <option value="expense" ${c.type === 'expense' ? 'selected' : ''}>Pengeluaran</option>
                                        </select></div>
                                    </div>
                                    <div style="display:flex;gap:8px;">
                                        <button type="submit" class="btn-primary" style="padding:9px;">Simpan</button>
                                        <button type="button" class="btn-outline" style="padding:9px;" onclick="editCatToggle(null)">Batal</button>
                                    </div>
                                </form>` : ''}
                        </div>`).join('')}
            </div>
        `;
    }

    window.addCategory = async function (e) {
        e.preventDefault();
        const name = document.getElementById('newCatName').value.trim().slice(0, 100);
        const type = document.getElementById('newCatType').value;
        if (!name) return;
        if (state.categories.some(c => c.name.toLowerCase() === name.toLowerCase())) {
            return toast('Kategori sudah ada.', true);
        }
        await DompetkuDB.addItem('categories', { name, type });
        await markDirty();
        await refreshData();
        renderCategories();
        toast('Kategori ditambahkan.');
    };
    window.editCatToggle = function (id) {
        state.editingCatId = state.editingCatId === id ? null : id;
        renderCategories();
    };
    window.saveCategoryEdit = async function (e, id) {
        e.preventDefault();
        const name = document.getElementById('editCatName').value.trim().slice(0, 100);
        const type = document.getElementById('editCatType').value;
        if (!name) return;
        await DompetkuDB.putItem('categories', { id, name, type });
        state.editingCatId = null;
        await markDirty();
        await refreshData();
        renderCategories();
        toast('Kategori diperbarui.');
    };
    window.deleteCategory = async function (id, name) {
        const ok = await showConfirm({
            title: 'Hapus Kategori?',
            message: `Kategori "${name}" akan dihapus. Transaksi lama yang memakai kategori ini tetap tersimpan.`,
            confirmText: 'Hapus',
            danger: true
        });
        if (!ok) return;
        await DompetkuDB.deleteItem('categories', id);
        await markDirty();
        await refreshData();
        renderCategories();
        toast('Kategori dihapus.');
    };
    window.restoreCats = async function () {
        const added = await DompetkuDB.restoreDefaultCategories();
        if (added > 0) await markDirty();
        await refreshData();
        renderCategories();
        toast(added > 0 ? `${added} kategori bawaan dipulihkan.` : 'Semua kategori bawaan sudah ada.');
    };

    function fmtSyncTime(iso) {
        if (!iso) return 'Belum pernah disinkronkan';
        try {
            const d = new Date(iso);
            return `Terakhir sync: ${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;
        } catch (_) {
            return 'Sudah disinkronkan';
        }
    }

    function renderProfile() {
        setTopbar('Profil');
        const g = state.googleProfile;
        const driveReady = window.DompetkuDrive && DompetkuDrive.isConfigured();
        const tokenActive = Boolean(g && window.DompetkuDrive && DompetkuDrive.hasActiveToken());
        const lockIcon = `<svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
        const gLogo = `<svg width="18" height="18" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>`;

        let syncStatusText = '';
        let syncStatusColor = 'var(--text-muted)';
        if (g) {
            if (state.isSyncing) {
                syncStatusText = 'Menyimpan otomatis ke Google Drive...';
                syncStatusColor = 'var(--blue)';
            } else if (!navigator.onLine && state.localDirty) {
                syncStatusText = 'Offline · Perubahan akan otomatis tersimpan saat online';
                syncStatusColor = '#b45309';
            } else if (state.localDirty && !tokenActive) {
                syncStatusText = 'Ada perubahan belum tersimpan · Ketuk untuk sync';
                syncStatusColor = '#b45309';
            } else if (state.localDirty) {
                syncStatusText = 'Menunggu penyimpanan otomatis...';
                syncStatusColor = 'var(--blue)';
            } else {
                syncStatusText = `Auto-save aktif · ${fmtSyncTime(state.googleLastSync)}`;
                syncStatusColor = 'var(--green)';
            }
        }

        document.getElementById('app').innerHTML = `
            <div class="card" style="text-align:center;padding:22px 18px;">
                <div style="width:68px;height:68px;border-radius:50%;background:var(--accent);color:var(--accent-fg);display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700;margin:0 auto 12px;overflow:hidden;">
                    ${g?.picture ? `<img src="${esc(g.picture)}" alt="Avatar" style="width:100%;height:100%;object-fit:cover;">` : esc((g?.name || state.displayName || 'K')[0].toUpperCase())}
                </div>
                <div style="font-size:18px;font-weight:700;">${esc(state.displayName)}</div>
                ${g?.email ? `<div style="font-size:13px;color:var(--text-secondary);margin-top:2px;">${esc(g.email)}</div>` : ''}
                <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">${state.transactions.length} transaksi tersimpan di perangkat ini</div>

                ${g ? `
                    <button type="button" onclick="onSyncPillClick()" style="margin:12px auto 0;display:inline-block;background:var(--surface-2);border:1px solid var(--border);border-radius:20px;padding:6px 12px;font-size:11.5px;font-weight:600;color:${syncStatusColor};font-family:inherit;cursor:pointer;">
                        ${esc(syncStatusText)}
                    </button>
                    <div style="margin-top:12px;">
                        <button type="button" class="btn-xs" style="padding:7px 18px;font-size:12px;" onclick="googlePull()">Pulihkan dari Drive</button>
                        <button type="button" class="btn-xs del" style="padding:7px 18px;font-size:12px;" onclick="googleSignOut()">Keluar dari Akun Google</button>
                    </div>
                ` : `
                    <div style="margin-top:14px;">
                        <button type="button" class="google-btn" onclick="googleSignIn()">
                            ${gLogo}<span>Login dengan Google</span>
                        </button>
                        <div style="font-size:11.5px;color:var(--text-muted);margin-top:8px;">Otomatis backup ke Google Drive pribadi saat online.</div>
                        ${!driveReady ? `<div class="sync-note" style="text-align:left;">Client ID Google belum diisi. Isi <strong>GOOGLE_CLIENT_ID</strong> di file <strong>drive-sync.js</strong> agar tombol login aktif.</div>` : ''}
                    </div>
                `}
            </div>

            <div class="sec-title">Keamanan</div>
            <div class="card-flush">
                <div class="menu-item">
                    <div class="menu-left">
                        <div class="menu-icon">${lockIcon}</div>
                        <div>
                            <div class="menu-label">Kunci Aplikasi (PIN)</div>
                            <div class="menu-sub">${state.pinEnabled ? 'Minta 6 digit PIN saat membuka aplikasi' : 'Mati — langsung masuk ke beranda'}</div>
                        </div>
                    </div>
                    <button type="button" class="switch-toggle ${state.pinEnabled ? 'on' : ''}" role="switch" aria-checked="${state.pinEnabled}" aria-label="Toggle kunci PIN" onclick="togglePinLock()"></button>
                </div>
                ${state.pinEnabled ? `
                    <button type="button" class="menu-item" onclick="changePinLock()">
                        <div class="menu-left">
                            <div class="menu-icon">${ICONS.card}</div>
                            <div>
                                <div class="menu-label">Ubah PIN</div>
                                <div class="menu-sub">Ganti 6 digit PIN keamananmu</div>
                            </div>
                        </div>
                        <span style="color:var(--text-muted);font-size:18px;">›</span>
                    </button>` : ''}
            </div>

            <div class="sec-title">Akun Lokal</div>
            <form class="card" onsubmit="saveDisplayName(event)">
                <div class="form-field" style="margin-bottom:10px;">
                    <label>Nama Tampilan</label>
                    <input type="text" id="profName" value="${esc(state.displayName)}" maxlength="60" required>
                </div>
                <button type="submit" class="btn-primary">Simpan Nama</button>
            </form>

            <div class="card-flush">
                <button class="menu-item" onclick="navigate('categories')">
                    <div class="menu-left">
                        <div class="menu-icon">${ICONS.card}</div>
                        <div>
                            <div class="menu-label">Kategori</div>
                            <div class="menu-sub">Edit, hapus, atau tambah kategori sendiri</div>
                        </div>
                    </div>
                    <span style="color:var(--text-muted);font-size:18px;">›</span>
                </button>
            </div>

            <div class="sec-title">Backup & Data Offline</div>
            <div class="card-flush">
                <button class="menu-item" onclick="exportBackup()">
                    <div class="menu-left">
                        <div class="menu-icon">${ICONS.down}</div>
                        <div>
                            <div class="menu-label">Export Backup (JSON)</div>
                            <div class="menu-sub">Simpan salinan data ke file HP / Drive</div>
                        </div>
                    </div>
                </button>
                <label class="menu-item" style="cursor:pointer;">
                    <div class="menu-left">
                        <div class="menu-icon">${ICONS.up}</div>
                        <div>
                            <div class="menu-label">Import Backup (JSON)</div>
                            <div class="menu-sub">Pulihkan data dari file backup</div>
                        </div>
                    </div>
                    <input type="file" accept="application/json,.json" style="display:none;" onchange="importBackup(this)">
                </label>
                <button class="menu-item" onclick="resetAllData()">
                    <div class="menu-left">
                        <div class="menu-icon" style="background:var(--red-bg);color:var(--red);">!</div>
                        <div>
                            <div class="menu-label" style="color:var(--red);">Reset Semua Data</div>
                            <div class="menu-sub">Hapus seluruh transaksi & dompet lokal</div>
                        </div>
                    </div>
                </button>
            </div>
            <p style="text-align:center;font-size:12px;color:var(--text-muted);margin:14px 0 6px;">
                <a href="./privacy.html" style="text-decoration:underline;">Kebijakan Privasi</a>
            </p>
        `;
    }

    window.googleSignIn = async function () {
        try {
            await DompetkuDrive.signIn();
        } catch (err) {
            toast(err.message || 'Gagal login Google.', true);
        }
    };
    async function finishGoogleSignIn(profile) {
        try {
            const wasGuest = DompetkuDB.isGuestDb();
            const guestHasData = wasGuest ? await DompetkuDB.hasUserData(DompetkuDB.GUEST_DB_NAME) : false;
            const guestPayload = (wasGuest && guestHasData) ? await DompetkuDB.exportAll() : null;

            const targetDb = DompetkuDB.getUserDbName(profile.sub);
            const targetHasData = await DompetkuDB.hasUserData(targetDb);

            // Isolasi penuh: pindah ke IndexedDB khusus akun Google `sub` ini
            await DompetkuDB.switchToUser(profile.sub);
            await DompetkuDB.setSetting('google_profile', profile);

            // Perangkat baru / DB akun kosong: cek backup Drive DULU, supaya tidak tertimpa
            if (!targetHasData) {
                try {
                    const { payload, modifiedTime } = await DompetkuDrive.pullBackup();
                    await DompetkuDB.importAll(payload);
                    await DompetkuDB.setSetting('google_profile', profile);
                    await DompetkuDB.setSetting('drive_last_remote_modified', modifiedTime);
                    await DompetkuDB.setSetting('google_last_sync', modifiedTime);
                    await DompetkuDB.setSetting('local_dirty', false);
                    await refreshData();
                    render();
                    toast('Data dipulihkan dari Google Drive ✓');
                    return;
                } catch (err) {
                    if (err.code !== 'NO_BACKUP') throw err;
                }
                if (guestPayload && await showConfirm({
                    title: 'Kaitkan Data Lokal ke Akun?',
                    message: `Salin data lokal ke ${profile.email}?`,
                    confirmText: 'Kaitkan & Simpan',
                    cancelText: 'Mulai Terpisah',
                    danger: false
                })) {
                    await DompetkuDB.importAll(guestPayload);
                    await DompetkuDB.setSetting('google_profile', profile);
                    await markDirty();
                }
            }

            await refreshData();
            if ((!state.displayName || state.displayName === 'Kamu') && profile.name) {
                await DompetkuDB.setSetting('display_name', profile.name);
                await refreshData();
            }
            render();
            scheduleAutoSave();
            toast(`Masuk sebagai ${profile.email}`);
        } catch (err) {
            toast(err.message || 'Gagal login Google.', true);
        }
    }
    window.googleSignOut = async function () {
        const ok = await showConfirm({
            title: 'Keluar dari Google?',
            message: 'Sesi Google akan ditutup dan aplikasi kembali ke penyimpanan lokal terpisah agar data antar-akun tidak tercampur.',
            confirmText: 'Keluar',
            danger: false
        });
        if (!ok) return;
        if (state.localDirty) await window.googlePush(false, false);
        if (state.localDirty && !await showConfirm({
            title: 'Belum Tersimpan ke Drive',
            message: 'Ada perubahan yang hanya ada di perangkat ini. Tetap keluar?',
            confirmText: 'Tetap Keluar',
            danger: true
        })) return;
        clearTimeout(autoSaveTimer);
        await DompetkuDrive.signOut();
        await DompetkuDB.switchToGuest();
        await refreshData();
        renderProfile();
        toast('Berhasil keluar. Penyimpanan akun dipisahkan.');
    };
    window.googlePush = async function (force = false, silent = false) {
        if (state.isSyncing) return;
        if (!navigator.onLine) {
            if (!silent) {
                await showConfirm({
                    title: 'Nyalakan Internet',
                    message: 'Nyalakan data seluler atau WiFi untuk menyimpan perubahan ke Google Drive.',
                    confirmText: 'Mengerti',
                    cancelText: 'Tutup',
                    danger: false
                });
            }
            return;
        }
        state.isSyncing = true;
        updateSyncPill();
        try {
            if (!silent) toast('Menyimpan ke Google Drive...');
            const seq = changeSeq;
            const payload = await DompetkuDB.exportAll();
            const syncedAt = await DompetkuDrive.pushBackup(payload, { force });
            state.googleLastSync = syncedAt;
            state.localDirty = seq !== changeSeq;
            await DompetkuDB.setSetting('local_dirty', state.localDirty);
            state.isSyncing = false;
            if (state.localDirty) scheduleAutoSave();
            updateSyncPill();
            if (state.view === 'profile') renderProfile();
            toast(silent ? 'Otomatis tersimpan ke Drive ✓' : 'Backup tersimpan di Google Drive.');
        } catch (err) {
            state.isSyncing = false;
            updateSyncPill();
            if (err && err.code === 'SYNC_CONFLICT') {
                if (silent) {
                    toast('Ada perubahan dari perangkat lain. Ketuk "Belum tersimpan".', true);
                    return;
                }
                const remoteTime = err.remoteModifiedTime
                    ? new Date(err.remoteModifiedTime).toLocaleString('id-ID')
                    : 'lebih baru';
                const overwrite = await showConfirm({
                    title: 'Konflik Backup Terdeteksi',
                    message: `Backup di Google Drive berubah di perangkat lain (${remoteTime}). Timpa backup di Drive dengan data perangkat ini, atau batal lalu klik Pulihkan dulu?`,
                    confirmText: 'Timpa Drive',
                    cancelText: 'Batal',
                    danger: true
                });
                if (overwrite) {
                    await window.googlePush(true, false);
                }
                return;
            }
            if (!silent) toast(err.message || 'Gagal menyimpan ke Google Drive.', true);
        }
    };
    window.googlePull = async function () {
        const ok = await showConfirm({
            title: 'Pulihkan dari Drive?',
            message: 'Data akun di perangkat ini akan diganti dengan backup terbaru dari Google Drive kamu.',
            confirmText: 'Pulihkan',
            danger: false
        });
        if (!ok) return;
        try {
            toast('Mengunduh dari Google Drive...');
            const { payload, modifiedTime } = await DompetkuDrive.pullBackup();
            await DompetkuDB.importAll(payload);
            await Promise.all([
                DompetkuDB.setSetting('drive_last_remote_modified', modifiedTime),
                DompetkuDB.setSetting('google_last_sync', modifiedTime),
                DompetkuDB.setSetting('local_dirty', false)
            ]);
            state.localDirty = false;
            await refreshData();
            updateSyncPill();
            renderProfile();
            toast('Data berhasil dipulihkan dari Google Drive.');
        } catch (err) {
            toast(err.message || 'Gagal memulihkan dari Google Drive.', true);
        }
    };

    window.togglePinLock = async function () {
        if (state.pinEnabled) {
            const ok = await DompetkuPin.promptVerify('Matikan Kunci PIN', 'Masukkan PIN saat ini untuk menonaktifkan kunci');
            if (!ok) return;
            await DompetkuPin.disablePin();
            state.pinEnabled = false;
            renderProfile();
            toast('Kunci PIN dimatikan.');
        } else {
            const ok = await DompetkuPin.promptSetup();
            if (!ok) return;
            state.pinEnabled = true;
            renderProfile();
            toast('Kunci PIN 6 digit aktif.');
        }
    };
    window.changePinLock = async function () {
        const verified = await DompetkuPin.promptVerify('PIN Lama', 'Masukkan PIN kamu saat ini');
        if (!verified) return;
        const ok = await DompetkuPin.promptSetup();
        if (!ok) return;
        toast('PIN berhasil diperbarui.');
    };

    window.saveDisplayName = async function (e) {
        e.preventDefault();
        const name = document.getElementById('profName').value.trim().slice(0, 60);
        if (!name) return;
        await DompetkuDB.setSetting('display_name', name);
        state.displayName = name;
        await markDirty();
        renderProfile();
        toast('Nama disimpan.');
    };
    window.exportBackup = async function () {
        const data = await DompetkuDB.exportAll();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `dompetku-backup-${today()}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
        toast('Backup berhasil diunduh.');
    };
    window.importBackup = async function (input) {
        const file = input.files && input.files[0];
        if (!file) return;
        const ok = await showConfirm({
            title: 'Import Backup?',
            message: 'Import file backup akan menimpa seluruh data lokal saat ini dengan isi file backup.',
            confirmText: 'Import',
            danger: false
        });
        if (!ok) {
            input.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = async ev => {
            try {
                const payload = JSON.parse(ev.target.result);
                await DompetkuDB.importAll(payload);
                await markDirty();
                await refreshData();
                render();
                toast('Backup berhasil dipulihkan.');
            } catch (err) {
                toast(err.message || 'File backup tidak valid.', true);
            }
        };
        reader.readAsText(file);
    };
    window.resetAllData = async function () {
        const ok = await showConfirm({
            title: 'Reset Semua Data?',
            message: 'Seluruh transaksi, dompet, dan kategori lokal akan dihapus permanen. Pastikan kamu sudah export backup dulu.',
            confirmText: 'Reset Data',
            danger: true
        });
        if (!ok) return;
        await DompetkuDB.resetAll();
        await markDirty();
        await refreshData();
        render();
        toast('Semua data direset.');
    };

    function render() {
        updateNav(state.view);
        if (state.view === 'dashboard') renderDashboard();
        else if (state.view === 'wallet') renderWallet();
        else if (state.view === 'transaction') renderTransaction();
        else if (state.view === 'detail') renderDetail();
        else if (state.view === 'history') renderHistory();
        else if (state.view === 'report') renderReport();
        else if (state.view === 'categories') renderCategories();
        else if (state.view === 'profile') renderProfile();
    }

    function showLinkAccountReminder() {
        return new Promise(resolve => {
            const old = document.getElementById('linkReminderModal');
            if (old) old.remove();

            const backdrop = document.createElement('div');
            backdrop.id = 'linkReminderModal';
            backdrop.className = 'confirm-backdrop';
            backdrop.setAttribute('role', 'dialog');
            backdrop.setAttribute('aria-modal', 'true');
            backdrop.innerHTML = `
                <div class="confirm-sheet">
                    <div class="confirm-handle"></div>
                    <div class="confirm-icon neutral">
                        <svg viewBox="0 0 24 24"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>
                    </div>
                    <div class="confirm-title">Belum Terkait ke Akun Google</div>
                    <div class="confirm-msg">Kamu sudah punya data lokal di perangkat ini (${state.transactions.length} transaksi). Login dengan Google agar data aman dan tidak hilang saat ganti HP.</div>
                    <label class="confirm-check">
                        <input type="checkbox" id="linkDontRemind">
                        <span>Jangan ingatkan lagi</span>
                    </label>
                    <div class="confirm-actions">
                        <button type="button" class="confirm-btn cancel" data-act="guest">Tanpa Akun</button>
                        <button type="button" class="confirm-btn ok" data-act="login">Login Google</button>
                    </div>
                </div>
            `;
            document.body.appendChild(backdrop);

            let settled = false;
            const close = async action => {
                if (settled) return;
                settled = true;
                const dontRemind = Boolean(backdrop.querySelector('#linkDontRemind')?.checked);
                sessionStorage.setItem('dompetku_link_prompt_shown', '1');
                if (dontRemind) {
                    await DompetkuDB.setSetting('dismiss_link_reminder', true);
                }
                backdrop.classList.remove('open');
                setTimeout(() => backdrop.remove(), 220);
                resolve(action);
            };

            backdrop.querySelector('[data-act="guest"]').addEventListener('click', () => close('guest'));
            backdrop.querySelector('[data-act="login"]').addEventListener('click', () => close('login'));
            backdrop.addEventListener('click', e => { if (e.target === backdrop) close('guest'); });
            requestAnimationFrame(() => backdrop.classList.add('open'));
        });
    }

    async function maybePromptLinkAccount() {
        if (state.googleProfile) return;
        if (sessionStorage.getItem('dompetku_link_prompt_shown') === '1') return;

        const [dismissed, hasLocal] = await Promise.all([
            DompetkuDB.getSetting('dismiss_link_reminder', false),
            DompetkuDB.hasUserData()
        ]);
        if (dismissed || !hasLocal) return;

        const action = await showLinkAccountReminder();
        if (action === 'login') {
            if (window.DompetkuDrive && DompetkuDrive.isConfigured()) {
                await window.googleSignIn();
            } else {
                await navigate('profile');
            }
        }
    }

    async function boot() {
        applyTheme(localStorage.getItem('theme') || 'light');
        await DompetkuDB.init();
        // Bersihkan sisa token lama jika sebelumnya pernah tersimpan di IndexedDB
        await Promise.all([
            DompetkuDB.deleteSetting('google_access_token'),
            DompetkuDB.deleteSetting('google_token_expires')
        ]);
        await refreshData();
        if (window.DompetkuPin && state.pinEnabled) {
            await DompetkuPin.promptUnlock();
        }
        if (!window.history.state?.dompetkuView) window.history.replaceState({ dompetkuView: state.view, trxDetailId: state.trxDetailId, trxType: state.trxType }, '');
        render();
        try {
            const profile = await DompetkuDrive.completeSignIn();
            if (profile) await finishGoogleSignIn(profile);
            else scheduleAutoSave();
        } catch (err) {
            toast(err.message, true);
        }
        setTimeout(() => { maybePromptLinkAccount(); }, 350);
    }
    boot();
})();

(() => {
    let nextId = 0;
    let firstInvalid = null;
    const errors = new WeakMap();

    function message(field) {
        const v = field.validity;
        if (v.valueMissing) return field.tagName === 'SELECT' ? 'Pilih salah satu opsi.' : 'Kolom ini wajib diisi.';
        if (v.typeMismatch && field.type === 'email') return 'Masukkan alamat email yang valid.';
        if (v.tooShort) return 'Masukkan minimal ' + field.minLength + ' karakter.';
        if (v.rangeOverflow) return 'Batas maksimum ' + field.max + '.';
        if (v.rangeUnderflow) return 'Batas minimum ' + field.min + '.';
        if (v.badInput && field.type === 'number') return 'Masukkan angka yang valid.';
        return 'Periksa kembali format isian ini.';
    }

    function visibleControl(field) {
        const trigger = field.previousElementSibling;
        return trigger?.matches('.picker-trigger') ? trigger : field;
    }

    function clear(field) {
        const error = errors.get(field);
        if (!error) return;
        error.remove();
        visibleControl(field).removeAttribute('aria-invalid');
        visibleControl(field).removeAttribute('aria-errormessage');
        errors.delete(field);
    }

    // invalid tidak bubbling. Capture juga menjangkau form yang dirender ulang.
    document.addEventListener('invalid', event => {
        const field = event.target;
        event.preventDefault();
        let error = errors.get(field);
        if (!error) {
            error = document.createElement('div');
            error.className = 'field-warning';
            error.id = 'field-warning-' + ++nextId;
            error.setAttribute('role', 'alert');
            (field.closest('.input-password') || field).after(error);
            visibleControl(field).setAttribute('aria-invalid', 'true');
            visibleControl(field).setAttribute('aria-errormessage', error.id);
            errors.set(field, error);
        }
        error.textContent = message(field);
        if (!firstInvalid) {
            firstInvalid = field;
            setTimeout(() => {
                if (firstInvalid.isConnected && !firstInvalid.validity.valid) visibleControl(firstInvalid).focus();
                firstInvalid = null;
            }, 0);
        }
    }, true);

    function refresh({ target }) {
        if (!errors.has(target)) return;
        if (target.validity.valid) clear(target);
        else errors.get(target).textContent = message(target);
    }
    document.addEventListener('input', refresh);
    document.addEventListener('change', refresh);
    document.addEventListener('reset', event => Array.from(event.target.elements).forEach(clear));
})();