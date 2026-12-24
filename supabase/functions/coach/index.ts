// Lien entre Damien et Thibaut : messages cachés par palier et suivi des progrès.
// Secrets requis : COACH_CODE (page coach), ANTHROPIC_API_KEY (mot du coach hebdomadaire). Home Assistant : jeton en lecture seule (table ha_tokens).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import Anthropic from "npm:@anthropic-ai/sdk";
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
const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
const WEEK = 7 * 24 * 3600 * 1000;
const SESSION_KINDS = ["seance", "test", "express", "repos"];
// Ouverture du cadeau : avant cette heure (24 déc. 23 h 30 à Paris), tout ce qui est dans le journal vient des essais de Thibaut
const UNLOCK = "2026-12-24T22:30:00.000Z";
const parisDay = (d: Date) => d.toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });

type Ev = { id?: number; created_at: string; kind: string; payload: Record<string, any> };

// Mot du coach : rédigé par Claude une fois par semaine à partir des 7 derniers jours
async function ensureWeekly() {
  const { data: last } = await db.from("coach_weekly").select("id, created_at, body").order("created_at", { ascending: false }).limit(1);
  const prev = last?.[0];
  if (prev && Date.now() - new Date(prev.created_at).getTime() < WEEK) return prev;
  const since = new Date(Math.max(Date.now() - WEEK, Date.parse(UNLOCK))).toISOString();
  const { data: evs } = await db.from("progress_events").select("created_at, kind, payload").gte("created_at", since).order("created_at");
  const events = (evs ?? []) as Ev[];
  if (!events.some((e) => SESSION_KINDS.includes(e.kind))) return prev ?? null;
  // Pas de premier message avant une semaine d'utilisation
  if (!prev) {
    const { data: first } = await db.from("progress_events").select("created_at").gte("created_at", UNLOCK).order("created_at").limit(1);
    if (!first?.[0] || Date.now() - new Date(first[0].created_at).getTime() < WEEK - 12 * 3600 * 1000) return null;
  }
  const lines = events.filter((e) => e.kind !== "cadeau" && e.kind !== "message_lu").slice(-80)
    .map((e) => `${e.created_at.slice(0, 10)} ${e.kind} ${JSON.stringify({ ...e.payload, snap: undefined })}`);
  const snap = [...events].reverse().find((e) => e.payload?.snap)?.payload.snap ?? {};
  const prompt = `Tu es le coach de Damien dans calli-dami, une appli de callisthénie (programme quotidien de 5 minutes sur parallettes : L-sit, puis tuck planche, puis full planche).
Voici son journal des 7 derniers jours (une ligne par événement : date, type, détails) :
${lines.join("\n")}
État actuel : ${JSON.stringify(snap)}

Écris le « mot du coach » de la semaine : 3 à 4 phrases en français, en tutoyant, chaleureuses et concrètes. Appuie-toi sur ses vrais chiffres (régularité, tests, records, ressentis, répétitions comptées, pourcentage de bonne posture vu par la caméra) et termine par un objectif simple pour la semaine qui vient. Si la semaine a été creuse, encourage sans culpabiliser.
Le texte sera aussi lu à voix haute : pas d'émoji, pas de liste, pas de mise en forme, pas de signature.`;
  try {
    const res = await anthropic.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 2000,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: prompt }],
    });
    if (res.stop_reason === "refusal") return prev ?? null;
    const body = res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("").trim();
    if (!body) return prev ?? null;
    const { data } = await db.from("coach_weekly").insert({ body: body.slice(0, 2000) }).select("id, created_at, body").single();
    return data ?? prev ?? null;
  } catch (e) {
    console.error(e);
    return prev ?? null;
  }
}

function describe(e: Ev) {
  const p = e.payload ?? {};
  if (e.kind === "test" && p.passed) return `Damien a validé le palier ${p.stage_num ?? ""}, ${p.stage_title ?? ""}. Bravo !`;
  if (e.kind === "badge") return `Damien a gagné ${(p.names ?? p.ids ?? []).length > 1 ? "les badges" : "le badge"} ${(p.names ?? p.ids ?? []).join(", ")}.`;
  if (e.kind === "record") return `Nouveau record pour Damien : ${p.name ?? p.ex}, ${p.value} secondes.`;
  return "";
}

