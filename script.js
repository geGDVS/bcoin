// ==================== 配置 ====================
const API_BASE = "https://bcoin.blaze-awa.workers.dev"; // 请替换为实际 Worker URL
let token = localStorage.getItem('user_token') || '';
let currentUserData = null;

function showError(message) {
    const toast = document.getElementById('error-toast');
    document.getElementById('error-toast-message').textContent = message;
    toast.hidden = false;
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

window.onload = () => {
    document.getElementById('dismiss-error-toast').addEventListener('click', () => {
        document.getElementById('error-toast').hidden = true;
    });
    const updateNotice = document.getElementById('update-notice');
    const dismissUpdateNotice = document.getElementById('dismiss-update-notice');
    const updateNoticeKey = 'bbcoin_update_notice_v1.1.1';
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
            text.textContent = log.text;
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
            appendTextCell(tr, `${u.points} BB`, 'text-right font-black text-amber-700 text-sm');
            tbody.appendChild(tr);
        });
    } catch (error) { console.error('加载财富榜失败:', error); }

    if (currentUserData && currentUserData.isBank) loadBankStatus();
}

// 登录
async function login() {
    const trip = document.getElementById('login-trip').value.trim();
    const password = document.getElementById('login-password').value.trim();
    if (!trip || !password) return alert('请输入Trip和密码');
    const res = await request('/api/auth/login', 'POST', { trip, password });
    token = res.data.token;
    localStorage.setItem('user_token', token);
    location.reload();
}
async function register() {
    const username = document.getElementById('reg-username').value.trim();
    const password = document.getElementById('reg-password').value.trim();
    const trip = document.getElementById('reg-trip').value.trim();
    if (!username || !password || !trip) return alert('请填写所有字段');
    await request('/api/auth/register', 'POST', { username, password, trip });
    alert('注册成功，获得100 BB币！');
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
            document.getElementById('main-panel').classList.add('hidden');
            document.getElementById('bank-panel').classList.remove('hidden');
            loadBankStatus();
        } else {
            document.getElementById('main-panel').classList.remove('hidden');
            document.getElementById('bank-panel').classList.add('hidden');
            document.getElementById('my-points').innerText = res.data.points;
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
            alert('暂时无法连接服务器，请稍后重试；当前登录信息已保留。');
        }
    }
}

async function signIn() {
    await request('/api/user/signin', 'POST');
    alert('签到成功，+20 BB');
    checkLoginStatus();
    loadPublicData();
}

async function playDiceGame() {
    const betAmount = parseInt(document.getElementById('game-bet').value);
    const choice = document.getElementById('game-choice').value;
    if (!betAmount || betAmount <= 0) return alert('请输入有效赌注');
    const res = await request('/api/game/dice', 'POST', { betAmount, choice });
    const box = document.getElementById('game-result');
    box.classList.remove('hidden');
    box.className = `mt-3 text-center p-2 rounded-xl text-xs font-bold ${res.data.win ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`;
    box.textContent = `🎲 ${res.data.diceResult}点 ${res.data.resultText}，${res.data.win ? '赢了' : '输了'} ${Math.abs(res.data.delta)} BB`;
    checkLoginStatus();
    loadPublicData();
}

// 红包
async function createRedPacket() {
    const totalAmount = parseInt(document.getElementById('packet-amount').value);
    const count = parseInt(document.getElementById('packet-count').value);
    if (!totalAmount || !count || count > totalAmount) return alert('请检查红包参数');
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
    alert(`抢到 ${res.data.amount} BB`);
    checkLoginStatus();
    loadPublicData();
    loadRedPackets();
}

