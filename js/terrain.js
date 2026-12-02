// Hero terrain canvas, experience waves, and compass tilt
import { prefersReducedMotion, playSound, perfState, onLayoutChange } from './core.js';

// Hero terrain canvas
export function initHero3DTopography() {
    const plate = document.querySelector('.portrait-plate');
    const topoContainer = document.querySelector('.portrait-plate .topography');
    if (!plate || !topoContainer) return;

    const canvas = document.createElement('canvas');
    canvas.className = 'topo-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    topoContainer.appendChild(canvas);
    plate.classList.add('has-3d-topo');

    // Coordinate badge on portrait plate
    const coordsBadge = document.createElement('div');
    coordsBadge.className = 'plate-coords';
    coordsBadge.setAttribute('aria-hidden', 'true');
    coordsBadge.innerHTML = '<span class="coord-dot"></span><span class="coord-text">10.7202° N, 122.5621° E · ELEV 48M</span>';
    plate.appendChild(coordsBadge);
    const coordText = coordsBadge.querySelector('.coord-text');

    // Pointer state for terrain tilt and ripple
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

    // Trigger ripple on click
    plate.addEventListener('click', () => {
        pointer.pulseTime = performance.now() * 0.001;
        playSound('sonar');
    });

    // 2D canvas renderer
    let heroVisible = true;
    let rafId = 0;
    let lastRenderTime = 0;
    const ctx = canvas.getContext('2d');
    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, perfState.lowPower ? 1 : 1.5);

    function resizeCanvas() {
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

    // Terrain height lookup
    function getElevation(gx, gz, time) {
        const wave1 = Math.sin(gx * 1.45 + time * 0.45) * Math.cos(gz * 1.25 + time * 0.35) * 22;
        const wave2 = Math.sin(gx * 2.8 - gz * 1.9 + time * 0.25) * 9;
        const ridge = Math.cos((gx * gx + gz * gz) * 0.65 - time * 0.4) * 11;

        // Hover bump
        const dx = gx - pointer.x * 1.8;
        const dz = gz - pointer.y * 1.5;
        const distSq = dx * dx + dz * dz;
        const cursorPeak = (pointer.active && distSq < 3.5) ? Math.exp(-distSq * 1.6) * 26 : 0;

        // Click pulse wave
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

    // Precompute trig values per vertex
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

    // 2D canvas 3D projection grid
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

    function startActiveTerrainLoop() {
        if (prefersReducedMotion || !heroVisible || perfState.hidden || rafId) return;
        rafId = requestAnimationFrame(render3DCanvas);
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
        resizeCanvas();
    });

    function render3DCanvas(now) {
        rafId = 0;
        if (!heroVisible || perfState.hidden) return;

        if (perfState.lowPower && !pointer.active && now - lastRenderTime < 32) {
            if (!prefersReducedMotion) rafId = requestAnimationFrame(render3DCanvas);
            return;
        }
        lastRenderTime = now;
        animTime = prefersReducedMotion ? 1.2 : now * 0.001;
        flushCoordReadout();

        // Smooth pointer follow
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

        // Frame trig values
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

        // Longitudinal grid lines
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

        // Minor contour lines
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

        // Major contour lines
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

        // Peak markers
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

        // Cursor crosshair on terrain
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

}

// Experience section background waves
export function initFieldRecordCanvas() {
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

        // Batch all wave lines into one draw call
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


// Compass and portrait tilt
export function initCompassAndTilt() {
    const plate = document.querySelector('.portrait-plate');
    const print = document.querySelector('.portrait-print');
    const compass = document.querySelector('.compass');
    const needle = document.querySelector('.compass-needle');
    if (!plate || !compass || !needle) return;

    // Bearing label below compass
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

    // Portrait hover tilt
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

        // Update cardinal label when degree changes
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

