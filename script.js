// ==================== 配置 ====================
const API_BASE = "https://bcoin.blaze-awa.workers.dev"; // 请替换为实际 Worker URL
let token = localStorage.getItem('user_token') || '';
let currentUserData = null;
const BB_SCALE = 100000000n;
const MAX_BB_UNITS = BigInt(Number.MAX_SAFE_INTEGER) * BB_SCALE + BB_SCALE - 1n;

function showMessage(message, kind = 'info') {
    const toast = document.getElementById('error-toast');
    document.getElementById('error-toast-message').textContent = message;
    toast.dataset.kind = kind;
    toast.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    toast.setAttribute('aria-live', kind === 'error' ? 'assertive' : 'polite');
    toast.hidden = false;
}

function showError(message) {
    showMessage(message, 'error');
}

window.addEventListener('unhandledrejection', event => {
    event.preventDefault();
    console.error('异步操作失败:', event.reason);
    const reason = event.reason;
    const message = reason instanceof Error ? reason.message : reason?.message || String(reason || '操作失败，请稍后重试');
    showError(message);
});

function appendTextCell(row, value, className = '') {
    const cell = document.createElement('td');
    cell.className = className;
    cell.textContent = String(value ?? '');
    row.appendChild(cell);
    return cell;
}

function decimalToRational(value) {
    const text = String(value).trim();
    if (!text || text.length > 64) return null;
    const match = /^([+-]?)(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text);
    if (!match) return null;
    const exponent = Number(match[4] || 0);
    if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 64) return null;
    const fraction = match[3] || '';
    const scale = fraction.length - exponent;
    if (Math.abs(scale) > 128) return null;
    let numerator = BigInt(`${match[2]}${fraction}`);
    let denominator = 1n;
    if (scale > 0) denominator = 10n ** BigInt(scale);
    else if (scale < 0) numerator *= 10n ** BigInt(-scale);
    if (match[1] === '-') numerator = -numerator;
    return { numerator, denominator };
}

function parseBBUnits(value) {
    const rational = decimalToRational(value);
    if (!rational) return null;
    const scaledNumerator = rational.numerator * BB_SCALE;
    if (scaledNumerator % rational.denominator !== 0n) return null;
    const units = scaledNumerator / rational.denominator;
    return units >= -MAX_BB_UNITS && units <= MAX_BB_UNITS ? units : null;
}

function formatBBUnits(units) {
    const sign = units < 0n ? '-' : '';
    const absolute = units < 0n ? -units : units;
    return `${sign}${absolute / BB_SCALE}.${(absolute % BB_SCALE).toString().padStart(8, '0')}`;
}

function formatBB(value) {
    const units = parseBBUnits(value);
    if (units === null) throw new TypeError('BB金额无效或超过8位小数');
    return formatBBUnits(units);
}

function renderRollingNumber(element, value) {
    const text = String(value);
    const previousText = element.dataset.rollingValue;
    if (previousText === text) return;
    if (previousText === undefined || previousText.length !== text.length) {
        element.replaceChildren();
        let digitIndex = 0;
        [...text].forEach(character => {
            if (!/\d/.test(character)) {
                const separator = document.createElement('span');
                separator.textContent = character;
                element.appendChild(separator);
                return;
            }

            const reel = document.createElement('span');
            reel.className = 'digit-reel';
            reel.setAttribute('aria-hidden', 'true');
            const track = document.createElement('span');
            track.className = 'digit-reel-track';
            track.dataset.position = '10';
            for (let digit = 0; digit < 30; digit++) {
                const cell = document.createElement('span');
                cell.textContent = digit % 10;
                track.appendChild(cell);
            }
            track.style.transform = 'translateY(-10em)';
            track.style.transitionDelay = `${digitIndex * 35}ms`;
            reel.appendChild(track);
            element.appendChild(reel);
            digitIndex += 1;
        });
        element.setAttribute('aria-label', text);
        requestAnimationFrame(() => {
            if (element.dataset.rollingValue !== text) return;
            const digits = text.replace(/\D/g, '');
            [...element.querySelectorAll('.digit-reel-track')].forEach((track, index) => {
                const targetDigit = Number(digits[index]);
                if (!Number.isInteger(targetDigit)) return;
                track.dataset.position = String(10 + targetDigit);
                track.style.transform = `translateY(-${10 + targetDigit}em)`;
            });
        });
    } else {
        const oldDigits = previousText.replace(/\D/g, '');
        const newDigits = text.replace(/\D/g, '');
        const tracks = element.querySelectorAll('.digit-reel-track');
        let digitIndex = 0;
        tracks.forEach(track => {
            const currentDigit = Number(oldDigits[digitIndex]);
            const targetDigit = Number(newDigits[digitIndex]);
            let position = Number(track.dataset.position);
            let difference = (targetDigit - currentDigit + 10) % 10;
            if (difference > 5) difference -= 10;
            if (position < 5 || position > 24) position = 10 + currentDigit;
            position += difference;
            track.style.transitionDelay = `${digitIndex * 12}ms`;
            track.dataset.position = String(position);
            track.style.transform = `translateY(-${position}em)`;
            digitIndex += 1;
        });
        element.setAttribute('aria-label', text);
    }
    element.dataset.rollingValue = text;
}

