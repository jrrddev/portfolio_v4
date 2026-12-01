/**
 * Field Notes Tactile Audio Engine — Curated Multi-Soundpack Synthesizer
 * Zero-dependency Web Audio API procedural soundpacks:
 * 1. mechanical — Field Mechanical (tactile switches, brass detents & drafting foley)
 * 2. glass      — Soft Glass (minimal crystalline micro-pops & airy UI tones)
 * 3. marimba    — Warm Marimba (organic rosewood bars, felt mallet & gentle foley)
 * 4. analog     — Analog Console (warm filtered subtractive plucks & studio telemetry)
 */
(() => {
    'use strict';

    const STORAGE_PACK_KEY = 'jrrd-soundpack';
    const STORAGE_MUTE_KEY = 'jrrd-sound-muted';

    const PACKS = [
        {
            id: 'mechanical',
            name: 'Field Mechanical',
            shortLabel: 'Mech',
            description: 'Tactile switches, brass detents & rangefinder clicks'
        },
        {
            id: 'glass',
            name: 'Soft Glass',
            shortLabel: 'Glass',
            description: 'Subtle crystalline pops & airy minimal UI tones'
        },
        {
            id: 'marimba',
            name: 'Warm Marimba',
            shortLabel: 'Marimba',
            description: 'Organic rosewood bars, soft felt & paper foley'
        },
        {
            id: 'analog',
            name: 'Analog Console',
            shortLabel: 'Analog',
            description: 'Warm lowpass synth plucks & studio telemetry'
        }
    ];

    const PACK_IDS = new Set(PACKS.map((p) => p.id));

    let audioCtx = null;
    let masterGain = null;
    let compressor = null;
    let whiteNoiseBuffer = null;
    let pinkNoiseBuffer = null;

    let currentPack = 'mechanical';
    let isMuted = false;
    let userGestureUnlocked = false;

    const listeners = new Set();
    const lastPlayedAt = Object.create(null);

    const EVENT_COOLDOWN_MS = {
        hover: 45,
        navTick: 28,
        tap: 32,
        click: 24
    };

    const PASSIVE_EVENTS = new Set(['hover']);

    function markUnlocked() {
        userGestureUnlocked = true;
    }
    window.addEventListener('pointerdown', markUnlocked, { capture: true, passive: true, once: true });
    window.addEventListener('keydown', markUnlocked, { capture: true, passive: true, once: true });

    // Restore persisted user preferences safely
    try {
        const savedPack = localStorage.getItem(STORAGE_PACK_KEY);
        if (savedPack && PACK_IDS.has(savedPack)) {
            currentPack = savedPack;
        }
        const savedMute = localStorage.getItem(STORAGE_MUTE_KEY);
        if (savedMute === '1' || savedMute === 'true') {
            isMuted = true;
        }
    } catch (_) {
        // Ignore storage restrictions (private mode / embedded webview)
    }

    function ensureContext() {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;

        if (!audioCtx) {
            audioCtx = new AudioContextClass();

            compressor = audioCtx.createDynamicsCompressor();
            compressor.threshold.setValueAtTime(-6, audioCtx.currentTime);
            compressor.knee.setValueAtTime(10, audioCtx.currentTime);
            compressor.ratio.setValueAtTime(8, audioCtx.currentTime);
            compressor.attack.setValueAtTime(0.001, audioCtx.currentTime);
            compressor.release.setValueAtTime(0.06, audioCtx.currentTime);

            masterGain = audioCtx.createGain();
            masterGain.gain.setValueAtTime(1.5, audioCtx.currentTime);

            const outputGain = audioCtx.createGain();
            outputGain.gain.setValueAtTime(1.25, audioCtx.currentTime);

            masterGain.connect(compressor);
            compressor.connect(outputGain);
            outputGain.connect(audioCtx.destination);

            whiteNoiseBuffer = createNoiseBuffer(audioCtx, 'white', 0.35);
            pinkNoiseBuffer = createNoiseBuffer(audioCtx, 'pink', 0.35);
        }

        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }

        return audioCtx;
    }

    function createNoiseBuffer(ctx, mode, seconds) {
        const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);

        if (mode === 'pink') {
            let b0 = 0;
            let b1 = 0;
            let b2 = 0;
            let b3 = 0;
            let b4 = 0;
            let b5 = 0;
            let b6 = 0;
            for (let i = 0; i < length; i++) {
                const white = Math.random() * 2 - 1;
                b0 = 0.99886 * b0 + white * 0.0555179;
                b1 = 0.99332 * b1 + white * 0.0750759;
                b2 = 0.96900 * b2 + white * 0.1538520;
                b3 = 0.86650 * b3 + white * 0.3104856;
                b4 = 0.55000 * b4 + white * 0.5329522;
                b5 = -0.7616 * b5 - white * 0.0168980;
                data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.18;
                b6 = white * 0.115926;
            }
        } else {
            for (let i = 0; i < length; i++) {
                data[i] = Math.random() * 2 - 1;
            }
        }
        return buffer;
    }

    // Subtle organic pitch jitter so consecutive UI triggers never feel robotic
    function jitter(amount = 0.025) {
        return 1 + (Math.random() * 2 - 1) * amount;
    }

    function tone(ctx, {
        type = 'sine',
        freqStart,
        freqEnd = freqStart,
        start = ctx.currentTime,
        duration = 0.06,
        attack = 0.002,
        gain = 0.2,
        filterType = null,
        filterFreq = 2400,
        filterFreqEnd = null,
        filterQ = 1
    }) {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(20, freqStart), start);
        if (freqEnd !== freqStart) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + duration);
        }

        const safeAttack = Math.min(attack, duration * 0.45);
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(Math.max(0.0002, gain), start + safeAttack);
        env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        if (filterType) {
            const filter = ctx.createBiquadFilter();
            filter.type = filterType;
            filter.Q.setValueAtTime(filterQ, start);
            filter.frequency.setValueAtTime(Math.max(40, filterFreq), start);
            if (filterFreqEnd && filterFreqEnd !== filterFreq) {
                filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterFreqEnd), start + duration);
            }
            osc.connect(filter);
            filter.connect(env);
        } else {
            osc.connect(env);
        }

        env.connect(masterGain);
        osc.start(start);
        osc.stop(start + duration + 0.015);
    }

    function noiseBurst(ctx, {
        color = 'white',
        start = ctx.currentTime,
        duration = 0.015,
        attack = 0.001,
        gain = 0.16,
        filterType = 'bandpass',
        filterFreq = 2200,
        filterFreqEnd = null,
        filterQ = 1.6
    }) {
        const buffer = color === 'pink' ? pinkNoiseBuffer : whiteNoiseBuffer;
        if (!buffer) return;

        const src = ctx.createBufferSource();
        src.buffer = buffer;

        const filter = ctx.createBiquadFilter();
        filter.type = filterType;
        filter.Q.setValueAtTime(filterQ, start);
        filter.frequency.setValueAtTime(Math.max(60, filterFreq), start);
        if (filterFreqEnd && filterFreqEnd !== filterFreq) {
            filter.frequency.exponentialRampToValueAtTime(Math.max(60, filterFreqEnd), start + duration);
        }

        const env = ctx.createGain();
        const safeAttack = Math.min(attack, duration * 0.45);
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(Math.max(0.0002, gain), start + safeAttack);
        env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        src.connect(filter);
        filter.connect(env);
        env.connect(masterGain);

        const maxOffset = Math.max(0, buffer.duration - duration - 0.02);
        const offset = Math.random() * maxOffset;
        src.start(start, offset, duration + 0.01);
    }

    /* ======================================================================
       SOUNDPACK 1: FIELD MECHANICAL
       Crisp tactile switches, Leica-style brass detents & drafting foley
       ====================================================================== */
    const mechanicalPack = {
        click(ctx, now) {
            const j = jitter(0.03);
            // Crisp mechanical keycap snap transient
            noiseBurst(ctx, {
                color: 'white',
                start: now,
                duration: 0.011,
                attack: 0.0008,
                gain: 0.34,
                filterType: 'bandpass',
                filterFreq: 2650 * j,
                filterQ: 2.1
            });
            // Tactile housing thock
            tone(ctx, {
                type: 'triangle',
                freqStart: 215 * j,
                freqEnd: 78,
                start: now,
                duration: 0.036,
                attack: 0.001,
                gain: 0.32
            });
            // Tiny metallic spring ping
            tone(ctx, {
                type: 'sine',
                freqStart: 3700 * j,
                freqEnd: 2900 * j,
                start: now + 0.002,
                duration: 0.022,
                attack: 0.001,
                gain: 0.075
            });
        },

        tap(ctx, now) {
            const j = jitter(0.04);
            // Soft drafting-paper / desk tap
            noiseBurst(ctx, {
                color: 'pink',
                start: now,
                duration: 0.014,
                attack: 0.001,
                gain: 0.22,
                filterType: 'bandpass',
                filterFreq: 1350 * j,
                filterQ: 1.3
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 145 * j,
                freqEnd: 68,
                start: now,
                duration: 0.032,
                attack: 0.001,
                gain: 0.16
            });
        },

        hover(ctx, now) {
            const j = jitter(0.04);
            // Hair-fine escapement tick
            noiseBurst(ctx, {
                color: 'white',
                start: now,
                duration: 0.006,
                attack: 0.0005,
                gain: 0.075,
                filterType: 'highpass',
                filterFreq: 4600 * j,
                filterQ: 1.2
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 1950 * j,
                freqEnd: 1550 * j,
                start: now,
                duration: 0.011,
                attack: 0.0008,
                gain: 0.03
            });
        },

        filter(ctx, now, opts) {
            const step = Number.isFinite(opts?.step) ? opts.step : 0;
            const ratio = Math.pow(1.11, step % 5);
            noiseBurst(ctx, {
                color: 'white',
                start: now,
                duration: 0.012,
                attack: 0.0008,
                gain: 0.3,
                filterType: 'bandpass',
                filterFreq: 2200 * ratio,
                filterQ: 2.6
            });
            tone(ctx, {
                type: 'triangle',
                freqStart: 520 * ratio,
                freqEnd: 360 * ratio,
                start: now,
                duration: 0.045,
                attack: 0.001,
                gain: 0.24
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 1040 * ratio,
                freqEnd: 980 * ratio,
                start: now + 0.005,
                duration: 0.04,
                attack: 0.002,
                gain: 0.09
            });
        },

        modalOpen(ctx, now) {
            // Slide whoosh + crisp brass latch click
            noiseBurst(ctx, {
                color: 'pink',
                start: now,
                duration: 0.065,
                attack: 0.008,
                gain: 0.18,
                filterType: 'bandpass',
                filterFreq: 680,
                filterFreqEnd: 2100,
                filterQ: 1.4
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 320,
                freqEnd: 640,
                start: now + 0.018,
                duration: 0.065,
                attack: 0.004,
                gain: 0.16
            });
            noiseBurst(ctx, {
                color: 'white',
                start: now + 0.036,
                duration: 0.01,
                attack: 0.0008,
                gain: 0.24,
                filterType: 'bandpass',
                filterFreq: 3100,
                filterQ: 2.2
            });
        },

        modalClose(ctx, now) {
            noiseBurst(ctx, {
                color: 'pink',
                start: now,
                duration: 0.055,
                attack: 0.004,
                gain: 0.16,
                filterType: 'bandpass',
                filterFreq: 1750,
                filterFreqEnd: 520,
                filterQ: 1.4
            });
            tone(ctx, {
                type: 'triangle',
                freqStart: 460,
                freqEnd: 195,
                start: now + 0.006,
                duration: 0.055,
                attack: 0.002,
                gain: 0.17
            });
        },

        zoom(ctx, now, opts) {
            const zoomed = Boolean(opts?.zoomed);
            noiseBurst(ctx, {
                color: 'white',
                start: now,
                duration: 0.01,
                attack: 0.001,
                gain: 0.2,
                filterType: 'bandpass',
                filterFreq: zoomed ? 3000 : 1900,
                filterQ: 2.0
            });
            tone(ctx, {
                type: 'sine',
                freqStart: zoomed ? 560 : 880,
                freqEnd: zoomed ? 920 : 520,
                start: now,
                duration: 0.075,
                attack: 0.003,
                gain: 0.18
            });
        },

        sonar(ctx, now) {
            // Cartographic survey rangefinder ping with subtle elevation echo
            noiseBurst(ctx, {
                color: 'white',
                start: now,
                duration: 0.009,
                attack: 0.0008,
                gain: 0.22,
                filterType: 'bandpass',
                filterFreq: 2800,
                filterQ: 2.5
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 1318.5,
                freqEnd: 1312,
                start: now,
                duration: 0.28,
                attack: 0.003,
                gain: 0.18
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 1975.5,
                freqEnd: 1968,
                start: now + 0.006,
                duration: 0.19,
                attack: 0.003,
                gain: 0.06
            });
            // Echo pulse
            tone(ctx, {
                type: 'sine',
                freqStart: 1318.5,
                freqEnd: 1310,
                start: now + 0.135,
                duration: 0.22,
                attack: 0.006,
                gain: 0.075
            });
        },

        navTick(ctx, now) {
            const j = jitter(0.03);
            noiseBurst(ctx, {
                color: 'white',
                start: now,
                duration: 0.006,
                attack: 0.0005,
                gain: 0.19,
                filterType: 'bandpass',
                filterFreq: 3250 * j,
                filterQ: 2.4
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 820 * j,
                freqEnd: 540 * j,
                start: now,
                duration: 0.018,
                attack: 0.001,
                gain: 0.11
            });
        },

        success(ctx, now) {
            // Crisp instrument confirmation double-tone (A5 -> E6)
            noiseBurst(ctx, {
                color: 'white',
                start: now,
                duration: 0.008,
                attack: 0.0006,
                gain: 0.18,
                filterType: 'bandpass',
                filterFreq: 2900,
                filterQ: 2.0
            });
            tone(ctx, {
                type: 'triangle',
                freqStart: 880,
                start: now,
                duration: 0.12,
                attack: 0.002,
                gain: 0.18
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 1318.5,
                start: now + 0.068,
                duration: 0.2,
                attack: 0.003,
                gain: 0.2
            });
        },

        packSwitch(ctx, now) {
            mechanicalPack.click(ctx, now);
            tone(ctx, {
                type: 'sine',
                freqStart: 987.77,
                freqEnd: 1318.5,
                start: now + 0.05,
                duration: 0.11,
                attack: 0.002,
                gain: 0.15
            });
        }
    };

    /* ======================================================================
       SOUNDPACK 2: SOFT GLASS
       Minimal crystalline UI droplets, frosted air & spatial micro-pops
       ====================================================================== */
    const glassPack = {
        click(ctx, now) {
            const j = jitter(0.025);
            tone(ctx, {
                type: 'sine',
                freqStart: 690 * j,
                freqEnd: 980 * j,
                start: now,
                duration: 0.036,
                attack: 0.0015,
                gain: 0.24
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 2080 * j,
                freqEnd: 1960 * j,
                start: now + 0.002,
                duration: 0.06,
                attack: 0.002,
                gain: 0.085
            });
        },

        tap(ctx, now) {
            const j = jitter(0.03);
            tone(ctx, {
                type: 'sine',
                freqStart: 420 * j,
                freqEnd: 290 * j,
                start: now,
                duration: 0.042,
                attack: 0.002,
                gain: 0.16
            });
        },

        hover(ctx, now) {
            const j = jitter(0.03);
            tone(ctx, {
                type: 'sine',
                freqStart: 1860 * j,
                freqEnd: 2120 * j,
                start: now,
                duration: 0.018,
                attack: 0.002,
                gain: 0.045
            });
        },

        filter(ctx, now, opts) {
            const notes = [1046.5, 1174.66, 1318.51, 1567.98, 1760];
            const idx = Math.abs(Number(opts?.step) || 0) % notes.length;
            const freq = notes[idx];
            tone(ctx, {
                type: 'sine',
                freqStart: freq * 0.94,
                freqEnd: freq,
                start: now,
                duration: 0.085,
                attack: 0.002,
                gain: 0.19
            });
            tone(ctx, {
                type: 'sine',
                freqStart: freq * 2,
                start: now + 0.004,
                duration: 0.065,
                attack: 0.002,
                gain: 0.05
            });
        },

        modalOpen(ctx, now) {
            tone(ctx, {
                type: 'sine',
                freqStart: 659.25,
                freqEnd: 659.25,
                start: now,
                duration: 0.17,
                attack: 0.012,
                gain: 0.14
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 987.77,
                freqEnd: 987.77,
                start: now + 0.028,
                duration: 0.21,
                attack: 0.012,
                gain: 0.14
            });
            noiseBurst(ctx, {
                color: 'pink',
                start: now,
                duration: 0.07,
                attack: 0.015,
                gain: 0.06,
                filterType: 'highpass',
                filterFreq: 3200
            });
        },

        modalClose(ctx, now) {
            tone(ctx, {
                type: 'sine',
                freqStart: 987.77,
                freqEnd: 659.25,
                start: now,
                duration: 0.11,
                attack: 0.004,
                gain: 0.14
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 659.25,
                freqEnd: 493.88,
                start: now + 0.025,
                duration: 0.11,
                attack: 0.004,
                gain: 0.1
            });
        },

        zoom(ctx, now, opts) {
            const zoomed = Boolean(opts?.zoomed);
            const f1 = zoomed ? 783.99 : 1174.66;
            const f2 = zoomed ? 1174.66 : 783.99;
            tone(ctx, {
                type: 'sine',
                freqStart: f1,
                freqEnd: f2,
                start: now,
                duration: 0.095,
                attack: 0.004,
                gain: 0.17
            });
            tone(ctx, {
                type: 'sine',
                freqStart: f2 * 2,
                start: now + 0.015,
                duration: 0.08,
                attack: 0.004,
                gain: 0.045
            });
        },

        sonar(ctx, now) {
            tone(ctx, {
                type: 'sine',
                freqStart: 1046.5,
                start: now,
                duration: 0.34,
                attack: 0.006,
                gain: 0.19
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 2093,
                start: now + 0.008,
                duration: 0.24,
                attack: 0.008,
                gain: 0.065
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 1567.98,
                start: now + 0.14,
                duration: 0.26,
                attack: 0.01,
                gain: 0.085
            });
        },

        navTick(ctx, now) {
            const j = jitter(0.025);
            tone(ctx, {
                type: 'sine',
                freqStart: 1568 * j,
                freqEnd: 1720 * j,
                start: now,
                duration: 0.024,
                attack: 0.0015,
                gain: 0.11
            });
        },

        success(ctx, now) {
            const chord = [1046.5, 1318.51, 1567.98];
            chord.forEach((freq, i) => {
                tone(ctx, {
                    type: 'sine',
                    freqStart: freq,
                    start: now + i * 0.046,
                    duration: 0.24,
                    attack: 0.005,
                    gain: 0.15
                });
            });
        },

        packSwitch(ctx, now) {
            tone(ctx, {
                type: 'sine',
                freqStart: 783.99,
                start: now,
                duration: 0.12,
                attack: 0.004,
                gain: 0.17
            });
            tone(ctx, {
                type: 'sine',
                freqStart: 1174.66,
                start: now + 0.055,
                duration: 0.22,
                attack: 0.005,
                gain: 0.18
            });
        }
    };

    /* ======================================================================
       SOUNDPACK 3: WARM MARIMBA
       Rosewood bar modal overtones (1x + 3.98x), felt mallet & organic foley
       ====================================================================== */
    function marimbaBar(ctx, freq, start, duration, gain = 0.24) {
        // Soft felt mallet impact
        noiseBurst(ctx, {
            color: 'pink',
            start,
            duration: 0.01,
            attack: 0.0008,
            gain: gain * 0.55,
            filterType: 'bandpass',
            filterFreq: Math.min(3400, freq * 2.4),
            filterQ: 1.5
        });
        // Warm fundamental resonance
        tone(ctx, {
            type: 'sine',
            freqStart: freq,
            freqEnd: freq * 0.996,
            start,
            duration,
            attack: 0.002,
            gain
        });
        // Signature rosewood 4th harmonic overtone (fast decay)
        tone(ctx, {
            type: 'sine',
            freqStart: freq * 3.98,
            start,
            duration: Math.min(0.055, duration * 0.35),
            attack: 0.001,
            gain: gain * 0.22
        });
    }

    const marimbaPack = {
        click(ctx, now) {
            const j = jitter(0.025);
            marimbaBar(ctx, 523.25 * j, now, 0.09, 0.25);
        },

        tap(ctx, now) {
            const j = jitter(0.035);
            marimbaBar(ctx, 293.66 * j, now, 0.075, 0.18);
        },

        hover(ctx, now) {
            const j = jitter(0.04);
            noiseBurst(ctx, {
                color: 'pink',
                start: now,
                duration: 0.01,
                attack: 0.001,
                gain: 0.075,
                filterType: 'bandpass',
                filterFreq: 1850 * j,
                filterQ: 1.8
            });
        },

        filter(ctx, now, opts) {
            const scale = [587.33, 659.25, 783.99, 880, 1046.5];
            const idx = Math.abs(Number(opts?.step) || 0) % scale.length;
            marimbaBar(ctx, scale[idx], now, 0.13, 0.24);
        },

        modalOpen(ctx, now) {
            marimbaBar(ctx, 587.33, now, 0.14, 0.2);
            marimbaBar(ctx, 880, now + 0.045, 0.2, 0.22);
        },

        modalClose(ctx, now) {
            marimbaBar(ctx, 783.99, now, 0.12, 0.18);
            marimbaBar(ctx, 587.33, now + 0.04, 0.15, 0.17);
        },

        zoom(ctx, now, opts) {
            const zoomed = Boolean(opts?.zoomed);
            marimbaBar(ctx, zoomed ? 440 : 880, now, 0.11, 0.18);
            marimbaBar(ctx, zoomed ? 880 : 440, now + 0.04, 0.16, 0.19);
        },

        sonar(ctx, now) {
            marimbaBar(ctx, 587.33, now, 0.34, 0.24);
            marimbaBar(ctx, 1174.66, now + 0.02, 0.25, 0.11);
            marimbaBar(ctx, 880, now + 0.13, 0.28, 0.11);
        },

        navTick(ctx, now) {
            const j = jitter(0.03);
            marimbaBar(ctx, 880 * j, now, 0.045, 0.14);
        },

        success(ctx, now) {
            const notes = [587.33, 739.99, 880, 1174.66];
            notes.forEach((freq, i) => {
                marimbaBar(ctx, freq, now + i * 0.048, 0.24, 0.18);
            });
        },

        packSwitch(ctx, now) {
            marimbaBar(ctx, 440, now, 0.13, 0.21);
            marimbaBar(ctx, 659.25, now + 0.055, 0.22, 0.23);
        }
    };

    /* ======================================================================
       SOUNDPACK 4: ANALOG CONSOLE
       Warm subtractive lowpass plucks & vintage studio hardware telemetry
       ====================================================================== */
    function analogPluck(ctx, freq, start, duration, gain = 0.22, bright = 2400) {
        tone(ctx, {
            type: 'sawtooth',
            freqStart: freq,
            freqEnd: freq * 0.994,
            start,
            duration,
            attack: 0.002,
            gain: gain * 0.65,
            filterType: 'lowpass',
            filterFreq: bright,
            filterFreqEnd: Math.max(220, freq * 0.75),
            filterQ: 2.2
        });
        tone(ctx, {
            type: 'triangle',
            freqStart: freq * 0.5,
            start,
            duration: duration * 0.95,
            attack: 0.002,
            gain: gain * 0.55,
            filterType: 'lowpass',
            filterFreq: Math.min(1800, bright * 0.8),
            filterQ: 1
        });
    }

    const analogPack = {
        click(ctx, now) {
            const j = jitter(0.025);
            analogPluck(ctx, 392 * j, now, 0.068, 0.26, 2600);
            noiseBurst(ctx, {
                color: 'pink',
                start: now,
                duration: 0.008,
                attack: 0.0008,
                gain: 0.12,
                filterType: 'bandpass',
                filterFreq: 1800,
                filterQ: 1.6
            });
        },

        tap(ctx, now) {
            const j = jitter(0.03);
            tone(ctx, {
                type: 'triangle',
                freqStart: 196 * j,
                freqEnd: 88,
                start: now,
                duration: 0.06,
                attack: 0.002,
                gain: 0.22,
                filterType: 'lowpass',
                filterFreq: 780,
                filterFreqEnd: 220,
                filterQ: 1.5
            });
        },

        hover(ctx, now) {
            const j = jitter(0.03);
            tone(ctx, {
                type: 'triangle',
                freqStart: 1240 * j,
                freqEnd: 980 * j,
                start: now,
                duration: 0.016,
                attack: 0.001,
                gain: 0.055,
                filterType: 'lowpass',
                filterFreq: 1900
            });
        },

        filter(ctx, now, opts) {
            const notes = [349.23, 415.30, 466.16, 523.25, 622.25];
            const idx = Math.abs(Number(opts?.step) || 0) % notes.length;
            analogPluck(ctx, notes[idx], now, 0.095, 0.24, 2900);
        },

        modalOpen(ctx, now) {
            analogPluck(ctx, 349.23, now, 0.18, 0.19, 2200);
            analogPluck(ctx, 523.25, now + 0.035, 0.22, 0.2, 2800);
        },

        modalClose(ctx, now) {
            analogPluck(ctx, 466.16, now, 0.12, 0.17, 1700);
            analogPluck(ctx, 311.13, now + 0.035, 0.14, 0.16, 1200);
        },

        zoom(ctx, now, opts) {
            const zoomed = Boolean(opts?.zoomed);
            tone(ctx, {
                type: 'triangle',
                freqStart: zoomed ? 349.23 : 523.25,
                freqEnd: zoomed ? 523.25 : 349.23,
                start: now,
                duration: 0.11,
                attack: 0.004,
                gain: 0.2,
                filterType: 'lowpass',
                filterFreq: zoomed ? 2400 : 1600,
                filterFreqEnd: zoomed ? 1200 : 520,
                filterQ: 2.0
            });
        },

        sonar(ctx, now) {
            analogPluck(ctx, 523.25, now, 0.34, 0.23, 2500);
            analogPluck(ctx, 783.99, now + 0.02, 0.26, 0.13, 2000);
            analogPluck(ctx, 523.25, now + 0.145, 0.26, 0.11, 1400);
        },

        navTick(ctx, now) {
            const j = jitter(0.025);
            analogPluck(ctx, 784 * j, now, 0.032, 0.15, 2200);
        },

        success(ctx, now) {
            const notes = [349.23, 440, 523.25];
            notes.forEach((freq, i) => {
                analogPluck(ctx, freq, now + i * 0.052, 0.22, 0.19, 2600);
            });
        },

        packSwitch(ctx, now) {
            analogPluck(ctx, 261.63, now, 0.14, 0.2, 2000);
            analogPluck(ctx, 392, now + 0.06, 0.22, 0.22, 2600);
        }
    };

    const ENGINES = {
        mechanical: mechanicalPack,
        glass: glassPack,
        marimba: marimbaPack,
        analog: analogPack
    };

    function notifyChange() {
        const snapshot = {
            packId: currentPack,
            pack: PACKS.find((p) => p.id === currentPack) || PACKS[0],
            muted: isMuted
        };
        listeners.forEach((cb) => {
            try {
                cb(snapshot);
            } catch (_) {}
        });
    }

    function play(eventName, opts = {}) {
        if (isMuted && !opts.force) return;
        if (PASSIVE_EVENTS.has(eventName) && !userGestureUnlocked) return;

        const cooldown = EVENT_COOLDOWN_MS[eventName] || 0;
        if (cooldown > 0) {
            const nowMs = performance.now();
            if (nowMs - (lastPlayedAt[eventName] || 0) < cooldown) return;
            lastPlayedAt[eventName] = nowMs;
        }

        try {
            const ctx = ensureContext();
            if (!ctx) return;

            const engine = ENGINES[currentPack] || mechanicalPack;
            const fn = engine[eventName] || engine.click;
            fn(ctx, ctx.currentTime, opts);
        } catch (_) {
            // Silently ignore autoplay or hardware audio errors
        }
    }

    function setPack(packId, { preview = true } = {}) {
        if (!PACK_IDS.has(packId)) return false;
        currentPack = packId;
        if (isMuted && preview) {
            isMuted = false;
            try {
                localStorage.setItem(STORAGE_MUTE_KEY, '0');
            } catch (_) {}
        }
        try {
            localStorage.setItem(STORAGE_PACK_KEY, packId);
        } catch (_) {}
        notifyChange();
        if (preview) {
            play('packSwitch', { force: true });
        }
        return true;
    }

    function setMuted(muted, { preview = true } = {}) {
        const nextMuted = Boolean(muted);
        isMuted = nextMuted;
        try {
            localStorage.setItem(STORAGE_MUTE_KEY, nextMuted ? '1' : '0');
        } catch (_) {}
        notifyChange();
        if (!nextMuted && preview) {
            play('packSwitch', { force: true });
        }
        return isMuted;
    }

    function toggleMute() {
        return setMuted(!isMuted, { preview: true });
    }

    function cyclePack() {
        const idx = PACKS.findIndex((p) => p.id === currentPack);
        const next = PACKS[(idx + 1) % PACKS.length];
        setPack(next.id, { preview: true });
        return next;
    }

    function onChange(cb) {
        listeners.add(cb);
        return () => listeners.delete(cb);
    }

    window.FieldAudio = {
        packs: PACKS,
        getPack: () => PACKS.find((p) => p.id === currentPack) || PACKS[0],
        getPackId: () => currentPack,
        isMuted: () => isMuted,
        setPack,
        setMuted,
        toggleMute,
        cyclePack,
        play,
        onChange
    };
})();
