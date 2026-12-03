// Counters, reveals, project filters, skills, training toggle, certificates, and email copy
import { prefersReducedMotion, playSound, showToast, copyTextToClipboard, onLayoutChange, scheduleLayoutRefresh, scrollBridge } from './core.js';
import { hydrateSkillIcons } from './skills-icons.js';

// Scroll progress, counters, and reveals
export function initTelemetryAndReveals() {
    // Header scroll progress bar
    const header = document.querySelector('.site-header');
    if (header) {
        const prog = document.createElement('div');
        prog.className = 'scroll-progress';
        prog.setAttribute('aria-hidden', 'true');
        header.appendChild(prog);

        let maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const updateMaxScroll = () => {
            maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        };
        onLayoutChange(updateMaxScroll);

        let progTicking = false;
        window.addEventListener('scroll', () => {
            if (progTicking) return;
            progTicking = true;
            requestAnimationFrame(() => {
                progTicking = false;
                const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
                prog.style.transform = `scaleX(${ratio.toFixed(4)})`;
            });
        }, { passive: true });
    }

    // Research score progress bar
    const studyResults = document.querySelector('.study-results');
    const studyScore = document.querySelector('.study-score');
    if (studyResults && studyScore) {
        const meter = document.createElement('div');
        meter.className = 'score-meter';
        meter.setAttribute('aria-hidden', 'true');
        meter.innerHTML = '<div class="score-meter-fill"></div>';
        studyScore.insertAdjacentElement('afterend', meter);
    }

    // Count-up animation for hours and score
    const hoursEl = document.querySelector('.field-record__hours strong');
    if (hoursEl && !prefersReducedMotion) {
        const targetHours = 80;
        const hoursObs = new IntersectionObserver((entries, obs) => {
            if (!entries[0].isIntersecting) return;
            obs.disconnect();
            const start = performance.now();
            const duration = 1100;
            function tick(now) {
                const p = Math.min(1, (now - start) / duration);
                const eased = 1 - Math.pow(1 - p, 3);
                hoursEl.textContent = String(Math.round(eased * targetHours));
                if (p < 1) requestAnimationFrame(tick);
                else hoursEl.textContent = '80';
            }
            requestAnimationFrame(tick);
        }, { threshold: 0.4 });
        hoursObs.observe(hoursEl);
    }

    if (studyScore && studyResults && !prefersReducedMotion) {
        const textNode = studyScore.firstChild;
        const scoreObs = new IntersectionObserver((entries, obs) => {
            if (!entries[0].isIntersecting) return;
            obs.disconnect();
            studyResults.classList.add('is-visible');
            if (textNode && textNode.nodeType === Node.TEXT_NODE) {
                const start = performance.now();
                const duration = 1200;
                function tick(now) {
                    const p = Math.min(1, (now - start) / duration);
                    const eased = 1 - Math.pow(1 - p, 3);
                    textNode.nodeValue = (eased * 4.5).toFixed(2);
                    if (p < 1) requestAnimationFrame(tick);
                    else textNode.nodeValue = '4.50';
                }
                requestAnimationFrame(tick);
            }
        }, { threshold: 0.35 });
        scoreObs.observe(studyResults);
    } else if (studyResults) {
        studyResults.classList.add('is-visible');
    }

    // Fade-in on scroll
    const revealTargets = document.querySelectorAll(
        '.project, .skill-domain, .skills-habits, .field-record__body, .research-copy, .study-results, .training-record tbody tr'
    );
    revealTargets.forEach((el, idx) => {
        el.classList.add('reveal-item');
        el.style.transitionDelay = `${(idx % 3) * 70}ms`;
    });

    const revealObs = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (entry.isIntersecting) {
                entry.target.classList.add('is-visible');
            }
        });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

    revealTargets.forEach((el) => revealObs.observe(el));

    // Clone toolkit items for mobile marquee
    const toolkitList = document.querySelector('.toolkit-inner ul');
    if (toolkitList && !toolkitList.querySelector('.toolkit-clone')) {
        const origItems = Array.from(toolkitList.children);
        origItems.forEach((li) => {
            const clone = li.cloneNode(true);
            clone.classList.add('toolkit-clone');
            clone.setAttribute('aria-hidden', 'true');
            toolkitList.appendChild(clone);
        });
    }
}


