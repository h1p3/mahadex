/**
 * Static site pre-rendering for Mahadex.
 *
 * Runs after `vite build`. It renders the React app for every public route to
 * a static HTML file in `dist/`, injects schema.org structured data (JSON-LD),
 * per-page <title>/<meta>/Open Graph tags and writes `sitemap.xml` + `robots.txt`.
 *
 * The listing data is fetched from the API server at build time so that the
 * generated HTML already contains the actual listing content for search engines.
 * If the API is not reachable, the script still generates the static shell
 * pages (with an empty listing catalog) so the build never breaks.
 *
 * Env vars:
 *   PRERENDER_API_URL or API_BASE — API base URL (default http://localhost:4000)
 *   SITE_URL or VITE_SITE_URL     — public site URL (default https://mahadex.com)
 */

import { Window } from "happy-dom";
import { createServer } from "vite";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "dist");
const API_BASE = (
  process.env.PRERENDER_API_URL ||
  process.env.API_BASE ||
  "http://localhost:4000"
).replace(/\/+$/, "");
const SITE_URL = (
  process.env.SITE_URL ||
  process.env.VITE_SITE_URL ||
  "https://mahadex.com"
).replace(/\/+$/, "");

const DEFAULT_DESCRIPTION =
  "Decentralized RWA Marketplace built on Ergo — list for free, buy without fees, own with proof.";

// ── DOM environment ─────────────────────────────────────────────────────
// The app was written for the browser, so we emulate a DOM (happy-dom) and
// expose it globally before the React modules are loaded.
const GLOBAL_KEYS = [
  "window", "self", "document", "navigator", "location", "history",
  "localStorage", "sessionStorage", "HTMLElement", "HTMLCanvasElement",
  "HTMLImageElement", "HTMLDivElement", "HTMLSpanElement", "SVGElement",
  "Element", "Node", "Event", "CustomEvent", "MouseEvent", "KeyboardEvent",
  "UIEvent", "ErrorEvent", "InputEvent", "FocusEvent", "getComputedStyle",
  "requestAnimationFrame", "cancelAnimationFrame", "matchMedia",
  "MutationObserver", "ResizeObserver", "IntersectionObserver",
  "CustomEvent", "Blob", "File", "FormData", "Headers", "Request", "Response",
];

function setGlobals(win) {
  for (const key of GLOBAL_KEYS) {
    if (win[key] !== undefined) {
      try {
        globalThis[key] = win[key];
      } catch { /* some props are read-only */ }
    }
  }
}

// ── Helpers ─────────────────────────────────────────────────────────────
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeJson(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function truncate(str, max = 155) {
  const s = String(str || "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(" ")) + "…";
}

function safeSegment(id) {
  return String(id || "").replace(/[^a-zA-Z0-9._-]/g, "");
}

// ── Schema.org structured data (JSON-LD) ────────────────────────────────
function organizationAndWebSite() {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Mahadex",
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/favicon.svg`,
      description: DEFAULT_DESCRIPTION,
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Mahadex",
      url: `${SITE_URL}/`,
      description: DEFAULT_DESCRIPTION,
      inLanguage: "en",
    },
  ];
}

function webPage(name, description) {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name,
    description,
    url: `${SITE_URL}/`,
    isPartOf: {
      "@type": "WebSite",
      name: "Mahadex",
      url: `${SITE_URL}/`,
    },
  };
}

function breadcrumbList(items) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

function listingItemList(listings) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Listings on Mahadex",
    itemListElement: listings.map((l, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${SITE_URL}/listing/${encodeURIComponent(l.id)}`,
      name: l.title,
    })),
  };
}

function listingProduct(l) {
  const listingUrl = `${SITE_URL}/listing/${encodeURIComponent(l.id)}`;
  const hasUsd = l.priceUsd && parseFloat(l.priceUsd) > 0;
  const product = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: l.title,
    description: l.description || undefined,
    url: listingUrl,
    image: l.imageUrl || undefined,
    offers: {
      "@type": "Offer",
      priceCurrency: hasUsd ? "USD" : "USE",
      price: hasUsd ? String(l.priceUsd) : String(l.price),
      availability: "https://schema.org/InStock",
      url: listingUrl,
      seller: { "@type": "Organization", name: "Mahadex", url: `${SITE_URL}/` },
    },
    additionalProperty: [
      l.assetClass ? { "@type": "PropertyValue", name: "assetClass", value: l.assetClass } : null,
      l.jurisdiction ? { "@type": "PropertyValue", name: "jurisdiction", value: l.jurisdiction } : null,
      l.createdAt ? { "@type": "PropertyValue", name: "listedOn", value: new Date(Number(l.createdAt)).toISOString() } : null,
    ].filter(Boolean),
  };
  if (l.imageUrl) product.image = l.imageUrl;
  return product;
}

