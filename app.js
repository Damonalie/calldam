"use strict";

/* ---------- État et stockage ---------- */

const STORE_KEY = "calldam.v1";
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function defaultState() {
  return {
    startedAt: null,
    log: {},        // numéro du jour -> { date, at, feeling }
    activity: {},   // "AAAA-MM-JJ" -> true
    records: {},    // exercice -> meilleure tenue (s)
    badges: {},     // id -> date d'obtention
    photos: {},     // jalon -> { date, verdict, summary, criteria, tips, thumb, source, passed }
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

function currentDayNum() {
  for (let n = 1; n <= TOTAL_DAYS; n++) if (!state.log[n]) return n;
  return TOTAL_DAYS + 1;
}
const doneToday = () => Object.values(state.log).some((e) => e.date === today());

function streak() {
  const d = new Date();
  if (!state.activity[dateKey(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (state.activity[dateKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function blockSeconds(b) {
  const work = b.kind === "hold" ? b.value : b.kind === "reps" ? b.value * 3 : 90;
  return b.sets * work + (b.sets - 1) * b.rest + 10;
}
const daySeconds = (day) => day.blocks.reduce((s, b) => s + blockSeconds(b), 0);
const fmtDur = (s) => `${Math.max(1, Math.round(s / 60))} min`;
const dose = (b) =>
  b.kind === "hold" ? `${b.sets > 1 ? b.sets + " × " : ""}${b.value} s`
  : b.kind === "reps" ? `${b.sets} × ${b.value}`
  : "3 essais max";

/* ---------- Badges ---------- */

function checkBadges() {
  const got = [];
  const give = (id, cond) => {
    if (cond && !state.badges[id]) { state.badges[id] = today(); got.push(id); }
  };
  const doneCount = Object.keys(state.log).length;
  const st = streak();
  const r = state.records;
  give("first", doneCount >= 1);
  give("streak3", st >= 3);
  give("streak7", st >= 7);
  give("streak21", st >= 21);
  give("streak50", st >= 50);
  give("week", WEEKS.some((_, wi) => [1, 2, 3, 4, 5, 6, 7].every((d) => state.log[wi * 7 + d])));
  give("early", state.early >= 5);
  give("lsit20", (r.lsit || 0) >= 20);
  give("lsit30", (r.lsit || 0) >= 30);
  give("lean30", (r.lean || 0) >= 30);
  give("tuck5", (r.tuck || 0) >= 5);
  give("tuck10", (r.tuck || 0) >= 10);
  give("tuck15", (r.tuck || 0) >= 15);
  give("adv5", (r.adv || 0) >= 5);
  for (const m of Object.keys(MILESTONES)) give("m_" + m, state.photos[m]?.passed);
  give("half", doneCount >= 35);
  give("done", doneCount >= TOTAL_DAYS);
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
  else { v.innerHTML = progressView(); bindProgress(); }
}

function welcomeView() {
  return `
    <div class="card accent gift">
      <div class="kicker">Pour ${esc(CONFIG.name)}</div>
      <p>${esc(CONFIG.giftMessage)}</p>
      <p class="from">${esc(CONFIG.giftFrom)}</p>
    </div>
    <div class="card">
      <div class="runner-fig">${figureSVG("tuck")}</div>
      <h2>Comment ça marche</h2>
      <ul class="cues" style="color:inherit">
        <li>Chaque jour, une séance de 5 minutes avec un minuteur guidé.</li>
        <li>Semaines 1-2 : L-sit. Semaines 3-10 : direction le tuck planche.</li>
        <li>Coche tes séances, garde ta série, gagne des badges.</li>
        <li>À 4 étapes clés, prends une photo de ta posture : Claude la corrige.</li>
      </ul>
      <p class="small muted">Conseil : ajoute cette page à l'écran d'accueil (Partager, puis « Sur l'écran d'accueil ») et ouvre-la toujours depuis là. Ta progression reste sur ce téléphone.</p>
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
  for (const d of DAYS) {
    if (d.type === "test" && state.log[d.num] && !state.photos[d.milestone]?.passed) return d.milestone;
  }
  return null;
}

function dayCard(day, { compact = false } = {}) {
  const w = WEEKS[day.week - 1];
  const list = day.blocks
    .map((b) => `<li><div class="mini">${figureSVG(EXERCISES[b.ex].pose)}</div>
      <div class="what">${esc(EXERCISES[b.ex].name)}</div><div class="dose">${dose(b)}</div></li>`)
    .join("");
  const note =
    day.type === "test" ? `<p class="small">Séance test : tu mesures ta meilleure tenue, puis tu prends une photo de ta posture.</p>`
    : day.type === "rest" ? `<p class="small muted">Facultatif mais conseillé : ça compte pour ta série.</p>`
    : "";
  return `
    <div class="kicker">Semaine ${day.week} · Jour ${day.num}/${TOTAL_DAYS} · ${fmtDur(daySeconds(day))}</div>
    <h1>${esc(day.title)}</h1>
    ${compact ? "" : `<p class="muted">${esc(w.title)} : ${esc(w.goal)}</p>`}
    ${note}
    <ul class="block-list">${list}</ul>`;
}

function todayView() {
  const n = currentDayNum();
  const st = streak();
  const nb = Object.keys(state.badges).length;
  const done = Object.keys(state.log).length;
  let html = `
    <div class="stats">
      <div class="stat"><b>${Math.min(done, TOTAL_DAYS)}</b><span>séances / ${TOTAL_DAYS}</span></div>
      <div class="stat"><b>${st}</b><span>jour${st > 1 ? "s" : ""} de série</span></div>
      <div class="stat"><b>${nb}</b><span>badge${nb > 1 ? "s" : ""}</span></div>
    </div>`;

  const pm = pendingMilestone();
  if (pm) {
    html += `<div class="card warn"><h3>${esc(MILESTONES[pm].title)}</h3>
      <p class="small">Le test est fait, il reste la photo de ta posture.</p>
      <button class="btn" data-photo="${pm}">Prendre la photo</button></div>`;
  }

  if (n > TOTAL_DAYS) {
    html += `<div class="card accent"><h1>Programme terminé</h1>
      <p>70 jours. Bravo ${esc(CONFIG.name)} ! Tu peux refaire n'importe quelle séance depuis l'onglet Programme pour entretenir ton tuck planche.</p></div>`;
    return html;
  }

  const day = DAYS[n - 1];
  if (doneToday()) {
    html += `<div class="card accent"><h2>Séance du jour faite ✓</h2>
      <p>À demain pour la suite. La régularité fait tout.</p></div>
      <div class="card">${dayCard(day, { compact: true })}
      <button class="btn ghost" id="btn-go">Faire cette séance maintenant quand même</button></div>`;
  } else {
    html += `<div class="card">${dayCard(day)}
      <button class="btn" id="btn-go">Commencer la séance</button>
      ${day.type === "rest" ? `<button class="btn ghost" id="btn-rest-done">Marquer le repos comme fait</button>` : ""}
      </div>`;
  }
  return html;
}
function bindToday() {
  const n = currentDayNum();
  const go = $("#btn-go");
  if (go) go.onclick = () => runSession(DAYS[n - 1]);
  const rd = $("#btn-rest-done");
  if (rd) rd.onclick = () => { completeDay(DAYS[n - 1], { feeling: "ok" }); render(); };
  document.querySelectorAll("[data-photo]").forEach((b) => (b.onclick = () => openPhoto(b.dataset.photo)));
}

function programView() {
  const n = currentDayNum();
  let html = `<h1>Programme</h1>
    <div class="legend">
      <span><i style="background:var(--accent)"></i>Fait</span>
      <span><i style="border:2px solid var(--accent)"></i>Aujourd'hui</span>
      <span><i style="background:var(--warn);border-radius:50%"></i>Test photo</span>
      <span><i style="border:1px dashed var(--muted)"></i>Repos</span>
    </div>`;
  WEEKS.forEach((w, wi) => {
    const cells = DAYS.filter((d) => d.week === wi + 1)
      .map((d) => {
        const cls = ["day", state.log[d.num] ? "done" : "", d.num === n ? "current" : "", d.type === "test" ? "test" : "", d.type === "rest" ? "rest" : ""].join(" ");
        return `<button class="${cls}" data-day="${d.num}" aria-label="Jour ${d.num}">${d.num}</button>`;
      })
      .join("");
    html += `<div class="week"><div class="week-head"><h3>Semaine ${wi + 1} · ${esc(w.title)}</h3></div>
      <p class="small muted" style="margin-bottom:8px">${esc(w.goal)}</p><div class="days">${cells}</div></div>`;
  });
  return html;
}
function bindProgram() {
  document.querySelectorAll("[data-day]").forEach((b) => (b.onclick = () => previewDay(+b.dataset.day)));
}
function previewDay(num) {
  const day = DAYS[num - 1];
  const n = currentDayNum();
  const unlocked = num <= n;
  const m = day.type === "test" ? MILESTONES[day.milestone] : null;
  openOverlay(`
    <div class="runner-top"><span class="kicker">Aperçu</span><button class="icon-btn" id="x">✕</button></div>
    ${dayCard(day)}
    ${m && state.log[num] ? `<button class="btn secondary" id="btn-photo">${state.photos[day.milestone]?.passed ? "Revoir le test photo" : "Faire le test photo"}</button>` : ""}
    <div class="runner-actions">
      ${unlocked ? `<button class="btn" id="btn-run">${state.log[num] ? "Refaire cette séance" : "Faire cette séance"}</button>`
        : `<p class="small muted" style="text-align:center">Cette séance se débloque quand tu arrives au jour ${num}.</p>`}
    </div>`);
  $("#x").onclick = closeOverlay;
  const r = $("#btn-run");
  if (r) r.onclick = () => runSession(day);
  const p = $("#btn-photo");
  if (p) p.onclick = () => openPhoto(day.milestone);
}

function progressView() {
  const st = streak();
  const done = Object.keys(state.log).length;
  const recs = ["lsit", "lean", "frog", "tuck", "adv"]
    .filter((k) => state.records[k])
    .map((k) => `<li><div class="mini">${figureSVG(EXERCISES[k].pose)}</div><div class="what">${esc(EXERCISES[k].name)}</div><div class="dose"><b>${state.records[k]} s</b></div></li>`)
    .join("");

  // Calendrier des 28 derniers jours
  const cal = [];
  const d = new Date();
  d.setDate(d.getDate() - 27);
  for (let i = 0; i < 28; i++) {
    cal.push(`<span class="${state.activity[dateKey(d)] ? "on" : ""}" title="${dateKey(d)}"></span>`);
    d.setDate(d.getDate() + 1);
  }

  const photos = Object.entries(MILESTONES)
    .filter(([k]) => state.photos[k])
    .map(([k, m]) => {
      const p = state.photos[k];
      return `<li><div class="mini">${p.thumb ? `<img src="${p.thumb}" alt="" style="width:64px;border-radius:8px">` : figureSVG(EXERCISES[m.ex].pose)}</div>
        <div class="what">${esc(m.title.replace("Test photo : ", "").replace("Test photo final : ", "Final : "))}<br><span class="small muted">${esc(p.summary || "")}</span></div>
        <div class="dose">${p.passed ? "✓" : "à revoir"}</div></li>`;
    })
    .join("");

  const badges = BADGES.map((b) => {
    const got = state.badges[b.id];
    return `<div class="badge ${got ? "got" : ""}" title="${esc(b.desc)}"><div class="medal">${esc(b.icon)}</div>
      <div class="bname">${esc(b.name)}</div><div class="small muted">${got ? "obtenu" : esc(b.desc)}</div></div>`;
  }).join("");

  return `<h1>Progrès</h1>
    <div class="card">
      <div class="kicker">Avancement</div>
      <div class="progress-bar"><span style="width:${Math.round((Math.min(done, TOTAL_DAYS) / TOTAL_DAYS) * 100)}%"></span></div>
      <p class="small muted">${done} séance${done > 1 ? "s" : ""} sur ${TOTAL_DAYS} · série actuelle : ${st} jour${st > 1 ? "s" : ""}</p>
      <div class="kicker" style="margin-top:12px">4 dernières semaines</div>
      <div class="calendar">${cal.join("")}</div>
    </div>
    <div class="card"><h2>Records</h2>
      ${recs ? `<ul class="block-list">${recs}</ul>` : `<p class="muted small">Tes meilleures tenues apparaîtront ici.</p>`}
    </div>
    ${photos ? `<div class="card"><h2>Tests photo</h2><ul class="block-list">${photos}</ul></div>` : ""}
    <h2>Badges</h2>
    <div class="badges">${badges}</div>`;
}
function bindProgress() {}

/* ---------- Validation d'une séance ---------- */

function completeDay(day, { feeling, repeat = false }) {
  const now = new Date();
  state.activity[today()] = true;
  const isNext = day.num === currentDayNum();
  if (isNext && !repeat) {
    state.log[day.num] = { date: today(), at: now.toISOString(), feeling };
    if (now.getHours() < 8) state.early = (state.early || 0) + 1;
  }
  save();
  checkBadges();
}

/* ---------- Lecteur de séance ---------- */

let RUN = null; // état du lecteur

function runSession(day) {
  const steps = [];
  day.blocks.forEach((b, bi) => {
    for (let s = 1; s <= b.sets; s++) steps.push({ b, bi, s });
  });
  RUN = { day, steps, i: 0, phase: "intro", t0: 0, dur: 0, paused: false, pausedLeft: 0, attempts: [], timer: null, quitArmed: false };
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
    if (["lsit", "lean", "frog", "tuck", "adv", "tuckAssist", "support"].includes(ex)) {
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
  if (st.b.kind === "test") return finishRunner();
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
  const top = `<div class="runner-top"><span class="kicker">Jour ${day.num} · ${esc(day.title)}</span>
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
    const isTest = day.type === "test";
    const best = RUN.attempts.length ? Math.max(...RUN.attempts) : null;
    body = `
      <div class="runner-fig">${figureSVG(isTest ? EXERCISES[day.blocks[day.blocks.length - 1].ex].pose : "lsit")}</div>
      <h1 style="text-align:center">Séance terminée</h1>
      ${best != null ? `<p style="text-align:center">Meilleure tenue : <b>${best.toFixed(1)} s</b></p>` : ""}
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
    if (RUN.attempts.length >= 3) return finishRunner();
    startCountdown("testRest", 60);
  });
  on("btn-test-end", () => finishRunner());

  const feel = $("#feel");
  if (feel) {
    let f = "ok";
    feel.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      f = b.dataset.f;
      feel.querySelectorAll("button").forEach((x) => x.classList.toggle("sel", x === b));
      const hard = f === "hard" && RUN.day.type === "train" && RUN.day.num === currentDayNum();
      $("#feel-hint").hidden = !hard;
      $("#btn-repeat").hidden = !hard;
    };
    on("btn-done", () => endSession(f, false));
    on("btn-repeat", () => endSession(f, true));
  }
}

function endSession(feeling, repeat) {
  const day = RUN.day;
  if (RUN.attempts.length) {
    const ex = day.blocks[day.blocks.length - 1].ex;
    state.records[ex] = Math.max(state.records[ex] || 0, Math.floor(Math.max(...RUN.attempts)));
  }
  RUN = null;
  keepAwake(false);
  completeDay(day, { feeling, repeat });
  if (day.type === "test" && !state.photos[day.milestone]?.passed) {
    openPhoto(day.milestone);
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
  openOverlay(`${photoTop()}
    <img class="photo-preview" src="${P.full}" alt="" />
    <div class="verdict ${cls}">${label}</div>
    <p>${esc(data.summary)}</p>
    ${crit ? `<ul class="checklist">${crit}</ul>` : ""}
    ${tips ? `<h3>Conseils</h3><ul class="cues" style="color:inherit">${tips}</ul>` : ""}
    <div class="runner-actions">
      <button class="btn" id="btn-close">${passed ? "Super" : "Compris"}</button>
      ${passed ? "" : `<button class="btn ghost" id="btn-again">Réessayer avec une autre photo</button>`}
    </div>`);
  bindPhotoTop();
  $("#btn-close").onclick = closePhoto;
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
    <p class="small muted" style="margin-top:20px;text-align:center">Programme Calldam · 10 semaines · L-sit et tuck planche</p>`);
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
