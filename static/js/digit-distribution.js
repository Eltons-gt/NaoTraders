(function () {
    'use strict';

    const APP_ID = 36300;
    const markets = [
        ['1HZ10V', 'Volatility 10 (1s) Index'], ['1HZ25V', 'Volatility 25 (1s) Index'],
        ['1HZ50V', 'Volatility 50 (1s) Index'], ['1HZ75V', 'Volatility 75 (1s) Index'],
        ['1HZ100V', 'Volatility 100 (1s) Index'], ['R_10', 'Volatility 10 Index'],
        ['R_25', 'Volatility 25 Index'], ['R_50', 'Volatility 50 Index'],
        ['R_75', 'Volatility 75 Index'], ['R_100', 'Volatility 100 Index']
    ];
    let socket;
    let symbol = '1HZ50V';
    let sampleSize = 1000;
    let values = [];
    let directions = [];
    let currentQuote = null;
    let reconnectTimer;
    let panel;
    let trigger;
    let requestId = 0;

    function digitOf(quote, pip) {
        const decimals = Math.max(0, Math.min(10, Number(pip) || 2));
        const fixed = Number(quote).toFixed(decimals);
        return Number(fixed.charAt(fixed.length - 1));
    }

    function render() {
        if (!panel) return;
        const counts = Array(10).fill(0);
        values.forEach((digit) => { counts[digit] += 1; });
        const total = values.length || 1;
        panel.querySelectorAll('[data-digit]').forEach((button) => {
            const digit = Number(button.dataset.digit);
            const count = counts[digit];
            const percent = count / total * 100;
            button.querySelector('span').textContent = percent.toFixed(1) + '%';
            button.style.setProperty('--digit-percent', percent + '%');
            button.setAttribute('aria-label', digit + ', ' + percent.toFixed(1) + ' percent');
        });
        panel.querySelector('.dd-price').textContent = currentQuote === null ? '—' : currentQuote;
        panel.querySelector('.dd-sample-count').textContent = values.length.toLocaleString();
        const latest = values.slice(-10).reverse();
        panel.querySelector('.dd-sequence').innerHTML = latest.map((digit) => '<span class="dd-seq ' + (digit < 5 ? 'is-even' : 'is-odd') + '">' + digit + '</span>').join('');
        [['even', values.length ? values.filter((d) => d % 2 === 0).length / total * 100 : 0],
            ['rise', directions.length ? directions.filter((direction) => direction > 0).length / directions.length * 100 : 0],
            ['over', values.length ? values.filter((d) => d > 4).length / total * 100 : 0]].forEach(([key, a]) => {
            const b = (key === 'rise' ? (directions.length ? directions.filter((direction) => direction < 0).length / directions.length * 100 : 0) : (values.length ? 100 - a : 0));
            const row = panel.querySelector('[data-stat="' + key + '"]');
            row.querySelector('.dd-left').textContent = (key === 'even' ? 'EVEN' : key === 'rise' ? 'RISE' : 'OVER 4') + ' ' + a.toFixed(1) + '%';
            row.querySelector('.dd-right').textContent = (key === 'even' ? 'ODD' : key === 'rise' ? 'FALL' : 'UNDER 5') + ' ' + b.toFixed(1) + '%';
            row.querySelector('.dd-bar-fill').style.width = a + '%';
        });
    }

    function connect() {
        clearTimeout(reconnectTimer);
        if (socket) socket.close();
        socket = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=' + APP_ID);
        socket.addEventListener('open', () => {
            values = [];
            directions = [];
            requestId += 1;
            socket.send(JSON.stringify({ ticks_history: symbol, count: sampleSize, end: 'latest', style: 'ticks', subscribe: 1, req_id: requestId }));
            render();
            panel?.classList.add('is-live');
        });
        socket.addEventListener('message', (event) => {
            let data;
            try { data = JSON.parse(event.data); } catch (_) { return; }
            if (data.error) {
                panel?.classList.remove('is-live');
                if (panel) panel.querySelector('.dd-status').textContent = data.error.message || 'Feed unavailable';
                return;
            }
            if (data.history?.prices) {
                const pip = data.pip_size || 2;
                values = data.history.prices.map((price) => digitOf(price, pip)).slice(-sampleSize);
                directions = data.history.prices.slice(1).map((price, index) => Math.sign(Number(price) - Number(data.history.prices[index]))).filter(Boolean).slice(-sampleSize);
                if (data.history.prices.length) currentQuote = Number(data.history.prices.at(-1)).toFixed(pip);
                render();
            }
            if (data.tick) {
                const pip = data.tick.pip_size || 2;
                if (currentQuote !== null) {
                    const movement = Math.sign(Number(data.tick.quote) - Number(currentQuote));
                    if (movement) directions.push(movement);
                    if (directions.length > sampleSize) directions.shift();
                }
                currentQuote = Number(data.tick.quote).toFixed(pip);
                values.push(digitOf(data.tick.quote, pip));
                if (values.length > sampleSize) values.shift();
                render();
            }
            if (panel) panel.querySelector('.dd-status').textContent = 'LIVE';
        });
        socket.addEventListener('close', () => {
            panel?.classList.remove('is-live');
            if (panel?.classList.contains('is-open')) reconnectTimer = setTimeout(connect, 2500);
        });
    }

    function build() {
        trigger = document.createElement('button');
        trigger.className = 'dd-trigger';
        trigger.type = 'button';
        trigger.setAttribute('aria-label', 'Open digit distribution');
        trigger.setAttribute('aria-expanded', 'false');
        trigger.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="4" cy="4" r="1.7"/><circle cx="10" cy="4" r="1.7"/><circle cx="16" cy="4" r="1.7"/><circle cx="4" cy="10" r="1.7"/><circle cx="10" cy="10" r="1.7"/><circle cx="16" cy="10" r="1.7"/><circle cx="4" cy="16" r="1.7"/><circle cx="10" cy="16" r="1.7"/><circle cx="16" cy="16" r="1.7"/></svg>';
        panel = document.createElement('section');
        panel.className = 'dd-panel';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'Digit distribution');
        panel.innerHTML = '<header class="dd-header"><div><span class="dd-kicker">LIVE ANALYSIS</span><h2>Digit Distribution</h2></div><label class="dd-ticks">TICKS <select aria-label="Number of ticks"><option value="100">100</option><option value="500">500</option><option value="1000" selected>1000</option><option value="5000">5000</option></select></label><button class="dd-close" type="button" aria-label="Close digit distribution">×</button></header>' +
            '<div class="dd-market-row"><div class="dd-market"><span>SELECTED MARKET</span><select aria-label="Selected market"></select></div><div class="dd-current"><span>CURRENT PRICE</span><strong class="dd-price">—</strong></div></div>' +
            '<div class="dd-digits">' + Array.from({ length: 10 }, (_, digit) => '<button type="button" class="dd-digit" data-digit="' + digit + '"><strong>' + digit + '</strong><span>0.0%</span></button>').join('') + '</div>' +
            '<div class="dd-sequence" aria-label="Recent digits"></div>' +
            '<div class="dd-stats">' + [['even'], ['rise'], ['over']].map(([key]) => '<div class="dd-stat" data-stat="' + key + '"><div><b class="dd-left"></b><b class="dd-right"></b></div><div class="dd-bar"><i class="dd-bar-fill"></i></div></div>').join('') + '</div>' +
            '<div class="dd-footer"><span class="dd-status">Connecting…</span><span><b class="dd-sample-count">0</b> ticks sampled</span></div>';
        const marketSelect = panel.querySelector('.dd-market select');
        markets.forEach(([id, name]) => {
            const option = document.createElement('option'); option.value = id; option.textContent = name; marketSelect.appendChild(option);
        });
        marketSelect.value = symbol;
        trigger.addEventListener('click', () => setOpen(!panel.classList.contains('is-open')));
        panel.querySelector('.dd-close').addEventListener('click', () => setOpen(false));
        marketSelect.addEventListener('change', () => { symbol = marketSelect.value; connect(); });
        panel.querySelector('.dd-ticks select').addEventListener('change', (event) => { sampleSize = Number(event.target.value); connect(); });
        panel.addEventListener('click', (event) => {
            const digitButton = event.target.closest('[data-digit]');
            if (!digitButton) return;
            panel.querySelectorAll('[data-digit]').forEach((item) => item.classList.toggle('is-selected', item === digitButton));
        });
        document.body.append(panel);
        attachTrigger();
        const toolbarObserver = new MutationObserver(() => {
            if (attachTrigger()) toolbarObserver.disconnect();
        });
        toolbarObserver.observe(document.body, { childList: true, subtree: true });
        document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && panel.classList.contains('is-open')) setOpen(false); });
        document.addEventListener('click', (event) => { if (panel.classList.contains('is-open') && !panel.contains(event.target) && !trigger.contains(event.target)) setOpen(false); });
    }

    function setOpen(open) {
        panel.classList.toggle('is-open', open);
        trigger.setAttribute('aria-expanded', String(open));
        if (open) {
            const rect = trigger.getBoundingClientRect();
            if (window.innerWidth > 760) {
                panel.style.left = Math.max(10, Math.min(rect.right + 8, window.innerWidth - panel.offsetWidth - 10)) + 'px';
            }
            connect(); panel.querySelector('.dd-close').focus();
        }
        else { clearTimeout(reconnectTimer); if (socket) socket.close(); trigger.focus(); }
    }

    function attachTrigger() {
        const importButton = document.querySelector('#db-toolbar__import-button');
        if (!importButton) return false;
        let toolbar = importButton.parentElement;
        for (let depth = 0; depth < 3 && toolbar; depth += 1) {
            if (toolbar.querySelectorAll(':scope > button').length >= 3) break;
            toolbar = toolbar.parentElement;
        }
        toolbar = toolbar || importButton.parentElement;
        trigger.classList.add('dd-trigger--toolbar');
        toolbar.appendChild(trigger);
        return true;
    }

    function init() { build(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
}());
