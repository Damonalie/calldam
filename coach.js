/* calli-dami : page coach de Thibaut */
"use strict";
const URL_COACH = CONFIG.analyseUrl.replace("analyse-posture", "coach");
const KEY = "calldam.coach";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Code gardé seulement le temps de l'onglet (allers-retours Coach, Tests, Simulation), jamais d'une visite à l'autre
try { localStorage.removeItem(KEY); } catch {}
let code = sessionStorage.getItem(KEY) || "";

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

const SLOTS = [...STAGES.map((s, i) => ({ id: s.id, title: `Palier ${i + 1} validé · ${s.title}` }))];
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
    case "cadeau": return `Cadeau : étape ${p.step}${p.k ? ` (${p.k})` : ""}${p.n ? ` (${p.n} pompes)` : ""}`;
    case "materiel": return `Matériel ${p.k === "par" ? "parallettes" : "barre"} : ${p.ok ? (p.trust ? "validé sur parole" : "validé par Claude") : "non reconnu"}`;
    case "message_lu": return /^w\d+$/.test(p.id) ? "A lu le mot du coach" : `A lu ton message « ${p.id} »`;
    case "record": return `Record : ${p.name || p.ex} ${p.value} s`;
    default: return KINDS[e.kind] || e.kind;
  }
}

let EVENTS = [], shown = 10;
function renderEvents() {
  $("#events").innerHTML = EVENTS.length
    ? EVENTS.slice(0, shown).map((e) => `<div class="ev"><time>${fmt(e.created_at)}</time><span>${esc(describe(e))}</span></div>`).join("")
    : `<p class="muted small">Rien pour l'instant.</p>`;
  $("#more").hidden = EVENTS.length <= shown;
}
// Ouverture du cadeau : libérer, reverrouiller, mot magique
function drawGiftCtl(g) {
  $("#gc-state").innerHTML = g.released
    ? `<b style="color:#7ee2a8">Libéré</b>${g.released_at ? ` le ${esc(fmt(g.released_at))}` : ""} : Damien peut ouvrir son cadeau.`
    : `<b style="color:#ffd54a">Verrouillé</b> : après minuit, Damien attend que tu le libères.`;
  $("#gc-release").textContent = g.released ? "Reverrouiller" : "Libérer le cadeau";
  $("#gc-release").className = g.released ? "ghost" : "";
  $("#gc-release").dataset.r = g.released ? "1" : "";
  $("#gc-word").textContent = g.magic ? "défini" : "aucun (le cadeau s'ouvrira sans mot)";
  $("#gc-clear").hidden = !g.magic;
}
async function giftSet(patch, btn) {
  $("#gc-err").textContent = "";
  btn.disabled = true;
  try { drawGiftCtl(await call({ action: "admin_gift_set", ...patch })); return true; }
  catch (e) { $("#gc-err").textContent = e.message; return false; }
  finally { btn.disabled = false; }
}
function bindGiftCtl() {
  const rel = $("#gc-release");
  let armed = 0;
  rel.onclick = () => {
    if (rel.dataset.r) { if (Date.now() - armed > 4000) { armed = Date.now(); rel.textContent = "Touche encore pour reverrouiller"; return; } }
    armed = 0;
    giftSet({ released: !rel.dataset.r }, rel);
  };
  $("#gc-save").onclick = async () => {
    const w = $("#gc-input").value.trim();
    if (!w) { $("#gc-input").focus(); return; }
    if (await giftSet({ word: w }, $("#gc-save"))) $("#gc-input").value = "";
  };
  $("#gc-clear").onclick = () => giftSet({ word: "" }, $("#gc-clear"));
}
bindGiftCtl();

async function load() {
  const data = await call({ action: "admin_get" });
  $("#login").hidden = true;
  $("#app").hidden = false;
  call({ action: "admin_gift" }).then(drawGiftCtl).catch(() => { $("#gc-state").textContent = "État indisponible."; });
  const events = (EVENTS = data.events || []);
  const snap = (events.find((e) => e.payload && e.payload.snap) || {}).payload?.snap;
  const week = new Date(Date.now() - 7 * 864e5).toISOString();
  const lastWeek = events.filter((e) => e.created_at >= week && ["seance", "test", "express", "repos"].includes(e.kind)).length;
  const st = snap ? STAGES[Math.min(snap.stage, STAGES.length - 1)] : null;
  const tile = ([b, s]) => `<div class="stat"><b>${esc(b)}</b><span>${esc(s)}</span></div>`;
  $("#stats").innerHTML = [
    [st ? `${snap.stage + 1}/${STAGES.length}` : "–", st ? st.title : "palier"],
    [snap ? snap.streak : "–", "jours de série"],
    [lastWeek, "séances sur 7 jours"],
    [snap && snap.posture_avg != null ? snap.posture_avg + " %" : "–", "posture (7 dernières)"],
  ].map(tile).join("");
  $("#stats2").innerHTML = [
    [snap ? snap.sessions : "–", "séances au total"],
    [snap ? snap.badges : "–", "badges"],
    [snap && snap.reps_total ? snap.reps_total : "–", "répétitions"],
    [snap && snap.reps_total ? Math.round(((snap.reps_verified || 0) / snap.reps_total) * 100) + " %" : "–", "répétitions vérifiées"],
    [snap ? (snap.vacation ? "oui" : "non") : "–", "en vacances"],
    [snap && snap.next ? snap.next : "–", "prochaine séance"],
  ].map(tile).join("");
  $("#last").textContent = events.length ? `Dernière activité : ${fmt(events[0].created_at)} · ${describe(events[0])}` : "Aucune activité pour l'instant.";

  const byId = Object.fromEntries((data.messages || []).map((m) => [m.stage_id, m.body]));
  $("#msgs").innerHTML = SLOTS.map((s) => `<details><summary>${esc(s.title)}<span class="st-tag ${byId[s.id] ? "on" : ""}" id="tag-${s.id}">${byId[s.id] ? "écrit" : "vide"}</span></summary>
    <textarea id="m-${s.id}" maxlength="4000" placeholder="Rien pour l'instant">${esc(byId[s.id] || "")}</textarea>
    <div class="row"><button data-save="${s.id}">Enregistrer</button><span class="saved" id="ok-${s.id}"></span></div></details>`).join("");
  document.querySelectorAll("[data-save]").forEach((b) => (b.onclick = async () => {
    const id = b.dataset.save;
    const out = $("#ok-" + id);
    out.textContent = "…";
    try {
      const body = $("#m-" + id).value.trim();
      await call({ action: "admin_set", stage_id: id, body });
      out.textContent = "Enregistré";
      const tag = $("#tag-" + id); tag.textContent = body ? "écrit" : "vide"; tag.classList.toggle("on", !!body);
    } catch (e) { out.textContent = e.message; }
  }));

  const wk = data.weekly || [];
  $("#weekly").innerHTML = wk.length
    ? wk.map((w) => `<div class="ev"><time>${fmt(w.created_at)}</time><span>${esc(w.body)}</span></div>`).join("")
    : `<p class="muted small">Le premier arrivera après une semaine d'entraînement.</p>`;
  renderEvents();
}
$("#more").onclick = () => { shown += 30; renderEvents(); };

