// Portfolio chat widget client
(() => {
    'use strict';

    const API_ENDPOINT = '/api/chat';
    const STORAGE_KEY = 'jrrd-field-ai-history-v1';
    const MAX_MESSAGE_LENGTH = 600;
    const MAX_STORED_MESSAGES = 20;

    const WELCOME_MESSAGE =
        'Hi! I’m Jared Daniel Verana’s portfolio assistant for [jrrd.dev](https://jrrd.dev). Ask me anything about Jared’s projects, tech stack, the iFind research study, hospital IT immersion, certificates, or how to get in touch.';

    const STARTER_PROMPTS = [
        { label: 'Featured projects', prompt: 'What projects has Jared built on jrrd.dev?' },
        { label: 'Tech stack', prompt: 'What is Jared’s technical toolkit and stack?' },
        { label: 'iFind research', prompt: 'Tell me about Jared’s iFind research study and evaluation score.' },
        { label: 'Contact & resume', prompt: 'How can I contact Jared or view his resume?' }
    ];

    const CLOUD_MESSAGES = [
        'Hey! Ask me anything 👋',
        'Curious about my projects?',
        'Ask about Dalina & QuickSnap!',
        'Want to see my tech stack?',
        'Built with React, PHP & Next.js',
        'Ask about the iFind study (4.50/5)',
        'Need my resume or GitHub?',
        '80 hrs IT immersion at TMC Iloilo',
        'Looking for a web developer?',
        'Ask about BakalSnap & A1Tracker',
        'Click me to chat with jrrd ai!',
        'TESDA NC II certified in CSS!',
        'Ask me how to get in touch',
        'Hi from Iloilo, PH!'
    ];

    function playSound(eventName, opts) {
        if (window.FieldAudio && typeof window.FieldAudio.play === 'function') {
            window.FieldAudio.play(eventName, opts);
        }
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function sanitizeHref(rawUrl) {
        const trimmed = String(rawUrl || '').trim();
        if (/^(https?:\/\/|mailto:)/i.test(trimmed)) {
            return trimmed;
        }
        return '';
    }

    function formatInlineMarkdown(escapedLine) {
        // Inline code
        let html = escapedLine.replace(/`([^`]+)`/g, '<code>$1</code>');

        // Markdown links [label](url)
        html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
            const safeUrl = sanitizeHref(url);
            if (!safeUrl) return label;
            const external = /^https?:\/\//i.test(safeUrl);
            const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
            return `<a href="${safeUrl}"${attrs}>${label}</a>`;
        });

        // Bold **text**
        html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

        return html;
    }

    function renderSafeMarkdown(text) {
        const normalized = String(text || '').replace(/\r\n/g, '\n').trim();
        if (!normalized) return '';

        const lines = normalized.split('\n');
        const out = [];
        let inList = false;

        const closeList = () => {
            if (inList) {
                out.push('</ul>');
                inList = false;
            }
        };

        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) {
                closeList();
                continue;
            }

            const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
            if (bulletMatch) {
                if (!inList) {
                    out.push('<ul>');
                    inList = true;
                }
                out.push(`<li>${formatInlineMarkdown(escapeHtml(bulletMatch[1]))}</li>`);
                continue;
            }

            closeList();
            out.push(`<p>${formatInlineMarkdown(escapeHtml(line))}</p>`);
        }

        closeList();
        return out.join('');
    }

    function loadStoredHistory() {
        try {
            const raw = sessionStorage.getItem(STORAGE_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return [];
            return parsed
                .filter((m) => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string')
                .slice(-MAX_STORED_MESSAGES);
        } catch (_) {
            return [];
        }
    }

    function saveStoredHistory(messages) {
        try {
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_STORED_MESSAGES)));
        } catch (_) {
            // Ignore sessionStorage restrictions
        }
    }

    function initFieldChatbot() {
        if (document.querySelector('.field-chat-root')) return;

        let isOpen = false;
        let isLoading = false;
        let isHoveringLauncher = false;
        let cloudIndex = 0;
        let cloudSwapTimer = null;
        let cloudPopTimer = null;
        let lastFailedMessage = '';
        let history = loadStoredHistory();

        const root = document.createElement('aside');
        root.className = 'field-chat-root';
        root.setAttribute('aria-label', 'Jared Verana Portfolio AI Assistant');
        root.innerHTML = `
            <section class="field-chat-panel" id="field-chat-panel" role="dialog" aria-modal="false" aria-labelledby="field-chat-heading" aria-hidden="true">
                <header class="field-chat-header">
                    <div class="field-chat-identity">
                        <span class="field-chat-badge field-chat-badge--avatar" aria-hidden="true">
                            <img src="images/jared-chibi.webp" alt="" width="36" height="36" decoding="async">
                        </span>
                        <div class="field-chat-title-wrap">
                            <h2 class="field-chat-title" id="field-chat-heading">
                                <span class="field-chat-live-dot" aria-hidden="true"></span>
                                jrrd ai
                            </h2>
                            <p class="field-chat-subtitle">Jared Verana · Portfolio Assistant</p>
                        </div>
                    </div>
                    <div class="field-chat-header-actions">
                        <button type="button" class="field-chat-icon-btn field-chat-clear" aria-label="Clear conversation" title="Clear conversation">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true">
                                <polyline points="3 6 5 6 21 6"></polyline>
                                <path d="M8 6V4h8v2"></path>
                                <path d="M19 6l-1 14H6L5 6"></path>
                            </svg>
                        </button>
                        <button type="button" class="field-chat-icon-btn field-chat-close" aria-label="Close jrrd ai chat" title="Close (Esc)">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true">
                                <line x1="18" y1="6" x2="6" y2="18"></line>
                                <line x1="6" y1="6" x2="18" y2="18"></line>
                            </svg>
                        </button>
                    </div>
                </header>
                <div class="field-chat-messages" role="log" aria-live="polite" aria-relevant="additions" data-lenis-prevent></div>
                <form class="field-chat-form" novalidate>
                    <div class="field-chat-input-row">
                        <textarea
                            class="field-chat-input"
                            rows="1"
                            maxlength="${MAX_MESSAGE_LENGTH}"
                            placeholder="Ask about projects, stack, research..."
                            aria-label="Ask Jared's portfolio assistant"
                        ></textarea>
                        <button type="submit" class="field-chat-send" aria-label="Send message">
                            Send <span aria-hidden="true">↗</span>
                        </button>
                    </div>
                    <div class="field-chat-form-foot">
                        <span>Portfolio scope only · Enter to send</span>
                        <span class="field-chat-counter" aria-live="off">0/${MAX_MESSAGE_LENGTH}</span>
                    </div>
                </form>
            </section>
            <button
                type="button"
                class="field-chat-launcher field-chat-launcher--chibi"
                aria-expanded="false"
                aria-controls="field-chat-panel"
                aria-label="Open Jared portfolio AI assistant"
            >
                <span class="field-chat-cloud" aria-hidden="true">
                    <span class="field-chat-cloud-dot"></span>
                    <span class="field-chat-cloud-text">${CLOUD_MESSAGES[0]}</span>
                </span>
                <span class="field-chat-chibi" aria-hidden="true">
                    <span class="field-chat-chibi-rig">
                        <img class="field-chat-chibi-layer field-chat-chibi-body" src="images/jared-chibi-body.webp" alt="" width="304" height="368" decoding="async">
                        <img class="field-chat-chibi-layer field-chat-chibi-arm" src="images/jared-chibi-arm.webp" alt="" width="304" height="368" decoding="async">
                    </span>
                    <span class="field-chat-chibi-shadow"></span>
                    <span class="field-chat-chibi-close">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                    </span>
                </span>
            </button>
        `;

        document.body.appendChild(root);

        const panel = root.querySelector('.field-chat-panel');
        const launcher = root.querySelector('.field-chat-launcher');
        const cloudEl = root.querySelector('.field-chat-cloud');
        const cloudText = root.querySelector('.field-chat-cloud-text');
        const closeBtn = root.querySelector('.field-chat-close');
        const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        const clearBtn = root.querySelector('.field-chat-clear');
        const messagesEl = root.querySelector('.field-chat-messages');
        const form = root.querySelector('.field-chat-form');
        const input = root.querySelector('.field-chat-input');
        const sendBtn = root.querySelector('.field-chat-send');
        const counterEl = root.querySelector('.field-chat-counter');

        function scrollToBottom() {
            messagesEl.scrollTop = messagesEl.scrollHeight;
        }

        function resizeTextarea() {
            input.style.height = 'auto';
            input.style.height = `${Math.min(input.scrollHeight, 88)}px`;
        }

        function updateCounter() {
            const len = input.value.length;
            counterEl.textContent = `${len}/${MAX_MESSAGE_LENGTH}`;
            counterEl.classList.toggle('is-visible', len >= 400);
            counterEl.classList.toggle('is-limit', len >= MAX_MESSAGE_LENGTH - 30);
            sendBtn.disabled = isLoading || !input.value.trim();
        }

        function createMessageElement(role, text, opts = {}) {
            const isUser = role === 'user';
            const wrapper = document.createElement('div');
            wrapper.className = `field-chat-msg ${isUser ? 'field-chat-msg--user' : 'field-chat-msg--assistant'}${opts.isError ? ' field-chat-msg--error' : ''}`;

            const meta = document.createElement('div');
            meta.className = 'field-chat-msg-meta';
            const author = document.createElement('span');
            author.textContent = isUser ? 'Visitor' : 'jrrd ai';
            meta.appendChild(author);

            if (opts.guardrail) {
                const pill = document.createElement('span');
                pill.className = 'field-chat-guard-pill';
                pill.textContent = opts.guardrail === 'privacy' ? 'Privacy Guard' : 'Scope Guard';
                meta.appendChild(pill);
            }

            const bubble = document.createElement('div');
            bubble.className = 'field-chat-bubble';
            if (isUser) {
                bubble.textContent = text;
            } else {
                bubble.innerHTML = renderSafeMarkdown(text);
            }

            if (opts.retryable && lastFailedMessage) {
                const retryBtn = document.createElement('button');
                retryBtn.type = 'button';
                retryBtn.className = 'field-chat-retry-btn';
                retryBtn.textContent = 'Retry ↻';
                retryBtn.addEventListener('click', () => {
                    const toRetry = lastFailedMessage;
                    wrapper.remove();
                    sendMessage(toRetry, { isRetry: true });
                });
                bubble.appendChild(retryBtn);
            }

            wrapper.appendChild(meta);
            wrapper.appendChild(bubble);
            return wrapper;
        }

        function renderStarterChips() {
            const container = document.createElement('div');
            container.className = 'field-chat-starters';
            container.setAttribute('aria-label', 'Suggested questions');

            STARTER_PROMPTS.forEach((item) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'field-chat-chip';
                btn.textContent = item.label;
                btn.addEventListener('click', () => {
                    playSound('click');
                    sendMessage(item.prompt);
                });
                container.appendChild(btn);
            });

            return container;
        }

        function renderThread() {
            messagesEl.innerHTML = '';
            messagesEl.appendChild(createMessageElement('model', WELCOME_MESSAGE));

            if (history.length === 0) {
                messagesEl.appendChild(renderStarterChips());
            } else {
                history.forEach((msg) => {
                    messagesEl.appendChild(createMessageElement(msg.role, msg.text, { guardrail: msg.guardrail }));
                });
            }

            scrollToBottom();
        }

        function createTypingIndicator() {
            const wrapper = document.createElement('div');
            wrapper.className = 'field-chat-msg field-chat-msg--assistant';
            wrapper.setAttribute('data-typing', 'true');
            wrapper.innerHTML = `
                <div class="field-chat-msg-meta"><span>jrrd ai</span></div>
                <div class="field-chat-bubble">
                    <span class="field-chat-typing">
                        <span>Thinking</span>
                        <span class="field-chat-dots" aria-hidden="true"><i></i><i></i><i></i></span>
                    </span>
                </div>
            `;
            return wrapper;
        }

        async function sendMessage(rawText, opts = {}) {
            const text = String(rawText || '').trim();
            if (!text || isLoading) return;

            if (text.length > MAX_MESSAGE_LENGTH) {
                messagesEl.appendChild(
                    createMessageElement('model', `Please keep questions under ${MAX_MESSAGE_LENGTH} characters.`, { isError: true })
                );
                scrollToBottom();
                return;
            }

            // Remove starter chips once conversation begins
            const starters = messagesEl.querySelector('.field-chat-starters');
            if (starters) starters.remove();

            // Snapshot prior history before appending the new user turn
            const requestHistory = history.slice(-8).map((m) => ({ role: m.role, text: m.text }));

            if (!opts.isRetry) {
                history.push({ role: 'user', text });
                saveStoredHistory(history);
                messagesEl.appendChild(createMessageElement('user', text));
            }

            input.value = '';
            resizeTextarea();
            isLoading = true;
            lastFailedMessage = '';
            updateCounter();

            const typingNode = createTypingIndicator();
            messagesEl.appendChild(typingNode);
            scrollToBottom();
            playSound('navTick');

            try {
                const res = await fetch(API_ENDPOINT, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        message: text,
                        history: requestHistory
                    })
                });

                const data = await res.json().catch(() => ({}));
                typingNode.remove();

                if (!res.ok || !data.reply) {
                    const errMsg = data.error || 'Unable to get a response right now. Please try again.';
                    lastFailedMessage = text;
                    messagesEl.appendChild(
                        createMessageElement('model', errMsg, { isError: true, retryable: res.status !== 400 })
                    );
                    scrollToBottom();
                    return;
                }

                const replyItem = {
                    role: 'model',
                    text: data.reply,
                    guardrail: data.guardrail || null
                };
                history.push(replyItem);
                saveStoredHistory(history);
                messagesEl.appendChild(createMessageElement('model', replyItem.text, { guardrail: replyItem.guardrail }));
                scrollToBottom();
                playSound('success');
            } catch (_) {
                typingNode.remove();
                lastFailedMessage = text;
                messagesEl.appendChild(
                    createMessageElement(
                        'model',
                        'Connection error reaching `/api/chat`. Make sure the server is running or try again shortly.',
                        { isError: true, retryable: true }
                    )
                );
                scrollToBottom();
            } finally {
                isLoading = false;
                updateCounter();
                if (isOpen) {
                    input.focus();
                }
            }
        }

        function setOpen(nextOpen, opts = {}) {
            if (isOpen === nextOpen) return;
            isOpen = nextOpen;
            root.classList.toggle('is-open', isOpen);
            panel.setAttribute('aria-hidden', String(!isOpen));
            launcher.setAttribute('aria-expanded', String(isOpen));
            launcher.setAttribute('aria-label', isOpen ? 'Close Jared portfolio AI assistant' : 'Open Jared portfolio AI assistant');
            if (cloudText && !isOpen) {
                cloudText.textContent = CLOUD_MESSAGES[cloudIndex];
            }

            if (isOpen) {
                if (!opts.silent) playSound('modalOpen');
                scrollToBottom();
                setTimeout(() => input.focus(), 80);
            } else {
                if (!opts.silent) playSound('modalClose');
                if (opts.restoreFocus) launcher.focus();
            }
        }

        function clearConversation() {
            if (isLoading) return;
            history = [];
            lastFailedMessage = '';
            saveStoredHistory(history);
            renderThread();
            playSound('filter', { step: 0 });
            input.focus();
        }

        function cycleCloudMessage() {
            if (!cloudEl || !cloudText || isOpen || isHoveringLauncher || document.hidden || reducedMotionQuery.matches) {
                return;
            }
            cloudText.classList.add('is-swapping');
            clearTimeout(cloudSwapTimer);
            cloudSwapTimer = setTimeout(() => {
                cloudIndex = (cloudIndex + 1) % CLOUD_MESSAGES.length;
                cloudText.textContent = CLOUD_MESSAGES[cloudIndex];
                cloudText.classList.remove('is-swapping');
                cloudEl.classList.remove('is-popping');
                void cloudEl.offsetWidth;
                cloudEl.classList.add('is-popping');
                clearTimeout(cloudPopTimer);
                cloudPopTimer = setTimeout(() => cloudEl.classList.remove('is-popping'), 320);
            }, 180);
        }

        launcher.addEventListener('pointerenter', () => { isHoveringLauncher = true; }, { passive: true });
        launcher.addEventListener('pointerleave', () => { isHoveringLauncher = false; }, { passive: true });
        launcher.addEventListener('focusin', () => { isHoveringLauncher = true; });
        launcher.addEventListener('focusout', () => { isHoveringLauncher = false; });

        window.setInterval(cycleCloudMessage, 3600);

        launcher.addEventListener('click', () => setOpen(!isOpen, { restoreFocus: false }));
        closeBtn.addEventListener('click', () => setOpen(false, { restoreFocus: true }));
        clearBtn.addEventListener('click', clearConversation);

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            sendMessage(input.value);
        });

        input.addEventListener('input', () => {
            resizeTextarea();
            updateCounter();
        });

        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input.value);
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && isOpen) {
                e.stopPropagation();
                setOpen(false, { restoreFocus: true });
            }
        });

        // Public API for command palette
        window.FieldChatbot = {
            open: () => setOpen(true),
            close: () => setOpen(false, { restoreFocus: true }),
            toggle: () => setOpen(!isOpen),
            ask: (question) => {
                setOpen(true);
                if (question) sendMessage(question);
            }
        };

        renderThread();
        updateCounter();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initFieldChatbot);
    } else {
        initFieldChatbot();
    }
})();