function readMoneyInput(id, allowNegative = false) {
    const value = document.getElementById(id).value.trim();
    const units = parseBBUnits(value);
    if (units === null || (allowNegative ? units === 0n : units <= 0n)) return null;
    return value;
}

function calculateBBInterest(amount, rate, days) {
    const amountUnits = parseBBUnits(amount);
    const rateRational = decimalToRational(rate);
    if (amountUnits === null || amountUnits < 0n || !rateRational ||
        rateRational.numerator < 0n || rateRational.numerator > rateRational.denominator ||
        !Number.isSafeInteger(days) || days < 0) throw new TypeError('BB计息参数无效');
    return formatBBUnits(amountUnits * rateRational.numerator * BigInt(days) / rateRational.denominator);
}

async function request(path, method = 'GET', body = null) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const config = { method, headers };
    if (body) config.body = JSON.stringify(body);
    const res = await fetch(`${API_BASE}${path}`, config);
    const data = await res.json();
    if (!res.ok) {
        const error = new Error(data.error || '请求失败');
        error.status = res.status;
        showError(error.message);
        throw error;
    }
    return data;
}

function applyTheme(theme) {
    const isLight = theme === 'light';
    document.documentElement.dataset.theme = isLight ? 'light' : 'dark';
    const toggle = document.getElementById('theme-toggle');
    if (toggle) {
        toggle.textContent = isLight ? '🌙 暗色模式' : '☀️ 亮色模式';
        toggle.setAttribute('aria-label', isLight ? '切换到暗色模式' : '切换到亮色模式');
    }
    const sidebarIcon = document.getElementById('sidebar-theme-icon');
    const sidebarLabel = document.getElementById('sidebar-theme-label');
    if (sidebarIcon) sidebarIcon.textContent = isLight ? '🌙' : '☀';
    if (sidebarLabel) sidebarLabel.textContent = isLight ? '暗色模式' : '亮色模式';
}

function setActiveSection(sectionId) {
    const section = document.querySelector(`[data-page-section="${sectionId}"]`);
    if (!section) return;

    document.querySelectorAll('[data-page-section]').forEach(item => {
        item.hidden = item.dataset.pageSection !== sectionId;
    });
    document.querySelectorAll('.sidebar-link').forEach(link => {
        const isActive = link.dataset.section === sectionId;
        link.classList.toggle('active', isActive);
        if (isActive) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });
}

function setNavigationMode(mode) {
    document.querySelectorAll('[data-guest-only]').forEach(link => {
        link.classList.toggle('hidden', mode !== 'guest');
    });
    document.querySelectorAll('[data-user-only]').forEach(link => {
        link.classList.toggle('hidden', mode !== 'user');
    });
    document.querySelectorAll('[data-bank-only]').forEach(link => {
        link.classList.toggle('hidden', mode !== 'bank');
    });
    document.querySelectorAll('[data-sidebar-group]').forEach(label => {
        let item = label.nextElementSibling;
        let hasVisibleLink = false;
        while (item && !item.classList.contains('sidebar-label')) {
            if (item.classList.contains('sidebar-link') && !item.classList.contains('hidden')) {
                hasVisibleLink = true;
                break;
            }
            item = item.nextElementSibling;
        }
        label.hidden = !hasVisibleLink;
    });
}

