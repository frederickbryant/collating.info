// --- Configuration & State ---
const CONFIG = {
    LOGO_THICKNESS: 3,
    LOGO_GAP: 8.8,
    LOGO_LENGTH: 32,
    SITE_TITLE: 'collating.info'
};

let state = {
    posts: [],
    filteredPosts: [],
    currentCategory: 'all',
    flipState: null,
    interfaceRevealed: false,
    isMenuOpen: false,
    isSearchActive: false,
    initialSlugConsumed: false
};

// Shared controller references for cross-component navigation (e.g. Logo click / Escape)
let closeMobileMenuFn = null;
let closeSearchUiFn = null;

// --- Routing & Text Helpers ---
function getSiteRootUrl() {
    const rootRel = (document.body && document.body.dataset.siteRoot) || './';
    return new URL(rootRel, window.location.href);
}

function getRootHref() {
    if (window.location.protocol === 'file:') {
        return window.location.pathname;
    }
    return getSiteRootUrl().pathname;
}

function getPostHref(slug) {
    if (window.location.protocol === 'file:') {
        return '#' + slug;
    }
    return new URL(`posts/${encodeURIComponent(slug)}/`, getSiteRootUrl()).pathname;
}

function getShareUrl(slug) {
    if (window.location.protocol === 'file:') {
        return window.location.origin + window.location.pathname + '#' + slug;
    }
    return new URL(`posts/${encodeURIComponent(slug)}/`, getSiteRootUrl()).href;
}

function getSlugFromLocation() {
    const hash = window.location.hash.replace(/^#/, '').trim();
    if (hash && state.posts.some(p => p.slug === hash)) {
        return hash;
    }

    const pathMatch = window.location.pathname.match(/\/posts\/([^/]+)\/?$/);
    if (pathMatch) {
        const decoded = decodeURIComponent(pathMatch[1]);
        if (state.posts.some(p => p.slug === decoded)) {
            return decoded;
        }
    }

    if (!state.initialSlugConsumed && document.body && document.body.dataset.initialSlug) {
        const initial = document.body.dataset.initialSlug;
        if (state.posts.some(p => p.slug === initial)) {
            return initial;
        }
    }

    return null;
}

function stripHtml(html) {
    if (!html) return '';
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getPostExcerpt(post, maxLen = 240) {
    const raw = (post.excerpt ? String(post.excerpt) : stripHtml(post.content)).trim();
    if (raw.length <= maxLen) {
        return escapeHtml(raw);
    }
    const sliced = raw.slice(0, maxLen);
    const lastSpace = sliced.lastIndexOf(' ');
    const clean = (lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced).replace(/[.,;:!?-]+$/, '');
    return escapeHtml(clean) + '...';
}

function toTimestamp(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '') {
        const asNum = Number(value);
        if (Number.isFinite(asNum)) return asNum;
        const parsed = Date.parse(value);
        if (!Number.isNaN(parsed)) return parsed;
    }
    return 0;
}

function hasPostBeenUpdated(post) {
    const pub = toTimestamp(post.published_at);
    const upd = toTimestamp(post.updated_at);
    return pub > 0 && upd > pub;
}

function getEffectivePostTime(post) {
    return Math.max(toTimestamp(post.updated_at), toTimestamp(post.published_at));
}

function sortPosts(posts) {
    return [...posts].sort((a, b) => {
        const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
        if (pinDiff !== 0) return pinDiff;
        return getEffectivePostTime(b) - getEffectivePostTime(a);
    });
}

// --- Initialization ---
if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
}
window.scrollTo(0, 0);

window.addEventListener('pageshow', (e) => {
    if (!e.persisted) {
        window.scrollTo(0, 0);
    }
});

document.addEventListener('DOMContentLoaded', () => {
    window.scrollTo(0, 0);

    // 1. Force Interface to stay hidden during loader time via JS
    gsap.set(['#main-content', '.glass-footer'], { opacity: 0 });

    // 2. Register GSAP Plugins
    gsap.registerPlugin(ScrollTrigger, Flip, CustomEase);
    CustomEase.create("apple-glass", "0.22, 1, 0.36, 1");
    
    // 3. Start Core Systems
    initLoader();
    initLiquidBackground();
    initMarquee();
    initSmallLoaderLogo();
    initRollingLinks();
    initSmartNavbar();
    initCursor();
    initTheme();
    initPostActionHovers();
    initCategories();
    initRouting();
    
    // 4. Load & Reveal Data
    loadContent();
});


// --- Loader System ---
function initLoader() {
    const loader = document.getElementById('loader');
    if (!loader) return;

    const loaderTimelines = [];
    
    // 1. Initialize Fancy Main Loader Animation (Dynamic Responsive Scale)
    const container = document.getElementById('loader-pillars');
    if (container) {
        // Calculate responsive scale based on screen width (Unit width is 62px)
        const targetWidth = Math.min(500, window.innerWidth * 0.85);
        const scale = targetWidth / 62;
        
        const thickness = CONFIG.LOGO_THICKNESS * scale;
        const gap = CONFIG.LOGO_GAP * scale;
        const length = CONFIG.LOGO_LENGTH * scale;

        // Set container size to match the scaled pillars
        container.style.width = targetWidth + 'px';
        container.style.height = length + 'px';

        const patterns = [
            [0, 5, 5, 2, 2, 0, 0], 
            [1, 0, 0, 4, 4, 1, 1], 
            [2, 4, 4, 1, 1, 2, 2], 
            [3, 1, 1, 5, 5, 3, 3], 
            [4, 2, 2, 3, 3, 4, 4], 
            [5, 3, 3, 0, 0, 5, 5], 
        ];

        const luxuryEase = CustomEase.create("luxury", "0.65, 0, 0.35, 1");
        const times = [0, 0.15, 0.35, 0.5, 0.7, 0.85, 1];

        for (let i = 0; i < 6; i++) {
            const p = document.createElement('div');
            p.className = 'absolute pillar-loader top-0';
            p.style.width = thickness + 'px';
            p.style.height = length + 'px';
            p.style.left = '0';
            container.appendChild(p);

            const xValues = patterns[i].map(pos => pos * (thickness + gap));
            const tl = gsap.timeline({ repeat: -1, delay: i * 0.12 });
            tl.set(p, { x: xValues[0] });

            const totalDuration = 8;
            for (let idx = 1; idx < xValues.length; idx++) {
                const startTime = times[idx] * totalDuration;
                const prevStartTime = times[idx - 1] * totalDuration;
                const segmentDuration = startTime - prevStartTime;
                tl.to(p, { 
                    x: xValues[idx], 
                    duration: segmentDuration, 
                    ease: luxuryEase
                }, startTime - segmentDuration);
            }
            loaderTimelines.push(tl);
        }
    }

    // 2. Keep loader choreography while fitting within Google's 2.5s "Good" LCP budget
    // Measure from navigationStart (performance.now()) rather than waiting on window.load
    const targetFadeStartMs = 1150;
    const minPillarBeatMs = 250;
    const delayMs = Math.min(targetFadeStartMs, Math.max(minPillarBeatMs, targetFadeStartMs - performance.now()));

    setTimeout(() => {
        const masterTl = gsap.timeline({
            onComplete: () => ScrollTrigger.refresh()
        });

        // 1. Fade out the primary loader pillars & kill their infinite timelines once hidden
        masterTl.to(loader, {
            opacity: 0,
            duration: 0.9,
            ease: "power2.inOut",
            onComplete: () => {
                document.documentElement.classList.remove('is-loading');
                loader.style.display = 'none';
                loaderTimelines.forEach(tl => tl.kill());
                loaderTimelines.length = 0;
            }
        });
        
        // 2. Atmospheric Reveal (Background Overlay)
        masterTl.to('#liquid-reveal-overlay', {
            opacity: 0,
            duration: 1.6,
            ease: "power1.inOut",
            onComplete: () => {
                const overlay = document.getElementById('liquid-reveal-overlay');
                if (overlay) overlay.style.display = 'none';
            }
        }, "-=0.6");

        // 3. Cinematic Interface Stagger (reveals main content ~1.7s-2.1s, inside <= 2.5s LCP)
        masterTl.to(['#navbar-container', '#main-content', '.glass-footer'], {
            opacity: 1,
            y: 0,
            duration: 1.0,
            stagger: 0.12,
            ease: "apple-glass",
            onStart: function() {
                if (!state.interfaceRevealed) {
                    document.documentElement.classList.remove('is-loading');
                    window.scrollTo(0, 0);
                    state.interfaceRevealed = true;
                    initScrollAnimations();
                }
            }
        }, "-=1.45");
    }, delayMs);
}