// État résumé pour Home Assistant
async function status() {
  const { data } = await db.from("progress_events").select("id, created_at, kind, payload").gte("created_at", UNLOCK).order("created_at", { ascending: false }).limit(300);
  const evs = (data ?? []) as Ev[];
  // Cadeau ouvert : la boîte s'est ouverte (ou une séance a déjà eu lieu) après le 25 décembre 0 h
  const OPENED_STEPS = ["open", "equip", "intro", "fini"];
  const giftOpened = evs.some((e) => SESSION_KINDS.includes(e.kind) || (e.kind === "cadeau" && OPENED_STEPS.includes(String(e.payload?.step ?? ""))));
  const snap = evs.find((e) => e.payload?.snap)?.payload.snap ?? {};
  const lastSession = evs.find((e) => SESSION_KINDS.includes(e.kind));
  const now = new Date();
  const today = parisDay(now);
  const hl = evs.find((e) => (e.kind === "test" && e.payload?.passed) || e.kind === "badge" || e.kind === "record");
  const weekly = await ensureWeekly();
  const since = new Date(Date.now() - WEEK).toISOString();
  return {
    unlocked: Date.now() >= Date.parse(UNLOCK),
    gift_opened: giftOpened,
    stage_num: (snap.stage ?? 0) + 1,
    stage_title: snap.stage_title ?? "",
    week: (snap.week ?? 0) + 1,
    streak: snap.streak ?? 0,
    sessions: snap.sessions ?? 0,
    sessions_7d: evs.filter((e) => e.created_at >= since && SESSION_KINDS.includes(e.kind)).length,
    badges: snap.badges ?? 0,
    reps_total: snap.reps_total ?? 0,
    reps_verified_pct: snap.reps_total ? Math.round(((snap.reps_verified ?? 0) / snap.reps_total) * 100) : 0,
    posture_pct: snap.posture_avg ?? null,
    vacation: !!snap.vacation,
    next_session: snap.next ?? "",
    done_today: !!lastSession && parisDay(new Date(lastSession.created_at)) === today,
    last_session_at: lastSession?.created_at ?? null,
    days_since_session: lastSession ? Math.floor((now.getTime() - new Date(lastSession.created_at).getTime()) / 864e5) : null,
    highlight_id: hl?.id ?? 0,
    highlight_text: hl ? describe(hl) : "",
    weekly_id: weekly?.id ?? 0,
    weekly_text: weekly?.body ?? "",
  };
}

// Code Home Assistant : lecture du suivi seulement (empreinte SHA-256 dans la table ha_tokens)
async function haToken(a: string) {
  if (typeof a !== "string" || a.length < 20 || a.length > 200) return false;
  const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(a)))).map((b) => b.toString(16).padStart(2, "0")).join("");
  const { data } = await db.from("ha_tokens").select("id").eq("token_hash", h).limit(1);
  return !!data?.length;
}

// Code coach : 5 essais faux en 15 minutes bloquent la vérification pendant 15 minutes
const LOCK_MS = 15 * 60 * 1000;
async function codeLocked() {
  const since = new Date(Date.now() - LOCK_MS).toISOString();
  const { count } = await db.from("coach_attempts").select("id", { count: "exact", head: true }).eq("ok", false).eq("kind", "coach").gte("created_at", since);
  return (count ?? 0) >= 5;
}

