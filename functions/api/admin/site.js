import { json } from "../_lib/portfolio.js";
import { requireAdmin } from "../_lib/auth.js";

export async function onRequestPut(context) {
  const denied = await requireAdmin(context.request, context.env);
  if (denied) return denied;

  const payload = await context.request.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return json({ error: "A valid site object is required" }, { status: 400 });
  }
  const site = payload.site && typeof payload.site === "object" ? payload.site : payload;

  await context.env.DB.prepare(
    `INSERT INTO site_content (key, value, updated_at)
     VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_at = CURRENT_TIMESTAMP`
  )
    .bind("site", JSON.stringify({ site }))
    .run();

  return json({ ok: true });
}

export function onRequest() {
  return json({ error: "Method not allowed" }, { status: 405, headers: { allow: "PUT" } });
}
