"use strict";

/* ---------- État et stockage ---------- */

const STORE_KEY = "calldam.v2";
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function defaultState() {
  return {
    startedAt: null,
    pos: { stage: 0, week: 0, day: 1 }, // position dans le programme
    earlyTest: false,                   // test anticipé demandé
    stagePassed: {},                    // palier -> date de validation
    history: [],                        // { date, at, stage, week, day, kind, feeling, results, extra }
    activity: {},                       // "AAAA-MM-JJ" -> true
    records: {},                        // exercice -> meilleure tenue (s)
    badges: {},                         // id -> date
    photos: {},                         // jalon -> résultat
    early: 0,
    settings: { sound: true, voice: true },
  };
}

let state = load();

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
const fmtDate = (k) => { const [y, m, d] = k.split("-"); return `${+d}/${+m}`; };

function streak() {
  const d = new Date();
  if (!state.activity[dateKey(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (state.activity[dateKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

const sessionsDone = () => state.history.filter((h) => !h.extra).length;
const doneToday = () => state.history.some((h) => h.date === today() && !h.extra);
const finished = () => state.pos.stage >= STAGES.length;
const PHASE1_WEEKS = STAGES.filter((s) => s.phase === 1).reduce((a, s) => a + s.plannedWeeks, 0);

/* ---------- Construction des séances ---------- */

const DAY_LETTERS = { A: "Planche", B: "Barre et gainage", C: "Mixte", T: "Test", R: "Repos actif" };

// Type de séance pour une position donnée
function dayType(pos) {
  const st = STAGES[pos.stage];
  if (pos.day === 7) return "R";
  if (pos.day === 6) return pos.week >= st.plannedWeeks - 1 && !state.stagePassed[st.id] ? "T" : "C";
  return pos.day % 2 === 1 ? "A" : "B";
}

function testBlocks(st) {
  const warm = [H("wrist", 1, 45, 0), R("scap", 1, 10, 20)];
  return [...warm, ...st.tests.map((t) => T(t.ex, t.target))];
}

// Séance pour une position (ou la séance du jour si pos est omis)
function sessionAt(pos = state.pos, { early = false } = {}) {
  let p = { ...pos };
  let maintenance = false;
  if (p.stage >= STAGES.length) { // programme fini : entretien sur le dernier palier
    maintenance = true;
    p = { stage: STAGES.length - 1, week: 99, day: pos.day };
  }
  const st = STAGES[p.stage];
  const tmpl = st.weeks[Math.min(p.week, st.weeks.length - 1)];
  const type = early ? "T" : maintenance && p.day === 6 ? "C" : dayType(p);
  const blocks = type === "T" ? testBlocks(st) : type === "R" ? REST_DAY : tmpl[type];
  const consolidation = !maintenance && p.week >= st.plannedWeeks;
  return {
    pos: p, stage: st, stageIndex: p.stage, type, blocks, early, maintenance, consolidation,
    title: type === "T" ? `Test : ${st.title}` : `${DAY_LETTERS[type]}`,
  };
}
const todaySession = () => sessionAt(state.pos, { early: state.earlyTest });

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

/* ---------- Progression adaptative ---------- */

function sessionsInStage(i = state.pos.stage) {
  return state.history.filter((h) => h.stage === i && !h.extra && h.kind !== "R");
}

// Proposer un test anticipé : au moins 4 séances dans le palier et les 2 dernières jugées faciles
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

// Enregistre une séance terminée et fait avancer le programme
function completeSession(s, { feeling, repeat = false, results = null }) {
  const now = new Date();
  state.activity[today()] = true;
  const extra = doneToday();
  const entry = { date: today(), at: now.toISOString(), stage: s.stageIndex, week: s.pos.week, day: s.pos.day, kind: s.type, feeling, extra, early: s.early };
  let outcome = null;

  if (s.type === "T" && results) {
    entry.results = results;
    const passed = s.stage.tests.every((t) => (results[t.ex] || 0) >= t.target);
    outcome = passed ? "passed" : "failed";
    entry.passed = passed;
    if (passed) {
      state.stagePassed[s.stage.id] = today();
    }
    if (!s.maintenance) {
      if (s.early) {
        state.earlyTest = false;
        if (passed) state.pos = { stage: s.stageIndex + 1, week: 0, day: 1 };
      } else {
        advance(); // jour 6 -> jour 7, puis palier suivant ou semaine de consolidation
      }
    }
  } else if (!repeat && !s.maintenance) {
    advance();
  } else if (s.maintenance && !repeat) {
    state.pos.day = (state.pos.day % 7) + 1;
  }

  if (!extra && now.getHours() < 8) state.early = (state.early || 0) + 1;
  state.history.push(entry);
  save();
  checkBadges();
  return outcome;
}

// Revenir consolider un palier (après un test photo à revoir)
function consolidate(stageIndex) {
  const st = STAGES[stageIndex];
  delete state.stagePassed[st.id];
  delete state.badges["stage_" + st.id];
  state.pos = { stage: stageIndex, week: st.plannedWeeks, day: 1 };
  state.earlyTest = false;
  save();
}

/* ---------- Badges ---------- */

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
  for (const s of STAGES) give("stage_" + s.id, !!state.stagePassed[s.id]);
  give("early_test", state.history.some((h) => h.early && h.passed));
  give("photo_ok", Object.values(state.photos).some((p) => p.passed && p.source === "claude"));
  if (got.length) {
    save();
    const names = got.map((id) => BADGES.find((b) => b.id === id)?.name).filter(Boolean);
    toast(`Nouveau badge : ${names.join(", ")}`);
  }
  return got;
}

/* ---------- Petits utilitaires d'interface ---------- */

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3500);
}

let audioCtx;
function beep(freq = 880, dur = 0.12, vol = 0.25) {
  if (!state.settings.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.frequency.value = freq;
    o.type = "sine";
    g.gain.setValueAtTime(vol, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + dur + 0.02);
  } catch {}
}
function say(text) {
  if (!state.settings.voice || !("speechSynthesis" in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "fr-FR";
    u.rate = 1.05;
    speechSynthesis.speak(u);
  } catch {}
}
function buzz(p) { try { navigator.vibrate && navigator.vibrate(p); } catch {} }

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && "wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen");
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}

const overlay = $("#overlay");
function openOverlay(html) {
  overlay.innerHTML = `<div class="overlay-inner">${html}</div>`;
  overlay.hidden = false;
  overlay.scrollTop = 0;
  document.body.style.overflow = "hidden";
}
function closeOverlay() {
  overlay.hidden = true;
  overlay.innerHTML = "";
  document.body.style.overflow = "";
  render();
}


/* ---------- Vues principales ---------- */

let tab = "today";
$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-tab]");
  if (!b) return;
  tab = b.dataset.tab;
  render();
  window.scrollTo(0, 0);
});
$("#btn-settings").addEventListener("click", openSettings);