// Project filtering and expand toggle
export function initProjectFilters() {
    const projectsSection = document.querySelector('#projects');
    const projectGrid = document.querySelector('.project-grid');
    const projects = Array.from(document.querySelectorAll('.project'));
    if (!projectsSection || !projectGrid || projects.length === 0) return;

    // Insert filter toolbar above grid
    const controls = document.createElement('div');
    controls.className = 'project-controls';
    controls.innerHTML = `
        <div class="filter-group" role="toolbar" aria-label="Filter projects by technology">
            <button type="button" class="filter-btn is-active" data-filter="all">All <span class="filter-count">${projects.length}</span></button>
            <button type="button" class="filter-btn" data-filter="HTML">HTML / CSS / JS</button>
            <button type="button" class="filter-btn" data-filter="PHP">PHP &amp; MySQL</button>
            <button type="button" class="filter-btn" data-filter="React">React &amp; Next.js</button>
            <button type="button" class="filter-btn" data-filter="Mobile">Mobile &amp; Android</button>
        </div>
    `;
    projectGrid.insertAdjacentElement('beforebegin', controls);

    const filterBtns = Array.from(controls.querySelectorAll('.filter-btn'));

    // View transition names per card
    projects.forEach((card, idx) => {
        card.style.viewTransitionName = `project-card-${idx}`;
    });

    const filterTagMap = {
        HTML: ['html', 'css', 'javascript'],
        PHP: ['php', 'mysql'],
        React: ['react', 'next.js', 'vite'],
        Mobile: ['android', 'sqlite']
    };

    function tagMatchesFilter(tagText, filter) {
        const lower = tagText.toLowerCase();
        const group = filterTagMap[filter];
        if (!group) return lower.includes(filter.toLowerCase());
        return group.some((token) => lower === token || lower.includes(token));
    }

    // Show 1 featured card + 3 cards by default
    const INITIAL_VISIBLE = 4;
    let currentFilter = 'all';
    let isExpanded = projects.length <= INITIAL_VISIBLE;

    let expandBar = null;
    let expandMeta = null;
    let expandBtn = null;
    if (projects.length > INITIAL_VISIBLE) {
        expandBar = document.createElement('div');
        expandBar.className = 'section-expand';
        expandBar.innerHTML = `
            <p class="section-expand__meta">Showing <strong>${INITIAL_VISIBLE}</strong> of <strong>${projects.length}</strong> projects</p>
            <button type="button" class="section-expand-btn" aria-expanded="false">
                <span class="section-expand-label">Show all ${projects.length} projects</span>
                <span aria-hidden="true">↓</span>
            </button>
        `;
        projectGrid.insertAdjacentElement('afterend', expandBar);
        expandMeta = expandBar.querySelector('.section-expand__meta');
        expandBtn = expandBar.querySelector('.section-expand-btn');
    }

    function syncExpandBar() {
        if (!expandBar || !expandBtn || !expandMeta) return;
        expandBar.classList.toggle('is-hidden', currentFilter !== 'all');
        expandBtn.setAttribute('aria-expanded', String(isExpanded));
        const labelEl = expandBtn.querySelector('.section-expand-label');
        if (labelEl) {
            labelEl.textContent = isExpanded ? 'Show fewer projects' : `Show all ${projects.length} projects`;
        }
        expandMeta.innerHTML = isExpanded
            ? `Showing all <strong>${projects.length}</strong> projects`
            : `Showing <strong>${INITIAL_VISIBLE}</strong> of <strong>${projects.length}</strong> projects`;
    }

    function updateFilterDOM(tag) {
        currentFilter = tag;
        filterBtns.forEach((btn) => {
            btn.classList.toggle('is-active', btn.dataset.filter === tag);
        });

        projects.forEach((card, idx) => {
            const cardTags = Array.from(card.querySelectorAll('.tags li')).map((li) => li.textContent.trim());
            const matches = tag === 'all' || cardTags.some((t) => tagMatchesFilter(t, tag));
            const collapsed = tag === 'all' && !isExpanded && idx >= INITIAL_VISIBLE;
            card.classList.toggle('is-filtered-out', !matches);
            card.classList.toggle('is-collapsed-item', collapsed);

            if (matches && !collapsed) {
                card.classList.add('is-visible');
            }

            card.querySelectorAll('.tags li').forEach((li) => {
                li.classList.toggle('is-highlighted', tag !== 'all' && tagMatchesFilter(li.textContent.trim(), tag));
            });
        });

        syncExpandBar();
        scheduleLayoutRefresh();
    }

    const filterStepMap = { all: 0, HTML: 1, PHP: 2, React: 3, Mobile: 4 };

    function applyFilter(tag, soundStep) {
        playSound('filter', { step: soundStep ?? (filterStepMap[tag] ?? 0) });
        if (typeof document.startViewTransition === 'function' && !prefersReducedMotion) {
            const transition = document.startViewTransition(() => updateFilterDOM(tag));
            transition.finished.finally(scheduleLayoutRefresh);
        } else {
            updateFilterDOM(tag);
        }
    }

    filterBtns.forEach((btn) => {
        btn.addEventListener('click', () => applyFilter(btn.dataset.filter));
    });

    if (expandBtn) {
        expandBtn.addEventListener('click', () => {
            isExpanded = !isExpanded;
            applyFilter('all', isExpanded ? 3 : 0);
        });
        updateFilterDOM('all');
    }

    // Filter when clicking a card tag
    projects.forEach((card) => {
        const cardTags = Array.from(card.querySelectorAll('.tags li')).map((li) => li.textContent.trim());
        const isMobileCard = cardTags.some((t) => t === 'Android' || t === 'SQLite');
        card.querySelectorAll('.tags li').forEach((tagEl) => {
            tagEl.addEventListener('click', () => {
                const text = tagEl.textContent.trim();
                if (text === 'HTML' || text === 'CSS' || text === 'JavaScript') applyFilter('HTML');
                else if (text === 'PHP' || text === 'MySQL') applyFilter('PHP');
                else if (text === 'Android' || text === 'SQLite') applyFilter('Mobile');
                else if (text === 'Next.js' || text === 'React' || text === 'Vite') applyFilter('React');
                else if (text === 'TypeScript') applyFilter(isMobileCard ? 'Mobile' : 'React');
            });
        });
    });

    // External project filter requests (from #skills chips/proof links)
    window.addEventListener('field:filter-projects', (e) => {
        const detail = e && e.detail ? e.detail : {};
        const filter = detail.filter || 'all';
        applyFilter(filter);
        if (detail.skillLabel) {
            showToast(`Filtered projects by ${detail.skillLabel}`);
        }
    });
}


