// Shared UI, layout, and performance helpers

export const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function playSound(eventName, opts) {
    if (window.FieldAudio && typeof window.FieldAudio.play === 'function') {
        window.FieldAudio.play(eventName, opts);
    }
}

// Toast and clipboard helpers
let sharedToastEl = null;
let sharedToastTimer = null;

export function showToast(msg) {
    if (!sharedToastEl) {
        sharedToastEl = document.createElement('div');
        sharedToastEl.className = 'field-toast';
        sharedToastEl.setAttribute('role', 'status');
        sharedToastEl.setAttribute('aria-live', 'polite');
        document.body.appendChild(sharedToastEl);
    }
    sharedToastEl.textContent = msg;
    sharedToastEl.classList.add('is-visible');
    clearTimeout(sharedToastTimer);
    sharedToastTimer = setTimeout(() => sharedToastEl.classList.remove('is-visible'), 2800);
}

export async function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (_) {
            // Fall back to execCommand below
        }
    }
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.pointerEvents = 'none';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
    } catch (_) {
        return false;
    }
}

// Performance and visibility state
export const perfState = {
    hidden: document.hidden,
    lowPower: false,
    visibilityListeners: new Set(),
    lowPowerListeners: new Set()
};

function enableLowPowerMode() {
    if (perfState.lowPower) return;
    perfState.lowPower = true;
    document.documentElement.classList.add('is-low-power');
    perfState.lowPowerListeners.forEach((cb) => cb(true));
}

document.addEventListener('visibilitychange', () => {
    perfState.hidden = document.hidden;
    perfState.visibilityListeners.forEach((cb) => cb(!perfState.hidden));
});

// Enable low-power mode on low battery
if (typeof navigator.getBattery === 'function') {
    navigator.getBattery().then((battery) => {
        const checkBattery = () => {
            if (!battery.charging && battery.level <= 0.35) {
                enableLowPowerMode();
            }
        };
        checkBattery();
        battery.addEventListener('chargingchange', checkBattery);
        battery.addEventListener('levelchange', checkBattery);
    }).catch(() => {});
}

// Sample initial frames to detect slow devices
if (!prefersReducedMotion) {
    let slowFrames = 0;
    let windowSamples = 0;
    let totalSamples = 0;
    let lastSample = performance.now();
    function sampleFrameBudget(now) {
        if (perfState.lowPower) return;
        const dt = now - lastSample;
        lastSample = now;
        if (!perfState.hidden && dt < 150) {
            windowSamples++;
            totalSamples++;
            if (dt > 26) slowFrames++;
            if (windowSamples >= 30) {
                if (slowFrames >= 14) {
                    enableLowPowerMode();
                    return;
                }
                windowSamples = 0;
                slowFrames = 0;
            }
        }
        if (totalSamples < 180) {
            requestAnimationFrame(sampleFrameBudget);
        }
    }
    requestAnimationFrame(sampleFrameBudget);
}

// Shared resize/layout listener
const layoutListeners = new Set();
let layoutRafId = 0;
export function scheduleLayoutRefresh() {
    if (layoutRafId) return;
    layoutRafId = requestAnimationFrame(() => {
        layoutRafId = 0;
        layoutListeners.forEach((cb) => cb());
    });
}
export function onLayoutChange(cb) {
    layoutListeners.add(cb);
}
window.addEventListener('resize', scheduleLayoutRefresh, { passive: true });
if (typeof ResizeObserver === 'function') {
    new ResizeObserver(scheduleLayoutRefresh).observe(document.documentElement);
}
if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleLayoutRefresh).catch(() => {});
}

// Shared scroll bridge populated by scroll.js
export const scrollBridge = {
    getVelocity: () => 0,
    scrollTo: (target, options = {}) => {
        const y = typeof target === 'number'
            ? target
            : Math.max(0, target.getBoundingClientRect().top + window.scrollY + (options.offset || 0));
        window.scrollTo({
            top: y,
            behavior: options.immediate || prefersReducedMotion ? 'auto' : 'smooth'
        });
    },
    wake: () => {},
    resize: () => {}
};