function render() {
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  const v = $("#view");
  if (!state.startedAt) { v.innerHTML = welcomeView(); bindWelcome(); return; }
  if (tab === "today") { v.innerHTML = todayView(); bindToday(); }
  else if (tab === "program") { v.innerHTML = programView(); bindProgram(); }
  else { v.innerHTML = progressView(); }
}

function welcomeView() {
  return `
    <div class="card accent gift">
      <div class="kicker">Pour ${esc(CONFIG.name)}</div>
      <p>${esc(CONFIG.giftMessage)}</p>
      <p class="from">${esc(CONFIG.giftFrom)}</p>
    </div>
    <div class="card">
      <div class="runner-fig">${figureSVG("adv")}</div>
      <h2>Comment ça marche</h2>
      <ul class="cues" style="color:inherit">
        <li>Chaque jour, une séance d'environ 5 minutes avec un minuteur guidé.</li>
        <li>Phase 1, environ 3 mois : L-sit, puis tuck et advanced tuck planche.</li>
        <li>Phase 2, sans date : straddle puis full planche.</li>
        <li>Tu passes au palier suivant en réussissant un test, pas à une date fixe. Trop facile ? Passe le test plus tôt. Pas encore ? Une semaine de consolidation et on retente.</li>
        <li>Aux étapes clés, une photo de ta posture : Claude la corrige.</li>
      </ul>
      <p class="small muted">Il te faut les parallettes et la barre de traction. Ajoute cette page à l'écran d'accueil (Partager, puis « Sur l'écran d'accueil ») et ouvre-la toujours depuis là : ta progression reste sur ce téléphone.</p>
      <button class="btn" id="btn-start">C'est parti</button>
    </div>`;
}
function bindWelcome() {
  $("#btn-start").onclick = () => {
    state.startedAt = new Date().toISOString();
    save();
    render();
  };
}

function pendingMilestone() {
  for (const s of STAGES) {
    if (s.photo && state.stagePassed[s.id] && !state.photos[s.photo]) return s.photo;
  }
  return null;
}

function blockList(blocks) {
  return `<ul class="block-list">${blocks
    .map((b) => `<li><div class="mini">${figureSVG(EXERCISES[b.ex].pose)}</div>
      <div class="what">${esc(EXERCISES[b.ex].name)}</div><div class="dose">${dose(b)}</div></li>`)
    .join("")}</ul>`;
}

function sessionCard(s, { compact = false } = {}) {
  const st = s.stage;
  const where = s.maintenance ? "Entretien" : `Palier ${s.stageIndex + 1} · ${esc(st.title)} · semaine ${s.pos.week + 1}`;
  let note = "";
  if (s.type === "T") note = `<p class="small">Test du palier : ${st.tests.map((t) => `${esc(EXERCISES[t.ex].name)} ${t.target} s`).join(" et ")}. 3 essais chacun, chrono en main.${st.photo ? " Ensuite, une photo de ta posture." : ""}</p>`;
  else if (s.type === "R") note = `<p class="small muted">Facultatif mais conseillé : ça compte pour ta série.</p>`;
  else if (s.type === "B") note = `<p class="small muted">Séance à la barre de traction : elle repose les poignets et équilibre les épaules.</p>`;
  const conso = s.consolidation && s.type !== "T" ? `<p class="small">Semaine de consolidation : on renforce, puis nouveau test au jour 6.</p>` : "";
  return `
    <div class="kicker">${where} · ${fmtDur(sessionSeconds(s))}</div>
    <h1>${esc(s.title)}</h1>
    ${compact ? "" : `<p class="muted">${esc(st.goal)}</p>`}
    ${conso}${note}
    ${blockList(s.blocks)}`;
}

function todayView() {
  const st = streak();
  const nb = Object.keys(state.badges).length;
  const n = sessionsDone();
  let html = `
    <div class="stats">
      <div class="stat"><b>${n}</b><span>séance${n > 1 ? "s" : ""}</span></div>
      <div class="stat"><b>${st}</b><span>jour${st > 1 ? "s" : ""} de série</span></div>
      <div class="stat"><b>${nb}</b><span>badge${nb > 1 ? "s" : ""}</span></div>
    </div>`;

  const pm = pendingMilestone();
  if (pm) {
    html += `<div class="card warn"><h3>${esc(MILESTONES[pm].title)}</h3>
      <p class="small">Palier validé, il reste la photo de ta posture.</p>
      <button class="btn" data-photo="${pm}">Prendre la photo</button></div>`;
  }

  if (finished()) {
    html += `<div class="card accent"><h2>Full planche validée</h2>
      <p>Chapeau ${esc(CONFIG.name)}. Les séances continuent en mode entretien.</p></div>`;
  }

  const s = todaySession();
  if (!doneToday() && suggestEarlyTest()) {
    html += `<div class="card accent"><h3>Ça a l'air facile</h3>
      <p class="small">Tes deux dernières séances étaient faciles. Tu peux passer le test du palier maintenant : si tu le réussis, tu passes directement à la suite. Sinon, tu reprends où tu en étais.</p>
      <button class="btn secondary" id="btn-early">Passer le test aujourd'hui</button></div>`;
  }

  if (doneToday()) {
    html += `<div class="card accent"><h2>Séance du jour faite ✓</h2>
      <p>À demain pour la suite. La régularité fait tout.</p></div>
      <div class="card">${sessionCard(s, { compact: true })}
      <button class="btn ghost" id="btn-go">Faire cette séance maintenant quand même</button></div>`;
  } else {
    html += `<div class="card">${sessionCard(s)}
      <button class="btn" id="btn-go">Commencer la séance</button>
      ${s.type === "R" ? `<button class="btn ghost" id="btn-rest-done">Marquer le repos comme fait</button>` : ""}
      </div>`;
  }
  return html;
}
function bindToday() {
  const go = $("#btn-go");
  if (go) go.onclick = () => runSession(todaySession());
  const rd = $("#btn-rest-done");
  if (rd) rd.onclick = () => { completeSession(todaySession(), { feeling: "ok" }); render(); };
  const e = $("#btn-early");
  if (e) e.onclick = () => { state.earlyTest = true; save(); render(); };
  document.querySelectorAll("[data-photo]").forEach((b) => (b.onclick = () => openPhoto(b.dataset.photo)));
}