// --- ASCII Interactive Background (Inspired by romainavalle.dev, Colors by collating.info) ---
function initLiquidBackground() {
    const container = document.getElementById('liquid-bg');
    if (!container) return;

    container.innerHTML = '';
    
    const sourceCanvas = document.createElement('canvas');
    sourceCanvas.style.display = 'none';
    container.appendChild(sourceCanvas);

    const displayCanvas = document.createElement('canvas');
    displayCanvas.style.position = 'absolute';
    displayCanvas.style.inset = '0';
    displayCanvas.style.zIndex = '0';
    container.appendChild(displayCanvas);
    
    const gl = sourceCanvas.getContext('webgl', { preserveDrawingBuffer: true });
    const ctx = displayCanvas.getContext('2d', { alpha: false });

    if (!gl || !ctx) return;

    // --- Shader Logic (Density Field) ---
    const vsSource = `attribute vec2 position; void main() { gl_Position = vec4(position, 0.0, 1.0); }`;
    const fsSource = `
        precision highp float;
        uniform vec2 u_resolution;
        uniform vec2 u_mouse;
        uniform float u_time;

        vec3 permute(vec3 x) { return mod(((x*34.0)+1.0)*x, 289.0); }
        float snoise(vec2 v){
          const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
          vec2 i  = floor(v + dot(v, C.yy) );
          vec2 x0 = v - i + dot(i, C.xx);
          vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
          vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1; i = mod(i, 289.0);
          vec3 p = permute( permute( i.y + vec3(0.0, i1.y, 1.0 )) + i.x + vec3(0.0, i1.x, 1.0 ));
          vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
          m = m*m ; m = m*m ;
          vec3 x = 2.0 * fract(p * C.www) - 1.0; vec3 h = abs(x) - 0.5; vec3 ox = floor(x + 0.5); vec3 a0 = x - ox;
          m *= 1.79284291400159 - 0.85373472095314 * ( a0*a0 + h*h );
          vec3 g; g.x = a0.x * x0.x + h.x * x0.y; g.yz = a0.yz * x12.xz + h.yz * x12.yw;
          return 130.0 * dot(m, g);
        }

        void main() {
            vec2 st = gl_FragCoord.xy / u_resolution.xy;
            float ratio = u_resolution.x / u_resolution.y;
            vec2 adjustedSt = st * vec2(ratio, 1.0);
            float slowTime = u_time * 0.15;

            // Cursor interaction: pull/distort flow toward the mouse with radial falloff
            vec2 mouseSt = u_mouse / u_resolution.xy;
            vec2 toMouse = mouseSt - st;
            float distToMouse = length(toMouse);
            float mouseInfluence = exp(-distToMouse * 3.5) * 0.12;
            vec2 mouseDir = distToMouse > 0.0001 ? normalize(toMouse) : vec2(0.0);

            // Layer 1: Broad Diagonal Flow
            vec2 flowA = adjustedSt * 0.6 + vec2(slowTime * 0.04, slowTime * 0.02) + mouseDir * mouseInfluence;
            float n1 = snoise(flowA) * 0.5 + 0.5;

            // Layer 2: Distortion & Wispiness
            vec2 flowB = adjustedSt * 0.8 - vec2(slowTime * 0.02, slowTime * 0.03) + mouseDir * mouseInfluence * 0.5 + n1 * 0.2;
            float n2 = snoise(flowB) * 0.5 + 0.5;

            // Lush, Continuous Gradient (No bands, no halos)
            float finalMask = mix(n1, n2, 0.5);
            finalMask = (finalMask - 0.15) / 0.7;
            finalMask = clamp(finalMask, 0.0, 1.0);
            
            gl_FragColor = vec4(vec3(finalMask), 1.0);
        }
    `;

    const program = gl.createProgram();
    const vs = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vs, vsSource); gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER); gl.shaderSource(fs, fsSource); gl.compileShader(fs);
    gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program); gl.useProgram(program);

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(posLoc); gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const locations = {
        resolution: gl.getUniformLocation(program, "u_resolution"),
        mouse: gl.getUniformLocation(program, "u_mouse"),
        time: gl.getUniformLocation(program, "u_time"),
    };

    // --- ASCII Config ---
    const charArray = ".,:;|{#&@".split('');
    const charCount = charArray.length;
    const charSize = 10;
    
    let cols = 1, rows = 1, width = 1, height = 1;
    let pixels = new Uint8Array(4);

    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;
        displayCanvas.width = width;
        displayCanvas.height = height;
        cols = Math.max(1, Math.ceil(width / charSize));
        rows = Math.max(1, Math.ceil(height / charSize));
        sourceCanvas.width = cols;
        sourceCanvas.height = rows;

        const requiredBytes = cols * rows * 4;
        if (pixels.length !== requiredBytes) {
            pixels = new Uint8Array(requiredBytes);
        }

        gl.viewport(0, 0, cols, rows);
        gl.uniform2f(locations.resolution, cols, rows);
        ctx.font = `${charSize}px "Founders Grotesk Mono", ui-monospace, monospace`;
    }
    window.addEventListener('resize', resize);
    resize();

    let mouseX = cols / 2, mouseY = rows / 2;
    window.addEventListener('mousemove', e => {
        mouseX = (e.clientX / width) * cols;
        mouseY = rows - (e.clientY / height) * rows;
    }, { passive: true });

    // --- Color Theme State ---
    let themeState = { lastIsDark: null, bg: null, textColor: null };

    function hexToRgb(hex) {
        const bigint = parseInt(hex.replace('#', ''), 16);
        return { r: (bigint >> 16) & 255, g: (bigint >> 8) & 255, b: bigint & 255 };
    }

    function updateTheme() {
        const isDark = document.documentElement.classList.contains('dark-mode');
        if (isDark !== themeState.lastIsDark) {
            const s = getComputedStyle(document.documentElement);
            themeState.bg = s.getPropertyValue('--background').trim() || (isDark ? '#0a0a0b' : '#f5f5f7');
            const p5 = hexToRgb(s.getPropertyValue('--blob-5').trim() || '#906ce5');
            themeState.textColor = `rgba(${p5.r}, ${p5.g}, ${p5.b}, 0.55)`;
            themeState.lastIsDark = isDark;
        }
    }

    let rafId = null;
    let lastFrameTime = 0;
    const FRAME_INTERVAL_MS = 1000 / 30; // Smooth 30fps cap prevents 120Hz GPU readPixels stalls

    function render(now) {
        if (document.hidden) {
            rafId = null;
            return;
        }

        rafId = requestAnimationFrame(render);

        if (now - lastFrameTime < FRAME_INTERVAL_MS) return;
        lastFrameTime = now;

        updateTheme();
        gl.uniform1f(locations.time, now * 0.001);
        gl.uniform2f(locations.mouse, mouseX, mouseY);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.readPixels(0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

        ctx.fillStyle = themeState.bg;
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = themeState.textColor;

        for (let y = 0; y < rows; y++) {
            const screenY = (rows - y) * charSize - charSize / 2;
            const rowOffset = y * cols;
            for (let x = 0; x < cols; x++) {
                const brightness = pixels[(rowOffset + x) * 4] / 255;
                if (brightness > 0.005) {
                    const charIdx = Math.floor(brightness * (charCount - 1));
                    ctx.fillText(charArray[charIdx], x * charSize + charSize / 2, screenY);
                }
            }
        }
    }

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && rafId === null) {
            rafId = requestAnimationFrame(render);
        }
    });

    rafId = requestAnimationFrame(render);
}