// Skills icons, domain filter, and jump-to-projects triggers
export function initSkillsSection() {
    const skillsSection = document.querySelector('#skills');
    if (!skillsSection) return;

    hydrateSkillIcons(skillsSection);

    const grid = skillsSection.querySelector('.skills-grid');
    const domainCards = Array.from(skillsSection.querySelectorAll('.skill-domain'));
    const domainBtns = Array.from(skillsSection.querySelectorAll('[data-skill-domain]'));

    domainCards.forEach((card, idx) => {
        card.style.viewTransitionName = `skill-domain-${idx}`;
    });

    const domainStepMap = { all: 0, frontend: 1, backend: 2, tools: 3, hardware: 4 };

    function updateDomainDOM(domain) {
        domainBtns.forEach((btn) => {
            btn.classList.toggle('is-active', btn.dataset.skillDomain === domain);
        });

        let visibleCount = 0;
        domainCards.forEach((card) => {
            const matches = domain === 'all' || card.dataset.domain === domain;
            card.classList.toggle('is-filtered-out', !matches);
            if (matches) {
                visibleCount++;
                card.classList.add('is-visible');
            }
        });

        if (grid) {
            grid.classList.toggle('is-single-domain', visibleCount === 1);
        }
        window.dispatchEvent(new CustomEvent('field:skill-domain', { detail: { domain } }));
        scheduleLayoutRefresh();
    }

    function applyDomainFilter(domain) {
        playSound('filter', { step: domainStepMap[domain] ?? 0 });
        if (typeof document.startViewTransition === 'function' && !prefersReducedMotion) {
            const transition = document.startViewTransition(() => updateDomainDOM(domain));
            transition.finished.finally(scheduleLayoutRefresh);
        } else {
            updateDomainDOM(domain);
        }
    }

    domainBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
            applyDomainFilter(btn.dataset.skillDomain || 'all');
        });
    });

    // Interactive skill chips and proof jump links -> filter #projects and scroll up
    const projectsEl = document.getElementById('projects');
    const jumpTriggers = skillsSection.querySelectorAll('[data-project-filter], [data-jump-filter]');

    jumpTriggers.forEach((trigger) => {
        trigger.addEventListener('click', () => {
            const filter = trigger.dataset.projectFilter || trigger.dataset.jumpFilter || 'all';
            const skillLabel = trigger.dataset.skillName || filter;

            window.dispatchEvent(new CustomEvent('field:filter-projects', {
                detail: { filter, skillLabel }
            }));

            if (projectsEl) {
                if (typeof scrollBridge.scrollTo === 'function') {
                    scrollBridge.scrollTo(projectsEl, { offset: -74, duration: 1.0 });
                } else {
                    projectsEl.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' });
                }
            }
        });
    });
}