window.onload = () => {
    document.getElementById('dismiss-error-toast').addEventListener('click', () => {
        document.getElementById('error-toast').hidden = true;
    });
    const savedTheme = localStorage.getItem('bbcoin_theme');
    applyTheme(savedTheme === 'light' ? 'light' : 'dark');
    const toggleTheme = () => {
        const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        applyTheme(theme);
        localStorage.setItem('bbcoin_theme', theme);
    };
    document.getElementById('sidebar-theme-toggle').addEventListener('click', toggleTheme);

    const collapseButton = document.getElementById('sidebar-collapse');
    const isSidebarCollapsed = localStorage.getItem('bbcoin_sidebar_collapsed') === 'true';
    document.body.classList.toggle('sidebar-collapsed', isSidebarCollapsed);
    collapseButton.setAttribute('aria-expanded', String(!isSidebarCollapsed));
    collapseButton.setAttribute('aria-label', isSidebarCollapsed ? '展开侧边栏' : '收起侧边栏');
    collapseButton.addEventListener('click', () => {
        const isCollapsed = document.body.classList.toggle('sidebar-collapsed');
        collapseButton.setAttribute('aria-expanded', String(!isCollapsed));
        collapseButton.setAttribute('aria-label', isCollapsed ? '展开侧边栏' : '收起侧边栏');
        localStorage.setItem('bbcoin_sidebar_collapsed', String(isCollapsed));
    });

    const sidebarToggle = document.getElementById('sidebar-toggle');
    const sidebarOverlay = document.getElementById('sidebar-overlay');
    const closeSidebar = () => {
        document.body.classList.remove('sidebar-open');
        sidebarToggle.setAttribute('aria-expanded', 'false');
        sidebarOverlay.hidden = true;
    };
    sidebarToggle.addEventListener('click', () => {
        const isOpen = document.body.classList.toggle('sidebar-open');
        sidebarToggle.setAttribute('aria-expanded', String(isOpen));
        sidebarOverlay.hidden = !isOpen;
    });
    sidebarOverlay.addEventListener('click', closeSidebar);

    document.querySelectorAll('.sidebar-link').forEach(link => {
        link.title = link.textContent.trim();
        link.addEventListener('click', event => {
            event.preventDefault();
            setActiveSection(link.dataset.section);
            closeSidebar();
        });
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') closeSidebar();
    });
    const requestedSection = window.location.hash.slice(1);
    const validSections = ['auth-panel', 'assets', 'entertainment', 'bank-services', 'finance-details', 'bank-panel', 'public-data'];
    setNavigationMode(token ? 'user' : 'guest');
    setActiveSection(token
        ? validSections.includes(requestedSection) ? requestedSection : 'public-data'
        : requestedSection === 'public-data' ? 'public-data' : 'auth-panel');
    const updateNotice = document.getElementById('update-notice');
    const dismissUpdateNotice = document.getElementById('dismiss-update-notice');
    const updateNoticeKey = 'bbcoin_update_notice_v1.4.0';
    if (localStorage.getItem(updateNoticeKey) !== 'dismissed') updateNotice.showModal();
    dismissUpdateNotice.addEventListener('click', () => updateNotice.close());
    updateNotice.addEventListener('close', () => localStorage.setItem(updateNoticeKey, 'dismissed'));
    loadPublicData();
    if (token) checkLoginStatus();
    setInterval(loadPublicData, 10000);
};

async function loadPublicData() {
    // 流水
    try {
        const logRes = await request('/api/public/logs');
        const logContainer = document.getElementById('system-logs-container');
        logContainer.replaceChildren();
        if (!logRes.data.logs.length) {
            const empty = document.createElement('p');
            empty.className = 'text-slate-400 text-center py-8';
            empty.textContent = '暂无风浪...';
            logContainer.appendChild(empty);
        }
        logRes.data.logs.forEach(log => {
            const div = document.createElement('div');
            div.className = "p-2 bg-slate-50 border rounded-xl text-xs";
            if (log.trip) {
                const trip = document.createElement('span');
                trip.className = 'text-indigo-600 font-mono';
                trip.textContent = `[${log.trip}] `;
                div.appendChild(trip);
            }
            const text = document.createElement('span');
            text.textContent = log.text.replace(/(-?\d+(?:\.\d+)?)(?=\s*BB(?:币)?)/g, amount => formatBB(amount));
            div.appendChild(text);
            div.appendChild(document.createElement('br'));
            const time = document.createElement('span');
            time.className = 'text-slate-400 text-[9px]';
            time.textContent = log.time;
            div.appendChild(time);
            logContainer.appendChild(div);
        });
    } catch (error) { console.error('加载公开流水失败:', error); }

    // 财富榜
    try {
        const board = await request('/api/leaderboard');
        const tbody = document.getElementById('leaderboard-tbody');
        tbody.replaceChildren();
        board.data.leaderboard.forEach((u, i) => {
            const tr = document.createElement('tr');
            tr.className = "border-b hover:bg-slate-50";
            appendTextCell(tr, i + 1, 'py-2 font-bold text-slate-400');
            appendTextCell(tr, u.username, 'font-bold');
            appendTextCell(tr, u.trip, 'font-mono text-amber-700');
            appendTextCell(tr, `${formatBB(u.points)} BB`, 'text-right font-black text-amber-700 text-sm');
            tbody.appendChild(tr);
        });
    } catch (error) { console.error('加载财富榜失败:', error); }

    if (currentUserData && currentUserData.isBank) loadBankStatus();
}

