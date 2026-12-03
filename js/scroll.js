// Smooth scrolling, cursor effects, paper grain, header theme, and prefetching
import { prefersReducedMotion, playSound, perfState, onLayoutChange, scrollBridge } from './core.js';

export function initLenisAndVelocitySkew() {
    if (prefersReducedMotion) return;

    const root = document.documentElement;
    let lenisInstance = null;
    let lastScrollY = window.scrollY;
    let lastTime = performance.now();
    let rawVelocity = 0;

    // Monotonic timer so Lenis doesn't jump after idle pauses
    let lastRafTime = 0;
    let lenisClock = 1000;
    let frameStepMs = 16.667;

    // Heading skew spring state
    let currentSkew = 0;
    let skewVelocity = 0;
    let currentShear = 0;
    let currentStretch = 1;

    const skewTargets = Array.from(document.querySelectorAll(
        '.hero h1, .section-title, .project h3, .skill-domain h3, .field-record__hours strong, .field-record__entry h3, .research-copy h3, .study-score, .training-record__title, .training-record__date strong'
    ));
    const visibleSkewTargets = new Set();
    let lastWrittenTransform = '';
    let scrollRafId = 0;
    let scrollActiveUntil = 0;
    let isSkewEngaged = false;

    if (typeof IntersectionObserver === 'function') {
        const skewObs = new IntersectionObserver((entries) => {
            for (let i = 0; i < entries.length; i++) {
                const entry = entries[i];
                const el = entry.target;
                if (entry.isIntersecting) {
                    visibleSkewTargets.add(el);
                    if (isSkewEngaged) {
                        el.classList.add('is-skew-active');
                        if (lastWrittenTransform) el.style.transform = lastWrittenTransform;
                    }
                } else {
                    visibleSkewTargets.delete(el);
                    el.classList.remove('is-skew-active');
                    if (el.style.transform) el.style.transform = '';
                }
            }
        }, { rootMargin: '140px 0px' });
        skewTargets.forEach((el) => skewObs.observe(el));
    } else {
        skewTargets.forEach((el) => visibleSkewTargets.add(el));
    }

    function wakeScrollLoop(durationMs = 450) {
        scrollActiveUntil = Math.max(scrollActiveUntil, performance.now() + durationMs);
        if (!scrollRafId && !perfState.hidden) {
            if (!isSkewEngaged) {
                isSkewEngaged = true;
                root.classList.add('is-scrolling');
                visibleSkewTargets.forEach((el) => el.classList.add('is-skew-active'));
            }
            scrollRafId = requestAnimationFrame(rafLoop);
        }
    }

    scrollBridge.getVelocity = () => rawVelocity;
    scrollBridge.wake = wakeScrollLoop;

    function setupLenis(LenisCtor) {
        if (!LenisCtor || lenisInstance) return;

        root.classList.add('lenis', 'lenis-smooth');
        lenisInstance = new LenisCtor({
            lerp: 0.088,
            smoothWheel: true,
            wheelMultiplier: 1.0,
            touchMultiplier: 1.5
        });
        // Sync Lenis clock
        lenisInstance.raf(lenisClock);

        scrollBridge.scrollTo = (target, options = {}) => {
            if (!lenisInstance) return;
            wakeScrollLoop(options.immediate ? 140 : Math.round((options.duration || 1.1) * 1000) + 200);
            lenisInstance.scrollTo(target, options);
        };
        scrollBridge.resize = () => {
            if (lenisInstance && typeof lenisInstance.resize === 'function') {
                lenisInstance.resize();
            }
        };

        // Allow native scroll inside popovers and menus
        document.querySelectorAll('.cert-stage, .cmd-list, .audio-menu').forEach((el) => {
            el.setAttribute('data-lenis-prevent', '');
        });

        // Smooth scroll for anchor links
        document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
            anchor.addEventListener('click', (e) => {
                const href = anchor.getAttribute('href');
                if (!href || href === '#') return;
                const target = href === '#top' ? 0 : document.querySelector(href);
                if (target !== null) {
                    e.preventDefault();
                    wakeScrollLoop(1350);
                    lenisInstance.scrollTo(target, {
                        offset: href === '#top' ? 0 : -74,
                        duration: 1.15
                    });
                    history.pushState(null, '', href);
                }
            });
        });
    }

    // Use UMD build if loaded, otherwise import ESM
    if (typeof window.Lenis === 'function') {
        setupLenis(window.Lenis);
    } else {
        import('https://cdn.jsdelivr.net/npm/lenis@1.1.20/+esm')
            .then((mod) => setupLenis(mod.default || mod.Lenis))
            .catch(() => {});
    }

    // Wake animation loop on scroll input
    window.addEventListener('wheel', () => wakeScrollLoop(600), { passive: true });
    window.addEventListener('touchstart', () => wakeScrollLoop(600), { passive: true });
    window.addEventListener('touchmove', () => wakeScrollLoop(600), { passive: true });
    window.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'PageDown' || e.key === 'PageUp' || e.key === ' ' || e.key === 'Home' || e.key === 'End') {
            wakeScrollLoop(600);
        }
    }, { passive: true });

    // Fallback scroll velocity when offline
    window.addEventListener('scroll', () => {
        wakeScrollLoop(450);
        if (lenisInstance) return;
        const now = performance.now();
        const dt = Math.max(8, now - lastTime);
        const dy = window.scrollY - lastScrollY;
        rawVelocity = (dy / dt) * 16.67;
        lastScrollY = window.scrollY;
        lastTime = now;
    }, { passive: true });

    perfState.visibilityListeners.add((visible) => {
        lastRafTime = 0;
        if (visible && (isSkewEngaged || (lenisInstance && lenisInstance.isScrolling))) {
            wakeScrollLoop(300);
        }
    });

    // Scroll skew and Lenis rAF loop
    function rafLoop(time) {
        scrollRafId = 0;
        if (perfState.hidden) {
            lastRafTime = 0;
            return;
        }

        let dt = frameStepMs;
        if (lastRafTime > 0) {
            const rawDt = time - lastRafTime;
            dt = Math.min(Math.max(rawDt, 0), 50);
            if (rawDt >= 4 && rawDt <= 25) {
                frameStepMs += (rawDt - frameStepMs) * 0.2;
            }
        }
        lastRafTime = time;

        if (lenisInstance) {
            lenisClock += dt;
            lenisInstance.raf(lenisClock);
            rawVelocity = lenisInstance.velocity || 0;
        } else {
            rawVelocity *= 0.86;
        }

        // Clamp skew and stretch
        const targetSkew = Math.max(-4.2, Math.min(4.2, rawVelocity * 0.12));
        const targetShear = Math.max(-1.8, Math.min(1.8, -rawVelocity * 0.05));
        const targetStretch = 1 + Math.min(0.055, Math.abs(rawVelocity) * 0.0014);

        // Spring damping for skew
        const force = (targetSkew - currentSkew) * 0.16;
        skewVelocity = (skewVelocity + force) * 0.76;
        currentSkew += skewVelocity;

        currentShear += (targetShear - currentShear) * 0.15;
        currentStretch += (targetStretch - currentStretch) * 0.15;

        if (Math.abs(currentSkew) < 0.004 && Math.abs(skewVelocity) < 0.004) {
            currentSkew = 0;
            skewVelocity = 0;
        }
        if (Math.abs(currentShear) < 0.004) currentShear = 0;
        if (Math.abs(currentStretch - 1) < 0.0004) currentStretch = 1;

        const isSettled = currentSkew === 0 && currentShear === 0 && currentStretch === 1;
        const nextTransform = isSettled
            ? ''
            : `skewY(${currentSkew.toFixed(3)}deg) skewX(${currentShear.toFixed(3)}deg) scaleY(${currentStretch.toFixed(4)})`;

        if (nextTransform !== lastWrittenTransform) {
            lastWrittenTransform = nextTransform;
            visibleSkewTargets.forEach((el) => {
                el.style.transform = nextTransform;
            });
        }

        const lenisPending = Boolean(
            lenisInstance &&
            lenisInstance.animate &&
            lenisInstance.animate.isRunning
        );
        const isMoving = lenisPending || Math.abs(rawVelocity) > 0.02 || currentSkew !== 0 || currentShear !== 0 || currentStretch !== 1 || time < scrollActiveUntil;
        if (isMoving) {
            scrollRafId = requestAnimationFrame(rafLoop);
        } else {
            lastRafTime = 0;
            if (isSkewEngaged) {
                isSkewEngaged = false;
                root.classList.remove('is-scrolling');
                visibleSkewTargets.forEach((el) => el.classList.remove('is-skew-active'));
            }
        }
    }
}


