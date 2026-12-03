// Three.js bare original 3D language icons peeking beside #skills boxes on scroll
import { SKILL_ICONS } from './skills-icons.js';
import { prefersReducedMotion, perfState, onLayoutChange } from './core.js';

const THREE_CDN_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const FLANK_NODES = [
    // Left flank (side: -1)
    { key: 'html5', domain: 'frontend', side: -1, rowIdx: 0, yFrac: 0.16, outBias: 0.18 },
    { key: 'css3', domain: 'frontend', side: -1, rowIdx: 1, yFrac: 0.33, outBias: 0.56 },
    { key: 'javascript', domain: 'frontend', side: -1, rowIdx: 2, yFrac: 0.50, outBias: 0.08 },
    { key: 'typescript', domain: 'frontend', side: -1, rowIdx: 3, yFrac: 0.67, outBias: 0.52 },
    { key: 'react', domain: 'frontend', side: -1, rowIdx: 4, yFrac: 0.84, outBias: 0.20 },
    // Right flank (side: +1)
    { key: 'php', domain: 'backend', side: 1, rowIdx: 0, yFrac: 0.17, outBias: 0.22 },
    { key: 'mysql', domain: 'backend', side: 1, rowIdx: 1, yFrac: 0.34, outBias: 0.58 },
    { key: 'python', domain: 'backend', side: 1, rowIdx: 2, yFrac: 0.51, outBias: 0.10 },
    { key: 'nodejs', domain: 'backend', side: 1, rowIdx: 3, yFrac: 0.68, outBias: 0.54 },
    { key: 'git', domain: 'tools', side: 1, rowIdx: 4, yFrac: 0.85, outBias: 0.24 }
];

function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
}

function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
}

function lerp(a, b, t) {
    return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
    const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
    return t * t * (3 - 2 * t);
}

function easeOutBackLite(t) {
    const c = clamp01(t) - 1;
    const s = 0.85;
    return 1 + c * c * ((s + 1) * c + s);
}

function easeInCubic(t) {
    const c = clamp01(t);
    return c * c * c;
}

function computeScrollTargets(skillsSection) {
    const rect = skillsSection.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const headerH = 74;
    const enterTarget = clamp01((vh * 0.94 - rect.top) / Math.max(1, vh * 0.70));
    const exitTarget = clamp01((vh * 0.78 - rect.bottom) / Math.max(120, vh * 0.64 - headerH));
    const sectionFrac = clamp01((vh * 0.5 - rect.top) / Math.max(1, rect.height));
    return { enterTarget, exitTarget, sectionFrac };
}

function computeFlankMetrics(stickyEl, gridEl) {
    const stickyRect = stickyEl.getBoundingClientRect();
    const gridRect = gridEl.getBoundingClientRect();
    const W = stickyRect.width;
    const H = stickyRect.height;

    if (W < 1024 || H < 220) {
        return { visible: false, W, H };
    }

    const gridLeftPx = gridRect.left - stickyRect.left;
    const gridRightPx = gridRect.right - stickyRect.left;
    const leftMarginPx = gridLeftPx;
    const rightMarginPx = W - gridRightPx;
    const usableMarginPx = Math.min(leftMarginPx, Math.max(0, rightMarginPx - 22));

    if (usableMarginPx < 24) {
        return { visible: false, W, H };
    }

    const fov = 34;
    const camZ = 12;
    const worldH = 2 * Math.tan((fov * Math.PI) / 360) * camZ;
    const worldW = worldH * (W / H);
    const pxToWorld = worldH / H;

    const tilePx = clamp(usableMarginPx * 0.78, 42, 92);
    const tileWorldScale = (tilePx * pxToWorld) / 1.24;
    const extraGutterPx = Math.min(150, Math.max(0, usableMarginPx - tilePx * 1.15));
    const gapFromBox = tilePx * 0.54 + (usableMarginPx < 64 ? 5 : 10);

    const toWorldX = (px) => ((px / W) - 0.5) * worldW;
    const toWorldY = (py) => (0.5 - (py / H)) * worldH;

    const slots = FLANK_NODES.map((item) => {
        const hiddenPx = item.side < 0
            ? gridLeftPx + tilePx * 0.58
            : gridRightPx - tilePx * 0.58;

        let restPx;
        if (item.side < 0) {
            const minLeftPx = tilePx * 0.52 + 6;
            const rawLeftPx = gridLeftPx - gapFromBox - extraGutterPx * item.outBias;
            restPx = Math.max(minLeftPx, Math.min(gridLeftPx - tilePx * 0.42, rawLeftPx));
        } else {
            const maxRightPx = W - 22 - tilePx * 0.52;
            const rawRightPx = gridRightPx + gapFromBox + extraGutterPx * item.outBias;
            restPx = Math.min(maxRightPx, Math.max(gridRightPx + tilePx * 0.42, rawRightPx));
        }

        const py = item.yFrac * H;
        return {
            hiddenX: toWorldX(hiddenPx),
            restX: toWorldX(restPx),
            restY: toWorldY(py),
            baseZ: -item.outBias * 0.9,
            tilePx,
            hiddenPx,
            restPx,
            py
        };
    });

    return {
        visible: true,
        W,
        H,
        fov,
        camZ,
        tileWorldScale,
        slots
    };
}

