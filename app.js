"use strict";

/* ============================================================
   État et stockage
   ============================================================ */

const SANDBOX = new URLSearchParams(location.search).has("sandbox"); // mode essai (page coach) : données séparées
// Simulation jour après jour (mode essai) : profil séparé et horloge décalée
const SIM = SANDBOX && new URLSearchParams(location.search).has("sim");
if (SIM) {
  const RealDate = Date;
  window.__simOff = +localStorage.getItem("calldam.sim.offset") || 0;
  window.Date = class extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + window.__simOff); }
    static now() { return RealDate.now() + window.__simOff; }
  };
}
// Mode essai, simulation, tests et ouverture anticipée : réservés à Thibaut, code coach vérifié par le serveur.
// La page reste masquée tant que le serveur n'a pas confirmé le code de la session.
const GATED = (() => { const q = new URLSearchParams(location.search); return SANDBOX || ["try", "gift", "skipgift"].some((k) => q.has(k)); })();
if (GATED) {
  document.documentElement.classList.add("gate");
  const back = () => location.replace("coach.html?next=" + encodeURIComponent("./" + location.search + location.hash));
  const code = sessionStorage.getItem("calldam.coach");
  if (!code) { back(); throw new Error("Code coach requis"); }
  fetch((CONFIG.analyseUrl || "").replace("analyse-posture", "coach"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${CONFIG.analyseKey}`, apikey: CONFIG.analyseKey },
    body: JSON.stringify({ action: "check", code }),
  }).then((r) => r.json().then((d) => ({ ok: r.ok && d.ok })))
    .then(({ ok }) => { if (ok) document.documentElement.classList.remove("gate"); else { sessionStorage.removeItem("calldam.coach"); back(); } })
    .catch(() => back());
}
const STORE_KEY = SIM ? "calldam.sim" : SANDBOX ? "calldam.sandbox" : "calldam.v2";
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function defaultState() {
  return {
    startedAt: null,
    pos: { stage: 0, week: 0, day: 1 }, // position dans le programme
    earlyTest: false,                   // test anticipé demandé
    stagePassed: {},                    // palier -> date de validation
    history: [],                        // séances faites
    activity: {},                       // "AAAA-MM-JJ" -> true
    vacation: [],                       // périodes de pause : { from, to }
    equip: { par: true, bar: true },    // matériel disponible
    records: {},
    badges: {},
    photos: {},
    early: 0,
    settings: { sound: true, voice: true, sensor: "off" },
    gift: { step: "ribbons", equip: {} }, // déballage au premier lancement
    msgs: {},                           // messages de Thibaut débloqués : id -> { body, read }
    teasers: [],                        // paliers qui cachent un message
  };
}

// Le code coach n'est jamais retenu d'une visite à l'autre : seulement le temps de l'onglet
try { localStorage.removeItem("calldam.coach"); } catch {}
let state = load();
// Ancien message de Noël personnalisable : remplacé par les 9 messages du cadeau
if (state.msgs && state.msgs.start) delete state.msgs.start;

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return defaultState();
    return Object.assign(defaultState(), JSON.parse(raw));
  } catch {
    return defaultState();
  }
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch { toast("Impossible d'enregistrer la progression sur ce téléphone."); }
}

const pad = (n) => String(n).padStart(2, "0");
const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dateKey();
const fmtDate = (k) => { const [, m, d] = k.split("-"); return `${+d}/${+m}`; };

/* ---------- Vacances et série ---------- */

const onVacation = () => state.vacation.some((v) => !v.to);
const inVacation = (k) => state.vacation.some((v) => k >= v.from && (!v.to || k <= v.to));
function setVacation(on) {
  logEvent(on ? "vacances_on" : "vacances_off");
  if (on && !onVacation()) state.vacation.push({ from: today(), to: null });
  if (!on) state.vacation.forEach((v) => { if (!v.to) v.to = today(); });
  save();
}

// Série : jours consécutifs avec une séance. Les jours de vacances ne cassent pas la série.
function streak() {
  const d = new Date();
  const start = state.startedAt ? state.startedAt.slice(0, 10) : today();
  if (!state.activity[dateKey(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  for (let i = 0; i < 3650; i++) {
    const k = dateKey(d);
    if (k < start) break;
    if (state.activity[k]) n++;
    else if (!inVacation(k)) break;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
function bestStreak() {
  const days = Object.keys(state.activity).sort();
  let best = 0, cur = 0, prev = null;
  for (const k of days) {
    if (prev) {
      const d = new Date(prev); d.setDate(d.getDate() + 1);
      let gapOk = true;
      while (dateKey(d) < k) { if (!inVacation(dateKey(d))) { gapOk = false; break; } d.setDate(d.getDate() + 1); }
      cur = gapOk ? cur + 1 : 1;
    } else cur = 1;
    best = Math.max(best, cur);
    prev = k;
  }
  return Math.max(best, streak());
}

const sessionsDone = () => state.history.filter((h) => !h.extra).length;
const doneToday = () => state.history.some((h) => h.date === today() && !h.extra);
const expressToday = () => state.history.some((h) => h.date === today() && h.kind === "X");
const finished = () => state.pos.stage >= STAGES.length;
const PHASE1_WEEKS = STAGES.filter((s) => s.phase === 1).reduce((a, s) => a + s.plannedWeeks, 0);

/* ============================================================
   Construction des séances
   ============================================================ */

const DAY_LETTERS = { A: "Figure du palier", B: "Barre et gainage", C: "Séance mixte", T: "Test", R: "Repos actif", X: "Séance express" };

function dayType(pos) {
  const st = STAGES[pos.stage];
  if (pos.day === 7) return "R";
  if (pos.day === 6) return pos.week >= st.plannedWeeks - 1 && !state.stagePassed[st.id] ? "T" : "C";
  return pos.day % 2 === 1 ? "A" : "B";
}

function testBlocks(st) {
  return [H("wrist", 1, 45, 0), R("scap", 1, 10, 20), ...st.tests.map((t) => T(t.ex, t.target))];
}

// Adapte une séance au matériel du jour
const NEEDS_PAR = new Set(["lsit", "support", "lean", "pseudo", "frog", "tuckAssist", "tuck", "adv", "oneLeg", "straddleLean", "straddle", "full"]);
function adaptBlocks(blocks) {
  const { par, bar } = state.equip;
  return blocks.map((b) => {
    if (!bar) {
      if (b.ex === "scapPull") return { ...b, ex: "scap", swapped: true };
      if (b.ex === "kneeRaise" || b.ex === "legRaise") return { ...b, ex: "lyingLegRaise", swapped: true };
      if (b.ex === "hang") return { ...b, ex: "hollow", swapped: true };
      if (b.ex === "tuckFL") return { ...b, ex: "superman", value: b.value + 10, swapped: true };
    }
    if (!par && NEEDS_PAR.has(b.ex)) {
      if (b.ex === "lsit") return { ...b, ex: "lsitChairs", swapped: true };
      if (b.ex === "support") return { ...b, ex: "compression", kind: "reps", value: 8, swapped: true };
      return { ...b, floor: true };
    }
    return b;
  });
}
const exName = (b) => EXERCISES[b.ex].name + (b.floor ? " (au sol)" : "");
const exCues = (b) => (b.floor ? ["Au sol : mains tournées vers l'extérieur, ou sur les poings fermés pour ménager les poignets.", ...EXERCISES[b.ex].cues.slice(1)] : EXERCISES[b.ex].cues);

function sessionAt(pos = state.pos, { early = false } = {}) {
  let p = { ...pos };
  let maintenance = false;
  if (p.stage >= STAGES.length) {
    maintenance = true;
    p = { stage: STAGES.length - 1, week: 99, day: pos.day };
  }
  const st = STAGES[p.stage];
  const tmpl = st.weeks[Math.min(p.week, st.weeks.length - 1)];
  const type = early ? "T" : maintenance && p.day === 6 ? "C" : dayType(p);
  const raw = type === "T" ? testBlocks(st) : type === "R" ? REST_DAY : tmpl[type];
  return {
    pos: p, stage: st, stageIndex: p.stage, type, early, maintenance,
    blocks: adaptBlocks(raw),
    consolidation: !maintenance && p.week >= st.plannedWeeks,
    title: type === "T" ? `Test : ${st.title}` : type === "A" ? st.title : DAY_LETTERS[type],
  };
}
const todaySession = () => sessionAt(state.pos, { early: state.earlyTest });

// Séance express : 2 minutes sur la figure du palier en cours
function expressSession() {
  const idx = Math.min(state.pos.stage, STAGES.length - 1);
  const st = STAGES[idx];
  const t = st.tests[0];
  const hold = Math.max(3, Math.round(t.target * 0.5));
  return {
    pos: { ...state.pos }, stage: st, stageIndex: idx, type: "X", early: false, maintenance: false, consolidation: false,
    title: DAY_LETTERS.X,
    blocks: adaptBlocks([H("wrist", 1, 30, 0), H(t.ex, 3, hold, 20)]),
  };
}

function blockSeconds(b) {
  const work = b.kind === "hold" ? b.value : b.kind === "reps" ? b.value * 3 : (b.target || 10) + 5;
  return b.sets * work + (b.sets - 1) * b.rest + 10;
}
const sessionSeconds = (s) => s.blocks.reduce((a, b) => a + blockSeconds(b), 0);
const fmtDur = (s) => `${Math.max(1, Math.round(s / 60))} min`;
const dose = (b) =>
  b.kind === "hold" ? `${b.sets > 1 ? b.sets + " × " : ""}${b.value} s`
  : b.kind === "reps" ? `${b.sets} × ${b.value}`
  : `objectif ${b.target} s`;

/* ============================================================
   Progression adaptative
   ============================================================ */

function sessionsInStage(i = state.pos.stage) {
  return state.history.filter((h) => h.stage === i && !h.extra && h.kind !== "R");
}
function suggestEarlyTest() {
  if (finished() || state.earlyTest) return false;
  const s = todaySession();
  if (s.type === "T" || s.type === "R") return false;
  const hs = sessionsInStage().filter((h) => h.kind === "A" || h.kind === "C");
  if (sessionsInStage().length < 4 || hs.length < 2) return false;
  return hs.slice(-2).every((h) => h.feeling === "easy");
}
const canEarlyTest = () => !finished() && !state.earlyTest && sessionsInStage().length >= 3 && todaySession().type !== "T";

function advance() {
  const p = state.pos;
  p.day++;
  if (p.day > 7) {
    const st = STAGES[p.stage];
    if (state.stagePassed[st.id]) { p.stage++; p.week = 0; }
    else p.week++;
    p.day = 1;
  }
}

/* ---------- Répétitions et posture enregistrées avec chaque séance ---------- */
function recordReps(ex, n, by) {
  if (!RUN || !n) return;
  const r = (RUN.reps = RUN.reps || {});
  const e = (r[ex] = r[ex] || { n: 0 });
  e.n += n;
  e[by] = (e[by] || 0) + n;
}
const repsTotal = (reps) => Object.values(reps || {}).reduce((a, e) => a + e.n, 0);
const repsVerified = (reps) => Object.values(reps || {}).reduce((a, e) => a + (e.cam || 0) + (e.nose || 0), 0);
function repStats() {
  let t = 0, v = 0, cam = 0;
  for (const h of state.history) { t += repsTotal(h.reps); v += repsVerified(h.reps); cam += Object.values(h.reps || {}).reduce((a, e) => a + (e.cam || 0), 0); }
  return { t, v, cam };
}
const postureHist = (n = 14) => state.history.filter((h) => h.posture).slice(-n).map((h) => h.posture.pct);
function postureAvg(n = 7) { const p = postureHist(n); return p.length ? Math.round(p.reduce((a, b) => a + b, 0) / p.length) : null; }

function completeSession(s, { feeling, repeat = false, results = null, certified = false, reps = null, posture = null }) {
  const now = new Date();
  state.activity[today()] = true;
  const extra = s.type === "X" || doneToday();
  const entry = { date: today(), at: now.toISOString(), stage: s.stageIndex, week: s.pos.week, day: s.pos.day, kind: s.type, feeling, extra, early: s.early };
  if (reps && repsTotal(reps)) entry.reps = reps;
  if (posture) entry.posture = posture;
  let outcome = null;

  if (s.type === "X") {
    // compte pour la série, ne fait pas avancer le programme
  } else if (s.type === "T" && results) {
    entry.results = results;
    const passed = s.stage.tests.every((t) => (results[t.ex] || 0) >= t.target);
    outcome = passed ? "passed" : "failed";
    entry.passed = passed;
    if (certified) entry.certified = true;
    if (passed) state.stagePassed[s.stage.id] = today();
    if (!s.maintenance) {
      if (s.early) {
        state.earlyTest = false;
        if (passed) state.pos = { stage: s.stageIndex + 1, week: 0, day: 1 };
      } else {
        advance();
      }
    }
  } else if (!repeat && !extra) {
    if (s.maintenance) state.pos.day = (state.pos.day % 7) + 1;
    else advance();
  }

  if (!extra && now.getHours() < 8) state.early = (state.early || 0) + 1;
  state.history.push(entry);
  save();
  checkBadges();
  logEvent(s.type === "T" ? "test" : s.type === "X" ? "express" : s.type === "R" ? "repos" : "seance",
    { type: s.type, feeling, results: results || undefined, passed: entry.passed, stage_id: s.type === "T" ? s.stage.id : undefined, certified: entry.certified || undefined, early: s.early || undefined, stage_num: s.stageIndex + 1, stage_title: s.stage.title,
      reps: entry.reps ? Object.fromEntries(Object.entries(entry.reps).map(([k, e]) => [k, e.n])) : undefined,
      reps_total: entry.reps ? repsTotal(entry.reps) : undefined, reps_verified: entry.reps ? repsVerified(entry.reps) : undefined,
      posture: entry.posture ? entry.posture.pct : undefined, posture_kind: entry.posture ? entry.posture.kind : undefined });
  if (outcome === "passed") flushOutbox().then(syncMessages);
  return outcome;
}

function consolidate(stageIndex) {
  const st = STAGES[stageIndex];
  delete state.stagePassed[st.id];
  delete state.badges["stage_" + st.id];
  state.pos = { stage: stageIndex, week: st.plannedWeeks, day: 1 };
  state.earlyTest = false;
  save();
}

/* ============================================================
   Badges
   ============================================================ */

// Ce qui manque pour chaque badge : { cur, target, text }
function badgeProgress(id) {
  const n = state.history.length;
  const r = state.records;
  const st = streak();
  const days = (k) => `${k} jour${k > 1 ? "s" : ""}`;
  const rec = (ex, t) => { const c = r[ex] || 0; return { cur: c, target: t, text: `Tiens ${EXERCISES[ex].name.toLowerCase()} ${t} s (record : ${c} s)` }; };
  switch (id) {
    case "first": return { cur: Math.min(n, 1), target: 1, text: "Fais ta toute première séance" };
    case "streak7": case "streak21": case "streak50": {
      const t = +id.slice(6); return { cur: Math.min(st, t), target: t, text: `Encore ${days(t - Math.min(st, t))} d'affilée` };
    }
    case "s100": return { cur: Math.min(n, 100), target: 100, text: `Encore ${100 - Math.min(n, 100)} séances` };
    case "early": return { cur: Math.min(state.early, 10), target: 10, text: `Encore ${10 - Math.min(state.early, 10)} séances avant 8 h` };
    case "lsit30": return rec("lsit", 30);
    case "tuck10": return rec("tuck", 10);
    case "tuck30": return rec("tuck", 30);
    case "adv15": return rec("adv", 15);
    case "early_test": return { cur: 0, target: 1, text: "Réussis un test avant la date prévue" };
    case "express": { const c = state.history.filter((h) => h.kind === "X").length; return { cur: Math.min(c, 5), target: 5, text: `Encore ${5 - Math.min(c, 5)} séances express` }; }
    case "photo_ok": return { cur: 0, target: 1, text: "Fais valider une posture par Claude en photo" };
    case "certified": return { cur: 0, target: 1, text: "Réussis un test de palier avec l'aide « Caméra » activée" };
    default:
      if (id.startsWith("stage_")) {
        const i = STAGES.findIndex((s) => "stage_" + s.id === id);
        const s = STAGES[i];
        const crit = s.tests.map((t) => `${EXERCISES[t.ex].name} ${t.target} s`).join(" + ");
        return { cur: i < state.pos.stage ? 1 : 0, target: 1, text: i === state.pos.stage ? `Réussis le test du palier : ${crit}` : `Atteins le palier ${i + 1} et réussis son test` };
      }
      return { cur: 0, target: 1, text: "" };
  }
}