function stageStatus(i) {
  const s = STAGES[i];
  if (state.stagePassed[s.id]) return { cls: "done", label: `Validé le ${fmtDate(state.stagePassed[s.id])}` };
  if (i === state.pos.stage) {
    const w = state.pos.week + 1;
    return { cls: "current", label: w > s.plannedWeeks ? `En cours · consolidation (semaine ${w})` : `En cours · semaine ${w} sur ${s.plannedWeeks} prévues` };
  }
  return { cls: "", label: s.phase === 1 ? `Environ ${s.plannedWeeks} semaines` : "Sans date" };
}

function programView() {
  const cur = state.pos.stage;
  let html = `<h1>Programme</h1>
    <p class="small muted">Tu avances palier par palier. Chaque palier se termine par un test : réussi, tu passes au suivant ; pas encore, une semaine de consolidation et on retente. Si c'est trop facile, tu peux passer le test plus tôt.</p>`;
  let phase = 0;
  STAGES.forEach((s, i) => {
    if (s.phase !== phase) {
      phase = s.phase;
      html += phase === 1
        ? `<h2 style="margin-top:18px">Phase 1 · environ ${Math.round(PHASE1_WEEKS / 4.3)} mois</h2>`
        : `<h2 style="margin-top:18px">Phase 2 · vers la full planche</h2>
           <p class="small muted">Pas de date ici : pour la plupart des gens, la full planche demande encore 1 à 2 ans de travail régulier. Chaque palier compte.</p>`;
    }
    const stt = stageStatus(i);
    const crit = s.tests.map((t) => `${EXERCISES[t.ex].name} ${t.target} s`).join(" + ");
    html += `<div class="card stage ${stt.cls}" data-stage="${i}">
      <div class="stage-head"><span class="stage-num">${state.stagePassed[s.id] ? "✓" : i + 1}</span>
        <div><h3 style="margin:0">${esc(s.title)}</h3><div class="small muted">${esc(stt.label)}</div></div></div>
      <p class="small" style="margin:8px 0 0">Test : ${esc(crit)}${s.photo ? " · photo" : ""}</p>`;
    if (i === cur && !finished()) {
      const days = [1, 2, 3, 4, 5, 6, 7].map((d) => {
        const t = state.earlyTest && d === state.pos.day ? "T" : dayType({ ...state.pos, day: d });
        const cls = ["day", d < state.pos.day ? "done" : "", d === state.pos.day ? "current" : "", t === "T" ? "test" : "", t === "R" ? "rest" : ""].join(" ");
        return `<button class="${cls}" data-day="${d}" aria-label="Jour ${d}">${t === "R" ? "–" : t}</button>`;
      }).join("");
      html += `<div class="days" style="margin-top:12px">${days}</div>
        <p class="small muted" style="margin:8px 0 0">A planche · B barre · C mixte · T test · – repos</p>
        ${canEarlyTest() ? `<button class="btn secondary" id="btn-early" style="margin-top:12px">Je me sens prêt : passer le test</button>` : ""}`;
    }
    html += `</div>`;
  });
  return html;
}
function bindProgram() {
  document.querySelectorAll("[data-day]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); previewDay(+b.dataset.day); }));
  document.querySelectorAll("[data-stage]").forEach((c) => (c.onclick = () => previewStage(+c.dataset.stage)));
  const e = $("#btn-early");
  if (e) e.onclick = (ev) => { ev.stopPropagation(); state.earlyTest = true; save(); tab = "today"; render(); toast("Test prévu pour ta prochaine séance"); };
}
function previewDay(d) {
  const isToday = d === state.pos.day;
  const s = isToday ? todaySession() : sessionAt({ ...state.pos, day: d });
  openOverlay(`
    <div class="runner-top"><span class="kicker">Aperçu · jour ${d}</span><button class="icon-btn" id="x">✕</button></div>
    ${sessionCard(s)}
    <div class="runner-actions">
      ${isToday ? `<button class="btn" id="btn-run">Faire cette séance</button>`
        : `<p class="small muted" style="text-align:center">${d < state.pos.day ? "Séance déjà faite." : "Cette séance arrive bientôt."}</p>`}
    </div>`);
  $("#x").onclick = closeOverlay;
  const r = $("#btn-run");
  if (r) r.onclick = () => runSession(s);
}
function previewStage(i) {
  const s = STAGES[i];
  const w = s.weeks[0];
  const p = s.photo ? state.photos[s.photo] : null;
  openOverlay(`
    <div class="runner-top"><span class="kicker">Palier ${i + 1}</span><button class="icon-btn" id="x">✕</button></div>
    <h1>${esc(s.title)}</h1>
    <p class="muted">${esc(s.goal)}</p>
    <div class="runner-fig">${figureSVG(EXERCISES[s.tests[s.tests.length - 1].ex].pose)}</div>
    <h3>Séance planche (exemple)</h3>${blockList(w.A)}
    <h3>Séance barre (exemple)</h3>${blockList(w.B)}
    ${p ? `<button class="btn secondary" id="btn-photo">Revoir le test photo</button>` : ""}`);
  $("#x").onclick = closeOverlay;
  const b = $("#btn-photo");
  if (b) b.onclick = () => openPhoto(s.photo);
}

function progressView() {
  const st = streak();
  const n = sessionsDone();
  const keys = ["lsit", "lean", "frog", "tuck", "adv", "oneLeg", "straddle", "full", "tuckFL"];
  const recs = keys
    .filter((k) => state.records[k])
    .map((k) => `<li><div class="mini">${figureSVG(EXERCISES[k].pose)}</div><div class="what">${esc(EXERCISES[k].name)}</div><div class="dose"><b>${state.records[k]} s</b></div></li>`)
    .join("");

  const cal = [];
  const d = new Date();
  d.setDate(d.getDate() - 27);
  for (let i = 0; i < 28; i++) {
    cal.push(`<span class="${state.activity[dateKey(d)] ? "on" : ""}" title="${dateKey(d)}"></span>`);
    d.setDate(d.getDate() + 1);
  }

  const tests = state.history.filter((h) => h.kind === "T" && h.results).slice(-6).reverse()
    .map((h) => `<li><div class="what">${esc(STAGES[h.stage].title)}<br><span class="small muted">${fmtDate(h.date)} · ${Object.entries(h.results).map(([k, v]) => `${esc(EXERCISES[k].name)} ${v} s`).join(", ")}</span></div><div class="dose">${h.passed ? "✓ réussi" : "à retenter"}</div></li>`)
    .join("");

  const photos = Object.entries(MILESTONES)
    .filter(([k]) => state.photos[k])
    .map(([k, m]) => {
      const p = state.photos[k];
      return `<li><div class="mini">${p.thumb ? `<img src="${p.thumb}" alt="" style="width:64px;border-radius:8px">` : figureSVG(EXERCISES[m.ex].pose)}</div>
        <div class="what">${esc(m.title.replace("Test photo : ", ""))}<br><span class="small muted">${esc(p.summary || "")}</span></div>
        <div class="dose">${p.passed ? "✓" : "à revoir"}</div></li>`;
    })
    .join("");

  const done = Object.keys(state.stagePassed).length;
  const badges = BADGES.map((b) => {
    const got = state.badges[b.id];
    return `<div class="badge ${got ? "got" : ""}" title="${esc(b.desc)}"><div class="medal">${esc(b.icon)}</div>
      <div class="bname">${esc(b.name)}</div><div class="small muted">${got ? "obtenu" : esc(b.desc)}</div></div>`;
  }).join("");

  return `<h1>Progrès</h1>
    <div class="card">
      <div class="kicker">Paliers validés</div>
      <div class="progress-bar"><span style="width:${Math.round((done / STAGES.length) * 100)}%"></span></div>
      <p class="small muted">${done} sur ${STAGES.length} · ${n} séance${n > 1 ? "s" : ""} · série actuelle : ${st} jour${st > 1 ? "s" : ""}</p>
      <div class="kicker" style="margin-top:12px">4 dernières semaines</div>
      <div class="calendar">${cal.join("")}</div>
    </div>
    <div class="card"><h2>Records</h2>
      ${recs ? `<ul class="block-list">${recs}</ul>` : `<p class="muted small">Tes meilleures tenues apparaîtront ici.</p>`}
    </div>
    ${tests ? `<div class="card"><h2>Derniers tests</h2><ul class="block-list">${tests}</ul></div>` : ""}
    ${photos ? `<div class="card"><h2>Tests photo</h2><ul class="block-list">${photos}</ul></div>` : ""}
    <h2>Badges</h2>
    <div class="badges">${badges}</div>`;
}

/* ---------- Lecteur de séance ---------- */

let RUN = null; // état du lecteur

function runSession(day) {
  const steps = [];
  day.blocks.forEach((b, bi) => {
    const n = b.kind === "test" ? 1 : b.sets;
    for (let s = 1; s <= n; s++) steps.push({ b, bi, s });
  });
  RUN = { day, steps, i: 0, phase: "intro", t0: 0, dur: 0, paused: false, pausedLeft: 0, attempts: [], results: {}, timer: null, quitArmed: false };
  keepAwake(true);
  renderRunner();
}

function stepAt(i) { return RUN.steps[i]; }
function clearTick() { if (RUN?.timer) { clearInterval(RUN.timer); RUN.timer = null; } }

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
  beep(1200, 0.2);
  say("Go");
  RUN.timer = setInterval(() => {
    const el = $("#tm");
    if (el) el.textContent = ((Date.now() - RUN.t0) / 1000).toFixed(1);
  }, 100);
}