function createBareIconTextures(THREE, item, maxAnisotropy) {
    const faceSize = 512;
    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = faceSize;
    faceCanvas.height = faceSize;
    const faceCtx = faceCanvas.getContext('2d');

    const shadowSize = 256;
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = shadowSize;
    shadowCanvas.height = shadowSize;
    const shadowCtx = shadowCanvas.getContext('2d');

    const faceTex = new THREE.CanvasTexture(faceCanvas);
    faceTex.colorSpace = THREE.SRGBColorSpace;
    faceTex.anisotropy = Math.min(8, maxAnisotropy || 4);

    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    shadowTex.colorSpace = THREE.SRGBColorSpace;
    shadowTex.anisotropy = 2;

    const rawSvg = SKILL_ICONS[item.key];
    if (rawSvg) {
        const standaloneSvg = rawSvg
            .replace(/<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"')
            .replace(/currentColor/g, '#193c32')
            .replace(/var\(--icon-react,\s*#087EA4\)/g, '#087EA4')
            .replace(/width="18"\s+height="18"/, 'width="440" height="440"');

        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
            // Bare icon face on fully transparent 512x512 canvas
            faceCtx.clearRect(0, 0, faceSize, faceSize);
            faceCtx.drawImage(img, 36, 36, 440, 440);
            faceTex.needsUpdate = true;

            // Soft silhouette shadow on transparent 256x256 canvas
            shadowCtx.clearRect(0, 0, shadowSize, shadowSize);
            shadowCtx.save();
            if ('filter' in shadowCtx) {
                shadowCtx.filter = 'blur(8px)';
            }
            shadowCtx.drawImage(img, 20, 20, 216, 216);
            shadowCtx.restore();
            shadowCtx.save();
            shadowCtx.globalCompositeOperation = 'source-in';
            shadowCtx.fillStyle = 'rgba(25, 60, 50, 0.24)';
            shadowCtx.fillRect(0, 0, shadowSize, shadowSize);
            shadowCtx.restore();
            shadowTex.needsUpdate = true;
        };
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(standaloneSvg)}`;
    }

    return { faceTex, shadowTex };
}

function initCss3DFallback(flanksEl, stickyEl, skillsSection, gridEl) {
    const fallbackEl = flanksEl.querySelector('.skills-3d-fallback');
    if (!fallbackEl) return;

    flanksEl.classList.add('is-css-fallback');
    let activeDomain = 'all';
    let enterSmooth = prefersReducedMotion ? 1 : 0;
    let exitSmooth = 0;
    let lastTime = performance.now();
    let isNearViewport = false;
    let rafId = 0;
    let cachedMetrics = computeFlankMetrics(stickyEl, gridEl);

    const cards = FLANK_NODES.map((item, idx) => {
        const el = document.createElement('div');
        el.className = 'skills-3d-fallback__tile';
        el.innerHTML = `<span class="skills-3d-fallback__icon">${SKILL_ICONS[item.key] || ''}</span>`;
        fallbackEl.appendChild(el);
        return { item, idx, el };
    });

    function refreshMetrics() {
        cachedMetrics = computeFlankMetrics(stickyEl, gridEl);
    }

    onLayoutChange(refreshMetrics);
    if (typeof ResizeObserver === 'function') {
        new ResizeObserver(refreshMetrics).observe(stickyEl);
        new ResizeObserver(refreshMetrics).observe(gridEl);
    }

    function applyFrame(now) {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
        lastTime = now;
        const timeSec = now * 0.001;

        if (!cachedMetrics.visible) {
            fallbackEl.style.display = 'none';
            return;
        }
        fallbackEl.style.display = '';

        const { enterTarget, exitTarget, sectionFrac } = computeScrollTargets(skillsSection);
        if (prefersReducedMotion) {
            enterSmooth = 1;
            exitSmooth = 0;
        } else {
            const damp = 1 - Math.exp(-dt * 10);
            enterSmooth += (enterTarget - enterSmooth) * damp;
            exitSmooth += (exitTarget - exitSmooth) * damp;
        }

        cards.forEach(({ item, idx, el }) => {
            const slot = cachedMetrics.slots[idx];
            if (!slot) return;

            const stagger = item.rowIdx * 0.065;
            const enterP = prefersReducedMotion ? 1 : easeOutBackLite(smoothstep(stagger, 0.66 + stagger, enterSmooth));
            const exitP = prefersReducedMotion ? 0 : easeInCubic(smoothstep(stagger * 0.9, 0.72 + stagger * 0.9, exitSmooth));
            const presence = clamp01(enterP * (1 - exitP));

            const matchesDomain = activeDomain === 'all' || item.domain === activeDomain;
            const domainDim = activeDomain === 'hardware' ? 0.25 : (matchesDomain ? 1 : 0.28);
            const domainTuck = activeDomain === 'all' || matchesDomain ? 0 : -item.side * 22;

            const alpha = smoothstep(0.05, 0.75, enterP) * (1 - smoothstep(0.12, 0.92, exitP)) * domainDim;
            if (alpha <= 0.01) {
                el.style.opacity = '0';
                return;
            }

            const basePx = lerp(slot.hiddenPx, slot.restPx, enterP) - item.side * exitP * Math.abs(slot.restPx - slot.hiddenPx) * 1.15 + domainTuck;
            const floatY = prefersReducedMotion ? 0 : Math.sin(timeSec * 1.3 + idx * 0.8) * 5 * presence;
            const parallaxY = (0.5 - sectionFrac) * 18;
            const py = slot.py + floatY + parallaxY + (1 - enterP) * 26 - exitP * 32;
            const rotY = -item.side * 16 + (1 - enterP) * (-item.side * 48) + exitP * (item.side * 52);
            const scale = (0.58 + 0.42 * enterP) * (1 - 0.52 * exitP) * (matchesDomain && activeDomain !== 'all' ? 1.08 : 1);

            el.style.width = `${slot.tilePx.toFixed(1)}px`;
            el.style.height = `${slot.tilePx.toFixed(1)}px`;
            el.style.opacity = alpha.toFixed(3);
            el.style.transform = `translate3d(${(basePx - slot.tilePx * 0.5).toFixed(1)}px, ${(py - slot.tilePx * 0.5).toFixed(1)}px, 0) rotateY(${rotY.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
        });
    }

    function tick(now) {
        rafId = 0;
        if (!isNearViewport || perfState.hidden) return;
        applyFrame(now);
        if (!prefersReducedMotion) rafId = requestAnimationFrame(tick);
    }

    function startLoop() {
        if (prefersReducedMotion) {
            applyFrame(performance.now());
            return;
        }
        if (!rafId && isNearViewport && !perfState.hidden) {
            lastTime = performance.now();
            rafId = requestAnimationFrame(tick);
        }
    }

    function stopLoop() {
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
        }
    }

    window.addEventListener('field:skill-domain', (e) => {
        activeDomain = e.detail?.domain || 'all';
        if (prefersReducedMotion) applyFrame(performance.now());
    });

    if (typeof IntersectionObserver === 'function') {
        const obs = new IntersectionObserver((entries) => {
            isNearViewport = entries[0].isIntersecting;
            if (isNearViewport) startLoop();
            else stopLoop();
        }, { rootMargin: '240px 0px' });
        obs.observe(skillsSection);
    } else {
        isNearViewport = true;
        startLoop();
    }

    perfState.visibilityListeners.add((visible) => {
        if (visible && isNearViewport) startLoop();
        else stopLoop();
    });
}