// 登录
async function login() {
    const trip = document.getElementById('login-trip').value.trim();
    const password = document.getElementById('login-password').value.trim();
    if (!trip || !password) return showError('请输入Trip和密码');
    const res = await request('/api/auth/login', 'POST', { trip, password });
    token = res.data.token;
    localStorage.setItem('user_token', token);
    location.reload();
}
async function register() {
    const username = document.getElementById('reg-username').value.trim();
    const password = document.getElementById('reg-password').value.trim();
    const trip = document.getElementById('reg-trip').value.trim();
    if (!username || !password || !trip) return showError('请填写所有字段');
    await request('/api/auth/register', 'POST', { username, password, trip });
    showMessage('注册成功，获得100 BB币！', 'success');
    loadPublicData();
}
function logout() { token = ''; localStorage.removeItem('user_token'); location.reload(); }

// 检查登录状态
async function checkLoginStatus() {
    try {
        const res = await request('/api/user/points');
        currentUserData = res.data;
        // 保存服务器时间，用于后续计算利息等
        window.serverNow = res.data.server_time || Date.now();

        document.getElementById('guest-info').classList.add('hidden');
        document.getElementById('auth-panel').classList.add('hidden');
        document.getElementById('user-info').classList.remove('hidden');
        document.getElementById('current-username').innerText = res.data.username;
        document.getElementById('current-trip').innerText = res.data.trip;

        if (res.data.isBank) {
            setNavigationMode('bank');
            document.getElementById('main-panel').classList.add('hidden');
            document.getElementById('bank-panel').classList.remove('hidden');
            setActiveSection(window.location.hash === '#public-data' ? 'public-data' : 'bank-panel');
            loadBankStatus();
        } else {
            setNavigationMode('user');
            document.getElementById('main-panel').classList.remove('hidden');
            document.getElementById('bank-panel').classList.add('hidden');
            const requestedSection = window.location.hash.slice(1);
            const userSections = ['assets', 'entertainment', 'bank-services', 'finance-details', 'public-data'];
            setActiveSection(userSections.includes(requestedSection) ? requestedSection : 'assets');
            renderRollingNumber(document.getElementById('my-points'), formatBB(res.data.points));
            const today = new Date().toISOString().split('T')[0];
            const signBtn = document.getElementById('signin-btn');
            if (res.data.last_sign_in === today) {
                signBtn.innerText = '✅ 已打卡';
                signBtn.disabled = true;
                signBtn.className = "bg-slate-200 text-slate-400 px-4 py-2 rounded-xl font-bold cursor-not-allowed text-xs";
            }
            loadRedPackets();
            loadFinanceList();
        }
    } catch (error) {
        if (error.status === 401) {
            logout();
        } else {
            console.error('检查登录状态失败:', error);
            showError('暂时无法连接服务器，请稍后重试；当前登录信息已保留。');
        }
    }
}

async function signIn() {
    await request('/api/user/signin', 'POST');
    showMessage('签到成功，+20 BB', 'success');
    checkLoginStatus();
    loadPublicData();
}

async function playDiceGame() {
    const betAmount = readMoneyInput('game-bet');
    const choice = document.getElementById('game-choice').value;
    if (betAmount === null) return showError('请输入大于0且最多8位小数的赌注');
    const res = await request('/api/game/dice', 'POST', { betAmount, choice });
    const box = document.getElementById('game-result');
    box.classList.remove('hidden');
    box.className = `mt-3 text-center p-2 rounded-xl text-xs font-bold ${res.data.win ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`;
    const delta = String(res.data.delta).replace(/^-/, '');
    box.textContent = `🎲 ${res.data.diceResult}点 ${res.data.resultText}，${res.data.win ? '赢了' : '输了'} ${formatBB(delta)} BB`;
    checkLoginStatus();
    loadPublicData();
}

