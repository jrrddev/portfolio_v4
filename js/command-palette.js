// Command palette (Ctrl+K) and header audio switcher
import { playSound, showToast, copyTextToClipboard } from './core.js';

// Command palette (Ctrl+K) and header audio switcher
export function initCommandPalette() {
    const headerInner = document.querySelector('.header-inner');
    const contactBtn = document.querySelector('.header-contact');
    if (!headerInner || !contactBtn) return;

    // Group header actions
    const actions = document.createElement('div');
    actions.className = 'header-actions';
    contactBtn.parentNode.insertBefore(actions, contactBtn);

    // Soundpack menu
    let closeAudioMenu = () => {};
    const audioEngine = window.FieldAudio || null;
    if (audioEngine) {
        const audioControl = document.createElement('div');
        audioControl.className = 'audio-control';

        const muteBtn = document.createElement('button');
        muteBtn.type = 'button';
        muteBtn.className = 'audio-mute-btn';
        muteBtn.innerHTML = `
            <svg class="audio-icon audio-icon--on" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2.2 6.2h2.6l3.4-2.8v9.2L4.8 9.8H2.2z"/>
                <path d="M10.8 5.6a3.4 3.4 0 0 1 0 4.8"/>
                <path d="M12.9 3.6a6 6 0 0 1 0 8.8"/>
            </svg>
            <svg class="audio-icon audio-icon--off" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2.2 6.2h2.6l3.4-2.8v9.2L4.8 9.8H2.2z"/>
                <path d="M11 6l3.4 4M14.4 6L11 10"/>
            </svg>
        `;

        const packBtn = document.createElement('button');
        packBtn.type = 'button';
        packBtn.className = 'audio-pack-btn';
        packBtn.setAttribute('aria-haspopup', 'menu');
        packBtn.setAttribute('aria-expanded', 'false');
        packBtn.setAttribute('aria-label', 'Choose sound effect pack');
        packBtn.innerHTML = `
            <span class="audio-pack-dot" aria-hidden="true"></span>
            <span class="audio-pack-label"></span>
            <svg class="audio-caret" viewBox="0 0 10 10" width="9" height="9" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2 3.6L5 6.6L8 3.6"/>
            </svg>
        `;

        const menu = document.createElement('div');
        menu.className = 'audio-menu';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', 'Soundpack selection');

        const menuHead = document.createElement('div');
        menuHead.className = 'audio-menu-head';
        menuHead.innerHTML = '<span>Soundpack //</span><span class="audio-menu-status">ON</span>';
        menu.appendChild(menuHead);

        const packOptionBtns = audioEngine.packs.map((pack) => {
            const opt = document.createElement('button');
            opt.type = 'button';
            opt.className = 'audio-menu-item';
            opt.setAttribute('role', 'menuitemradio');
            opt.dataset.packId = pack.id;
            opt.innerHTML = `
                <span class="audio-menu-item-main">
                    <span class="audio-menu-item-name">${pack.name}</span>
                    <span class="audio-menu-item-desc">${pack.description}</span>
                </span>
                <span class="audio-menu-check" aria-hidden="true"></span>
            `;
            opt.addEventListener('click', () => {
                audioEngine.setPack(pack.id, { preview: true });
            });
            menu.appendChild(opt);
            return opt;
        });

        const menuFoot = document.createElement('div');
        menuFoot.className = 'audio-menu-foot';
        const menuMuteToggle = document.createElement('button');
        menuMuteToggle.type = 'button';
        menuMuteToggle.className = 'audio-menu-mute';
        menuMuteToggle.addEventListener('click', () => {
            audioEngine.toggleMute();
        });
        menuFoot.appendChild(menuMuteToggle);
        menu.appendChild(menuFoot);

        audioControl.appendChild(muteBtn);
        audioControl.appendChild(packBtn);
        audioControl.appendChild(menu);
        actions.appendChild(audioControl);

        const packLabelEl = packBtn.querySelector('.audio-pack-label');
        const menuStatusEl = menuHead.querySelector('.audio-menu-status');

        function syncAudioUI() {
            const pack = audioEngine.getPack();
            const muted = audioEngine.isMuted();
            audioControl.classList.toggle('is-muted', muted);
            muteBtn.setAttribute('aria-pressed', String(muted));
            muteBtn.setAttribute('aria-label', muted ? 'Unmute sound effects' : 'Mute sound effects');
            muteBtn.title = muted ? 'Unmute sound effects' : 'Mute sound effects';
            packLabelEl.textContent = pack.shortLabel;
            packBtn.title = `Soundpack: ${pack.name}`;
            menuStatusEl.textContent = muted ? 'MUTED' : 'ACTIVE';
            menuMuteToggle.textContent = muted ? 'Unmute sound effects' : 'Mute sound effects';

            packOptionBtns.forEach((btn) => {
                const active = btn.dataset.packId === pack.id;
                btn.classList.toggle('is-active', active);
                btn.setAttribute('aria-checked', String(active));
            });
        }

        syncAudioUI();
        audioEngine.onChange(syncAudioUI);

        let isMenuOpen = false;
        function openAudioMenu() {
            if (isMenuOpen) return;
            isMenuOpen = true;
            audioControl.classList.add('is-open');
            packBtn.setAttribute('aria-expanded', 'true');
            playSound('modalOpen');
        }

        closeAudioMenu = (silent = false) => {
            if (!isMenuOpen) return;
            isMenuOpen = false;
            audioControl.classList.remove('is-open');
            packBtn.setAttribute('aria-expanded', 'false');
            if (!silent) playSound('modalClose');
        };

        muteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            audioEngine.toggleMute();
        });

        packBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (isMenuOpen) closeAudioMenu();
            else openAudioMenu();
        });

        document.addEventListener('pointerdown', (e) => {
            if (isMenuOpen && !audioControl.contains(e.target)) {
                closeAudioMenu();
            }
        });

        window.addEventListener('keydown', (e) => {
            if (isMenuOpen && e.key === 'Escape') {
                closeAudioMenu();
                packBtn.focus();
            }
        });
    }

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'cmd-trigger';
    trigger.setAttribute('aria-label', 'Open quick navigation command palette');
    trigger.innerHTML = '<span>Index</span> <kbd>Ctrl K</kbd>';
    actions.appendChild(trigger);
    actions.appendChild(contactBtn);

    // Command list items
    const commands = [
        { label: 'Ask jrrd ai Assistant (Portfolio Q&A)', category: 'AI', sound: 'none', action: () => window.FieldChatbot?.open() },
        { label: 'Go to Profile & 3D Topography', category: 'Section', sound: 'click', action: () => location.hash = '#profile' },
        { label: 'Go to Selected Projects', category: 'Section', sound: 'click', action: () => location.hash = '#projects' },
        { label: 'Go to My Skills & Tech Stack', category: 'Section', sound: 'click', action: () => location.hash = '#skills' },
        { label: 'Go to Experience & Education', category: 'Section', sound: 'click', action: () => location.hash = '#experience' },
        { label: 'Go to Research: The iFind Study', category: 'Section', sound: 'click', action: () => location.hash = '#research' },
        { label: 'Go to Certificates & Seminars', category: 'Section', sound: 'click', action: () => location.hash = '#training' },
        { label: 'View Resume (PDF)', category: 'Credential', sound: 'click', action: () => window.open('assets/resume/Jared-Daniel-Verana-Resume.pdf', '_blank', 'noopener,noreferrer') },
        { label: 'View Certificate: The Medical City Iloilo', category: 'Credential', sound: 'none', action: () => document.getElementById('certificate-immersion')?.showPopover() },
        { label: 'View Certificate: Tech4ISATU Hackathon', category: 'Credential', sound: 'none', action: () => document.getElementById('certificate-tech4isatu')?.showPopover() },
        { label: 'View Certificate: CCI Technology Innovation Expo', category: 'Credential', sound: 'none', action: () => document.getElementById('certificate-cci-expo')?.showPopover() },
        { label: 'View Certificate: The Human Advantage', category: 'Credential', sound: 'none', action: () => document.getElementById('certificate-human-advantage')?.showPopover() },
        { label: 'View Certificate: Code, Conscience, & AI', category: 'Credential', sound: 'none', action: () => document.getElementById('certificate-ethical-ai')?.showPopover() },
        { label: 'View Certificate: The DevOps Mindset', category: 'Credential', sound: 'none', action: () => document.getElementById('certificate-devops')?.showPopover() },
        { label: 'View Certificate: Responsive Web Design (freeCodeCamp)', category: 'Credential', sound: 'none', action: () => document.getElementById('certificate-responsive-web')?.showPopover() },
        { label: 'View Certificate: Aralinks Coding Education (ACE)', category: 'Credential', sound: 'none', action: () => document.getElementById('certificate-ace')?.showPopover() },
        { label: 'View Certificate: TESDA NC II — Computer Systems Servicing', category: 'Credential', sound: 'none', action: () => document.getElementById('certificate-nc2')?.showPopover() },
        {
            label: 'Copy Email: jrrd.dev.projects@gmail.com',
            category: 'Contact',
            sound: 'success',
            action: () => {
                copyTextToClipboard('jrrd.dev.projects@gmail.com');
                showToast('Copied jrrd.dev.projects@gmail.com to clipboard');
            }
        },
        { label: 'Open GitHub (@jrrddev)', category: 'External', sound: 'click', action: () => window.open('https://github.com/jrrddev', '_blank', 'noopener,noreferrer') }
    ];

    if (audioEngine) {
        audioEngine.packs.forEach((pack) => {
            commands.push({
                label: `Soundpack: ${pack.name}`,
                category: 'Audio',
                sound: 'none',
                action: () => {
                    audioEngine.setPack(pack.id, { preview: true });
                    showToast(`Soundpack set to ${pack.name}`);
                }
            });
        });
        commands.push({
            label: 'Toggle Sound Effects (Mute / Unmute)',
            category: 'Audio',
            sound: 'none',
            action: () => {
                const muted = audioEngine.toggleMute();
                showToast(muted ? 'Sound effects muted' : `Sound effects active (${audioEngine.getPack().name})`);
            }
        });
    }

    // Modal markup
    const backdrop = document.createElement('div');
    backdrop.className = 'cmd-palette-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Portfolio Quick Index');
    backdrop.innerHTML = `
        <div class="cmd-palette">
            <div class="cmd-header">
                <span class="cmd-header-label">Field Index //</span>
                <input type="text" class="cmd-input" placeholder="Jump to section, soundpack, certificate, or action..." aria-label="Search commands">
            </div>
            <div class="cmd-list" role="listbox"></div>
            <div class="cmd-footer">
                <span>↑↓ to navigate · Enter to select</span>
                <span>ESC to close</span>
            </div>
        </div>
    `;
    document.body.appendChild(backdrop);

    const input = backdrop.querySelector('.cmd-input');
    const listEl = backdrop.querySelector('.cmd-list');
    let selectedIdx = 0;
    let filtered = commands;

    function runCommand(cmd) {
        closePalette(true);
        if (cmd.sound && cmd.sound !== 'none') {
            playSound(cmd.sound);
        }
        cmd.action();
    }

    function renderList() {
        listEl.innerHTML = '';
        filtered.forEach((cmd, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `cmd-item ${idx === selectedIdx ? 'is-selected' : ''}`;
            btn.innerHTML = `<span>${cmd.label}</span><span class="cmd-item-cat">${cmd.category}</span>`;
            btn.addEventListener('click', () => runCommand(cmd));
            listEl.appendChild(btn);
        });
    }

    function openPalette() {
        closeAudioMenu(true);
        backdrop.classList.add('is-open');
        input.value = '';
        filtered = commands;
        selectedIdx = 0;
        renderList();
        playSound('modalOpen');
        setTimeout(() => input.focus(), 20);
    }

    function closePalette(silent = false) {
        if (!backdrop.classList.contains('is-open')) return;
        backdrop.classList.remove('is-open');
        if (!silent) playSound('modalClose');
    }

    trigger.addEventListener('click', openPalette);
    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closePalette();
    });

    input.addEventListener('input', () => {
        const q = input.value.trim().toLowerCase();
        filtered = commands.filter((c) => c.label.toLowerCase().includes(q) || c.category.toLowerCase().includes(q));
        selectedIdx = 0;
        renderList();
    });

    window.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            if (backdrop.classList.contains('is-open')) closePalette();
            else openPalette();
        } else if (backdrop.classList.contains('is-open')) {
            if (e.key === 'Escape') {
                closePalette();
            } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                selectedIdx = (selectedIdx + 1) % Math.max(1, filtered.length);
                renderList();
                playSound('navTick');
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                selectedIdx = (selectedIdx - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length);
                renderList();
                playSound('navTick');
            } else if (e.key === 'Enter' && filtered[selectedIdx]) {
                e.preventDefault();
                runCommand(filtered[selectedIdx]);
            }
        }
    });
}
