// ==================== 配置 ====================
const API_BASE = "https://bcoin.blaze-awa.workers.dev"; // 请替换为实际 Worker URL
let token = localStorage.getItem('user_token') || '';
let currentUserData = null;

async function request(path, method = 'GET', body = null) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const config = { method, headers };
    if (body) config.body = JSON.stringify(body);
    try {
        const res = await fetch(`${API_BASE}${path}`, config);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '请求失败');
        return data;
    } catch (err) {
        alert(`注意: ${err.message}`);
        throw err;
    }
}

window.onload = () => {
    loadPublicData();
    if (token) checkLoginStatus();
    setInterval(loadPublicData, 10000);
};

async function loadPublicData() {
    // 全网流水 - 增加 Trip 显示
    try {
        const logRes = await request('/api/public/logs');
        const logContainer = document.getElementById('system-logs-container');
        logContainer.innerHTML = logRes.data.logs.length ? '' : '<p class="text-slate-400 text-center py-8">暂无风浪...</p>';
        logRes.data.logs.forEach(log => {
            const div = document.createElement('div');
            div.className = "p-2 bg-slate-50 border rounded-xl text-xs";
            const tripPart = log.trip ? `<span class="text-indigo-600 font-mono">[${log.trip}]</span> ` : '';
            div.innerHTML = `${tripPart}<span>${log.text}</span><br><span class="text-slate-400 text-[9px]">${log.time}</span>`;
            logContainer.appendChild(div);
        });
    } catch(e) {}
    try {
        const board = await request('/api/leaderboard');
        const tbody = document.getElementById('leaderboard-tbody');
        tbody.innerHTML = '';
        board.data.leaderboard.forEach((u, i) => {
            const tr = document.createElement('tr');
            tr.className = "border-b hover:bg-slate-50";
            tr.innerHTML = `<td class="py-2 font-bold text-slate-400">${i+1}</td><td class="font-bold">${u.username}</td><td class="font-mono text-amber-700">${u.trip}</td><td class="text-right font-black text-amber-700 text-sm">${u.points} BB</td>`;
            tbody.appendChild(tr);
        });
    } catch(e) {}
    if (currentUserData && currentUserData.isBank) loadBankStatus();
}

// ---- 认证 ----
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

// ---- 检查登录 ----
async function checkLoginStatus() {
    try {
        const res = await request('/api/user/points');
        currentUserData = res.data;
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
    } catch { logout(); }
}

// ---- 普通功能 ----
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
    box.innerHTML = `🎲 ${res.data.diceResult}点 ${res.data.resultText}，${res.data.win ? '赢了' : '输了'} ${Math.abs(res.data.delta)} BB`;
    checkLoginStatus();
    loadPublicData();
}

// ---- 红包 ----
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
        container.innerHTML = '';
        const activePackets = res.data.packets.filter(p => p.leftCount > 0);
        if (activePackets.length === 0) {
            container.innerHTML = '<p class="text-[11px] text-slate-400 text-center col-span-2 py-2">暂无未领完的空投...</p>';
            return;
        }
        activePackets.forEach(p => {
            const div = document.createElement('div');
            div.className = "p-2.5 bg-red-50/60 border border-red-100 rounded-xl flex justify-between items-center text-xs";
            div.innerHTML = `<div><p class="font-bold text-red-800">${p.creator} 的拼手气包</p><p class="text-[10px] text-red-500">剩余 ${p.leftCount}/${p.initialCount} 个</p></div> <button onclick="claimRedPacket('${p.id}')" class="bg-red-500 text-white font-bold px-3 py-1.5 rounded-lg cursor-pointer">抢</button>`;
            container.appendChild(div);
        });
    } catch(e) {}
}
async function claimRedPacket(packet_id) {
    const res = await request('/api/redpacket/claim', 'POST', { packet_id });
    alert(`抢到 ${res.data.amount} BB`);
    checkLoginStatus();
    loadPublicData();
    loadRedPackets();
}

// ---- P2P借贷 ----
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

// ---- 银行操作（用户端）----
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

