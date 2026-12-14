// Renders per-project social metadata into /project.html before it is sent.
//
// Why middleware instead of `functions/project.html.js`: a file-based route for a
// path that carries a `.html` extension did not take effect on the deployed site —
// /project.html?slug=<slug> kept serving the static head. Middleware is the
// documented hook that is guaranteed to run for every path listed in
// `_routes.json` (here `/project.html` and `/api/*`), so the guard below forwards
// everything that is not a GET /project.html straight through.
//
// The handler is deliberately fail-open: any missing slug, unknown project, D1
// error or unexpected markup returns the untouched static response, so metadata
// can never take the case study page down.
import { projectFromRow } from "./api/_lib/portfolio.js";

const SITE_ORIGIN = "https://portfolio.18082542.xyz";
// `countMatches` uses String.prototype.matchAll, which throws unless the
// expression is global — the missing `g` flag silently forced every request down
// the fail-open path.
const EXPECTED_TITLE = /<title\b[^>]*>\s*Project Case Study \| TIYANON SAHASUKEE\s*<\/title\s*>/gi;
const MAX_DESCRIPTION_LENGTH = 155;

function escapeHtmlAttribute(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function makeDescription(project) {
  const summary = String(project.summary || "").replace(/\s+/g, " ").trim();
  const source = summary || project.description || "";
  const collapsed = String(source).replace(/\s+/g, " ").trim();
  if (collapsed.length <= MAX_DESCRIPTION_LENGTH) {
    return collapsed;
  }

  const prefix = collapsed.slice(0, MAX_DESCRIPTION_LENGTH);
  const lastSpace = prefix.lastIndexOf(" ");
  return (lastSpace > 0 ? prefix.slice(0, lastSpace) : prefix).trimEnd();
}

function makeAbsoluteImageUrl(coverImage) {
  const image = String(coverImage || "").trim();
  if (!image) {
    return `${SITE_ORIGIN}/assets/og.png?v=navy`;
  }
  if (/^https?:\/\//i.test(image)) {
    return image;
  }
  return image.startsWith("/") ? `${SITE_ORIGIN}${image}` : `${SITE_ORIGIN}/${image}`;
}

function readAttribute(tag, attributeName) {
  const expression = new RegExp(
    `(?:^|\\s)${attributeName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i"
  );
  const match = tag.match(expression);
  return match ? (match[1] ?? match[2] ?? match[3] ?? "") : "";
}

function countMatches(text, expression) {
  return [...text.matchAll(expression)].length;
}

function hasSafeInjectionMarkers(response, html) {
  if (response.status !== 200 || !/text\/html\b/i.test(response.headers.get("content-type") || "")) {
    return false;
  }

  return (
    countMatches(html, /<head\b[^>]*>/gi) === 1 &&
    countMatches(html, /<\/head\s*>/gi) === 1 &&
    countMatches(html, /<title\b[^>]*>/gi) === 1 &&
    countMatches(html, EXPECTED_TITLE) === 1
  );
}

function removeSeoTags(html, { published }) {
  const names = published
    ? new Set(["description", "robots", "twitter:card", "twitter:title", "twitter:description", "twitter:image"])
    : new Set(["robots"]);
  const properties = published
    ? new Set(["og:type", "og:site_name", "og:title", "og:description", "og:url", "og:image"])
    : new Set();

  const withoutMeta = html.replace(/<meta\b[^>]*>/gi, (tag) => {
    const name = readAttribute(tag, "name").toLowerCase();
    const property = readAttribute(tag, "property").toLowerCase();
    return names.has(name) || properties.has(property) ? "" : tag;
  });

  if (!published) {
    return withoutMeta;
  }

  return withoutMeta.replace(/<link\b[^>]*>/gi, (tag) => {
    const rel = readAttribute(tag, "rel").toLowerCase().split(/\s+/);
    return rel.includes("canonical") ? "" : tag;
  });
}

function buildProjectMetadata(project, slug) {
  const title = `${String(project.title || "").trim()} | Case Study`;
  const description = makeDescription(project);
  const canonical = `${SITE_ORIGIN}/project.html?slug=${encodeURIComponent(slug)}`;
  const image = makeAbsoluteImageUrl(project.coverImage);
  const escapedTitle = escapeHtmlAttribute(title);
  const escapedDescription = escapeHtmlAttribute(description);
  const escapedCanonical = escapeHtmlAttribute(canonical);
  const escapedImage = escapeHtmlAttribute(image);
  const escapedSiteName = escapeHtmlAttribute("TIYANON SAHASUKEE /Fullstack GAME DEVELOPER");

  return {
    title,
    markup: [
      `<meta name="description" content="${escapedDescription}">`,
      `<link rel="canonical" href="${escapedCanonical}">`,
      `<meta property="og:type" content="article">`,
      `<meta property="og:site_name" content="${escapedSiteName}">`,
      `<meta property="og:title" content="${escapedTitle}">`,
      `<meta property="og:description" content="${escapedDescription}">`,
      `<meta property="og:url" content="${escapedCanonical}">`,
      `<meta property="og:image" content="${escapedImage}">`,
      `<meta name="twitter:card" content="summary_large_image">`,
      `<meta name="twitter:title" content="${escapedTitle}">`,
      `<meta name="twitter:description" content="${escapedDescription}">`,
      `<meta name="twitter:image" content="${escapedImage}">`
    ].join("\n  ")
  };
}

function withUpdatedHtmlHeaders(originalResponse, html, outcome) {
  const headers = new Headers(originalResponse.headers);
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  headers.set("x-project-meta", outcome);
  return new Response(html, { status: originalResponse.status, headers });
}

/** Exported for tests: renders the metadata for a /project.html request. */
export async function renderProjectHtml(context) {
  let originalResponse;
  try {
    originalResponse = await context.next();
    if (!originalResponse) {
      return new Response(null, { status: 502 });
    }

    const slug = new URL(context.request.url).searchParams.get("slug");
    if (!slug || !slug.trim()) {
      return originalResponse;
    }

    const html = await originalResponse.clone().text();
    if (!hasSafeInjectionMarkers(originalResponse, html)) {
      return originalResponse;
    }

    const row = await context.env.DB.prepare(
      "SELECT * FROM projects WHERE slug = ? AND published = 1"
    )
      .bind(slug)
      .first();

    const headClosingTag = /<\/head\s*>/i;
    if (!row) {
      const robotsTag = '<meta name="robots" content="noindex,follow">';
      const withoutSeoTags = removeSeoTags(html, { published: false });
      const noindexHtml = withoutSeoTags.replace(headClosingTag, `${robotsTag}\n</head>`);
      return withUpdatedHtmlHeaders(originalResponse, noindexHtml, "noindex");
    }

    const project = projectFromRow(row, context.env.ASSET_BASE_URL || "");
    if (!project || !String(project.title || "").trim()) {
      return originalResponse;
    }

    const metadata = buildProjectMetadata(project, slug);
    const replacedTitle = html.replace(EXPECTED_TITLE, `<title>${escapeHtmlAttribute(metadata.title)}</title>`);
    const cleanedHtml = removeSeoTags(replacedTitle, { published: true });
    const updatedHtml = cleanedHtml.replace(headClosingTag, `${metadata.markup}\n</head>`);

    return withUpdatedHtmlHeaders(originalResponse, updatedHtml, "injected");
  } catch {
    if (originalResponse) {
      return originalResponse;
    }
    return new Response(null, { status: 502 });
  }
}

const PROJECT_HTML_PATHS = new Set(["/project.html", "/project", "/Project.html", "/Project"]);

export async function onRequest(context) {
  let pathname = "";
  try {
    pathname = new URL(context.request.url).pathname;
  } catch {
    return context.next();
  }

  const isProjectHtml = context.request.method === "GET" && PROJECT_HTML_PATHS.has(pathname);
  const response = isProjectHtml ? await renderProjectHtml(context) : await context.next();

  // Deployment marker: `x-mw: project` means the middleware handled the request,
  // `x-mw: pass:<path>` means it ran but forwarded — the path is included because
  // Pages rewrites /project.html to its pretty URL before the Function sees it.
  const headers = new Headers(response.headers);
  headers.set("x-mw", isProjectHtml ? "project" : `pass:${pathname}`);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