// --- Small Loader Logo (1:1 Next.js Rhythmic Restoration) ---
function initSmallLoaderLogo() {
    const containers = [
        document.getElementById('small-loader-logo'),
        document.getElementById('mobile-loader-logo')
    ];
    
    const patterns = [
        [0, 5, 5, 2, 2, 0, 0], 
        [1, 0, 0, 4, 4, 1, 1], 
        [2, 4, 4, 1, 1, 2, 2], 
        [3, 1, 1, 5, 5, 3, 3], 
        [4, 2, 2, 3, 3, 4, 4], 
        [5, 3, 3, 0, 0, 5, 5], 
    ];

    const luxuryEase = CustomEase.create("luxury", "0.65, 0, 0.35, 1");
    const times = [0, 0.15, 0.35, 0.5, 0.7, 0.85, 1];

    containers.forEach(container => {
        if (!container) return;
        for (let i = 0; i < 6; i++) {
            const p = document.createElement('div');
            p.className = 'absolute pillar-logo top-0';
            p.style.width = CONFIG.LOGO_THICKNESS + 'px';
            p.style.height = CONFIG.LOGO_LENGTH + 'px';
            p.style.left = '0';
            container.appendChild(p);

            const xValues = patterns[i].map(pos => pos * (CONFIG.LOGO_THICKNESS + CONFIG.LOGO_GAP));
            const tl = gsap.timeline({ repeat: -1, delay: i * 0.08 });
            tl.set(p, { x: xValues[0] });

            const totalDuration = 7;
            for (let idx = 1; idx < xValues.length; idx++) {
                const startTime = times[idx] * totalDuration;
                const prevStartTime = times[idx - 1] * totalDuration;
                const segmentDuration = startTime - prevStartTime;
                tl.to(p, { 
                    x: xValues[idx], 
                    duration: segmentDuration, 
                    ease: luxuryEase
                }, startTime - segmentDuration);
            }
        }

        container.addEventListener('click', () => {
            if (state.isMenuOpen && closeMobileMenuFn) closeMobileMenuFn();
            if (state.isSearchActive && closeSearchUiFn) closeSearchUiFn();

            const activeCard = document.querySelector('.article-card.active');
            if (activeCard) {
                closePost(null, { updateHistory: true });
            }
            if (state.currentCategory !== 'all') {
                filterContent('all');
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    });
}

// --- Custom Cursor (Liquid Glass Style) ---
function initCursor() {
    const glassWrapper = document.getElementById('cursor-glass-wrapper');
    const glass = document.getElementById('cursor-glass');
    if (!glassWrapper || !glass) return;

    const cursorQuery = window.matchMedia('(min-width: 1025px) and (hover: hover) and (pointer: fine)');
    let isCursorEnabled = false;

    function syncCursorAvailability() {
        isCursorEnabled = cursorQuery.matches;
        document.documentElement.classList.toggle('custom-cursor-active', isCursorEnabled);
        gsap.set(glassWrapper, { display: isCursorEnabled ? 'block' : 'none' });
        if (isCursorEnabled) {
            gsap.set(glass, { scale: 0.22 });
        }
    }

    syncCursorAvailability();
    if (typeof cursorQuery.addEventListener === 'function') {
        cursorQuery.addEventListener('change', syncCursorAvailability);
    } else if (typeof cursorQuery.addListener === 'function') {
        cursorQuery.addListener(syncCursorAvailability);
    }
    window.addEventListener('resize', syncCursorAvailability);

    // High-performance setters on WRAPPER
    const xGlassTo = gsap.quickTo(glassWrapper, "x", { duration: 0.15, ease: "power4.out" });
    const yGlassTo = gsap.quickTo(glassWrapper, "y", { duration: 0.15, ease: "power4.out" });

    window.addEventListener('mousemove', e => {
        if (!isCursorEnabled) return;
        xGlassTo(e.clientX);
        yGlassTo(e.clientY);
    }, { passive: true });

    const interactives = 'a, button, .nav-link, .article-card, .nav-back, .nav-cta, .nav-share, [data-interactive], #theme-toggle';
    
    document.addEventListener('mouseover', e => {
        if (!isCursorEnabled) return;
        const target = e.target.closest(interactives);
        if (target && !target.dataset.cursorActive) {
            if (target.classList.contains('article-card') && target.classList.contains('active')) return;
            
            target.dataset.cursorActive = "true";
            gsap.to(glass, {
                scale: 0.74,
                duration: 0.3,
                ease: "power2.out",
                overwrite: true
            });
        }
    });

    document.addEventListener('mouseout', e => {
        if (!isCursorEnabled) return;
        const target = e.target.closest(interactives);
        if (target && target.dataset.cursorActive) {
            const related = e.relatedTarget;
            if (!related || !target.contains(related)) {
                delete target.dataset.cursorActive;
                
                const relatedInteractive = related ? related.closest(interactives) : null;
                const isRelatedActiveCard = relatedInteractive && relatedInteractive.classList.contains('article-card') && relatedInteractive.classList.contains('active');

                if (!relatedInteractive || isRelatedActiveCard) {
                    gsap.to(glass, {
                        scale: 0.22,
                        duration: 0.3,
                        ease: "power2.inOut",
                        overwrite: true
                    });
                }
            }
        }
    });
}

// --- Content System ---
function formatDate(value) {
    return new Date(toTimestamp(value)).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }).toUpperCase();
}

// --- Dynamic Marquee (Observer-Based & Fully Bi-Directional) ---
function initMarquee() {
    const marquee = document.querySelector('.marquee-content');
    if (!marquee) return;

    const originalContent = marquee.innerHTML;
    marquee.innerHTML += originalContent;
    const totalWidth = marquee.scrollWidth / 2;

    let x = 0;
    const proxy = { speed: -1.2 };
    let currentMoveDir = -1;

    gsap.ticker.add(() => {
        x -= proxy.speed;
        if (x <= -totalWidth) x += totalWidth;
        if (x > 0) x -= totalWidth;
        gsap.set(marquee, { x: x });
    });

    ScrollTrigger.observe({
        target: window,
        type: "wheel,touch,scroll",
        onDown: () => {
            currentMoveDir = -1;
            updateMarqueeSpeed(currentMoveDir);
        },
        onUp: () => {
            currentMoveDir = 1;
            updateMarqueeSpeed(currentMoveDir);
        },
        onChange: (self) => {
            const vel = Math.abs(self.vy || self.deltaY || 0);
            const boostedSpeed = (1.2 + vel / 150) * currentMoveDir;
            
            gsap.to(proxy, {
                speed: boostedSpeed,
                duration: 0.2,
                overwrite: true,
                onComplete: () => {
                    gsap.to(proxy, {
                        speed: currentMoveDir * 1.2,
                        duration: 1.5,
                        ease: "power2.inOut",
                        overwrite: false
                    });
                }
            });
        }
    });

    function updateMarqueeSpeed(dir) {
        gsap.to(proxy, {
            speed: dir * 1.2,
            duration: 0.4,
            ease: "power2.out",
            overwrite: 'auto'
        });
    }
}

async function loadContent() {
    try {
        state.posts = typeof blogPosts !== 'undefined' ? blogPosts : [];
        filterContent('all', { preserveRoute: true });
        window.scrollTo(0, 0);
        setTimeout(() => {
            updateNavIndicator();
            syncRouteFromLocation({ instant: !state.interfaceRevealed });
            state.initialSlugConsumed = true;
        }, 100);
    } catch (e) {
        console.error('Data failed:', e);
    }
}

function resetRouteToHomeIfPostUrl() {
    document.title = CONFIG.SITE_TITLE;
    const activeSlug = getSlugFromLocation();
    if (activeSlug) {
        if (window.location.protocol === 'file:') {
            if (window.location.hash) {
                history.pushState({ slug: null }, '', window.location.pathname);
            }
        } else {
            history.pushState({ slug: null }, '', getRootHref());
        }
    }
}

function filterContent(category, options = {}) {
    const { preserveRoute = false } = options;

    if (!preserveRoute) {
        resetRouteToHomeIfPostUrl();
    }

    state.currentCategory = category;
    const matching = category === 'all'
        ? state.posts
        : state.posts.filter(p => p.category === category);

    state.filteredPosts = sortPosts(matching);

    renderPosts();
    if (state.interfaceRevealed) {
        setTimeout(() => {
            initScrollAnimations();
            ScrollTrigger.refresh();
        }, 100);
    }
    
    document.querySelectorAll('.nav-link').forEach(link => {
        const isActive = link.dataset.category === category;
        link.classList.toggle('active', isActive);
    });
    updateNavIndicator();
}

function updateNavIndicator() {
    const indicator = document.getElementById('nav-indicator');
    const activeBtn = document.querySelector('.nav-link.active');
    const container = document.getElementById('nav-links-container');
    if (!indicator || !container) return;

    if (!activeBtn) {
        gsap.to(indicator, { opacity: 0, duration: 0.3 });
        return;
    }

    gsap.to(indicator, {
        x: activeBtn.offsetLeft,
        width: activeBtn.offsetWidth,
        opacity: 1,
        duration: 0.5,
        ease: "apple-glass"
    });
}

function renderPosts() {
    const grid = document.getElementById('blog-grid');
    if (!grid) return;

    if (state.filteredPosts.length === 0) {
        grid.innerHTML = `
            <div class="glass-panel p-8 md:p-12 text-center font-mono">
                <p class="text-xs uppercase tracking-[0.2em] text-foreground/60">No entries found in this view.</p>
            </div>
        `;
        return;
    }

    grid.innerHTML = state.filteredPosts.map((post, idx) => {
        const prevPost = idx > 0 ? state.filteredPosts[idx - 1] : null;
        const nextPost = idx < state.filteredPosts.length - 1 ? state.filteredPosts[idx + 1] : null;
        const hasAdjacent = Boolean(prevPost || nextPost);

        return `
        <article id="${escapeHtml(post.slug)}" class="article-card glass-panel p-8 md:p-12 group cursor-pointer" onclick="openPost(this)">
            <div class="article-header mb-6">
                <div class="article-meta relative z-10 flex flex-wrap gap-x-4 gap-y-2 text-[12px] uppercase tracking-widest text-accent opacity-50 mb-4 font-mono items-center">
                    ${post.isPinned ? `<span class="featured-tag mr-2">Featured</span>` : ''}
                    <span>${formatDate(post.published_at)}</span>
                    ${hasPostBeenUpdated(post) ? `<span>/</span> <span class="meta-updated">Updated ${formatDate(post.updated_at)}</span>` : ''}
                    <span>/</span> <span>${escapeHtml(post.category)}</span>
                </div>
                <h2 class="article-title relative z-10 font-mono text-3xl md:text-6xl font-normal tracking-tight leading-[1.05]">${escapeHtml(post.title)}</h2>
            </div>

            <div class="article-preview-wrap">
                <div class="article-preview-text relative z-10 text-[16px] leading-relaxed font-mono mb-6">
                    ${getPostExcerpt(post, 240)}
                </div>
                
                <div class="nav-cta-container relative z-10 pt-8 mt-12 w-full">
                    <div class="tracing-line"></div>
                    <div class="nav-cta text-accent opacity-50">
                        <span class="nav-label">Read article</span> <span class="nav-icon">→</span>
                    </div>
                </div>
            </div>

            <div class="article-content mt-0 hidden text-accent">
                <div class="prose-body text-[16px] leading-relaxed font-mono">
                    ${post.content}
                </div>

                ${hasAdjacent ? `
                <div class="pt-12 mt-24 relative w-full">
                    <div class="tracing-line"></div>
                    <div class="post-adjacent-grid">
                        ${prevPost ? `
                        <a href="${escapeHtml(getPostHref(prevPost.slug))}" class="post-adjacent-link post-adjacent-prev" onclick="navigateToPost('${escapeHtml(prevPost.slug)}', event)" data-interactive>
                            <span class="post-adjacent-kicker"><span class="nav-icon">←</span> <span class="nav-label">Previous</span></span>
                            <span class="post-adjacent-title">${escapeHtml(prevPost.title)}</span>
                        </a>
                        ` : `<div></div>`}
                        ${nextPost ? `
                        <a href="${escapeHtml(getPostHref(nextPost.slug))}" class="post-adjacent-link post-adjacent-next" onclick="navigateToPost('${escapeHtml(nextPost.slug)}', event)" data-interactive>
                            <span class="post-adjacent-kicker"><span class="nav-label">Next</span> <span class="nav-icon">→</span></span>
                            <span class="post-adjacent-title">${escapeHtml(nextPost.title)}</span>
                        </a>
                        ` : `<div></div>`}
                    </div>
                </div>
                ` : ''}

                <div class="${hasAdjacent ? 'pt-8 mt-12' : 'pt-12 mt-24'} relative w-full flex justify-between items-center">
                    <div class="tracing-line"></div>
                    <div class="nav-back text-accent opacity-50 cursor-pointer" onclick="closePost(event)">
                        <span class="nav-icon">←</span> <span class="nav-label">Back to archive</span>
                    </div>
                    <div class="nav-share text-accent opacity-50 cursor-pointer" onclick="copyShareLink('${escapeHtml(post.slug)}', this, event)">
                        <span class="nav-label">Share Link</span> <span class="nav-icon">+</span>
                    </div>
                </div>
            </div>
        </article>
        `;
    }).join('');
}

// One-time global hover delegation for open-article Back, Share, and Previous/Next actions
function initPostActionHovers() {
    document.addEventListener('mouseover', (e) => {
        const back = e.target.closest('.nav-back');
        const share = e.target.closest('.nav-share');
        const adjacent = e.target.closest('.post-adjacent-link');
        
        if (back && !back.contains(e.relatedTarget)) {
            const label = back.querySelector('.nav-label');
            const icon = back.querySelector('.nav-icon');
            gsap.to(back, { gap: "1.4rem", opacity: 1, duration: 0.5, ease: "power2.out", overwrite: true });
            if (label) gsap.to(label, { x: 0, letterSpacing: "0.8em", duration: 0.4, ease: "power2.out", overwrite: true });
            if (icon) gsap.to(icon, { x: 0, duration: 0.5, ease: "power3.out", overwrite: true });
        }
        
        if (share && !share.contains(e.relatedTarget)) {
            const label = share.querySelector('.nav-label');
            const icon = share.querySelector('.nav-icon');
            gsap.to(share, { gap: "1.4rem", opacity: 1, duration: 0.5, ease: "power2.out", overwrite: true });
            if (label) gsap.to(label, { x: 0, letterSpacing: "0.8em", duration: 0.4, ease: "power2.out", overwrite: true });
            if (icon) gsap.to(icon, { x: 0, duration: 0.5, ease: "power3.out", overwrite: true });
        }

        if (adjacent && !adjacent.contains(e.relatedTarget)) {
            const kicker = adjacent.querySelector('.post-adjacent-kicker');
            const label = kicker?.querySelector('.nav-label');
            const icon = kicker?.querySelector('.nav-icon');
            gsap.to(adjacent, { opacity: 1, duration: 0.5, ease: "power2.out", overwrite: true });
            if (kicker) gsap.to(kicker, { gap: "1.4rem", duration: 0.5, ease: "power2.out", overwrite: true });
            if (label) gsap.to(label, { x: 0, letterSpacing: "0.8em", duration: 0.4, ease: "power2.out", overwrite: true });
            if (icon) gsap.to(icon, { x: 0, duration: 0.5, ease: "power3.out", overwrite: true });
        }
    });

    document.addEventListener('mouseout', (e) => {
        const back = e.target.closest('.nav-back');
        const share = e.target.closest('.nav-share');
        const adjacent = e.target.closest('.post-adjacent-link');
        
        if (back && !back.contains(e.relatedTarget)) {
            const label = back.querySelector('.nav-label');
            const icon = back.querySelector('.nav-icon');
            gsap.to(back, { gap: "0.6rem", opacity: 0.5, duration: 0.6, ease: "power2.out", overwrite: true });
            if (label) gsap.to(label, { x: 0, letterSpacing: "0.4em", duration: 0.6, ease: "power2.out", overwrite: true });
            if (icon) gsap.to(icon, { x: 0, duration: 0.6, ease: "power2.out", overwrite: true });
        }
        
        if (share && !share.contains(e.relatedTarget)) {
            const label = share.querySelector('.nav-label');
            const icon = share.querySelector('.nav-icon');
            gsap.to(share, { gap: "0.6rem", opacity: 0.5, duration: 0.6, ease: "power2.out", overwrite: true });
            if (label) gsap.to(label, { x: 0, letterSpacing: "0.4em", duration: 0.6, ease: "power2.out", overwrite: true });
            if (icon) gsap.to(icon, { x: 0, duration: 0.6, ease: "power2.out", overwrite: true });
        }

        if (adjacent && !adjacent.contains(e.relatedTarget)) {
            const kicker = adjacent.querySelector('.post-adjacent-kicker');
            const label = kicker?.querySelector('.nav-label');
            const icon = kicker?.querySelector('.nav-icon');
            gsap.to(adjacent, { opacity: 0.5, duration: 0.6, ease: "power2.out", overwrite: true });
            if (kicker) gsap.to(kicker, { gap: "0.6rem", duration: 0.6, ease: "power2.out", overwrite: true });
            if (label) gsap.to(label, { x: 0, letterSpacing: "0.4em", duration: 0.6, ease: "power2.out", overwrite: true });
            if (icon) gsap.to(icon, { x: 0, duration: 0.6, ease: "power2.out", overwrite: true });
        }
    });
}

function initScrollAnimations() {
    ScrollTrigger.getAll().forEach(t => t.kill());
    
    const cardsToReveal = gsap.utils.toArray('.article-card').filter(card => {
        return card.style.display !== 'none' && !card.dataset.revealed;
    });

    if (cardsToReveal.length > 0) {
        ScrollTrigger.batch(cardsToReveal, {
            start: "top 95%",
            onEnter: batch => {
                batch.forEach((card, i) => {
                    card.dataset.revealed = "true";
                    const textElements = card.querySelectorAll('.article-meta, .article-title, .article-preview-text, .nav-cta');
                    const lines = card.querySelectorAll('.tracing-line');

                    const tl = gsap.timeline();

                    tl.to(card, {
                        opacity: 1,
                        y: 0,
                        duration: 1.2,
                        ease: "apple-glass",
                        delay: i * 0.15
                    }, 0);

                    tl.to(lines, {
                        scaleX: 1, 
                        duration: 2.0,
                        ease: "power4.inOut"
                    }, i * 0.15);

                    tl.fromTo(textElements, 
                        { opacity: 0, y: 20 },
                        {
                            opacity: 1,
                            y: 0,
                            duration: 1.0,
                            stagger: 0.08,
                            ease: "power3.out"
                        }, 
                        (i * 0.1) + 0.15
                    );
                });
            },
            once: true
        });
    }

    // Bind card hover animations once per rendered card element
    gsap.utils.toArray('.article-card').forEach((card) => {
        if (card.dataset.hoverBound) return;
        card.dataset.hoverBound = "true";

        const cta = card.querySelector('.nav-cta');
        const label = cta?.querySelector('.nav-label');
        const icon = cta?.querySelector('.nav-icon');
        
        card.addEventListener('mouseenter', () => {
            if (!card.classList.contains('active')) {
                gsap.to(card, { y: -12, duration: 0.4, ease: "power2.out" });
                if (cta) {
                    gsap.to(cta, { gap: "1.4rem", opacity: 1, duration: 0.5, ease: "power2.out" });
                    if (label) gsap.to(label, { letterSpacing: "0.8em", duration: 0.4, ease: "power2.out" });
                    if (icon) gsap.to(icon, { x: 8, duration: 0.5, ease: "power3.out" });
                }
            }
        });

        card.addEventListener('mouseleave', () => {
            if (!card.classList.contains('active')) {
                gsap.to(card, { y: 0, duration: 0.6, ease: "power2.out" });
                if (cta) {
                    gsap.to(cta, { gap: "0.6rem", opacity: 0.5, duration: 0.6, ease: "power2.out" });
                    if (label) gsap.to(label, { letterSpacing: "0.4em", duration: 0.6, ease: "power2.out" });
                    if (icon) gsap.to(icon, { x: 0, duration: 0.6, ease: "power2.out" });
                }
            }
        });
    });
}

function initRollingLinks() {
    document.querySelectorAll('.nav-link, .rolling-link').forEach(link => {
        const content = link.innerHTML;
        link.innerHTML = `<div class="nav-link-rolling overflow-hidden relative" style="height: 1.2em; line-height: 1.2em;">
                <div class="nav-link-inner block flex items-center gap-2">${content}</div>
                <div class="nav-link-inner absolute top-full left-0 block w-full whitespace-nowrap flex items-center gap-2">${content}</div>
            </div>`;
        const inners = link.querySelectorAll('.nav-link-inner');
        link.addEventListener('mouseenter', () => gsap.to(inners, { y: "-100%", duration: 0.6, stagger: 0.05, ease: "expo.out" }));
        link.addEventListener('mouseleave', () => gsap.to(inners, { y: "0%", duration: 0.6, stagger: 0.05, ease: "expo.out" }));
    });
}

function initCategories() {
    // Mobile Menu System (Push-Down Architecture)
    const menuBtn = document.getElementById('menu-trigger');
    const mobileDrawer = document.getElementById('mobile-drawer');
    const mainContent = document.getElementById('main-content');

    const toggleMenu = (forceClose = false) => {
        const menuIconOpen = document.getElementById('menu-icon-open');
        const menuIconClose = document.getElementById('menu-icon-close');
        
        state.isMenuOpen = forceClose ? false : !state.isMenuOpen;
        gsap.killTweensOf([menuIconOpen, menuIconClose]);

        if (state.isMenuOpen) {
            const drawerHeight = mobileDrawer.scrollHeight;
            gsap.to(mobileDrawer, { height: drawerHeight, opacity: 1, duration: 0.4, ease: "apple-glass" });
            gsap.to(mainContent, { y: drawerHeight, duration: 0.4, ease: "apple-glass" });
            gsap.to(menuIconOpen, { rotation: 90, opacity: 0, duration: 0.3, transformOrigin: "50% 50%", ease: "apple-glass" });
            gsap.fromTo(menuIconClose, { rotation: -90, opacity: 0 }, { rotation: 0, opacity: 1, duration: 0.3, transformOrigin: "50% 50%", ease: "apple-glass" });
        } else {
            gsap.to(mobileDrawer, { height: 0, opacity: 0, duration: 0.3, ease: "apple-glass" });
            gsap.to(mainContent, { y: 0, duration: 0.3, ease: "apple-glass" });
            gsap.to(menuIconOpen, { rotation: 0, opacity: 1, duration: 0.3, transformOrigin: "50% 50%", ease: "apple-glass" });
            gsap.to(menuIconClose, { rotation: -90, opacity: 0, duration: 0.3, transformOrigin: "50% 50%", ease: "apple-glass" });
        }
    };

    closeMobileMenuFn = () => {
        if (state.isMenuOpen) toggleMenu(true);
    };

    menuBtn?.addEventListener('click', () => toggleMenu());

    // Search System
    const searchBtn = document.getElementById('search-trigger');
    const contentWrapper = document.getElementById('nav-content-wrapper');
    const searchInput = document.getElementById('search-input');

    const toggleSearch = (forceClose = false) => {
        if (state.isMenuOpen) toggleMenu(true);
        state.isSearchActive = forceClose ? false : !state.isSearchActive;
        
        const searchUI = document.getElementById('nav-search-ui');
        const iconOpen = document.getElementById('search-icon-open');
        const iconClose = document.getElementById('search-icon-close');
        
        gsap.killTweensOf([contentWrapper, searchUI, iconOpen, iconClose, searchBtn]);
        gsap.set(searchBtn, { y: 0 });

        if (state.isSearchActive) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            searchInput.focus();

            gsap.to(contentWrapper, { 
                y: -40, opacity: 0, duration: 0.4, ease: "apple-glass",
                onComplete: () => contentWrapper.style.pointerEvents = 'none'
            });
            gsap.to(searchUI, { 
                y: 0, opacity: 1, duration: 0.5, delay: 0.1, ease: "apple-glass", 
                onStart: () => {
                    searchUI.style.pointerEvents = 'auto';
                }
            });
            gsap.to(iconOpen, { rotation: 90, opacity: 0, scale: 0.8, y: 0, transformOrigin: "50% 50%", duration: 0.3, ease: "apple-glass" });
            gsap.set(iconClose, { rotation: -90, opacity: 0, scale: 0.8, y: 0, transformOrigin: "50% 50%" });
            gsap.to(iconClose, { rotation: 0, opacity: 1, scale: 1, y: 0, duration: 0.3, delay: 0.05, ease: "apple-glass" });
        } else {
            gsap.to(searchUI, { 
                y: 10, opacity: 0, duration: 0.3, ease: "apple-glass", 
                onComplete: () => {
                    searchUI.style.pointerEvents = 'none';
                }
            });
            gsap.to(contentWrapper, { 
                y: 0, opacity: 1, duration: 0.5, delay: 0.2, ease: "apple-glass", 
                onStart: () => {
                    contentWrapper.style.pointerEvents = 'auto';
                    if (searchInput.value !== '') {
                        searchInput.value = '';
                        filterContent('all');
                    }
                }
            });
            gsap.to(iconOpen, { rotation: 0, opacity: 1, scale: 1, y: 0, transformOrigin: "50% 50%", duration: 0.3, delay: 0.05, ease: "apple-glass" });
            gsap.to(iconClose, { rotation: -90, opacity: 0, scale: 0.8, y: 0, transformOrigin: "50% 50%", duration: 0.3, ease: "apple-glass" });
        }
    };

    closeSearchUiFn = () => {
        if (state.isSearchActive) toggleSearch(true);
    };

    searchBtn?.addEventListener('click', () => toggleSearch());
    
    // Global Escape shortcut: closes Search, Mobile Menu, or an open Article
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (state.isSearchActive) {
            toggleSearch(true);
        } else if (state.isMenuOpen) {
            toggleMenu(true);
        } else if (document.querySelector('.article-card.active')) {
            closePost(null, { updateHistory: true });
        }
    });

    // Single Categorization Listener (duplicate removed)
    document.querySelectorAll('.nav-link, .nav-link-mobile').forEach(link => {
        link.addEventListener('click', () => {
            filterContent(link.dataset.category);
            if (state.isMenuOpen) toggleMenu(true);
        });
    });
    
    searchInput?.addEventListener('input', (e) => {
        resetRouteToHomeIfPostUrl();
        const query = e.target.value.trim().toLowerCase();
        const matching = query.length > 0 
            ? state.posts.filter(p =>
                p.title.toLowerCase().includes(query) ||
                (p.category && p.category.toLowerCase().includes(query)) ||
                (p.excerpt && p.excerpt.toLowerCase().includes(query)) ||
                stripHtml(p.content).toLowerCase().includes(query)
            )
            : state.posts;

        state.filteredPosts = sortPosts(matching);
        renderPosts();
        if (state.interfaceRevealed) {
            initScrollAnimations();
            ScrollTrigger.refresh();
        }
    });

    searchInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            e.stopPropagation();
            toggleSearch(true);
        }
        if (e.key === 'Enter') searchInput.blur();
    });
}