function checkBadges() {
  const got = [];
  const give = (id, cond) => {
    if (cond && !state.badges[id]) { state.badges[id] = today(); got.push(id); }
  };
  const n = state.history.length;
  const st = streak();
  const r = state.records;
  give("first", n >= 1);
  give("streak7", st >= 7);
  give("streak21", st >= 21);
  give("streak50", st >= 50);
  give("s100", n >= 100);
  give("early", state.early >= 10);
  give("lsit30", (r.lsit || 0) >= 30);
  give("tuck10", (r.tuck || 0) >= 10);
  give("tuck30", (r.tuck || 0) >= 30);
  give("adv15", (r.adv || 0) >= 15);
  give("early_test", state.history.some((h) => h.early && h.passed));
  give("express", state.history.filter((h) => h.kind === "X").length >= 5);
  for (const s of STAGES) give("stage_" + s.id, !!state.stagePassed[s.id]);
  give("certified", state.history.some((h) => h.certified && h.passed));
  give("photo_ok", Object.values(state.photos).some((p) => p.passed && p.source === "claude"));
  if (got.length) {
    save();
    const b = BADGES.find((x) => x.id === got[0]);
    logEvent("badge", { ids: got, names: got.map((id) => BADGES.find((x) => x.id === id)?.name) });
    setTimeout(() => { sfx.badge(); toast(`Nouveau badge : ${got.map((id) => BADGES.find((x) => x.id === id)?.name).join(", ")}`, medalSVG(b, true)); }, 400);
  }
  return got;
}

// Médailles dessinées en SVG
let medalUid = 0;
const MEDAL_COLORS = {
  stage: ["#a78bfa", "#5b34c9"],
  record: ["#f6dc8f", "#c28a2c"],
  streak: ["#ffe27a", "#e0a51c"],
  special: ["#c4b0ff", "#6a4bc4"],
};
function medalSVG(b, unlocked) {
  const id = "m" + medalUid++;
  const [c1, c2] = MEDAL_COLORS[b.cat] || MEDAL_COLORS.special;
  const fill = unlocked ? `url(#${id}g)` : "var(--line)";
  const ring = unlocked ? "rgba(255,255,255,.6)" : "var(--muted)";
  const glyph = unlocked && b.icon.startsWith("g:") ? b.icon.slice(2) : null;
  const txt = unlocked ? b.icon : "?";
  const fs = txt.length > 2 ? 17 : txt.length > 1 ? 22 : 28;
  let shape;
  if (b.cat === "stage") {
    shape = `<path d="M34 70 L28 96 L40 88 L46 98 L50 72 Z M66 70 L72 96 L60 88 L54 98 L50 72 Z" fill="${unlocked ? c2 : "var(--line)"}" opacity=".9"/>
      <path d="M50 6 L84 17 L82 50 Q78 74 50 88 Q22 74 18 50 L16 17 Z" fill="${fill}"/>
      <path d="M50 13 L77 22 L75 49 Q72 68 50 80 Q28 68 25 49 L23 22 Z" fill="none" stroke="${ring}" stroke-width="2" ${unlocked ? "" : 'stroke-dasharray="4 4"'}/>`;
  } else if (b.cat === "record") {
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 * i) / 16 - Math.PI / 2, r = i % 2 ? 34 : 46;
      pts.push(`${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`);
    }
    shape = `<polygon points="${pts.join(" ")}" fill="${fill}"/>
      <circle cx="50" cy="50" r="27" fill="none" stroke="${ring}" stroke-width="2" ${unlocked ? "" : 'stroke-dasharray="4 4"'}/>`;
  } else if (b.cat === "streak") {
    let rays = "";
    for (let i = 0; i < 12; i++) rays += `<rect x="48" y="2" width="4" height="10" rx="2" transform="rotate(${i * 30} 50 50)" fill="${unlocked ? c1 : "var(--line)"}"/>`;
    shape = `${rays}<circle cx="50" cy="50" r="35" fill="${fill}"/>
      <circle cx="50" cy="50" r="29" fill="none" stroke="${ring}" stroke-width="2" ${unlocked ? "" : 'stroke-dasharray="4 4"'}/>`;
  } else {
    shape = `<polygon points="50,6 88,28 88,72 50,94 12,72 12,28" fill="${fill}"/>
      <polygon points="50,14 81,32 81,68 50,86 19,68 19,32" fill="none" stroke="${ring}" stroke-width="2" ${unlocked ? "" : 'stroke-dasharray="4 4"'}/>`;
  }
  const sparkle = unlocked
    ? `<path d="M82 12 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2 Z" fill="${c1}"/><path d="M16 80 l1.4 4 4 1.4 -4 1.4 -1.4 4 -1.4 -4 -4 -1.4 4 -1.4 Z" fill="${c1}" opacity=".8"/>`
    : "";
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <defs><linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    ${shape}
    ${glyph ? `<g transform="translate(${50 - 13} ${(b.cat === "stage" ? 47 : 50) - 13}) scale(1.08)" fill="none" color="#fff" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[glyph] || ""}</g>` : `<text x="50" y="${b.cat === "stage" ? 50 : 51}" text-anchor="middle" dominant-baseline="central" font-family="-apple-system,Segoe UI,Roboto,sans-serif" font-weight="800" font-size="${fs}" fill="${unlocked ? "#fff" : "var(--muted)"}">${esc(txt)}</text>`}
    ${sparkle}
  </svg>`;
}

/* ============================================================
   Sons et voix
   ============================================================ */

let audioCtx;
function ctx() {
  audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
// Note de cloche douce (fondamentale + harmoniques, décroissance exponentielle)
function bell(midi, at = 0, dur = 0.5, vol = 0.22) {
  if (!state.settings.sound) return;
  try {
    const c = ctx();
    const t = c.currentTime + at;
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    out.connect(c.destination);
    [[1, 1, "sine"], [2, 0.28, "sine"], [3, 0.08, "triangle"]].forEach(([h, g, type]) => {
      const o = c.createOscillator();
      const gn = c.createGain();
      o.type = type;
      o.frequency.value = mtof(midi) * h;
      o.detune.value = (Math.random() - 0.5) * 6;
      gn.gain.value = g;
      o.connect(gn).connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    });
  } catch {}
}
const seq = (notes, step = 0.1, dur = 0.5, vol = 0.22) => notes.forEach((n, i) => bell(n, i * step, dur, vol));
// Android/Chrome n'autorise le son qu'après un vrai geste (relâcher le doigt, clic) : on débloque à chaque geste
["pointerup", "touchend", "click", "keydown"].forEach((ev) => document.addEventListener(ev, () => {
  try { if (!audioCtx || audioCtx.state !== "running") ctx(); } catch {}
}, { capture: true, passive: true }));

// Caméra choisie (avant par défaut pour se voir) et bouton pour basculer
const camFacing = () => state.settings.facing || "user";
function flipFacing() { state.settings.facing = camFacing() === "user" ? "environment" : "user"; save(); return state.settings.facing; }
const camTools = () => `<button class="cam-flip" type="button" aria-label="Changer de caméra">${icon("flip")}</button><span class="det-dot" title="Détection"></span>`;
function detMark(root, on) { const d = root && root.querySelector(".det-dot"); if (d) d.classList.toggle("on", !!on); }

// Buzzer grave et court : « pas bon »
function buzzer(dur = 0.2, vol = 0.16) {
  if (!state.settings.sound) return;
  try {
    const c = ctx(), t = c.currentTime;
    const o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = "sawtooth"; o.frequency.value = 110; o2.type = "square"; o2.frequency.value = 116;
    f.type = "lowpass"; f.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.setValueAtTime(vol, t + dur - 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); o2.connect(f); f.connect(g).connect(c.destination);
    o.start(t); o2.start(t); o.stop(t + dur + 0.02); o2.stop(t + dur + 0.02);
  } catch {}
}
const sfx = {
  unlock() { try { ctx(); } catch {} },
  tick(n) { bell(76 + (3 - n) * 2, 0, 0.18, 0.14); },
  lastSecs() { bell(pick([86, 88]), 0, 0.12, 0.08); },
  go() { seq(pick([[79, 84], [76, 83], [81, 88]]), 0.08, 0.35, 0.22); },
  holdEnd() { seq(pick([[88, 84, 79], [86, 81, 86], [84, 91], [83, 79, 76, 83]]), 0.11, 0.6, 0.2); },
  rep() { bell(pick([79, 81, 84, 86]), 0, 0.25, 0.14); },
  sessionEnd() {
    seq(pick([[72, 76, 79, 84, 88], [74, 78, 81, 86, 90], [77, 81, 84, 89, 93], [72, 79, 84, 88, 91]]), 0.12, 0.9, 0.2);
    setTimeout(() => bell(pick([96, 98, 100]), 0, 1.2, 0.08), 650);
  },
  success() {
    const v = pick([[[72, 76, 79], [84], [88, 91]], [[74, 78, 81], [86], [90, 93]], [[67, 72, 76], [79, 84], [88]]]);
    let at = 0;
    v.forEach((chord) => { chord.forEach((n) => bell(n, at, 1.1, 0.16)); at += 0.22; });
  },
  fail() { buzzer(0.55); },
  // --- Code sonore commun (nez, caméra, capteur, tests) ---
  repOk(n = 1) { const m = 79 + Math.min(n - 1, 9) * 2; bell(m, 0, 0.28, 0.2); bell(m + 12, 0.01, 0.18, 0.06); },
  setDone() { seq([79, 84, 88, 91], 0.085, 0.55, 0.19); },
  postureGood() { bell(76, 0, 0.3, 0.16); bell(83, 0.11, 0.42, 0.17); },
  postureBad() { buzzer(0.2); },
  unseen() { bell(69, 0, 0.07, 0.1); bell(69, 0.14, 0.07, 0.1); },
  badge() {
    const pent = [84, 86, 88, 91, 93, 96, 98, 100];
    for (let i = 0; i < 7; i++) bell(pick(pent), i * 0.06, 0.5, 0.1);
  },
};

let frVoice = null;
const FEMALE = /(amélie|amelie|audrey|aurélie|aurelie|marie|céline|celine|julie|hortense|denise|virginie|chantal|léa\b|eloise|éloise|charlotte|vivienne|sylvie|female|femme|fr-fr-x-frc|fr-fr-x-vlf|smtf|#female)/i;
const MALE = /(thomas|nicolas|paul\b|henri|claude|male\b|homme|fr-fr-x-frd|fr-fr-x-frb|smtm|#male)/i;
function pickVoice() {
  if (!("speechSynthesis" in window)) return;
  const vs = speechSynthesis.getVoices().filter((v) => /^fr/i.test(v.lang));
  frVoice = vs.find((v) => FEMALE.test(v.name + " " + v.voiceURI)) || vs.find((v) => !MALE.test(v.name + " " + v.voiceURI)) || vs[0] || null;
}
if ("speechSynthesis" in window) {
  pickVoice();
  speechSynthesis.addEventListener?.("voiceschanged", pickVoice);
}
function say(text) {
  if (!state.settings.voice || !("speechSynthesis" in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "fr-FR";
    if (frVoice) u.voice = frVoice;
    u.pitch = frVoice && FEMALE.test(frVoice.name + " " + frVoice.voiceURI) ? 1.05 : 1.2;
    u.rate = 1.02;
    speechSynthesis.speak(u);
  } catch {}
}
const LINES = {
  go: ["C'est parti", "Go", "Tiens bon", "Allez", "En place, go"],
  rest: ["Repos", "Respire", "Petite pause", "Relâche"],
  holdEnd: ["Bravo", "Bien tenu", "Super", "Joli"],
  end: ["Séance terminée, bravo !", "Et voilà, séance bouclée. Bien joué !", "C'est fini pour aujourd'hui. Superbe travail !", "Bravo, à demain pour la suite !"],
  pass: ["Palier validé, félicitations !", "Test réussi, bravo !"],
  fail: ["Pas encore, mais ça vient.", "Presque. On consolide et on retente."],
};
function buzz(p) { try { navigator.vibrate && navigator.vibrate(p); } catch {} }

/* ============================================================
   Interface : utilitaires
   ============================================================ */

let toastTimer;
function toast(msg, medal = "") {
  const t = $("#toast");
  t.innerHTML = `${medal ? `<div class="medal medal-pop">${medal}</div>` : ""}<span></span>`;
  t.querySelector("span").textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), medal ? 4200 : 3200);
}

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && "wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen");
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}

const overlay = $("#overlay");
function openOverlay(top, bottom = "") {
  overlay.innerHTML = `<div class="overlay-inner"><div class="zone-top">${top}</div><div class="fold-gap"></div><div class="zone-bottom">${bottom}</div></div>`;
  overlay.hidden = false;
  overlay.scrollTop = 0;
}
// Plié : si la moitié basse déborde, on retire les derniers conseils pour garder le bouton visible
function fitZoneBottom() {
  if (!document.body.classList.contains("flexmode")) return;
  const z = $("#overlay .zone-bottom");
  if (!z) return;
  const items = [...z.querySelectorAll(".cues li")];
  while (z.scrollHeight > z.clientHeight + 1 && items.length > 1) items.pop().hidden = true;
  const help = $(".sens-pick p", z);
  if (z.scrollHeight > z.clientHeight + 1 && help) help.hidden = true;
}
function closeOverlay() {
  overlay.hidden = true;
  overlay.innerHTML = "";
  render();
}

// Fond étoilé, généré une fois (graine fixe pour un ciel stable)
function makeStars() {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let dots = "";
  for (let i = 0; i < 90; i++) {
    const r = (0.25 + rnd() * 0.9).toFixed(2);
    dots += `<circle cx="${(rnd() * 100).toFixed(2)}%" cy="${(rnd() * 100).toFixed(2)}%" r="${r}" fill="rgba(var(--star),${(0.25 + rnd() * 0.55).toFixed(2)})"/>`;
  }
  let sparkles = "";
  for (let i = 0; i < 9; i++) {
    const x = (rnd() * 92 + 4).toFixed(1), y = (rnd() * 70 + 3).toFixed(1), s = (3 + rnd() * 4).toFixed(1);
    sparkles += `<svg x="${x}%" y="${y}%" overflow="visible"><path class="tw" style="animation-delay:${(rnd() * 4).toFixed(2)}s" d="M0 -${s} Q0.6 -0.6 ${s} 0 Q0.6 0.6 0 ${s} Q-0.6 0.6 -${s} 0 Q-0.6 -0.6 0 -${s} Z" fill="${i % 3 === 0 ? "var(--sun)" : "rgba(var(--star),.85)"}"/></svg>`;
  }
  const d = document.createElement("div");
  d.className = "stars";
  d.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${dots}${sparkles}</svg>`;
  document.body.prepend(d);
}