// ── Per-route SEO metadata ──────────────────────────────────────────────
function homeSeo(listings) {
  const title = "Mahadex — Decentralized RWA Marketplace on Ergo";
  const jsonLd = [
    webPage(title, DEFAULT_DESCRIPTION),
    ...organizationAndWebSite(),
  ];
  if (listings.length > 0) jsonLd.push(listingItemList(listings));
  return {
    title,
    description: DEFAULT_DESCRIPTION,
    type: "website",
    url: `${SITE_URL}/`,
    jsonLd,
  };
}

function listingSeo(l) {
  const title = `${l.title} | Mahadex`;
  const description = truncate(
    l.description || `Buy ${l.title} on Mahadex — a decentralized RWA marketplace on Ergo.`
  );
  const url = `${SITE_URL}/listing/${encodeURIComponent(l.id)}`;
  return {
    title,
    description,
    type: "product",
    url,
    image: l.imageUrl,
    jsonLd: [
      listingProduct(l),
      breadcrumbList([
        { name: "Home", url: `${SITE_URL}/` },
        { name: l.title, url },
      ]),
      ...organizationAndWebSite(),
    ],
  };
}

function staticPageSeo(pathname, name, description) {
  return {
    title: `${name} | Mahadex`,
    description: truncate(description),
    type: "website",
    url: `${SITE_URL}${pathname}`,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name,
        description: truncate(description),
        url: `${SITE_URL}${pathname}`,
        isPartOf: { "@type": "WebSite", name: "Mahadex", url: `${SITE_URL}/` },
      },
      ...organizationAndWebSite(),
    ],
  };
}

// ── HTML composition ────────────────────────────────────────────────────
function composeHtml(template, seo, appHtml, data) {
  let html = template;

  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(seo.title)}</title>`);

  const descriptionTag = `<meta name="description" content="${escapeHtml(seo.description)}" />`;
  if (/<meta\s+name="description"[^>]*>/i.test(html)) {
    html = html.replace(/<meta\s+name="description"[^>]*>/i, descriptionTag);
  } else {
    html = html.replace("</head>", `    ${descriptionTag}\n  </head>`);
  }

  // Drop template defaults so only the per-page structured data remains.
  html = html.replace(/<script\s+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, "");
  html = html.replace(/<meta\s+property="og:[^"]*"[^>]*\/?>/gi, "");
  html = html.replace(/<meta\s+name="twitter:[^"]*"[^>]*\/?>/gi, "");
  html = html.replace(/<link\s+rel="canonical"[^>]*\/?>/gi, "");

  const tags = [
    `<link rel="canonical" href="${escapeHtml(seo.url)}" />`,
    `<meta property="og:type" content="${seo.type}" />`,
    `<meta property="og:site_name" content="Mahadex" />`,
    `<meta property="og:title" content="${escapeHtml(seo.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(seo.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(seo.url)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(seo.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(seo.description)}" />`,
  ];
  if (seo.image) {
    tags.push(`<meta property="og:image" content="${escapeHtml(seo.image)}" />`);
  }

  const ldBlock = seo.jsonLd
    .map((block) => `<script type="application/ld+json">${escapeJson(block)}</script>`)
    .join("\n      ");

  html = html.replace(
    "</head>",
    `      ${tags.join("\n      ")}\n      ${ldBlock}\n    </head>`
  );

  const rootMarkup =
    `<div id="root">${appHtml}</div>\n    ` +
    `<script id="__PRERENDER_DATA__" type="application/json">${escapeJson(data)}</script>`;
  html = html.replace(/<div id="root">[\s\S]*?<\/body>/i, `${rootMarkup}\n  </body>`);

  return html;
}

// ── Sitemap / robots ────────────────────────────────────────────────────
function buildSitemap(listings) {
  const urls = [
    { loc: `${SITE_URL}/`, priority: "1.0" },
    { loc: `${SITE_URL}/mediators`, priority: "0.6" },
    { loc: `${SITE_URL}/votes`, priority: "0.6" },
    ...listings.map((l) => ({
      loc: `${SITE_URL}/listing/${encodeURIComponent(l.id)}`,
      lastmod: l.createdAt
        ? new Date(Number(l.createdAt)).toISOString().slice(0, 10)
        : undefined,
      priority: "0.8",
    })),
  ];
  const body = urls
    .map(
      (u) =>
        `  <url>\n` +
        `    <loc>${escapeXml(u.loc)}</loc>\n` +
        (u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>\n` : "") +
        (u.priority ? `    <priority>${u.priority}</priority>\n` : "") +
        `  </url>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

const ROBOTS_TXT = `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /profile\nDisallow: /sales\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;