function initSmartNavbar() {
    const navbar = document.getElementById('navbar-container');
    if (!navbar) return;

    let lastScrollY = window.pageYOffset;
    let isHidden = false;

    window.addEventListener('scroll', () => {
        if (window.innerWidth >= 1024) {
            gsap.to(navbar, { y: 0, duration: 0.4, ease: "apple-glass", overwrite: true });
            return;
        }

        const currentScrollY = window.pageYOffset;
        const delta = currentScrollY - lastScrollY;
        
        if (currentScrollY < 80) {
            if (isHidden) {
                gsap.to(navbar, { y: 0, duration: 0.4, ease: "apple-glass", overwrite: true });
                isHidden = false;
            }
            lastScrollY = currentScrollY;
            return;
        }

        if (state.isMenuOpen || state.isSearchActive) {
            gsap.to(navbar, { y: 0, duration: 0.4, ease: "apple-glass", overwrite: true });
            isHidden = false;
            lastScrollY = currentScrollY;
            return;
        }

        if (Math.abs(delta) < 10) return;

        if (delta > 0 && !isHidden) {
            gsap.to(navbar, { y: "-120%", duration: 0.4, ease: "power2.in", overwrite: true });
            isHidden = true;
        } else if (delta < 0 && isHidden) {
            gsap.to(navbar, { y: 0, duration: 0.4, ease: "apple-glass", overwrite: true });
            isHidden = false;
        }

        lastScrollY = currentScrollY;
    }, { passive: true });
}