// Mode plié (Z Flip) : écran coupé en deux à l'horizontale
function updateFlex() {
  const segs = window.viewport && window.viewport.segments;
  let on = false;
  if (segs && segs.length === 2 && Math.abs(segs[0].y - segs[1].y) > 10) on = true;
  else if (navigator.devicePosture && navigator.devicePosture.type === "folded" && innerHeight > innerWidth) on = true;
  document.body.classList.toggle("flexmode", on);
}
const foldable = () => !!(navigator.devicePosture || (window.viewport && "segments" in window.viewport));

/* ============================================================
   Vues principales
   ============================================================ */

let tab = "today";
$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-tab]");
  if (!b) return;
  tab = b.dataset.tab;
  render();
});
$("#btn-settings").addEventListener("click", openSettings);

function render() {
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  const v = $("#view");
  const home = !state.startedAt || tab === "today";
  document.body.classList.toggle("home", home);
  $("#tabs").hidden = !state.startedAt;
  if (!state.startedAt) { v.innerHTML = ""; if (typeof giftShow === "function") giftShow(); return; }
  if (typeof giftHide === "function") giftHide();
  if (tab === "today") { v.innerHTML = todayView(); bindToday(); }
  else if (tab === "program") { v.innerHTML = programView(); bindProgram(); }
  else if (tab === "progress") { v.innerHTML = progressView(); v.querySelectorAll("[data-msg]").forEach((b) => (b.onclick = () => openLetter(b.dataset.msg))); const nb = v.querySelector("[data-noel]"); if (nb) nb.onclick = () => noelReplay(); fitProgress(); }
  else if (tab === "gallery") { v.innerHTML = galleryView(); fillGallery(); }
  else { v.innerHTML = badgesView(); bindBadges(); }
}


/* ============================================================
   Galerie : les photos prises dans l'appli, gardées sur le téléphone
   ============================================================ */