// 红包
async function createRedPacket() {
    const totalAmount = readMoneyInput('packet-amount');
    const count = Number(document.getElementById('packet-count').value);
    const totalAmountUnits = totalAmount === null ? null : parseBBUnits(totalAmount);
    if (totalAmountUnits === null || !Number.isSafeInteger(count) || count <= 0 || BigInt(count) > totalAmountUnits) return showError('请检查红包金额和个数');
    await request('/api/redpacket/create', 'POST', { totalAmount, count });
    checkLoginStatus();
    loadPublicData();
}
async function loadRedPackets() {
    try {
        const res = await request('/api/redpacket/list');
        const container = document.getElementById('packet-square');
        container.replaceChildren();
        const activePackets = res.data.packets.filter(p => p.leftCount > 0);
        if (activePackets.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'text-[11px] text-slate-400 text-center col-span-2 py-2';
            empty.textContent = '暂无未领完的空投...';
            container.appendChild(empty);
            return;
        }
        activePackets.forEach(p => {
            const div = document.createElement('div');
            div.className = "p-2.5 bg-red-50/60 border border-red-100 rounded-xl flex justify-between items-center text-xs";
            const details = document.createElement('div');
            const creator = document.createElement('p');
            creator.className = 'font-bold text-red-800';
            creator.textContent = `${p.creator} 的拼手气包`;
            const remaining = document.createElement('p');
            remaining.className = 'text-[10px] text-red-500';
            remaining.textContent = `剩余 ${p.leftCount}/${p.initialCount} 个`;
            details.append(creator, remaining);
            const claim = document.createElement('button');
            claim.className = 'bg-red-500 text-white font-bold px-3 py-1.5 rounded-lg cursor-pointer';
            claim.textContent = '抢';
            claim.addEventListener('click', () => claimRedPacket(p.id));
            div.append(details, claim);
            container.appendChild(div);
        });
    } catch (error) { console.error('加载红包列表失败:', error); }
}
async function claimRedPacket(packet_id) {
    const res = await request('/api/redpacket/claim', 'POST', { packet_id });
    showMessage(`抢到 ${formatBB(res.data.amount)} BB`, 'success');
    checkLoginStatus();
    loadPublicData();
    loadRedPackets();
}

// P2P
async function applyLoan() {
    const lender_trip = document.getElementById('loan-trip').value.trim();
    const amount = readMoneyInput('loan-amount');
    if (!lender_trip || amount === null) return showError('请填写有效金额（最多8位小数）');
    await request('/api/loan/apply', 'POST', { lender_trip, amount });
    checkLoginStatus();
    loadPublicData();
}
async function audit(id, action) {
    await request('/api/loan/audit', 'POST', { loan_id: id, action });
    checkLoginStatus();
    loadPublicData();
}
async function repay(id) {
    await request('/api/loan/repay', 'POST', { loan_id: id });
    checkLoginStatus();
    loadPublicData();
}
async function deleteRepaidLoan(id) {
    if (!confirm('确定永久删除这条已还清的借贷记录？删除后无法恢复。')) return;
    await request('/api/loan/delete', 'POST', { loan_id: id });
    await loadFinanceList();
    loadPublicData();
}

// 银行
async function deposit() {
    const amount = readMoneyInput('deposit-amount');
    if (amount === null) return showError('请输入有效存款金额（最多8位小数）');
    await request('/api/bank/deposit', 'POST', { amount });
    showMessage('存款成功', 'success');
    document.getElementById('deposit-amount').value = '';
    checkLoginStatus();
}
async function withdraw() {
    await request('/api/bank/withdraw', 'POST');
    showMessage('取款成功，本息已到账', 'success');
    checkLoginStatus();
}
async function borrowFromBank() {
    const amount = readMoneyInput('borrow-amount');
    if (amount === null || parseBBUnits(amount) > 1000n * BB_SCALE) return showError('借款金额需大于0且不超过1000 BB');
    await request('/api/bank/borrow', 'POST', { amount });
    showMessage('借款成功', 'success');
    document.getElementById('borrow-amount').value = '';
    checkLoginStatus();
}
async function repayBankLoan() {
    await request('/api/bank/repay', 'POST');
    showMessage('还款成功', 'success');
    checkLoginStatus();
}

