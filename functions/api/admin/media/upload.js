import { buildAssetUrl, json } from "../../_lib/portfolio.js";
import { requireAdmin } from "../../_lib/auth.js";

export async function onRequestPost(context) {
  const denied = await requireAdmin(context.request, context.env);
  if (denied) return denied;

  let formData;
  try {
    formData = await context.request.formData();
  } catch {
    return json({ error: "Invalid upload form data" }, { status: 400 });
  }

  const file = formData.get("file");
  const key = String(formData.get("key") || "").trim();
  if (!(file instanceof File) || !key) {
    return json({ error: "Both file and key are required" }, { status: 400 });
  }

  await context.env.MEDIA.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type || "application/octet-stream" }
  });

  return json({
    ok: true,
    key,
    url: buildAssetUrl(context.env.ASSET_BASE_URL || "", key)
  });
}

export function onRequest() {
  return json({ error: "Method not allowed" }, { status: 405, headers: { allow: "POST" } });
}