// Training table expand toggle
export function initTrainingToggle() {
    const ledger = document.querySelector('.training-record__ledger');
    if (!ledger) return;
    const rows = Array.from(ledger.querySelectorAll('tbody tr'));
    const INITIAL_VISIBLE = 4;
    if (rows.length <= INITIAL_VISIBLE) return;

    let isExpanded = false;

    const expandBar = document.createElement('div');
    expandBar.className = 'section-expand';
    expandBar.innerHTML = `
        <p class="section-expand__meta">Showing <strong>${INITIAL_VISIBLE}</strong> of <strong>${rows.length}</strong> records</p>
        <button type="button" class="section-expand-btn" aria-expanded="false">
            <span class="section-expand-label">Show all ${rows.length} records</span>
            <span aria-hidden="true">↓</span>
        </button>
    `;
    ledger.insertAdjacentElement('afterend', expandBar);

    const expandMeta = expandBar.querySelector('.section-expand__meta');
    const expandBtn = expandBar.querySelector('.section-expand-btn');
    const labelEl = expandBtn.querySelector('.section-expand-label');

    function renderRows() {
        rows.forEach((row, idx) => {
            const collapsed = !isExpanded && idx >= INITIAL_VISIBLE;
            row.classList.toggle('is-collapsed-item', collapsed);
            if (!collapsed) {
                row.classList.add('is-visible');
            }
        });

        expandBtn.setAttribute('aria-expanded', String(isExpanded));
        if (labelEl) {
            labelEl.textContent = isExpanded ? 'Show fewer records' : `Show all ${rows.length} records`;
        }
        expandMeta.innerHTML = isExpanded
            ? `Showing all <strong>${rows.length}</strong> records`
            : `Showing <strong>${INITIAL_VISIBLE}</strong> of <strong>${rows.length}</strong> records`;

        scheduleLayoutRefresh();
    }

    expandBtn.addEventListener('click', () => {
        isExpanded = !isExpanded;
        playSound('filter', { step: isExpanded ? 2 : 0 });
        if (typeof document.startViewTransition === 'function' && !prefersReducedMotion) {
            const transition = document.startViewTransition(renderRows);
            transition.finished.finally(scheduleLayoutRefresh);
        } else {
            renderRows();
        }
    });

    renderRows();
}


