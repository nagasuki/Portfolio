import { json } from "../_lib/portfolio.js";

export function onRequest() {
  return json({ error: "Method not allowed" }, { status: 405 });
}