// ── Main ────────────────────────────────────────────────────────────────
async function fetchData() {
  try {
    const [listingsRes, salesRes] = await Promise.all([
      fetch(`${API_BASE}/api/listings`, { signal: AbortSignal.timeout(8000) }),
      fetch(`${API_BASE}/api/sales`, { signal: AbortSignal.timeout(8000) }),
    ]);
    const [listings, sales] = await Promise.all([
      listingsRes.ok ? listingsRes.json() : [],
      salesRes.ok ? salesRes.json() : [],
    ]);
    return {
      listings: Array.isArray(listings) ? listings : [],
      sales: Array.isArray(sales) ? sales : [],
    };
  } catch (err) {
    console.warn(
      `[prerender] API not reachable at ${API_BASE} — generating static shell pages. ${err?.message || err}`
    );
    return { listings: [], sales: [] };
  }
}

async function main() {
  const vite = await createServer({
    server: { middlewareMode: true, appType: "custom", hmr: false },
    logLevel: "error",
  });

  try {
    const { listings, sales } = await fetchData();
    const data = { listings, sales };

    // Seed the zustand store *before* the React module graph loads: zustand v5
    // renders the store's initial state during server rendering, so the seed
    // must be part of the store initializer (see src/store/appStore.ts).
    globalThis.__PRERENDER_STORE_INIT__ = data;

    const { renderApp } = await vite.ssrLoadModule("/src/prerender/entry-server.tsx");
    const template = await readFile(path.join(OUT_DIR, "index.html"), "utf-8");

    const routes = [
      { pathname: "/", file: "index.html", seo: homeSeo(listings) },
      {
        pathname: "/mediators",
        file: "mediators/index.html",
        seo: staticPageSeo(
          "/mediators",
          "Mediators",
          "Community-approved mediators resolve disputes on the Mahadex marketplace using on-chain escrow."
        ),
      },
      {
        pathname: "/votes",
        file: "votes/index.html",
        seo: staticPageSeo(
          "/votes",
          "Votes",
          "Community governance on Mahadex — vote on mediator approvals, fund allocation and platform parameters."
        ),
      },
      ...listings.map((l) => ({
        pathname: `/listing/${encodeURIComponent(l.id)}`,
        file: `listing/${safeSegment(l.id)}/index.html`,
        seo: listingSeo(l),
      })),
    ];

    for (const route of routes) {
      const win = new Window({ url: `${SITE_URL}${route.pathname}` });
      setGlobals(win);
      const appHtml = await renderApp(route.pathname, data);
      const html = composeHtml(template, route.seo, appHtml, data);
      const outPath = path.join(OUT_DIR, route.file);
      await mkdir(path.dirname(outPath), { recursive: true });
      await writeFile(outPath, html, "utf-8");
      console.log(`[prerender] ${route.pathname} → ${path.relative(ROOT, outPath)}`);
    }

    await writeFile(path.join(OUT_DIR, "sitemap.xml"), buildSitemap(listings), "utf-8");
    await writeFile(path.join(OUT_DIR, "robots.txt"), ROBOTS_TXT, "utf-8");
    console.log(`[prerender] wrote sitemap.xml (${listings.length + 3} URLs) and robots.txt`);
  } finally {
    await vite.close();
  }
}

main().catch((err) => {
  console.error("[prerender] failed:", err);
  process.exit(1);
});
