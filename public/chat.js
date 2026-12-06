document.addEventListener('DOMContentLoaded', () => {
    const MAX_DOM_MESSAGES = 200;
    const ADMIN_USERNAME = 'admin';

    const socket = io();
    const field = document.getElementById('field');
    const sendButton = document.getElementById('send');
    const content = document.getElementById('content');
    const nameInput = document.getElementById('name');
    const adminPasswordWrap = document.getElementById('admin-password-wrap');
    const adminPasswordInput = document.getElementById('admin-password');
    const adminVerifiedNote = document.getElementById('admin-verified-note');
    const statusBadge = document.getElementById('connection-status');
    const errorBanner = document.getElementById('error-banner');

    let errorTimer = null;
    let isAdminAuthenticated = false;

    function isAdminName(value) {
        return value.trim().toLowerCase() === ADMIN_USERNAME;
    }

    function updateAdminUI() {
        const usingAdminName = isAdminName(nameInput.value);
        adminPasswordWrap.hidden = !usingAdminName || isAdminAuthenticated;
        adminVerifiedNote.hidden = !usingAdminName || !isAdminAuthenticated;
        if (!usingAdminName) {
            adminPasswordInput.value = '';
        }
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
        }, 4000);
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
        statusBadge.className = `status-badge ${state}`;
        statusBadge.textContent = label;
        sendButton.disabled = state !== 'connected';
    }

    // Restore saved username safely (never auto-restore admin username)
    try {
        const savedUsername = localStorage.getItem('chatUsername');
        if (savedUsername && !isAdminName(savedUsername)) {
            nameInput.value = savedUsername.trim();
        }
    } catch (_) {
        // Ignore storage errors (e.g., private browsing restrictions)
    }

    // Append a single message safely using textContent (no innerHTML / XSS-safe)
    function appendMessage(data) {
        if (!data || typeof data !== 'object' || typeof data.message !== 'string') {
            console.warn('Ignored malformed message payload:', data);
            return;
        }

        const isSystem = data.type === 'system';
        const isCurrentUser = !isSystem && Boolean(data.senderId) && data.senderId === socket.id;

        const messageEl = document.createElement('div');
        if (isSystem) {
            messageEl.className = 'message server-message';
        } else if (isCurrentUser) {
            messageEl.className = 'message user-message';
        } else {
            messageEl.className = 'message other-message';
        }

        if (!isSystem) {
            const headerEl = document.createElement('div');
            headerEl.className = 'message-header';
            headerEl.textContent =
                typeof data.username === 'string' && data.username.trim()
                    ? data.username.trim()
                    : 'Unknown';
            messageEl.appendChild(headerEl);
        }

        const textEl = document.createElement('div');
        textEl.className = 'message-text';
        textEl.textContent = data.message;
        messageEl.appendChild(textEl);

        content.appendChild(messageEl);

        // Cap rendered DOM nodes to avoid unbounded memory growth
        while (content.children.length > MAX_DOM_MESSAGES) {
            content.removeChild(content.firstChild);
        }

        content.scrollTop = content.scrollHeight;
    }

    // Socket lifecycle & message listeners
    socket.on('connect', () => {
        isAdminAuthenticated = false;
        updateAdminUI();
        setConnectionStatus('connected', 'Connected');
        clearError();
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

    socket.on('message', (data) => {
        appendMessage(data);
    });

    socket.on('admin_authenticated', () => {
        isAdminAuthenticated = true;
        adminPasswordInput.value = '';
        field.value = '';
        updateAdminUI();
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
            } catch (_) {
                // Ignore storage errors
            }
        }

        socket.emit('send', payload);
        if (!usingAdminName || isAdminAuthenticated) {
            field.value = '';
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
    });
    adminPasswordInput.addEventListener('input', clearError);
    field.addEventListener('input', clearError);

    updateAdminUI();

    if (nameInput.value.trim() !== '') {
        field.focus();
    } else {
        nameInput.focus();
    }
});
