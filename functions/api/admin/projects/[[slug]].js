import { json, upsertProject } from "../../_lib/portfolio.js";
import { requireAdmin } from "../../_lib/auth.js";

function extractSlug(params = {}) {
  return Array.isArray(params.slug) ? params.slug[0] : params.slug;
}

export async function onRequestPost(context) {
  const denied = await requireAdmin(context.request, context.env);
  if (denied) return denied;

  const payload = await context.request.json().catch(() => null);
  return upsertProject(context.env, payload);
}

export async function onRequestPut(context) {
  const denied = await requireAdmin(context.request, context.env);
  if (denied) return denied;

  const slug = extractSlug(context.params);
  if (!slug) {
    return json({ error: "Project slug is required" }, { status: 400 });
  }
  const payload = await context.request.json().catch(() => null);
  return upsertProject(context.env, payload, slug);
}

export async function onRequestDelete(context) {
  const denied = await requireAdmin(context.request, context.env);
  if (denied) return denied;

  const slug = extractSlug(context.params);
  if (!slug) {
    return json({ error: "Project slug is required" }, { status: 400 });
  }

  await context.env.DB.prepare("DELETE FROM projects WHERE slug = ?")
    .bind(slug)
    .run();
  return json({ ok: true });
}

export function onRequest() {
  return json({ error: "Method not allowed" }, { status: 405, headers: { allow: "POST, PUT, DELETE" } });
}
