#!/usr/bin/env node
/**
 * Static SEO, Post Page, and Sitemap generator for collating.info
 *
 * Usage:
 *   node build.js                     # Rebuild static pages, sitemap.xml, robots.txt
 *   node build.js --update <slug>     # Stamp updated_at = Date.now() on <slug> in js/data.js (keeping published_at) & rebuild
 *
 * Reads js/data.js and index.html as the single source of truth and outputs:
 *   - posts/<slug>/index.html  (crawlable static post pages with rich OpenGraph, JSON-LD & Prev/Next links)
 *   - sitemap.xml              (Search engine XML sitemap)
 *   - robots.txt               (Crawler directives + sitemap pointer)
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SITE_URL = 'https://collating.info';
const SITE_NAME = 'collating.info';
const ROOT_DIR = __dirname;
const DATA_PATH = path.join(ROOT_DIR, 'js', 'data.js');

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

function sortArchivePosts(posts) {
    return [...posts].sort((a, b) => {
        const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
        if (pinDiff !== 0) return pinDiff;
        return getEffectivePostTime(b) - getEffectivePostTime(a);
    });
}

function stripHtml(html) {
    if (!html) return '';
    return String(html)
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getExcerpt(post, maxLen = 160) {
    const raw = (post.excerpt ? String(post.excerpt) : stripHtml(post.content)).trim();
    if (raw.length <= maxLen) return raw;
    const sliced = raw.slice(0, maxLen);
    const lastSpace = sliced.lastIndexOf(' ');
    return (lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced).replace(/[.,;:!?-]+$/, '') + '...';
}

function formatDisplayDate(value) {
    return new Date(toTimestamp(value)).toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
        timeZone: 'UTC'
    }).toUpperCase();
}

function loadPosts() {
    const code = fs.readFileSync(DATA_PATH, 'utf8');
    const posts = vm.runInNewContext(`${code}\n;blogPosts;`, {});
    if (!Array.isArray(posts)) {
        throw new Error('blogPosts array not found in js/data.js');
    }

    const seenSlugs = new Set();
    for (const post of posts) {
        if (!post.slug || typeof post.slug !== 'string') {
            throw new Error(`Post "${post.title || post.id}" is missing a valid string slug`);
        }
        if (seenSlugs.has(post.slug)) {
            throw new Error(`Duplicate post slug detected: "${post.slug}"`);
        }
        seenSlugs.add(post.slug);
    }
    return posts;
}

function touchPostUpdatedTimestamp(slugToTouch) {
    const posts = loadPosts();
    const target = posts.find(p => p.slug === slugToTouch);
    if (!target) {
        const available = posts.map(p => p.slug).join(', ');
        throw new Error(`No post found with slug "${slugToTouch}". Available slugs: ${available}`);
    }

    const nowMs = Date.now();
    target.updated_at = nowMs;

    const serialized = `const blogPosts = ${JSON.stringify(posts, null, 4)};\n`;
    fs.writeFileSync(DATA_PATH, serialized, 'utf8');
    console.log(`Updated "${slugToTouch}" updated_at -> ${nowMs} (${new Date(nowMs).toISOString()}), keeping published_at = ${target.published_at}.`);
}

function buildPostHtml(indexTemplate, post, prevPost, nextPost) {
    const postUrl = `${SITE_URL}/posts/${encodeURIComponent(post.slug)}/`;
    const pageTitle = `${post.title} — ${SITE_NAME}`;
    const description = getExcerpt(post, 160);
    const pubTs = toTimestamp(post.published_at);
    const updTs = hasPostBeenUpdated(post) ? toTimestamp(post.updated_at) : pubTs;
    const publishedIso = new Date(pubTs).toISOString();
    const updatedIso = new Date(updTs).toISOString();
    const isUpdated = hasPostBeenUpdated(post);
    const hasAdjacent = Boolean(prevPost || nextPost);

    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: post.title,
        description,
        datePublished: publishedIso,
        dateModified: updatedIso,
        articleSection: post.category || 'general',
        url: postUrl,
        mainEntityOfPage: {
            '@type': 'WebPage',
            '@id': postUrl
        },
        author: {
            '@type': 'Person',
            name: 'Fred Bryant',
            url: 'https://fredbryant.com'
        },
        publisher: {
            '@type': 'Organization',
            name: SITE_NAME,
            url: `${SITE_URL}/`
        }
    };

    let html = indexTemplate;

    // 1. Rewrite relative asset links for /posts/<slug>/index.html depth
    html = html
        .replace(/(href|src)="(favicon\.svg|css\/[^"]+|js\/[^"]+)"/g, '$1="../../$2"');

    // 2. Replace <title> & SEO meta tags with post-specific metadata
    html = html
        .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(pageTitle)}</title>`)
        .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${escapeHtml(description)}">`)
        .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${escapeHtml(postUrl)}">`)
        .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${escapeHtml(pageTitle)}">`)
        .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${escapeHtml(description)}">`)
        .replace(/<meta property="og:type" content="[^"]*">/, `<meta property="og:type" content="article">\n    <meta property="article:published_time" content="${publishedIso}">\n    <meta property="article:modified_time" content="${updatedIso}">`)
        .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${escapeHtml(postUrl)}">`)
        .replace(/<meta name="twitter:title" content="[^"]*">/, `<meta name="twitter:title" content="${escapeHtml(pageTitle)}">`)
        .replace(/<meta name="twitter:description" content="[^"]*">/, `<meta name="twitter:description" content="${escapeHtml(description)}">`);

    // 3. Inject JSON-LD structured data before </head>
    const jsonLdTag = `    <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/<\//g, '<\\/')}</script>\n</head>`;
    html = html.replace('</head>', jsonLdTag);

    // 4. Tag <body> with site root and initial post slug for seamless JS hydration
    html = html.replace(
        /<body([^>]*)>/,
        `<body$1 data-site-root="../../" data-initial-slug="${escapeHtml(post.slug)}">`
    );

    // 5. Pre-render semantic article HTML + Prev/Next links inside #blog-grid for crawlers & no-JS readers
    const adjacentHtml = hasAdjacent ? `
                        <div class="pt-12 mt-24 relative w-full">
                            <div class="post-adjacent-grid">
                                ${prevPost ? `
                                <a href="../${encodeURIComponent(prevPost.slug)}/" class="post-adjacent-link post-adjacent-prev">
                                    <span class="post-adjacent-kicker"><span class="nav-icon">←</span> <span class="nav-label">Previous</span></span>
                                    <span class="post-adjacent-title">${escapeHtml(prevPost.title)}</span>
                                </a>` : '<div></div>'}
                                ${nextPost ? `
                                <a href="../${encodeURIComponent(nextPost.slug)}/" class="post-adjacent-link post-adjacent-next">
                                    <span class="post-adjacent-kicker"><span class="nav-label">Next</span> <span class="nav-icon">→</span></span>
                                    <span class="post-adjacent-title">${escapeHtml(nextPost.title)}</span>
                                </a>` : '<div></div>'}
                            </div>
                        </div>` : '';

    const prerenderedArticle = `
                <article id="${escapeHtml(post.slug)}" class="article-card active glass-panel p-8 md:p-12" style="opacity: 1; transform: none;">
                    <div class="article-header mb-6">
                        <div class="article-meta relative z-10 flex flex-wrap gap-x-4 gap-y-2 text-[12px] uppercase tracking-widest text-accent opacity-50 mb-4 font-mono items-center">
                            ${post.isPinned ? '<span class="featured-tag mr-2">Featured</span>' : ''}
                            <time datetime="${publishedIso}">${formatDisplayDate(pubTs)}</time>
                            ${isUpdated ? `<span>/</span> <time datetime="${updatedIso}" class="meta-updated">Updated ${formatDisplayDate(updTs)}</time>` : ''}
                            <span>/</span> <span>${escapeHtml(post.category || '')}</span>
                        </div>
                        <h1 class="article-title relative z-10 font-mono text-3xl md:text-6xl font-normal tracking-tight leading-[1.05]">${escapeHtml(post.title)}</h1>
                    </div>
                    <div class="article-content mt-0 text-accent">
                        <div class="prose-body text-[16px] leading-relaxed font-mono">
                            ${post.content}
                        </div>${adjacentHtml}
                        <div class="${hasAdjacent ? 'pt-8 mt-12' : 'pt-12 mt-24'} relative w-full flex justify-between items-center">
                            <a href="../../" class="nav-back text-accent opacity-50">
                                <span class="nav-icon">←</span> <span class="nav-label">Back to archive</span>
                            </a>
                        </div>
                    </div>
                </article>`;

    html = html.replace('<!-- Posts rendered here -->', prerenderedArticle);
    return html;
}

function buildSitemap(posts) {
    const latestTimestamp = posts.reduce(
        (max, p) => Math.max(max, getEffectivePostTime(p)),
        0
    );
    const homeLastMod = new Date(latestTimestamp || Date.now()).toISOString();

    const postEntries = [...posts]
        .sort((a, b) => getEffectivePostTime(b) - getEffectivePostTime(a))
        .map(post => {
            const loc = `${SITE_URL}/posts/${encodeURIComponent(post.slug)}/`;
            const lastmod = new Date(getEffectivePostTime(post)).toISOString();
            return `  <url>
    <loc>${escapeHtml(loc)}</loc>
    <lastmod>${lastmod}</lastmod>
  </url>`;
        })
        .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE_URL}/</loc>
    <lastmod>${homeLastMod}</lastmod>
  </url>
${postEntries}
</urlset>
`;
}

function buildRobots() {
    return `User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`;
}

function main() {
    const args = process.argv.slice(2);
    const updateFlagIdx = args.findIndex(a => a === '--update' || a === '-u');
    if (updateFlagIdx !== -1) {
        const slugToTouch = args[updateFlagIdx + 1];
        if (!slugToTouch || slugToTouch.startsWith('-')) {
            console.error('Usage: node build.js --update <post-slug>');
            process.exit(1);
        }
        touchPostUpdatedTimestamp(slugToTouch);
    }

    const rawPosts = loadPosts();
    const archiveOrderedPosts = sortArchivePosts(rawPosts);
    const indexTemplate = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');

    const postsRoot = path.join(ROOT_DIR, 'posts');
    fs.mkdirSync(postsRoot, { recursive: true });

    // Remove stale post directories whose slugs are no longer in data.js
    const validSlugs = new Set(archiveOrderedPosts.map(p => p.slug));
    for (const entry of fs.readdirSync(postsRoot, { withFileTypes: true })) {
        if (entry.isDirectory() && !validSlugs.has(entry.name)) {
            fs.rmSync(path.join(postsRoot, entry.name), { recursive: true, force: true });
        }
    }

    // Generate static HTML page for each post with Previous / Next neighbors
    archiveOrderedPosts.forEach((post, idx) => {
        const prevPost = idx > 0 ? archiveOrderedPosts[idx - 1] : null;
        const nextPost = idx < archiveOrderedPosts.length - 1 ? archiveOrderedPosts[idx + 1] : null;
        const postDir = path.join(postsRoot, post.slug);
        fs.mkdirSync(postDir, { recursive: true });
        const html = buildPostHtml(indexTemplate, post, prevPost, nextPost);
        fs.writeFileSync(path.join(postDir, 'index.html'), html, 'utf8');
    });

    // Generate Sitemap, Robots, and .nojekyll
    fs.writeFileSync(path.join(ROOT_DIR, 'sitemap.xml'), buildSitemap(rawPosts), 'utf8');
    fs.writeFileSync(path.join(ROOT_DIR, 'robots.txt'), buildRobots(), 'utf8');
    const nojekyllPath = path.join(ROOT_DIR, '.nojekyll');
    if (!fs.existsSync(nojekyllPath)) {
        fs.writeFileSync(nojekyllPath, '', 'utf8');
    }

    console.log(`Built ${archiveOrderedPosts.length} post pages, sitemap.xml, and robots.txt.`);
}

main();