function initTheme() {
    const colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const applySystemTheme = (isDark) => {
        document.documentElement.classList.toggle('dark-mode', isDark);
    };

    applySystemTheme(colorSchemeQuery.matches);

    if (typeof colorSchemeQuery.addEventListener === 'function') {
        colorSchemeQuery.addEventListener('change', (e) => applySystemTheme(e.matches));
    } else if (typeof colorSchemeQuery.addListener === 'function') {
        colorSchemeQuery.addListener((e) => applySystemTheme(e.matches));
    }

    const toggle = document.getElementById('theme-toggle');
    if (!toggle) return;

    toggle.addEventListener('click', () => {
        document.documentElement.classList.toggle('dark-mode');
    });

    gsap.ticker.add(() => {
        const toggle = document.getElementById('theme-toggle');
        if (!toggle) return;
        const scrollPosition = window.pageYOffset || document.documentElement.scrollTop;
        const rotationAmount = scrollPosition * 0.15;
        gsap.set(toggle, { rotation: rotationAmount, overwrite: true });
    });
}

function openPost(card, options = {}) {
    if (!card || card.classList.contains('active')) return;
    const { updateHistory = true, instant = false } = options;

    const postData = state.posts.find(p => p.slug === card.id);
    document.title = postData ? `${postData.title} — ${CONFIG.SITE_TITLE}` : CONFIG.SITE_TITLE;

    if (updateHistory) {
        const targetHref = getPostHref(card.id);
        const currentSlug = getSlugFromLocation();
        if (currentSlug !== card.id) {
            history.pushState({ slug: card.id }, '', targetHref);
        }
    }

    const content = card.querySelector('.article-content');
    const prose = content.querySelector('.prose-body');
    const previews = card.querySelectorAll('.article-preview-wrap');

    // Clear hover drift before measuring / expanding
    gsap.killTweensOf(card);
    gsap.set(card, { y: 0, clearProps: "backgroundColor" });

    if (instant) {
        document.querySelectorAll('.article-card').forEach(c => {
            if (c !== card) c.style.display = 'none';
        });
        card.classList.add('active');
        if (state.interfaceRevealed) {
            card.dataset.revealed = "true";
            gsap.set(card, { opacity: 1, y: 0 });
        }
        previews.forEach(p => p.classList.add('hidden'));
        content.classList.remove('hidden');
        gsap.set([content, prose], { opacity: 1 });
        gsap.set(content.querySelectorAll('.tracing-line'), { scaleX: 1 });
        card.style.pointerEvents = 'auto';
        return;
    }

    card.style.pointerEvents = 'none';

    const stateContext = Flip.getState(card, { props: "borderRadius" });

    document.querySelectorAll('.article-card').forEach(c => {
        if (c !== card) c.style.display = 'none';
    });

    card.classList.add('active');
    previews.forEach(p => p.classList.add('hidden'));
    content.classList.remove('hidden');
    gsap.set(content, { opacity: 1 });
    gsap.set(prose, { opacity: 1 });

    Flip.from(stateContext, { 
        duration: 0.8, 
        ease: "expo.out",
        scale: false,
        onComplete: () => {
            const contentLines = content.querySelectorAll('.tracing-line');
            gsap.to(contentLines, { scaleX: 1, duration: 1.5, ease: "power3.inOut" });
            window.scrollTo({ top: 0, behavior: 'smooth' });
            card.style.pointerEvents = 'auto';
        }
    });
}

