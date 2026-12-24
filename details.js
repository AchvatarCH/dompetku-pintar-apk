/* Shared by the standalone PWA and PHP reports. */
window.reportDetails = function (root, period, data, settings, save, openDetail) {
    const yearly = period.length === 4;
    const money = n => 'Rp' + Math.round(n).toLocaleString('id-ID');
    const wallets = new Map(data.wallets.map(w => [+w.id, w.name]));
    const cats = new Map(data.categories.map(c => [+c.id, c.name]));
    const category = t => cats.get(+t.category_id) || 'Tanpa kategori';
    const all = [...data.transactions].sort((a,b) =>
        String(a.transaction_date).localeCompare(String(b.transaction_date)) || a.id-b.id);
    const rows = all.filter(t => period && String(t.transaction_date).startsWith(period + '-'));
    const expenses = rows.filter(t => t.type === 'expense');
    const transfers = rows.filter(t => t.type === 'transfer');
    function el(parent, tag, text, cls) {
        const node = document.createElement(tag);
        if (text != null) node.textContent = text;
        if (cls) node.className = cls;
        parent.append(node);
        return node;
    }
    function section(parent, title, draw) {
        const box = el(parent, 'details');
        el(box, 'summary', title);
        box.addEventListener('toggle', () => {
            if (box.open && !box.querySelector('div')) draw(el(box, 'div'));
        });
    }
    function line(parent, title, value, click) {
        const row = el(parent, click ? 'button' : 'div', null, 'rd-line');
        el(row, 'span', title);
        el(row, 'strong', value);
        if (click) {
            row.type = 'button';
            row.onclick = click;
        }
        return row;
    }
    function transaction(parent, t) {
        line(parent, t.transaction_date + ' · ' + (t.note || category(t)), money(t.amount) + ' ›', () => openDetail(+t.id));
    }
    function amountInput(parent, key, title, actual, budget = false) {
        const form = el(parent, 'form');
        const label = el(form, 'label', title);
        const input = el(label, 'input');
        input.inputMode = 'numeric';
        input.placeholder = 'Nominal (Rp)';
        input.value = settings[key] ?? '';
        input.maxLength = 15;
        const button = el(form, 'button', 'Simpan');
        const status = el(form, 'small');
        status.setAttribute('role','status');
        function update() {
            const n = settings[key];
            status.textContent = n == null ? 'Belum diatur' : budget
                ? (n >= actual ? 'Sisa ' : 'Melebihi anggaran ') + money(Math.abs(n-actual))
                : 'Selisih aplikasi − bank ' + money(actual-n);
            status.classList.toggle('rd-over', budget && n != null && actual > n);
        }
        update();
        form.onsubmit = async e => {
            e.preventDefault();
            const raw = input.value.trim();
            if (!/^\d{0,15}$/.test(raw)) {
                status.textContent = 'Masukkan angka tanpa titik atau koma.';
                return;
            }
            const value = raw ? Number(raw) : null;
            button.disabled = true;
            try {
                await save(key, value);
                settings[key] = value;
                update();
                status.textContent = 'Tersimpan · ' + status.textContent;
            } catch { status.textContent = 'Gagal menyimpan. Coba lagi.'; }
            finally { button.disabled = false; }
        };
    }
    const mode = el(root,'label',null,'rd-mode');
    const text = el(mode,'span','Mode Lanjutan');
    el(text,'small','Anggaran, mutasi, dan rincian rekening');
    const toggle = el(mode,'input');
    toggle.type = 'checkbox';
    toggle.setAttribute('role','switch');
    toggle.checked = Number(settings.advanced) === 1;
    const notice = el(root,'small');
    const body = el(root,'div',null,'rd');
    body.hidden = !toggle.checked;
    toggle.onchange = async () => {
        toggle.disabled = true;
        notice.textContent = '';
        try {
            await save('advanced',Number(toggle.checked));
            body.hidden = !toggle.checked;
        } catch {
            toggle.checked = !toggle.checked;
            notice.textContent = 'Mode gagal disimpan. Coba lagi.';
        } finally { toggle.disabled = false; }
    };
    el(body,'h3','Rincian · '+period);
    const kinds = ['Non-Tunai','Bank','E-Wallet','Tabungan','Investasi'];
    const kind = w => w.type === 'cash' ? 'Tunai' : kinds[settings['kind:'+w.id]] || kinds[0];
    const parentWallet = w => w.type === 'non_cash' && Number(w.is_default);
    const net = new Map(data.wallets.map(w => [+w.id,0]));
    for (const t of all) {
        const id = +t.wallet_id;
        net.set(id,net.get(id)+(t.type === 'income' ? +t.amount : -t.amount));
        if (t.type === 'transfer') net.set(+t.to_wallet_id,net.get(+t.to_wallet_id)+Number(t.amount));
    }
    section(body,'Rekap & pengaturan rekening',box => {
        const totals = el(box,'div');
        function summarize() {
            totals.replaceChildren();
            el(totals,'small','Saldo saat ini per jenis rekening');
            const groups = new Map();
            for (const w of data.wallets) {
                if (!Number(w.is_active)) continue;
                groups.set(kind(w),(groups.get(kind(w))||0)+Number(w.balance));
            }
            for (const [name,total] of groups) line(totals,name,money(total));
        }
        summarize();
        for (const w of data.wallets) {
            if (parentWallet(w) || !Number(w.is_active)) continue;
            section(box,w.name,detail => {
                if (w.type === 'non_cash') {
                    el(detail,'small','Jenis rekening');
                    const choices = el(detail,'div',null,'rd-kind');
                    const key = 'kind:'+w.id;
                    const msg = el(detail,'small');
                    kinds.forEach((name,i) => {
                        const chip = el(choices,'button',name);
                        chip.type = 'button';
                        chip.setAttribute('aria-pressed',kind(w) === name);
                        chip.onclick = async () => {
                            choices.inert = true;
                            try {
                                await save(key,i);
                                settings[key] = i;
                                for (const btn of choices.children) btn.setAttribute('aria-pressed',btn === chip);
                                summarize();
                                msg.textContent = 'Jenis tersimpan.';
                            } catch { msg.textContent = 'Gagal menyimpan.'; }
                            finally { choices.inert = false; }
                        };
                    });
                }
                const key = 'opening:'+w.id;
                const delta = net.get(+w.id);
                const initial = settings[key] ?? (Number(w.balance)-delta);
                line(detail,'Saldo sekarang',money(w.balance));
                el(detail,'small','Saldo sebelum transaksi pertama. Mengubahnya akan memperbarui saldo dompet untuk semua periode.');
                const form = el(detail,'form');
                const input = el(el(form,'label','Saldo awal (Rp)'),'input');
                input.inputMode = 'numeric';
                input.value = initial;
                input.maxLength = 15;
                const button = el(form,'button','Terapkan');
                const preview = el(form,'small');
                preview.setAttribute('role','status');
                function update() {
                    const balance = Number(input.value)+delta;
                    button.disabled = !/^\d{1,15}$/.test(input.value) || balance < 0 || !Number.isSafeInteger(balance);
                    preview.textContent = button.disabled ? 'Isi angka yang menghasilkan saldo minimal Rp0.' : 'Saldo setelah disimpan '+money(balance);
                }
                input.oninput = update;
                update();
                form.onsubmit = async e => {
                    e.preventDefault();
                    if (button.disabled) return;
                    button.disabled = input.disabled = true;
                    try {
                        const value = Number(input.value);
                        await save(key,value,value+delta);
                        w.balance = value+delta;
                        settings[key] = value;
                        root.replaceChildren();
                        reportDetails(root,period,data,{...settings,advanced:1},save,openDetail);
                        root.querySelector('.rd h3').after(el(document.createDocumentFragment(),'small','Saldo '+w.name+' diperbarui menjadi '+money(w.balance)));
                    } catch {
                        preview.textContent = 'Gagal menyimpan. Buka ulang laporan dan periksa saldo.';
                        button.disabled = input.disabled = false;
                    }
                };
            });
        }
    });
    function markList(box, list, prefix, caption) {
        const summary = el(box,'strong',null,'rd-total');
        function total() {
            const marked = list.filter(t => Number(settings[prefix+t.id]));
            summary.textContent = caption+' · '+marked.length+' transaksi'+(prefix === 'family:' ? ' · '+money(marked.reduce((sum,t)=>sum+Number(t.amount),0)) : '');
        }
        total();
        const items = el(box,'div',null,'rd-items');
        for (const t of [...list].reverse()) {
            const key = prefix+t.id;
            const row = el(items,'div',null,'rd-move');
            const check = el(row,'input');
            check.type = 'checkbox';
            check.checked = !!Number(settings[key]);
            check.setAttribute('aria-label',caption+' '+(t.note||category(t))+' '+t.transaction_date);
            transaction(row,t);
            check.onchange = async () => {
                check.disabled = true;
                try {
                    await save(key,check.checked ? 1 : null);
                    settings[key] = Number(check.checked);
                    total();
                } catch { check.checked = !check.checked; summary.textContent = 'Gagal menyimpan tanda. Coba lagi.'; }
                finally { check.disabled = false; }
            };
        }
    }
    section(body,'Pengeluaran keluarga',box => {
        el(box,'small','Centang pengeluaran keluarga yang sudah dicatat. Total mengikuti periode yang dipilih.');
        markList(box,expenses,'family:','Keluarga');
    });
    section(body,'Perlu konfirmasi',box => {
        el(box,'small','Tandai transaksi yang ingin kamu cek lagi. Ketuk rinciannya untuk mengedit.');
        markList(box,rows,'review:','Perlu konfirmasi');
    });
    if (!yearly) section(body, 'Anggaran bulanan', box => {
        el(box, 'small', 'Isi batas belanja yang kamu perlukan. Kosongkan lalu simpan untuk menghapus batas.');
        const spent = new Map();
        for (const t of expenses) spent.set(+t.category_id, (spent.get(+t.category_id)||0) + Number(t.amount));
        for (const c of data.categories.filter(c => c.type !== 'income')) {
            const actual = spent.get(+c.id)||0;
            amountInput(box, 'budget:'+period+':'+c.id, c.name+' · terpakai '+money(actual), actual, true);
        }
        if (!box.querySelector('form')) el(box,'p','Tambahkan kategori pengeluaran dulu.');
    });
    section(body, 'Saldo & mutasi per dompet', box => {
        // Reconstruct historical balances by reversing subsequent movements.
        const accounts = new Map(data.wallets.map(w => [+w.id, {
            wallet: w, end: Number(w.balance), moves: [], net: 0,
            first: (w.created_at || '').slice(0, period.length)
        }]));
        function move(id, t, delta) {
            const a = accounts.get(+id);
            if (!a) return;
            const date = t.transaction_date.slice(0,period.length);
            if (date < a.first) a.first = date;
            if (t.transaction_date.slice(0,period.length) > period) a.end -= delta;
            else if (t.transaction_date.startsWith(period+'-')) {
                a.moves.push({t, delta});
                a.net += delta;
            }
        }
        for (const t of all) {
            if (!t.transaction_date) continue;
            move(t.wallet_id, t, t.type === 'income' ? +t.amount : -t.amount);
            if (t.type === 'transfer') move(t.to_wallet_id,t,+t.amount);
        }
        let start = 0, end = 0;
        for (const [id,a] of accounts) {
            if (a.first > period) { accounts.delete(id); continue; }
            start += a.end-a.net;
            end += a.end;
        }
        line(box,'Saldo awal',money(start));
        line(box,'Saldo akhir',money(end));
        el(box,'small','Dihitung mundur dari saldo sekarang. Saldo awal dompet masuk sejak periode pembuatan atau transaksi pertamanya, mana yang lebih dulu.');
        for (const [id,a] of accounts) {
            if (!a.moves.length && !a.end && Number(a.wallet.is_default) && a.wallet.type === 'non_cash') continue;
            section(box, wallets.get(id)+' · '+money(a.end), detail => {
                let balance = a.end-a.net;
                line(detail,'Saldo awal',money(balance));
                const flows = {Pemasukan:0, Pengeluaran:0, 'Transfer masuk':0, 'Transfer keluar':0};
                for (const {t,delta} of a.moves) {
                    const group = t.type === 'transfer' ? (delta > 0 ? 'Transfer masuk' : 'Transfer keluar') : t.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
                    flows[group] += Math.abs(delta);
                }
                for (const [name,total] of Object.entries(flows)) line(detail,name,money(total));
                el(detail,'small','Centang mutasi yang sudah cocok dengan catatanmu.');
                for (const {t,delta} of a.moves) {
                    balance += delta;
                    const name = t.type === 'transfer' ? (delta > 0 ? 'Dari '+wallets.get(+t.wallet_id) : 'Ke '+wallets.get(+t.to_wallet_id)) : t.note || category(t);
                    const label = el(detail,'label',null,'rd-move');
                    const check = el(label,'input');
                    check.type = 'checkbox';
                    const key = 'checked:'+id+':'+t.id;
                    check.checked = !!settings[key];
                    const desc = el(label,'span',t.transaction_date+' · '+name);
                    el(desc,'small',(delta>0?'+':'−')+money(Math.abs(delta))+' · Saldo '+money(balance));
                    check.onchange = async () => {
                        check.disabled = true;
                        try { await save(key, check.checked ? 1 : null); settings[key] = +check.checked; }
                        catch { check.checked = !check.checked; el(desc,'small','Gagal menyimpan tanda cek.'); }
                        finally { check.disabled = false; }
                    };
                }
                line(detail,'Saldo akhir',money(a.end));
                amountInput(detail,'bank:'+period+':'+id,'Saldo akhir menurut bank atau catatanmu',a.end);
            });
        }
    });
    section(body,'Transfer antar dompet',box => {
        const pairs = new Map();
        for (const t of transfers) {
            const pair = t.wallet_id+':'+t.to_wallet_id;
            pairs.set(pair,(pairs.get(pair)||0)+Number(t.amount));
        }
        if (!pairs.size) el(box,'small','Belum ada transfer.');
        for (const [pair,total] of pairs) {
            const [from,to] = pair.split(':').map(Number);
            line(box,(wallets.get(from)||'?')+' → '+(wallets.get(to)||'?'),money(total));
        }
    });
    for (const type of ['income','expense']) {
        section(body,(type==='income'?'Pemasukan':'Pengeluaran')+' per kategori',box => {
            const groups = new Map();
            let total = 0;
            for (const t of rows.filter(t => t.type===type)) {
                const name = category(t);
                if (!groups.has(name)) groups.set(name,Array(12).fill(0));
                groups.get(name)[Number(t.transaction_date.slice(5,7))-1] += Number(t.amount);
                total += Number(t.amount);
            }
            if (!total) el(box,'small','Belum ada transaksi.');
            for (const [name,months] of groups) {
                const sum = months.reduce((a,b)=>a+b,0);
                const value = money(sum)+' · '+(100*sum/total).toFixed(1)+'%';
                if (!yearly) line(box,name,value);
                else section(box,name+' · '+value,detail => {
                    line(detail,'Rata-rata per bulan',money(sum/12));
                    months.forEach((n,i)=>line(detail,'Jan Feb Mar Apr Mei Jun Jul Agu Sep Okt Nov Des'.split(' ')[i],money(n)));
                });
            }
        });
    }
    section(body,'10 pengeluaran terbesar',box => {
        if (!expenses.length) el(box,'small','Belum ada pengeluaran.');
        expenses.sort((a,b)=>b.amount-a.amount).slice(0,10).forEach(t=>transaction(box,t));
    });
    const missing = rows.filter(t => !wallets.has(+t.wallet_id) || !(t.amount>0) ||
        (t.type==='transfer' ? !wallets.has(+t.to_wallet_id) || +t.wallet_id===+t.to_wallet_id : !cats.has(+t.category_id)));
    section(body,'Cek data · '+missing.length,box => {
        el(box,'small',missing.length ? 'Ketuk untuk memeriksa kategori, dompet atau nominal yang belum lengkap.' : 'Semua transaksi di periode ini lengkap.');
        missing.forEach(t=>transaction(box,t));
    });
};
