/* calli-dami : page coach de Thibaut */
"use strict";
const URL_COACH = CONFIG.analyseUrl.replace("analyse-posture", "coach");
const KEY = "calldam.coach";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let code = localStorage.getItem(KEY) || "";

async function call(body) {
  const res = await fetch(URL_COACH, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${CONFIG.analyseKey}`, apikey: CONFIG.analyseKey },
    body: JSON.stringify({ ...body, code }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
  return data;
}

const SLOTS = [{ id: "start", title: "Noël (ouverture du cadeau)" }, ...STAGES.map((s, i) => ({ id: s.id, title: `Palier ${i + 1} validé · ${s.title}` }))];
const KINDS = {
  seance: "Séance", test: "Test", express: "Séance express", repos: "Repos actif", badge: "Badge", photo: "Photo",
  vacances_on: "Mode vacances activé", vacances_off: "Fin des vacances", cadeau: "Cadeau", compte_a_rebours: "A regardé le compte à rebours", materiel: "Matériel", message_lu: "Message lu", record: "Record",
};
const fmt = (d) => new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const extra = (p) => `${p.reps_total ? ` · ${p.reps_total} rép.${p.reps_verified ? ` (${p.reps_verified} vérifiées)` : ""}` : ""}${p.posture != null ? ` · posture ${p.posture} %` : ""}`;
function describe(e) {
  const p = e.payload || {};
  switch (e.kind) {
    case "test": return `Test ${p.passed ? "réussi" : "pas encore"}${p.results ? " · " + Object.entries(p.results).map(([k, v]) => `${EXERCISES[k] ? EXERCISES[k].name : k} ${v} s`).join(", ") : ""}${p.certified ? " · vérifié caméra" : ""}${extra(p)}`;
    case "seance": return `Séance ${p.type || ""}${p.feeling ? " · ressenti " + ({ easy: "facile", ok: "correct", hard: "dur" }[p.feeling] || p.feeling) : ""}${extra(p)}`;
    case "express": return `Séance express${extra(p)}`;
    case "badge": return `Badge : ${(p.ids || []).map((id) => (BADGES.find((b) => b.id === id) || {}).name || id).join(", ")}`;
    case "photo": return `Photo ${p.milestone} · ${p.passed ? "validée" : p.verdict || "à revoir"}`;
    case "cadeau": return `Cadeau : étape ${p.step}${p.n ? ` (${p.n} pompes)` : ""}`;
    case "materiel": return `Matériel ${p.k === "par" ? "parallettes" : "barre"} : ${p.ok ? (p.trust ? "validé sur parole" : "validé par Claude") : "non reconnu"}`;
    case "message_lu": return /^w\d+$/.test(p.id) ? "A lu le mot du coach" : `A lu ton message « ${p.id} »`;
    case "record": return `Record : ${p.name || p.ex} ${p.value} s`;
    default: return KINDS[e.kind] || e.kind;
  }
}

async function load() {
  const data = await call({ action: "admin_get" });
  $("#login").hidden = true;
  $("#app").hidden = false;
  const events = data.events || [];
  const snap = (events.find((e) => e.payload && e.payload.snap) || {}).payload?.snap;
  const week = new Date(Date.now() - 7 * 864e5).toISOString();
  const lastWeek = events.filter((e) => e.created_at >= week && ["seance", "test", "express", "repos"].includes(e.kind)).length;
  const st = snap ? STAGES[Math.min(snap.stage, STAGES.length - 1)] : null;
  $("#stats").innerHTML = [
    [st ? `${snap.stage + 1}/${STAGES.length}` : "–", st ? st.title : "palier"],
    [snap ? snap.streak : "–", "jours de série"],
    [snap ? snap.sessions : "–", "séances au total"],
    [lastWeek, "séances sur 7 jours"],
    [snap ? snap.badges : "–", "badges"],
    [snap && snap.reps_total ? snap.reps_total : "–", snap && snap.reps_total ? `répétitions · ${Math.round(((snap.reps_verified || 0) / snap.reps_total) * 100)} % vérifiées` : "répétitions"],
    [snap && snap.posture_avg != null ? snap.posture_avg + " %" : "–", "posture (7 dernières)"],
  ].map(([b, s]) => `<div class="stat"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join("");
  $("#last").textContent = events.length ? `Dernière activité : ${fmt(events[0].created_at)} · ${describe(events[0])}` : "Aucune activité pour l'instant.";

  const byId = Object.fromEntries((data.messages || []).map((m) => [m.stage_id, m.body]));
  $("#msgs").innerHTML = SLOTS.map((s) => `<div class="msg"><label for="m-${s.id}">${esc(s.title)}</label>
    <textarea id="m-${s.id}" maxlength="4000" placeholder="Rien pour l'instant">${esc(byId[s.id] || "")}</textarea>
    <div class="row"><button data-save="${s.id}">Enregistrer</button><span class="saved" id="ok-${s.id}"></span></div></div>`).join("");
  document.querySelectorAll("[data-save]").forEach((b) => (b.onclick = async () => {
    const id = b.dataset.save;
    const out = $("#ok-" + id);
    out.textContent = "…";
    try { await call({ action: "admin_set", stage_id: id, body: $("#m-" + id).value.trim() }); out.textContent = "Enregistré"; }
    catch (e) { out.textContent = e.message; }
  }));

  const wk = data.weekly || [];
  $("#weekly").innerHTML = wk.length
    ? wk.map((w) => `<div class="ev"><time>${fmt(w.created_at)}</time><span>${esc(w.body)}</span></div>`).join("")
    : `<p class="muted small">Le premier arrivera après une semaine d'entraînement.</p>`;
  $("#events").innerHTML = events.length
    ? events.slice(0, 120).map((e) => `<div class="ev"><time>${fmt(e.created_at)}</time><span>${esc(describe(e))}</span></div>`).join("")
    : `<p class="muted small">Rien pour l'instant.</p>`;
}

const TRIES = [
  ["sim", "Simulation jour après jour", "avance le temps, séances et tests auto"],
  ["son", "Monte le son", "écran d'entrée"], ["countdown", "Compte à rebours", "avant le 25 à minuit"], ["gift", "Cadeau complet", "rubans, papier, pompes, ouverture"], ["paper", "Papier à déchirer", ""], ["pushups", "5 pompes", "le nez sur l'écran"],
  ["open", "Ouverture de la boîte", ""], ["equip", "Photo du matériel", "vérifiée par Claude"], ["noel", "Joyeux Noël", "message et principe"],
  ["session", "Séance guidée", "chrono, voix, sons"], ["reps", "Répétitions comptées", "caméra ou nez"], ["express", "Séance express", "2 minutes"], ["test", "Test de palier", "chrono, certifié si caméra"],
  ["tilt", "Capteur jambes", "L-sit, téléphone sur les cuisses"], ["cam", "Caméra posture", "corrections à la voix"], ["photo", "Analyse photo", "Claude juge la posture"],
  ["badges", "Badges", "gains et galerie"], ["letter", "Messages", "Noël et mot du coach"], ["gallery", "Galerie photos", ""],
  ["vacation", "Mode vacances", ""], ["voice", "Sons et voix", "réglages"],
];
$("#tries").innerHTML = TRIES.map(([k, t, d]) => `<a href="./?sandbox&${k === "sim" ? "sim" : "try=" + k}" target="_blank" rel="noopener"><b>Essayer</b>${esc(t)}${d ? `<br><span class="small muted">${esc(d)}</span>` : ""}</a>`).join("");

$("#go").onclick = async () => {
  code = $("#code").value.trim();
  $("#login-err").textContent = "";
  try { await load(); localStorage.setItem(KEY, code); }
  catch (e) { $("#login-err").textContent = e.message; }
};
$("#code").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#go").click(); });
$("#clear").onclick = async () => {
  if (!confirm("Vider tout le journal ?")) return;
  await call({ action: "admin_clear_events" });
  load();
};
$("#logout").onclick = () => { localStorage.removeItem(KEY); location.reload(); };
if (code) load().catch(() => { $("#login").hidden = false; });