// Certificate viewer zoom
export function initCertificateZoom() {
    const viewers = document.querySelectorAll('.certificate-viewer');
    viewers.forEach((viewer) => {
        const toolbar = viewer.querySelector('.certificate-toolbar');
        const closeBtn = viewer.querySelector('.certificate-close');
        const img = viewer.querySelector('img');
        if (!toolbar || !closeBtn || !img) return;

        // Wrap image in scrollable zoom stage
        const stage = document.createElement('div');
        stage.className = 'cert-stage';
        img.parentNode.insertBefore(stage, img);
        stage.appendChild(img);

        // Add zoom button next to close
        const actionsWrap = document.createElement('div');
        actionsWrap.className = 'certificate-actions';
        const zoomBtn = document.createElement('button');
        zoomBtn.type = 'button';
        zoomBtn.className = 'cert-zoom-btn';
        zoomBtn.setAttribute('aria-pressed', 'false');
        zoomBtn.textContent = 'Zoom +';

        closeBtn.parentNode.insertBefore(actionsWrap, closeBtn);
        actionsWrap.appendChild(zoomBtn);
        actionsWrap.appendChild(closeBtn);

        function toggleZoom() {
            const zoomed = viewer.classList.toggle('is-zoomed');
            zoomBtn.setAttribute('aria-pressed', String(zoomed));
            zoomBtn.textContent = zoomed ? 'Reset 1×' : 'Zoom +';
            playSound('zoom', { zoomed });
        }

        zoomBtn.addEventListener('click', toggleZoom);
        stage.addEventListener('click', (e) => {
            if (e.target === img || e.target === stage) {
                toggleZoom();
            }
        });

        viewer.addEventListener('toggle', (e) => {
            if (e && e.newState === 'open') {
                playSound('modalOpen');
            } else if (e && e.newState === 'closed') {
                playSound('modalClose');
            }
            viewer.classList.remove('is-zoomed');
            zoomBtn.setAttribute('aria-pressed', 'false');
            zoomBtn.textContent = 'Zoom +';
        });
    });

    // Use View Transitions for certificate popovers
    if (typeof document.startViewTransition === 'function' && !prefersReducedMotion) {
        document.querySelectorAll('[popovertarget^="certificate-"]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                const targetId = btn.getAttribute('popovertarget');
                const viewer = targetId ? document.getElementById(targetId) : null;
                if (!viewer) return;

                e.preventDefault();
                const action = btn.getAttribute('popovertargetaction') || 'toggle';
                const isOpen = viewer.matches(':popover-open');

                viewer.style.viewTransitionName = 'cert-modal';
                const transition = document.startViewTransition(() => {
                    if (action === 'hide' || isOpen) {
                        viewer.hidePopover();
                    } else {
                        viewer.showPopover();
                    }
                });
                transition.finished.finally(() => {
                    viewer.style.viewTransitionName = '';
                });
            });
        });
    }
}


export function initCopyEmailControls() {
    const buttons = Array.from(document.querySelectorAll('[data-copy-email]'));
    if (buttons.length === 0) return;

    buttons.forEach((btn) => {
        const labelEl = btn.querySelector('.copy-email-label');
        const defaultLabel = labelEl ? labelEl.textContent : btn.textContent;
        let resetTimer = null;

        btn.addEventListener('click', async () => {
            const email = btn.dataset.copyEmail || 'jrrd.dev.projects@gmail.com';
            const copied = await copyTextToClipboard(email);
            if (copied) {
                playSound('success');
                btn.classList.add('is-copied');
                if (labelEl) labelEl.textContent = 'Copied ✓';
                else btn.textContent = 'Copied ✓';
                showToast(`Copied ${email} to clipboard`);
                clearTimeout(resetTimer);
                resetTimer = setTimeout(() => {
                    btn.classList.remove('is-copied');
                    if (labelEl) labelEl.textContent = defaultLabel;
                    else btn.textContent = defaultLabel;
                }, 2200);
            } else {
                showToast(`Email: ${email}`);
            }
        });
    });
}
