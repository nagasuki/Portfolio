import { json, projectFromRow } from "../_lib/portfolio.js";

function extractSlug(params = {}) {
  return Array.isArray(params.slug) ? params.slug[0] : params.slug;
}

export async function onRequestGet(context) {
  const slug = extractSlug(context.params);

  if (!slug) {
    const rows = await context.env.DB.prepare(
      "SELECT * FROM projects WHERE published = 1 ORDER BY sort_order ASC, id ASC"
    ).all();
    return json({
      projects: (rows.results || []).map((row) =>
        projectFromRow(row, context.env.ASSET_BASE_URL || "")
      )
    });
  }

  const row = await context.env.DB.prepare(
    "SELECT * FROM projects WHERE slug = ? AND published = 1"
  )
    .bind(slug)
    .first();

  if (!row) {
    return json({ error: "Project not found" }, { status: 404 });
  }

  return json({ project: projectFromRow(row, context.env.ASSET_BASE_URL || "") });
}

export function onRequest() {
  return json({ error: "Method not allowed" }, { status: 405, headers: { allow: "GET" } });
}