function closePost(event, options = {}) {
    if (event) event.stopPropagation();
    const { updateHistory = true, instant = false } = options;

    const activeCard = document.querySelector('.article-card.active');
    if (!activeCard) return;

    document.title = CONFIG.SITE_TITLE;

    if (updateHistory) {
        if (window.location.protocol === 'file:') {
            history.pushState({ slug: null }, '', window.location.pathname);
        } else {
            history.pushState({ slug: null }, '', getRootHref());
        }
    }

    const content = activeCard.querySelector('.article-content');
    const previews = activeCard.querySelectorAll('.article-preview-wrap');

    const closeFlipState = !instant ? Flip.getState(activeCard, { props: "borderRadius" }) : null;

    content.classList.add('hidden');
    previews.forEach(p => {
        p.classList.remove('hidden');
        gsap.set(p, { opacity: 1 });
    });

    document.querySelectorAll('.article-card').forEach(c => { 
        c.style.display = 'block'; 
    });

    gsap.set(activeCard, { clearProps: "backgroundColor" });
    activeCard.style.pointerEvents = 'auto';
    activeCard.classList.remove('active');

    if (instant || !closeFlipState) {
        if (state.interfaceRevealed) {
            initScrollAnimations();
            ScrollTrigger.refresh();
        }
        return;
    }

    Flip.from(closeFlipState, {
        duration: 0.7,
        ease: "power3.inOut",
        onComplete: () => {
            if (state.interfaceRevealed) {
                initScrollAnimations();
            }
            ScrollTrigger.refresh();
        }
    });

    gsap.fromTo(content, { opacity: 1 }, { opacity: 0, duration: 0.2 });
}