// Magnetic buttons, custom cursor, and click sounds
export function initTactileMicroInteractions() {
    // Magnetic buttons and desktop cursor
    if (!prefersReducedMotion) {
        const magneticSelectors = [
            '.button',
            '.header-contact',
            '.brand',
            '.cmd-trigger',
            '.filter-btn',
            '.section-expand-btn',
            '.project-link',
            '.text-link',
            '.toolkit-more',
            '.skill-proof-link',
            '.record-link',
            '.certificate-close',
            '.cert-zoom-btn',
            '.socials a',
            '.colophon a[href="#top"]'
        ].join(', ');

        const magneticElements = document.querySelectorAll(magneticSelectors);
        magneticElements.forEach((el) => {
            el.classList.add('is-magnetic');
            const childSpan = el.querySelector('span[aria-hidden="true"]');
            let elRect = null;
            let magRafId = 0;
            let pendingPullX = 0;
            let pendingPullY = 0;
            let magReset = false;

            function flushMagnetic() {
                magRafId = 0;
                if (magReset) {
                    el.style.transform = '';
                    if (childSpan) childSpan.style.transform = '';
                    return;
                }
                el.style.transform = `translate3d(${pendingPullX.toFixed(2)}px, ${pendingPullY.toFixed(2)}px, 0)`;
                if (childSpan) {
                    childSpan.style.transform = `translate3d(${(pendingPullX * 0.45).toFixed(2)}px, ${(pendingPullY * 0.45).toFixed(2)}px, 0)`;
                }
            }

            el.addEventListener('pointerenter', () => {
                el.classList.add('is-pulling');
                elRect = el.getBoundingClientRect();
            });

            el.addEventListener('pointermove', (e) => {
                if (!elRect) elRect = el.getBoundingClientRect();
                const cx = elRect.left + elRect.width * 0.5;
                const cy = elRect.top + elRect.height * 0.5;
                const dx = (e.clientX - cx) * 0.24;
                const dy = (e.clientY - cy) * 0.32;

                const maxPullX = Math.min(8, elRect.width * 0.12);
                const maxPullY = Math.min(6, elRect.height * 0.22);
                pendingPullX = Math.max(-maxPullX, Math.min(maxPullX, dx));
                pendingPullY = Math.max(-maxPullY, Math.min(maxPullY, dy));
                magReset = false;
                if (!magRafId) magRafId = requestAnimationFrame(flushMagnetic);
            }, { passive: true });

            el.addEventListener('pointerleave', () => {
                el.classList.remove('is-pulling');
                elRect = null;
                magReset = true;
                if (!magRafId) magRafId = requestAnimationFrame(flushMagnetic);
            });
        });

        // Custom crosshair cursor on desktop
        if (window.matchMedia('(pointer: fine)').matches) {
            const cursor = document.createElement('div');
            cursor.className = 'drafting-cursor';
            cursor.setAttribute('aria-hidden', 'true');
            document.body.appendChild(cursor);

            let mouseX = -100;
            let mouseY = -100;
            let curX = -100;
            let curY = -100;
            let active = false;
            let cursorRafId = 0;

            const interactiveHoverSelector = 'a, button, summary, input, .tags li, .skill-chip--filterable, .compass, .vernier-rail, .vernier-waypoint';
            let lastHoverTarget = null;
            let lastHoverResult = false;

            function wakeCursor() {
                if (active && !cursorRafId && !perfState.hidden) {
                    cursorRafId = requestAnimationFrame(updateCursor);
                }
            }

            window.addEventListener('pointermove', (e) => {
                mouseX = e.clientX;
                mouseY = e.clientY;
                if (!active) {
                    active = true;
                    curX = mouseX;
                    curY = mouseY;
                    cursor.style.translate = `${curX.toFixed(2)}px ${curY.toFixed(2)}px`;
                    cursor.classList.add('is-active');
                }
                if (e.target !== lastHoverTarget) {
                    lastHoverTarget = e.target;
                    const nextHover = Boolean(e.target && e.target.closest && e.target.closest(interactiveHoverSelector));
                    if (nextHover !== lastHoverResult) {
                        lastHoverResult = nextHover;
                        cursor.classList.toggle('is-hovering', nextHover);
                    }
                }
                wakeCursor();
            }, { passive: true });

            window.addEventListener('pointerdown', () => {
                cursor.classList.add('is-pressed');
            }, { passive: true });

            window.addEventListener('pointerup', () => {
                cursor.classList.remove('is-pressed');
            }, { passive: true });

            document.addEventListener('mouseleave', () => {
                cursor.classList.remove('is-active');
                active = false;
            });

            function updateCursor() {
                cursorRafId = 0;
                if (!active || perfState.hidden) return;
                curX += (mouseX - curX) * 0.22;
                curY += (mouseY - curY) * 0.22;
                cursor.style.translate = `${curX.toFixed(2)}px ${curY.toFixed(2)}px`;

                if (Math.abs(mouseX - curX) > 0.1 || Math.abs(mouseY - curY) > 0.1) {
                    cursorRafId = requestAnimationFrame(updateCursor);
                }
            }
        }
    }

    // Click sounds and tap ripple
    const tapInteractiveSelector = 'a, button, summary, input, .tags li, .skill-chip--filterable, .compass, .portrait-plate';
    const bespokeSoundSelector = [
        '.portrait-plate',
        '.compass',
        '.filter-btn',
        '.section-expand-btn',
        '.tags li',
        '.skill-chip--filterable',
        '.skill-proof-link[data-jump-filter]',
        '[popovertarget^="certificate-"]',
        '.certificate-close',
        '.cert-zoom-btn',
        '.cert-stage',
        '.cmd-trigger',
        '.cmd-item',
        '.audio-control',
        '.audio-menu',
        '.vernier-waypoint',
        '.vernier-rail'
    ].join(', ');

    window.addEventListener('pointerdown', (e) => {
        if (e.button !== undefined && e.button !== 0) return;

        const target = e.target;
        const isInteractive = Boolean(target && target.closest && target.closest(tapInteractiveSelector));
        const hasBespokeSound = Boolean(target && target.closest && target.closest(bespokeSoundSelector));
        const isMobileOrTouch = e.pointerType === 'touch' || window.matchMedia('(max-width: 47rem), (pointer: coarse)').matches;

        // Ignore non-interactive taps on touch devices
        if (isMobileOrTouch && !isInteractive) return;

        if (!hasBespokeSound) {
            playSound(isInteractive ? 'click' : 'tap');
        }

        if (!prefersReducedMotion) {
            const ripple = document.createElement('span');
            ripple.className = 'tap-ripple';
            ripple.setAttribute('aria-hidden', 'true');
            ripple.style.left = `${e.clientX}px`;
            ripple.style.top = `${e.clientY}px`;
            document.body.appendChild(ripple);
            ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
        }
    }, { passive: true });

    // Subtle hover ticks on desktop
    if (window.matchMedia('(pointer: fine)').matches) {
        const hoverDetentSelector = 'a, button, summary, .tags li, .skill-chip--filterable, .vernier-waypoint';
        let lastHoveredControl = null;

        document.addEventListener('pointerover', (e) => {
            if (e.pointerType && e.pointerType !== 'mouse') return;
            const el = e.target && e.target.closest ? e.target.closest(hoverDetentSelector) : null;
            if (el && el !== lastHoveredControl) {
                lastHoveredControl = el;
                playSound('hover');
            }
        }, { passive: true });

        document.addEventListener('pointerout', (e) => {
            if (!lastHoveredControl) return;
            const nextEl = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest(hoverDetentSelector) : null;
            if (nextEl !== lastHoveredControl) {
                lastHoveredControl = null;
            }
        }, { passive: true });
    }
}