function remaining() { return Math.max(0, RUN.dur - (Date.now() - RUN.t0) / 1000); }

function tick() {
  if (!RUN || RUN.paused) return;
  const left = remaining();
  const sec = Math.ceil(left);
  const el = $("#tm");
  if (el) el.textContent = sec;
  if (sec !== RUN.lastSec) {
    RUN.lastSec = sec;
    if (RUN.phase === "prep" && sec > 0) beep(660, 0.1);
    if ((RUN.phase === "rest" || RUN.phase === "testRest") && sec <= 3 && sec > 0) beep(660, 0.1);
    if (RUN.phase === "hold" && sec <= 3 && sec > 0) beep(990, 0.06, 0.15);
  }
  if (left <= 0) {
    clearTick();
    onPhaseEnd();
  }
}

function onPhaseEnd() {
  const st = stepAt(RUN.i);
  if (RUN.phase === "prep") {
    beep(1200, 0.25);
    buzz(150);
    say("Go");
    startCountdown("hold", st.b.value);
  } else if (RUN.phase === "hold") {
    beep(520, 0.45);
    buzz([200, 80, 200]);
    const ex = st.b.ex;
    if (!["wrist", "stretch", "hollow", "hang"].includes(ex)) {
      state.records[ex] = Math.max(state.records[ex] || 0, st.b.value);
    }
    afterSet();
  } else if (RUN.phase === "rest") {
    nextStep();
  } else if (RUN.phase === "testRest") {
    RUN.phase = "testReady";
    renderRunner();
  }
}

