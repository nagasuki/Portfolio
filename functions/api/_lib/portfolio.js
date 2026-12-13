import { projectCategory } from "../../../project-category.js";
const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store"
};

export function json(data, init = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    ...init,
    headers: {
      ...jsonHeaders,
      ...(init.headers || {})
    }
  });
}

export function parseArray(value) {
  if (Array.isArray(value)) {
    return value;
  }

  if (!value) {
    return [];
  }

  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

export function projectFromRow(row, assetBaseUrl = "") {
  if (!row) {
    return null;
  }

  const coverImage = buildAssetUrl(assetBaseUrl, row.cover_image_key);
  const mediaSrc =
    ["image", "video"].includes(row.media_type) && row.media_src && !/^https?:\/\//i.test(row.media_src)
      ? buildAssetUrl(assetBaseUrl, row.media_src)
      : row.media_src;

  return {
    slug: row.slug,
    title: row.title,
    kicker: row.kicker,
    summary: row.summary,
    description: row.description,
    tags: parseArray(row.tags),
    category: projectCategory(row),
    featured: Boolean(row.featured),
    sortOrder: row.sort_order,
    mediaType: row.media_type,
    mediaSrc,
    placeholder: row.placeholder,
    stack: parseArray(row.stack),
    responsibilities: parseArray(row.responsibilities),
    systemFlow: parseArray(row.system_flow),
    takeawayTitle: row.takeaway_title,
    takeawayBody: row.takeaway_body,
    codeTitle: row.code_title,
    codeExample: row.code_example,
    coverImageKey: row.cover_image_key,
    coverImage,
    demoUrl: row.demo_url || "",
    published: Boolean(row.published),
    updatedAt: row.updated_at
  };
}

export function buildAssetUrl(assetBaseUrl = "", key = "") {
  if (!key) {
    return "";
  }

  if (/^https?:\/\//i.test(key) || key.startsWith("/")) {
    return key;
  }

  const normalizedKey = key;

  if (!assetBaseUrl) {
    return `/api/media/${encodeURI(normalizedKey)}`;
  }

  const normalizedBase = assetBaseUrl.endsWith("/")
    ? assetBaseUrl
    : `${assetBaseUrl}/`;
  return `${normalizedBase}${normalizedKey}`;
}

export async function readPortfolio(env) {
  const siteRow = await env.DB.prepare(
    "SELECT value FROM site_content WHERE key = ?"
  )
    .bind("site")
    .first();

  const projectRows = await env.DB.prepare(
    `SELECT *
     FROM projects
     WHERE published = 1
     ORDER BY sort_order ASC, id ASC`
  ).all();

  let sitePayload = { site: {}, projects: [] };
  if (siteRow) {
    try {
      sitePayload = JSON.parse(siteRow.value);
      if (!sitePayload || typeof sitePayload !== "object" || Array.isArray(sitePayload)) {
        return { site: {}, projects: [] };
      }
    } catch {
      return { site: {}, projects: [] };
    }
  }

  const projects = (projectRows.results || []).map((row) =>
    projectFromRow(row, env.ASSET_BASE_URL || "")
  );

  return {
    site:
      sitePayload.site && typeof sitePayload.site === "object" && !Array.isArray(sitePayload.site)
        ? sitePayload.site
        : {},
    projects
  };
}

export function normalizeProjectPayload(payload) {
  const source = payload && typeof payload === "object" ? payload : {};
  const mediaType = String(source.mediaType || "placeholder").trim().toLowerCase();
  const mediaSrc = String(source.mediaSrc || "").trim();
  const demoUrl = String(source.demoUrl || "").trim();
  const allowedMediaTypes = new Set(["image", "video", "embed", "placeholder"]);

  if (
    !allowedMediaTypes.has(mediaType) ||
    (mediaSrc && !(
      mediaSrc.toLowerCase().startsWith("http://") ||
      mediaSrc.toLowerCase().startsWith("https://") ||
      (mediaSrc.startsWith("/") && !mediaSrc.startsWith("//"))
    )) ||
    (demoUrl && !(demoUrl.toLowerCase().startsWith("http://") || demoUrl.toLowerCase().startsWith("https://")))
  ) {
    return null;
  }

  return {
    slug: String(source.slug || "").trim(),
    title: String(source.title || "").trim(),
    kicker: String(source.kicker || "").trim(),
    summary: String(source.summary || "").trim(),
    description: String(source.description || "").trim(),
    tags: Array.isArray(source.tags) ? source.tags : [],
    category: source.category ?? null,
    featured: source.featured ? 1 : 0,
    sortOrder: Number.isFinite(Number(source.sortOrder)) ? Number(source.sortOrder) : 0,
    mediaType,
    mediaSrc,
    placeholder: String(source.placeholder || "").trim(),
    stack: Array.isArray(source.stack) ? source.stack : [],
    responsibilities: Array.isArray(source.responsibilities) ? source.responsibilities : [],
    systemFlow: Array.isArray(source.systemFlow) ? source.systemFlow : [],
    takeawayTitle: String(source.takeawayTitle || "").trim(),
    takeawayBody: String(source.takeawayBody || "").trim(),
    codeTitle: String(source.codeTitle || "").trim(),
    codeExample: String(source.codeExample || ""),
    coverImageKey: String(source.coverImageKey || "").trim(),
    demoUrl,
    published: source.published === false ? 0 : 1
  };
}

let projectSchemaReady = false;
let projectSchemaPromise = null;

async function ensureProjectSchema(env) {
  if (projectSchemaReady) {
    return;
  }
  if (!projectSchemaPromise) {
    projectSchemaPromise = (async () => {
      const columns = await env.DB.prepare("PRAGMA table_info(projects)").all();
      const hasDemoUrl = (columns.results || []).some((column) => column.name === "demo_url");
      if (!hasDemoUrl) {
        await env.DB.prepare("ALTER TABLE projects ADD COLUMN demo_url TEXT NOT NULL DEFAULT ''").run();
      }
      if (!columns.results.some(column => column.name === "category")) {
        await env.DB.prepare("ALTER TABLE projects ADD COLUMN category TEXT CHECK(category IN ('company', 'hobby'))").run();
      }
      projectSchemaReady = true;
    })();
  }
  try {
    await projectSchemaPromise;
  } finally {
    projectSchemaPromise = null;
  }
}

export async function upsertProject(env, payload, originalSlug = null) {
  const project = normalizeProjectPayload(payload);
  if (!project) {
    return json({ error: "Invalid project payload" }, { status: 400 });
  }

  if (!project.slug || !project.title || !project.summary) {
    return json(
      { error: "slug, title, and summary are required" },
      { status: 400 }
    );
  }

  if (project.category != null && !["company", "hobby"].includes(project.category)) {
    return json({ error: "Invalid project category" }, { status: 400 });
  }

  await ensureProjectSchema(env);

  await env.DB.prepare(
    `INSERT INTO projects (
      slug, title, kicker, summary, description, tags, category, featured, sort_order,
      media_type, media_src, placeholder, stack, responsibilities, system_flow,
      takeaway_title, takeaway_body, code_title, code_example, cover_image_key, demo_url,
      published, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(slug) DO UPDATE SET
      slug = excluded.slug,
      title = excluded.title,
      kicker = excluded.kicker,
      summary = excluded.summary,
      description = excluded.description,
      tags = excluded.tags,
      category = COALESCE(excluded.category, projects.category),
      featured = excluded.featured,
      sort_order = excluded.sort_order,
      media_type = excluded.media_type,
      media_src = excluded.media_src,
      placeholder = excluded.placeholder,
      stack = excluded.stack,
      responsibilities = excluded.responsibilities,
      system_flow = excluded.system_flow,
      takeaway_title = excluded.takeaway_title,
      takeaway_body = excluded.takeaway_body,
      code_title = excluded.code_title,
      code_example = excluded.code_example,
      cover_image_key = excluded.cover_image_key,
      demo_url = excluded.demo_url,
      published = excluded.published,
      updated_at = CURRENT_TIMESTAMP`
  )
    .bind(
      project.slug,
      project.title,
      project.kicker,
      project.summary,
      project.description,
      JSON.stringify(project.tags),
      project.category,
      project.featured,
      project.sortOrder,
      project.mediaType,
      project.mediaSrc,
      project.placeholder,
      JSON.stringify(project.stack),
      JSON.stringify(project.responsibilities),
      JSON.stringify(project.systemFlow),
      project.takeawayTitle,
      project.takeawayBody,
      project.codeTitle,
      project.codeExample,
      project.coverImageKey,
      project.demoUrl,
      project.published
    )
    .run();

  if (originalSlug && originalSlug !== project.slug) {
    await env.DB.prepare("DELETE FROM projects WHERE slug = ?")
      .bind(originalSlug)
      .run();
  }

  const row = await env.DB.prepare("SELECT * FROM projects WHERE slug = ?")
    .bind(project.slug)
    .first();

  return json({ project: projectFromRow(row, env.ASSET_BASE_URL || "") });
}