// Paper grain overlay and dark/light header state
export function initAtmosphericPolish() {
    // Paper grain overlay
    const atmosphere = document.createElement('div');
    atmosphere.className = 'paper-atmosphere';
    atmosphere.setAttribute('aria-hidden', 'true');

    // Generate 180x180 noise tile once
    try {
        const grainSize = 180;
        const grainCanvas = document.createElement('canvas');
        grainCanvas.width = grainSize;
        grainCanvas.height = grainSize;
        const grainCtx = grainCanvas.getContext('2d');
        if (grainCtx) {
            const imgData = grainCtx.createImageData(grainSize, grainSize);
            const pixels = imgData.data;
            for (let i = 0; i < pixels.length; i += 4) {
                pixels[i] = 25;
                pixels[i + 1] = 60;
                pixels[i + 2] = 50;
                pixels[i + 3] = Math.floor(Math.random() * 13); // 0..12 (~4.7% max alpha)
            }
            grainCtx.putImageData(imgData, 0, 0);
            const dataUrl = grainCanvas.toDataURL('image/png');
            atmosphere.style.backgroundImage = `url(${dataUrl})`;
        }
    } catch (_) {
        // Skip if canvas isn't available
    }

    document.body.appendChild(atmosphere);

    // Switch header theme over dark sections
    const header = document.querySelector('.site-header');
    const darkSections = Array.from(document.querySelectorAll('.toolkit, .field-record, .footer'));
    if (!header || darkSections.length === 0) return;

    let headerProbeOffset = 0;
    let darkZones = [];
    let lastOverDark = null;
    let ticking = false;

    function cacheHeaderZones() {
        const scrollY = window.scrollY;
        const headerRect = header.getBoundingClientRect();
        headerProbeOffset = headerRect.top + headerRect.height * 0.55;
        darkZones = darkSections.map((sec) => {
            const r = sec.getBoundingClientRect();
            return {
                top: r.top + scrollY,
                bottom: r.bottom + scrollY
            };
        });
        updateHeaderTheme();
    }

    function updateHeaderTheme() {
        ticking = false;
        const probeDocY = window.scrollY + headerProbeOffset;

        let overDark = false;
        for (let i = 0; i < darkZones.length; i++) {
            const zone = darkZones[i];
            if (zone.top <= probeDocY && zone.bottom >= probeDocY) {
                overDark = true;
                break;
            }
        }

        if (overDark !== lastOverDark) {
            lastOverDark = overDark;
            header.classList.toggle('is-dark-surface', overDark);
        }
    }

    cacheHeaderZones();
    window.addEventListener('scroll', () => {
        if (!ticking) {
            ticking = true;
            requestAnimationFrame(updateHeaderTheme);
        }
    }, { passive: true });
    onLayoutChange(cacheHeaderZones);
    if (typeof ResizeObserver === 'function') {
        new ResizeObserver(cacheHeaderZones).observe(header);
    }
}


