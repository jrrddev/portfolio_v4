// Footer halftone horizon canvas
import { prefersReducedMotion, playSound, perfState, onLayoutChange } from './core.js';

// Footer halftone horizon canvas
export function initFooterHorizon() {
    const container = document.querySelector('.footer-horizon');
    const canvas = container ? container.querySelector('.footer-horizon-canvas') : null;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    // 4x4 Bayer dithering matrix
    const bayer4 = new Float32Array([
        0 / 16, 8 / 16, 2 / 16, 10 / 16,
        12 / 16, 4 / 16, 14 / 16, 6 / 16,
        3 / 16, 11 / 16, 1 / 16, 9 / 16,
        15 / 16, 7 / 16, 13 / 16, 5 / 16
    ]);

    // Value noise for terrain edges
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

    // Precomputed scene buffers
    let posX = new Float32Array(0);
    let posY = new Float32Array(0);
    let baseLum = new Float32Array(0);
    let baseWarm = new Float32Array(0);
    let bayerVal = new Float32Array(0);
    let dotKind = new Uint8Array(0); // 0=sky, 1=farMtn, 2=headland, 3=tower, 4=water
    let waterDepth = new Float32Array(0);
    let waterRefl = new Float32Array(0);

    // Lighthouse anchor coordinates
    let towerX = 0;
    let lanternY = 0;
    let shoreY = 0;
    let maxR = 2.4;

    // Dot draw buckets (5 fill colors)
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

    // Background mountain range
    function getFarRidgeV(u) {
        const p0 = Math.exp(-Math.pow((u - 0.04) / 0.11, 2)) * 0.12;
        const p1 = Math.exp(-Math.pow((u - 0.22) / 0.14, 2)) * 0.23;
        const p2 = Math.exp(-Math.pow((u - 0.39) / 0.11, 2)) * 0.16;
        const p3 = Math.exp(-Math.pow((u - 0.56) / 0.12, 2)) * 0.11;
        const p4 = Math.exp(-Math.pow((u - 0.89) / 0.15, 2)) * 0.24;
        const crag = (fbm1D(u * 18.0 + 3.2) - 0.5) * 0.048;
        return 0.70 - (p0 + p1 + p2 + p3 + p4) + crag;
    }

    // Midground ridge
    function getMidRidgeV(u) {
        const h1 = Math.exp(-Math.pow((u - 0.13) / 0.15, 2)) * 0.095;
        const h2 = Math.exp(-Math.pow((u - 0.33) / 0.17, 2)) * 0.115;
        const h3 = Math.exp(-Math.pow((u - 0.49) / 0.11, 2)) * 0.065;
        const detail = (fbm1D(u * 23.0 + 9.7) - 0.5) * 0.026;
        return 0.718 - (h1 + h2 + h3) + detail;
    }

    // Foreground cliff under lighthouse
    function getHeadlandV(u, tU) {
        const d = u - tU;
        // Cliff slope leading up to tower plateau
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

        // Halftone grid spacing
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

        // Lighthouse dimensions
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

                // Top fade factor
                const topFade = clamp01((v - 0.03) / 0.25);

                let lum = 0;
                let warm = 0;
                let kind = 0;

                // Water below shoreline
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

                    // Water stipple
                    lum = 0.13 + depth * 0.18 + reflMask * 0.19;
                    // Shoreline highlight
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

                // Lighthouse tower
                const dxT = x - towerX;
                const absDxT = Math.abs(dxT);
                let hitTower = false;

                // Spire
                if (y >= spireTopY && y < domeTopY && absDxT <= 0.0065 * height) {
                    hitTower = true;
                    const spireT = clamp01((y - spireTopY) / (domeTopY - spireTopY));
                    lum = 0.45 + spireT * 0.48;
                    warm = 0.35;
                }
                // Dome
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
                // Lantern room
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
                // Gallery deck and rail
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
                // Tower shaft and base
                else if (y >= towerTopY && y <= towerBaseY) {
                    const shaftT = clamp01((y - towerTopY) / Math.max(1, towerBaseY - towerTopY));
                    const isPlinth = y >= towerBaseY - basePlinthH;
                    const halfW = (halfWTop + (halfWBottom - halfWTop) * shaftT) * (isPlinth ? 1.18 : 1.0);
                    if (absDxT <= halfW) {
                        hitTower = true;
                        const nx = dxT / Math.max(1, halfW);
                        const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
                        // Cylinder shading
                        let cyl = 0.26 + nz * 0.48 - nx * 0.46;
                        // Shadow under gallery deck
                        if (shaftT < 0.12) {
                            cyl *= 0.32 + (shaftT / 0.12) * 0.68;
                        }
                        // Horizontal bands
                        const band = Math.sin(shaftT * Math.PI * 10);
                        if (band > 0.82) cyl += 0.10;
                        if (isPlinth && y < towerBaseY - basePlinthH + 4) cyl += 0.16;

                        // Lantern spill light
                        const spill = Math.exp(-shaftT * 3.4) * Math.max(0, nz);

                        // Lit windows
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

                // Foreground headland
                const headV = getHeadlandV(u, tU);
                if (v >= headV) {
                    kind = 2;
                    const dBelow = v - headV;
                    const slope = (getHeadlandV(u + epsU, tU) - getHeadlandV(u - epsU, tU)) / (2 * epsU);

                    const distToTower = Math.abs(u - tU);
                    const beaconWash = Math.exp(-distToTower * 6.0) * Math.exp(-dBelow * 12.0);

                    // Cliff contour bands
                    const strata = Math.sin(v * 64 + fbm1D(u * 11) * 1.5);
                    const terraceEdge = strata > 0.68 ? (strata - 0.68) * 1.25 : 0;

                    // Ridge rim light
                    const crestRim = Math.exp(-dBelow * 38.0) * 0.56;
                    // Directional cliff shading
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

                // Midground ridge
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

                // Distant mountains
                const farV = getFarRidgeV(u);
                if (v >= farV) {
                    kind = 1;
                    const dBelow = v - farV;
                    const slope = (getFarRidgeV(u + epsU) - getFarRidgeV(u - epsU)) / (2 * epsU);
                    // Rim light from upper right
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

                // Sky mist and beacon glow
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

    // Pointer and click wave state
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

        // Smooth pointer easing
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

        // Lighthouse beam sweep angle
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

            // Sky beam and glow
            if (kind === 0) {
                const dx = (x - towerX) * invH;
                const dy = (y - lanternY) * invH;
                // Primary left beam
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
                // Secondary right beam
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
            // Water waves and reflection
            else if (kind === 4) {
                const depth = waterDepth[i];
                const persp = 0.25 + depth * 2.2;
                const wavePhase = (y * 0.17 / persp) - t * 1.15;
                const wave1 = Math.sin(wavePhase + Math.sin(x * 0.014 + t * 0.45) * 1.6);
                const wave2 = Math.sin(wavePhase * 1.9 - x * 0.021 + t * 0.72) * 0.45;
                const swell = (wave1 + wave2) * 0.5;

                // Wave highlights
                lum += swell * (0.09 + depth * 0.09);

                // Beacon reflection column
                const dxTower = Math.abs(x - towerX) * invH;
                const pillarHalfW = 0.035 + depth * 0.19 + Math.abs(swell) * 0.04;
                if (dxTower < pillarHalfW) {
                    const horiz = 1 - dxTower / pillarHalfW;
                    const glintWave = Math.max(0, Math.sin(depth * 34 - t * 2.4 + Math.sin(x * 0.04) * 1.8));
                    const shimmer = horiz * horiz * (0.28 + glintWave * 0.72) * (1 - depth * 0.32) * beaconBreath;
                    lum += shimmer * 0.76;
                    warm = Math.max(warm, shimmer * 1.05);
                }

                // Coastal water reflections
                if (waterRefl[i] > 0.05 && swell > 0.15) {
                    lum += waterRefl[i] * swell * 0.14;
                }
            }
            // Subtle lantern pulse
            else if (kind === 3 && warm > 0.7) {
                lum = clamp01(lum * (0.94 + Math.sin(t * 2.2) * 0.06));
            }

            // Pointer hover glow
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

            // Click pulse ring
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

            // Bayer stipple threshold for top fade
            if (lum < 0.26) {
                const norm = lum / 0.26;
                if (norm < bayer * 0.95) continue;
            }

            // Dot radius from luminance
            const radius = (0.18 + Math.pow(lum, 0.86) * 0.82) * maxR;
            if (radius < 0.38) continue;

            // Dithered color bucket index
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

        // Draw batched dot buckets
        for (let b = 0; b < 5; b++) {
            const count = bucketLen[b];
            if (count === 0) continue;
            const bx = bucketX[b];
            const by = bucketY[b];
            const br = bucketR[b];

            ctx.fillStyle = BUCKET_COLORS[b];
            ctx.beginPath();
            if (b === 4) {
                // Diamond dots for orange highlights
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
                // Circular dots for everything else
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