// 财务明细 —— 使用服务器时间计算
async function loadFinanceList() {
    if (!currentUserData) return;
    const tbody = document.getElementById('finance-list-tbody');
    tbody.replaceChildren();
    const now = window.serverNow || Date.now();  // 使用服务器时间

    if (currentUserData.savings && parseBBUnits(currentUserData.savings.amount) > 0n) {
        const days = Math.max(0, Math.floor((now - currentUserData.savings.deposited_at) / 86400000));
        const interest = calculateBBInterest(currentUserData.savings.amount, currentUserData.deposit_rate, days);
        const tr = document.createElement('tr');
        tr.className = 'border-b finance-deposit-row';
        appendTextCell(tr, '🏦 存款', 'py-2 font-bold');
        appendTextCell(tr, `日利率 ${currentUserData.deposit_rate}，已存 ${days} 天`, 'py-2');
        const amountCell = appendTextCell(tr, '', 'py-2 font-bold');
        amountCell.append(document.createTextNode(`${formatBB(currentUserData.savings.amount)} BB `));
        const interestLabel = document.createElement('span');
        interestLabel.className = 'text-[9px] text-emerald-500';
        interestLabel.textContent = `(+${formatBB(interest)} 利息)`;
        amountCell.appendChild(interestLabel);
        const statusCell = appendTextCell(tr, '', 'py-2');
        const status = document.createElement('span');
        status.className = 'text-[10px] bg-emerald-100 px-1 rounded';
        status.textContent = '生息中';
        statusCell.appendChild(status);
        const actionCell = appendTextCell(tr, '', 'py-2 text-right');
        const withdrawButton = document.createElement('button');
        withdrawButton.className = 'bg-emerald-500 text-white text-[9px] px-2 py-0.5 rounded cursor-pointer';
        withdrawButton.textContent = '取回';
        withdrawButton.addEventListener('click', withdraw);
        actionCell.appendChild(withdrawButton);
        tbody.appendChild(tr);
    }

    if (currentUserData.bank_loan) {
        const loan = currentUserData.bank_loan;
        const days = Math.floor((now - new Date(loan.created_at).getTime()) / 86400000);
        const interest = calculateBBInterest(loan.amount, loan.loan_rate, Math.max(0, days));
        const tr = document.createElement('tr');
        tr.className = 'border-b finance-loan-row';
        appendTextCell(tr, '🏛️ 央行贷款', 'py-2 font-bold');
        appendTextCell(tr, `日息 ${loan.loan_rate}，已借 ${days} 天`, 'py-2');
        const amountCell = appendTextCell(tr, '', 'py-2 font-bold');
        amountCell.append(document.createTextNode(`${formatBB(loan.amount)} BB `));
        const interestLabel = document.createElement('span');
        interestLabel.className = 'text-[9px] text-purple-500';
        interestLabel.textContent = `(+${formatBB(interest)} 利息)`;
        amountCell.appendChild(interestLabel);
        const statusCell = appendTextCell(tr, '', 'py-2');
        const status = document.createElement('span');
        status.className = 'text-[10px] bg-purple-100 px-1 rounded';
        status.textContent = '待还';
        statusCell.appendChild(status);
        const actionCell = appendTextCell(tr, '', 'py-2 text-right');
        const repayButton = document.createElement('button');
        repayButton.className = 'bg-purple-600 text-white text-[9px] px-2 py-0.5 rounded cursor-pointer';
        repayButton.textContent = '还款';
        repayButton.addEventListener('click', repayBankLoan);
        actionCell.appendChild(repayButton);
        tbody.appendChild(tr);
    }

    try {
        const res = await request('/api/loan/list');
        res.data.loans.forEach(l => {
            const isB = l.borrower === currentUserData.username;
            const tr = document.createElement('tr');
            tr.className = "border-b text-slate-500";
            appendTextCell(tr, isB ? '📉 借款' : '📈 放贷', 'py-2');
            appendTextCell(tr, isB ? l.lender : l.borrower, 'py-2');
            appendTextCell(tr, `${formatBB(l.amount)} BB`, 'py-2 font-bold text-amber-600');
            const statusCell = appendTextCell(tr, '', 'py-2');
            const status = document.createElement('span');
            status.className = 'text-[10px]';
            status.textContent = l.status;
            statusCell.appendChild(status);
            const actionCell = appendTextCell(tr, '', 'py-2 text-right');
            if (l.status === 'PENDING' && !isB) {
                const controls = document.createElement('div');
                controls.className = 'flex gap-1 justify-end';
                const approve = document.createElement('button');
                approve.className = 'bg-emerald-500 text-white text-[9px] p-1 rounded cursor-pointer';
                approve.textContent = '放款';
                approve.addEventListener('click', () => audit(l.id, 'APPROVE'));
                const reject = document.createElement('button');
                reject.className = 'bg-slate-400 text-white text-[9px] p-1 rounded cursor-pointer';
                reject.textContent = '拒';
                reject.addEventListener('click', () => audit(l.id, 'REJECT'));
                controls.append(approve, reject);
                actionCell.appendChild(controls);
            } else if (l.status === 'APPROVED' && isB && l.lender !== '🏦BB中央银行') {
                const repayButton = document.createElement('button');
                repayButton.className = 'bg-indigo-600 text-white text-[9px] p-1 rounded cursor-pointer';
                repayButton.textContent = '还款';
                repayButton.addEventListener('click', () => repay(l.id));
                actionCell.appendChild(repayButton);
            } else if (l.status === 'REPAID') {
                const deleteButton = document.createElement('button');
                deleteButton.className = 'bg-red-600 text-white text-[9px] px-2 py-1 cursor-pointer';
                deleteButton.textContent = '删除';
                deleteButton.setAttribute('aria-label', '永久删除已还清的借贷记录');
                deleteButton.addEventListener('click', () => deleteRepaidLoan(l.id));
                actionCell.appendChild(deleteButton);
            } else {
                actionCell.textContent = '--';
            }
            tbody.appendChild(tr);
        });
    } catch (error) { console.error('加载借贷明细失败:', error); }
}

