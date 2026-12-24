// Custom numeric keypad untuk input nominal (mirip SeaBank/m-banking)
(function () {
    let activeInput = null;
    let sheetEl = null;
    let backdropEl = null;
    const MAX_DIGITS = 12; // hingga 999 miliar

    function formatId(rawDigits) {
        if (!rawDigits) return '';
        const cleaned = rawDigits.replace(/^0+/, '') || '0';
        return parseInt(cleaned, 10).toLocaleString('id-ID');
    }

    function getDigits(input) {
        return (input.value || '').replace(/\D/g, '');
    }

    function setDigits(input, digits) {
        if (digits.length > MAX_DIGITS) digits = digits.slice(0, MAX_DIGITS);
        input.value = digits ? formatId(digits) : '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function buildSheet() {
        if (sheetEl) return;

        backdropEl = document.createElement('div');
        backdropEl.className = 'numpad-backdrop';
        backdropEl.addEventListener('click', closeNumpad);

        sheetEl = document.createElement('div');
        sheetEl.className = 'numpad-sheet';
        sheetEl.setAttribute('role', 'dialog');
        sheetEl.setAttribute('aria-label', 'Keypad nominal');
        sheetEl.innerHTML = `
            <div class="numpad-grid">
                <button type="button" class="np-key" data-k="1">1</button>
                <button type="button" class="np-key" data-k="2">2</button>
                <button type="button" class="np-key" data-k="3">3</button>
                <button type="button" class="np-key np-fn" data-k="back" aria-label="Hapus">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
                        <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/>
                        <line x1="18" y1="9" x2="12" y2="15"/>
                        <line x1="12" y1="9" x2="18" y2="15"/>
                    </svg>
                </button>

                <button type="button" class="np-key" data-k="4">4</button>
                <button type="button" class="np-key" data-k="5">5</button>
                <button type="button" class="np-key" data-k="6">6</button>
                <button type="button" class="np-key np-done" data-k="done">Selesai</button>

                <button type="button" class="np-key" data-k="7">7</button>
                <button type="button" class="np-key" data-k="8">8</button>
                <button type="button" class="np-key" data-k="9">9</button>

                <button type="button" class="np-key np-fn" data-k="clear" aria-label="Bersihkan">C</button>
                <button type="button" class="np-key" data-k="0">0</button>
                <button type="button" class="np-key" data-k="000">000</button>
            </div>
        `;

        sheetEl.addEventListener('click', function (e) {
            const btn = e.target.closest('.np-key');
            if (!btn || !activeInput) return;
            const key = btn.dataset.k;
            if (navigator.vibrate) navigator.vibrate(8);

            if (key === 'done') {
                closeNumpad();
                return;
            }
            if (key === 'clear') {
                setDigits(activeInput, '');
                return;
            }
            if (key === 'back') {
                const d = getDigits(activeInput);
                setDigits(activeInput, d.slice(0, -1));
                return;
            }
            const current = getDigits(activeInput);
            if (!current && (key === '0' || key === '000')) return;
            setDigits(activeInput, current + key);
        });

        document.body.appendChild(backdropEl);
        document.body.appendChild(sheetEl);
    }

    function openNumpad(input) {
        buildSheet();
        activeInput = input;
        input.blur();
        backdropEl.classList.add('open');
        sheetEl.classList.add('open');
        document.body.classList.add('numpad-open');

        const wrap = input.closest('.amount-input-wrap');
        if (wrap) wrap.classList.add('numpad-active-wrap');

        setTimeout(() => {
            input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
    }

    function closeNumpad() {
        if (!sheetEl) return;
        if (activeInput) {
            const wrap = activeInput.closest('.amount-input-wrap');
            if (wrap) wrap.classList.remove('numpad-active-wrap');
        }
        sheetEl.classList.remove('open');
        backdropEl.classList.remove('open');
        document.body.classList.remove('numpad-open');
        activeInput = null;
    }

    window.DompetkuNumpad = {
        bind(selector) {
            document.querySelectorAll(selector).forEach(input => {
                input.setAttribute('readonly', 'readonly');
                input.setAttribute('inputmode', 'none');
                input.classList.add('numpad-target');
                input.addEventListener('click', (e) => {
                    e.stopPropagation();
                    openNumpad(input);
                });
                input.addEventListener('focus', () => openNumpad(input));
            });
        },
        setAmount(selector, value) {
            const input = document.querySelector(selector);
            if (!input) return;
            setDigits(input, String(value).replace(/\D/g, ''));
            if (navigator.vibrate) navigator.vibrate(8);
        },
        close: closeNumpad,
        open(selector) {
            const input = document.querySelector(selector);
            if (input) openNumpad(input);
        }
    };
})();