// ---- 财务明细表格 ----
async function loadFinanceList() {
    if (!currentUserData) return;
    const tbody = document.getElementById('finance-list-tbody');
    tbody.innerHTML = '';

    if (currentUserData.savings && currentUserData.savings.amount > 0) {
        const days = Math.floor((Date.now() - currentUserData.savings.deposited_at) / 86400000);
        const interest = Math.floor(currentUserData.savings.amount * currentUserData.deposit_rate * days);
        const tr = document.createElement('tr');
        tr.className = "border-b text-emerald-700 bg-emerald-50/50";
        tr.innerHTML = `
            <td class="py-2 font-bold">🏦 存款</td>
            <td class="py-2">日利率 ${currentUserData.deposit_rate}，已存 ${days} 天</td>
            <td class="py-2 font-bold">${currentUserData.savings.amount} BB <span class="text-[9px] text-emerald-500">(+${interest} 利息)</span></td>
            <td class="py-2"><span class="text-[10px] bg-emerald-100 px-1 rounded">生息中</span></td>
            <td class="py-2 text-right">
                <button onclick="withdraw()" class="bg-emerald-500 text-white text-[9px] px-2 py-0.5 rounded cursor-pointer">取回</button>
            </td>`;
        tbody.appendChild(tr);
    }

    if (currentUserData.bank_loan) {
        const loan = currentUserData.bank_loan;
        const days = Math.floor((Date.now() - new Date(loan.created_at).getTime()) / 86400000);
        const interest = Math.floor(loan.amount * loan.loan_rate * days);
        const tr = document.createElement('tr');
        tr.className = "border-b text-purple-700 bg-purple-50/50";
        tr.innerHTML = `
            <td class="py-2 font-bold">🏛️ 央行贷款</td>
            <td class="py-2">日息 ${loan.loan_rate}，已借 ${days} 天</td>
            <td class="py-2 font-bold">${loan.amount} BB <span class="text-[9px] text-purple-500">(+${interest} 利息)</span></td>
            <td class="py-2"><span class="text-[10px] bg-purple-100 px-1 rounded">待还</span></td>
            <td class="py-2 text-right">
                <button onclick="repayBankLoan()" class="bg-purple-600 text-white text-[9px] px-2 py-0.5 rounded cursor-pointer">还款</button>
            </td>`;
        tbody.appendChild(tr);
    }

    try {
        const res = await request('/api/loan/list');
        res.data.loans.forEach(l => {
            const isB = l.borrower === currentUserData.username;
            let opt = '--';
            if (l.status === 'PENDING' && !isB) opt = `<div class="flex gap-1 justify-end"><button onclick="audit('${l.id}','APPROVE')" class="bg-emerald-500 text-white text-[9px] p-1 rounded cursor-pointer">放款</button><button onclick="audit('${l.id}','REJECT')" class="bg-slate-400 text-white text-[9px] p-1 rounded cursor-pointer">拒</button></div>`;
            if (l.status === 'APPROVED' && isB && l.lender !== '🏦BB中央银行') opt = `<button onclick="repay('${l.id}')" class="bg-indigo-600 text-white text-[9px] p-1 rounded cursor-pointer">还款</button>`;
            const tr = document.createElement('tr');
            tr.className = "border-b text-slate-500";
            tr.innerHTML = `
                <td class="py-2">${isB ? '📉 借款' : '📈 放贷'}</td>
                <td class="py-2">${isB ? l.lender : l.borrower}</td>
                <td class="py-2 font-bold text-amber-600">${l.amount} BB</td>
                <td class="py-2"><span class="text-[10px]">${l.status}</span></td>
                <td class="py-2 text-right">${opt}</td>`;
            tbody.appendChild(tr);
        });
    } catch(e) {}
}

// ---- 中央银行管理 ----
async function loadBankStatus() {
    try {
        const res = await request('/api/bank/status');
        document.getElementById('bank-balance').innerText = res.data.bankBalance;
        document.getElementById('deposit-rate').value = res.data.depositRate;
        document.getElementById('loan-rate').value = res.data.loanRate;
        document.getElementById('depositors-list').innerHTML = res.data.depositors.map(d => `<div>${d.username} (${d.trip}) - 存款 ${d.savings.amount} BB</div>`).join('');
        document.getElementById('bank-loans-list').innerHTML = res.data.bankLoans.map(l => `<div>${l.borrower} 欠 ${l.amount} BB (日息 ${l.loan_rate})</div>`).join('');
        document.getElementById('depositor-count').innerText = res.data.depositors.length;
        document.getElementById('loan-count').innerText = res.data.bankLoans.length;
    } catch(e) {}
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