function afterSet() {
  const st = stepAt(RUN.i);
  const nxt = stepAt(RUN.i + 1);
  if (!nxt) return finishRunner();
  if (nxt.bi === st.bi && st.b.rest > 0) {
    say("Repos");
    startCountdown("rest", st.b.rest);
  } else {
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
  const st = stepAt(RUN.i);
  beep(0, 0.001, 0.0001); // débloque l'audio sur iOS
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
  // On passe toute la série en cours
  afterSet();
}

function togglePause() {
  if (!RUN.timer && !RUN.paused) return;
  if (!RUN.paused) {
    RUN.paused = true;
    RUN.pausedLeft = remaining();
    clearTick();
  } else {
    RUN.paused = false;
    RUN.t0 = Date.now() - (RUN.dur - RUN.pausedLeft) * 1000;
    RUN.timer = setInterval(tick, 100);
  }
  renderRunner();
}

function quitRunner() {
  if (!RUN.quitArmed) {
    RUN.quitArmed = true;
    const q = $("#btn-quit");
    if (q) q.textContent = "Quitter ?";
    setTimeout(() => { if (RUN) { RUN.quitArmed = false; const q2 = $("#btn-quit"); if (q2) q2.textContent = "✕"; } }, 2500);
    return;
  }
  clearTick();
  RUN = null;
  keepAwake(false);
  closeOverlay();
}

// Fin d'un exercice testé : on garde la meilleure tenue et on passe à la suite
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
  beep(880, 0.15); setTimeout(() => beep(1320, 0.3), 180);
  say("Séance terminée. Bravo !");
  renderRunner();
}

function renderRunner() {
  if (!RUN) return;
  const { day, steps } = RUN;
  const st = stepAt(RUN.i) || steps[steps.length - 1];
  const ex = EXERCISES[st.b.ex];
  const prog = steps.map((_, k) => `<span class="${k < RUN.i || RUN.phase === "finish" ? "on" : ""}"></span>`).join("");
  const top = `<div class="runner-top"><span class="kicker">${esc(day.title)}</span>
    <button class="icon-btn" id="btn-quit">✕</button></div><div class="runner-progress">${prog}</div>`;
  const setLabel = st.b.sets > 1 && st.b.kind !== "test" ? ` · série ${st.s}/${st.b.sets}` : "";
  const nextInfo = () => {
    const n = stepAt(RUN.i + 1);
    if (!n) return "Dernière série";
    if (n.bi === st.bi) return `Ensuite : série ${n.s}/${n.b.sets}`;
    return `Ensuite : ${EXERCISES[n.b.ex].name}`;
  };
  let body = "";

  if (RUN.phase === "finish") {
    const isTest = day.type === "T";
    const lastEx = day.blocks[day.blocks.length - 1].ex;
    let res = "";
    if (isTest) {
      const rows = day.stage.tests.map((t) => {
        const v = RUN.results[t.ex] || 0;
        return `<li><span class="mark ${v >= t.target ? "ok" : "ko"}">${v >= t.target ? "✓" : "✗"}</span><div><b>${esc(EXERCISES[t.ex].name)}</b> : ${v} s <span class="muted">(objectif ${t.target} s)</span></div></li>`;
      }).join("");
      const pass = day.stage.tests.every((t) => (RUN.results[t.ex] || 0) >= t.target);
      res = `<ul class="checklist">${rows}</ul>
        <div class="card ${pass ? "accent" : "warn"} small">${pass
          ? `<b>Palier validé !</b> ${day.early ? "Tu passes directement au palier suivant." : "Le palier suivant commence après le repos de demain."}`
          : day.early ? "Pas encore : tu reprends tes séances là où tu en étais. Tu pourras retenter plus tard."
          : "Pas encore : une semaine de consolidation, puis on retente le test. C'est normal, chacun son rythme."}</div>`;
    }
    body = `
      <div class="runner-fig">${figureSVG(EXERCISES[isTest ? lastEx : day.blocks.find((b) => b.ex !== "wrist")?.ex || "lsit"].pose)}</div>
      <h1 style="text-align:center">${isTest ? "Test terminé" : "Séance terminée"}</h1>
      ${res}
      <p style="text-align:center" class="muted">Comment c'était ?</p>
      <div class="feel" id="feel">
        <button data-f="easy">Facile</button><button data-f="ok" class="sel">Bien</button><button data-f="hard">Trop dur</button>
      </div>
      <p class="small muted" id="feel-hint" hidden>Pas de souci : tu peux la refaire demain avant de passer à la suite. La progression se fait aussi comme ça.</p>
      <div class="runner-actions">
        <button class="btn" id="btn-done">Valider la séance</button>
        <button class="btn ghost" id="btn-repeat" hidden>Je la refais demain</button>
      </div>`;
  } else if (RUN.phase === "intro") {
    body = `
      <div class="kicker">${esc(ex.name)}${st.b.kind === "test" ? " · test" : ""}</div>
      <h1>${st.b.kind === "test" ? "Tenue maximale" : dose(st.b)}</h1>
      <div class="runner-fig">${figureSVG(ex.pose)}</div>
      <ol class="cues">${ex.cues.map((c) => `<li>${esc(c)}</li>`).join("")}</ol>
      ${st.b.kind === "test" ? `<p class="small">3 essais. Démarre le chrono quand tu es en position, arrête-le dès que la posture se dégrade.</p>` : ""}
      <div class="runner-actions"><button class="btn" id="btn-intro-go">${st.b.kind === "hold" ? "Go (3 s pour te placer)" : "Go"}</button></div>`;
  } else if (RUN.phase === "prep" || RUN.phase === "hold" || RUN.phase === "rest") {
    const label = RUN.phase === "prep" ? "En position" : RUN.phase === "hold" ? "Tiens !" : "Repos";
    const cls = RUN.phase === "hold" ? "go" : RUN.phase === "rest" ? "rest" : "";
    const left = RUN.paused ? RUN.pausedLeft : remaining();
    body = `
      <div class="kicker">${esc(ex.name)}${setLabel}</div>
      <div class="runner-fig">${figureSVG(ex.pose)}</div>
      <div class="phase ${cls}">${RUN.paused ? "Pause" : label}</div>
      <div class="timer" id="tm">${Math.ceil(left)}</div>
      <div class="next-up">${RUN.phase === "rest" ? esc(nextInfo()) : esc(ex.cues[ex.cues.length - 1])}</div>
      <div class="runner-actions row">
        <button class="btn secondary" id="btn-pause">${RUN.paused ? "Reprendre" : "Pause"}</button>
        <button class="btn ghost" id="btn-skip">${RUN.phase === "rest" ? "Passer le repos" : "Passer"}</button>
      </div>`;
  } else if (RUN.phase === "reps") {
    body = `
      <div class="kicker">${esc(ex.name)}${setLabel}</div>
      <div class="runner-fig">${figureSVG(ex.pose)}</div>
      <div class="phase go">À toi</div>
      <div class="timer small">${st.b.value} rép.</div>
      <div class="next-up">${esc(ex.cues[ex.cues.length - 1])}</div>
      <div class="runner-actions"><button class="btn" id="btn-reps">Fait</button></div>`;
  } else if (RUN.phase === "testReady" || RUN.phase === "testRun" || RUN.phase === "testRest") {
    const k = RUN.attempts.length + (RUN.phase === "testRest" ? 0 : 1);
    const best = RUN.attempts.length ? Math.max(...RUN.attempts) : 0;
    const chips = RUN.attempts.map((a) => `<span class="${a === best ? "best" : ""}">${a.toFixed(1)} s</span>`).join("");
    let main = "";
    if (RUN.phase === "testReady") {
      main = `<div class="phase">Essai ${k}/3</div><div class="timer">0.0</div>
        <div class="runner-actions"><button class="btn" id="btn-sw-start">Démarrer le chrono</button>
        ${RUN.attempts.length ? `<button class="btn ghost" id="btn-test-end">Terminer le test</button>` : ""}</div>`;
    } else if (RUN.phase === "testRun") {
      main = `<div class="phase go">Essai ${k}/3 · tiens !</div><div class="timer" id="tm">0.0</div>
        <div class="runner-actions"><button class="btn" id="btn-sw-stop" style="padding:28px">Stop</button></div>`;
    } else {
      const left = RUN.paused ? RUN.pausedLeft : remaining();
      main = `<div class="phase rest">Récupère</div><div class="timer" id="tm">${Math.ceil(left)}</div>
        <div class="runner-actions row"><button class="btn secondary" id="btn-skip">Essai suivant</button>
        <button class="btn ghost" id="btn-test-end">Terminer</button></div>`;
    }
    body = `<div class="kicker">${esc(ex.name)} · test</div>
      <div class="runner-fig">${figureSVG(ex.pose)}</div>
      <div class="attempts">${chips}</div>${main}`;
  }

  openOverlay(top + body);
  bindRunner();
}