const TRIES = [
  ["sim", "Simulation jour après jour", "avance le temps, séances et tests auto"],
  ["son", "Monte le son", "écran d'entrée"], ["countdown", "Compte à rebours", "avant le 25 à minuit"], ["gift", "Cadeau complet", "rubans, papier, cadenas, pompes, ouverture"], ["attente", "Attente après minuit", "tant que tu n'as pas libéré le cadeau"], ["magique", "Mot magique", "tout mot est accepté en essai"], ["paper", "Papier à déchirer", ""], ["lock", "Le cadenas", "4 énigmes : Mochi, le BG, l'envers, le papier"], ["pushups", "5 pompes", "le nez sur l'écran"],
  ["open", "Ouverture de la boîte", ""], ["equip", "Photo du matériel", "vérifiée par Claude"], ["noel", "Joyeux Noël", "les 9 messages"],
  ["session", "Séance guidée", "chrono, voix, sons"], ["reps", "Répétitions comptées", "caméra ou nez"], ["express", "Séance express", "2 minutes"], ["test", "Test de palier", "chrono, certifié si caméra"],
  ["tilt", "Capteur jambes", "L-sit, téléphone sur les cuisses"], ["cam", "Caméra posture", "corrections à la voix"], ["photo", "Analyse photo", "Claude juge la posture"],
  ["badges", "Badges", "gains et galerie"], ["letter", "Messages", "Noël et mot du coach"], ["gallery", "Galerie photos", ""],
  ["sons", "Tous les sons", "le code sonore de l'appli"], ["vacation", "Mode vacances", ""], ["voice", "Sons et voix", "réglages"],
];
const GROUPS = [
  ["Le cadeau", ["son", "countdown", "attente", "magique", "gift", "paper", "lock", "pushups", "open", "equip", "noel"]],
  ["Les séances", ["session", "reps", "express", "test"]],
  ["Caméra et capteurs", ["cam", "tilt", "photo"]],
  ["Le reste de l'appli", ["sons", "badges", "letter", "gallery", "vacation", "voice"]],
];
const TRY = Object.fromEntries(TRIES.map((t) => [t[0], t]));
$("#tries").innerHTML = GROUPS.map(([g, ks]) => `<details class="card group"><summary>${esc(g)}<span class="count">${ks.length}</span></summary><div class="tries">${ks.map((k) => {
  const [, t, d] = TRY[k];
  return `<a href="./?sandbox&try=${k}"><b>${esc(t)}</b>${d ? `<span class="small muted">${esc(d)}</span>` : ""}</a>`;
}).join("")}</div></details>`).join("");

// Onglets (l'ancre permet d'y revenir depuis la barre du mode essai)
function showTab() {
  const t = (location.hash || "#suivi").slice(1);
  const ok = ["suivi", "messages", "tests", "journal"].includes(t) ? t : "suivi";
  document.querySelectorAll(".pane").forEach((p) => (p.hidden = p.id !== "p-" + ok));
  document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("on", a.dataset.t === ok));
}
window.addEventListener("hashchange", showTab);
showTab();

$("#go").onclick = async () => {
  code = $("#code").value.trim();
  $("#login-err").textContent = "";
  try { await load(); sessionStorage.setItem(KEY, code); goNext(); }
  catch (e) { $("#login-err").textContent = e.message; }
};
$("#code").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#go").click(); });
$("#clear").onclick = async () => {
  if (!confirm("Vider tout le journal ?")) return;
  await call({ action: "admin_clear_events" });
  load();
};
$("#logout").onclick = () => { sessionStorage.removeItem(KEY); location.reload(); };
// Retour vers les Tests ou la simulation demandés avant la saisie du code
function goNext() {
  const n = new URLSearchParams(location.search).get("next");
  if (n && /^\.\/\?[\w&=%.-]*(#[\w-]*)?$/.test(n)) location.replace(n);
}
if (code) load().then(goNext).catch(() => { sessionStorage.removeItem(KEY); code = ""; $("#login").hidden = false; });
