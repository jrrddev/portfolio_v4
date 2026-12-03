// Main entry point
import { initHero3DTopography, initFieldRecordCanvas, initCompassAndTilt } from './terrain.js';
import { initTelemetryAndReveals, initProjectFilters, initSkillsSection, initTrainingToggle, initCertificateZoom, initCopyEmailControls } from './content.js';
import { initSkills3DShowcase } from './skills-3d.js';
import { initCommandPalette } from './command-palette.js';
import { initLenisAndVelocitySkew, initTactileMicroInteractions, initAtmosphericPolish, initImageCachingAndPrefetch } from './scroll.js';
import { initCustomScrollbar } from './scrollbar.js';
import { initFooterHorizon } from './horizon.js';

function init() {
    initHero3DTopography();
    initFieldRecordCanvas();
    initCompassAndTilt();
    initTelemetryAndReveals();
    initProjectFilters();
    initSkillsSection();
    initSkills3DShowcase();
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
