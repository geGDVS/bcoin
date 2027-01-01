// ==================== 公共布局：主题切换、侧边栏折叠与移动端抽屉 ====================
(() => {
    const THEME_KEY = 'bbcoin_theme';
    const SIDEBAR_KEY = 'bbcoin_sidebar_collapsed';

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

    function initLayout({ syncNavFromToken = false } = {}) {
        applyTheme(localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark');

        const themeToggle = document.getElementById('sidebar-theme-toggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', () => {
                const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
                applyTheme(theme);
                localStorage.setItem(THEME_KEY, theme);
            });
        }

        const collapseButton = document.getElementById('sidebar-collapse');
        if (collapseButton) {
            const collapsed = localStorage.getItem(SIDEBAR_KEY) === 'true';
            document.body.classList.toggle('sidebar-collapsed', collapsed);
            collapseButton.setAttribute('aria-expanded', String(!collapsed));
            collapseButton.setAttribute('aria-label', collapsed ? '展开侧边栏' : '收起侧边栏');
            collapseButton.addEventListener('click', () => {
                const isCollapsed = document.body.classList.toggle('sidebar-collapsed');
                collapseButton.setAttribute('aria-expanded', String(!isCollapsed));
                collapseButton.setAttribute('aria-label', isCollapsed ? '展开侧边栏' : '收起侧边栏');
                localStorage.setItem(SIDEBAR_KEY, String(isCollapsed));
            });
        }

        const mobileToggle = document.getElementById('sidebar-toggle');
        const overlay = document.getElementById('sidebar-overlay');
        const closeSidebar = () => {
            document.body.classList.remove('sidebar-open');
            if (mobileToggle) mobileToggle.setAttribute('aria-expanded', 'false');
            if (overlay) overlay.hidden = true;
        };
        if (mobileToggle && overlay) {
            mobileToggle.addEventListener('click', () => {
                const isOpen = document.body.classList.toggle('sidebar-open');
                mobileToggle.setAttribute('aria-expanded', String(isOpen));
                overlay.hidden = !isOpen;
            });
            overlay.addEventListener('click', closeSidebar);
        }
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape') closeSidebar();
        });

        if (syncNavFromToken) {
            const hasToken = Boolean(localStorage.getItem('user_token'));
            const isBank = hasToken && localStorage.getItem('bbcoin_is_bank') === 'true';
            document.querySelectorAll('[data-guest-only]').forEach(link => link.classList.toggle('hidden', hasToken));
            document.querySelectorAll('[data-user-only]').forEach(link => link.classList.toggle('hidden', !hasToken || isBank));
            document.querySelectorAll('[data-bank-only]').forEach(link => link.classList.toggle('hidden', !isBank));
            document.querySelectorAll('[data-authed-only]').forEach(link => link.classList.toggle('hidden', !hasToken));
            const financeLabel = document.querySelector('[data-sidebar-group="finance"]');
            if (financeLabel) financeLabel.hidden = !hasToken;
        }

        return { closeSidebar };
    }

    window.BBCoinLayout = { applyTheme, initLayout };

    if (document.body?.dataset?.autoInitLayout === 'true') {
        initLayout({ syncNavFromToken: true });
    }
})();