// P2P
async function applyLoan() {
    const lender_trip = document.getElementById('loan-trip').value.trim();
    const amount = parseInt(document.getElementById('loan-amount').value);
    if (!lender_trip || !amount) return alert('请填写完整信息');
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

// 银行
async function deposit() {
    const amount = parseInt(document.getElementById('deposit-amount').value);
    if (!amount || amount <= 0) return alert('请输入存款金额');
    await request('/api/bank/deposit', 'POST', { amount });
    alert('存款成功');
    document.getElementById('deposit-amount').value = '';
    checkLoginStatus();
}
async function withdraw() {
    await request('/api/bank/withdraw', 'POST');
    alert('取款成功，本息已到账');
    checkLoginStatus();
}
async function borrowFromBank() {
    const amount = parseInt(document.getElementById('borrow-amount').value);
    if (!amount || amount <= 0 || amount > 1000) return alert('借款金额需在1-1000之间');
    await request('/api/bank/borrow', 'POST', { amount });
    alert('借款成功');
    document.getElementById('borrow-amount').value = '';
    checkLoginStatus();
}
async function repayBankLoan() {
    await request('/api/bank/repay', 'POST');
    alert('还款成功');
    checkLoginStatus();
}

// 财务明细 —— 使用服务器时间计算
async function loadFinanceList() {
    if (!currentUserData) return;
    const tbody = document.getElementById('finance-list-tbody');
    tbody.replaceChildren();
    const now = window.serverNow || Date.now();  // 使用服务器时间

    if (currentUserData.savings && currentUserData.savings.amount > 0) {
        const days = Math.floor((now - currentUserData.savings.deposited_at) / 86400000);
        const interest = Math.floor(currentUserData.savings.amount * currentUserData.deposit_rate * days);
        const tr = document.createElement('tr');
        tr.className = "border-b text-emerald-700 bg-emerald-50/50";
        appendTextCell(tr, '🏦 存款', 'py-2 font-bold');
        appendTextCell(tr, `日利率 ${currentUserData.deposit_rate}，已存 ${days} 天`, 'py-2');
        const amountCell = appendTextCell(tr, '', 'py-2 font-bold');
        amountCell.append(document.createTextNode(`${currentUserData.savings.amount} BB `));
        const interestLabel = document.createElement('span');
        interestLabel.className = 'text-[9px] text-emerald-500';
        interestLabel.textContent = `(+${interest} 利息)`;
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
        const interest = Math.floor(loan.amount * loan.loan_rate * days);
        const tr = document.createElement('tr');
        tr.className = "border-b text-purple-700 bg-purple-50/50";
        appendTextCell(tr, '🏛️ 央行贷款', 'py-2 font-bold');
        appendTextCell(tr, `日息 ${loan.loan_rate}，已借 ${days} 天`, 'py-2');
        const amountCell = appendTextCell(tr, '', 'py-2 font-bold');
        amountCell.append(document.createTextNode(`${loan.amount} BB `));
        const interestLabel = document.createElement('span');
        interestLabel.className = 'text-[9px] text-purple-500';
        interestLabel.textContent = `(+${interest} 利息)`;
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
            appendTextCell(tr, `${l.amount} BB`, 'py-2 font-bold text-amber-600');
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
        document.getElementById('bank-balance').innerText = res.data.bankBalance;
        document.getElementById('deposit-rate').value = res.data.depositRate;
        document.getElementById('loan-rate').value = res.data.loanRate;
        const depositorsList = document.getElementById('depositors-list');
        depositorsList.replaceChildren();
        res.data.depositors.forEach(d => {
            const item = document.createElement('div');
            item.textContent = `${d.username} (${d.trip}) - 存款 ${d.savings.amount} BB`;
            depositorsList.appendChild(item);
        });
        const bankLoansList = document.getElementById('bank-loans-list');
        bankLoansList.replaceChildren();
        res.data.bankLoans.forEach(l => {
            const item = document.createElement('div');
            item.textContent = `${l.borrower} 欠 ${l.amount} BB (日息 ${l.loan_rate})`;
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
    alert('利率已更新');
    loadBankStatus();
}
async function transfer() {
    const trip = document.getElementById('transfer-trip').value.trim();
    const amount = parseInt(document.getElementById('transfer-amount').value);
    if (!trip || isNaN(amount)) return alert('填写完整');
    await request('/api/bank/transfer', 'POST', { trip, amount });
    alert('转账成功');
    loadBankStatus();
}
async function forceClear() {
    const trip = document.getElementById('transfer-trip').value.trim();
    if (!trip) return alert('输入要平账的 Trip');
    if (!confirm('确定强制平账该用户的所有央行贷款吗？')) return;
    await request('/api/bank/force_clear', 'POST', { trip });
    alert('已强制平账');
    loadBankStatus();
}