document.addEventListener('DOMContentLoaded', () => {
    const MAX_DOM_MESSAGES = 200;
    const MAX_MESSAGE_LENGTH = 1000;
    const GROUP_WINDOW_MS = 2 * 60 * 1000;
    const ADMIN_USERNAME = 'admin';

    const socket = io();
    const field = document.getElementById('field');
    const sendButton = document.getElementById('send');
    const messagesScroll = document.getElementById('messages-scroll');
    const content = document.getElementById('content');
    const nameInput = document.getElementById('name');
    const adminPasswordWrap = document.getElementById('admin-password-wrap');
    const adminPasswordInput = document.getElementById('admin-password');
    const adminVerifiedNote = document.getElementById('admin-verified-note');
    const statusDot = document.getElementById('connection-dot');
    const statusText = document.getElementById('connection-status');
    const sidebarStatusDot = document.getElementById('sidebar-status-dot');
    const sidebarStatusText = document.getElementById('sidebar-status-text');
    const sidebarOnlineCount = document.getElementById('sidebar-online-count');
    const onlineList = document.getElementById('online-list');
    const userCountSep = document.getElementById('user-count-sep');
    const userCountEl = document.getElementById('user-count');
    const errorBanner = document.getElementById('error-banner');
    const charCountEl = document.getElementById('char-count');
    const scrollBottomBtn = document.getElementById('scroll-bottom');
    const scrollBottomLabel = document.getElementById('scroll-bottom-label');
    const themeToggle = document.getElementById('theme-toggle');
    const copyLinkBtn = document.getElementById('copy-link-btn');
    const copyLinkLabel = document.getElementById('copy-link-label');
    const soundToggleBtn = document.getElementById('sound-toggle-btn');
    const soundStateEl = document.getElementById('sound-state');
    const clearChatBtn = document.getElementById('clear-chat-btn');

    let errorTimer = null;
    let copyTimer = null;
    let nameSyncTimer = null;
    let isAdminAuthenticated = false;
    let isConnected = false;
    let lastSenderMeta = null;
    let unreadWhileScrolled = 0;
    let soundEnabled = false;
    let audioCtx = null;

    // Theme management (follows OS preference unless user toggles)
    function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
    }

    function initTheme() {
        let savedTheme = null;
        try {
            savedTheme = localStorage.getItem('chatTheme');
        } catch (_) {}

        if (savedTheme === 'light' || savedTheme === 'dark') {
            applyTheme(savedTheme);
        } else {
            const prefersDark =
                window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
            applyTheme(prefersDark ? 'dark' : 'light');
        }
    }

    initTheme();

    themeToggle.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme');
        const next = current === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        try {
            localStorage.setItem('chatTheme', next);
        } catch (_) {}
    });

    // Subtle Web Audio chime for incoming messages when enabled
    function updateSoundUI() {
        soundToggleBtn.setAttribute('aria-pressed', String(soundEnabled));
        soundStateEl.textContent = soundEnabled ? 'On' : 'Off';
    }

    try {
        soundEnabled = localStorage.getItem('chatSound') === 'on';
    } catch (_) {}
    updateSoundUI();

    function playChime() {
        if (!soundEnabled) return;
        try {
            const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextCtor) return;
            if (!audioCtx) audioCtx = new AudioContextCtor();
            if (audioCtx.state === 'suspended') audioCtx.resume();

            const now = audioCtx.currentTime;
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(740, now);
            osc.frequency.exponentialRampToValueAtTime(560, now + 0.08);

            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.035, now + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(now);
            osc.stop(now + 0.12);
        } catch (_) {
            // Ignore audio restrictions
        }
    }

    soundToggleBtn.addEventListener('click', () => {
        soundEnabled = !soundEnabled;
        updateSoundUI();
        try {
            localStorage.setItem('chatSound', soundEnabled ? 'on' : 'off');
        } catch (_) {}
        if (soundEnabled) playChime();
    });

    // Copy room link
    copyLinkBtn.addEventListener('click', async () => {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(window.location.href);
            } else {
                const temp = document.createElement('input');
                temp.value = window.location.href;
                document.body.appendChild(temp);
                temp.select();
                document.execCommand('copy');
                document.body.removeChild(temp);
            }
            copyLinkLabel.textContent = 'Copied link';
            if (copyTimer) clearTimeout(copyTimer);
            copyTimer = setTimeout(() => {
                copyLinkLabel.textContent = 'Copy room link';
            }, 2000);
        } catch (_) {
            showError('Could not copy room link.');
        }
    });

    // Clear local chat view
    clearChatBtn.addEventListener('click', () => {
        content.textContent = '';
        lastSenderMeta = null;
        unreadWhileScrolled = 0;
        scrollBottomBtn.hidden = true;
    });

    function isAdminName(value) {
        return value.trim().toLowerCase() === ADMIN_USERNAME;
    }

    function updateSendState() {
        const hasMessage = field.value.trim().length > 0;
        sendButton.disabled = !isConnected || !hasMessage;
    }

    function updateCharCount() {
        const len = field.value.length;
        if (len >= 800) {
            charCountEl.textContent = `${len}/${MAX_MESSAGE_LENGTH}`;
            charCountEl.classList.toggle('near-limit', len >= 950);
            charCountEl.hidden = false;
        } else {
            charCountEl.hidden = true;
        }
    }

    function updateAdminUI() {
        const usingAdminName = isAdminName(nameInput.value);
        adminPasswordWrap.hidden = !usingAdminName || isAdminAuthenticated;
        adminVerifiedNote.hidden = !usingAdminName || !isAdminAuthenticated;
        if (!usingAdminName) {
            adminPasswordInput.value = '';
        }
        field.placeholder = usingAdminName
            ? 'Write a server announcement...'
            : 'Write a message...';
    }

    function showError(msg) {
        errorBanner.textContent = msg;
        errorBanner.hidden = false;
        if (errorTimer) {
            clearTimeout(errorTimer);
        }
        errorTimer = setTimeout(() => {
            errorBanner.hidden = true;
            errorBanner.textContent = '';
        }, 4500);
    }

    function clearError() {
        if (errorTimer) {
            clearTimeout(errorTimer);
            errorTimer = null;
        }
        errorBanner.hidden = true;
        errorBanner.textContent = '';
    }

    function setConnectionStatus(state, label) {
        isConnected = state === 'connected';
        statusDot.className = `status-dot ${state}`;
        statusText.textContent = label;
        sidebarStatusDot.className = `status-dot ${state}`;
        sidebarStatusText.textContent = label;

        if (!isConnected) {
            userCountSep.hidden = true;
            userCountEl.hidden = true;
            sidebarOnlineCount.textContent = '0';
            onlineList.textContent = '';
        }
        updateSendState();
    }

    function getInitials(name) {
        if (!name) return '?';
        const parts = name.trim().split(/\s+/).filter(Boolean);
        if (parts.length === 1) return parts[0].slice(0, 2);
        return parts[0][0] + parts[1][0];
    }

    function renderPresence(users) {
        if (!Array.isArray(users)) return;

        sidebarOnlineCount.textContent = String(users.length);
        userCountEl.textContent = `${users.length} online`;
        userCountSep.hidden = false;
        userCountEl.hidden = false;

        // Sort: self first, then admins, then named users alphabetically, then guests
        const sorted = [...users].sort((a, b) => {
            const aSelf = a.id === socket.id ? 0 : 1;
            const bSelf = b.id === socket.id ? 0 : 1;
            if (aSelf !== bSelf) return aSelf - bSelf;

            if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;

            const aNamed = a.username ? 0 : 1;
            const bNamed = b.username ? 0 : 1;
            if (aNamed !== bNamed) return aNamed - bNamed;

            return (a.username || '').localeCompare(b.username || '');
        });

        const fragment = document.createDocumentFragment();
        for (const user of sorted) {
            const li = document.createElement('li');
            const isSelf = user.id === socket.id;
            li.className = `online-item${isSelf ? ' is-self' : ''}`;

            const avatar = document.createElement('span');
            avatar.className = 'online-avatar';
            avatar.textContent = getInitials(user.username);
            avatar.setAttribute('aria-hidden', 'true');

            const nameEl = document.createElement('span');
            nameEl.className = `online-name${user.username ? '' : ' is-guest'}`;
            nameEl.textContent = user.username || 'Guest';

            li.appendChild(avatar);
            li.appendChild(nameEl);

            if (user.isAdmin) {
                const adminTag = document.createElement('span');
                adminTag.className = 'online-tag admin-tag';
                adminTag.textContent = 'Admin';
                li.appendChild(adminTag);
            } else if (isSelf) {
                const selfTag = document.createElement('span');
                selfTag.className = 'online-tag';
                selfTag.textContent = 'you';
                li.appendChild(selfTag);
            }

            fragment.appendChild(li);
        }

        onlineList.textContent = '';
        onlineList.appendChild(fragment);
    }

    function syncUsernamePresence() {
        if (!socket.connected) return;
        const val = nameInput.value.trim();
        if (isAdminName(val) && !isAdminAuthenticated) return;
        socket.emit('set_username', val);
    }

    function formatTime(ts) {
        const date = typeof ts === 'number' ? new Date(ts) : new Date();
        return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }

    function isNearBottom() {
        const distance =
            messagesScroll.scrollHeight - messagesScroll.scrollTop - messagesScroll.clientHeight;
        return distance < 80;
    }

    function scrollToBottom(instant = false) {
        if (instant) {
            messagesScroll.scrollTop = messagesScroll.scrollHeight;
        } else {
            messagesScroll.scrollTo({ top: messagesScroll.scrollHeight, behavior: 'smooth' });
        }
        unreadWhileScrolled = 0;
        scrollBottomBtn.hidden = true;
    }

    messagesScroll.addEventListener('scroll', () => {
        if (isNearBottom()) {
            unreadWhileScrolled = 0;
            scrollBottomBtn.hidden = true;
        }
    });

    scrollBottomBtn.addEventListener('click', () => {
        scrollToBottom(false);
    });

    // Restore saved username safely (never auto-restore admin username)
    try {
        const savedUsername = localStorage.getItem('chatUsername');
        if (savedUsername && !isAdminName(savedUsername)) {
            nameInput.value = savedUsername.trim();
        }
    } catch (_) {}

    // Append a single message safely using textContent (no innerHTML / XSS-safe)
    function appendMessage(data) {
        if (!data || typeof data !== 'object' || typeof data.message !== 'string') {
            console.warn('Ignored malformed message payload:', data);
            return;
        }

        const shouldStickBottom = isNearBottom();
        const isSystem = data.type === 'system';
        const timestamp = typeof data.timestamp === 'number' ? data.timestamp : Date.now();
        const row = document.createElement('div');

        if (isSystem) {
            lastSenderMeta = null;

            if (data.kind === 'announcement') {
                row.className = 'message-row announcement-row';

                const card = document.createElement('div');
                card.className = 'system-announcement';

                const header = document.createElement('div');
                header.className = 'announcement-header';

                const label = document.createElement('span');
                label.className = 'announcement-label';
                label.textContent = 'Announcement';

                const timeEl = document.createElement('time');
                timeEl.className = 'message-time';
                timeEl.textContent = formatTime(timestamp);

                header.appendChild(label);
                header.appendChild(timeEl);

                const body = document.createElement('div');
                body.className = 'announcement-text';
                body.textContent = data.message;

                card.appendChild(header);
                card.appendChild(body);
                row.appendChild(card);
            } else {
                row.className = 'message-row notice-row';

                const pill = document.createElement('div');
                pill.className = 'system-notice';
                pill.textContent = data.message;
                row.appendChild(pill);
            }
        } else {
            const isCurrentUser = Boolean(data.senderId) && data.senderId === socket.id;
            const authorName =
                typeof data.username === 'string' && data.username.trim()
                    ? data.username.trim()
                    : 'Unknown';

            const isGrouped =
                lastSenderMeta !== null &&
                lastSenderMeta.senderId === data.senderId &&
                lastSenderMeta.username === authorName &&
                timestamp - lastSenderMeta.timestamp < GROUP_WINDOW_MS;

            row.className = `message-row ${isCurrentUser ? 'user-row' : 'other-row'}${
                isGrouped ? ' grouped' : ''
            }`;

            if (!isGrouped) {
                const meta = document.createElement('div');
                meta.className = 'message-meta';

                if (!isCurrentUser) {
                    const authorEl = document.createElement('span');
                    authorEl.className = 'message-author';
                    authorEl.textContent = authorName;
                    meta.appendChild(authorEl);
                }

                const timeEl = document.createElement('time');
                timeEl.className = 'message-time';
                timeEl.textContent = formatTime(timestamp);
                meta.appendChild(timeEl);

                row.appendChild(meta);
            }

            const bubble = document.createElement('div');
            bubble.className = 'message-bubble';
            bubble.textContent = data.message;
            row.appendChild(bubble);

            lastSenderMeta = {
                senderId: data.senderId || null,
                username: authorName,
                timestamp,
            };

            if (!isCurrentUser) {
                playChime();
            }
        }

        content.appendChild(row);

        // Cap rendered DOM nodes to avoid unbounded memory growth
        while (content.children.length > MAX_DOM_MESSAGES) {
            content.removeChild(content.firstChild);
        }

        const isOwnNewMessage = !isSystem && Boolean(data.senderId) && data.senderId === socket.id;
        if (shouldStickBottom || isOwnNewMessage) {
            scrollToBottom(true);
        } else {
            unreadWhileScrolled += 1;
            scrollBottomLabel.textContent =
                unreadWhileScrolled === 1
                    ? '1 new message'
                    : `${unreadWhileScrolled} new messages`;
            scrollBottomBtn.hidden = false;
        }
    }

    // Socket lifecycle & message listeners
    socket.on('connect', () => {
        isAdminAuthenticated = false;
        updateAdminUI();
        setConnectionStatus('connected', 'Connected');
        clearError();
        syncUsernamePresence();
    });

    socket.on('disconnect', () => {
        isAdminAuthenticated = false;
        updateAdminUI();
        setConnectionStatus('disconnected', 'Disconnected');
        showError('Disconnected from server. Attempting to reconnect...');
    });

    socket.on('connect_error', () => {
        setConnectionStatus('connecting', 'Reconnecting...');
    });

    socket.on('user_count', (count) => {
        if (typeof count === 'number' && count >= 0) {
            userCountEl.textContent = `${count} online`;
            userCountSep.hidden = false;
            userCountEl.hidden = false;
            sidebarOnlineCount.textContent = String(count);
        }
    });

    socket.on('presence', (users) => {
        renderPresence(users);
    });

    socket.on('message', (data) => {
        appendMessage(data);
    });

    socket.on('admin_authenticated', () => {
        isAdminAuthenticated = true;
        adminPasswordInput.value = '';
        field.value = '';
        updateAdminUI();
        updateCharCount();
        updateSendState();
        clearError();
        field.focus();
    });

    socket.on('admin_auth_required', (err) => {
        isAdminAuthenticated = false;
        updateAdminUI();
        showError((err && err.message) || 'Enter the admin password to send as admin.');
        adminPasswordInput.focus();
    });

    socket.on('admin_auth_failed', (err) => {
        isAdminAuthenticated = false;
        adminPasswordInput.value = '';
        updateAdminUI();
        showError((err && err.message) || 'Incorrect admin password.');
        adminPasswordInput.focus();
    });

    socket.on('chat_error', (err) => {
        if (err && typeof err.message === 'string') {
            showError(err.message);
        }
    });

    function sendMessage() {
        if (!socket.connected) {
            showError('Not connected to the server. Please wait...');
            return;
        }

        const username = nameInput.value.trim();
        if (!username) {
            showError('Please enter your name before sending a message.');
            nameInput.focus();
            return;
        }

        const text = field.value.trim();
        if (!text) {
            field.focus();
            return;
        }

        const usingAdminName = isAdminName(username);
        const payload = { message: text, username };

        if (usingAdminName && !isAdminAuthenticated) {
            const password = adminPasswordInput.value;
            if (!password) {
                updateAdminUI();
                showError('Please enter the admin password to send as admin.');
                adminPasswordInput.focus();
                return;
            }
            payload.adminPassword = password;
        }

        clearError();
        nameInput.value = username;
        if (!usingAdminName) {
            try {
                localStorage.setItem('chatUsername', username);
            } catch (_) {}
        }

        socket.emit('send', payload);
        if (!usingAdminName || isAdminAuthenticated) {
            field.value = '';
            updateCharCount();
            updateSendState();
            field.focus();
        }
    }

    sendButton.addEventListener('click', sendMessage);

    field.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            sendMessage();
        }
    });

    adminPasswordInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            if (field.value.trim()) {
                sendMessage();
            } else {
                field.focus();
            }
        }
    });

    nameInput.addEventListener('input', () => {
        clearError();
        updateAdminUI();
        if (nameSyncTimer) clearTimeout(nameSyncTimer);
        nameSyncTimer = setTimeout(syncUsernamePresence, 300);
    });

    adminPasswordInput.addEventListener('input', clearError);

    field.addEventListener('input', () => {
        clearError();
        updateCharCount();
        updateSendState();
    });

    updateAdminUI();
    updateCharCount();
    updateSendState();

    if (nameInput.value.trim() !== '') {
        field.focus();
    } else {
        nameInput.focus();
    }
});