function bindRunner() {
  const on = (id, fn) => { const el = $("#" + id); if (el) el.onclick = fn; };
  on("btn-quit", quitRunner);
  on("btn-intro-go", goFromIntro);
  on("btn-pause", togglePause);
  on("btn-skip", skip);
  on("btn-reps", () => { beep(880, 0.08); afterSet(); });
  on("btn-sw-start", startStopwatch);
  on("btn-sw-stop", () => {
    clearTick();
    const t = (Date.now() - RUN.t0) / 1000;
    RUN.attempts.push(Math.round(t * 10) / 10);
    beep(520, 0.3);
    buzz(200);
    if (RUN.attempts.length >= 3) return endTestBlock();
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
  if (results) for (const [ex, v] of Object.entries(results)) state.records[ex] = Math.max(state.records[ex] || 0, v);
  RUN = null;
  keepAwake(false);
  const outcome = completeSession(day, { feeling, repeat, results });
  if (outcome === "passed" && day.stage.photo && !state.photos[day.stage.photo]?.passed) {
    openPhoto(day.stage.photo, day.stageIndex);
  } else {
    closeOverlay();
    if (repeat) toast("Noté. Elle t'attend demain.");
  }
}

/* ---------- Test photo ---------- */

let P = null; // état du test photo

function openPhoto(milestone) {
  P = { milestone, stream: null, facing: "environment", blob: null, url: null };
  renderPhotoIntro();
}

function closePhoto() {
  stopCamera();
  if (P?.url) URL.revokeObjectURL(P.url);
  P = null;
  closeOverlay();
}

function photoTop() {
  return `<div class="runner-top"><span class="kicker">${esc(MILESTONES[P.milestone].title)}</span>
    <button class="icon-btn" id="btn-px">✕</button></div>`;
}
function bindPhotoTop() { $("#btn-px").onclick = closePhoto; }

function renderPhotoIntro() {
  const m = MILESTONES[P.milestone];
  const prev = state.photos[P.milestone];
  const hasCam = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  openOverlay(`${photoTop()}
    <div class="runner-fig">${figureSVG(EXERCISES[m.ex].pose)}</div>
    ${prev ? `<div class="card ${prev.passed ? "accent" : "warn"}"><b>${prev.passed ? "Déjà validé" : "Dernier essai à revoir"}</b>
      <p class="small" style="margin:4px 0 0">${esc(prev.summary || "")}</p></div>` : ""}
    <h3>Ce qu'on va regarder</h3>
    <ul class="cues" style="color:inherit">${m.criteria.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
    <h3>Pour une bonne photo</h3>
    <ul class="cues">
      <li>Téléphone posé au sol ou sur un meuble, à 2-3 m, de profil.</li>
      <li>Tout le corps et les parallettes dans le cadre, bonne lumière.</li>
      <li>Utilise le retardateur pour avoir le temps de te mettre en position.</li>
    </ul>
    <div class="runner-actions">
      ${hasCam ? `<button class="btn" id="btn-cam">Retardateur 10 s</button>` : ""}
      <button class="btn ${hasCam ? "secondary" : ""}" id="btn-file">Choisir une photo</button>
      <input type="file" id="file" accept="image/*" hidden />
      <button class="btn ghost" id="btn-later">Plus tard</button>
    </div>`);
  bindPhotoTop();
  const cam = $("#btn-cam");
  if (cam) cam.onclick = renderCamera;
  $("#btn-file").onclick = () => $("#file").click();
  $("#file").onchange = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try { await setPhoto(f); renderPreview(); }
    catch { toast("Impossible de lire cette image."); }
  };
  $("#btn-later").onclick = closePhoto;
}

async function renderCamera() {
  openOverlay(`${photoTop()}
    <div class="cam-wrap"><video id="vid" playsinline autoplay muted></video><div class="cam-count" id="cc"></div></div>
    <p class="small muted" style="text-align:center;margin-top:8px">Cadre-toi de profil, puis lance le retardateur.</p>
    <div class="runner-actions">
      <button class="btn" id="btn-shoot">Lancer le retardateur (10 s)</button>
      <div class="row" style="margin-top:10px">
        <button class="btn ghost" id="btn-flip">Changer de caméra</button>
        <button class="btn ghost" id="btn-back">Retour</button>
      </div>
    </div>`);
  bindPhotoTop();
  $("#btn-back").onclick = () => { stopCamera(); renderPhotoIntro(); };
  $("#btn-flip").onclick = async () => { P.facing = P.facing === "environment" ? "user" : "environment"; await startCamera(); };
  $("#btn-shoot").onclick = shootWithTimer;
  await startCamera();
}

async function startCamera() {
  stopCamera();
  try {
    P.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: P.facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    const v = $("#vid");
    if (v) { v.srcObject = P.stream; await v.play().catch(() => {}); }
  } catch {
    toast("Caméra indisponible. Choisis plutôt une photo.");
    renderPhotoIntro();
  }
}
function stopCamera() {
  if (P?.stream) { P.stream.getTracks().forEach((t) => t.stop()); P.stream = null; }
}

function shootWithTimer() {
  const btn = $("#btn-shoot");
  btn.disabled = true;
  let n = 10;
  const cc = $("#cc");
  cc.textContent = n;
  beep(660, 0.1);
  const iv = setInterval(async () => {
    n--;
    if (!P || !$("#vid")) return clearInterval(iv);
    if (n > 0) { cc.textContent = n; beep(n <= 3 ? 990 : 660, 0.1); return; }
    clearInterval(iv);
    cc.textContent = "";
    beep(1400, 0.2);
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

async function loadImage(blob) {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  await img.decode();
  return { img, url };
}
function resizeTo(img, max, q) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * s);
  c.height = Math.round(img.naturalHeight * s);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", q);
}
async function setPhoto(blob) {
  const { img, url } = await loadImage(blob);
  if (P.url) URL.revokeObjectURL(P.url);
  P.url = url;
  P.full = resizeTo(img, 1280, 0.85);
  P.thumb = resizeTo(img, 200, 0.7);
}

function renderPreview() {
  openOverlay(`${photoTop()}
    <img class="photo-preview" src="${P.full}" alt="Ta photo" />
    <div class="runner-actions">
      <button class="btn" id="btn-analyse">${CONFIG.analyseUrl ? "Analyser ma posture" : "Vérifier moi-même"}</button>
      <button class="btn ghost" id="btn-retake">Reprendre une photo</button>
    </div>`);
  bindPhotoTop();
  $("#btn-retake").onclick = renderPhotoIntro;
  $("#btn-analyse").onclick = CONFIG.analyseUrl ? analyse : () => renderSelfCheck();
}

async function analyse() {
  const m = MILESTONES[P.milestone];
  openOverlay(`${photoTop()}
    <img class="photo-preview" src="${P.full}" alt="" style="opacity:.6" />
    <div class="spinner"></div>
    <p style="text-align:center" class="muted">Claude regarde ta posture…</p>`);
  bindPhotoTop();
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 90000);
    const res = await fetch(CONFIG.analyseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${CONFIG.analyseKey}`, apikey: CONFIG.analyseKey },
      body: JSON.stringify({
        milestone: P.milestone,
        exercise: EXERCISES[m.ex].name,
        criteria: m.criteria,
        image: P.full.split(",")[1],
      }),
      signal: ctrl.signal,
    });
    clearTimeout(to);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.verdict) throw new Error(data.error || "Erreur d'analyse");
    if (!P) return;
    renderResult(data);
  } catch (e) {
    if (!P) return;
    renderSelfCheck(String(e.message || e));
  }
}

function storePhoto(entry) {
  state.photos[P.milestone] = Object.assign({ date: today(), thumb: P.thumb }, entry);
  save();
  checkBadges();
}

function renderResult(data) {
  const labels = { valide: ["Posture validée", "ok"], presque: ["Presque !", "mid"], a_corriger: ["À corriger", "ko"], illisible: ["Photo difficile à lire", "ko"] };
  const [label, cls] = labels[data.verdict] || labels.a_corriger;
  const passed = data.verdict === "valide";
  if (data.verdict !== "illisible") {
    storePhoto({ verdict: data.verdict, summary: data.summary, criteria: data.criteria, tips: data.tips, source: "claude", passed });
  }
  const crit = (data.criteria || [])
    .map((c) => `<li><span class="mark ${c.ok ? "ok" : "ko"}">${c.ok ? "✓" : "✗"}</span><div><b>${esc(c.label)}</b><br><span class="small muted">${esc(c.comment)}</span></div></li>`)
    .join("");
  const tips = (data.tips || []).map((t) => `<li>${esc(t)}</li>`).join("");
  const stageIdx = STAGES.findIndex((x) => x.photo === P.milestone);
  const canConso = data.verdict === "a_corriger" && stageIdx >= 0 && state.stagePassed[STAGES[stageIdx].id] && state.pos.stage <= stageIdx + 1;
  openOverlay(`${photoTop()}
    <img class="photo-preview" src="${P.full}" alt="" />
    <div class="verdict ${cls}">${label}</div>
    <p>${esc(data.summary)}</p>
    ${crit ? `<ul class="checklist">${crit}</ul>` : ""}
    ${tips ? `<h3>Conseils</h3><ul class="cues" style="color:inherit">${tips}</ul>` : ""}
    ${canConso ? `<div class="card warn small">Le test de tenue est réussi, mais la posture n'est pas encore propre. Tu peux consolider une semaine sur ce palier avant de continuer, ou passer à la suite en gardant ces conseils en tête.</div>` : ""}
    <div class="runner-actions">
      ${canConso ? `<button class="btn" id="btn-conso">Consolider une semaine</button>` : ""}
      <button class="btn ${canConso ? "secondary" : ""}" id="btn-close">${passed ? "Super" : canConso ? "Continuer quand même" : "Compris"}</button>
      ${passed ? "" : `<button class="btn ghost" id="btn-again">Réessayer avec une autre photo</button>`}
    </div>`);
  bindPhotoTop();
  $("#btn-close").onclick = closePhoto;
  const cb = $("#btn-conso");
  if (cb) cb.onclick = () => { consolidate(stageIdx); toast("Semaine de consolidation ajoutée"); closePhoto(); };
  const a = $("#btn-again");
  if (a) a.onclick = renderPhotoIntro;
}

function renderSelfCheck(errorMsg) {
  const m = MILESTONES[P.milestone];
  openOverlay(`${photoTop()}
    <img class="photo-preview" src="${P.full}" alt="" />
    ${errorMsg ? `<div class="card warn small">L'analyse automatique n'a pas marché (${esc(errorMsg)}). Vérifie toi-même, ou réessaie plus tard.</div>` : ""}
    <div class="row" style="align-items:center;margin-bottom:10px">
      <div style="flex:1;color:var(--text)">${figureSVG(EXERCISES[m.ex].pose)}</div>
      <p class="small muted" style="flex:1.4;margin:0">Compare ta photo avec la posture de référence et coche ce qui est bon.</p>
    </div>
    <ul class="checklist" id="sc">${m.criteria.map((c, i) => `<li><label><input type="checkbox" data-i="${i}"><span>${esc(c)}</span></label></li>`).join("")}</ul>
    <div class="runner-actions">
      <button class="btn" id="btn-self-ok" disabled>Tout est bon, je valide</button>
      ${errorMsg ? `<button class="btn secondary" id="btn-retry">Réessayer l'analyse</button>` : ""}
      <button class="btn ghost" id="btn-self-later">Je retravaille et je réessaie plus tard</button>
    </div>`);
  bindPhotoTop();
  const boxes = [...document.querySelectorAll("#sc input")];
  boxes.forEach((b) => (b.onchange = () => ($("#btn-self-ok").disabled = !boxes.every((x) => x.checked))));
  $("#btn-self-ok").onclick = () => {
    storePhoto({ verdict: "valide", summary: "Validé en auto-évaluation.", source: "self", passed: true });
    closePhoto();
  };
  const r = $("#btn-retry");
  if (r) r.onclick = analyse;
  $("#btn-self-later").onclick = closePhoto;
}

/* ---------- Réglages ---------- */

function openSettings() {
  const code = btoa(unescape(encodeURIComponent(JSON.stringify({ ...state, photos: Object.fromEntries(Object.entries(state.photos).map(([k, v]) => [k, { ...v, thumb: null }])) }))));
  openOverlay(`
    <div class="runner-top"><h2 style="margin:0">Réglages</h2><button class="icon-btn" id="x">✕</button></div>
    <div class="setting"><span>Bips du minuteur</span><input type="checkbox" id="s-sound" ${state.settings.sound ? "checked" : ""}></div>
    <div class="setting"><span>Annonces vocales</span><input type="checkbox" id="s-voice" ${state.settings.voice ? "checked" : ""}></div>
    <h3 style="margin-top:20px">Sauvegarde</h3>
    <p class="small muted">Ta progression est enregistrée sur ce téléphone. Pour la transférer, copie ce code et colle-le sur l'autre appareil.</p>
    <textarea id="s-code" readonly>${code}</textarea>
    <button class="btn secondary" id="s-copy">Copier le code</button>
    <textarea id="s-import" placeholder="Coller un code de sauvegarde ici" style="margin-top:14px"></textarea>
    <button class="btn secondary" id="s-restore">Restaurer</button>
    <h3 style="margin-top:20px">Remise à zéro</h3>
    <button class="btn ghost" id="s-reset" style="color:var(--warn)">Tout effacer et recommencer</button>
    <p class="small muted" style="margin-top:20px;text-align:center">Calldam · du L-sit à la full planche</p>`);
  $("#x").onclick = closeOverlay;
  $("#s-sound").onchange = (e) => { state.settings.sound = e.target.checked; save(); };
  $("#s-voice").onchange = (e) => { state.settings.voice = e.target.checked; save(); };
  $("#s-copy").onclick = async () => {
    try { await navigator.clipboard.writeText(code); toast("Code copié"); }
    catch { $("#s-code").select(); toast("Sélectionne et copie le code"); }
  };
  $("#s-restore").onclick = () => {
    try {
      const data = JSON.parse(decodeURIComponent(escape(atob($("#s-import").value.trim()))));
      if (!data || typeof data.log !== "object") throw 0;
      state = Object.assign(defaultState(), data);
      save();
      toast("Progression restaurée");
      closeOverlay();
    } catch { toast("Ce code n'est pas valide"); }
  };
  let armed = false;
  $("#s-reset").onclick = (e) => {
    if (!armed) { armed = true; e.target.textContent = "Touche encore pour confirmer"; return; }
    state = defaultState();
    save();
    closeOverlay();
  };
}

/* ---------- Démarrage ---------- */

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    if (RUN) keepAwake(true);
    else if (overlay.hidden) render();
  }
});
render();