function syncRouteFromLocation(options = {}) {
    const { instant = false } = options;
    const slug = getSlugFromLocation();
    const activeCard = document.querySelector('.article-card.active');

    if (!slug) {
        if (activeCard) {
            closePost(null, { updateHistory: false, instant });
        }
        return;
    }

    if (activeCard && activeCard.id === slug) return;
    if (activeCard && activeCard.id !== slug) {
        closePost(null, { updateHistory: false, instant: true });
    }

    let targetCard = document.getElementById(slug);
    if (!targetCard) {
        // Keep the full 'all' archive active rather than filtering to hidden categories like 'featured'
        filterContent('all', { preserveRoute: true });
        targetCard = document.getElementById(slug);
    }

    if (targetCard) {
        openPost(targetCard, { updateHistory: false, instant });
    }
}

function navigateToPost(slug, event) {
    if (event) {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (typeof event.button === 'number' && event.button !== 0)) {
            event.stopPropagation();
            return;
        }
        event.preventDefault();
        event.stopPropagation();
    }

    const activeCard = document.querySelector('.article-card.active');
    if (activeCard && activeCard.id === slug) return;

    if (activeCard) {
        closePost(null, { updateHistory: false, instant: true });
    }

    let targetCard = document.getElementById(slug);
    if (!targetCard) {
        filterContent('all', { preserveRoute: true });
        targetCard = document.getElementById(slug);
    }
    if (!targetCard) return;

    openPost(targetCard, { updateHistory: true, instant: true });
    gsap.fromTo(targetCard, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.55, ease: "apple-glass" });
    const contentLines = targetCard.querySelectorAll('.article-content .tracing-line');
    gsap.fromTo(contentLines, { scaleX: 0 }, { scaleX: 1, duration: 1.2, ease: "power3.inOut" });
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function initRouting() {
    window.addEventListener('popstate', () => {
        syncRouteFromLocation({ instant: false });
    });
    window.addEventListener('hashchange', () => {
        syncRouteFromLocation({ instant: false });
    });
}

function copyShareLink(slug, button, event) {
    event.stopPropagation();
    const url = getShareUrl(slug);
    
    navigator.clipboard.writeText(url).then(() => {
        const label = button.querySelector('.nav-label');
        const icon = button.querySelector('.nav-icon');
        if (label && icon) {
            const origLabel = label.textContent;
            const origIcon = icon.textContent;
            label.textContent = 'Link Copied!';
            icon.textContent = '✓';
            button.style.color = '#a78bfa';

            setTimeout(() => {
                label.textContent = origLabel;
                icon.textContent = origIcon;
                button.style.color = '';
            }, 2000);
        }
    });
}