let gdbP = null;
function gdb() {
  return gdbP || (gdbP = new Promise((res, rej) => {
    const r = indexedDB.open(SANDBOX ? "calldam-sandbox" : "calldam", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("photos", { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
// Vide la galerie du mode en cours : base « calldam-sandbox » en essai et simulation, « calldam » en vrai.
// Un essai ne touche donc jamais les photos de Damien.
async function galleryClearSandbox() { if (SANDBOX) await galleryClear(); }
async function galleryDelete(id) {
  try {
    const db = await gdb();
    await new Promise((res) => { const tx = db.transaction("photos", "readwrite"); tx.objectStore("photos").delete(id); tx.oncomplete = res; tx.onerror = res; });
  } catch {}
}
async function galleryClear() {
  try {
    const db = await gdb();
    await new Promise((res) => { const tx = db.transaction("photos", "readwrite"); tx.objectStore("photos").clear(); tx.oncomplete = res; tx.onerror = res; });
  } catch {}
}
// Toute photo prise dans l'appli entre dans la galerie dès la prise ; son verdict est mis à jour ensuite
let galSeq = 0;
async function galleryAdd({ label, dataUrl, verdict = "", kind = "" }) {
  const id = String(Date.now() * 100 + (galSeq++ % 100));
  try {
    const blob = await (await fetch(dataUrl)).blob();
    const db = await gdb();
    await new Promise((res, rej) => {
      const tx = db.transaction("photos", "readwrite");
      tx.objectStore("photos").put({ id, at: new Date().toISOString(), date: today(), label, verdict, kind, blob });
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  } catch {}
  return id;
}
async function galleryVerdict(id, verdict) {
  if (!id) return;
  try {
    const db = await gdb();
    await new Promise((res) => {
      const tx = db.transaction("photos", "readwrite");
      const st = tx.objectStore("photos");
      const r = st.get(id);
      r.onsuccess = () => { if (r.result) st.put({ ...r.result, verdict }); };
      tx.oncomplete = res; tx.onerror = res;
    });
  } catch {}
}
// Envoi d'une photo à Claude (fonction analyse-posture). Les essais ont leur propre quota.
async function analysePhoto(body, ms = 60000) {
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), ms);
    const res = await fetch(CONFIG.analyseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${CONFIG.analyseKey}`, apikey: CONFIG.analyseKey },
      body: JSON.stringify({ ...body, test: !!SANDBOX }),
      signal: ctrl.signal,
    });
    clearTimeout(to);
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.verdict) return { error: (data && data.error) || "Erreur d'analyse" };
    return { data };
  } catch (e) { return { error: "Pas de réseau" }; }
}
// Lit une photo choisie ou prise, et la réduit (grande image + vignette)
async function readPhoto(file, max = 1024, q = 0.82) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  const rs = (m, qq) => {
    const s = Math.min(1, m / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", qq);
  };
  const out = { full: rs(max, q), thumb: rs(160, 0.7) };
  URL.revokeObjectURL(url);
  return out;
}
async function galleryAll() {
  try {
    const db = await gdb();
    return await new Promise((res, rej) => {
      const r = db.transaction("photos").objectStore("photos").getAll();
      r.onsuccess = () => res(r.result.sort((a, b) => (a.id < b.id ? 1 : -1)));
      r.onerror = () => rej(r.error);
    });
  } catch { return []; }
}
let galUrls = [];
function galleryView() {
  return `<div class="collection-head"><h1 style="margin:0">Galerie</h1><span class="muted small" id="gal-n"></span></div>
    <p class="small muted" style="margin:0;flex:none">Tes photos de posture et de matériel. Elles restent sur ton téléphone.</p>
    <div class="gal-grid" id="gal"><div class="spinner"></div></div>`;
}
async function fillGallery() {
  const items = await galleryAll();
  const g = $("#gal");
  if (!g || tab !== "gallery") return;
  galUrls.forEach((u) => URL.revokeObjectURL(u));
  galUrls = items.map((it) => URL.createObjectURL(it.blob));
  $("#gal-n").textContent = items.length ? `${items.length} photo${items.length > 1 ? "s" : ""}` : "";
  g.innerHTML = items.length
    ? items.map((it, i) => `<button class="gal-cell" data-g="${i}"><img src="${galUrls[i]}" alt=""><span><b>${esc(it.label)}</b>${fmtDate(it.date)}${it.verdict ? ` · ${esc(it.verdict)}` : ""}</span></button>`).join("")
    : `<div class="gal-empty">${icon("gallery")}<p>Tes photos apparaîtront ici : matériel, tests de posture aux paliers clés…</p></div>`;
  g.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => showPhoto(items[+b.dataset.g], galUrls[+b.dataset.g])));
}
function showPhoto(it, url) {
  const name = `calli-dami-${it.date}-${it.label.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-")}.jpg`;
  const file = new File([it.blob], name, { type: "image/jpeg" });
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  openOverlay(`<div class="runner-top"><span class="kicker">${esc(it.label)} · ${fmtDate(it.date)}</span><button class="icon-btn" id="x">${icon("close")}</button></div>
    <img class="photo-preview" src="${url}" alt="">${it.verdict ? `<p class="center small muted" style="margin:.8dvh 0 0">${esc(it.verdict)}</p>` : ""}`,
    `<div class="row"><a class="btn secondary" id="g-dl" href="${url}" download="${name}">${icon("download")} Télécharger</a>
      ${canShare ? `<button class="btn" id="g-sh">${icon("share")} Partager</button>` : ""}</div>
    <button class="btn ghost" id="g-del" style="color:var(--warn)">Supprimer la photo</button>`);
  $("#x").onclick = closeOverlay;
  let delArmed = false;
  $("#g-del").onclick = async (e) => {
    if (!delArmed) { delArmed = true; e.currentTarget.textContent = "Touche encore pour supprimer"; return; }
    await galleryDelete(it.id);
    closeOverlay();
    toast("Photo supprimée");
    fillGallery();
  };
  const sh = $("#g-sh");
  if (sh) sh.onclick = () => navigator.share({ files: [file], title: "calli-dami", text: `${it.label} · ${fmtDate(it.date)}` }).catch(() => {});
}

/* ============================================================
   Lien avec Thibaut : messages cachés et suivi
   ============================================================ */

const COACH_URL = (CONFIG.analyseUrl || "").replace("analyse-posture", "coach");
async function coachCall(body, ms = 8000) {
  if (!COACH_URL) throw new Error("hors ligne");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(COACH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${CONFIG.analyseKey}`, apikey: CONFIG.analyseKey },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    return await res.json();
  } finally { clearTimeout(t); }
}
function snapshot() {
  const rs = repStats();
  const snap = { stage: state.pos.stage, week: state.pos.week, day: state.pos.day, streak: streak(), sessions: sessionsDone(), badges: Object.keys(state.badges).length, vacation: onVacation(),
    reps_total: rs.t, reps_verified: rs.v, posture_avg: postureAvg() };
  try { snap.stage_title = STAGES[Math.min(state.pos.stage, STAGES.length - 1)].title; snap.next = todaySession().title; } catch {}
  return snap;
}
// Journal : chaque événement passe par une file d'attente gardée sur le téléphone, renvoyée dès que le réseau revient
const OUTBOX = "calldam.outbox";
let outboxP = null;
function logEvent(kind, data = {}) {
  if (!COACH_URL || SANDBOX) return;
  try {
    const q = JSON.parse(localStorage.getItem(OUTBOX) || "[]");
    q.push({ kind, data: { ...data, snap: snapshot(), at: new Date().toISOString() } });
    localStorage.setItem(OUTBOX, JSON.stringify(q.slice(-150)));
  } catch {}
  flushOutbox();
}
function flushOutbox() {
  if (!COACH_URL || SANDBOX) return Promise.resolve();
  if (outboxP) return outboxP.then(() => flushOutbox());
  outboxP = sendOutbox().finally(() => { outboxP = null; });
  return outboxP;
}
async function sendOutbox() {
  try {
    for (;;) {
      const q = JSON.parse(localStorage.getItem(OUTBOX) || "[]");
      if (!q.length) break;
      const res = await fetch(COACH_URL, {
        method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${CONFIG.analyseKey}`, apikey: CONFIG.analyseKey },
        body: JSON.stringify({ action: "event", kind: q[0].kind, data: q[0].data }),
      });
      if (!res.ok && res.status !== 400) break; // hors ligne ou serveur saturé : on réessaiera
      const rest = JSON.parse(localStorage.getItem(OUTBOX) || "[]");
      rest.shift();
      localStorage.setItem(OUTBOX, JSON.stringify(rest));
    }
  } catch {}
}
window.addEventListener("online", () => { flushOutbox().then(() => state.startedAt && syncMessages()); });
const msgFrom = (id) => (id[0] === "w" && /^w\d+$/.test(id) ? "ton coach" : CONFIG.giftFrom);
function msgTitle(id) {
  if (/^w\d+$/.test(id)) return "Le mot de la semaine";
  const k = STAGES.findIndex((s) => s.id === id);
  return k >= 0 ? `Palier ${k + 1} validé · ${STAGES[k].title}` : id;
}
async function syncMessages() {
  try {
    const t = await coachCall({ action: "teasers" });
    if (Array.isArray(t.stages)) state.teasers = t.stages;
    const want = [...STAGES.filter((s) => state.stagePassed[s.id]).map((s) => s.id)].filter((id) => state.teasers.includes(id));
    if (want.length) {
      const u = await coachCall({ action: "unlock", stages: want, ...(SANDBOX ? { code: sessionStorage.getItem("calldam.coach") || "" } : {}) });
      for (const m of u.messages || []) {
        const old = state.msgs[m.stage_id];
        if (!old || old.body !== m.body) state.msgs[m.stage_id] = { body: m.body, read: false };
      }
    }
    const w = await coachCall({ action: "weekly" }).catch(() => ({}));
    if (w && w.id && !state.msgs["w" + w.id]) {
      state.msgs["w" + w.id] = { body: w.body, read: false, date: (w.created_at || "").slice(0, 10) };
      Object.keys(state.msgs).filter((k) => k[0] === "w").sort((a, b) => +b.slice(1) - +a.slice(1)).slice(4).forEach((k) => delete state.msgs[k]);
    }
    save();
    if (state.startedAt && overlay.hidden && !RUN) render();
  } catch {}
}
const unreadMsg = () => Object.keys(state.msgs).find((k) => !state.msgs[k].read);
const ENVELOPE = `<svg viewBox="0 0 120 80" aria-hidden="true"><defs><linearGradient id="envg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--accent-2)"/><stop offset="1" stop-color="var(--accent)"/></linearGradient></defs>
  <rect x="6" y="10" width="108" height="64" rx="6" fill="url(#envg)"/><path d="M6 16 L60 50 L114 16" fill="none" stroke="rgba(255,255,255,.7)" stroke-width="3" stroke-linejoin="round"/>
  <circle cx="60" cy="48" r="9" fill="var(--gold)"/><path d="M60 42 Q60.8 47.2 66 48 Q60.8 48.8 60 54 Q59.2 48.8 54 48 Q59.2 47.2 60 42Z" fill="#fff"/></svg>`;
function openLetter(id) {
  const m = state.msgs[id];
  if (!m) return;
  m.read = true;
  save();
  sfx.success();
  openOverlay(`<div class="runner-top"><span class="kicker">Message de ${esc(msgFrom(id))}</span><button class="icon-btn" id="x">${icon("close")}</button></div>
    <div class="letter"><div class="env">${ENVELOPE}</div><h2 class="center">${esc(msgTitle(id))}</h2>
    <div class="letter-body">${esc(m.body).replace(/\n/g, "<br>")}</div><p class="from">${esc(/^w\d+$/.test(id) ? "Ton coach calli-dami" : CONFIG.giftFrom)}</p></div>`,
    `<button class="btn" id="btn-letter-ok">Merci !</button>`);
  if (/^w\d+$/.test(id)) setTimeout(() => say(m.body), 700);
  $("#x").onclick = closeOverlay;
  $("#btn-letter-ok").onclick = closeOverlay;
  logEvent("message_lu", { id });
}

function pendingMilestone() {
  for (const s of STAGES) if (s.photo && state.stagePassed[s.id] && !state.photos[s.photo]) return s.photo;
  return null;
}

function blockList(blocks, max = 6) {
  return `<ul class="block-list">${blocks.slice(0, max)
    .map((b) => `<li><div class="mini">${figureSVG(EXERCISES[b.ex].pose)}</div>
      <div class="what">${esc(exName(b))}</div><div class="dose">${dose(b)}</div></li>`)
    .join("")}</ul>`;
}

function sessionHead(s) {
  const st = s.stage;
  const where = s.type === "X" ? `Palier ${s.stageIndex + 1} · ${esc(st.title)}`
    : s.maintenance ? "Entretien" : `Palier ${s.stageIndex + 1} · ${esc(st.title)} · sem. ${s.pos.week + 1}`;
  return `<div class="kicker">${where} · ${fmtDur(sessionSeconds(s))}</div><h1>${esc(s.title)}</h1>`;
}
function sessionNote(s) {
  const st = s.stage;
  if (s.type === "T") return `Test : ${st.tests.map((t) => `${esc(EXERCISES[t.ex].name)} ${t.target} s`).join(" et ")}, 3 essais.${st.photo ? " Puis une photo." : ""}`;
  if (s.type === "R") return "Facultatif mais conseillé : ça compte pour ta série.";
  if (s.type === "X") return "2 minutes sur ta figure du moment. Ça compte pour la série, le programme reprend demain.";
  if (s.consolidation) return "Semaine de consolidation : on renforce, puis nouveau test au jour 6.";
  if (s.blocks.some((b) => b.swapped || b.floor)) return "Séance adaptée à ton matériel du jour.";
  if (s.type === "B") return "Séance barre : elle repose les poignets et équilibre les épaules.";
  return esc(st.goal);
}

function equipChips() {
  const e = state.equip;
  return `<div class="row" style="gap:6px;flex:none" id="equip">
    <button class="chip ${e.par ? "on" : ""}" data-eq="par">Parallettes</button>
    <button class="chip ${e.bar ? "on" : ""}" data-eq="bar">Barre</button>
    <button class="chip ${!e.par && !e.bar ? "on" : ""}" data-eq="none">Rien</button>
  </div>`;
}

function todayView() {
  const st = streak();
  const nb = Object.keys(state.badges).length;
  const n = sessionsDone();
  let html = `
    <div class="stats">
      <div class="stat"><b>${Math.min(state.pos.stage + 1, STAGES.length)}<small style="font-size:.6em;color:var(--muted)">/${STAGES.length}</small></b><span>palier</span></div>
      <div class="stat sun"><b>${st}${onVacation() ? icon("pause","inl") : ""}</b><span>jour${st > 1 ? "s" : ""} de série</span></div>
      <div class="stat"><b>${nb}</b><span>badge${nb > 1 ? "s" : ""}</span></div>
    </div>`;

  // Un seul bandeau, par ordre de priorité
  const pm = pendingMilestone();
  const um = unreadMsg();
  if (um) {
    html += `<div class="card accent banner"><div class="ban-ic">${icon("letter")}</div><div><h3>${/^w\d+$/.test(um) ? "Le mot du coach" : `Un message de ${esc(CONFIG.giftFrom)}`}</h3><p class="small">${/^w\d+$/.test(um) ? "Ton bilan de la semaine." : "Débloqué en validant ton palier."}</p></div>
      <button class="btn" id="btn-letter" data-msg="${esc(um)}">Lire</button></div>`;
  } else if (onVacation()) {
    html += `<div class="card warn banner"><div><h3>Mode vacances</h3><p class="small">Ta série est en pause, rien n'est perdu.</p></div>
      <button class="btn" id="btn-vac-off">Je reprends</button></div>`;
  } else if (pm) {
    html += `<div class="card warn banner"><div><h3>${esc(MILESTONES[pm].title)}</h3><p class="small">Palier validé, il reste la photo.</p></div>
      <button class="btn" data-photo="${pm}">Photo</button></div>`;
  } else if (finished() && !doneToday()) {
    html += `<div class="card accent banner"><div><h3>Full planche validée ${icon("star","inl")}</h3><p class="small">Mode entretien. Chapeau !</p></div></div>`;
  } else if (!doneToday() && suggestEarlyTest()) {
    html += `<div class="card accent banner"><div><h3>Ça a l'air facile</h3><p class="small">Passe le test du palier dès aujourd'hui ?</p></div>
      <button class="btn" id="btn-early">Test</button></div>`;
  } else if (doneToday()) {
    html += `<div class="card accent banner"><div><h3>Séance du jour faite ${icon("check","inl")}</h3><p class="small">À demain pour la suite.</p></div></div>`;
  } else if (expressToday()) {
    html += `<div class="card accent banner"><div><h3>Express faite ${icon("bolt","inl")}</h3><p class="small">Ta série est sauve. Séance complète possible.</p></div></div>`;
  }

  const s = todaySession();
  html += `<div class="card grow">
      ${sessionHead(s)}
      <p class="small muted clamp2" style="margin:0">${sessionNote(s)}</p>
      ${blockList(s.blocks)}
      <div class="push">
        ${s.type !== "R" && s.type !== "T" ? equipChips() : ""}
        <button class="btn" id="btn-go" style="margin-top:1.6dvh">${doneToday() ? "Refaire une séance" : "Commencer la séance"}</button>
        <div class="row today-more">
          ${s.type === "R" && !doneToday() ? `<button class="btn ghost" id="btn-rest-done">Repos fait</button>` : ""}
          ${!doneToday() && s.type !== "R" ? `<button class="btn ghost" id="btn-express">${icon("bolt")} Express 2 min</button>` : ""}
          ${!onVacation() ? `<button class="btn ghost" id="btn-vac-on">Vacances</button>` : ""}
        </div>
      </div>
    </div>`;
  return html;
}
// Si la liste déborde (petit écran, bandeau affiché), on masque les derniers exercices
function fitList() {
  const ul = $("#view .card.grow .block-list");
  if (!ul) return;
  // Peu de place : on sacrifie d'abord la description du palier
  const desc = ul.previousElementSibling;
  if (ul.scrollHeight > ul.clientHeight + 2 && ul.clientHeight < 140 && desc && desc.matches("p.clamp2")) desc.hidden = true;
  const items = [...ul.children];
  let hidden = 0;
  while (ul.scrollHeight > ul.clientHeight + 2 && items.length - hidden > 2) { items[items.length - 1 - hidden].hidden = true; hidden++; }
  if (hidden) ul.insertAdjacentHTML("beforeend", `<li class="more">+ ${hidden} exercice${hidden > 1 ? "s" : ""}</li>`);
  // La ligne « + N exercices » doit être entièrement visible
  const bottom = () => ul.lastElementChild.getBoundingClientRect().bottom;
  const nx = ul.nextElementSibling;
  const limit = () => Math.min(ul.getBoundingClientRect().bottom, nx ? nx.getBoundingClientRect().top : Infinity);
  while (hidden && bottom() > limit() + 1 && items.length - hidden > 1) { items[items.length - 1 - hidden].hidden = true; hidden++; ul.lastElementChild.textContent = `+ ${hidden} exercices`; }
  if (hidden && bottom() > limit() + 1) ul.lastElementChild.hidden = true;
}
function bindToday() {
  fitList();
  const on = (id, fn) => { const el = $("#" + id); if (el) el.onclick = fn; };
  on("btn-go", () => runSession(todaySession()));
  on("btn-rest-done", () => { completeSession(todaySession(), { feeling: "ok" }); sfx.rep(); render(); });
  on("btn-express", () => runSession(expressSession()));
  on("btn-early", () => { state.earlyTest = true; save(); render(); });
  on("btn-letter", (e) => openLetter(e.currentTarget.dataset.msg));
  on("btn-vac-on", () => { setVacation(true); toast("Mode vacances : ta série est en pause"); render(); });
  on("btn-vac-off", () => { setVacation(false); toast("Bon retour !"); render(); });
  document.querySelectorAll("[data-photo]").forEach((b) => (b.onclick = () => openPhoto(b.dataset.photo)));
  const eq = $("#equip");
  if (eq) eq.onclick = (e) => {
    const b = e.target.closest("[data-eq]");
    if (!b) return;
    const k = b.dataset.eq;
    if (k === "none") state.equip = { par: false, bar: false };
    else state.equip[k] = !state.equip[k];
    save();
    render();
  };
}

let selStage = null;
function stageStatus(i) {
  const s = STAGES[i];
  if (state.stagePassed[s.id]) return `Validé le ${fmtDate(state.stagePassed[s.id])}`;
  if (i === state.pos.stage) {
    const w = state.pos.week + 1;
    return w > s.plannedWeeks ? `En cours · consolidation (semaine ${w})` : `En cours · semaine ${w} sur ${s.plannedWeeks} prévues`;
  }
  if (i < state.pos.stage) return "Passé";
  return s.phase === 1 ? `À venir · environ ${s.plannedWeeks} semaines` : "À venir · sans date";
}
function programView() {
  const cur = Math.min(state.pos.stage, STAGES.length - 1);
  const i = selStage ?? cur;
  const s = STAGES[i];
  let nodes = "";
  STAGES.forEach((x, k) => {
    if (k) nodes += `<span class="link ${state.stagePassed[STAGES[k - 1].id] ? "done" : ""}"></span>`;
    const cls = ["node", state.stagePassed[x.id] ? "done" : "", k === state.pos.stage ? "current" : "", k === i ? "sel" : "", x.phase === 2 ? "p2" : ""].join(" ");
    nodes += `<button class="${cls}" data-stage="${k}">${state.stagePassed[x.id] ? icon("check") : k + 1}</button>`;
  });
  const crit = s.tests.map((t) => `${esc(EXERCISES[t.ex].name)} ${t.target} s`).join(" + ");
  let week = "";
  if (i === state.pos.stage && !finished()) {
    const days = [1, 2, 3, 4, 5, 6, 7].map((d) => {
      const t = state.earlyTest && d === state.pos.day ? "T" : dayType({ ...state.pos, day: d });
      const cls = ["day", d < state.pos.day ? "done" : "", d === state.pos.day ? "current" : "", t === "T" ? "test" : "", t === "R" ? "rest" : ""].join(" ");
      return `<button class="${cls}" data-day="${d}">${t === "R" ? "–" : t}</button>`;
    }).join("");
    week = `<div class="kicker" style="margin-top:1dvh">Cette semaine</div><div class="days">${days}</div>
      <p class="tiny muted" style="margin:.5dvh 0 0">A figure · B barre · C mixte · T test · – repos</p>`;
  }
  return `
    <div style="flex:none"><h1 style="margin-bottom:.2dvh">Programme</h1>
    <p class="small muted" style="margin:0">Un test par palier : réussi, tu avances ; pas encore, on consolide une semaine.</p></div>
    <div class="card" style="flex:none">
      <div class="phase-labels"><span>Phase 1 · ~${Math.round(PHASE1_WEEKS / 4.3)} mois</span><span>Phase 2 · sans date</span></div>
      <div class="stepper">${nodes}</div>
    </div>
    <div class="card grow">
      <div class="kicker">Palier ${i + 1} · phase ${s.phase}</div>
      <h1>${esc(s.title)}</h1>
      <p class="small muted" style="margin:0">${esc(stageStatus(i))}</p>
      ${i === state.pos.stage && !finished() ? (() => {
        const done = sessionsInStage(i).length, plan = s.plannedWeeks * 6;
        return `<div class="stage-prog"><div class="progress-bar"><span style="width:${Math.min(100, Math.round((done / plan) * 100))}%"></span></div><span class="tiny muted">${done} séance${done > 1 ? "s" : ""} sur ~${plan} prévues</span></div>`;
      })() : ""}
      <div class="row stage-row" style="align-items:center;margin:.8dvh 0">
        <div class="stage-fig">${figureSVG(EXERCISES[s.tests[s.tests.length - 1].ex].pose)}</div>
        <div><p class="small" style="margin:0 0 .4dvh">${esc(s.goal)}</p><p class="small muted" style="margin:0">${s.next ? esc(s.next) : `Test : ${crit}`}${s.photo ? " Avec une photo." : ""}</p></div>
      </div>
      ${state.teasers.includes(s.id) ? (state.msgs[s.id]
        ? `<button class="teaser" data-msg="${s.id}">${icon("letter")} Relire le message de ${esc(CONFIG.giftFrom)}</button>`
        : `<p class="teaser">${icon("letter")} Un message de ${esc(CONFIG.giftFrom)} t'attend à la fin de ce palier</p>`) : ""}
      ${s.phase === 2 && i === STAGES.findIndex((x) => x.phase === 2) ? `<p class="tiny muted" style="margin:0">La full planche demande souvent encore 1 à 2 ans de travail régulier. Chaque palier compte.</p>` : ""}
      ${week}
      <div class="push row" style="padding-top:1dvh;gap:8px">
        ${i === state.pos.stage && canEarlyTest() ? `<button class="btn" id="btn-early">Passer le test</button>` : ""}
        <button class="btn secondary" id="btn-sample">${i === state.pos.stage && canEarlyTest() ? "Séance type" : "Voir une séance type"}</button>
      </div>
    </div>`;
}
// Écran sans défilement : si le contenu déborde, on retire d'abord les éléments secondaires
function fitProgram() {
  const v = $("#view"), card = $("#view .card.grow");
  if (!v || !card) return;
  const over = () => v.scrollHeight > v.clientHeight + 2 || card.scrollHeight > card.clientHeight + 2;
  for (const sel of [".stage-row .stage-fig", "#view > div > p.small", ".stage-row", ".days + p.tiny"]) {
    if (!over()) return;
    const el = $(sel, v); if (el) el.hidden = true;
  }
}
function bindProgram() {
  fitProgram();
  document.querySelectorAll("[data-stage]").forEach((b) => (b.onclick = () => { selStage = +b.dataset.stage; render(); }));
  document.querySelectorAll("[data-day]").forEach((b) => (b.onclick = () => previewDay(+b.dataset.day)));
  const e = $("#btn-early");
  if (e) e.onclick = () => { state.earlyTest = true; save(); tab = "today"; render(); toast("Test prévu pour ta prochaine séance"); };
  document.querySelectorAll("button[data-msg]").forEach((b) => (b.onclick = () => openLetter(b.dataset.msg)));
  $("#btn-sample").onclick = () => previewStage(selStage ?? Math.min(state.pos.stage, STAGES.length - 1));
}
function previewDay(d) {
  const isToday = d === state.pos.day;
  const s = isToday ? todaySession() : sessionAt({ ...state.pos, day: d });
  openOverlay(`
    <div class="runner-top"><span class="kicker">Aperçu · jour ${d}</span><button class="icon-btn" id="x">${icon("close")}</button></div>
    ${sessionHead(s)}<p class="small muted">${sessionNote(s)}</p>${blockList(s.blocks)}`,
    isToday ? `<button class="btn" id="btn-run">Faire cette séance</button>`
      : `<p class="small muted center">${d < state.pos.day ? "Séance déjà faite." : "Cette séance arrive bientôt."}</p>`);
  $("#x").onclick = closeOverlay;
  const r = $("#btn-run");
  if (r) r.onclick = () => runSession(s);
}
function previewStage(i) {
  const s = STAGES[i];
  const w = s.weeks[0];
  const p = s.photo ? state.photos[s.photo] : null;
  openOverlay(`
    <div class="runner-top"><span class="kicker">Palier ${i + 1} · séances types</span><button class="icon-btn" id="x">${icon("close")}</button></div>
    <h2>${esc(s.title)}</h2>
    <div class="preview-lists"><div class="kicker">Séance ${esc(s.title)}</div>${blockList(w.A)}
    <div class="kicker">Séance barre</div>${blockList(w.B)}</div>`,
    p ? `<button class="btn secondary" id="btn-photo">Revoir le test photo</button>` : "");
  $("#x").onclick = closeOverlay;
  const b = $("#btn-photo");
  if (b) b.onclick = () => openPhoto(s.photo);
}

function repsBlock() {
  const rs = repStats(), ph = postureHist();
  if (!rs.t && !ph.length) return `<div class="kicker" style="margin-top:1.2dvh">Répétitions et posture</div>
    <p class="tiny muted" style="margin:0">Compte tes répétitions avec la caméra ou le nez, et active la caméra posture : tout s'affichera ici.</p>`;
  let spark = "";
  if (ph.length > 1) {
    const W = 100, H = 24, x = (i) => (i / (ph.length - 1)) * W, y = (v) => H - (v / 100) * H;
    const d = ph.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
    spark = `<svg class="pspark" viewBox="-2 -2 104 28" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" fill="none" stroke="var(--sun)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
  }
  return `<div class="kicker" style="margin-top:1.2dvh">Répétitions et posture</div>
    <div class="reps-line">
      ${rs.t ? `<p class="small" style="margin:0"><b>${rs.t}</b> répétitions · <b>${Math.round((rs.v / rs.t) * 100)} %</b> vérifiées${rs.cam ? ` <span class="tiny muted">(dont ${rs.cam} à la caméra)</span>` : ""}</p>` : ""}
      ${ph.length ? `<div class="posture-row"><span class="small">Posture <b>${ph[ph.length - 1]} %</b></span>${spark}</div>` : ""}
    </div>`;
}
// Sans défilement : on retire les blocs secondaires si la carte déborde
function fitProgress() {
  const card = $("#view .card.grow"), v = $("#view");
  if (!card) return;
  const over = () => card.scrollHeight > card.clientHeight + 2 || v.scrollHeight > v.clientHeight + 2;
  for (const sel of [".recs.ghost + p", ".thumbs", ".rec:nth-child(n+5)", ".letters", ".rec:nth-child(n+3)"]) {
    if (!over()) return;
    card.querySelectorAll(sel).forEach((el) => { el.hidden = true; const k = el.previousElementSibling; if (k && k.classList.contains("kicker")) k.hidden = true; });
  }
}
function progressView() {
  const st = streak();
  const n = sessionsDone();
  const keys = ["lsit", "lean", "frog", "tuck", "adv", "oneLeg", "straddle", "full", "tuckFL"];
  const recs = keys.filter((k) => state.records[k]).slice(0, 8)
    .map((k) => `<div class="rec"><div class="mini">${figureSVG(EXERCISES[k].pose)}</div><div class="n">${esc(EXERCISES[k].name)}</div><b>${state.records[k]} s</b></div>`)
    .join("");
  const cal = [];
  const d = new Date();
  d.setDate(d.getDate() - 27);
  for (let i = 0; i < 28; i++) {
    const k = dateKey(d);
    cal.push(`<span class="${state.activity[k] ? "on" : ""}" style="${!state.activity[k] && inVacation(k) ? "background:var(--warn-soft)" : ""}"></span>`);
    d.setDate(d.getDate() + 1);
  }
  const lastTest = state.history.filter((h) => h.kind === "T" && h.results).slice(-1)[0];
  const photos = Object.entries(MILESTONES).filter(([k]) => state.photos[k] && state.photos[k].thumb)
    .map(([k, m]) => `<button class="th ${state.photos[k].passed ? "ok" : ""}" data-photo="${k}" style="background:none;border:0;padding:0"><img src="${state.photos[k].thumb}" alt="">${esc(EXERCISES[m.ex].name.split(" ")[0])}</button>`).join("");
  const done = Object.keys(state.stagePassed).length;
  const letters = Object.keys(state.msgs).map((k) => `<button class="chip ${state.msgs[k].read ? "" : "on"}" data-msg="${esc(k)}">${icon("letter")} ${esc(/^w\d+$/.test(k) ? `Sem. ${state.msgs[k].date ? fmtDate(state.msgs[k].date) : ""}` : `Palier ${STAGES.findIndex((s) => s.id === k) + 1}`)}</button>`).join("");
  return `<h1 style="flex:none;margin:0">Progrès</h1>
    <div class="stats">
      <div class="stat"><b>${done}/${STAGES.length}</b><span>paliers</span></div>
      <div class="stat"><b>${n}</b><span>séances</span></div>
      <div class="stat sun"><b>${bestStreak()}</b><span>meilleure série</span></div>
    </div>
    <div class="card" style="flex:none">
      <div class="kicker">4 dernières semaines · série actuelle ${st} j</div>
      <div class="calendar">${cal.join("")}</div>
    </div>
    <div class="card grow">
      <div class="kicker">Records</div>
      ${recs ? `<div class="recs">${recs}</div>` : `<div class="recs ghost">${["lsit", "lean", "tuck", "adv", "straddle", "full"].map((k) => `<div class="rec"><div class="mini">${figureSVG(EXERCISES[k].pose)}</div><div class="n">${esc(EXERCISES[k].name)}</div><b>–</b></div>`).join("")}</div>
        <p class="tiny muted" style="margin:.8dvh 0 0">Tes meilleures tenues s'afficheront ici au fil des séances.</p>`}
      ${lastTest ? `<div class="kicker" style="margin-top:1.2dvh">Dernier test · ${fmtDate(lastTest.date)}</div>
        <p class="small" style="margin:0">${esc(STAGES[lastTest.stage].title)} : ${Object.entries(lastTest.results).map(([k, v]) => `${esc(EXERCISES[k].name)} ${v} s`).join(", ")} ${lastTest.passed ? icon("check","inl") : "· à retenter"}${lastTest.certified ? ` <span class="cert-tag">vérifié</span>` : ""}</p>` : ""}
      ${repsBlock()}
      ${photos ? `<div class="kicker" style="margin-top:1.2dvh">Tests photo</div><div class="thumbs">${photos}</div>` : ""}
      <div class="kicker" style="margin-top:1.2dvh">Messages</div><div class="row letters"><button class="chip" data-noel>${icon("letter")} Noël</button>${letters}</div>
    </div>`;
}

function badgesView() {
  const got = BADGES.filter((b) => state.badges[b.id]).length;
  const cells = BADGES.map((b, i) => {
    const u = !!state.badges[b.id];
    const p = u ? null : badgeProgress(b.id);
    const label = u ? b.name : p && p.target > 1 ? `${p.cur}/${p.target}` : "???";
    return `<button class="bcell ${u ? "" : "locked"}" data-badge="${i}"><div class="medal">${medalSVG(b, u)}</div><div class="bn">${esc(label)}</div></button>`;
  }).join("");
  return `<div class="collection-head"><h1 style="margin:0">Collection</h1><span class="muted small">${got} / ${BADGES.length}</span></div>
    <div class="progress-bar" style="flex:none"><span style="width:${Math.round((got / BADGES.length) * 100)}%"></span></div>
    <div class="gallery">${cells}</div>`;
}
function bindBadges() {
  document.querySelectorAll("[data-badge]").forEach((c) => (c.onclick = () => showBadge(BADGES[+c.dataset.badge])));
}
function showBadge(b) {
  const u = !!state.badges[b.id];
  const p = badgeProgress(b.id);
  if (u) sfx.badge();
  openOverlay(`
    <div class="runner-top"><span class="kicker">${u ? "Badge obtenu" : "Badge mystère"}</span><button class="icon-btn" id="x">${icon("close")}</button></div>
    <div class="badge-detail center" style="margin:auto 0">
      <div class="medal ${u ? "medal-pop" : ""}">${medalSVG(b, u)}</div>
      <h1>${u ? esc(b.name) : "???"}</h1>
      ${u ? `<p class="muted">${esc(b.desc)}</p><p class="small">Obtenu le ${fmtDate(state.badges[b.id])}</p>`
        : `<p>${esc(p.text)}</p>${p.target > 1 ? `<div class="progress-bar" style="max-width:240px;margin:1dvh auto"><span style="width:${Math.round((p.cur / p.target) * 100)}%"></span></div><p class="small muted">${p.cur} / ${p.target}</p>` : ""}`}
    </div>`, `<button class="btn secondary" id="x2">Retour à la collection</button>`);
  $("#x").onclick = closeOverlay;
  $("#x2").onclick = closeOverlay;
}

/* ============================================================
   Lecteur de séance
   ============================================================ */

let RUN = null;

function runSession(s) {
  sfx.unlock();
  const steps = [];
  s.blocks.forEach((b, bi) => {
    const n = b.kind === "test" ? 1 : b.sets;
    for (let k = 1; k <= n; k++) steps.push({ b, bi, s: k });
  });
  RUN = { day: s, steps, i: 0, phase: "intro", t0: 0, dur: 0, paused: false, pausedLeft: 0, attempts: [], results: {}, timer: null, quitArmed: false };
  keepAwake(true);
  renderRunner();
}

const stepAt = (i) => RUN.steps[i];
function clearTick() { if (RUN && RUN.timer) { clearInterval(RUN.timer); RUN.timer = null; } }

function startCountdown(phase, seconds) {
  clearTick();
  RUN.phase = phase;
  RUN.dur = seconds;
  RUN.t0 = Date.now();
  RUN.lastSec = null;
  RUN.paused = false;
  renderRunner();
  RUN.timer = setInterval(tick, 100);
}
function startStopwatch() {
  clearTick();
  RUN.phase = "testRun";
  RUN.t0 = Date.now();
  RUN.paused = false;
  renderRunner();
  sfx.go();
  say(pick(LINES.go));
  RUN.timer = setInterval(() => {
    const el = $("#tm");
    if (el) el.textContent = ((Date.now() - RUN.t0) / 1000).toFixed(1);
  }, 100);
}
const remaining = () => Math.max(0, RUN.dur - (Date.now() - RUN.t0) / 1000);

function tick() {
  if (!RUN || RUN.paused) return;
  const left = remaining();
  const sec = Math.ceil(left);
  const el = $("#tm");
  if (el) el.textContent = sec;
  if (sec !== RUN.lastSec) {
    RUN.lastSec = sec;
    if (RUN.phase === "prep" && sec > 0) sfx.tick(sec);
    if ((RUN.phase === "rest" || RUN.phase === "testRest") && sec <= 3 && sec > 0) sfx.tick(sec);
    if (RUN.phase === "hold" && sec <= 3 && sec > 0) sfx.lastSecs();
  }
  if (left <= 0) { clearTick(); onPhaseEnd(); }
}

function onPhaseEnd() {
  const st = stepAt(RUN.i);
  if (RUN.phase === "prep") {
    sfx.go();
    buzz(150);
    say(pick(LINES.go));
    startCountdown("hold", st.b.value);
  } else if (RUN.phase === "hold") {
    sfx.holdEnd();
    buzz([200, 80, 200]);
    if (!["wrist", "stretch", "hollow", "hang", "superman"].includes(st.b.ex)) {
      state.records[st.b.ex] = Math.max(state.records[st.b.ex] || 0, st.b.value);
    }
    afterSet(true);
  } else if (RUN.phase === "rest") {
    nextStep();
  } else if (RUN.phase === "testRest") {
    sfx.go();
    RUN.phase = "testReady";
    renderRunner();
  }
}

function afterSet(spoke = false) {
  const st = stepAt(RUN.i);
  const nxt = stepAt(RUN.i + 1);
  if (!nxt) return finishRunner();
  if (nxt.bi === st.bi && st.b.rest > 0) {
    say(spoke && Math.random() < 0.5 ? `${pick(LINES.holdEnd)}. ${pick(LINES.rest)}` : pick(LINES.rest));
    startCountdown("rest", st.b.rest);
  } else {
    if (spoke) say(pick(LINES.holdEnd));
    nextStep();
  }
}
function nextStep() {
  const prev = stepAt(RUN.i);
  RUN.i++;
  const st = stepAt(RUN.i);
  if (!st) return finishRunner();
  if (st.bi !== prev.bi) { RUN.phase = "intro"; renderRunner(); return; }
  if (st.b.kind === "hold") startCountdown("prep", 3);
  else { RUN.phase = "reps"; renderRunner(); }
}
function goFromIntro() {
  sfx.unlock();
  const st = stepAt(RUN.i);
  if (st.b.kind === "hold") startCountdown("prep", 3);
  else if (st.b.kind === "reps") { RUN.phase = "reps"; renderRunner(); }
  else { RUN.phase = "testReady"; renderRunner(); }
}
function skip() {
  clearTick();
  const st = stepAt(RUN.i);
  if (RUN.phase === "rest") return nextStep();
  if (RUN.phase === "testRest") { RUN.phase = "testReady"; return renderRunner(); }
  if (st.b.kind === "test") return endTestBlock();
  afterSet();
}
function togglePause() {
  if (!RUN.timer && !RUN.paused) return;
  if (!RUN.paused) { RUN.paused = true; RUN.pausedLeft = remaining(); clearTick(); }
  else { RUN.paused = false; RUN.t0 = Date.now() - (RUN.dur - RUN.pausedLeft) * 1000; RUN.timer = setInterval(tick, 100); }
  renderRunner();
}
function quitRunner() {
  if (!RUN.quitArmed) {
    RUN.quitArmed = true;
    const q = $("#btn-quit");
    if (q) q.textContent = "Quitter ?";
    setTimeout(() => { if (RUN) { RUN.quitArmed = false; const q2 = $("#btn-quit"); if (q2) q2.innerHTML = icon("close"); } }, 2500);
    return;
  }
  clearTick();
  if (typeof sensorStop === "function") sensorStop();
  RUN = null;
  keepAwake(false);
  closeOverlay();
}
function endTestBlock() {
  clearTick();
  const st = stepAt(RUN.i);
  RUN.results[st.b.ex] = RUN.attempts.length ? Math.floor(Math.max(...RUN.attempts)) : 0;
  RUN.attempts = [];
  if (!stepAt(RUN.i + 1)) return finishRunner();
  RUN.i++;
  RUN.phase = "intro";
  renderRunner();
}
function finishRunner() {
  clearTick();
  RUN.phase = "finish";
  const d = RUN.day;
  if (d.type === "T") {
    const pass = d.stage.tests.every((t) => (RUN.results[t.ex] || 0) >= t.target);
    if (pass) { sfx.success(); say(pick(LINES.pass)); } else { sfx.fail(); say(pick(LINES.fail)); }
  } else {
    sfx.sessionEnd();
    say(pick(LINES.end));
  }
  renderRunner();
}

function renderRunner() {
  if (!RUN) return;
  const { day, steps } = RUN;
  const st = stepAt(RUN.i) || steps[steps.length - 1];
  const ex = EXERCISES[st.b.ex];
  const prog = steps.map((_, k) => `<span class="${k < RUN.i || RUN.phase === "finish" ? "on" : ""}"></span>`).join("");
  const head = `<div class="runner-top"><span class="kicker">${esc(day.title)}</span>
    <button class="icon-btn" id="btn-quit">${icon("close")}</button></div><div class="runner-progress">${prog}</div>`;
  const setLabel = st.b.sets > 1 && st.b.kind !== "test" ? ` · série ${st.s}/${st.b.sets}` : "";
  const nextInfo = () => {
    const n = stepAt(RUN.i + 1);
    if (!n) return "Dernière série";
    if (n.bi === st.bi) return `Ensuite : série ${n.s}/${n.b.sets}`;
    return `Ensuite : ${exName(n.b)}`;
  };
  let top = head, bottom = "";

  if (RUN.phase === "finish") {
    const isTest = day.type === "T";
    let res = "";
    if (isTest) {
      const rows = day.stage.tests.map((t) => {
        const v = RUN.results[t.ex] || 0;
        return `<li><span class="mark ${v >= t.target ? "ok" : "ko"}">${v >= t.target ? icon("check") : icon("cross")}</span><div><b>${esc(EXERCISES[t.ex].name)}</b> : ${v} s <span class="muted">(objectif ${t.target} s)</span></div></li>`;
      }).join("");
      const pass = day.stage.tests.every((t) => (RUN.results[t.ex] || 0) >= t.target);
      res = `<ul class="checklist">${rows}</ul>
        <div class="card ${pass ? "accent" : "warn"} small">${pass
          ? `<b>Palier validé ${icon("star","inl")}</b> ${day.early ? "Tu passes directement au palier suivant." : "Le palier suivant commence après le repos de demain."}`
          : day.early ? "Pas encore : tu reprends tes séances là où tu en étais."
          : "Pas encore : une semaine de consolidation, puis on retente. Chacun son rythme."}</div>`;
    }
    const mainEx = isTest ? day.blocks[day.blocks.length - 1].ex : (day.blocks.find((b) => b.ex !== "wrist") || day.blocks[0]).ex;
    top += `<div class="runner-fig sm">${figureSVG(EXERCISES[mainEx].pose)}</div>
      <h1 class="center">${isTest ? "Test terminé" : day.type === "X" ? "Express bouclée" : "Séance terminée"}</h1>${res}`;
    bottom = `<p class="center muted small" style="margin:0">Comment c'était ?</p>
      <div class="feel" id="feel"><button data-f="easy">Facile</button><button data-f="ok" class="sel">Bien</button><button data-f="hard">Trop dur</button></div>
      <p class="small muted" id="feel-hint" hidden>Pas de souci : tu peux la refaire demain avant de passer à la suite.</p>
      <button class="btn" id="btn-done">Valider</button>
      <button class="btn ghost" id="btn-repeat" hidden>Je la refais demain</button>`;
  } else if (RUN.phase === "intro") {
    top += `<div class="kicker">${esc(exName(st.b))}${st.b.kind === "test" ? " · test" : ""}</div>
      <h1>${st.b.kind === "test" ? `Tenue max · objectif ${st.b.target} s` : dose(st.b)}</h1>
      <div class="runner-fig">${figureSVG(ex.pose)}</div>`;
    bottom = `<ol class="cues">${exCues(st.b).map((c) => `<li>${esc(c)}</li>`).join("")}</ol>
      ${st.b.kind === "test" ? `<p class="small" style="margin:0 0 .8dvh">3 essais. Lance le chrono en position, arrête-le dès que la posture se dégrade.</p>` : ""}
      <button class="btn" id="btn-intro-go">${st.b.kind === "hold" ? "Go (3 s pour te placer)" : "Go"}</button>`;
  } else if (["prep", "hold", "rest"].includes(RUN.phase)) {
    const label = RUN.phase === "prep" ? "En position" : RUN.phase === "hold" ? "Tiens !" : "Repos";
    const cls = RUN.phase === "hold" ? "go" : RUN.phase === "rest" ? "rest" : "";
    const left = RUN.paused ? RUN.pausedLeft : remaining();
    top += `<div class="kicker">${esc(exName(st.b))}${setLabel}</div>
      <div class="runner-fig">${figureSVG(ex.pose)}</div>
      <div class="phase ${cls}">${RUN.paused ? "Pause" : label}</div>
      <div class="timer" id="tm">${Math.ceil(left)}</div>`;
    bottom = `<div class="next-up">${RUN.phase === "rest" ? esc(nextInfo()) : esc(exCues(st.b)[exCues(st.b).length - 1])}</div>
      <div class="row" style="margin-top:1dvh">
        <button class="btn secondary" id="btn-pause">${RUN.paused ? "Reprendre" : "Pause"}</button>
        <button class="btn ghost" id="btn-skip">${RUN.phase === "rest" ? "Passer le repos" : "Passer"}</button>
      </div>`;
  } else if (RUN.phase === "reps") {
    top += `<div class="kicker">${esc(exName(st.b))}${setLabel}</div>
      <div class="runner-fig">${figureSVG(ex.pose)}</div>
      <div class="phase go">À toi</div>
      <div class="timer small">${st.b.value} rép.</div>`;
    bottom = `<div class="next-up">${esc(exCues(st.b)[exCues(st.b).length - 1])}</div>
      <button class="btn" id="btn-reps" style="margin-top:1dvh">Fait</button>`;
  } else {
    const k = RUN.attempts.length + (RUN.phase === "testRest" ? 0 : 1);
    const best = RUN.attempts.length ? Math.max(...RUN.attempts) : 0;
    const chips = RUN.attempts.map((a) => `<span class="${a === best ? "best" : ""}">${a.toFixed(1)} s</span>`).join("");
    top += `<div class="kicker">${esc(exName(st.b))} · objectif ${st.b.target} s</div>
      <div class="runner-fig">${figureSVG(ex.pose)}</div>
      <div class="attempts">${chips}</div>`;
    if (RUN.phase === "testReady") {
      top += `<div class="phase">Essai ${k}/3</div><div class="timer">0.0</div>`;
      bottom = `<button class="btn" id="btn-sw-start">Démarrer le chrono</button>
        ${RUN.attempts.length ? `<button class="btn ghost" id="btn-test-end">Terminer ce test</button>` : ""}`;
    } else if (RUN.phase === "testRun") {
      top += `<div class="phase go">Essai ${k}/3 · tiens !</div><div class="timer" id="tm">0.0</div>`;
      bottom = `<button class="btn" id="btn-sw-stop" style="padding:3.5dvh">Stop</button>`;
    } else {
      const left = RUN.paused ? RUN.pausedLeft : remaining();
      top += `<div class="phase rest">Récupère</div><div class="timer" id="tm">${Math.ceil(left)}</div>`;
      bottom = `<div class="row"><button class="btn secondary" id="btn-skip">Essai suivant</button>
        <button class="btn ghost" id="btn-test-end">Terminer</button></div>`;
    }
  }

  openOverlay(top, bottom);
  bindRunner();
  if (typeof sensorAfterRender === "function") sensorAfterRender();
  fitZoneBottom();
}

function bindRunner() {
  const on = (id, fn) => { const el = $("#" + id); if (el) el.onclick = fn; };
  on("btn-quit", quitRunner);
  on("btn-intro-go", goFromIntro);
  on("btn-pause", togglePause);
  on("btn-skip", skip);
  on("btn-reps", () => { const st = stepAt(RUN.i); recordReps(st.b.ex, st.b.value, "self"); sfx.setDone(); afterSet(); });
  on("btn-sw-start", startStopwatch);
  on("btn-sw-stop", () => {
    clearTick();
    const t = (Date.now() - RUN.t0) / 1000;
    RUN.attempts.push(Math.round(t * 10) / 10);
    sfx.holdEnd();
    buzz(200);
    if (RUN.attempts.length >= 3) return endTestBlock();
    say(pick(LINES.rest));
    startCountdown("testRest", stepAt(RUN.i).b.rest || 45);
  });
  on("btn-test-end", () => endTestBlock());

  const feel = $("#feel");
  if (feel) {
    let f = "ok";
    feel.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      f = b.dataset.f;
      feel.querySelectorAll("button").forEach((x) => x.classList.toggle("sel", x === b));
      const hard = f === "hard" && ["A", "B", "C"].includes(RUN.day.type) && !doneToday();
      $("#feel-hint").hidden = !hard;
      $("#btn-repeat").hidden = !hard;
    };
    on("btn-done", () => endSession(f, false));
    on("btn-repeat", () => endSession(f, true));
  }
}

function endSession(feeling, repeat) {
  const day = RUN.day;
  const results = day.type === "T" ? RUN.results : null;
  const certified = !!RUN.certified;
  const reps = RUN.reps || null;
  const sens = RUN.sens;
  // % de posture seulement si la caméra t'a vu au moins la moitié du temps
  const posture = sens && sens.total > 20 && sens.total >= (sens.unseen || 0) ? { kind: sens.kind, pct: Math.round((sens.ok / sens.total) * 100) } : null;
  if (results) for (const [ex, v] of Object.entries(results)) {
    if (v > (state.records[ex] || 0) && state.records[ex]) logEvent("record", { ex, name: EXERCISES[ex].name, value: v });
    state.records[ex] = Math.max(state.records[ex] || 0, v);
  }
  RUN = null;
  keepAwake(false);
  const outcome = completeSession(day, { feeling, repeat, results, certified, reps, posture });
  if (outcome === "passed" && day.stage.photo && !(state.photos[day.stage.photo] && state.photos[day.stage.photo].passed)) {
    openPhoto(day.stage.photo);
  } else {
    closeOverlay();
    if (repeat) toast("Noté. Elle t'attend demain.");
  }
}

/* ============================================================
   Test photo
   ============================================================ */

let P = null;

function openPhoto(milestone) {
  P = { milestone, stream: null, facing: camFacing(), url: null };
  renderPhotoIntro();
}
function closePhoto() {
  stopCamera();
  if (P && P.url) URL.revokeObjectURL(P.url);
  P = null;
  closeOverlay();
}
const photoHead = () => `<div class="runner-top"><span class="kicker">${esc(MILESTONES[P.milestone].title)}</span><button class="icon-btn" id="btn-px">${icon("close")}</button></div>`;
const bindPhotoHead = () => { $("#btn-px").onclick = closePhoto; };

function renderPhotoIntro() {
  const m = MILESTONES[P.milestone];
  const prev = state.photos[P.milestone];
  const hasCam = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  openOverlay(`${photoHead()}
    <div class="runner-fig sm">${figureSVG(EXERCISES[m.ex].pose)}</div>
    ${prev ? `<div class="card ${prev.passed ? "accent" : "warn"} small" style="flex:none;margin-bottom:.8dvh"><b>${prev.passed ? "Déjà validé" : "Dernier essai à revoir"}</b> · <span class="clamp2">${esc(prev.summary || "")}</span></div>` : ""}
    <div class="kicker">Ce que Claude va regarder</div>
    <ul class="cues" style="color:inherit">${m.criteria.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`,
    `<p class="small muted" style="margin:0 0 1dvh">Téléphone posé à 2-3 m, de profil, tout le corps et le matériel dans le cadre.${foldable() ? " Pliable ? Plie-le à 90° et pose-le au sol." : ""}</p>
    ${hasCam ? `<button class="btn" id="btn-cam">Retardateur 10 s</button>` : ""}
    <div class="row" style="margin-top:.8dvh">
      <button class="btn ${hasCam ? "secondary" : ""}" id="btn-file">Choisir une photo</button>
      <button class="btn ghost" id="btn-later">Plus tard</button>
    </div>
    <input type="file" id="file" accept="image/*" hidden />`);
  bindPhotoHead();
  const cam = $("#btn-cam");
  if (cam) cam.onclick = renderCamera;
  $("#btn-file").onclick = () => $("#file").click();
  $("#file").onchange = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try { await setPhoto(f); renderPreview(); }
    catch { toast("Impossible de lire cette image."); }
  };
  $("#btn-later").onclick = closePhoto;
}

async function renderCamera() {
  openOverlay(`${photoHead()}
    <div class="cam-wrap"><video id="vid" playsinline autoplay muted></video><div class="cam-count" id="cc"></div></div>`,
    `<button class="btn" id="btn-shoot">Lancer le retardateur (10 s)</button>
    <div class="row" style="margin-top:.8dvh">
      <button class="btn ghost" id="btn-flip">Changer de caméra</button>
      <button class="btn ghost" id="btn-back">Retour</button>
    </div>`);
  bindPhotoHead();
  $("#btn-back").onclick = () => { stopCamera(); renderPhotoIntro(); };
  $("#btn-flip").onclick = async () => { P.facing = flipFacing(); await startCamera(); };
  $("#btn-shoot").onclick = shootWithTimer;
  await startCamera();
}
async function startCamera() {
  stopCamera();
  try {
    P.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: P.facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    const v = $("#vid");
    if (v) v.classList.toggle("mirrored", P.facing === "user");
    if (v) { v.srcObject = P.stream; await v.play().catch(() => {}); }
  } catch {
    toast("Caméra indisponible. Choisis plutôt une photo.");
    renderPhotoIntro();
  }
}
function stopCamera() {
  if (P && P.stream) { P.stream.getTracks().forEach((t) => t.stop()); P.stream = null; }
}
function shootWithTimer() {
  sfx.unlock();
  $("#btn-shoot").disabled = true;
  let n = 10;
  const cc = $("#cc");
  cc.textContent = n;
  sfx.tick(3);
  const iv = setInterval(async () => {
    n--;
    if (!P || !$("#vid")) return clearInterval(iv);
    if (n > 0) { cc.textContent = n; if (n <= 3) sfx.tick(n); else bell(72, 0, 0.1, 0.08); return; }
    clearInterval(iv);
    cc.textContent = "";
    sfx.go();
    const v = $("#vid");
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d").drawImage(v, 0, 0);
    stopCamera();
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
    await setPhoto(blob);
    renderPreview();
  }, 1000);
}
async function setPhoto(blob) {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  await img.decode();
  if (P.url) URL.revokeObjectURL(P.url);
  P.url = url;
  const resize = (max, q) => {
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", q);
  };
  P.full = resize(1280, 0.85);
  P.thumb = resize(200, 0.7);
  P.galId = await galleryAdd({ label: MILESTONES[P.milestone].title, dataUrl: P.full, verdict: "Pas encore analysée", kind: "posture" });
}

function renderPreview() {
  openOverlay(`${photoHead()}<img class="photo-preview" src="${P.full}" alt="Ta photo" />`,
    `<button class="btn" id="btn-analyse">${CONFIG.analyseUrl ? "Analyser ma posture" : "Vérifier moi-même"}</button>
    <button class="btn ghost" id="btn-retake">Reprendre une photo</button>`);
  bindPhotoHead();
  $("#btn-retake").onclick = renderPhotoIntro;
  $("#btn-analyse").onclick = CONFIG.analyseUrl ? analyse : () => renderSelfCheck();
}

async function analyse() {
  const m = MILESTONES[P.milestone];
  openOverlay(`${photoHead()}<img class="photo-preview" src="${P.full}" alt="" style="opacity:.6" />`,
    `<div class="spinner"></div><p class="center muted">Claude regarde ta posture…</p>`);
  bindPhotoHead();
  const r = await analysePhoto({ milestone: P.milestone, exercise: EXERCISES[m.ex].name, criteria: m.criteria, image: P.full.split(",")[1] }, 90000);
  if (!P) return;
  if (r.data) renderResult(r.data);
  else { galleryVerdict(P.galId, "Analyse impossible"); renderSelfCheck(r.error); }
}

function storePhoto(entry) {
  state.photos[P.milestone] = Object.assign({ date: today(), thumb: P.thumb }, entry);
  save();
  logEvent("photo", { milestone: P.milestone, passed: !!entry.passed, source: entry.source, verdict: entry.verdict });
  if (P.full) galleryVerdict(P.galId, entry.passed ? (entry.source === "self" ? "Validée par toi" : "Validée") : entry.verdict === "presque" ? "Presque" : "À retravailler");
  checkBadges();
}

function renderResult(data) {
  const labels = { valide: ["Posture validée", "ok"], presque: ["Presque !", "mid"], a_corriger: ["À corriger", "ko"], illisible: ["Photo difficile à lire", "ko"] };
  const [label, cls] = labels[data.verdict] || labels.a_corriger;
  const passed = data.verdict === "valide";
  if (passed) sfx.success(); else sfx.fail();
  if (data.verdict === "illisible") galleryVerdict(P.galId, "Photo illisible");
  else storePhoto({ verdict: data.verdict, summary: data.summary, criteria: data.criteria, tips: data.tips, source: "claude", passed });
  const stageIdx = STAGES.findIndex((x) => x.photo === P.milestone);
  const canConso = data.verdict === "a_corriger" && stageIdx >= 0 && state.stagePassed[STAGES[stageIdx].id] && state.pos.stage <= stageIdx + 1;
  const crit = (data.criteria || [])
    .map((c) => `<li><span class="mark ${c.ok ? "ok" : "ko"}">${c.ok ? icon("check") : icon("cross")}</span><div><b>${esc(c.label)}</b> <span class="muted">${esc(c.comment)}</span></div></li>`)
    .join("");
  const tips = (data.tips || []).slice(0, 2).map((t) => `<li>${esc(t)}</li>`).join("");
  openOverlay(`${photoHead()}
    <div class="photo-row"><img src="${P.full}" alt=""><div><div class="verdict ${cls}">${label}</div><p class="small" style="margin:0">${esc(data.summary)}</p></div></div>
    <div class="scroll-soft" style="margin-top:.8dvh"><ul class="checklist">${crit}</ul>
    ${tips ? `<div class="kicker">Conseils</div><ul class="cues" style="color:inherit">${tips}</ul>` : ""}</div>`,
    `${canConso ? `<p class="small muted" style="margin:0 0 .8dvh">Tenue réussie mais posture à reprendre : consolide une semaine, ou continue avec ces conseils.</p>
      <button class="btn" id="btn-conso">Consolider une semaine</button>` : ""}
    <div class="row" style="margin-top:.8dvh">
      <button class="btn ${canConso ? "secondary" : ""}" id="btn-close">${passed ? "Super" : canConso ? "Continuer" : "Compris"}</button>
      ${passed ? "" : `<button class="btn ghost" id="btn-again">Nouvelle photo</button>`}
    </div>`);
  bindPhotoHead();
  $("#btn-close").onclick = closePhoto;
  const a = $("#btn-again");
  if (a) a.onclick = renderPhotoIntro;
  const cb = $("#btn-conso");
  if (cb) cb.onclick = () => { consolidate(stageIdx); toast("Semaine de consolidation ajoutée"); closePhoto(); };
}

function renderSelfCheck(errorMsg) {
  const m = MILESTONES[P.milestone];
  openOverlay(`${photoHead()}
    <div class="photo-row"><img src="${P.full}" alt=""><div style="flex:1;height:14dvh;color:var(--text)">${figureSVG(EXERCISES[m.ex].pose)}</div></div>
    ${errorMsg ? `<p class="small" style="color:var(--warn);margin:.8dvh 0">L'analyse automatique n'a pas marché (${esc(errorMsg)}). Vérifie toi-même, ou réessaie plus tard.</p>` : `<p class="small muted" style="margin:.8dvh 0">Compare avec la posture de référence et coche ce qui est bon.</p>`}
    <ul class="checklist" id="sc">${m.criteria.map((c, i) => `<li><label><input type="checkbox" data-i="${i}"><span>${esc(c)}</span></label></li>`).join("")}</ul>`,
    `<button class="btn" id="btn-self-ok" disabled>Tout est bon, je valide</button>
    <div class="row" style="margin-top:.8dvh">
      ${errorMsg ? `<button class="btn secondary" id="btn-retry">Réessayer</button>` : ""}
      <button class="btn ghost" id="btn-self-later">Plus tard</button>
    </div>`);
  bindPhotoHead();
  const boxes = [...document.querySelectorAll("#sc input")];
  boxes.forEach((b) => (b.onchange = () => ($("#btn-self-ok").disabled = !boxes.every((x) => x.checked))));
  $("#btn-self-ok").onclick = () => {
    storePhoto({ verdict: "valide", summary: "Validé en auto-évaluation.", source: "self", passed: true });
    sfx.success();
    closePhoto();
  };
  const r = $("#btn-retry");
  if (r) r.onclick = analyse;
  $("#btn-self-later").onclick = closePhoto;
}

/* ============================================================
   Réglages
   ============================================================ */

function openSettings() {
  const code = () => btoa(unescape(encodeURIComponent(JSON.stringify({ ...state, photos: Object.fromEntries(Object.entries(state.photos).map(([k, v]) => [k, { ...v, thumb: null }])) }))));
  openOverlay(`
    <div class="runner-top"><h2 style="margin:0">Réglages</h2><button class="icon-btn" id="x">${icon("close")}</button></div>
    <div class="set-cards">
    <div class="card set-card"><div class="kicker">Sons et voix</div>
      <div class="setting"><span>Sons</span><input type="checkbox" id="s-sound" ${state.settings.sound ? "checked" : ""}></div>
      <div class="setting"><span>Voix${frVoice ? ` <span class="tiny muted">(${esc(frVoice.name)})</span>` : ""}</span><input type="checkbox" id="s-voice" ${state.settings.voice ? "checked" : ""}></div>
      <button class="btn ghost" id="s-test">Tester les sons et la voix</button></div>
    <div class="card set-card"><div class="kicker">Pause</div>
      <div class="setting"><span>Mode vacances <span class="tiny muted">(série en pause)</span></span><input type="checkbox" id="s-vac" ${onVacation() ? "checked" : ""}></div></div>
    <div class="card set-card"><div class="kicker">Sauvegarde</div>
      <p class="small muted" style="margin:.4dvh 0 1.4dvh;line-height:1.55">Ta progression reste sur ce téléphone. Pour changer d'appareil, copie le code et colle-le sur l'autre.</p>
      <div class="row"><button class="btn secondary" id="s-copy">Copier le code</button><button class="btn secondary" id="s-show">Restaurer</button></div>
      <div id="s-rest" hidden style="margin-top:.8dvh"><textarea id="s-import" placeholder="Colle ici un code de sauvegarde"></textarea>
        <button class="btn" id="s-restore" style="margin-top:.6dvh">Restaurer ce code</button></div></div>
    </div>`,
    `<button class="btn ghost" id="s-reset" style="color:var(--warn)">Tout effacer et recommencer</button>
    <div class="set-foot"><span class="tiny muted">calli-dami · du L-sit à la full planche</span><button class="coach-btn" id="s-coach" aria-label="Espace coach">${icon("lock")}</button></div>
    <div id="s-coach-box" class="coach-box" hidden><input type="text" class="secret" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore id="s-code" placeholder="Code coach"><button class="btn" id="s-code-go">Entrer</button></div>`);
  $("#x").onclick = closeOverlay;
  $("#s-coach").onclick = () => { const bx = $("#s-coach-box"); bx.hidden = !bx.hidden; if (!bx.hidden) $("#s-code").focus(); };
  const coachGo = async () => {
    const code = $("#s-code").value.trim();
    if (!code) return;
    $("#s-code-go").disabled = true;
    try {
      const r = await coachCall({ action: "admin_get", code });
      if (r.error) throw new Error(r.error);
      sessionStorage.setItem("calldam.coach", code);
      location.href = "coach.html";
    } catch { toast("Code incorrect"); $("#s-code-go").disabled = false; }
  };
  $("#s-code-go").onclick = coachGo;
  $("#s-code").onkeydown = (e) => { if (e.key === "Enter") coachGo(); };
  $("#s-sound").onchange = (e) => { state.settings.sound = e.target.checked; save(); };
  $("#s-voice").onchange = (e) => { state.settings.voice = e.target.checked; save(); };
  $("#s-vac").onchange = (e) => { setVacation(e.target.checked); };
  $("#s-test").onclick = () => { sfx.unlock(); sfx.sessionEnd(); say(pick(LINES.end)); };
  $("#s-copy").onclick = async () => {
    try { await navigator.clipboard.writeText(code()); toast("Code copié"); }
    catch { toast("Copie impossible sur ce navigateur"); }
  };
  $("#s-show").onclick = () => { $("#s-rest").hidden = false; };
  $("#s-restore").onclick = () => {
    try {
      const data = JSON.parse(decodeURIComponent(escape(atob($("#s-import").value.trim()))));
      if (!data || !data.pos) throw 0;
      state = Object.assign(defaultState(), data);
      save();
      toast("Progression restaurée");
      closeOverlay();
    } catch { toast("Ce code n'est pas valide"); }
  };
  let armed = false;
  $("#s-reset").onclick = (e) => {
    if (!armed) { armed = true; e.target.textContent = "Touche encore : tout sera effacé, photos comprises"; return; }
    e.target.disabled = true;
    state = defaultState();
    save();
    galleryClear().finally(closeOverlay);
  };
}

/* ============================================================
   Démarrage
   ============================================================ */

// Chaque action a son son : petit « toc » doux sur tous les boutons, onglets et cases
document.addEventListener("click", (e) => {
  const el = e.target.closest("button, a, label, input[type=checkbox], [role=button], [data-day], [data-stage]");
  if (!el || el.closest("[data-quiet]") || el.disabled) return;
  bell(el.closest("#tabs") ? 81 : 88, 0, 0.09, 0.07);
}, true);

$("#btn-settings").innerHTML = icon("sliders");
document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
makeStars();
updateFlex();
window.addEventListener("resize", updateFlex);
if (navigator.devicePosture && navigator.devicePosture.addEventListener) navigator.devicePosture.addEventListener("change", updateFlex);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    if (RUN) keepAwake(true);
    else if (overlay.hidden) render();
  }
});
render();
flushOutbox().finally(() => { if (state.startedAt) syncMessages(); });
