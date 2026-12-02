/**
 * Jared Daniel Verana Portfolio — Interactive 3D Cartographic & UI Engine
 * Implements:
 * 1. 3D Topographic Terrain Canvas (Three.js WebGL + Instant 3D Projection Engine)
 * 2. 3D Wireframe Field Record Horizon Canvas
 * 3. Spring-Physics Magnetic Compass & Live Survey Telemetry
 * 4. 3D Perspective Tilt on Portrait Plate & Project Frames
 * 5. Scroll-Triggered Telemetry Counters & Reveal Animations
 * 6. Interactive Project Tag Filtering & Certificate Zoom/Pan
 * 7. Field Dossier Command Palette (Ctrl+K / Cmd+K)
 */

(() => {
    'use strict';

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function playSound(eventName, opts) {
        if (window.FieldAudio && typeof window.FieldAudio.play === 'function') {
            window.FieldAudio.play(eventName, opts);
        }
    }

    // Shared status toast & resilient clipboard helper
    let sharedToastEl = null;
    let sharedToastTimer = null;

    function showToast(msg) {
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

    async function copyTextToClipboard(text) {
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

    function initCopyEmailControls() {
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

    /* ==========================================================================
       0. ADAPTIVE POWER, VISIBILITY & FRAME-TIME MONITOR
       ========================================================================== */
    const perfState = {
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

    // Check Battery API (Chromium) to proactively protect battery-throttled laptops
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

    // Lightweight frame-time sampler: checks the first ~180 active frames (~3s) and stops cleanly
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

    // Shared rAF-coalesced layout observer (replaces duplicate ResizeObservers & resize listeners)
    const layoutListeners = new Set();
    let layoutRafId = 0;
    function scheduleLayoutRefresh() {
        if (layoutRafId) return;
        layoutRafId = requestAnimationFrame(() => {
            layoutRafId = 0;
            layoutListeners.forEach((cb) => cb());
        });
    }
    function onLayoutChange(cb) {
        layoutListeners.add(cb);
    }
    window.addEventListener('resize', scheduleLayoutRefresh, { passive: true });
    if (typeof ResizeObserver === 'function') {
        new ResizeObserver(scheduleLayoutRefresh).observe(document.documentElement);
    }
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(scheduleLayoutRefresh).catch(() => {});
    }

    /* ==========================================================================
       1. 3D TOPOGRAPHIC TERRAIN ENGINE (Hero Portrait Plate)
       ========================================================================== */
    function initHero3DTopography() {
        const plate = document.querySelector('.portrait-plate');
        const topoContainer = document.querySelector('.portrait-plate .topography');
        if (!plate || !topoContainer) return;

        const canvas = document.createElement('canvas');
        canvas.className = 'topo-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        topoContainer.appendChild(canvas);
        plate.classList.add('has-3d-topo');

        // Add live coordinate readout badge to portrait plate
        const coordsBadge = document.createElement('div');
        coordsBadge.className = 'plate-coords';
        coordsBadge.setAttribute('aria-hidden', 'true');
        coordsBadge.innerHTML = '<span class="coord-dot"></span><span class="coord-text">10.7202° N, 122.5621° E · ELEV 48M</span>';
        plate.appendChild(coordsBadge);
        const coordText = coordsBadge.querySelector('.coord-text');

        // Pointer state for 3D interaction & elevation ripple
        const pointer = {
            x: 0,
            y: 0,
            targetX: 0,
            targetY: 0,
            normX: 0.5,
            normY: 0.5,
            active: false,
            pulseTime: -10
        };

        let plateDocTop = 0;
        let plateDocLeft = 0;
        let plateWidth = 1;
        let plateHeight = 1;
        const updatePlateRect = () => {
            const rect = plate.getBoundingClientRect();
            plateDocTop = rect.top + window.scrollY;
            plateDocLeft = rect.left + window.scrollX;
            plateWidth = rect.width || 1;
            plateHeight = rect.height || 1;
        };
        updatePlateRect();
        onLayoutChange(updatePlateRect);
        if (typeof ResizeObserver === 'function') {
            new ResizeObserver(updatePlateRect).observe(plate);
        }

        let coordDirty = false;
        let lastCoordStr = '10.7202° N, 122.5621° E · ELEV 48M';
        function flushCoordReadout() {
            if (!coordDirty || !coordText) return;
            coordDirty = false;
            const lat = (10.7202 - pointer.targetY * 0.014).toFixed(4);
            const lon = (122.5621 + pointer.targetX * 0.014).toFixed(4);
            const elev = Math.round(48 + Math.sin(pointer.normX * 4) * 18 + Math.cos(pointer.normY * 4) * 12);
            const nextStr = `${lat}° N, ${lon}° E · ELEV ${elev}M`;
            if (nextStr !== lastCoordStr) {
                lastCoordStr = nextStr;
                coordText.textContent = nextStr;
            }
        }

        plate.addEventListener('pointermove', (e) => {
            const plateLeft = plateDocLeft - window.scrollX;
            const plateTop = plateDocTop - window.scrollY;
            pointer.normX = (e.clientX - plateLeft) / plateWidth;
            pointer.normY = (e.clientY - plateTop) / plateHeight;
            pointer.targetX = (pointer.normX - 0.5) * 2;
            pointer.targetY = (pointer.normY - 0.5) * 2;
            pointer.active = true;
            coordDirty = true;
            if (prefersReducedMotion) flushCoordReadout();
        }, { passive: true });

        plate.addEventListener('pointerleave', () => {
            pointer.targetX = 0;
            pointer.targetY = 0;
            pointer.active = false;
            coordDirty = false;
            if (coordText && lastCoordStr !== '10.7202° N, 122.5621° E · ELEV 48M') {
                lastCoordStr = '10.7202° N, 122.5621° E · ELEV 48M';
                coordText.textContent = lastCoordStr;
            }
        });

        // Clicking compass or plate triggers a 3D topographic sonar wave
        plate.addEventListener('click', () => {
            pointer.pulseTime = performance.now() * 0.001;
            playSound('sonar');
        });

        // Try upgrading to Three.js WebGL 3D Mesh if available, while running crisp 3D Canvas Engine immediately
        let usingThree = false;
        let heroVisible = true;
        let rafId = 0;
        let lastRenderTime = 0;
        const ctx = canvas.getContext('2d');
        let width = 0;
        let height = 0;
        let dpr = Math.min(window.devicePixelRatio || 1, perfState.lowPower ? 1 : 1.5);

        function resizeCanvas() {
            if (usingThree) return;
            dpr = Math.min(window.devicePixelRatio || 1, perfState.lowPower ? 1 : 1.5);
            const rect = topoContainer.getBoundingClientRect();
            width = Math.max(1, rect.width);
            height = Math.max(1, rect.height);
            canvas.width = width * dpr;
            canvas.height = height * dpr;
            if (ctx) {
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            }
        }
        resizeCanvas();
        onLayoutChange(resizeCanvas);

        // Simplex-style layered terrain elevation (used for single-point beacon queries)
        function getElevation(gx, gz, time) {
            const wave1 = Math.sin(gx * 1.45 + time * 0.45) * Math.cos(gz * 1.25 + time * 0.35) * 22;
            const wave2 = Math.sin(gx * 2.8 - gz * 1.9 + time * 0.25) * 9;
            const ridge = Math.cos((gx * gx + gz * gz) * 0.65 - time * 0.4) * 11;

            // Cursor interactive peak/depression
            const dx = gx - pointer.x * 1.8;
            const dz = gz - pointer.y * 1.5;
            const distSq = dx * dx + dz * dz;
            const cursorPeak = (pointer.active && distSq < 3.5) ? Math.exp(-distSq * 1.6) * 26 : 0;

            // Sonar pulse wave when clicked
            const elapsedPulse = time - pointer.pulseTime;
            let pulseWave = 0;
            if (elapsedPulse > 0 && elapsedPulse < 3.5) {
                const targetR = elapsedPulse * 1.6;
                const minR = Math.max(0, targetR - 0.45);
                const maxR = targetR + 0.45;
                if (distSq >= minR * minR && distSq <= maxR * maxR) {
                    const ring = Math.abs(Math.sqrt(distSq) - targetR);
                    if (ring < 0.45) {
                        pulseWave = Math.cos((ring / 0.45) * Math.PI * 0.5) * 20 * (1 - elapsedPulse / 3.5);
                    }
                }
            }

            return wave1 + wave2 + ridge + cursorPeak + pulseWave;
        }

        // Precompute constant per-vertex trig tables so terrain loops run with zero sin/cos calls per vertex
        function buildTerrainLUT(count, getX, getZ) {
            const gxArr = new Float32Array(count);
            const gzArr = new Float32Array(count);
            const sinA1 = new Float32Array(count);
            const cosA1 = new Float32Array(count);
            const sinB1 = new Float32Array(count);
            const cosB1 = new Float32Array(count);
            const sinA2 = new Float32Array(count);
            const cosA2 = new Float32Array(count);
            const sinA3 = new Float32Array(count);
            const cosA3 = new Float32Array(count);
            for (let i = 0; i < count; i++) {
                const gx = getX(i);
                const gz = getZ(i);
                gxArr[i] = gx;
                gzArr[i] = gz;
                const a1 = gx * 1.45;
                const b1 = gz * 1.25;
                const a2 = gx * 2.8 - gz * 1.9;
                const a3 = (gx * gx + gz * gz) * 0.65;
                sinA1[i] = Math.sin(a1);
                cosA1[i] = Math.cos(a1);
                sinB1[i] = Math.sin(b1);
                cosB1[i] = Math.cos(b1);
                sinA2[i] = Math.sin(a2);
                cosA2[i] = Math.cos(a2);
                sinA3[i] = Math.sin(a3);
                cosA3[i] = Math.cos(a3);
            }
            return { gxArr, gzArr, sinA1, cosA1, sinB1, cosB1, sinA2, cosA2, sinA3, cosA3 };
        }

        // 3D Perspective Projection Engine (runs at 60fps with zero external dependencies)
        const cols = 28;
        const rows = 22;
        const fov = 340;
        const gridCount = rows * cols;
        const invColsMinus1 = 1 / (cols - 1);
        const invRowsMinus1 = 1 / (rows - 1);
        const nxBuf = new Float32Array(cols);
        const nzBuf = new Float32Array(rows);
        for (let c = 0; c < cols; c++) nxBuf[c] = (c * invColsMinus1 - 0.5) * 2;
        for (let r = 0; r < rows; r++) nzBuf[r] = (r * invRowsMinus1 - 0.5) * 2;
        const canvasLUT = buildTerrainLUT(
            gridCount,
            (i) => nxBuf[i % cols] * 2,
            (i) => nzBuf[(i / cols) | 0] * 2
        );
        const sxBuf = new Float32Array(gridCount);
        const syBuf = new Float32Array(gridCount);
        const wyBuf = new Float32Array(gridCount);
        const scaleBuf = new Float32Array(gridCount);
        const projOut = { sx: 0, sy: 0, scale: 1 };

        function project3D(x, y, z, cosY, sinY, cosP, sinP) {
            // Rotate around Y axis (yaw)
            const x1 = x * cosY - z * sinY;
            const z1 = z * cosY + x * sinY;

            // Rotate around X axis (pitch)
            const y2 = y * cosP - z1 * sinP;
            const z2 = z1 * cosP + y * sinP + 260;

            const scale = fov / Math.max(60, z2);
            projOut.sx = width * 0.5 + x1 * scale;
            projOut.sy = height * 0.54 - y2 * scale;
            projOut.scale = scale;
        }

        let animTime = 0;
        let threeTickFn = null;

        function startActiveTerrainLoop() {
            if (prefersReducedMotion || !heroVisible || perfState.hidden || rafId) return;
            rafId = requestAnimationFrame(usingThree && threeTickFn ? threeTickFn : render3DCanvas);
        }

        function stopActiveTerrainLoop() {
            if (rafId) {
                cancelAnimationFrame(rafId);
                rafId = 0;
            }
        }

        const heroObs = new IntersectionObserver((entries) => {
            heroVisible = entries[0].isIntersecting;
            if (heroVisible) startActiveTerrainLoop();
            else stopActiveTerrainLoop();
        }, { threshold: 0.02 });
        heroObs.observe(plate);

        perfState.visibilityListeners.add((visible) => {
            if (visible && heroVisible) startActiveTerrainLoop();
            else stopActiveTerrainLoop();
        });

        perfState.lowPowerListeners.add(() => {
            if (!usingThree) resizeCanvas();
        });

        function render3DCanvas(now) {
            rafId = 0;
            if (usingThree || !heroVisible || perfState.hidden) return;

            if (perfState.lowPower && !pointer.active && now - lastRenderTime < 32) {
                if (!prefersReducedMotion) rafId = requestAnimationFrame(render3DCanvas);
                return;
            }
            lastRenderTime = now;
            animTime = prefersReducedMotion ? 1.2 : now * 0.001;
            flushCoordReadout();

            // Smooth spring interpolation for pointer
            pointer.x += (pointer.targetX - pointer.x) * 0.08;
            pointer.y += (pointer.targetY - pointer.y) * 0.08;

            ctx.clearRect(0, 0, width, height);

            const pitch = 0.62 + pointer.y * 0.18;
            const yaw = -0.28 + pointer.x * 0.24 + (prefersReducedMotion ? 0 : Math.sin(animTime * 0.15) * 0.05);
            const cosY = Math.cos(yaw);
            const sinY = Math.sin(yaw);
            const cosP = Math.cos(pitch);
            const sinP = Math.sin(pitch);

            const spanX = width * 0.95;
            const spanZ = height * 1.05;
            const halfSpanX = spanX * 0.5;
            const halfSpanZ = spanZ * 0.5;
            const halfW = width * 0.5;
            const baseH = height * 0.54;

            // Compute frame-level trig terms once outside the vertex loop
            const s1 = Math.sin(animTime * 0.45);
            const c1 = Math.cos(animTime * 0.45);
            const s2 = Math.sin(animTime * 0.35);
            const c2 = Math.cos(animTime * 0.35);
            const s3 = Math.sin(animTime * 0.25);
            const c3 = Math.cos(animTime * 0.25);
            const s4 = Math.sin(animTime * 0.4);
            const c4 = Math.cos(animTime * 0.4);

            const px = pointer.x * 1.8;
            const pz = pointer.y * 1.5;
            const pointerActive = pointer.active;
            const elapsedPulse = animTime - pointer.pulseTime;
            const hasPulse = elapsedPulse > 0 && elapsedPulse < 3.5;
            const pulseTargetR = elapsedPulse * 1.6;
            const pulseMinRSq = Math.max(0, pulseTargetR - 0.45) ** 2;
            const pulseMaxRSq = (pulseTargetR + 0.45) ** 2;
            const pulseAmp = hasPulse ? 20 * (1 - elapsedPulse / 3.5) : 0;
            const invPulseBand = Math.PI * 0.5 / 0.45;

            const { gxArr, gzArr, sinA1, cosA1, sinB1, cosB1, sinA2, cosA2, sinA3, cosA3 } = canvasLUT;

            for (let r = 0; r < rows; r++) {
                const wz = nzBuf[r] * halfSpanZ;
                const rowOffset = r * cols;
                const wzSinY = wz * sinY;
                const wzCosY = wz * cosY;
                for (let c = 0; c < cols; c++) {
                    const idx = rowOffset + c;
                    const wx = nxBuf[c] * halfSpanX;

                    let wy =
                        (sinA1[idx] * c1 + cosA1[idx] * s1) * (cosB1[idx] * c2 - sinB1[idx] * s2) * 22 +
                        (sinA2[idx] * c3 + cosA2[idx] * s3) * 9 +
                        (cosA3[idx] * c4 + sinA3[idx] * s4) * 11;

                    if (pointerActive || hasPulse) {
                        const dx = gxArr[idx] - px;
                        const dz = gzArr[idx] - pz;
                        const distSq = dx * dx + dz * dz;
                        if (pointerActive && distSq < 3.5) {
                            wy += Math.exp(-distSq * 1.6) * 26;
                        }
                        if (hasPulse && distSq >= pulseMinRSq && distSq <= pulseMaxRSq) {
                            const ring = Math.abs(Math.sqrt(distSq) - pulseTargetR);
                            if (ring < 0.45) {
                                wy += Math.cos(ring * invPulseBand) * pulseAmp;
                            }
                        }
                    }

                    const x1 = wx * cosY - wzSinY;
                    const z1 = wzCosY + wx * sinY;
                    const y2 = wy * cosP - z1 * sinP;
                    const z2 = z1 * cosP + wy * sinP + 260;
                    const scale = fov / (z2 > 60 ? z2 : 60);

                    sxBuf[idx] = halfW + x1 * scale;
                    syBuf[idx] = baseH - y2 * scale;
                    wyBuf[idx] = wy;
                    scaleBuf[idx] = scale;
                }
            }

            // Batched draw call 1: all longitudinal terrain ribs (subtle sage lines)
            ctx.lineWidth = 0.85;
            ctx.strokeStyle = 'rgba(72, 92, 80, 0.24)';
            ctx.beginPath();
            for (let c = 0; c < cols; c += 2) {
                ctx.moveTo(sxBuf[c], syBuf[c]);
                for (let r = 1; r < rows; r++) {
                    const idx = r * cols + c;
                    ctx.lineTo(sxBuf[idx], syBuf[idx]);
                }
            }
            ctx.stroke();

            // Batched draw call 2: all minor latitudinal contour lines
            ctx.strokeStyle = 'rgba(25, 60, 50, 0.28)';
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            for (let r = 0; r < rows; r++) {
                if (r % 4 === 0) continue;
                const rowOffset = r * cols;
                ctx.moveTo(sxBuf[rowOffset], syBuf[rowOffset]);
                for (let c = 1; c < cols; c++) {
                    const idx = rowOffset + c;
                    ctx.lineTo(sxBuf[idx], syBuf[idx]);
                }
            }
            ctx.stroke();

            // Batched draw call 3: all major latitudinal contour lines
            ctx.strokeStyle = 'rgba(25, 60, 50, 0.52)';
            ctx.lineWidth = 1.35;
            ctx.beginPath();
            for (let r = 0; r < rows; r += 4) {
                const rowOffset = r * cols;
                ctx.moveTo(sxBuf[rowOffset], syBuf[rowOffset]);
                for (let c = 1; c < cols; c++) {
                    const idx = rowOffset + c;
                    ctx.lineTo(sxBuf[idx], syBuf[idx]);
                }
            }
            ctx.stroke();

            // Batched draw call 4: elevation peaks & survey datum vertices in safety orange (#ff713c)
            ctx.fillStyle = '#ff713c';
            ctx.beginPath();
            for (let r = 2; r < rows - 2; r += 3) {
                const rowOffset = r * cols;
                for (let c = 2; c < cols - 2; c += 4) {
                    const idx = rowOffset + c;
                    if (wyBuf[idx] > 14) {
                        const rad = 2.1 * scaleBuf[idx];
                        const sx = sxBuf[idx];
                        const sy = syBuf[idx];
                        ctx.moveTo(sx + rad, sy);
                        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
                    }
                }
            }
            ctx.fill();

            // Draw 3D interactive cursor survey beacon on the terrain surface
            if (pointer.active) {
                const beaconY = getElevation(pointer.x * 2, pointer.y * 2, animTime);
                project3D(
                    pointer.x * (spanX * 0.45),
                    beaconY,
                    pointer.y * (spanZ * 0.45),
                    cosY,
                    sinY,
                    cosP,
                    sinP
                );
                const bsx = projOut.sx;
                const bsy = projOut.sy;
                const bscale = projOut.scale;

                ctx.strokeStyle = '#ff713c';
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.arc(bsx, bsy, 11 * bscale, 0, Math.PI * 2);
                ctx.moveTo(bsx - 16 * bscale, bsy);
                ctx.lineTo(bsx + 16 * bscale, bsy);
                ctx.moveTo(bsx, bsy - 16 * bscale);
                ctx.lineTo(bsx, bsy + 16 * bscale);
                ctx.stroke();
            }

            if (!prefersReducedMotion && heroVisible && !perfState.hidden) {
                rafId = requestAnimationFrame(render3DCanvas);
            }
        }

        if (prefersReducedMotion) {
            render3DCanvas(performance.now());
        } else {
            startActiveTerrainLoop();
        }

        // Optional WebGL Three.js Upgrade (loads asynchronously from CDN if online & hardware-accelerated)
        if (!prefersReducedMotion) {
            import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js')
                .then((THREE) => {
                    const webglCanvas = document.createElement('canvas');
                    webglCanvas.className = 'topo-canvas';
                    webglCanvas.setAttribute('aria-hidden', 'true');

                    const renderer = new THREE.WebGLRenderer({
                        canvas: webglCanvas,
                        alpha: true,
                        antialias: !perfState.lowPower,
                        stencil: false,
                        powerPreference: 'low-power',
                        failIfMajorPerformanceCaveat: true
                    });
                    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, perfState.lowPower ? 1 : 1.5));
                    renderer.setSize(width, height);

                    perfState.lowPowerListeners.add(() => {
                        renderer.setPixelRatio(1);
                        renderer.setSize(width, height);
                    });

                    const scene = new THREE.Scene();
                    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 1000);
                    camera.position.set(0, 72, 115);
                    camera.lookAt(0, -6, 0);

                    const segX = 34;
                    const segZ = 26;
                    const geom = new THREE.PlaneGeometry(175, 145, segX, segZ);
                    geom.rotateX(-Math.PI * 0.5);

                    // Dual-layer mesh: solid paper-green mask + crisp ink wireframe + orange peak points
                    const baseMat = new THREE.MeshBasicMaterial({
                        color: 0xd6dec8,
                        transparent: true,
                        opacity: 0.72,
                        polygonOffset: true,
                        polygonOffsetFactor: 1,
                        polygonOffsetUnits: 1
                    });
                    const baseMesh = new THREE.Mesh(geom, baseMat);
                    scene.add(baseMesh);

                    const wireMat = new THREE.MeshBasicMaterial({
                        color: 0x193c32,
                        wireframe: true,
                        transparent: true,
                        opacity: 0.36
                    });
                    const wireMesh = new THREE.Mesh(geom, wireMat);
                    scene.add(wireMesh);

                    // Orange survey points on vertices
                    const ptsMat = new THREE.PointsMaterial({
                        color: 0xff713c,
                        size: 2.4,
                        transparent: true,
                        opacity: 0.75
                    });
                    const ptsMesh = new THREE.Points(geom, ptsMat);
                    scene.add(ptsMesh);

                    // Swap in WebGL canvas seamlessly
                    stopActiveTerrainLoop();
                    topoContainer.replaceChild(webglCanvas, canvas);
                    usingThree = true;

                    onLayoutChange(() => {
                        const rect = topoContainer.getBoundingClientRect();
                        width = Math.max(1, rect.width);
                        height = Math.max(1, rect.height);
                        camera.aspect = width / height;
                        camera.updateProjectionMatrix();
                        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, perfState.lowPower ? 1 : 1.5));
                        renderer.setSize(width, height);
                    });

                    const posAttr = geom.attributes.position;
                    if (typeof posAttr.setUsage === 'function') {
                        posAttr.setUsage(THREE.DynamicDrawUsage);
                    }
                    const posArray = posAttr.array;
                    const vertCount = posAttr.count;
                    const inv42 = 1 / 42;
                    const threeLUT = buildTerrainLUT(
                        vertCount,
                        (i) => posArray[i * 3] * inv42,
                        (i) => posArray[i * 3 + 2] * inv42
                    );
                    const { gxArr, gzArr, sinA1, cosA1, sinB1, cosB1, sinA2, cosA2, sinA3, cosA3 } = threeLUT;

                    function animateThree(now) {
                        rafId = 0;
                        if (!heroVisible || perfState.hidden) return;

                        if (perfState.lowPower && !pointer.active && now - lastRenderTime < 32) {
                            rafId = requestAnimationFrame(animateThree);
                            return;
                        }
                        lastRenderTime = now;
                        flushCoordReadout();

                        const t = now * 0.001;
                        pointer.x += (pointer.targetX - pointer.x) * 0.07;
                        pointer.y += (pointer.targetY - pointer.y) * 0.07;

                        const s1 = Math.sin(t * 0.45);
                        const c1 = Math.cos(t * 0.45);
                        const s2 = Math.sin(t * 0.35);
                        const c2 = Math.cos(t * 0.35);
                        const s3 = Math.sin(t * 0.25);
                        const c3 = Math.cos(t * 0.25);
                        const s4 = Math.sin(t * 0.4);
                        const c4 = Math.cos(t * 0.4);

                        const px = pointer.x * 1.8;
                        const pz = pointer.y * 1.5;
                        const pointerActive = pointer.active;
                        const elapsedPulse = t - pointer.pulseTime;
                        const hasPulse = elapsedPulse > 0 && elapsedPulse < 3.5;
                        const pulseTargetR = elapsedPulse * 1.6;
                        const pulseMinRSq = Math.max(0, pulseTargetR - 0.45) ** 2;
                        const pulseMaxRSq = (pulseTargetR + 0.45) ** 2;
                        const pulseAmp = hasPulse ? 20 * (1 - elapsedPulse / 3.5) : 0;
                        const invPulseBand = Math.PI * 0.5 / 0.45;

                        for (let i = 0; i < vertCount; i++) {
                            let y =
                                (sinA1[i] * c1 + cosA1[i] * s1) * (cosB1[i] * c2 - sinB1[i] * s2) * 22 +
                                (sinA2[i] * c3 + cosA2[i] * s3) * 9 +
                                (cosA3[i] * c4 + sinA3[i] * s4) * 11;

                            if (pointerActive || hasPulse) {
                                const dx = gxArr[i] - px;
                                const dz = gzArr[i] - pz;
                                const distSq = dx * dx + dz * dz;
                                if (pointerActive && distSq < 3.5) {
                                    y += Math.exp(-distSq * 1.6) * 26;
                                }
                                if (hasPulse && distSq >= pulseMinRSq && distSq <= pulseMaxRSq) {
                                    const ring = Math.abs(Math.sqrt(distSq) - pulseTargetR);
                                    if (ring < 0.45) {
                                        y += Math.cos(ring * invPulseBand) * pulseAmp;
                                    }
                                }
                            }

                            posArray[i * 3 + 1] = y * 0.55;
                        }
                        posAttr.needsUpdate = true;

                        camera.position.x = pointer.x * 22 + Math.sin(t * 0.25) * 5;
                        camera.position.y = 70 - pointer.y * 14;
                        camera.lookAt(pointer.x * 6, -4, pointer.y * 4);

                        renderer.render(scene, camera);
                        if (heroVisible && !perfState.hidden) {
                            rafId = requestAnimationFrame(animateThree);
                        }
                    }
                    threeTickFn = animateThree;
                    startActiveTerrainLoop();
                })
                .catch(() => {
                    // Offline, blocked CDN, or software-only WebGL: built-in 3D projection engine continues running smoothly
                });
        }
    }

    /* ==========================================================================
       2. 3D WIREFRAME FIELD HORIZON (Field Experience Section)
       ========================================================================== */
    function initFieldRecordCanvas() {
        const section = document.querySelector('.field-record');
        if (!section) return;

        const canvas = document.createElement('canvas');
        canvas.className = 'field-record-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        section.prepend(canvas);

        const ctx = canvas.getContext('2d');
        const lines = 9;
        let w = 0;
        let h = 0;
        let xCoords = new Float32Array(0);
        let sin5 = new Float32Array(0);
        let cos5 = new Float32Array(0);
        let cos9 = new Float32Array(0);
        let sin9 = new Float32Array(0);
        let yBases = new Float32Array(lines);
        const lineSin = new Float32Array(lines);
        const lineCos = new Float32Array(lines);
        for (let l = 0; l < lines; l++) {
            lineSin[l] = Math.sin(l * 0.55);
            lineCos[l] = Math.cos(l * 0.55);
        }

        function resize() {
            const rect = section.getBoundingClientRect();
            w = Math.max(1, rect.width);
            h = Math.max(1, rect.height);
            canvas.width = w;
            canvas.height = h;
            const steps = Math.floor(w / 28) + 1;
            xCoords = new Float32Array(steps);
            sin5 = new Float32Array(steps);
            cos5 = new Float32Array(steps);
            cos9 = new Float32Array(steps);
            sin9 = new Float32Array(steps);
            for (let s = 0; s < steps; s++) {
                const x = s * 28;
                const nx = x / w;
                xCoords[s] = x;
                sin5[s] = Math.sin(nx * 5);
                cos5[s] = Math.cos(nx * 5);
                cos9[s] = Math.cos(nx * 9);
                sin9[s] = Math.sin(nx * 9);
            }
            for (let l = 0; l < lines; l++) {
                yBases[l] = (h / (lines + 1)) * (l + 1);
            }
        }
        resize();
        onLayoutChange(resize);

        let isVisible = false;
        let fieldRafId = 0;
        let lastFieldDraw = 0;

        function startFieldLoop() {
            if (prefersReducedMotion || !isVisible || perfState.hidden || fieldRafId) return;
            fieldRafId = requestAnimationFrame(drawFieldWave);
        }

        function stopFieldLoop() {
            if (fieldRafId) {
                cancelAnimationFrame(fieldRafId);
                fieldRafId = 0;
            }
        }

        const obs = new IntersectionObserver((entries) => {
            isVisible = entries[0].isIntersecting;
            if (isVisible) startFieldLoop();
            else stopFieldLoop();
        }, { threshold: 0.05 });
        obs.observe(section);

        perfState.visibilityListeners.add((visible) => {
            if (visible && isVisible) startFieldLoop();
            else stopFieldLoop();
        });

        function drawFieldWave(now) {
            fieldRafId = 0;
            if (!isVisible && !prefersReducedMotion) return;
            if (perfState.hidden && !prefersReducedMotion) return;

            if (perfState.lowPower && !prefersReducedMotion && now - lastFieldDraw < 32) {
                fieldRafId = requestAnimationFrame(drawFieldWave);
                return;
            }
            lastFieldDraw = now;

            const t = now * 0.0006;
            const sinT = Math.sin(t);
            const cosT = Math.cos(t);
            const sinT2 = Math.sin(t * 0.8);
            const cosT2 = Math.cos(t * 0.8);
            const steps = xCoords.length;

            ctx.clearRect(0, 0, w, h);
            ctx.strokeStyle = '#b9d1bf';
            ctx.lineWidth = 1;

            // Single batched path for all 9 waves (9x fewer Canvas 2D draw calls)
            ctx.beginPath();
            for (let l = 0; l < lines; l++) {
                const yBase = yBases[l];
                // sin(t + l*0.55) and cos(t + l*0.55)
                const sTL = sinT * lineCos[l] + cosT * lineSin[l];
                const cTL = cosT * lineCos[l] - sinT * lineSin[l];
                for (let s = 0; s < steps; s++) {
                    const waveA = (sin5[s] * cTL + cos5[s] * sTL) * 14;
                    const waveB = (cos9[s] * cosT2 + sin9[s] * sinT2) * 6;
                    const y = yBase + waveA + waveB;
                    if (s === 0) ctx.moveTo(xCoords[s], y);
                    else ctx.lineTo(xCoords[s], y);
                }
            }
            ctx.stroke();

            if (!prefersReducedMotion && isVisible && !perfState.hidden) {
                fieldRafId = requestAnimationFrame(drawFieldWave);
            }
        }

        if (prefersReducedMotion) {
            drawFieldWave(performance.now());
        } else {
            startFieldLoop();
        }
    }

    /* ==========================================================================
       3. MAGNETIC COMPASS & 3D PORTRAIT TILT
       ========================================================================== */
    function initCompassAndTilt() {
        const plate = document.querySelector('.portrait-plate');
        const print = document.querySelector('.portrait-print');
        const compass = document.querySelector('.compass');
        const needle = document.querySelector('.compass-needle');
        if (!plate || !compass || !needle) return;

        // Add live bearing badge below compass
        const bearingBadge = document.createElement('span');
        bearingBadge.className = 'compass-bearing';
        bearingBadge.setAttribute('aria-hidden', 'true');
        bearingBadge.textContent = '012° NNE';
        compass.appendChild(bearingBadge);

        let currentAngle = 12;
        let targetAngle = 12;
        let velocity = 0;
        let lastNormDeg = 12;
        let compassRafId = 0;
        let heroVisible = true;

        const cardinals = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

        let compassDocX = 0;
        let compassDocY = 0;
        let plateDocLeft = 0;
        let plateDocTop = 0;
        let plateWidth = 1;
        let plateHeight = 1;
        function cacheGeometry() {
            const scrollX = window.scrollX;
            const scrollY = window.scrollY;
            const cRect = compass.getBoundingClientRect();
            compassDocX = cRect.left + cRect.width * 0.5 + scrollX;
            compassDocY = cRect.top + cRect.height * 0.5 + scrollY;
            const pRect = plate.getBoundingClientRect();
            plateDocLeft = pRect.left + scrollX;
            plateDocTop = pRect.top + scrollY;
            plateWidth = pRect.width || 1;
            plateHeight = pRect.height || 1;
        }
        cacheGeometry();
        onLayoutChange(cacheGeometry);
        if (typeof ResizeObserver === 'function') {
            const geomRo = new ResizeObserver(cacheGeometry);
            geomRo.observe(plate);
            geomRo.observe(compass);
        }

        const compassObs = new IntersectionObserver((entries) => {
            heroVisible = entries[0].isIntersecting;
            if (heroVisible) scheduleCompass();
        }, { threshold: 0.02 });
        compassObs.observe(plate);

        function scheduleCompass() {
            if (prefersReducedMotion || !heroVisible || perfState.hidden || compassRafId) return;
            compassRafId = requestAnimationFrame(updateCompassPhysics);
        }

        window.addEventListener('pointermove', (e) => {
            if (prefersReducedMotion || !heroVisible) return;
            const compassViewportX = compassDocX - window.scrollX;
            const compassViewportY = compassDocY - window.scrollY;
            const rad = Math.atan2(e.clientY - compassViewportY, e.clientX - compassViewportX);
            targetAngle = (rad * 180) / Math.PI + 90;
            scheduleCompass();
        }, { passive: true });

        // 3D Tilt on Portrait Print when hovering over Portrait Plate (rAF-coalesced)
        if (print && !prefersReducedMotion) {
            let tiltRafId = 0;
            let pendingTiltX = 0;
            let pendingTiltY = 0;
            let tiltReset = false;

            function flushTilt() {
                tiltRafId = 0;
                if (tiltReset) {
                    print.style.transform = 'rotate(-5deg) rotateX(0deg) rotateY(0deg) translateZ(0px)';
                    return;
                }
                print.style.transform = `rotate(-5deg) rotateX(${pendingTiltX.toFixed(2)}deg) rotateY(${pendingTiltY.toFixed(2)}deg) translateZ(14px)`;
            }

            plate.addEventListener('pointermove', (e) => {
                const plateLeft = plateDocLeft - window.scrollX;
                const plateTop = plateDocTop - window.scrollY;
                const nx = (e.clientX - plateLeft) / plateWidth - 0.5;
                const ny = (e.clientY - plateTop) / plateHeight - 0.5;
                pendingTiltX = -ny * 11;
                pendingTiltY = nx * 13;
                tiltReset = false;
                if (!tiltRafId) tiltRafId = requestAnimationFrame(flushTilt);
            }, { passive: true });

            plate.addEventListener('pointerleave', () => {
                tiltReset = true;
                if (!tiltRafId) tiltRafId = requestAnimationFrame(flushTilt);
            });
        }

        function updateCompassPhysics() {
            compassRafId = 0;
            if (!heroVisible || perfState.hidden) return;

            // Shortest angular distance
            const diff = ((targetAngle - currentAngle + 540) % 360) - 180;
            velocity = (velocity + diff * 0.085) * 0.78;
            currentAngle += velocity;

            needle.style.transform = `rotate(${currentAngle.toFixed(2)}deg)`;

            // Normalize 0-359 for cardinal readout only when integer degree changes
            const normDeg = Math.round(((currentAngle % 360) + 360) % 360);
            if (normDeg !== lastNormDeg) {
                lastNormDeg = normDeg;
                const dirIndex = Math.round(normDeg / 22.5) % 16;
                bearingBadge.textContent = `${String(normDeg).padStart(3, '0')}° ${cardinals[dirIndex]}`;
            }

            if (!prefersReducedMotion && (Math.abs(diff) > 0.04 || Math.abs(velocity) > 0.04)) {
                compassRafId = requestAnimationFrame(updateCompassPhysics);
            }
        }
    }

    /* ==========================================================================
       4. TELEMETRY ODOMETERS & SCROLL REVEAL ANIMATIONS
       ========================================================================== */
    function initTelemetryAndReveals() {
        // Scroll progress indicator in sticky header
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

        // Add subtle visual meter to Research Evaluation Card without changing its text
        const studyResults = document.querySelector('.study-results');
        const studyScore = document.querySelector('.study-score');
        if (studyResults && studyScore) {
            const meter = document.createElement('div');
            meter.className = 'score-meter';
            meter.setAttribute('aria-hidden', 'true');
            meter.innerHTML = '<div class="score-meter-fill"></div>';
            studyScore.insertAdjacentElement('afterend', meter);
        }

        // Animate 80 Hours on site & 4.50 / 5 Study Score on scroll into view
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

        // Scroll reveal for cards & ledger rows
        const revealTargets = document.querySelectorAll(
            '.project, .field-record__body, .research-copy, .study-results, .training-record tbody tr'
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

        // Mobile single-row left-to-right marquee for .toolkit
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

    /* ==========================================================================
       5. PROJECT FILTERING & 3D CARD INTERACTION
       ========================================================================== */
    function initProjectFilters() {
        const projectsSection = document.querySelector('#projects');
        const projectGrid = document.querySelector('.project-grid');
        const projects = Array.from(document.querySelectorAll('.project'));
        if (!projectsSection || !projectGrid || projects.length === 0) return;

        // Build non-destructive filter bar above project grid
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

        // Assign unique view-transition-name to each project card for smooth View Transitions morphing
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

        // 1 full-width featured flagship + 1 balanced row of 3 cards on initial load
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

        // Clicking a tag inside a project card toggles filtering by that tag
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
    }

    /* ==========================================================================
       5B. CERTIFICATES & SEMINARS INLINE EXPAND / COLLAPSE TOGGLE
       ========================================================================== */
    function initTrainingToggle() {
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

    /* ==========================================================================
       6. CERTIFICATE VIEWER ZOOM & PAN ENHANCEMENT
       ========================================================================== */
    function initCertificateZoom() {
        const viewers = document.querySelectorAll('.certificate-viewer');
        viewers.forEach((viewer) => {
            const toolbar = viewer.querySelector('.certificate-toolbar');
            const closeBtn = viewer.querySelector('.certificate-close');
            const img = viewer.querySelector('img');
            if (!toolbar || !closeBtn || !img) return;

            // Wrap image in a scrollable stage for smooth zoom/pan without altering img attributes
            const stage = document.createElement('div');
            stage.className = 'cert-stage';
            img.parentNode.insertBefore(stage, img);
            stage.appendChild(img);

            // Add Zoom toggle button next to Close button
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

        // #6: Native View Transitions on Certificate Modal open/close triggers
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

    /* ==========================================================================
       7. FIELD DOSSIER COMMAND PALETTE (Ctrl+K / Cmd+K) & TOAST
       ========================================================================== */
    function initCommandPalette() {
        const headerInner = document.querySelector('.header-inner');
        const contactBtn = document.querySelector('.header-contact');
        if (!headerInner || !contactBtn) return;

        // Wrap header audio switcher, command trigger & contact cleanly
        const actions = document.createElement('div');
        actions.className = 'header-actions';
        contactBtn.parentNode.insertBefore(actions, contactBtn);

        // Soundpack Switcher & Mute Control (Header)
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

        // Build Command Modal DOM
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

    /* ==========================================================================
       8. LENIS SMOOTH INERTIA SCROLLING + SCROLL-VELOCITY TYPOGRAPHY SKEW
       ========================================================================== */
    const scrollBridge = {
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

    function initLenisAndVelocitySkew() {
        if (prefersReducedMotion) return;

        const root = document.documentElement;
        let lenisInstance = null;
        let lastScrollY = window.scrollY;
        let lastTime = performance.now();
        let rawVelocity = 0;

        // Virtual monotonic clock for Lenis so waking the idle RAF loop after a pause
        // never feeds Lenis a multi-second deltaTime spike (which snaps the first wheel notch)
        let lastRafTime = 0;
        let lenisClock = 1000;
        let frameStepMs = 16.667;

        // Spring physics state for typography skew & optical stretch
        let currentSkew = 0;
        let skewVelocity = 0;
        let currentShear = 0;
        let currentStretch = 1;

        const skewTargets = Array.from(document.querySelectorAll(
            '.hero h1, .section-title, .project h3, .field-record__hours strong, .field-record__entry h3, .research-copy h3, .study-score, .training-record__title, .training-record__date strong'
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
            // Seed Lenis's internal timestamp to match our virtual clock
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

            // Prevent Lenis from hijacking scroll inside scrollable popovers/command list/audio menu
            document.querySelectorAll('.cert-stage, .cmd-list, .audio-menu').forEach((el) => {
                el.setAttribute('data-lenis-prevent', '');
            });

            // Intercept internal anchor links for silky Lenis scrollTo transitions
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

        // Initialize immediately if UMD script loaded, otherwise fallback to ESM import
        if (typeof window.Lenis === 'function') {
            setupLenis(window.Lenis);
        } else {
            import('https://cdn.jsdelivr.net/npm/lenis@1.1.20/+esm')
                .then((mod) => setupLenis(mod.default || mod.Lenis))
                .catch(() => {});
        }

        // Wake loop on user scroll/wheel/touch/key input
        window.addEventListener('wheel', () => wakeScrollLoop(600), { passive: true });
        window.addEventListener('touchstart', () => wakeScrollLoop(600), { passive: true });
        window.addEventListener('touchmove', () => wakeScrollLoop(600), { passive: true });
        window.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'PageDown' || e.key === 'PageUp' || e.key === ' ' || e.key === 'Home' || e.key === 'End') {
                wakeScrollLoop(600);
            }
        }, { passive: true });

        // Track native scroll velocity as fallback if offline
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

        // Spring-damped RAF loop for Scroll-Velocity Typography Skew & Lenis tick (sleeps when settled)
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

            // Target skew (-4.2deg to +4.2deg) & vertical optical stretch
            const targetSkew = Math.max(-4.2, Math.min(4.2, rawVelocity * 0.12));
            const targetShear = Math.max(-1.8, Math.min(1.8, -rawVelocity * 0.05));
            const targetStretch = 1 + Math.min(0.055, Math.abs(rawVelocity) * 0.0014);

            // Spring physics with subtle elastic rebound for skew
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

    /* ==========================================================================
       9. TACTILE MICRO-INTERACTIONS (Magnetic Pull, Drafting Cursor & Soundscape)
       ========================================================================== */
    function initTactileMicroInteractions() {
        // 1. Elastic Magnetic Pull & Precision Drafting Cursor (skipped on reduced motion)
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

            // 2. Precision Drafting Crosshair Cursor Follower (Desktop Fine Pointer)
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

                const interactiveHoverSelector = 'a, button, summary, input, .tags li, .compass, .vernier-rail, .vernier-waypoint';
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

        // 3. Multi-Soundpack Tactile Soundscape & Cartographic Click Ripple
        const tapInteractiveSelector = 'a, button, summary, input, .tags li, .compass, .portrait-plate';
        const bespokeSoundSelector = [
            '.portrait-plate',
            '.compass',
            '.filter-btn',
            '.section-expand-btn',
            '.tags li',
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

            // On mobile / touchscreens, ignore normal background touches (like scrolling)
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

        // Subtle desktop hover micro-detents on interactive elements (plays only after first user gesture)
        if (window.matchMedia('(pointer: fine)').matches) {
            const hoverDetentSelector = 'a, button, summary, .tags li, .vernier-waypoint';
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

    /* ==========================================================================
       10. ATMOSPHERIC POLISH (Archival Paper Grain + Chameleon Sticky Header)
       ========================================================================== */
    function initAtmosphericPolish() {
        // #4: Subtle Archival Paper Grain
        const atmosphere = document.createElement('div');
        atmosphere.className = 'paper-atmosphere';
        atmosphere.setAttribute('aria-hidden', 'true');

        // Pre-bake 180x180 archival paper grain tile once (replaces live SVG feTurbulence filter)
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
            // Fallback gracefully if canvas is unavailable
        }

        document.body.appendChild(atmosphere);

        // #7: Chameleon Dark / Light Sticky Header over Dark Sections (.toolkit, #experience, #contact)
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

    /* ==========================================================================
       11. IMAGE PREFETCHING, DECODE REVEAL & SERVICE WORKER CACHING
       ========================================================================== */
    function initImageCachingAndPrefetch() {
        // Smooth decode reveal for project and certificate images that aren't cached yet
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

        // Pre-warm certificate image immediately on hover/focus of its trigger button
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

        // Idle background prefetch for certificate popovers (skipped on Data Saver)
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

        // Register Service Worker for instant repeat-visit & offline asset caching
        if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('./sw.js').catch(() => {});
            }, { once: true });
        }
    }

    /* ==========================================================================
       12. CARTOGRAPHIC VERNIER & ALTIMETER CUSTOM SCROLLBAR
       ========================================================================== */
    function initCustomScrollbar() {
        const root = document.documentElement;
        const desktopQuery = window.matchMedia('(pointer: fine) and (min-width: 47.01rem)');

        const sectionDefs = [
            { id: 'profile', code: '01', label: 'Profile', scrollTarget: 0 },
            { id: 'projects', code: '02', label: 'Projects' },
            { id: 'experience', code: '03', label: 'Experience' },
            { id: 'research', code: '04', label: 'Research' },
            { id: 'training', code: '05', label: 'Training' },
            { id: 'contact', code: '06', label: 'Contact' }
        ];

        const sections = sectionDefs
            .map((def) => {
                const el = document.getElementById(def.id);
                return el ? { ...def, el } : null;
            })
            .filter(Boolean);

        if (sections.length === 0) return;

        // Build Vernier Scrollbar DOM
        const scrollbar = document.createElement('aside');
        scrollbar.className = 'vernier-scrollbar';
        scrollbar.setAttribute('role', 'scrollbar');
        scrollbar.setAttribute('aria-controls', 'main');
        scrollbar.setAttribute('aria-orientation', 'vertical');
        scrollbar.setAttribute('aria-valuemin', '0');
        scrollbar.setAttribute('aria-valuemax', '100');
        scrollbar.setAttribute('aria-valuenow', '0');
        scrollbar.setAttribute('aria-label', 'Page scroll navigator');

        scrollbar.innerHTML = `
            <span class="vernier-datum vernier-datum--top" aria-hidden="true">00</span>
            <div class="vernier-rail">
                <div class="vernier-ticks" aria-hidden="true"></div>
                <div class="vernier-spine" aria-hidden="true"></div>
                <div class="vernier-progress" aria-hidden="true"></div>
                <div class="vernier-waypoints"></div>
                <div class="vernier-thumb" aria-hidden="true">
                    <span class="vernier-thumb-core"></span>
                    <span class="vernier-thumb-cap vernier-thumb-cap--top"></span>
                    <span class="vernier-thumb-reticle"></span>
                    <span class="vernier-thumb-cap vernier-thumb-cap--bottom"></span>
                </div>
                <div class="vernier-readout" aria-hidden="true">
                    <div class="vernier-readout-row">
                        <span class="vernier-pct">000%</span>
                        <span class="vernier-sec">SEC 01</span>
                    </div>
                    <div class="vernier-elev">EL +048M</div>
                </div>
            </div>
            <span class="vernier-datum vernier-datum--bottom" aria-hidden="true">MAX</span>
        `;

        document.body.appendChild(scrollbar);

        const rail = scrollbar.querySelector('.vernier-rail');
        const progressEl = scrollbar.querySelector('.vernier-progress');
        const thumbEl = scrollbar.querySelector('.vernier-thumb');
        const thumbCoreEl = scrollbar.querySelector('.vernier-thumb-core');
        const thumbBottomCapEl = scrollbar.querySelector('.vernier-thumb-cap--bottom');
        const thumbReticleEl = scrollbar.querySelector('.vernier-thumb-reticle');
        const readoutEl = scrollbar.querySelector('.vernier-readout');
        const waypointsContainer = scrollbar.querySelector('.vernier-waypoints');
        const pctEl = scrollbar.querySelector('.vernier-pct');
        const secEl = scrollbar.querySelector('.vernier-sec');
        const elevEl = scrollbar.querySelector('.vernier-elev');
        const darkEls = Array.from(document.querySelectorAll('.toolkit, .field-record, .footer'));

        const waypoints = sections.map((sec) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'vernier-waypoint';
            btn.tabIndex = -1;
            btn.setAttribute('aria-label', `Jump to ${sec.label} section`);
            btn.innerHTML = `
                <span class="vernier-waypoint-pip" aria-hidden="true"></span>
                <span class="vernier-waypoint-label">${sec.code} ${sec.label}</span>
            `;

            btn.addEventListener('pointerenter', () => {
                scrollbar.classList.add('is-waypoint-hover');
            });
            btn.addEventListener('pointerleave', () => {
                scrollbar.classList.remove('is-waypoint-hover');
            });
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                playSound('navTick');
                const target = sec.scrollTarget === 0 ? 0 : sec.el;
                const offset = sec.scrollTarget === 0 ? 0 : -74;
                scrollBridge.scrollTo(target, { offset, duration: 1.05 });
                wakeScrollbar(1150, true);
            });

            waypointsContainer.appendChild(btn);
            return { ...sec, btn, docTop: 0, targetY: 0, ratio: 0, lastOnDark: null };
        });

        // Layout & geometry caches
        let isEnabled = false;
        let maxScroll = 1;
        let cachedViewH = window.innerHeight;
        let nearEdgeThreshold = window.innerWidth - 56;
        let railTop = 85;
        let railHeight = 500;
        let baseThumbHeight = 44;
        let maxThumbY = 456;
        let darkZones = [];

        // Physics & render caches
        let rafId = 0;
        let activeUntil = 0;
        let scrollBadgeUntil = 0;
        let reducedIdleTimer = null;
        let hasRenderedOnce = false;

        let currentLeadY = 0;
        let currentTopY = 0;
        let currentRenderedHeight = 44;
        let lagPx = 0;
        let lagVel = 0;
        let readoutY = 22;

        let lastPct = -1;
        let lastElev = null;
        let lastActiveCode = '';
        let lastThumbY = '';
        let lastExtraPx = '';
        let lastStretch = '';
        let lastReadoutY = '';
        let lastProgress = '';
        let lastThumbDark = null;
        let lastTopDark = null;
        let lastBottomDark = null;
        let lastRailDark = null;
        let lastShowBadge = null;
        let lastNearRight = false;

        // Pointer drag / scrub state
        let isDragging = false;
        let isPendingTrackDrag = false;
        let activePointerId = null;
        let dragStartY = 0;
        let dragGrabOffset = 0;
        let prevDragLeadY = 0;
        let dragVel = 0;

        function measureLayout() {
            const scrollH = document.documentElement.scrollHeight;
            const viewH = window.innerHeight;
            cachedViewH = viewH;
            nearEdgeThreshold = window.innerWidth - 56;
            const canScroll = scrollH > viewH + 16;

            const shouldEnable = desktopQuery.matches && canScroll;
            if (shouldEnable !== isEnabled) {
                isEnabled = shouldEnable;
                root.classList.toggle('has-custom-scrollbar', isEnabled);
                scrollbar.style.display = isEnabled ? 'flex' : 'none';
            }

            if (!isEnabled) return;

            maxScroll = Math.max(1, scrollH - viewH);
            const rect = rail.getBoundingClientRect();
            railTop = rect.top;
            railHeight = Math.max(1, rect.height);

            baseThumbHeight = Math.max(34, Math.min(84, Math.round((viewH / Math.max(1, scrollH)) * railHeight)));
            maxThumbY = Math.max(1, railHeight - baseThumbHeight);
            if (thumbEl) thumbEl.style.height = `${baseThumbHeight}px`;

            waypoints.forEach((wp) => {
                const elRect = wp.el.getBoundingClientRect();
                const docTop = elRect.top + window.scrollY;
                const targetY = wp.scrollTarget === 0 ? 0 : Math.max(0, Math.min(maxScroll, docTop - 74));
                wp.docTop = docTop;
                wp.targetY = targetY;
                wp.ratio = Math.max(0, Math.min(1, targetY / maxScroll));
                wp.btn.style.setProperty('--wp-ratio', wp.ratio.toFixed(4));
            });

            darkZones = darkEls.map((el) => {
                const r = el.getBoundingClientRect();
                return {
                    top: r.top + window.scrollY,
                    bottom: r.bottom + window.scrollY
                };
            });

            scrollBridge.resize();
        }

        function isDocYDark(docY) {
            for (let i = 0; i < darkZones.length; i++) {
                if (docY >= darkZones[i].top && docY <= darkZones[i].bottom) {
                    return true;
                }
            }
            return false;
        }

        function renderScrollbar(now, forceSnap = false) {
            rafId = 0;
            if (!isEnabled || perfState.hidden) return;

            const scrollY = window.scrollY;
            const ratio = Math.max(0, Math.min(1, scrollY / maxScroll));
            const leadY = ratio * maxThumbY;
            currentLeadY = leadY;

            const velocity = isDragging ? dragVel : scrollBridge.getVelocity();
            if (isDragging) {
                dragVel *= 0.8;
            }

            if (prefersReducedMotion || forceSnap) {
                lagPx = 0;
                lagVel = 0;
            } else {
                const targetLag = Math.max(-52, Math.min(52, -velocity * 1.25));
                const force = (targetLag - lagPx) * 0.19;
                lagVel = (lagVel + force) * 0.73;
                lagPx += lagVel;

                if (Math.abs(targetLag) < 0.04 && Math.abs(lagPx) < 0.08 && Math.abs(lagVel) < 0.08) {
                    lagPx = 0;
                    lagVel = 0;
                }
            }

            const topY = Math.max(0, Math.min(maxThumbY, leadY + Math.min(0, lagPx)));
            const bottomY = Math.min(
                railHeight,
                Math.max(topY + baseThumbHeight, Math.min(maxThumbY, leadY + Math.max(0, lagPx)) + baseThumbHeight)
            );
            const renderedHeight = Math.max(baseThumbHeight, bottomY - topY);
            const extraPx = renderedHeight - baseThumbHeight;
            const stretchScale = renderedHeight / baseThumbHeight;

            currentTopY = topY;
            currentRenderedHeight = renderedHeight;

            const targetReadoutY = Math.max(18, Math.min(railHeight - 18, topY + renderedHeight * 0.5));
            if (prefersReducedMotion || forceSnap || !hasRenderedOnce) {
                readoutY = targetReadoutY;
            } else {
                readoutY += (targetReadoutY - readoutY) * 0.2;
                if (Math.abs(targetReadoutY - readoutY) < 0.08) {
                    readoutY = targetReadoutY;
                }
            }
            hasRenderedOnce = true;

            const nextThumbY = `${topY.toFixed(2)}px`;
            const nextExtraPx = `${extraPx.toFixed(2)}px`;
            const nextStretch = stretchScale.toFixed(4);
            const nextReadoutY = `${readoutY.toFixed(2)}px`;
            const nextProgress = ratio.toFixed(4);

            // Apply transforms directly to leaf elements (avoids parent CSS-variable subtree recalculation)
            if (nextThumbY !== lastThumbY) {
                lastThumbY = nextThumbY;
                if (thumbEl) thumbEl.style.transform = `translate3d(0, ${nextThumbY}, 0)`;
            }
            if (nextExtraPx !== lastExtraPx) {
                lastExtraPx = nextExtraPx;
                if (thumbBottomCapEl) thumbBottomCapEl.style.transform = `translate3d(0, ${nextExtraPx}, 0)`;
                if (thumbReticleEl) thumbReticleEl.style.transform = `translate3d(0, ${(extraPx * 0.5).toFixed(2)}px, 0)`;
            }
            if (nextStretch !== lastStretch) {
                lastStretch = nextStretch;
                if (thumbCoreEl) thumbCoreEl.style.transform = `scaleY(${nextStretch})`;
            }
            if (nextReadoutY !== lastReadoutY) {
                lastReadoutY = nextReadoutY;
                if (readoutEl) readoutEl.style.translate = `0 calc(${nextReadoutY} - 50%)`;
            }
            if (nextProgress !== lastProgress) {
                lastProgress = nextProgress;
                if (progressEl) progressEl.style.transform = `scaleY(${nextProgress})`;
            }

            // Telemetry percentage & simulated depth/elevation readout
            const pct = Math.round(ratio * 100);
            if (pct !== lastPct) {
                lastPct = pct;
                pctEl.textContent = `${String(pct).padStart(3, '0')}%`;
                scrollbar.setAttribute('aria-valuenow', String(pct));
            }

            const elevMeters = Math.round(48 - ratio * 188);
            if (elevMeters !== lastElev) {
                lastElev = elevMeters;
                elevEl.textContent = elevMeters >= 0
                    ? `EL +${String(elevMeters).padStart(3, '0')}M`
                    : `DP -${String(Math.abs(elevMeters)).padStart(3, '0')}M`;
            }

            // Active waypoint detection based on reading line
            const docProbeY = scrollY + cachedViewH * 0.35;
            let activeWp = waypoints[0];
            if (scrollY >= maxScroll - 24) {
                activeWp = waypoints[waypoints.length - 1];
            } else {
                for (let i = 0; i < waypoints.length; i++) {
                    if (waypoints[i].docTop <= docProbeY) {
                        activeWp = waypoints[i];
                    }
                }
            }

            if (activeWp && activeWp.code !== lastActiveCode) {
                lastActiveCode = activeWp.code;
                secEl.textContent = `SEC ${activeWp.code}`;
                waypoints.forEach((wp) => {
                    wp.btn.classList.toggle('is-active', wp.code === activeWp.code);
                });
            }

            // Chameleon dark-surface contrast check using cached section bounds (only mutate on state change)
            const thumbDark = isDocYDark(scrollY + railTop + topY + renderedHeight * 0.5);
            if (thumbDark !== lastThumbDark) {
                lastThumbDark = thumbDark;
                scrollbar.classList.toggle('is-thumb-dark', thumbDark);
            }
            const topDark = isDocYDark(scrollY + railTop - 10);
            if (topDark !== lastTopDark) {
                lastTopDark = topDark;
                scrollbar.classList.toggle('is-top-dark', topDark);
            }
            const bottomDark = isDocYDark(scrollY + railTop + railHeight + 10);
            if (bottomDark !== lastBottomDark) {
                lastBottomDark = bottomDark;
                scrollbar.classList.toggle('is-bottom-dark', bottomDark);
            }
            const railDark = isDocYDark(scrollY + railTop + railHeight * 0.5);
            if (railDark !== lastRailDark) {
                lastRailDark = railDark;
                scrollbar.classList.toggle('is-rail-dark', railDark);
            }

            for (let i = 0; i < waypoints.length; i++) {
                const wp = waypoints[i];
                const onDark = isDocYDark(scrollY + railTop + 4 + wp.ratio * (railHeight - 8));
                if (onDark !== wp.lastOnDark) {
                    wp.lastOnDark = onDark;
                    wp.btn.classList.toggle('is-on-dark', onDark);
                }
            }

            const showBadge = isDragging || Math.abs(velocity) > 0.05 || now < scrollBadgeUntil;
            if (showBadge !== lastShowBadge) {
                lastShowBadge = showBadge;
                scrollbar.classList.toggle('is-scrolling', showBadge);
            }

            const needsContinue = !prefersReducedMotion && (
                isDragging ||
                Math.abs(velocity) > 0.03 ||
                Math.abs(lagPx) > 0.05 ||
                Math.abs(lagVel) > 0.05 ||
                Math.abs(targetReadoutY - readoutY) > 0.1 ||
                now < activeUntil ||
                now < scrollBadgeUntil
            );

            if (needsContinue) {
                rafId = requestAnimationFrame(renderScrollbar);
            } else if (lastShowBadge) {
                lastShowBadge = false;
                scrollbar.classList.remove('is-scrolling');
            }
        }

        function wakeScrollbar(durationMs = 700, showBadge = false) {
            if (!isEnabled) return;
            const now = performance.now();
            activeUntil = Math.max(activeUntil, now + durationMs);
            if (showBadge) {
                scrollBadgeUntil = Math.max(scrollBadgeUntil, now + 950);
                if (prefersReducedMotion) {
                    clearTimeout(reducedIdleTimer);
                    reducedIdleTimer = setTimeout(() => {
                        if (!isDragging) {
                            lastShowBadge = false;
                            scrollbar.classList.remove('is-scrolling');
                        }
                    }, 960);
                }
            }
            if (!rafId && !perfState.hidden) {
                rafId = requestAnimationFrame(renderScrollbar);
            }
        }

        // Scroll & wheel listeners
        window.addEventListener('scroll', () => wakeScrollbar(750, true), { passive: true });
        window.addEventListener('wheel', () => wakeScrollbar(850, true), { passive: true });

        // Hover & right-edge proximity detection
        scrollbar.addEventListener('pointerenter', () => {
            scrollbar.classList.add('is-hovering');
            wakeScrollbar(350, false);
        });
        scrollbar.addEventListener('pointerleave', () => {
            scrollbar.classList.remove('is-hovering', 'is-waypoint-hover');
        });

        window.addEventListener('pointermove', (e) => {
            if (!isEnabled || (e.pointerType && e.pointerType !== 'mouse')) return;
            const nearRight = e.clientX >= nearEdgeThreshold;
            if (nearRight !== lastNearRight) {
                lastNearRight = nearRight;
                scrollbar.classList.toggle('is-near-edge', nearRight);
            }
        }, { passive: true });

        // Direct manipulation: Thumb drag & Track click-to-seek
        rail.addEventListener('pointerdown', (e) => {
            if (!isEnabled || e.button !== 0) return;
            if (e.target && e.target.closest && e.target.closest('.vernier-waypoint')) return;
            playSound('navTick');

            const pointerY = e.clientY - railTop;
            activePointerId = e.pointerId;
            dragStartY = e.clientY;

            if (rail.setPointerCapture) {
                try {
                    rail.setPointerCapture(e.pointerId);
                } catch (_) {}
            }

            const insideThumb = pointerY >= currentTopY - 6 && pointerY <= currentTopY + currentRenderedHeight + 6;
            if (insideThumb) {
                dragGrabOffset = Math.max(0, Math.min(baseThumbHeight, pointerY - currentLeadY));
                prevDragLeadY = currentLeadY;
                isDragging = true;
                isPendingTrackDrag = false;
                scrollbar.classList.add('is-dragging');
                wakeScrollbar(500, true);
            } else {
                dragGrabOffset = baseThumbHeight * 0.5;
                const nextLeadY = Math.max(0, Math.min(maxThumbY, pointerY - dragGrabOffset));
                prevDragLeadY = nextLeadY;
                isPendingTrackDrag = true;
                isDragging = false;
                const targetRatio = nextLeadY / maxThumbY;
                scrollBridge.scrollTo(targetRatio * maxScroll, { duration: 0.72 });
                wakeScrollbar(850, true);
            }
        });

        rail.addEventListener('pointermove', (e) => {
            if (!isEnabled || e.pointerId !== activePointerId) return;

            if (isPendingTrackDrag) {
                if (Math.abs(e.clientY - dragStartY) > 4) {
                    isPendingTrackDrag = false;
                    isDragging = true;
                    scrollbar.classList.add('is-dragging');
                } else {
                    return;
                }
            }

            if (!isDragging) return;

            const pointerY = e.clientY - railTop;
            const nextLeadY = Math.max(0, Math.min(maxThumbY, pointerY - dragGrabOffset));
            const nextRatio = nextLeadY / maxThumbY;

            dragVel = Math.max(-36, Math.min(36, (nextLeadY - prevDragLeadY) * 0.85));
            prevDragLeadY = nextLeadY;

            scrollBridge.scrollTo(nextRatio * maxScroll, { immediate: true });
            wakeScrollbar(450, true);
        });

        function finishDrag(e) {
            if (e.pointerId !== activePointerId) return;
            if (rail.hasPointerCapture && rail.hasPointerCapture(e.pointerId)) {
                try {
                    rail.releasePointerCapture(e.pointerId);
                } catch (_) {}
            }
            isDragging = false;
            isPendingTrackDrag = false;
            activePointerId = null;
            dragVel = 0;
            scrollbar.classList.remove('is-dragging');
            wakeScrollbar(650, false);
        }

        rail.addEventListener('pointerup', finishDrag);
        rail.addEventListener('pointercancel', finishDrag);

        // Layout updates on resize, content filtering, fonts load, or mode switch
        const refreshLayout = () => {
            measureLayout();
            if (isEnabled) {
                renderScrollbar(performance.now(), !hasRenderedOnce);
            }
        };

        onLayoutChange(refreshLayout);
        if (typeof desktopQuery.addEventListener === 'function') {
            desktopQuery.addEventListener('change', refreshLayout);
        }

        perfState.visibilityListeners.add((visible) => {
            if (visible && isEnabled) {
                measureLayout();
                renderScrollbar(performance.now(), true);
            }
        });

        measureLayout();
        renderScrollbar(performance.now(), true);
    }

    /* ==========================================================================
       10. PANORAMIC HALFTONE FOOTER HORIZON (Stipple Coastal Observatory)
       ========================================================================== */
    function initFooterHorizon() {
        const container = document.querySelector('.footer-horizon');
        const canvas = container ? container.querySelector('.footer-horizon-canvas') : null;
        if (!container || !canvas) return;

        const ctx = canvas.getContext('2d', { alpha: true });
        if (!ctx) return;

        // 4x4 Bayer ordered dithering threshold matrix (0..1) for organic stipple falloff
        const bayer4 = new Float32Array([
            0 / 16, 8 / 16, 2 / 16, 10 / 16,
            12 / 16, 4 / 16, 14 / 16, 6 / 16,
            3 / 16, 11 / 16, 1 / 16, 9 / 16,
            15 / 16, 7 / 16, 13 / 16, 5 / 16
        ]);

        // Smooth hash noise for organic cliff & ridge detail
        function hash1(n) {
            const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
            return s - Math.floor(s);
        }
        function noise1D(x) {
            const i = Math.floor(x);
            const f = x - i;
            const u = f * f * (3 - 2 * f);
            return hash1(i) * (1 - u) + hash1(i + 1) * u;
        }
        function fbm1D(x) {
            return (
                noise1D(x) * 0.55 +
                noise1D(x * 2.07 + 11.3) * 0.28 +
                noise1D(x * 4.31 + 27.9) * 0.17
            );
        }

        let width = 0;
        let height = 0;
        let dpr = 1;
        let cell = 6;
        let rowStep = 5.28;
        let cols = 0;
        let rows = 0;
        let dotCount = 0;

        // Precomputed static scene buffers (zero trig/terrain math per frame!)
        let posX = new Float32Array(0);
        let posY = new Float32Array(0);
        let baseLum = new Float32Array(0);
        let baseWarm = new Float32Array(0);
        let bayerVal = new Float32Array(0);
        let dotKind = new Uint8Array(0); // 0=sky, 1=farMtn, 2=headland, 3=tower, 4=water
        let waterDepth = new Float32Array(0);
        let waterRefl = new Float32Array(0);

        // Cached lighthouse anchor in CSS pixels
        let towerX = 0;
        let lanternY = 0;
        let shoreY = 0;
        let maxR = 2.4;

        // Pre-allocated render buckets (5 draw calls total per frame!)
        let bucketX = [new Float32Array(0), new Float32Array(0), new Float32Array(0), new Float32Array(0), new Float32Array(0)];
        let bucketY = [new Float32Array(0), new Float32Array(0), new Float32Array(0), new Float32Array(0), new Float32Array(0)];
        let bucketR = [new Float32Array(0), new Float32Array(0), new Float32Array(0), new Float32Array(0), new Float32Array(0)];
        const bucketLen = new Int32Array(5);

        const BUCKET_COLORS = [
            'rgba(104, 144, 122, 0.38)', // 0: soft sage atmospheric stipple
            'rgba(148, 188, 166, 0.74)', // 1: sculpted sage terrain & slopes
            'rgba(247, 245, 237, 0.96)', // 2: crisp archival paper highlights
            'rgba(255, 184, 138, 0.88)', // 3: warm apricot rim & halo
            '#ff713c'                    // 4: safety orange beacon & sonar
        ];

        function clamp01(v) {
            return v < 0 ? 0 : (v > 1 ? 1 : v);
        }

        // Far archipelago mountain range (dramatic sculpted peaks evoking Panay & Guimaras)
        function getFarRidgeV(u) {
            const p0 = Math.exp(-Math.pow((u - 0.04) / 0.11, 2)) * 0.12;
            const p1 = Math.exp(-Math.pow((u - 0.22) / 0.14, 2)) * 0.23;
            const p2 = Math.exp(-Math.pow((u - 0.39) / 0.11, 2)) * 0.16;
            const p3 = Math.exp(-Math.pow((u - 0.56) / 0.12, 2)) * 0.11;
            const p4 = Math.exp(-Math.pow((u - 0.89) / 0.15, 2)) * 0.24;
            const crag = (fbm1D(u * 18.0 + 3.2) - 0.5) * 0.048;
            return 0.70 - (p0 + p1 + p2 + p3 + p4) + crag;
        }

        // Midground sweeping coastal ridge (left-to-center rolling hills)
        function getMidRidgeV(u) {
            const h1 = Math.exp(-Math.pow((u - 0.13) / 0.15, 2)) * 0.095;
            const h2 = Math.exp(-Math.pow((u - 0.33) / 0.17, 2)) * 0.115;
            const h3 = Math.exp(-Math.pow((u - 0.49) / 0.11, 2)) * 0.065;
            const detail = (fbm1D(u * 23.0 + 9.7) - 0.5) * 0.026;
            return 0.718 - (h1 + h2 + h3) + detail;
        }

        // Foreground terraced headland supporting the monumental survey lighthouse
        function getHeadlandV(u, tU) {
            const d = u - tU;
            // Dramatic sculpted seaward cliff rising from center-left to plateau under the tower
            const mainBluff = d < 0 ? Math.exp(-Math.pow(d / 0.145, 2)) : Math.exp(-Math.pow(d / 0.29, 2));
            const plateau = Math.exp(-Math.pow(d / 0.055, 2)) * 0.024;
            const rightShoulder = Math.exp(-Math.pow((u - (tU + 0.15)) / 0.13, 2)) * 0.095;
            const rightEdge = Math.exp(-Math.pow((u - 1.0) / 0.16, 2)) * 0.075;
            const cliffTexture = (fbm1D(u * 28.0 + 1.4) - 0.5) * 0.024 * mainBluff;
            const elev = mainBluff * 0.185 + plateau + rightShoulder + rightEdge + cliffTexture;
            return 0.735 - elev;
        }

        function buildStaticField() {
            const rect = container.getBoundingClientRect();
            width = Math.max(1, Math.round(rect.width));
            height = Math.max(1, Math.round(rect.height));
            dpr = Math.min(window.devicePixelRatio || 1, perfState.lowPower ? 1 : 2);

            canvas.width = Math.round(width * dpr);
            canvas.height = Math.round(height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            // Fine risograph halftone pitch so architectural details read razor-sharp
            cell = width < 540 ? 4.0 : (width < 980 ? 4.4 : 4.75);
            if (perfState.lowPower) cell *= 1.24;
            rowStep = cell * 0.866;
            maxR = cell * 0.45;

            cols = Math.ceil(width / cell) + 1;
            rows = Math.ceil(height / rowStep) + 1;
            dotCount = cols * rows;

            posX = new Float32Array(dotCount);
            posY = new Float32Array(dotCount);
            baseLum = new Float32Array(dotCount);
            baseWarm = new Float32Array(dotCount);
            bayerVal = new Float32Array(dotCount);
            dotKind = new Uint8Array(dotCount);
            waterDepth = new Float32Array(dotCount);
            waterRefl = new Float32Array(dotCount);

            for (let b = 0; b < 5; b++) {
                bucketX[b] = new Float32Array(dotCount);
                bucketY[b] = new Float32Array(dotCount);
                bucketR[b] = new Float32Array(dotCount);
            }

            const tU = width < 560 ? 0.66 : 0.69;
            towerX = tU * width;
            shoreY = 0.72 * height;

            // Bold, monumental lighthouse proportions (aspect-locked to height)
            const headBaseV = getHeadlandV(tU, tU);
            const towerBaseY = (headBaseV + 0.022) * height;
            const towerTopY = Math.max(0.32 * height, towerBaseY - 0.255 * height);
            const galleryH = 0.024 * height;
            const lanternH = 0.056 * height;
            lanternY = towerTopY - galleryH - lanternH * 0.5;
            const domeTopY = towerTopY - galleryH - lanternH - 0.036 * height;
            const spireTopY = domeTopY - 0.058 * height;

            const halfWBottom = 0.064 * height;
            const halfWTop = 0.036 * height;
            const galleryHalfW = 0.058 * height;
            const lanternHalfW = 0.034 * height;
            const basePlinthH = 0.034 * height;

            const epsU = 0.005;

            for (let r = 0; r < rows; r++) {
                const y = r * rowStep + rowStep * 0.5;
                const v = y / height;
                const xOffset = (r & 1) ? cell * 0.5 : 0;
                const rowOff = r * cols;

                for (let c = 0; c < cols; c++) {
                    const idx = rowOff + c;
                    const x = c * cell + xOffset;
                    const u = x / width;

                    posX[idx] = x;
                    posY[idx] = y;
                    bayerVal[idx] = bayer4[((r & 3) << 2) | (c & 3)];

                    // Smooth top dissolve factor (0 at top -> 1 by v=0.28)
                    const topFade = clamp01((v - 0.03) / 0.25);

                    let lum = 0;
                    let warm = 0;
                    let kind = 0;

                    // Water surface (below shoreY)
                    if (y >= shoreY) {
                        kind = 4;
                        const depth = clamp01((y - shoreY) / (height - shoreY));
                        waterDepth[idx] = depth;

                        // Reflected silhouettes on water
                        const headV = getHeadlandV(u, tU);
                        const farV = getFarRidgeV(u);
                        const landH = Math.max(0, 0.72 - Math.min(headV, farV));
                        const reflMask = depth < landH * 1.15 ? (1 - depth / (landH * 1.15 + 0.001)) : 0;
                        waterRefl[idx] = reflMask;

                        // Subtle ambient coastal water stipple
                        lum = 0.13 + depth * 0.18 + reflMask * 0.19;
                        // Shoreline crisp foam/glint line
                        if (depth < 0.042) {
                            const shoreGlint = (1 - depth / 0.042);
                            lum += shoreGlint * 0.48;
                            if (Math.abs(u - tU) < 0.25) {
                                warm = Math.max(warm, shoreGlint * 0.42);
                            }
                        }
                        baseLum[idx] = clamp01(lum);
                        baseWarm[idx] = clamp01(warm);
                        dotKind[idx] = kind;
                        continue;
                    }

                    // 1. Sculptural Coastal Survey Lighthouse / Observatory (frontmost)
                    const dxT = x - towerX;
                    const absDxT = Math.abs(dxT);
                    let hitTower = false;

                    // Finial spire needle
                    if (y >= spireTopY && y < domeTopY && absDxT <= 0.0065 * height) {
                        hitTower = true;
                        const spireT = clamp01((y - spireTopY) / (domeTopY - spireTopY));
                        lum = 0.45 + spireT * 0.48;
                        warm = 0.35;
                    }
                    // Hemispherical Cupola Dome
                    else if (y >= domeTopY && y < towerTopY - galleryH - lanternH) {
                        const domeT = clamp01((y - domeTopY) / (towerTopY - galleryH - lanternH - domeTopY));
                        const domeHalfW = lanternHalfW * 1.12 * Math.sqrt(Math.max(0, 1 - (1 - domeT) * (1 - domeT)));
                        if (absDxT <= domeHalfW) {
                            hitTower = true;
                            const nx = dxT / Math.max(1, domeHalfW);
                            const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
                            lum = clamp01(0.32 + nz * 0.48 - nx * 0.36);
                            warm = clamp01(0.22 + (1 - domeT) * 0.18 - nx * 0.14);
                        }
                    }
                    // Glass Lantern Room (radiant warm beacon core with crisp vertical mullions)
                    else if (y >= towerTopY - galleryH - lanternH && y < towerTopY - galleryH) {
                        if (absDxT <= lanternHalfW) {
                            hitTower = true;
                            const nx = absDxT / Math.max(1, lanternHalfW);
                            const mullion = Math.abs(nx - 0.52) < 0.09 ? 0.35 : 0;
                            const core = 1 - nx * 0.35;
                            lum = clamp01(0.92 * core - mullion * 0.45 + 0.12);
                            warm = clamp01(0.90 * core - mullion * 0.35 + 0.1);
                        }
                    }
                    // Cantilevered Observation Gallery Ring & Rail
                    else if (y >= towerTopY - galleryH && y < towerTopY) {
                        if (absDxT <= galleryHalfW) {
                            hitTower = true;
                            const nx = dxT / Math.max(1, galleryHalfW);
                            const deckT = (y - (towerTopY - galleryH)) / galleryH;
                            const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
                            lum = clamp01(0.45 + nz * 0.42 - nx * 0.32 - deckT * 0.22);
                            warm = clamp01(0.42 * (1 - deckT));
                        }
                    }
                    // Tapered Cylindrical Masonry Shaft + Stone Plinth Base
                    else if (y >= towerTopY && y <= towerBaseY) {
                        const shaftT = clamp01((y - towerTopY) / Math.max(1, towerBaseY - towerTopY));
                        const isPlinth = y >= towerBaseY - basePlinthH;
                        const halfW = (halfWTop + (halfWBottom - halfWTop) * shaftT) * (isPlinth ? 1.18 : 1.0);
                        if (absDxT <= halfW) {
                            hitTower = true;
                            const nx = dxT / Math.max(1, halfW);
                            const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
                            // Sculptural 3D cylinder lighting: bright left-front face, deep curved pine shadow right
                            let cyl = 0.26 + nz * 0.48 - nx * 0.46;
                            // Crisp architectural shadow directly under the cantilevered gallery deck
                            if (shaftT < 0.12) {
                                cyl *= 0.32 + (shaftT / 0.12) * 0.68;
                            }
                            // Horizontal masonry band ribs
                            const band = Math.sin(shaftT * Math.PI * 10);
                            if (band > 0.82) cyl += 0.10;
                            if (isPlinth && y < towerBaseY - basePlinthH + 4) cyl += 0.16;

                            // Warm lantern down-spill near top of shaft
                            const spill = Math.exp(-shaftT * 3.4) * Math.max(0, nz);

                            // Illuminated vertical observatory windows on the lit face
                            const inWinX = Math.abs(nx + 0.18) < 0.13;
                            const inWinY = Math.abs(shaftT - 0.34) < 0.055 || Math.abs(shaftT - 0.62) < 0.055;
                            if (inWinX && inWinY) {
                                lum = 0.96;
                                warm = 0.94;
                            } else {
                                lum = clamp01(cyl + spill * 0.12);
                                warm = clamp01(spill * 0.34);
                            }
                        }
                    }

                    if (hitTower) {
                        kind = 3;
                        baseLum[idx] = clamp01(lum);
                        baseWarm[idx] = clamp01(warm);
                        dotKind[idx] = kind;
                        continue;
                    }

                    // 2. Foreground Terraced Coastal Headland
                    const headV = getHeadlandV(u, tU);
                    if (v >= headV) {
                        kind = 2;
                        const dBelow = v - headV;
                        const slope = (getHeadlandV(u + epsU, tU) - getHeadlandV(u - epsU, tU)) / (2 * epsU);

                        const distToTower = Math.abs(u - tU);
                        const beaconWash = Math.exp(-distToTower * 6.0) * Math.exp(-dBelow * 12.0);

                        // Topographic elevation contour terraces across the cliff face
                        const strata = Math.sin(v * 64 + fbm1D(u * 11) * 1.5);
                        const terraceEdge = strata > 0.68 ? (strata - 0.68) * 1.25 : 0;

                        // Crisp rim light along the headland ridge
                        const crestRim = Math.exp(-dBelow * 38.0) * 0.56;
                        // Strong directional cliff shading (left-facing lit, right-facing dark shadowed)
                        const slopeLight = clamp01(0.32 - slope * 0.58);

                        lum = clamp01(
                            0.12 +
                            slopeLight * 0.42 +
                            crestRim +
                            terraceEdge * 0.28 +
                            beaconWash * 0.34 -
                            dBelow * 0.38
                        );
                        warm = clamp01(beaconWash * 0.56 + crestRim * Math.exp(-distToTower * 5.0) * 0.48);

                        baseLum[idx] = lum;
                        baseWarm[idx] = warm;
                        dotKind[idx] = kind;
                        continue;
                    }

                    // 3. Midground Coastal Ridge (Left-Center)
                    const midV = getMidRidgeV(u);
                    if (v >= midV) {
                        kind = 1;
                        const dBelow = v - midV;
                        const slope = (getMidRidgeV(u + epsU) - getMidRidgeV(u - epsU)) / (2 * epsU);
                        const crest = Math.exp(-dBelow * 40.0) * 0.44;
                        const slopeShade = clamp01(0.30 + slope * 0.52);
                        const strata = Math.sin(v * 72 + u * 9) > 0.76 ? 0.16 : 0;
                        lum = clamp01(0.14 + slopeShade * 0.30 + crest + strata - dBelow * 0.34);
                        warm = clamp01(crest * Math.exp(-Math.abs(u - tU) * 3.0) * 0.32);

                        baseLum[idx] = lum;
                        baseWarm[idx] = warm;
                        dotKind[idx] = kind;
                        continue;
                    }

                    // 4. Distant Archipelago Mountain Range (Sculpted Faceted Ridges)
                    const farV = getFarRidgeV(u);
                    if (v >= farV) {
                        kind = 1;
                        const dBelow = v - farV;
                        const slope = (getFarRidgeV(u + epsU) - getFarRidgeV(u - epsU)) / (2 * epsU);
                        // Light coming from the lighthouse / upper-right-center direction
                        const lightDir = u < tU ? 1 : -1;
                        const ridgeFacet = clamp01(0.28 + slope * lightDir * 0.78);
                        const rim = Math.exp(-dBelow * 44.0) * 0.38;
                        const contour = Math.sin(v * 82 + fbm1D(u * 14) * 1.2) > 0.80 ? 0.10 : 0;
                        lum = clamp01((0.10 + ridgeFacet * 0.30 + rim + contour - dBelow * 0.25) * (0.55 + topFade * 0.45));
                        warm = clamp01(rim * Math.exp(-Math.abs(u - tU) * 3.2) * 0.40);

                        baseLum[idx] = lum;
                        baseWarm[idx] = warm;
                        dotKind[idx] = kind;
                        continue;
                    }

                    // 5. Sky Mist & Smooth Radial Beacon Halo (no harsh blob edge)
                    kind = 0;
                    const dxL = (x - towerX) / height;
                    const dyL = (y - lanternY) / height;
                    const distL = Math.hypot(dxL, dyL);

                    const tightGlow = Math.exp(-distL * 6.2) * 0.68;
                    const wideMist = Math.exp(-distL * 2.1) * 0.18;
                    const horizonMist = Math.exp(-Math.pow((0.72 - v) / 0.20, 2)) * 0.13;

                    lum = clamp01((tightGlow + wideMist + horizonMist) * topFade);
                    warm = clamp01(Math.exp(-distL * 5.2) * 0.86);

                    baseLum[idx] = lum;
                    baseWarm[idx] = warm;
                    dotKind[idx] = kind;
                }
            }
        }

        // Interactive pointer & click sonar state
        const pointer = {
            x: 0,
            y: 0,
            targetX: 0,
            targetY: 0,
            active: false,
            strength: 0,
            pulseX: 0,
            pulseY: 0,
            pulseStart: -20
        };

        let containerRect = null;
        const refreshRect = () => {
            containerRect = container.getBoundingClientRect();
        };

        container.addEventListener('pointermove', (e) => {
            if (!containerRect) refreshRect();
            pointer.targetX = e.clientX - containerRect.left;
            pointer.targetY = e.clientY - containerRect.top;
            if (!pointer.active) {
                pointer.x = pointer.targetX;
                pointer.y = pointer.targetY;
            }
            pointer.active = true;
        }, { passive: true });

        container.addEventListener('pointerleave', () => {
            pointer.active = false;
        });

        container.addEventListener('click', (e) => {
            refreshRect();
            pointer.pulseX = e.clientX - containerRect.left;
            pointer.pulseY = e.clientY - containerRect.top;
            pointer.pulseStart = performance.now() * 0.001;
            playSound('sonar');
            if (prefersReducedMotion) renderFrame(performance.now());
        });

        window.addEventListener('scroll', () => {
            containerRect = null;
        }, { passive: true });

        let isVisible = false;
        let rafId = 0;
        let lastDraw = 0;

        function renderFrame(now, force = false) {
            rafId = 0;
            if (!force && !isVisible && !prefersReducedMotion) return;
            if (!force && perfState.hidden && !prefersReducedMotion) return;

            const minInterval = perfState.lowPower ? 44 : 20;
            if (!force && !prefersReducedMotion && now - lastDraw < minInterval) {
                rafId = requestAnimationFrame(renderFrame);
                return;
            }
            lastDraw = now;

            const t = prefersReducedMotion ? 1.8 : now * 0.001;

            // Smooth pointer spring & strength fade
            pointer.x += (pointer.targetX - pointer.x) * 0.14;
            pointer.y += (pointer.targetY - pointer.y) * 0.14;
            const targetStrength = pointer.active ? 1 : 0;
            pointer.strength += (targetStrength - pointer.strength) * 0.09;

            const hasPointer = pointer.strength > 0.015;
            const pointerRadSq = (height * 0.34) * (height * 0.34);

            const pulseAge = t - pointer.pulseStart;
            const hasPulse = pulseAge > 0 && pulseAge < 2.8;
            const pulseR = pulseAge * Math.max(width, height) * 0.42;
            const pulseBand = Math.max(26, height * 0.12);
            const pulseFade = hasPulse ? (1 - pulseAge / 2.8) : 0;

            // Gentle meditative lighthouse beam sweeping diagonally across the upper-left sky mist
            const beamAngle = -Math.PI + 0.14 + Math.sin(t * 0.30) * 0.09;
            const beamCos = Math.cos(beamAngle);
            const beamSin = Math.sin(beamAngle);
            const beaconBreath = 0.93 + Math.sin(t * 1.45) * 0.07;

            ctx.clearRect(0, 0, width, height);

            bucketLen[0] = 0;
            bucketLen[1] = 0;
            bucketLen[2] = 0;
            bucketLen[3] = 0;
            bucketLen[4] = 0;

            const invH = 1 / Math.max(1, height);
            const invW = 1 / Math.max(1, width);
            const twoPi = Math.PI * 2;

            for (let i = 0; i < dotCount; i++) {
                const x = posX[i];
                const y = posY[i];
                const kind = dotKind[i];
                let lum = baseLum[i];
                let warm = baseWarm[i];
                const bayer = bayerVal[i];

                // Dynamic Sky Lighthouse Beam & Breathing Aura
                if (kind === 0) {
                    const dx = (x - towerX) * invH;
                    const dy = (y - lanternY) * invH;
                    // Sweeping primary beam stretching gracefully to the left
                    const along = dx * beamCos + dy * beamSin;
                    if (along > 0.03 && along < 2.6) {
                        const perp = Math.abs(-dx * beamSin + dy * beamCos);
                        const coneWidth = 0.026 + along * 0.17;
                        if (perp < coneWidth) {
                            const falloff = 1 - perp / coneWidth;
                            const distAtten = Math.exp(-along * 0.72);
                            const vFade = clamp01((y * invH - 0.04) / 0.22);
                            const beamBoost = falloff * falloff * distAtten * 0.56 * vFade * beaconBreath;
                            lum += beamBoost;
                            warm = Math.max(warm, beamBoost * 1.15);
                        }
                    }
                    // Opposing secondary back-beam toward the right horizon
                    const alongBack = -along;
                    if (alongBack > 0.03 && alongBack < 1.4) {
                        const perp = Math.abs(-dx * beamSin + dy * beamCos);
                        const coneWidth = 0.024 + alongBack * 0.15;
                        if (perp < coneWidth) {
                            const falloff = 1 - perp / coneWidth;
                            const distAtten = Math.exp(-alongBack * 1.15);
                            const vFade = clamp01((y * invH - 0.04) / 0.22);
                            const beamBoost = falloff * falloff * distAtten * 0.38 * vFade * beaconBreath;
                            lum += beamBoost;
                            warm = Math.max(warm, beamBoost * 1.05);
                        }
                    }
                    if (warm > 0.35) {
                        lum *= beaconBreath;
                    }
                }
                // Dynamic Water Surface: Perspective Swells & Shimmering Beacon Reflection Pillar
                else if (kind === 4) {
                    const depth = waterDepth[i];
                    const persp = 0.25 + depth * 2.2;
                    const wavePhase = (y * 0.17 / persp) - t * 1.15;
                    const wave1 = Math.sin(wavePhase + Math.sin(x * 0.014 + t * 0.45) * 1.6);
                    const wave2 = Math.sin(wavePhase * 1.9 - x * 0.021 + t * 0.72) * 0.45;
                    const swell = (wave1 + wave2) * 0.5;

                    // Horizontal glistening wave crests
                    lum += swell * (0.09 + depth * 0.09);

                    // Reflected shimmering lighthouse light column on the water
                    const dxTower = Math.abs(x - towerX) * invH;
                    const pillarHalfW = 0.035 + depth * 0.19 + Math.abs(swell) * 0.04;
                    if (dxTower < pillarHalfW) {
                        const horiz = 1 - dxTower / pillarHalfW;
                        const glintWave = Math.max(0, Math.sin(depth * 34 - t * 2.4 + Math.sin(x * 0.04) * 1.8));
                        const shimmer = horiz * horiz * (0.28 + glintWave * 0.72) * (1 - depth * 0.32) * beaconBreath;
                        lum += shimmer * 0.76;
                        warm = Math.max(warm, shimmer * 1.05);
                    }

                    // Soft horizontal reflections across left coastal water
                    if (waterRefl[i] > 0.05 && swell > 0.15) {
                        lum += waterRefl[i] * swell * 0.14;
                    }
                }
                // Subtle lantern breathing on the tower lantern core
                else if (kind === 3 && warm > 0.7) {
                    lum = clamp01(lum * (0.94 + Math.sin(t * 2.2) * 0.06));
                }

                // Interactive Pointer Drafting-Lamp Illumination
                if (hasPointer) {
                    const dxp = x - pointer.x;
                    const dyp = y - pointer.y;
                    const dSq = dxp * dxp + dyp * dyp;
                    if (dSq < pointerRadSq) {
                        const f = 1 - Math.sqrt(dSq / pointerRadSq);
                        const boost = f * f * 0.36 * pointer.strength;
                        lum += boost;
                        warm = Math.max(warm, boost * 1.35);
                    }
                }

                // Interactive Click Halftone Sonar Wave
                if (hasPulse) {
                    const dxp = x - pointer.pulseX;
                    const dyp = y - pointer.pulseY;
                    const dist = Math.hypot(dxp, dyp);
                    const ringDiff = Math.abs(dist - pulseR);
                    if (ringDiff < pulseBand) {
                        const ring = Math.cos((ringDiff / pulseBand) * Math.PI * 0.5) * pulseFade;
                        lum += ring * 0.44;
                        warm = Math.max(warm, ring * 0.95);
                    }
                }

                if (lum <= 0.025) continue;
                if (lum > 1) lum = 1;

                // Ordered Bayer stipple threshold for low-luminance mist & shadow edges
                // Ensures smooth airy dissolution into the #193c32 footer fade above!
                if (lum < 0.26) {
                    const norm = lum / 0.26;
                    if (norm < bayer * 0.95) continue;
                }

                // Radius modulation (true halftone dot sizing)
                const radius = (0.18 + Math.pow(lum, 0.86) * 0.82) * maxR;
                if (radius < 0.38) continue;

                // Smooth Bayer-dithered bucket transitions (eliminates any hard color contour rings!)
                const ditherWarm = warm + (bayer - 0.5) * 0.16;
                const ditherLum = lum + (bayer - 0.5) * 0.12;
                let bIdx = 0;
                if (ditherWarm > 0.64 && lum > 0.48) {
                    bIdx = 4; // Signature safety orange (#ff713c)
                } else if (ditherWarm > 0.36 && lum > 0.26) {
                    bIdx = 3; // Warm apricot-gold rim
                } else if (ditherLum > 0.58) {
                    bIdx = 2; // Crisp archival paper (#f7f5ed)
                } else if (ditherLum > 0.26) {
                    bIdx = 1; // Luminous sage midtone
                } else {
                    bIdx = 0; // Subtle atmospheric mist stipple
                }

                const k = bucketLen[bIdx]++;
                bucketX[bIdx][k] = x;
                bucketY[bIdx][k] = y;
                bucketR[bIdx][k] = radius;
            }

            // Flush 5 batched draw calls
            for (let b = 0; b < 5; b++) {
                const count = bucketLen[b];
                if (count === 0) continue;
                const bx = bucketX[b];
                const by = bucketY[b];
                const br = bucketR[b];

                ctx.fillStyle = BUCKET_COLORS[b];
                ctx.beginPath();
                if (b === 4) {
                    // Crisp 45-degree diamond pips for safety-orange survey glints & beacon core
                    for (let k = 0; k < count; k++) {
                        const x = bx[k];
                        const y = by[k];
                        const r = br[k] * 1.12;
                        ctx.moveTo(x, y - r);
                        ctx.lineTo(x + r, y);
                        ctx.lineTo(x, y + r);
                        ctx.lineTo(x - r, y);
                        ctx.closePath();
                    }
                } else {
                    // Organic circular halftone dots for terrain, architecture, mist & water
                    for (let k = 0; k < count; k++) {
                        const x = bx[k];
                        const y = by[k];
                        const r = br[k];
                        ctx.moveTo(x + r, y);
                        ctx.arc(x, y, r, 0, twoPi);
                    }
                }
                ctx.fill();
            }

            if (!prefersReducedMotion && isVisible && !perfState.hidden) {
                rafId = requestAnimationFrame(renderFrame);
            }
        }

        function startLoop() {
            if (prefersReducedMotion || !isVisible || perfState.hidden || rafId) return;
            rafId = requestAnimationFrame(renderFrame);
        }

        function stopLoop() {
            if (rafId) {
                cancelAnimationFrame(rafId);
                rafId = 0;
            }
        }

        buildStaticField();
        renderFrame(performance.now(), true);

        if (typeof IntersectionObserver === 'function') {
            const obs = new IntersectionObserver((entries) => {
                isVisible = entries[0].isIntersecting;
                if (isVisible) {
                    refreshRect();
                    if (prefersReducedMotion) renderFrame(performance.now(), true);
                    else startLoop();
                } else {
                    stopLoop();
                }
            }, { rootMargin: '120px 0px' });
            obs.observe(container);
        } else {
            isVisible = true;
            startLoop();
        }

        onLayoutChange(() => {
            containerRect = null;
            buildStaticField();
            renderFrame(performance.now(), true);
        });

        perfState.visibilityListeners.add((visible) => {
            if (visible && isVisible) startLoop();
            else stopLoop();
        });

        perfState.lowPowerListeners.add(() => {
            buildStaticField();
            renderFrame(performance.now(), true);
        });
    }

    /* ==========================================================================
       INITIALIZE ALL MODULES ON DOM READY
       ========================================================================== */
    function init() {
        initHero3DTopography();
        initFieldRecordCanvas();
        initCompassAndTilt();
        initTelemetryAndReveals();
        initProjectFilters();
        initTrainingToggle();
        initCertificateZoom();
        initCopyEmailControls();
        initCommandPalette();
        initLenisAndVelocitySkew();
        initTactileMicroInteractions();
        initAtmosphericPolish();
        initImageCachingAndPrefetch();
        initCustomScrollbar();
        initFooterHorizon();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

