// Lien entre Damien et Thibaut : messages cachés par palier et suivi des progrès.
// Secret requis : COACH_CODE (code d'accès de la page coach).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CODE = Deno.env.get("COACH_CODE") ?? "";
const STAGE_RE = /^[a-zA-Z0-9_]{1,20}$/;

function sameCode(a: string) {
  if (!CODE || typeof a !== "string" || a.length !== CODE.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ CODE.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Requête invalide" }, 400); }
  const action = String(body.action ?? "");

  // --- Côté Damien ---
  if (action === "teasers") {
    const { data } = await db.from("coach_messages").select("stage_id").neq("body", "");
    return json({ stages: (data ?? []).map((r) => r.stage_id) });
  }
  if (action === "unlock") {
    const stages = (Array.isArray(body.stages) ? body.stages : []).map(String).filter((s) => STAGE_RE.test(s)).slice(0, 20);
    if (!stages.length) return json({ messages: [] });
    const { data } = await db.from("coach_messages").select("stage_id, body, updated_at").in("stage_id", stages).neq("body", "");
    return json({ messages: data ?? [] });
  }
  if (action === "event") {
    const kind = String(body.kind ?? "").slice(0, 30);
    const payload = body.data ?? {};
    if (!kind || JSON.stringify(payload).length > 2000) return json({ error: "Événement invalide" }, 400);
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count } = await db.from("progress_events").select("id", { count: "exact", head: true }).gte("created_at", since);
    if ((count ?? 0) > 300) return json({ ok: false }, 429);
    await db.from("progress_events").insert({ kind, payload });
    return json({ ok: true });
  }

  // --- Côté Thibaut (page coach) ---
  if (!sameCode(String(body.code ?? ""))) return json({ error: "Code incorrect" }, 401);
  if (action === "admin_get") {
    const [m, e] = await Promise.all([
      db.from("coach_messages").select("stage_id, body, updated_at"),
      db.from("progress_events").select("created_at, kind, payload").order("created_at", { ascending: false }).limit(300),
    ]);
    return json({ messages: m.data ?? [], events: e.data ?? [] });
  }
  if (action === "admin_set") {
    const stage = String(body.stage_id ?? "");
    if (!STAGE_RE.test(stage)) return json({ error: "Palier invalide" }, 400);
    const text = String(body.body ?? "").slice(0, 4000);
    const { error } = await db.from("coach_messages").upsert({ stage_id: stage, body: text, updated_at: new Date().toISOString() });
    return error ? json({ error: "Enregistrement impossible" }, 500) : json({ ok: true });
  }
  if (action === "admin_clear_events") {
    await db.from("progress_events").delete().gte("id", 0);
    return json({ ok: true });
  }
  return json({ error: "Action inconnue" }, 400);
});
