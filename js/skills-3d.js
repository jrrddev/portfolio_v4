// Three.js 3D language icons peeking beside #skills boxes on scroll
import { SKILL_ICONS } from './skills-icons.js';
import { prefersReducedMotion, perfState, onLayoutChange } from './core.js';

const THREE_CDN_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const FLANK_NODES = [
    // Left flank (side: -1)
    { key: 'html5', short: 'HTML5', label: 'HTML5', domain: 'frontend', tier: 'core', accent: '#E34F26', side: -1, rowIdx: 0, yFrac: 0.16, outBias: 0.18 },
    { key: 'css3', short: 'CSS3', label: 'CSS3', domain: 'frontend', tier: 'core', accent: '#1572B6', side: -1, rowIdx: 1, yFrac: 0.33, outBias: 0.56 },
    { key: 'javascript', short: 'JS', label: 'JavaScript (ES6+)', domain: 'frontend', tier: 'core', accent: '#E5B800', side: -1, rowIdx: 2, yFrac: 0.50, outBias: 0.08 },
    { key: 'typescript', short: 'TS', label: 'TypeScript', domain: 'frontend', tier: 'core', accent: '#3178C6', side: -1, rowIdx: 3, yFrac: 0.67, outBias: 0.52 },
    { key: 'react', short: 'REACT', label: 'React', domain: 'frontend', tier: 'core', accent: '#087EA4', side: -1, rowIdx: 4, yFrac: 0.84, outBias: 0.20 },
    // Right flank (side: +1)
    { key: 'php', short: 'PHP', label: 'PHP', domain: 'backend', tier: 'core', accent: '#777BB4', side: 1, rowIdx: 0, yFrac: 0.17, outBias: 0.22 },
    { key: 'mysql', short: 'MYSQL', label: 'MySQL', domain: 'backend', tier: 'core', accent: '#00758F', side: 1, rowIdx: 1, yFrac: 0.34, outBias: 0.58 },
    { key: 'python', short: 'PYTHON', label: 'Python', domain: 'backend', tier: 'working', accent: '#3776AB', side: 1, rowIdx: 2, yFrac: 0.51, outBias: 0.10 },
    { key: 'nodejs', short: 'NODE', label: 'Node.js', domain: 'backend', tier: 'working', accent: '#5FA04E', side: 1, rowIdx: 3, yFrac: 0.68, outBias: 0.54 },
    { key: 'git', short: 'GIT', label: 'Git', domain: 'tools', tier: 'core', accent: '#F05032', side: 1, rowIdx: 4, yFrac: 0.85, outBias: 0.24 }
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
    const usableMarginPx = Math.min(leftMarginPx, Math.max(0, rightMarginPx - 34));

    if (usableMarginPx < 44) {
        return { visible: false, W, H };
    }

    const fov = 34;
    const camZ = 12;
    const worldH = 2 * Math.tan((fov * Math.PI) / 360) * camZ;
    const worldW = worldH * (W / H);
    const pxToWorld = worldH / H;

    const tilePx = clamp(usableMarginPx * 0.68, 58, 92);
    const tileWorldScale = (tilePx * pxToWorld) / 1.24;
    const extraGutterPx = Math.min(150, Math.max(0, usableMarginPx - tilePx * 1.15));
    const gapFromBox = tilePx * 0.56 + 10;

    const toWorldX = (px) => ((px / W) - 0.5) * worldW;
    const toWorldY = (py) => (0.5 - (py / H)) * worldH;

    const slots = FLANK_NODES.map((item) => {
        const hiddenPx = item.side < 0
            ? gridLeftPx + tilePx * 0.58
            : gridRightPx - tilePx * 0.58;

        let restPx;
        if (item.side < 0) {
            const minLeftPx = tilePx * 0.56 + 10;
            const rawLeftPx = gridLeftPx - gapFromBox - extraGutterPx * item.outBias;
            restPx = Math.max(minLeftPx, Math.min(gridLeftPx - tilePx * 0.42, rawLeftPx));
        } else {
            const maxRightPx = W - 38 - tilePx * 0.56;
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

function createRoundedRectShape(THREE, width, height, radius) {
    const shape = new THREE.Shape();
    const hw = width * 0.5;
    const hh = height * 0.5;
    const r = Math.min(radius, hw, hh);
    shape.moveTo(-hw + r, -hh);
    shape.lineTo(hw - r, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
    shape.lineTo(hw, hh - r);
    shape.quadraticCurveTo(hw, hh, hw - r, hh);
    shape.lineTo(-hw + r, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
    shape.lineTo(-hw, -hh + r);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    return shape;
}

function createNormalizedRoundedFaceGeometry(THREE, size, radius) {
    const shape = createRoundedRectShape(THREE, size, size, radius);
    const geo = new THREE.ShapeGeometry(shape, 10);
    const posAttr = geo.attributes.position;
    const uvAttr = geo.attributes.uv;
    const half = size * 0.5;
    for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const y = posAttr.getY(i);
        uvAttr.setXY(i, (x + half) / size, (y + half) / size);
    }
    uvAttr.needsUpdate = true;
    return geo;
}

function createRoundedLoopGeometry(THREE, size, radius) {
    const shape = createRoundedRectShape(THREE, size, size, radius);
    const points = shape.getPoints(48);
    return new THREE.BufferGeometry().setFromPoints(points);
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

function createTileFaceTexture(THREE, item, maxAnisotropy) {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    function paintFace(svgImg) {
        ctx.clearRect(0, 0, size, size);

        // Warm archival ivory card surface
        const grad = ctx.createLinearGradient(0, 0, size, size);
        grad.addColorStop(0, '#fffef9');
        grad.addColorStop(0.58, '#fffdf5');
        grad.addColorStop(1, '#f2eee0');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);

        // Hairline archival border
        ctx.strokeStyle = 'rgba(181, 187, 174, 0.82)';
        ctx.lineWidth = 4;
        drawRoundedRectPath(ctx, 22, 22, size - 44, size - 44, 34);
        ctx.stroke();

        // Proficiency diamond pip in upper-right
        ctx.save();
        ctx.translate(size - 58, 58);
        ctx.rotate(Math.PI * 0.25);
        if (item.tier === 'core') {
            ctx.fillStyle = '#ff713c';
            ctx.fillRect(-9, -9, 18, 18);
        } else {
            ctx.strokeStyle = '#6b7f72';
            ctx.lineWidth = 3.5;
            ctx.strokeRect(-8, -8, 16, 16);
        }
        ctx.restore();

        // Brand color accent bar at bottom
        ctx.fillStyle = item.accent || '#193c32';
        drawRoundedRectPath(ctx, 146, size - 48, size - 292, 10, 5);
        ctx.fill();

        // Minimal uppercase label below icon
        ctx.fillStyle = '#193c32';
        ctx.font = '700 34px "DM Sans", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.short, size * 0.5, size - 88);

        // Bold centered SVG icon
        if (svgImg) {
            const iconBox = 256;
            const ix = (size - iconBox) * 0.5;
            const iy = 72;
            ctx.drawImage(svgImg, ix, iy, iconBox, iconBox);
        }
    }

    paintFace(null);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, maxAnisotropy || 4);
    texture.needsUpdate = true;

    const rawSvg = SKILL_ICONS[item.key];
    if (rawSvg) {
        const standaloneSvg = rawSvg
            .replace(/<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"')
            .replace(/currentColor/g, '#193c32')
            .replace(/var\(--icon-react,\s*#087EA4\)/g, '#087EA4')
            .replace(/width="18"\s+height="18"/, 'width="256" height="256"');
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
            paintFace(img);
            texture.needsUpdate = true;
        };
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(standaloneSvg)}`;
    }

    return texture;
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
        el.innerHTML = `
            <span class="skills-3d-fallback__icon">${SKILL_ICONS[item.key] || ''}</span>
            <span class="skills-3d-fallback__label">${item.short}</span>
        `;
        el.style.setProperty('--tile-accent', item.accent);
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
            renderer.toneMapping = THREE.ACESFilmicToneMapping;
            renderer.toneMappingExposure = 1.06;

            const maxAnisotropy = renderer.capabilities.getMaxAnisotropy
                ? renderer.capabilities.getMaxAnisotropy()
                : 4;

            const scene = new THREE.Scene();
            const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 60);
            camera.position.set(0, 0, 12);

            // Warm studio + terracotta rim lighting
            const hemiLight = new THREE.HemisphereLight(0xfffdf5, 0xd6dec8, 1.4);
            scene.add(hemiLight);

            const keyLight = new THREE.DirectionalLight(0xffffff, 1.25);
            keyLight.position.set(3.5, 5.5, 8.5);
            scene.add(keyLight);

            const rimLight = new THREE.DirectionalLight(0xff9a6c, 0.8);
            rimLight.position.set(-5.0, -2.5, 5.2);
            scene.add(rimLight);

            const fillLight = new THREE.DirectionalLight(0xcfe0d3, 0.55);
            fillLight.position.set(0, -4.5, 6.0);
            scene.add(fillLight);

            // Shared beveled rounded tile geometry + normalized face + subtle orange rim
            const tileShape = createRoundedRectShape(THREE, 1.24, 1.24, 0.17);
            const bodyGeo = new THREE.ExtrudeGeometry(tileShape, {
                depth: 0.14,
                bevelEnabled: true,
                bevelThickness: 0.042,
                bevelSize: 0.036,
                bevelSegments: 4,
                curveSegments: 10
            });
            bodyGeo.center();

            const faceGeo = createNormalizedRoundedFaceGeometry(THREE, 1.12, 0.13);
            const rimGeo = createRoundedLoopGeometry(THREE, 1.2, 0.155);

            const tiles = FLANK_NODES.map((item, idx) => {
                const group = new THREE.Group();

                const bodyFrontMat = new THREE.MeshStandardMaterial({
                    color: 0xf7f5ed,
                    roughness: 0.4,
                    metalness: 0.06,
                    transparent: true,
                    opacity: 0
                });
                const bodySideMat = new THREE.MeshStandardMaterial({
                    color: 0xc8d3c3,
                    roughness: 0.54,
                    metalness: 0.1,
                    transparent: true,
                    opacity: 0
                });
                const bodyMesh = new THREE.Mesh(bodyGeo, [bodyFrontMat, bodySideMat]);
                group.add(bodyMesh);

                const faceTex = createTileFaceTexture(THREE, item, maxAnisotropy);
                const faceMat = new THREE.MeshBasicMaterial({
                    map: faceTex,
                    transparent: true,
                    opacity: 0
                });
                const faceMesh = new THREE.Mesh(faceGeo, faceMat);
                faceMesh.position.z = 0.114;
                group.add(faceMesh);

                const rimMat = new THREE.LineBasicMaterial({
                    color: 0xff713c,
                    transparent: true,
                    opacity: 0,
                    depthWrite: false
                });
                const rimLine = new THREE.LineLoop(rimGeo, rimMat);
                rimLine.position.z = 0.118;
                group.add(rimLine);

                scene.add(group);

                return {
                    index: idx,
                    item,
                    group,
                    bodyFrontMat,
                    bodySideMat,
                    faceMat,
                    rimMat,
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
                    const t = tiles[i];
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
                    for (let i = 0; i < tiles.length; i++) {
                        tiles[i].group.visible = false;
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

                for (let i = 0; i < tiles.length; i++) {
                    const t = tiles[i];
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

                    // Turn smoothly from tucked edge-on to angled 3D showcase, then edge-on away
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
                    t.bodyFrontMat.opacity = alpha;
                    t.bodySideMat.opacity = alpha;
                    t.faceMat.opacity = alpha;
                    t.bodyFrontMat.depthWrite = writeDepth;
                    t.bodySideMat.depthWrite = writeDepth;
                    t.faceMat.depthWrite = writeDepth;

                    const rimOpacity = activeDomain !== 'all' && activeDomain !== 'hardware' && matchesDomain ? 0.58 : 0.16;
                    t.rimMat.opacity = alpha * rimOpacity;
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
