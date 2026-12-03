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
        { text: 'Hey! Ask me anything 👋', mood: 'wave' },
        { text: 'Curious about my projects?', mood: 'peek-look' },
        { text: 'Ask about Dalina & QuickSnap!', mood: 'cool-glint' },
        { text: 'Want to see my tech stack?', mood: 'hop' },
        { text: 'Need my resume or GitHub?', mood: 'wave' },
        { text: 'Looking for a web developer?', mood: 'groove' },
        { text: 'Ask about BakalSnap & A1Tracker', mood: 'peek-look' },
        { text: 'Click me to chat with jrrd ai!', mood: 'wave' },
        { text: 'Ask me how to get in touch', mood: 'hop' },
        { text: 'Hi from Iloilo, PH!', mood: 'cool-glint' }
    ];

    const SECTION_QUIPS = {
        projects: { text: 'Built 9 projects — ask about any!', mood: 'peek-look' },
        skills: { text: 'Full-stack JS, PHP, React & SQL!', mood: 'hop' },
        experience: { text: '80 hrs IT immersion at TMC Iloilo', mood: 'cool-glint' },
        research: { text: 'iFind scored 4.50/5 ISO 25010!', mood: 'peek-look' },
        training: { text: 'TESDA NC II & 10+ trainings!', mood: 'hop' },
        contact: { text: 'Say hi or ask me directly here 👋', mood: 'wave' }
    };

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
        let emoteTimer = null;
        let lastSectionId = '';
        let lastSectionQuipAt = 0;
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
                    <span class="field-chat-cloud-text">${CLOUD_MESSAGES[0].text}</span>
                </span>
                <span class="field-chat-chibi" data-chibi-state="wave" aria-hidden="true">
                    <span class="field-chat-chibi-rig">
                        <span class="field-chat-chibi-torso-wrap">
                            <img class="field-chat-chibi-layer field-chat-chibi-torso" src="images/jared-chibi-torso.webp" alt="" width="304" height="368" decoding="async">
                            <img class="field-chat-chibi-layer field-chat-chibi-arm" src="images/jared-chibi-arm.webp" alt="" width="304" height="368" decoding="async">
                        </span>
                        <span class="field-chat-chibi-head-wrap">
                            <span class="field-chat-chibi-head">
                                <img class="field-chat-chibi-layer" src="images/jared-chibi-head.webp" alt="" width="304" height="368" decoding="async">
                                <span class="field-chat-chibi-glint"></span>
                            </span>
                        </span>
                    </span>
                    <span class="field-chat-chibi-fx">
                        <span class="field-chat-fx-sparkle field-chat-fx-sparkle--a">✦</span>
                        <span class="field-chat-fx-sparkle field-chat-fx-sparkle--b">✦</span>
                        <span class="field-chat-fx-note">♪</span>
                        <span class="field-chat-fx-think"><i></i><i></i><i></i></span>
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
        const chibiEl = root.querySelector('.field-chat-chibi');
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
            triggerEmote('thinking', 60000);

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
                    triggerEmote('peek-look', 1500);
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
                triggerEmote('celebrate', 1600);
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
                triggerEmote('peek-look', 1500);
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
                cloudText.textContent = CLOUD_MESSAGES[cloudIndex].text;
            }

            if (isOpen) {
                if (!opts.silent) playSound('modalOpen');
                triggerEmote(isLoading ? 'thinking' : 'celebrate', 1300);
                scrollToBottom();
                setTimeout(() => input.focus(), 80);
            } else {
                if (!opts.silent) playSound('modalClose');
                triggerEmote('wave', 1600);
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

        function triggerEmote(mood, durationMs = 2400) {
            if (!chibiEl || reducedMotionQuery.matches) return;
            const nextMood = isLoading && mood !== 'thinking' ? 'thinking' : (mood || 'idle');
            chibiEl.dataset.chibiState = nextMood;
            clearTimeout(emoteTimer);
            if (nextMood !== 'idle' && durationMs > 0) {
                emoteTimer = setTimeout(() => {
                    if (!isLoading) {
                        chibiEl.dataset.chibiState = 'idle';
                    }
                }, durationMs);
            }
        }

        function showCloudMessage(text, mood) {
            if (!cloudEl || !cloudText) return;
            cloudText.classList.add('is-swapping');
            clearTimeout(cloudSwapTimer);
            cloudSwapTimer = setTimeout(() => {
                cloudText.textContent = text;
                cloudText.classList.remove('is-swapping');
                cloudEl.classList.remove('is-popping');
                void cloudEl.offsetWidth;
                cloudEl.classList.add('is-popping');
                clearTimeout(cloudPopTimer);
                cloudPopTimer = setTimeout(() => cloudEl.classList.remove('is-popping'), 320);
                if (mood) triggerEmote(mood, 2500);
            }, 180);
        }

        function cycleCloudMessage() {
            if (!cloudEl || !cloudText || isOpen || isHoveringLauncher || document.hidden || reducedMotionQuery.matches) {
                return;
            }
            cloudIndex = (cloudIndex + 1) % CLOUD_MESSAGES.length;
            const next = CLOUD_MESSAGES[cloudIndex];
            showCloudMessage(next.text, next.mood);
        }

        // Subtle section-aware peek/hop & occasional quip
        if (typeof IntersectionObserver === 'function') {
            const sectionIds = Object.keys(SECTION_QUIPS);
            let observerReady = false;
            setTimeout(() => { observerReady = true; }, 900);

            const secObs = new IntersectionObserver((entries) => {
                if (!observerReady || isOpen || isLoading || document.hidden || reducedMotionQuery.matches) return;
                for (let i = 0; i < entries.length; i++) {
                    const entry = entries[i];
                    if (!entry.isIntersecting) continue;
                    const id = entry.target.id;
                    if (!id || id === lastSectionId) continue;
                    lastSectionId = id;
                    const quip = SECTION_QUIPS[id];
                    if (!quip) continue;
                    const now = performance.now();
                    if (now - lastSectionQuipAt > 4800) {
                        lastSectionQuipAt = now;
                        showCloudMessage(quip.text, quip.mood);
                    } else {
                        triggerEmote(quip.mood, 1600);
                    }
                    break;
                }
            }, { threshold: 0.35 });

            sectionIds.forEach((id) => {
                const sec = document.getElementById(id);
                if (sec) secObs.observe(sec);
            });
        }

        // Live cursor look-at on desktop fine pointers
        if (chibiEl && window.matchMedia('(pointer: fine)').matches) {
            let targetLookX = 0;
            let targetLookY = 0;
            let targetLookRot = 0;
            let curLookX = 0;
            let curLookY = 0;
            let curLookRot = 0;
            let lookRafId = 0;

            function stepLookAt() {
                lookRafId = 0;
                if (document.hidden || reducedMotionQuery.matches) return;
                curLookX += (targetLookX - curLookX) * 0.14;
                curLookY += (targetLookY - curLookY) * 0.14;
                curLookRot += (targetLookRot - curLookRot) * 0.14;

                chibiEl.style.setProperty('--look-x', `${curLookX.toFixed(2)}px`);
                chibiEl.style.setProperty('--look-y', `${curLookY.toFixed(2)}px`);
                chibiEl.style.setProperty('--look-rot', `${curLookRot.toFixed(2)}deg`);

                if (
                    Math.abs(targetLookX - curLookX) > 0.02 ||
                    Math.abs(targetLookY - curLookY) > 0.02 ||
                    Math.abs(targetLookRot - curLookRot) > 0.04
                ) {
                    lookRafId = requestAnimationFrame(stepLookAt);
                }
            }

            window.addEventListener('pointermove', (e) => {
                if (document.hidden || reducedMotionQuery.matches) return;
                const rect = chibiEl.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                const cx = rect.left + rect.width * 0.5;
                const cy = rect.top + rect.height * 0.38;
                const dx = e.clientX - cx;
                const dy = e.clientY - cy;
                const nx = Math.max(-1, Math.min(1, dx / 420));
                const ny = Math.max(-1, Math.min(1, dy / 360));
                targetLookX = nx * 2.2;
                targetLookY = ny * 1.6;
                targetLookRot = nx * 5.5;
                if (!lookRafId) {
                    lookRafId = requestAnimationFrame(stepLookAt);
                }
            }, { passive: true });
        }

        // Settle initial entrance wave back to idle after 2.8s
        triggerEmote('wave', 2800);

        launcher.addEventListener('pointerenter', () => {
            isHoveringLauncher = true;
            triggerEmote('wave', 0);
        }, { passive: true });
        launcher.addEventListener('pointerleave', () => {
            isHoveringLauncher = false;
            triggerEmote('idle', 0);
        }, { passive: true });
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
