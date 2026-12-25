// App Lock 6-Digit PIN (ala SeaBank) — disimpan ter-hash SHA-256 + salt di IndexedDB
(function () {
    const PIN_LENGTH = 6;
    let overlayEl = null;

    function randomSalt() {
        const arr = new Uint8Array(16);
        crypto.getRandomValues(arr);
        return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
    }

    async function hashPin(pin, salt) {
        const enc = new TextEncoder().encode(`${salt}:${pin}`);
        if (window.crypto?.subtle) {
            const buf = await crypto.subtle.digest('SHA-256', enc);
            return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
        }
        // Fallback sederhana hanya jika Web Crypto tidak tersedia (non-HTTPS lokal)
        let h = 2166136261;
        const s = `${salt}:${pin}`;
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return 'fb-' + (h >>> 0).toString(16);
    }

    async function isEnabled() {
        const [enabled, hash] = await Promise.all([
            DompetkuDB.getSetting('pin_enabled', false),
            DompetkuDB.getSetting('pin_hash', null)
        ]);
        return Boolean(enabled && hash);
    }

    async function verifyPin(pin) {
        const [hash, salt] = await Promise.all([
            DompetkuDB.getSetting('pin_hash', null),
            DompetkuDB.getSetting('pin_salt', '')
        ]);
        if (!hash) return false;
        return (await hashPin(pin, salt)) === hash;
    }

    async function savePin(pin) {
        const salt = randomSalt();
        const hash = await hashPin(pin, salt);
        await Promise.all([
            DompetkuDB.setSetting('pin_salt', salt),
            DompetkuDB.setSetting('pin_hash', hash),
            DompetkuDB.setSetting('pin_enabled', true)
        ]);
    }

    async function disablePin() {
        await Promise.all([
            DompetkuDB.setSetting('pin_enabled', false),
            DompetkuDB.setSetting('pin_hash', null),
            DompetkuDB.setSetting('pin_salt', null)
        ]);
    }

    function openPinPad({ title = 'Masukkan PIN', subtitle = 'Masukkan 6 digit PIN kamu', cancelable = false, onComplete }) {
        return new Promise(resolve => {
            if (overlayEl) overlayEl.remove();
            let value = '';
            let busy = false;

            const el = document.createElement('div');
            el.className = 'pin-overlay';
            el.setAttribute('role', 'dialog');
            el.setAttribute('aria-modal', 'true');
            el.innerHTML = `
                <div class="pin-top">
                    ${cancelable ? `<button type="button" class="icon-btn pin-cancel" aria-label="Batal">
                        <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                    </button>` : '<span style="width:36px;"></span>'}
                    <span class="pin-brand">Dompetku Pintar</span>
                    <span style="width:36px;"></span>
                </div>
                <div class="pin-center">
                    <div class="pin-lock-badge">
                        <svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                    </div>
                    <h2 class="pin-title">${title}</h2>
                    <p class="pin-sub">${subtitle}</p>
                    <div class="pin-dots">
                        ${Array.from({ length: PIN_LENGTH }, () => '<span class="pin-dot"></span>').join('')}
                    </div>
                    <div class="pin-error" role="alert"></div>
                </div>
                <div class="pin-pad">
                    ${[1,2,3,4,5,6,7,8,9].map(n => `<button type="button" class="pin-key" data-p="${n}">${n}</button>`).join('')}
                    <span class="pin-key empty"></span>
                    <button type="button" class="pin-key" data-p="0">0</button>
                    <button type="button" class="pin-key fn" data-p="back" aria-label="Hapus">
                        <svg viewBox="0 0 24 24"><path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><line x1="18" y1="9" x2="12" y2="15"/><line x1="12" y1="9" x2="18" y2="15"/></svg>
                    </button>
                </div>
            `;
            document.body.appendChild(el);
            overlayEl = el;
            requestAnimationFrame(() => el.classList.add('open'));

            const dots = el.querySelectorAll('.pin-dot');
            const errEl = el.querySelector('.pin-error');
            const dotsWrap = el.querySelector('.pin-dots');

            function updateDots() {
                dots.forEach((d, i) => d.classList.toggle('filled', i < value.length));
            }

            function close(result) {
                el.classList.remove('open');
                setTimeout(() => {
                    el.remove();
                    if (overlayEl === el) overlayEl = null;
                }, 200);
                resolve(result);
            }

            function shake(msg) {
                errEl.textContent = msg;
                dotsWrap.classList.remove('shake');
                void dotsWrap.offsetWidth;
                dotsWrap.classList.add('shake');
                value = '';
                updateDots();
                if (navigator.vibrate) navigator.vibrate([40, 30, 40]);
            }

            const cancelBtn = el.querySelector('.pin-cancel');
            if (cancelBtn) cancelBtn.addEventListener('click', () => close(null));

            el.querySelector('.pin-pad').addEventListener('click', async e => {
                const btn = e.target.closest('.pin-key');
                if (!btn || btn.classList.contains('empty') || busy) return;
                const k = btn.dataset.p;
                if (navigator.vibrate) navigator.vibrate(8);

                if (k === 'back') {
                    value = value.slice(0, -1);
                    errEl.textContent = '';
                    updateDots();
                    return;
                }
                if (value.length >= PIN_LENGTH) return;
                value += k;
                errEl.textContent = '';
                updateDots();

                if (value.length === PIN_LENGTH) {
                    busy = true;
                    const res = onComplete ? await onComplete(value) : { ok: true, value };
                    busy = false;
                    if (res && res.ok) {
                        close(res.value !== undefined ? res.value : value);
                    } else {
                        shake((res && res.error) || 'PIN salah. Coba lagi.');
                    }
                }
            });
        });
    }

    async function promptUnlock() {
        const locked = await isEnabled();
        if (!locked) return true;
        await openPinPad({
            title: 'Masukkan PIN',
            subtitle: 'Buka Dompetku Pintar dengan 6 digit PIN',
            cancelable: false,
            onComplete: async pin => {
                const valid = await verifyPin(pin);
                return valid ? { ok: true } : { ok: false, error: 'PIN salah. Silakan coba lagi.' };
            }
        });
        return true;
    }

    async function promptSetup() {
        const first = await openPinPad({
            title: 'Buat PIN Baru',
            subtitle: 'Masukkan 6 digit angka untuk mengunci aplikasi',
            cancelable: true,
            onComplete: async pin => ({ ok: true, value: pin })
        });
        if (!first) return false;

        const confirmed = await openPinPad({
            title: 'Konfirmasi PIN',
            subtitle: 'Masukkan ulang 6 digit PIN yang baru',
            cancelable: true,
            onComplete: async pin => pin === first
                ? { ok: true, value: pin }
                : { ok: false, error: 'PIN tidak cocok. Coba lagi.' }
        });
        if (!confirmed) return false;

        await savePin(confirmed);
        return true;
    }

    async function promptVerify(title = 'Verifikasi PIN', subtitle = 'Masukkan PIN kamu saat ini') {
        const res = await openPinPad({
            title,
            subtitle,
            cancelable: true,
            onComplete: async pin => {
                const valid = await verifyPin(pin);
                return valid ? { ok: true, value: true } : { ok: false, error: 'PIN salah. Coba lagi.' };
            }
        });
        return Boolean(res);
    }

    window.DompetkuPin = {
        isEnabled,
        verifyPin,
        savePin,
        disablePin,
        promptUnlock,
        promptSetup,
        promptVerify
    };
})();