// 中央银行管理（与之前相同，此处省略）
// ---- 中央银行管理 ----
async function loadBankStatus() {
    try {
        const res = await request('/api/bank/status');
        renderRollingNumber(document.getElementById('bank-balance'), formatBB(res.data.bankBalance));
        document.getElementById('deposit-rate').value = res.data.depositRate;
        document.getElementById('loan-rate').value = res.data.loanRate;
        const depositorsList = document.getElementById('depositors-list');
        depositorsList.replaceChildren();
        res.data.depositors.forEach(d => {
            const item = document.createElement('div');
            item.textContent = `${d.username} (${d.trip}) - 存款 ${formatBB(d.savings.amount)} BB`;
            depositorsList.appendChild(item);
        });
        const bankLoansList = document.getElementById('bank-loans-list');
        bankLoansList.replaceChildren();
        res.data.bankLoans.forEach(l => {
            const item = document.createElement('div');
            item.textContent = `${l.borrower} 欠 ${formatBB(l.amount)} BB (日息 ${l.loan_rate})`;
            bankLoansList.appendChild(item);
        });
        document.getElementById('depositor-count').innerText = res.data.depositors.length;
        document.getElementById('loan-count').innerText = res.data.bankLoans.length;
    } catch (error) { console.error('加载中央银行状态失败:', error); }
}
async function updateRates() {
    const deposit_rate = parseFloat(document.getElementById('deposit-rate').value);
    const loan_rate = parseFloat(document.getElementById('loan-rate').value);
    await request('/api/bank/setrates', 'POST', { deposit_rate, loan_rate });
    showMessage('利率已更新', 'success');
    loadBankStatus();
}
async function transfer() {
    const trip = document.getElementById('transfer-trip').value.trim();
    const amount = readMoneyInput('transfer-amount', true);
    if (!trip || amount === null) return showError('请填写Trip和非零金额（最多8位小数）');
    await request('/api/bank/transfer', 'POST', { trip, amount });
    showMessage('转账成功', 'success');
    loadBankStatus();
}
async function forceClear() {
    const trip = document.getElementById('transfer-trip').value.trim();
    if (!trip) return showError('输入要平账的 Trip');
    if (!confirm('确定强制平账该用户的所有央行贷款吗？')) return;
    await request('/api/bank/force_clear', 'POST', { trip });
    showMessage('已强制平账', 'success');
    loadBankStatus();
}