// Ouverture du cadeau : libérée par Thibaut depuis sa page coach, puis mot magique (seule son empreinte est gardée)
const normWord = (w: string) => w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
async function sha(w: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("calli-dami:" + w)))).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function giftSettings() {
  const { data } = await db.from("gift_settings").select("released, released_at, magic_hash").eq("id", 1).single();
  return data ?? { released: false, released_at: null, magic_hash: null };
}
async function checkCode(a: string): Promise<"ok" | "bad" | "locked"> {
  if (await codeLocked()) return "locked";
  const ok = sameCode(a);
  if (!ok) await db.from("coach_attempts").insert({ ok: false });
  return ok ? "ok" : "bad";
}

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
  if (action === "time") return json({ now: Date.now() });
  if (action === "gift") {
    const g = await giftSettings();
    return json({ now: Date.now(), released: !!g.released, magic: !!g.magic_hash });
  }
  if (action === "magic") {
    const since = new Date(Date.now() - LOCK_MS).toISOString();
    const { count } = await db.from("coach_attempts").select("id", { count: "exact", head: true }).eq("ok", false).eq("kind", "magic").gte("created_at", since);
    if ((count ?? 0) >= 10) return json({ ok: false, error: "Trop d'essais : attends un peu" }, 429);
    const g = await giftSettings();
    if (!g.released) return json({ ok: false, error: "Pas encore" }, 403);
    if (!g.magic_hash) return json({ ok: true });
    const ok = (await sha(normWord(String(body.word ?? "").slice(0, 60)))) === g.magic_hash;
    if (!ok) await db.from("coach_attempts").insert({ ok: false, kind: "magic" });
    return json({ ok });
  }
  if (action === "unlock") {
    let stages = (Array.isArray(body.stages) ? body.stages : []).map(String).filter((s) => STAGE_RE.test(s)).slice(0, 20);
    // Un message n'est livré que pour un palier dont le test réussi a été enregistré (ou en mode essai, avec le code coach)
    const trial = typeof body.code === "string" && body.code && (await checkCode(body.code)) === "ok";
    if (!trial && stages.length) {
      const { data: ok } = await db.from("stage_unlocks").select("stage_id").in("stage_id", stages);
      const set = new Set((ok ?? []).map((r) => r.stage_id));
      stages = stages.filter((s) => set.has(s));
    }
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
    // Test de palier réussi : le message de Thibaut est mérité, même si le journal est vidé plus tard
    const p = payload as Record<string, unknown>;
    if (kind === "test" && p.passed === true && typeof p.stage_id === "string" && STAGE_RE.test(p.stage_id) && Date.now() >= Date.parse(UNLOCK)) {
      await db.from("stage_unlocks").upsert({ stage_id: p.stage_id }, { onConflict: "stage_id", ignoreDuplicates: true });
    }
    return json({ ok: true });
  }

  if (action === "weekly") {
    const w = await ensureWeekly();
    return json(w ? { id: w.id, body: w.body, created_at: w.created_at } : {});
  }

  // --- Home Assistant : son jeton ne sert qu'à lire le suivi (jamais bloqué) ---
  if (action === "status" && (await haToken(String(body.code ?? "")))) return json(await status());

  // --- Côté Thibaut (page coach, mode essai) ---
  const c = await checkCode(String(body.code ?? ""));
  if (c === "locked") return json({ error: "Trop d'essais : réessaie dans 15 minutes" }, 429);
  if (c === "bad") return json({ error: "Code incorrect" }, 401);
  if (action === "check") return json({ ok: true });
  if (action === "status") return json(await status());
  if (action === "admin_gift") {
    const g = await giftSettings();
    return json({ released: !!g.released, released_at: g.released_at, magic: !!g.magic_hash });
  }
  if (action === "admin_gift_set") {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.released === "boolean") { patch.released = body.released; patch.released_at = body.released ? new Date().toISOString() : null; }
    if (typeof body.word === "string") { const w = normWord(body.word.slice(0, 60)); patch.magic_hash = w ? await sha(w) : null; }
    const { error } = await db.from("gift_settings").update(patch).eq("id", 1);
    if (error) return json({ error: "Enregistrement impossible" }, 500);
    const g = await giftSettings();
    return json({ released: !!g.released, released_at: g.released_at, magic: !!g.magic_hash });
  }
  if (action === "admin_get") {
    const [m, e, w] = await Promise.all([
      db.from("coach_messages").select("stage_id, body, updated_at"),
      db.from("progress_events").select("created_at, kind, payload").order("created_at", { ascending: false }).limit(300),
      db.from("coach_weekly").select("created_at, body").order("created_at", { ascending: false }).limit(8),
    ]);
    return json({ messages: m.data ?? [], events: e.data ?? [], weekly: w.data ?? [] });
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
    await db.from("coach_weekly").delete().gte("id", 0);
    return json({ ok: true });
  }
  return json({ error: "Action inconnue" }, 400);
});