export function initSkills3DShowcase() {
    const skillsSection = document.querySelector('#skills');
    const flanksEl = document.querySelector('[data-skills-3d]');
    const stickyEl = flanksEl ? flanksEl.querySelector('.skills-3d-flanks__sticky') : null;
    const canvas = flanksEl ? flanksEl.querySelector('.skills-3d-canvas') : null;
    const gridEl = skillsSection ? skillsSection.querySelector('.skills-grid') : null;
    if (!skillsSection || !flanksEl || !stickyEl || !canvas || !gridEl) return;

    import(THREE_CDN_URL)
        .then((THREE) => {
            let renderer;
            try {
                renderer = new THREE.WebGLRenderer({
                    canvas,
                    alpha: true,
                    antialias: !perfState.lowPower,
                    powerPreference: 'high-performance'
                });
            } catch (_) {
                initCss3DFallback(flanksEl, stickyEl, skillsSection, gridEl);
                return;
            }

            if (!renderer || !renderer.getContext()) {
                initCss3DFallback(flanksEl, stickyEl, skillsSection, gridEl);
                return;
            }

            renderer.outputColorSpace = THREE.SRGBColorSpace;

            const maxAnisotropy = renderer.capabilities.getMaxAnisotropy
                ? renderer.capabilities.getMaxAnisotropy()
                : 4;

            const scene = new THREE.Scene();
            const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 60);
            camera.position.set(0, 0, 12);

            const iconPlaneGeo = new THREE.PlaneGeometry(1.24, 1.24);
            const shadowPlaneGeo = new THREE.PlaneGeometry(1.36, 1.36);
            const depthOffsets = [0.04, 0.02, 0.0, -0.02, -0.04, -0.06];

            const icons = FLANK_NODES.map((item, idx) => {
                const group = new THREE.Group();
                const { faceTex, shadowTex } = createBareIconTextures(THREE, item, maxAnisotropy);

                const faceMat = new THREE.MeshBasicMaterial({
                    map: faceTex,
                    transparent: true,
                    alphaTest: 0.04,
                    opacity: 0,
                    side: THREE.DoubleSide
                });
                const faceMesh = new THREE.Mesh(iconPlaneGeo, faceMat);
                faceMesh.position.z = 0.06;
                group.add(faceMesh);

                const depthMat = new THREE.MeshBasicMaterial({
                    map: faceTex,
                    color: 0x52685d,
                    transparent: true,
                    alphaTest: 0.14,
                    opacity: 0,
                    side: THREE.DoubleSide
                });
                depthOffsets.forEach((zPos) => {
                    const sliceMesh = new THREE.Mesh(iconPlaneGeo, depthMat);
                    sliceMesh.position.z = zPos;
                    group.add(sliceMesh);
                });

                const shadowMat = new THREE.MeshBasicMaterial({
                    map: shadowTex,
                    transparent: true,
                    opacity: 0,
                    depthWrite: false
                });
                const shadowMesh = new THREE.Mesh(shadowPlaneGeo, shadowMat);
                shadowMesh.position.z = -0.18;
                group.add(shadowMesh);

                scene.add(group);

                return {
                    index: idx,
                    item,
                    group,
                    faceMat,
                    depthMat,
                    shadowMat,
                    hiddenX: 0,
                    restX: 0,
                    restY: 0,
                    baseZ: 0,
                    domainWeight: 1
                };
            });

            let metrics = { visible: false, W: 1, H: 1, tileWorldScale: 1, slots: [] };

            function syncLayoutAndSize() {
                metrics = computeFlankMetrics(stickyEl, gridEl);
                if (!metrics.visible) {
                    renderer.setSize(1, 1, false);
                    return;
                }

                const dpr = Math.min(window.devicePixelRatio || 1, perfState.lowPower ? 1.25 : 2);
                renderer.setPixelRatio(dpr);
                renderer.setSize(metrics.W, metrics.H, false);

                camera.fov = metrics.fov;
                camera.aspect = metrics.W / Math.max(1, metrics.H);
                camera.position.z = metrics.camZ;
                camera.updateProjectionMatrix();

                metrics.slots.forEach((slot, i) => {
                    const t = icons[i];
                    if (!t) return;
                    t.hiddenX = slot.hiddenX;
                    t.restX = slot.restX;
                    t.restY = slot.restY;
                    t.baseZ = slot.baseZ;
                });
            }

            syncLayoutAndSize();
            onLayoutChange(syncLayoutAndSize);
            if (typeof ResizeObserver === 'function') {
                new ResizeObserver(syncLayoutAndSize).observe(stickyEl);
                new ResizeObserver(syncLayoutAndSize).observe(gridEl);
            }

            // Subtle window-wide pointer parallax while #skills is near viewport
            let activeDomain = 'all';
            let pointerNormX = 0;
            let pointerNormY = 0;
            let smoothPtrX = 0;
            let smoothPtrY = 0;
            let isNearViewport = false;

            window.addEventListener('pointermove', (e) => {
                if (!isNearViewport || !metrics.visible) return;
                const vw = window.innerWidth || 1;
                const vh = window.innerHeight || 1;
                pointerNormX = (e.clientX / vw - 0.5) * 2;
                pointerNormY = (e.clientY / vh - 0.5) * 2;
            }, { passive: true });

            window.addEventListener('field:skill-domain', (e) => {
                activeDomain = e.detail?.domain || 'all';
                if (prefersReducedMotion) renderFrame(performance.now());
            });

            let enterSmooth = prefersReducedMotion ? 1 : computeScrollTargets(skillsSection).enterTarget;
            let exitSmooth = prefersReducedMotion ? 0 : computeScrollTargets(skillsSection).exitTarget;
            let lastTime = performance.now();
            let rafId = 0;

            function renderFrame(now) {
                if (!metrics.visible) {
                    for (let i = 0; i < icons.length; i++) {
                        icons[i].group.visible = false;
                    }
                    return;
                }

                const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
                lastTime = now;
                const timeSec = now * 0.001;

                const { enterTarget, exitTarget, sectionFrac } = computeScrollTargets(skillsSection);
                if (prefersReducedMotion) {
                    enterSmooth = 1;
                    exitSmooth = 0;
                } else {
                    const damp = 1 - Math.exp(-dt * 10);
                    enterSmooth += (enterTarget - enterSmooth) * damp;
                    exitSmooth += (exitTarget - exitSmooth) * damp;
                }

                const ptrDamp = 1 - Math.exp(-dt * 7);
                smoothPtrX += (pointerNormX - smoothPtrX) * ptrDamp;
                smoothPtrY += (pointerNormY - smoothPtrY) * ptrDamp;

                const subtleScrollParallax = prefersReducedMotion ? 0 : (0.5 - sectionFrac) * 0.32;

                for (let i = 0; i < icons.length; i++) {
                    const t = icons[i];
                    const item = t.item;
                    const side = item.side;
                    const stagger = item.rowIdx * 0.065;

                    const enterP = prefersReducedMotion
                        ? 1
                        : easeOutBackLite(smoothstep(stagger, 0.66 + stagger, enterSmooth));
                    const exitP = prefersReducedMotion
                        ? 0
                        : easeInCubic(smoothstep(stagger * 0.9, 0.72 + stagger * 0.9, exitSmooth));
                    const presence = clamp01(enterP * (1 - exitP));

                    const matchesDomain = activeDomain === 'all' || item.domain === activeDomain;
                    const targetDomain = activeDomain === 'hardware'
                        ? 0.25
                        : (matchesDomain ? 1.0 : 0.28);
                    t.domainWeight += (targetDomain - t.domainWeight) * (1 - Math.exp(-dt * 8));

                    const alpha = smoothstep(0.05, 0.75, enterP) * (1 - smoothstep(0.12, 0.92, exitP)) * t.domainWeight;
                    const visible = alpha > 0.01;
                    t.group.visible = visible;
                    if (!visible) continue;

                    // Peek out from behind box edge -> rest in side gutter -> retract & vanish out
                    const domainTuckX = (activeDomain === 'all' || matchesDomain) ? 0 : -side * 0.38;
                    const domainForwardX = (activeDomain !== 'all' && activeDomain !== 'hardware' && matchesDomain) ? side * 0.14 : 0;
                    const posX = lerp(t.hiddenX, t.restX, enterP) - side * exitP * (Math.abs(t.restX - t.hiddenX) * 1.15) + domainTuckX + domainForwardX;

                    const organicFloatY = prefersReducedMotion ? 0 : Math.sin(timeSec * 1.35 + i * 0.85) * 0.09 * presence;
                    const posY = t.restY + subtleScrollParallax + organicFloatY + exitP * 0.65 - (1 - enterP) * 0.55;

                    const domainZ = activeDomain === 'all'
                        ? 0
                        : (activeDomain === 'hardware' ? -0.9 : (matchesDomain ? 0.55 : -1.05));
                    const posZ = t.baseZ - (1 - enterP) * 2.2 - exitP * 2.6 + domainZ;

                    t.group.position.set(posX, posY, posZ);

                    // Turn smoothly from tucked edge-on to angled 3D presentation, then edge-on away
                    const idleTiltX = prefersReducedMotion ? 0 : Math.cos(timeSec * 1.05 + i * 0.7) * 0.05 * presence;
                    const rotX = (1 - enterP) * 0.38 - exitP * 0.42 + idleTiltX - smoothPtrY * 0.12;
                    const rotY = -side * 0.28 + (1 - enterP) * (-side * 0.87) + exitP * (side * 1.15) + smoothPtrX * 0.18;
                    const rotZ = (1 - enterP) * (side * 0.22) - exitP * (side * 0.26) - side * 0.04;

                    t.group.rotation.set(rotX, rotY, rotZ);

                    const domainScale = activeDomain === 'all'
                        ? 1.0
                        : (activeDomain === 'hardware' ? 0.88 : (matchesDomain ? 1.08 : 0.86));
                    const finalScale = (0.58 + 0.42 * enterP) * (1 - 0.52 * exitP) * metrics.tileWorldScale * domainScale;
                    t.group.scale.setScalar(finalScale);

                    const writeDepth = alpha > 0.85;
                    t.faceMat.opacity = alpha;
                    t.depthMat.opacity = alpha;
                    t.shadowMat.opacity = alpha * 0.72;
                    t.faceMat.depthWrite = writeDepth;
                    t.depthMat.depthWrite = writeDepth;
                }

                renderer.render(scene, camera);
            }

            function tick(now) {
                rafId = 0;
                if (!isNearViewport || perfState.hidden) return;
                renderFrame(now);
                if (!prefersReducedMotion) {
                    rafId = requestAnimationFrame(tick);
                }
            }

            function startLoop() {
                if (prefersReducedMotion) {
                    renderFrame(performance.now());
                    return;
                }
                if (!rafId && isNearViewport && !perfState.hidden) {
                    lastTime = performance.now();
                    rafId = requestAnimationFrame(tick);
                }
            }

            function stopLoop() {
                if (rafId) {
                    cancelAnimationFrame(rafId);
                    rafId = 0;
                }
            }

            if (typeof IntersectionObserver === 'function') {
                const obs = new IntersectionObserver((entries) => {
                    isNearViewport = entries[0].isIntersecting;
                    if (isNearViewport) startLoop();
                    else stopLoop();
                }, { rootMargin: '240px 0px' });
                obs.observe(skillsSection);
            } else {
                isNearViewport = true;
                startLoop();
            }

            perfState.visibilityListeners.add((visible) => {
                if (visible && isNearViewport) startLoop();
                else stopLoop();
            });

            perfState.lowPowerListeners.add(() => {
                syncLayoutAndSize();
            });
        })
        .catch(() => {
            initCss3DFallback(flanksEl, stickyEl, skillsSection, gridEl);
        });
}
