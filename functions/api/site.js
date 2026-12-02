import { json } from "./_lib/portfolio.js";

export async function onRequestGet(context) {
  const row = await context.env.DB.prepare(
    "SELECT value FROM site_content WHERE key = ?"
  )
    .bind("site")
    .first();

  if (!row) {
    return json({ site: {} });
  }
  try {
    const payload = JSON.parse(row.value);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ site: {}, projects: [] });
    }
    return json(payload);
  } catch {
    return json({ site: {}, projects: [] });
  }
}

export function onRequest() {
  return json({ error: "Method not allowed" }, { status: 405, headers: { allow: "GET" } });
}