// Image decode reveal, prefetching, and service worker
export function initImageCachingAndPrefetch() {
    // Fade in uncached images after decode
    document.querySelectorAll('.browser-frame img, .certificate-viewer img').forEach((img) => {
        if (img.complete && img.naturalWidth > 0) {
            img.classList.add('is-loaded');
            return;
        }
        img.classList.add('is-decoding');
        const markLoaded = () => {
            img.classList.remove('is-decoding');
            img.classList.add('is-loaded');
        };
        if (typeof img.decode === 'function') {
            img.decode().then(markLoaded).catch(() => {
                img.addEventListener('load', markLoaded, { once: true });
                img.addEventListener('error', markLoaded, { once: true });
            });
        } else {
            img.addEventListener('load', markLoaded, { once: true });
            img.addEventListener('error', markLoaded, { once: true });
        }
    });

    const prefetchedUrls = new Set();
    function prefetchImage(src) {
        if (!src || prefetchedUrls.has(src)) return;
        prefetchedUrls.add(src);
        const preImg = new Image();
        preImg.decoding = 'async';
        preImg.src = src;
    }

    // Preload certificate image on hover/focus
    document.querySelectorAll('[popovertarget^="certificate-"]').forEach((btn) => {
        const targetId = btn.getAttribute('popovertarget');
        const viewer = targetId ? document.getElementById(targetId) : null;
        const img = viewer ? viewer.querySelector('img') : null;
        if (!img) return;
        const src = img.getAttribute('src');
        const warm = () => {
            img.loading = 'eager';
            prefetchImage(src);
        };
        btn.addEventListener('pointerenter', warm, { once: true, passive: true });
        btn.addEventListener('focus', warm, { once: true, passive: true });
    });

    // Idle prefetch for certificate images
    const scheduleIdlePrefetch = () => {
        if (navigator.connection && navigator.connection.saveData) return;
        const run = () => {
            document.querySelectorAll('.certificate-viewer img').forEach((img) => {
                img.loading = 'eager';
                prefetchImage(img.getAttribute('src'));
            });
        };
        if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(run, { timeout: 2500 });
        } else {
            setTimeout(run, 1200);
        }
    };

    if (document.readyState === 'complete') {
        scheduleIdlePrefetch();
    } else {
        window.addEventListener('load', scheduleIdlePrefetch, { once: true });
    }

    // Register service worker
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js').catch(() => {});
        }, { once: true });
    }
}

