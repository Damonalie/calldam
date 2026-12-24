/* calli-dami : déballage du cadeau au premier lancement.
   Étapes : rubans → papier → cadenas (4 énigmes) → boîte qui résiste (5 pompes) → ouverture → photos du matériel → Joyeux Noël. */
"use strict";

const GIFT = $("#gift");
const GIFT_STEPS = ["ribbons", "paper", "lock", "box", "open", "equip", "intro"];
let giftCleanup = [];
let giftSnowLayer = null;
const gst = () => (state.gift = state.gift || { step: "ribbons", equip: {} });

function giftClean() {
  giftCleanup.forEach((f) => { try { f(); } catch {} });
  giftCleanup = [];
}
function giftStep(step) {
  gst().step = step;
  save();
  logEvent("cadeau", { step });
  giftDraw();
}

// Heure du serveur : avancer l'horloge du téléphone n'ouvre pas le cadeau en avance
let SRV_OFF = 0, srvChecked = false;
const srvNow = () => Date.now() + SRV_OFF;
async function syncServerTime(ms = 4000) {
  try {
    const t0 = Date.now();
    const r = await coachCall({ action: "time" }, ms);
    if (r && typeof r.now === "number") { SRV_OFF = r.now - Math.round((t0 + Date.now()) / 2); srvChecked = true; }
  } catch {}
  return srvChecked;
}
function giftShow() {
  const q = new URLSearchParams(location.search);
  if (q.has("skipgift")) { giftFinish(true); return; }
  if (countdownActive(q)) { drawCountdown(); return; }
  // Après minuit, le cadeau reste fermé tant que Thibaut ne l'a pas libéré depuis sa page coach,
  // puis Damien tape le mot magique écrit au dos de sa carte. (Secours pour Thibaut : ./?gift=ribbons avec le code coach.)
  if (!SANDBOX && !state.startedAt && !gst().magicOk && !q.has("gift")) { drawGate(); return; }
  if (GIFT_STEPS.includes(q.get("gift"))) gst().step = q.get("gift");
  if (!GIFT_STEPS.includes(gst().step)) gst().step = "ribbons";
  // Une analyse en cours ne survit pas à une fermeture de l'appli : on libère les boutons
  Object.values(gst().equip || {}).forEach((e) => { if (e && e.busy) { e.busy = false; e.msg = e.msg || "Photo non vérifiée : reprends-la."; } });
  const lk = gst().lock;
  if (lk) Object.values(lk.r || {}).forEach((x) => { if (x && x.busy) { x.busy = false; x.msg = x.msg || "Photo non vérifiée : reprends-la."; } });
  document.body.classList.add("gifting");
  GIFT.hidden = false;
  if (!GIFT.dataset.snow) makeSnow();
  noelSetup();
  lockSetup();
  giftDraw();
}

function giftHide() {
  if (GIFT.hidden) return;
  giftClean();
  noelTeardown();
  document.body.classList.remove("gifting");
  GIFT.hidden = true;
  GIFT.innerHTML = "";
  delete GIFT.dataset.snow;
  if (giftSnowLayer) { giftSnowLayer.remove(); giftSnowLayer = null; }
}

function giftFinish(silent = false) {
  giftClean();
  noelTeardown();
  state.startedAt = new Date().toISOString();
  gst().step = "done";
  save();
  if (!silent) logEvent("cadeau", { step: "fini" });
  document.body.classList.remove("gifting");
  GIFT.hidden = true;
  GIFT.innerHTML = "";
  delete GIFT.dataset.snow;
  if (giftSnowLayer) { giftSnowLayer.remove(); giftSnowLayer = null; }
  tab = "today";
  render();
  syncMessages();
}

function giftDraw() {
  giftClean();
  const s = gst().step;
  ({ ribbons: drawRibbons, paper: drawPaper, lock: drawLock, box: drawBox, open: drawOpen, equip: drawEquip, intro: drawIntro })[s]();
  fitGift();
}
// Écran sans défilement : on réduit la boîte, puis on passe en mode compact si besoin
function fitGift() {
  const w = $(".g-wrap", GIFT);
  if (!w || w.classList.contains("ns-wrap")) return;
  // On mesure le contenu réel (les rayons décoratifs débordent volontairement)
  const over = () => { const wr = w.getBoundingClientRect(), b = $(".g-bottom", w).getBoundingClientRect(), st = $(".g-stage", w); return b.bottom > wr.bottom + 1 || [...st.children].some((c) => !c.classList.contains("rays") && (c.getBoundingClientRect().bottom > st.getBoundingClientRect().bottom + 2 || (c.tagName === "UL" && c.scrollHeight > c.clientHeight + 2))); };
  const box = $(".g-stage > .box-holder", GIFT);
  if (box) box.style.transition = "none";
  for (let k = 0; k < 8 && over() && box; k++) box.style.width = box.getBoundingClientRect().width * 0.9 + "px";
  if (over()) w.classList.add("g-tight");
  if (over()) { const h = $(".g-hint", GIFT); if (h && !h.closest(".g-bottom")) h.hidden = true; }
}


/* ---------- Musique : « Douce nuit » (Gruber, 1818, domaine public) en boîte à musique ---------- */
const NOEL_BARS = (() => {
  const n = { C: 72, D: 74, E: 76, F: 77, G: 79, A: 81, B: 83, c: 84, d: 86, e: 88, f: 89 };
  const bar = (root, notes) => ({ root, notes: notes.split(" ").map((x) => [n[x[0]], +x.slice(1)]) });
  return [
    bar(48, "G3 A1 G2 E6"), bar(48, "G3 A1 G2 E6"), bar(43, "d4 d2 B6"), bar(48, "c4 c2 G6"),
    bar(41, "A4 A2 c3 B1 A2"), bar(48, "G3 A1 G2 E6"), bar(41, "A4 A2 c3 B1 A2"), bar(48, "G3 A1 G2 E6"),
    bar(43, "d4 d2 f3 d1 B2"), bar(48, "c6 e6"), bar(43, "c3 G1 E2 G3 F1 D2"), bar(48, "C12"),
  ];
})();
const NOEL = { on: false, timer: 0, bar: 0, btn: null };
const EIGHTH = 0.3;
function musicBox(midi, at, dur, vol) {
  bell(midi, at, dur, vol);
  bell(midi + 24, at, dur * 0.35, vol * 0.12);
}
function noelTick() {
  if (!NOEL.on) return;
  const b = NOEL_BARS[NOEL.bar % NOEL_BARS.length];
  let t = 0;
  musicBox(b.root + 12, 0, 2.4, 0.05);
  musicBox(b.root + 19, EIGHTH * 3, 1.6, 0.035);
  for (const [m, len] of b.notes) { musicBox(m, t, Math.max(0.9, len * EIGHTH * 1.6), 0.11); t += len * EIGHTH; }
  NOEL.bar++;
  const pause = NOEL.bar % NOEL_BARS.length === 0 ? 2.5 : 0;
  NOEL.timer = setTimeout(noelTick, (t + pause) * 1000);
}
function noelPlay(on) {
  clearTimeout(NOEL.timer);
  NOEL.on = on && state.settings.sound;
  gst().music = on;
  if (NOEL.btn) { NOEL.btn.innerHTML = icon(on ? "music" : "mute"); NOEL.btn.setAttribute("aria-label", on ? "Couper la musique" : "Mettre la musique"); }
  if (NOEL.on) { sfx.unlock(); NOEL.bar = 0; noelTick(); }
}
/* ---------- Cadenas discret vers l'espace coach (avant ouverture) ---------- */
function lockSetup() {
  if (SANDBOX || document.querySelector(".gift-lock")) return;
  const b = document.createElement("button");
  b.className = "gift-lock"; b.setAttribute("aria-label", "Espace coach"); b.innerHTML = icon("lock");
  const box = document.createElement("div");
  box.className = "gift-lock-box"; box.hidden = true;
  box.innerHTML = `<input type="text" class="secret" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore placeholder="Code coach"><button class="btn">Entrer</button>`;
  document.body.append(b, box);
  const inp = box.querySelector("input"), go = box.querySelector("button");
  b.onclick = (e) => {
    e.stopPropagation();
    if (sessionStorage.getItem("calldam.coach")) { location.href = "coach.html"; return; }
    box.hidden = !box.hidden; if (!box.hidden) inp.focus();
  };
  box.addEventListener("pointerdown", (e) => e.stopPropagation());
  const submit = async () => {
    const code = inp.value.trim(); if (!code) return;
    go.disabled = true;
    try {
      const r = await coachCall({ action: "admin_get", code });
      if (r.error) throw new Error(r.error);
      sessionStorage.setItem("calldam.coach", code);
      location.href = "coach.html";
    } catch { toast("Code incorrect"); go.disabled = false; }
  };
  go.onclick = submit;
  inp.onkeydown = (e) => { if (e.key === "Enter") submit(); };
}

function noelSetup() {
  if (NOEL.btn) return;
  NOEL.btn = document.createElement("button");
  NOEL.btn.className = "noel-btn";
  document.body.appendChild(NOEL.btn);
  NOEL.btn.innerHTML = icon(gst().music === false ? "mute" : "music");
  NOEL.btn.onclick = (e) => { e.stopPropagation(); noelPlay(!NOEL.on); };
  // Le navigateur n'autorise le son qu'après un premier geste
  const start = () => { if (gst().music !== false && !NOEL.on) noelPlay(true); };
  const once = () => { start(); ["pointerup", "click"].forEach((ev) => GIFT.removeEventListener(ev, once, true)); };
  ["pointerup", "click"].forEach((ev) => GIFT.addEventListener(ev, once, true));
}
function noelTeardown() {
  clearTimeout(NOEL.timer);
  NOEL.on = false;
  if (NOEL.btn) NOEL.btn.remove();
  NOEL.btn = null;
}

/* ---------- Sons : bruits filtrés pour rubans et papier ---------- */
function noiseBurst(dur = 0.15, { f0 = 1500, f1 = 3500, q = 0.9, vol = 0.18, type = "bandpass" } = {}) {
  if (!state.settings.sound) return;
  try {
    const c = ctx();
    const n = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.random());
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    const t = c.currentTime;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(c.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  } catch {}
}
const gsfx = {
  whoosh() { noiseBurst(0.35, { f0: 600, f1: 4200, q: 0.7, vol: 0.2 }); },
  rip() { noiseBurst(0.08 + Math.random() * 0.08, { f0: 2200 + Math.random() * 1500, f1: 1200, q: 1.4, vol: 0.16 }); },
  thud() { noiseBurst(0.22, { f0: 260, f1: 90, q: 1, vol: 0.5, type: "lowpass" }); bell(43, 0, 0.25, 0.12); },
  // Grelots + froissement de papier quand le cadeau bouge
  jingle(vol = 1) {
    noiseBurst(0.25, { f0: 3000, f1: 1800, q: 0.9, vol: 0.07 * vol });
    for (let i = 0; i < 7; i++) bell(pick([93, 96, 98, 100, 103]), i * 0.045 + Math.random() * 0.02, 0.22, 0.05 * vol);
  },
};

/* ---------- Décor ---------- */
function makeSnow() {
  GIFT.dataset.snow = "1";
  const layer = document.createElement("div");
  layer.className = "snow";
  let h = "";
  for (let i = 0; i < 26; i++) {
    const x = (Math.random() * 100).toFixed(1), d = (7 + Math.random() * 9).toFixed(1), del = (-Math.random() * 16).toFixed(1), s = (2 + Math.random() * 3).toFixed(1);
    h += `<i style="left:${x}%;width:${s}px;height:${s}px;animation-duration:${d}s;animation-delay:${del}s"></i>`;
  }
  layer.innerHTML = h;
  document.body.appendChild(layer);
  giftSnowLayer = layer;
}


/* ---------- Avant le déballage : cadeau libéré par Thibaut, puis mot magique ---------- */
let gateTimer = 0;
function gateFrame(html) {
  giftClean();
  document.body.classList.add("gifting");
  GIFT.hidden = false;
  if (!GIFT.dataset.snow) makeSnow();
  lockSetup();
  noelSetup();
  GIFT.innerHTML = html;
}
async function drawGate() {
  if (!GIFT.querySelector(".gate-wait")) gateFrame(`<div class="g-wrap gate-wait"><div class="g-stage"><div class="spinner"></div></div></div>`);
  let g = null;
  try {
    const t0 = Date.now();
    g = await coachCall({ action: "gift" }, 6000);
    if (g && typeof g.now === "number") { SRV_OFF = g.now - Math.round((t0 + Date.now()) / 2); srvChecked = true; }
  } catch {}
  clearTimeout(gateTimer);
  if (g && typeof g.now === "number" && countdownActive(new URLSearchParams(location.search))) { drawCountdown(); return; }
  if (!g || typeof g.released !== "boolean") return drawWait(true);
  if (!g.released) return drawWait(false);
  if (!g.magic) { gst().magicOk = true; save(); giftShow(); return; }
  drawMagic();
}
function drawWait(offline) {
  giftFrame(`Pour ${esc(CONFIG.name)}`, offline ? "Pas de connexion : vérifie ton Wi-Fi ou tes données mobiles." : "C'est Noël ! Ton cadeau attend que Thibaut le libère…",
    `<div class="cd-wrap"><div class="box-holder cd-box">${boxSVG()}</div></div>`,
    `<p class="cd-next">${offline ? "Nouvel essai dans quelques secondes." : "La page s'ouvrira toute seule, garde-la ouverte."}</p>`);
  GIFT.firstElementChild.classList.add("gate-wait");
  const box = $(".cd-box", GIFT);
  box.onclick = () => { sfx.unlock(); box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake"); gsfx.thud(); gsfx.jingle(1.4); buzz(30); };
  clearTimeout(gateTimer);
  gateTimer = setTimeout(drawGate, offline ? 8000 : 10000);
  giftCleanup.push(() => clearTimeout(gateTimer));
}
function drawMagic() {
  clearTimeout(gateTimer);
  giftFrame("Le mot magique", "Il est écrit au dos de ta carte.",
    `<div class="magic"><div class="magic-ico">${icon("spark")}</div>
      <input id="mg-word" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Tape le mot magique">
      <p class="magic-msg" id="mg-msg">${SANDBOX ? "Mode essai : tout mot est accepté." : ""}</p></div>`,
    `<button class="btn" id="mg-go">Ouvrir</button>`);
  const inp = $("#mg-word", GIFT), msg = $("#mg-msg", GIFT), go = $("#mg-go", GIFT);
  const submit = async () => {
    const w = inp.value.trim();
    if (!w) { inp.focus(); return; }
    sfx.unlock();
    go.disabled = true;
    let ok = SANDBOX;
    if (!SANDBOX) {
      try { const r = await coachCall({ action: "magic", word: w }, 8000); ok = !!(r && r.ok); if (!ok && r && r.error) msg.textContent = r.error === "Pas encore" ? "Patience, ce n'est pas encore l'heure." : r.error; }
      catch { msg.textContent = "Pas de connexion : réessaie dans un instant."; go.disabled = false; return; }
    }
    if (ok) {
      sfx.setDone(); gsfx.jingle(1);
      gst().magicOk = true; save();
      logEvent("cadeau", { step: "mot_magique" });
      setTimeout(() => giftShow(), 600);
      return;
    }
    if (!msg.textContent || msg.dataset.e) msg.textContent = "Ce n'est pas ça… Regarde bien le dos de ta carte.";
    msg.dataset.e = "1";
    sfx.fail(); buzz([60, 40, 60]);
    inp.classList.remove("shake"); void inp.offsetWidth; inp.classList.add("shake");
    go.disabled = false;
  };
  go.onclick = submit;
  inp.onkeydown = (e) => { if (e.key === "Enter") submit(); };
  setTimeout(() => inp.focus(), 300);
}

/* ---------- Compte à rebours jusqu'au 25 décembre ---------- */
let cdTimer = 0;
function countdownActive(q) {
  if (q.get("try") === "countdown") return true;
  if ((SANDBOX && !SIM) || q.has("gift")) return false;
  return CONFIG.unlockAt && srvNow() < new Date(CONFIG.unlockAt).getTime();
}
function drawCountdown() {
  giftClean();
  document.body.classList.add("gifting");
  GIFT.hidden = false;
  if (!GIFT.dataset.snow) makeSnow();
  lockSetup();
  noelSetup();
  const forced = new URLSearchParams(location.search).get("try") === "countdown";
  const target = forced ? Date.now() + ((26 * 60 + 13) * 60 + 7) * 1000 : new Date(CONFIG.unlockAt).getTime();
  const now = srvNow();
  if (!forced && !SANDBOX && !srvChecked) syncServerTime().then((ok) => { if (ok && $("#cd", GIFT)) drawCountdown(); });
  const hints = (CONFIG.hints || []).filter((h) => forced || now >= new Date(h.from).getTime());
  const next = (CONFIG.hints || []).find((h) => !forced && now < new Date(h.from).getTime());
  const fmtNext = next ? new Date(next.from).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).replace(" à 00:00", "") : "";
  giftFrame(`Pour ${esc(CONFIG.name)}`, "Patience… ce cadeau s'ouvre le 24 décembre à 23 h 30.",
    `<div class="cd-wrap"><div class="box-holder cd-box">${boxSVG()}</div>
      <div class="cd-clock" id="cd">${["jours", "heures", "min", "s"].map((u) => `<div><b>--</b><span>${u}</span></div>`).join("")}</div></div>`,
    `<div class="cd-hints">${hints.length ? hints.map((h, i) => `<p class="cd-hint"><span>Indice ${i + 1}</span>${esc(h.text)}</p>`).join("") : ""}
      ${next ? `<p class="cd-next">${hints.length ? "Prochain indice" : "Premier indice"} : ${esc(fmtNext)}</p>` : ""}</div>`);
  const box = $(".cd-box", GIFT);
  box.onclick = () => { sfx.unlock(); box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake"); gsfx.thud(); gsfx.jingle(1.4); buzz(30); };
  // L'animation « wiggle » dure 3,2 s et secoue la boîte à 74 % : on fait sonner les grelots au même moment
  let jt = setTimeout(function ring() { if (audioCtx && audioCtx.state === "running") gsfx.jingle(); jt = setTimeout(ring, 3200); }, 2370);
  giftCleanup.push(() => clearTimeout(jt));
  const tick = () => {
    const left = Math.max(0, target - (forced ? Date.now() : srvNow()));
    if (left <= 0 && !forced) { clearInterval(cdTimer); bell(84, 0, 1, 0.2); setTimeout(() => { GIFT.innerHTML = ""; giftShow(); }, 400); return; }
    const s = Math.floor(left / 1000);
    const parts = [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
    const el = $("#cd", GIFT);
    if (el) el.querySelectorAll("b").forEach((b, i) => (b.textContent = String(parts[i]).padStart(2, "0")));
  };
  clearInterval(cdTimer);
  tick();
  cdTimer = setInterval(tick, 1000);
  giftCleanup.push(() => clearInterval(cdTimer));
  if (!forced) {
    const k = "calldam.cdseen." + today();
    if (!localStorage.getItem(k)) { localStorage.setItem(k, "1"); logEvent("compte_a_rebours", { indices: hints.length }); }
  }
}

/* ---------- La boîte en SVG (viewBox 300 x 340) ---------- */
const PAPER_DEFS = `
  <pattern id="gpaper" width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(12)">
    <rect width="44" height="44" fill="#5a3db3"/>
    <rect width="44" height="10" y="17" fill="#6447c0"/>
    <path d="M11 4 Q11.6 10.4 18 11 Q11.6 11.6 11 18 Q10.4 11.6 4 11 Q10.4 10.4 11 4Z" fill="#e8c46a"/>
    <path d="M33 28 Q33.4 32.6 38 33 Q33.4 33.4 33 38 Q32.6 33.4 28 33 Q32.6 32.6 33 28Z" fill="#f3e2b0" opacity=".85"/>
    <circle cx="33" cy="9" r="1.2" fill="#f3e2b0" opacity=".7"/><circle cx="9" cy="33" r="1" fill="#f3e2b0" opacity=".6"/>
  </pattern>
  <linearGradient id="gshade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
  <linearGradient id="ggold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7dc8c"/><stop offset=".5" stop-color="#e2b65a"/><stop offset="1" stop-color="#b9873a"/></linearGradient>
  <linearGradient id="gkraft" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eadbc0"/><stop offset="1" stop-color="#cdb48c"/></linearGradient>
  <linearGradient id="gkraftlid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3e7d1"/><stop offset="1" stop-color="#dcc6a1"/></linearGradient>
  <radialGradient id="gglow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".9"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></radialGradient>`;

const BOW = `<g id="g-bow" class="drag">
  <path d="M150 76 C118 26 70 38 92 70 C104 86 132 82 150 76Z" fill="url(#ggold)"/>
  <path d="M150 76 C182 26 230 38 208 70 C196 86 168 82 150 76Z" fill="url(#ggold)"/>
  <path d="M150 76 C128 50 104 50 108 66" fill="none" stroke="#a8772f" stroke-width="2" opacity=".6"/>
  <path d="M150 76 C172 50 196 50 192 66" fill="none" stroke="#a8772f" stroke-width="2" opacity=".6"/>
  <path d="M146 80 L120 124 L132 120 L136 134 L154 82Z" fill="url(#ggold)"/>
  <path d="M154 80 L180 124 L168 120 L164 134 L146 82Z" fill="url(#ggold)"/>
  <ellipse cx="150" cy="77" rx="14" ry="11" fill="#d9a94e"/><ellipse cx="146" cy="73" rx="5" ry="3" fill="#fff" opacity=".35"/>
  <rect x="60" y="20" width="180" height="120" fill="transparent"/>
</g>`;

function boxSVG({ wrapped = true, bow = true, rh = true, rv = true, glow = false } = {}) {
  const lidFill = wrapped ? "url(#gpaper)" : "url(#gkraftlid)";
  const bodyFill = wrapped ? "url(#gpaper)" : "url(#gkraft)";
  const label = wrapped ? "" : `
    <g transform="rotate(-4 150 232)">
      <rect x="92" y="196" width="116" height="72" rx="6" fill="#fffaf0" stroke="#c9b089"/>
      <text x="150" y="222" text-anchor="middle" font-family="Georgia, serif" font-size="12" fill="#7a5a2c" letter-spacing="2">POUR</text>
      <text x="150" y="246" text-anchor="middle" font-family="Georgia, serif" font-size="20" font-weight="700" fill="#5a3db3">${esc(CONFIG.name.toUpperCase())}</text>
      <path d="M150 252 Q150.8 257.2 156 258 Q150.8 258.8 150 264 Q149.2 258.8 144 258 Q149.2 257.2 150 252Z" fill="#c99a3e"/>
    </g>
    <path d="M60 300 l8 -12 8 12 M68 288 v20" stroke="#a88a5c" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/>
    <path d="M224 300 l8 -12 8 12 M232 288 v20" stroke="#a88a5c" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/>`;
  return `<svg class="box-svg" viewBox="0 0 300 340" aria-hidden="true">
    <defs>${PAPER_DEFS}</defs>
    ${glow ? `<circle cx="150" cy="130" r="150" fill="url(#gglow)" class="box-glow"/>` : ""}
    <ellipse cx="150" cy="330" rx="130" ry="9" fill="#000" opacity=".28"/>
    <g id="g-body">
      <rect x="30" y="124" width="240" height="200" rx="6" fill="${bodyFill}"/>
      <rect x="30" y="124" width="240" height="200" rx="6" fill="url(#gshade)"/>
      ${wrapped ? "" : `<rect x="30" y="124" width="240" height="10" fill="#000" opacity=".08"/>`}
      ${label}
    </g>
    <g id="g-lid">
      <rect x="16" y="74" width="268" height="54" rx="7" fill="${lidFill}"/>
      <rect x="16" y="74" width="268" height="54" rx="7" fill="url(#gshade)"/>
      ${wrapped ? "" : `<rect x="16" y="120" width="268" height="8" rx="3" fill="#000" opacity=".1"/><rect x="132" y="74" width="36" height="54" fill="#d8c29b" opacity=".7"/>`}
    </g>
    ${rv ? `<g id="g-rv" class="drag"><rect x="136" y="74" width="28" height="250" fill="url(#ggold)"/><rect x="140" y="74" width="3" height="250" fill="#fff" opacity=".25"/><rect x="120" y="70" width="60" height="258" fill="transparent"/></g>` : ""}
    ${rh ? `<g id="g-rh" class="drag"><rect x="30" y="210" width="240" height="26" fill="url(#ggold)"/><rect x="30" y="213" width="240" height="3" fill="#fff" opacity=".25"/><rect x="24" y="200" width="252" height="46" fill="transparent"/></g>` : ""}
    ${bow ? BOW : ""}
  </svg>`;
}

function giftFrame(title, hint, stage, bottom = "") {
  GIFT.innerHTML = `<div class="g-wrap">
    <div class="g-top"><h1 class="g-title">${title}</h1>${hint ? `<p class="g-hint">${hint}</p>` : ""}</div>
    <div class="g-stage">${stage}</div>
    <div class="g-bottom">${bottom}</div></div>`;
}

/* ---------- 1. Les rubans ---------- */
function drawRibbons() {
  const order = ["bow", "rh", "rv"];
  const removed = gst().ribbons || [];
  const next = order.find((k) => !removed.includes(k));
  if (!next) { giftStep("paper"); return; }
  const hints = {
    bow: "Attrape le nœud et tire-le hors de l'écran.",
    rh: "Fais glisser le ruban sur le côté.",
    rv: "Et le dernier : tire-le vers le bas.",
  };
  giftFrame(`Un cadeau pour ${esc(CONFIG.name)}`, hints[next],
    `<div class="box-holder">${boxSVG({ bow: !removed.includes("bow"), rh: !removed.includes("rh"), rv: !removed.includes("rv") })}
      <div class="hand hand-${next}">${HAND}</div></div>`,
    `<div class="g-dots">${order.map((k) => `<span class="${removed.includes(k) ? "on" : ""}"></span>`).join("")}</div>`);
  const svg = $(".box-svg", GIFT);
  const el = $(`#g-${next}`, svg);
  el.classList.add("active");
  const axis = next === "rh" ? "x" : next === "rv" ? "y" : "xy";
  let start = null, dx = 0, dy = 0;
  const scale = () => svg.getBoundingClientRect().width / 300;
  const down = (e) => {
    e.preventDefault();
    sfx.unlock();
    start = { x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
    el.style.transition = "none";
    $(".hand", GIFT).style.opacity = 0;
  };
  const move = (e) => {
    if (!start) return;
    const k = scale();
    dx = axis === "y" ? 0 : (e.clientX - start.x) / k;
    dy = axis === "x" ? 0 : (e.clientY - start.y) / k;
    if (axis === "y" && dy < 0) dy *= 0.25;
    el.style.transform = `translate(${dx}px, ${dy}px) rotate(${axis === "xy" ? dx / 12 : 0}deg)`;
  };
  const up = () => {
    if (!start) return;
    start = null;
    const dist = Math.hypot(dx, dy);
    if (dist > 70) {
      const k = 420 / Math.max(dist, 1);
      el.style.transition = "transform .55s cubic-bezier(.3,.1,.6,1), opacity .55s";
      el.style.transform = `translate(${dx * k}px, ${dy * k}px) rotate(${axis === "xy" ? (dx > 0 ? 50 : -50) : 0}deg)`;
      el.style.opacity = 0;
      gsfx.whoosh();
      buzz(20);
      gst().ribbons = [...removed, next];
      save();
      setTimeout(() => (gst().ribbons.length >= 3 ? (bell(84, 0, .6, .15), giftStep("paper")) : drawRibbons()), 520);
    } else {
      el.style.transition = "transform .35s cubic-bezier(.2,1.6,.4,1)";
      el.style.transform = "";
      dx = dy = 0;
    }
  };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}
const HAND = `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="18" cy="16" r="9" fill="#fff" opacity=".25" class="hand-ring"/>
  <path d="M18 16v16l-4-4c-2-2-5 1-3 3l8 9h14c2 0 4-2 4-4v-11c0-2-3-3-4-1v-2c0-2-4-3-4 0v-1c0-2-4-2-4 0v-5c0-3-7-3-7 0z" fill="#fff" stroke="#3a2a6b" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

/* ---------- 2. Le papier à déchirer ---------- */
function drawPaper() {
  giftFrame("Déchire le papier !", "Frotte et arrache l'emballage avec le doigt.",
    `<div class="box-holder">${boxSVG({ wrapped: false, bow: false, rh: false, rv: false })}<canvas class="paper-canvas"></canvas>
      <div class="hand hand-tear">${HAND}</div></div>`,
    `<div class="tear-bar"><span></span></div>`);
  const holder = $(".box-holder", GIFT);
  const cv = $(".paper-canvas", GIFT);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const r = holder.getBoundingClientRect();
  cv.width = Math.round(r.width * dpr);
  cv.height = Math.round(r.height * dpr);
  const c = cv.getContext("2d");
  const k = cv.width / 300;
  // Papier : même motif que la boîte emballée, dessiné à la main
  const pc = document.createElement("canvas");
  pc.width = pc.height = Math.round(44 * k);
  const p = pc.getContext("2d");
  p.scale(k, k);
  p.fillStyle = "#5a3db3"; p.fillRect(0, 0, 44, 44);
  p.fillStyle = "#6447c0"; p.fillRect(0, 17, 44, 10);
  const star = (x, y, s, col) => { p.fillStyle = col; p.beginPath(); p.moveTo(x, y - s); p.quadraticCurveTo(x + s * .1, y - s * .1, x + s, y); p.quadraticCurveTo(x + s * .1, y + s * .1, x, y + s); p.quadraticCurveTo(x - s * .1, y + s * .1, x - s, y); p.quadraticCurveTo(x - s * .1, y - s * .1, x, y - s); p.fill(); };
  star(11, 11, 7, "#e8c46a"); star(33, 33, 5, "#f3e2b0");
  const pat = c.createPattern(pc, "repeat");
  try { pat.setTransform(new DOMMatrix().rotate(12)); } catch {}
  const shapes = [[16, 74, 268, 54], [30, 124, 240, 200]];
  c.save();
  c.scale(k, k);
  c.beginPath();
  shapes.forEach(([x, y, w, h]) => c.roundRect ? c.roundRect(x - 2, y - 2, w + 4, h + 4, 7) : c.rect(x - 2, y - 2, w + 4, h + 4));
  c.restore();
  c.fillStyle = pat;
  c.fill();
  const sh = c.createLinearGradient(0, 0, 0, cv.height);
  sh.addColorStop(0, "rgba(255,255,255,.12)"); sh.addColorStop(1, "rgba(0,0,0,.2)");
  c.fillStyle = sh;
  c.fill();
  // Plis du papier
  c.strokeStyle = "rgba(255,255,255,.12)"; c.lineWidth = 1.5 * k;
  for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo((40 + Math.random() * 220) * k, 130 * k); c.lineTo((40 + Math.random() * 220) * k, 320 * k); c.stroke(); }

  const total = countOpaque();
  function countOpaque() {
    const d = c.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4 * 7) if (d[i] > 40) n++;
    return n;
  }
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = "#000";
  let last = null, lastRip = 0, lastScrap = 0, lastCheck = 0, done = false;
  const pos = (e) => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * dpr, y: (e.clientY - b.top) * dpr, cx: e.clientX, cy: e.clientY }; };
  const tear = (a, b) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const w = (18 + Math.random() * 10) * k;
    const nx = len ? -(b.y - a.y) / len : 0, ny = len ? (b.x - a.x) / len : 1;
    const steps = Math.max(2, Math.ceil(len / (6 * k)));
    const left = [], right = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      left.push([x + nx * w * (0.6 + Math.random() * 0.6), y + ny * w * (0.6 + Math.random() * 0.6)]);
      right.push([x - nx * w * (0.6 + Math.random() * 0.6), y - ny * w * (0.6 + Math.random() * 0.6)]);
    }
    c.beginPath();
    c.moveTo(left[0][0], left[0][1]);
    left.forEach(([x, y]) => c.lineTo(x, y));
    right.reverse().forEach(([x, y]) => c.lineTo(x, y));
    c.closePath();
    c.fill();
  };
  const scrap = (cx, cy) => {
    const s = document.createElement("i");
    s.className = "scrap";
    const pts = Array.from({ length: 4 + Math.floor(Math.random() * 3) }, () => `${Math.round(Math.random() * 100)}% ${Math.round(Math.random() * 100)}%`).join(",");
    s.style.cssText = `left:${cx}px;top:${cy}px;width:${18 + Math.random() * 22}px;height:${14 + Math.random() * 20}px;clip-path:polygon(${pts});--dx:${(Math.random() - .5) * 160}px;--rot:${(Math.random() - .5) * 540}deg`;
    GIFT.appendChild(s);
    setTimeout(() => s.remove(), 1300);
  };
  const check = () => {
    const left = countOpaque() / total;
    $(".tear-bar span", GIFT).style.width = `${Math.min(100, Math.round(((1 - left) / 0.55) * 100))}%`;
    if (left < 0.45 && !done) {
      done = true;
      cv.style.transition = "opacity .6s";
      cv.style.opacity = 0;
      for (let i = 0; i < 10; i++) setTimeout(() => { const b = cv.getBoundingClientRect(); scrap(b.left + Math.random() * b.width, b.top + Math.random() * b.height); }, i * 40);
      gsfx.whoosh();
      sfx.go();
      setTimeout(() => giftStep("lock"), 700);
    }
  };
  const down = (e) => { e.preventDefault(); sfx.unlock(); cv.setPointerCapture(e.pointerId); last = pos(e); tear(last, { x: last.x + 1, y: last.y + 1 }); $(".hand", GIFT).style.opacity = 0; };
  const move = (e) => {
    if (!last || done) return;
    const p2 = pos(e);
    if (Math.hypot(p2.x - last.x, p2.y - last.y) < 4) return;
    tear(last, p2);
    last = p2;
    const now = performance.now();
    if (now - lastRip > 90) { lastRip = now; gsfx.rip(); }
    if (now - lastScrap > 110) { lastScrap = now; scrap(p2.cx, p2.cy); }
    if (now - lastCheck > 250) { lastCheck = now; check(); }
  };
  const up = () => { if (last) { last = null; check(); } };
  cv.addEventListener("pointerdown", down);
  cv.addEventListener("pointermove", move);
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);
}

/* ---------- 2 bis. Le cadenas de la boîte : 4 énigmes, 4 lettres ----------
   Chaque énigme donne une lettre ; il faut ensuite les remettre dans l'ordre : LSIT. */
const LOCK_WORD = "LSIT";
const RIDDLES = {
  dog: { letter: "T", name: "Le gardien", ico: "camera",
    text: "Long, bas sur pattes, il est persuadé de diriger l'appart. Photographie-le.",
    hints: ["Il s'appelle Mochi.", "Cherche du côté des coussins, des genoux ou de la gamelle."] },
  bg: { letter: "I", name: "Le complice", ico: "camera",
    text: "Photographie le plus BG de la pièce. Indice : ce n'est pas toi.",
    hints: ["C'est lui qui t'a offert ce cadeau.", "Il est sûrement juste à côté de toi, l'air faussement innocent."] },
  flip: { letter: "L", name: "Le monde à l'envers", ico: "flip",
    text: "Ce message ne se lit pas comme ça…",
    hints: ["Et si c'était toi qui le regardais dans le mauvais sens ?", "Retourne complètement le téléphone, tête en bas."] },
  scraps: { letter: "S", name: "Les restes du papier", ico: "spark",
    text: "Quelque chose est resté coincé sous les morceaux de papier. Écarte-les du doigt.",
    hints: ["Fais glisser les morceaux vers les bords.", "Regarde bien au centre."] },
};
const RIDDLE_ORDER = ["dog", "bg", "flip", "scraps"];
const lockSt = () => { const g = gst(); g.lock = g.lock || { r: {}, sub: null, tries: 0 }; g.lock.r = g.lock.r || {}; return g.lock; };
const rSt = (k) => { const l = lockSt(); return (l.r[k] = l.r[k] || {}); };
const lockGot = () => RIDDLE_ORDER.filter((k) => rSt(k).got);

function padlockSVG(open = false) {
  return `<svg class="padlock ${open ? "open" : ""}" viewBox="0 0 120 130" aria-hidden="true">
    <path class="shackle" d="M34 58V40a26 26 0 0 1 52 0v18" fill="none" stroke="#e9c46e" stroke-width="11" stroke-linecap="round"/>
    <rect x="16" y="56" width="88" height="66" rx="14" fill="#8e6cf0"/><rect x="16" y="56" width="88" height="18" rx="9" fill="#a68af5"/>
    <circle cx="60" cy="88" r="9" fill="#2a1f55"/><rect x="56" y="92" width="8" height="16" rx="3" fill="#2a1f55"/></svg>`;
}
function lockSlots(fill) {
  return `<div class="lk-slots">${[0, 1, 2, 3].map((i) => `<span class="${fill[i] ? "on" : ""}">${fill[i] || ""}</span>`).join("")}</div>`;
}

function drawLock() {
  const l = lockSt();
  if (l.sub === "final") return drawLockFinal();
  if (l.sub && RIDDLES[l.sub]) return drawRiddle(l.sub);
  const got = lockGot();
  giftFrame("Boîte verrouillée", "Un cadenas à 4 lettres. Chaque énigme t'en donne une.",
    `<div class="lk-hub">${padlockSVG()}
      ${lockSlots(got.map((k) => RIDDLES[k].letter))}
      <div class="lk-grid">${RIDDLE_ORDER.map((k, i) => {
        const st = rSt(k);
        return `<button class="lk-card ${st.got ? "done" : ""}" data-r="${k}">
          <span class="lk-n">${st.got ? `<b>${RIDDLES[k].letter}</b>` : i + 1}</span>
          <span class="lk-name">${RIDDLES[k].name}</span>
          <span class="lk-st">${st.got ? "Résolue" : st.busy ? "Claude regarde…" : "À résoudre"}</span></button>`;
      }).join("")}</div></div>`,
    `<button class="btn" id="lk-open" ${got.length === 4 ? "" : "disabled"}>${got.length === 4 ? "Ouvrir le cadenas" : `${got.length} lettre${got.length > 1 ? "s" : ""} sur 4`}</button>`);
  GIFT.querySelectorAll("[data-r]").forEach((b) => (b.onclick = () => { l.sub = b.dataset.r; save(); sfx.rep(); drawLock(); }));
  $("#lk-open").onclick = () => { l.sub = "final"; save(); sfx.go(); drawLock(); };
}

function riddleWin(k, note) {
  const st = rSt(k);
  st.got = true; st.busy = false; if (note) st.note = note;
  save();
  logEvent("cadeau", { step: "enigme", k });
  sfx.success();
  const l = lockSt();
  // Le petit mot de Claude se lit d'abord, puis la lettre apparaît par-dessus
  setTimeout(() => {
    const f = $(".g-stage", GIFT);
    if (!f || gst().step !== "lock" || l.sub !== k) return;
    const pop = document.createElement("div");
    pop.className = "lk-pop";
    pop.innerHTML = `<span>Lettre trouvée</span><b>${RIDDLES[k].letter}</b>`;
    f.appendChild(pop);
  }, note ? 1800 : 300);
  setTimeout(() => { if (gst().step === "lock" && l.sub === k) { l.sub = null; save(); drawLock(); } }, note ? 3600 : 1800);
}

function riddleBottom(k, extra = "") {
  const st = rSt(k), R = RIDDLES[k];
  const hintN = st.hint || 0;
  const canSkip = (st.fails || 0) >= 2 || (st.skipOk && !st.got);
  return `${extra}
    <p class="lk-hint" ${hintN ? "" : "hidden"}>${R.hints.slice(0, hintN).map(esc).join("<br>")}</p>
    <div class="row lk-row">
      <button class="btn ghost light" id="lk-back">${icon("back")} Énigmes</button>
      ${hintN < R.hints.length ? `<button class="btn ghost light" id="lk-hint">Un indice</button>` : ""}
      ${canSkip ? `<button class="btn ghost light" id="lk-skip">Passer</button>` : ""}
    </div>`;
}
function bindRiddleBottom(k) {
  const st = rSt(k), l = lockSt();
  $("#lk-back").onclick = () => { l.sub = null; save(); sfx.rep(); drawLock(); };
  const h = $("#lk-hint"); if (h) h.onclick = () => { st.hint = (st.hint || 0) + 1; save(); bell(76, 0, .4, .1); drawRiddle(k); };
  const s = $("#lk-skip"); if (s) s.onclick = () => riddleWin(k, `On passe ! La lettre est ${RIDDLES[k].letter}.`);
}

function drawRiddle(k) {
  const st = rSt(k), R = RIDDLES[k];
  if (st.got) { lockSt().sub = null; save(); return drawLock(); }
  if (k === "dog" || k === "bg") return drawPhotoRiddle(k);
  if (k === "flip") return drawFlipRiddle();
  return drawScrapsRiddle();
}

/* Énigmes photo : vérifiées par Claude, acceptées d'office sans réseau */
function drawPhotoRiddle(k) {
  const st = rSt(k), R = RIDDLES[k];
  const status = st.busy ? `<p class="lk-msg"><i class="dot-spin"></i> Claude regarde ta photo…</p>`
    : st.msg ? `<p class="lk-msg ko">${esc(st.msg)}</p>` : "";
  giftFrame(R.name, "", `<div class="lk-riddle">
      <p class="lk-text">${esc(R.text)}</p>
      ${st.thumb ? `<img class="lk-thumb" src="${st.thumb}" alt="">` : `<div class="lk-ico">${icon("camera")}</div>`}
      ${status}</div>`,
    riddleBottom(k, `<label class="btn ${st.busy ? "disabled" : ""}">${icon("camera")} ${st.thumb ? "Reprendre une photo" : "Prendre la photo"}<input type="file" accept="image/*" capture="environment" id="lk-file" hidden ${st.busy ? "disabled" : ""}></label>`));
  bindRiddleBottom(k);
  $("#lk-file").onchange = (e) => { const f = e.target.files[0]; if (f) checkRiddlePhoto(k, f); };
}
async function checkRiddlePhoto(k, file) {
  const st = rSt(k);
  let full, thumb;
  try { ({ full, thumb } = await readPhoto(file)); } catch { toast("Impossible de lire cette photo"); return; }
  Object.assign(st, { busy: true, thumb, msg: "" });
  save();
  if (lockSt().sub === k) drawRiddle(k);
  const label = k === "dog" ? "Énigme : le gardien" : "Énigme : le complice";
  const galId = await galleryAdd({ label, dataUrl: full, verdict: "Énigme · vérification…", kind: "enigme" });
  const r = await analysePhoto({ kind: "riddle", milestone: "enigme_" + k, exercise: k === "dog" ? "dog" : "person", criteria: [], image: full.split(",")[1] });
  st.busy = false;
  const here = () => gst().step === "lock" && lockSt().sub === k;
  if (!r.data) {
    galleryVerdict(galId, "Énigme (non vérifiée)");
    if (here()) riddleWin(k, "Je n'arrive pas à vérifier, mais je te fais confiance !"); else { st.got = true; save(); }
    return;
  }
  if (r.data.verdict === "valide" || r.data.verdict === "presque") {
    galleryVerdict(galId, "Énigme résolue");
    st.msg = "";
    save();
    if (here()) { const m = $(".lk-msg", GIFT) || document.createElement("p"); m.className = "lk-msg ok"; m.textContent = r.data.summary || "Validé !"; $(".lk-riddle", GIFT).appendChild(m); riddleWin(k, r.data.summary || "Validé !"); }
    else { st.got = true; save(); }
    return;
  }
  galleryVerdict(galId, "Énigme : raté");
  st.fails = (st.fails || 0) + 1;
  st.msg = r.data.summary || "Hmm, ce n'est pas ça. Essaie encore !";
  save();
  sfx.fail();
  if (here()) drawRiddle(k);
}

/* Le monde à l'envers : le texte est dessiné tête en bas ; le capteur de mouvement voit le téléphone se retourner.
   Le texte est retourné dans la page elle-même, donc la rotation automatique de l'écran ne le remet pas à l'endroit
   (les téléphones ne pivotent pas l'affichage tête en bas). */
function drawFlipRiddle() {
  const k = "flip", st = rSt(k), R = RIDDLES[k];
  giftFrame(R.name, "", `<div class="lk-riddle">
      <p class="lk-text">${esc(R.text)}</p>
      <div class="lk-flip"><p>Bravo, tu as trouvé :<br>ta lettre est le <b>L</b>.<br>Remets le téléphone à l'endroit !</p></div></div>`,
    riddleBottom(k));
  bindRiddleBottom(k);
  let ref = null, flippedAt = 0, seenFlip = false;
  const onMotion = (e) => {
    const g = e.accelerationIncludingGravity;
    if (!g || g.y == null) return;
    const y = g.y;
    if (ref === null) { if (Math.abs(y) > 6) ref = Math.sign(y); return; }
    const flipped = Math.sign(y) === -ref && Math.abs(y) > 6;
    const now = performance.now();
    if (flipped) { if (!flippedAt) flippedAt = now; if (now - flippedAt > 500 && !seenFlip) { seenFlip = true; bell(88, 0, .5, .14); buzz(40); } }
    else flippedAt = 0;
    if (seenFlip && Math.sign(y) === ref && Math.abs(y) > 6) { cleanup(); riddleWin(k); }
  };
  const cleanup = () => window.removeEventListener("devicemotion", onMotion);
  window.addEventListener("devicemotion", onMotion);
  // iPhone : le capteur demande une autorisation, donnée au premier toucher (ailleurs, l'écoute marche déjà)
  if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
    const ask = () => { DeviceMotionEvent.requestPermission().catch(() => {}); GIFT.removeEventListener("click", ask, true); };
    GIFT.addEventListener("click", ask, true);
    giftCleanup.push(() => GIFT.removeEventListener("click", ask, true));
  }
  giftCleanup.push(cleanup);
  // Sans capteur (ou s'il ne répond pas) : on peut passer au bout de 25 s
  const t = setTimeout(() => { if (!st.got && !st.skipOk) { st.skipOk = true; save(); if (lockSt().sub === k) drawRiddle(k); } }, 25000);
  giftCleanup.push(() => clearTimeout(t));
}

/* Les restes du papier : écarter les morceaux pour trouver la lettre */
function drawScrapsRiddle() {
  const k = "scraps", st = rSt(k), R = RIDDLES[k];
  giftFrame(R.name, "", `<div class="lk-riddle">
      <p class="lk-text">${esc(R.text)}</p>
      <div class="lk-pile"><b class="lk-hidden">S</b></div></div>`,
    riddleBottom(k));
  bindRiddleBottom(k);
  const pile = $(".lk-pile", GIFT), letter = $(".lk-hidden", GIFT);
  const W = pile.clientWidth, H = pile.clientHeight;
  const cols = ["#5a3db3", "#6447c0", "#4b33a0", "#7253cf"];
  const pieces = [];
  for (let i = 0; i < 16; i++) {
    const p = document.createElement("i");
    p.className = "lk-scrap";
    const w = 60 + Math.random() * 50, h = 50 + Math.random() * 45;
    const pts = Array.from({ length: 6 }, (_, j) => { const a = (j / 6) * Math.PI * 2; const rr = 38 + Math.random() * 14; return `${50 + Math.cos(a) * rr}% ${50 + Math.sin(a) * rr}%`; }).join(",");
    const x = W / 2 - w / 2 + (Math.random() - .5) * W * .35, y = H / 2 - h / 2 + (Math.random() - .5) * H * .35;
    p.style.cssText = `width:${w}px;height:${h}px;left:${x}px;top:${y}px;background:${cols[i % 4]};clip-path:polygon(${pts});transform:rotate(${(Math.random() - .5) * 60}deg)`;
    pile.appendChild(p);
    pieces.push(p);
  }
  let drag = null, done = false, lastRip = 0;
  const covered = () => {
    const lr = letter.getBoundingClientRect();
    const cx = lr.left + lr.width / 2, cy = lr.top + lr.height / 2, m = Math.min(lr.width, lr.height) * 0.35;
    return pieces.some((p) => { const r = p.getBoundingClientRect(); return r.right > cx - m && r.left < cx + m && r.bottom > cy - m && r.top < cy + m; });
  };
  pile.onpointerdown = (e) => {
    const p = e.target.closest(".lk-scrap");
    if (!p || done) return;
    e.preventDefault();
    pile.setPointerCapture(e.pointerId);
    drag = { p, x: e.clientX, y: e.clientY, l: parseFloat(p.style.left), t: parseFloat(p.style.top) };
    pile.appendChild(p);
  };
  pile.onpointermove = (e) => {
    if (!drag) return;
    drag.p.style.left = drag.l + e.clientX - drag.x + "px";
    drag.p.style.top = drag.t + e.clientY - drag.y + "px";
    const now = performance.now();
    if (now - lastRip > 160) { lastRip = now; gsfx.rip(); }
  };
  pile.onpointerup = pile.onpointercancel = () => {
    if (!drag) return;
    drag = null;
    if (!done && !covered()) {
      done = true;
      letter.classList.add("found");
      riddleWin(k);
    }
  };
  const t = setTimeout(() => { if (!st.got && !st.skipOk) { st.skipOk = true; save(); } }, 30000);
  giftCleanup.push(() => clearTimeout(t));
}

/* Le final : remettre les lettres dans l'ordre, une silhouette en L-sit sert d'indice */
function drawLockFinal() {
  const l = lockSt();
  const shuffled = l.shuf || (l.shuf = ["T", "S", "L", "I"]);
  let pick = [];
  const draw = () => {
    giftFrame("Le cadenas", l.tries >= 2 ? "Regarde la silhouette : c'est ton tout premier objectif." : "Remets les lettres dans le bon ordre.",
      `<div class="lk-hub">${padlockSVG()}
        ${lockSlots(pick.map((i) => shuffled[i]))}
        <div class="lk-sil">${figureSVG(EXERCISES.lsit.pose)}</div>
        <div class="lk-tiles">${shuffled.map((c, i) => `<button class="lk-tile" data-t="${i}" ${pick.includes(i) ? "disabled" : ""}>${c}</button>`).join("")}</div></div>`,
      `<div class="row lk-row">
        <button class="btn ghost light" id="lk-back">${icon("back")} Énigmes</button>
        <button class="btn ghost light" id="lk-clear" ${pick.length ? "" : "disabled"}>Effacer</button>
        ${l.tries >= 3 ? `<button class="btn ghost light" id="lk-skip">Ouvrir quand même</button>` : ""}
      </div>`);
    $("#lk-back").onclick = () => { l.sub = null; save(); sfx.rep(); drawLock(); };
    $("#lk-clear").onclick = () => { pick = []; bell(76, 0, .3, .08); draw(); };
    const sk = $("#lk-skip"); if (sk) sk.onclick = () => unlock();
    GIFT.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => {
      pick.push(+b.dataset.t);
      bell(79 + pick.length * 2, 0, .3, .1);
      if (pick.length < 4) return draw();
      const w = pick.map((i) => shuffled[i]).join("");
      if (w === LOCK_WORD) return unlock();
      l.tries = (l.tries || 0) + 1; save();
      sfx.fail(); buzz([60, 40, 60]);
      draw();
      $(".lk-slots", GIFT).classList.add("shake");
      setTimeout(() => { pick = []; draw(); }, 900);
    }));
  };
  const unlock = () => {
    pick = [0, 1, 2, 3].map((n) => shuffled.indexOf(LOCK_WORD[n]));
    draw();
    $(".padlock", GIFT).classList.add("open");
    sfx.setDone(); gsfx.jingle(1);
    $(".g-title", GIFT).textContent = "Clic ! Le cadenas saute";
    logEvent("cadeau", { step: "cadenas", tries: l.tries || 0 });
    setTimeout(() => { if (gst().step === "lock") { l.sub = null; save(); giftStep("box"); } }, 1800);
  };
  draw();
}

/* ---------- 3. La boîte résiste : 5 pompes ---------- */
let pushTries = 0;
function drawBox() {
  pushTries = 0;
  giftFrame("Plus qu'à ouvrir…", "Touche le couvercle pour ouvrir la boîte.",
    `<div class="box-holder tap">${boxSVG({ wrapped: false, bow: false, rh: false, rv: false })}<div class="hand hand-lid">${HAND}</div></div>`,
    `<div id="g-resist"></div>`);
  const holder = $(".box-holder", GIFT);
  holder.onclick = () => {
    sfx.unlock();
    pushTries++;
    const lid = $("#g-lid", GIFT);
    lid.classList.remove("strain");
    void lid.getBoundingClientRect();
    lid.classList.add("strain");
    gsfx.jingle(0.8);
    holder.classList.remove("shake");
    void holder.offsetWidth;
    holder.classList.add("shake");
    gsfx.thud();
    buzz([30, 40, 30]);
    $(".hand", GIFT).style.opacity = 0;
    if (pushTries >= 2) showResist();
  };
}
function showResist() {
  setTimeout(fitGift, 0);
  $(".g-title", GIFT).textContent = "Elle résiste !";
  $(".g-hint", GIFT).textContent = "Il va te falloir un peu de force : fais 5 pompes pour l'ouvrir.";
  const box = $(".box-holder", GIFT);
  box.classList.add("small");
  box.onclick = null;
  $("#g-resist").innerHTML = `
    <button class="btn" id="g-nose">${icon("nose")} C'est parti</button>
    <p class="g-note">Pose le téléphone au sol sous ton visage : à chaque pompe, touche l'écran avec le nez.</p>`;
  $("#g-nose").onclick = () => pushupNose();
}

function pushFrame(main, bottom) {
  GIFT.innerHTML = `<div class="g-wrap push">
    <div class="g-top row-top"><span class="g-kick">5 pompes pour ouvrir la boîte</span><button class="icon-btn light" id="g-back" aria-label="Retour">${icon("close")}</button></div>
    <div class="g-stage col">${main}</div>
    <div class="g-bottom">${bottom}</div></div>`;
  $("#g-back").onclick = () => { giftClean(); drawBox(); showResist(); };
}
function repDone(n, total = 5) {
  const el = $("#g-count", GIFT);
  if (el) { el.textContent = n; el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }
  const dots = GIFT.querySelectorAll(".g-dots span");
  dots.forEach((d, i) => d.classList.toggle("on", i < n));
  const mini = $(".mini-box", GIFT);
  if (mini) { mini.classList.remove("jolt"); void mini.offsetWidth; mini.classList.add("jolt"); mini.style.setProperty("--lift", `${n * 3}px`); }
  if (n >= total) sfx.setDone(); else sfx.repOk(n);
  buzz(25);
  say(["Une", "Deux", "Trois", "Quatre", "Cinq !"][n - 1] || String(n));
  if (n >= total) {
    logEvent("cadeau", { step: "pompes", n });
    setTimeout(() => { giftClean(); giftStep("open"); }, 900);
  }
}
const MINI_BOX = `<div class="mini-box"><svg viewBox="0 0 120 90" aria-hidden="true"><defs>${PAPER_DEFS}</defs>
  <rect x="14" y="36" width="92" height="50" rx="4" fill="url(#gkraft)"/><g class="mini-lid"><rect x="8" y="22" width="104" height="18" rx="4" fill="url(#gkraftlid)"/></g></svg></div>`;

function pushupNose() {
  let n = 0, lastTap = 0;
  pushFrame(`<div class="g-countwrap"><div id="g-count" class="g-count">0</div><div class="g-dots big">${"<span></span>".repeat(5)}</div></div>
      <button class="nose-target" id="g-tap"><span>Le nez ici</span></button>`,
    `${MINI_BOX}<p class="g-note center">Descends bien jusqu'à toucher l'écran, puis remonte bras tendus.</p>`);
  $("#g-tap").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const now = Date.now();
    if (now - lastTap < 450 || n >= 5) return;
    lastTap = now;
    n++;
    e.currentTarget.classList.remove("hit"); void e.currentTarget.offsetWidth; e.currentTarget.classList.add("hit");
    repDone(n);
    // Filet de sécurité : si la boîte n'est pas ouverte 2,5 s après la 5e pompe, un bouton apparaît
    if (n >= 5) setTimeout(() => {
      const t = $("#g-tap", GIFT);
      if (t && gst().step === "box") { t.innerHTML = "<span>Ouvrir la boîte</span>"; t.onclick = () => { giftClean(); giftStep("open"); }; }
    }, 2500);
  }, { passive: false });
}

async function pushupCamera() {
  pushFrame(`<div class="cam-box"><div class="cam-mirror${camFacing() === "user" ? "" : " nomirror"}"><video playsinline muted autoplay></video><canvas></canvas></div>${camTools()}
      <div class="cam-hud"><div id="g-count" class="g-count">0</div></div></div>
      <p class="g-note center" id="g-status">Autorise la caméra…</p>`,
    `<div class="g-dots big">${"<span></span>".repeat(5)}</div>${MINI_BOX}
      <button class="btn ghost light" id="g-to-nose">Ça ne compte pas ? Mode nez</button>`);
  $("#g-to-nose").onclick = () => { giftClean(); pushupNose(); };
  $(".cam-flip", GIFT).onclick = (e) => { e.stopPropagation(); flipFacing(); giftClean(); pushupCamera(); };
  const status = (t) => { const s = $("#g-status", GIFT); if (s) s.textContent = t; };
  const video = $("video", GIFT), cv = $(".cam-box canvas", GIFT), g = cv.getContext("2d");
  let stream = null, raf = 0, alive = true;
  giftCleanup.push(() => { alive = false; cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach((t) => t.stop()); });
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: camFacing(), width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    if (!alive) { stream.getTracks().forEach((t) => t.stop()); return; }
    video.srcObject = stream;
    await video.play().catch(() => {});
  } catch {
    if (!alive) return;
    toast("Caméra indisponible : on passe au mode nez");
    giftClean();
    pushupNose();
    return;
  }
  let model;
  try { model = await loadPose(status); }
  catch {
    if (!alive) return;
    toast("Le détecteur n'a pas pu se charger : mode nez");
    giftClean();
    pushupNose();
    return;
  }
  if (!alive) return;
  status("Mets-toi en position de pompe, bras tendus.");
  let n = 0, phase = null, ema = null, lastT = -1, seen = Date.now();
  const angle = (a, b, c, W, H) => {
    const v1x = (a.x - b.x) * W, v1y = (a.y - b.y) * H, v2x = (c.x - b.x) * W, v2y = (c.y - b.y) * H;
    const cos = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1);
    return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  };
  const loop = () => {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    if (video.readyState < 2 || video.currentTime === lastT) return;
    lastT = video.currentTime;
    const W = video.videoWidth, H = video.videoHeight;
    if (cv.width !== W) { cv.width = W; cv.height = H; }
    let res;
    try { res = model.detectForVideo(video, performance.now()); } catch { return; }
    g.clearRect(0, 0, W, H);
    const L = res && res.landmarks && res.landmarks[0];
    detMark($(".cam-box", GIFT), L);
    if (!L) {
      if (Date.now() - seen > 4000) status("Je ne te vois pas : recule le téléphone pour que tout ton corps soit dans l'image.");
      return;
    }
    seen = Date.now();
    const vis = (i) => (L[i].visibility ?? 1);
    const side = vis(11) + vis(13) + vis(15) >= vis(12) + vis(14) + vis(16) ? [11, 13, 15, 23] : [12, 14, 16, 24];
    const [s, e, w, h] = side.map((i) => L[i]);
    // squelette
    g.strokeStyle = "rgba(196,170,255,.95)"; g.lineWidth = Math.max(3, W / 120); g.lineCap = "round";
    g.beginPath(); g.moveTo(w.x * W, w.y * H); g.lineTo(e.x * W, e.y * H); g.lineTo(s.x * W, s.y * H); g.lineTo(h.x * W, h.y * H); g.stroke();
    g.fillStyle = "#f3d27a";
    [s, e, w].forEach((p) => { g.beginPath(); g.arc(p.x * W, p.y * H, Math.max(5, W / 80), 0, 7); g.fill(); });
    if (vis(side[0]) < 0.4 || vis(side[1]) < 0.4 || vis(side[2]) < 0.4) { status("Mets-toi de profil : bras bien visible."); return; }
    const a = angle(s, e, w, W, H);
    ema = ema == null ? a : ema * 0.55 + a * 0.45;
    if (phase === null && ema > 145) { phase = "up"; status("C'est parti ! Descends…"); }
    else if (phase === "up" && ema < 105) { phase = "down"; status("…et remonte !"); bell(72, 0, 0.12, 0.06); }
    else if (phase === "down" && ema > 145) {
      phase = "up";
      n++;
      status(n < 5 ? "Encore !" : "Bravo !");
      repDone(n);
      if (n >= 5) { alive = false; cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach((t) => t.stop()); }
    }
  };
  loop();
}

/* ---------- 4. Ouverture ---------- */
function drawOpen() {
  let rays = "";
  for (let i = 0; i < 18; i++) rays += `<path d="M150 150 L${150 + 260 * Math.cos((i * 20 - 4) * Math.PI / 180)} ${150 + 260 * Math.sin((i * 20 - 4) * Math.PI / 180)} L${150 + 260 * Math.cos((i * 20 + 4) * Math.PI / 180)} ${150 + 260 * Math.sin((i * 20 + 4) * Math.PI / 180)}Z" fill="#ffe9a8" opacity="${i % 2 ? .12 : .2}"/>`;
  giftFrame("Elle s'ouvre !", "", `<div class="box-holder opening">
      <svg class="rays" viewBox="0 0 300 300" aria-hidden="true">${rays}</svg>
      ${boxSVG({ wrapped: false, bow: false, rh: false, rv: false, glow: true })}
      <div class="app-ico"><svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="aig" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9b7fe6"/><stop offset="1" stop-color="#4a2fa8"/></linearGradient></defs>
        <rect width="64" height="64" rx="15" fill="url(#aig)"/><path d="M32 10 Q34 30 54 32 Q34 34 32 54 Q30 34 10 32 Q30 30 32 10Z" fill="#fff"/><circle cx="49" cy="15" r="2" fill="#f3d27a"/><circle cx="15" cy="50" r="1.5" fill="#f3d27a"/></svg>
        <b>calli-dami</b></div>
    </div>`, `<p class="g-hint center reveal">Ton programme était dans la boîte.</p><button class="btn reveal" id="g-next">Découvrir</button>`);
  sfx.unlock();
  gsfx.whoosh();
  setTimeout(() => { sfx.success(); burst(); }, 350);
  setTimeout(() => sfx.sessionEnd(), 1400);
  $("#g-next").onclick = () => giftStep("equip");
}
function burst() {
  const b = $(".box-holder", GIFT);
  if (!b) return;
  const r = b.getBoundingClientRect();
  for (let i = 0; i < 26; i++) {
    const s = document.createElement("i");
    s.className = "spark";
    const a = Math.random() * Math.PI * 2, d = 80 + Math.random() * 160;
    s.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height * 0.3}px;--tx:${Math.cos(a) * d}px;--ty:${Math.sin(a) * d - 60}px;animation-delay:${Math.random() * 0.2}s`;
    GIFT.appendChild(s);
    setTimeout(() => s.remove(), 1600);
  }
}

/* ---------- 5. Le matériel en photo ---------- */
const EQUIP = {
  par: {
    name: "Les parallettes", exercise: "parallettes en bois",
    criteria: ["On voit au moins une parallette (petite barre surélevée posée sur deux pieds)", "C'est un objet réel photographié sur place, pas une image affichée sur un écran"],
    svg: `<svg viewBox="0 0 120 60" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 20h40M20 20l-8 28M48 20l8 28M8 48h14M46 48h14"/><path d="M66 24h40M72 24l-8 24M100 24l8 24M60 48h14M98 48h14" opacity=".55"/></g></svg>`,
  },
  bar: {
    name: "La barre de traction", exercise: "barre de traction",
    criteria: ["On voit une barre de traction (fixée à un cadre de porte, un mur ou un plafond)", "C'est un objet réel photographié sur place, pas une image affichée sur un écran"],
    svg: `<svg viewBox="0 0 120 60" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 6v50M106 6v50" opacity=".45"/><path d="M14 16h92"/><path d="M30 16v-6h8v6M82 16v-6h8v6"/></g></svg>`,
  },
};
function drawEquip() {
  const eq = gst().equip || (gst().equip = {});
  const card = (k) => {
    const st = eq[k] || {};
    const status = st.ok ? `<span class="ok">${icon("check")} ${esc(st.note || "Validé")}</span>`
      : st.busy ? `<span class="busy"><i class="dot-spin"></i> Claude regarde ta photo…</span>`
      : st.msg ? `<span class="ko" title="Toucher pour tout lire">${esc(st.msg)}</span>` : `<span class="muted">À photographier</span>`;
    return `<div class="eq-card ${st.ok ? "done" : ""}">
      <div class="eq-fig">${st.thumb ? `<img src="${st.thumb}" alt="">` : EQUIP[k].svg}</div>
      <div class="eq-txt"><b>${EQUIP[k].name}</b><div class="eq-st">${status}</div>
        ${st.ok ? "" : `<div class="eq-actions"><label class="btn ${st.busy ? "disabled" : ""}">${icon("camera")} ${st.fails ? "Reprendre" : "Photographier"}<input type="file" accept="image/*" capture="environment" data-eq="${k}" hidden ${st.busy ? "disabled" : ""}></label>
        ${st.fails >= 1 && !st.busy ? `<button class="btn ghost light" data-trust="${k}">C'est bien le mien</button>` : ""}</div>`}
      </div></div>`;
  };
  const all = eq.par && eq.par.ok && eq.bar && eq.bar.ok;
  giftFrame("Dernière étape : le matériel", "Prouve que tout est là : prends en photo tes parallettes et ta barre. Claude vérifie.",
    `<div class="eq-list">${card("par")}${card("bar")}</div>`,
    `<button class="btn" id="g-eq-next" ${all ? "" : "disabled"}>${all ? "Continuer" : "Deux photos et c'est bon"}</button>`);
  GIFT.querySelectorAll("input[data-eq]").forEach((inp) => (inp.onchange = () => { if (inp.files[0]) checkEquip(inp.dataset.eq, inp.files[0]); }));
  GIFT.querySelectorAll("[data-trust]").forEach((b) => (b.onclick = () => { eq[b.dataset.trust] = { ...eq[b.dataset.trust], ok: true, busy: false, note: "Validé sur parole", trust: true }; save(); logEvent("materiel", { k: b.dataset.trust, ok: true, trust: true }); sfx.rep(); drawEquip(); }));
  $("#g-eq-next").onclick = () => { sfx.go(); giftStep("intro"); };
  setTimeout(fitGift, 0);
  // Verdict long : 3 lignes, on touche pour tout lire
  GIFT.querySelectorAll(".eq-st .ko").forEach((k) => (k.onclick = () => { k.classList.toggle("open"); fitEquip(); }));
  fitEquip();
}
// Sans chevauchement : si les cartes débordent, on retire le sous-titre puis on réduit les images
function fitEquip() {
  const st = $(".g-stage", GIFT), hint = $(".g-hint", GIFT), wrap = $(".g-wrap", GIFT);
  if (!st || !wrap) return;
  wrap.classList.remove("eq-tight"); if (hint) hint.hidden = false;
  const list = $(".eq-list", GIFT);
  const over = () => (list ? list.scrollHeight : st.scrollHeight) > st.clientHeight - 4;
  if (over() && hint) hint.hidden = true;
  if (over()) wrap.classList.add("eq-tight");
}
async function checkEquip(k, file) {
  const eq = gst().equip;
  let full, thumb;
  try { ({ full, thumb } = await readPhoto(file)); } catch { toast("Impossible de lire cette photo"); return; }
  eq[k] = { ...(eq[k] || {}), busy: true, thumb, msg: "" };
  if (gst().step === "equip") drawEquip();
  const galId = await galleryAdd({ label: EQUIP[k].name, dataUrl: full, verdict: "Matériel · vérification…", kind: "equip" });
  const r = await analysePhoto({ kind: "equipment", milestone: "equip_" + k, exercise: EQUIP[k].exercise, criteria: EQUIP[k].criteria, image: full.split(",")[1] });
  const data = r.data;
  const st = eq[k];
  st.busy = false;
  if (!data) {
    Object.assign(st, { ok: true, note: "Vérification impossible, je te fais confiance", trust: true });
    galleryVerdict(galId, "Matériel (non vérifié)");
  } else if (data.verdict === "valide" || data.verdict === "presque") {
    Object.assign(st, { ok: true, note: data.summary || "Validé par Claude" });
    galleryVerdict(galId, "Matériel validé");
    sfx.success();
  } else {
    st.fails = (st.fails || 0) + 1;
    st.msg = data.summary || "Je ne le vois pas bien. Essaie une autre photo.";
    galleryVerdict(galId, "Matériel refusé");
    sfx.fail();
  }
  save();
  logEvent("materiel", { k, ok: !!st.ok, verdict: data && data.verdict, trust: !!st.trust });
  if (gst().step === "equip") drawEquip();
}

/* ---------- 6. Joyeux Noël : 9 messages courts, un tap = le suivant ---------- */
function noelSlides() {
  const fold = foldable() ? `<span class="ns-note">Pliable ? Plie-le à 90° et pose-le : le chrono s'affiche en haut.</span>` : "";
  return [
    { t: `<span class="xmas">Joyeux Noël</span><span class="xmas-name">${esc(CONFIG.name)} !</span>`, b: "Avec l'aide d'un ami,<br>je t'ai concocté un petit programme.", sign: true, env: true },
    { t: "Ton objectif", b: "D'abord le <b>L-sit</b>, puis la <b>planche</b>.<br>Palier après palier, à ton rythme." },
    { t: "5 minutes par jour", b: "Une séance guidée, à la voix et au chrono.<br>C'est tout." },
    { t: "La régularité,<br>c'est la clé", b: "Un petit effort chaque jour,<br>pour une réussite un jour.", big: true },
    { t: "Ton téléphone devient ton coach", b: `Pose-le sur tes cuisses : il sonne quand ton L-sit est bien horizontal.<br>La caméra, elle, suit ta posture et compte tes répétitions.${fold}` },
    { t: "Mon ami Claude t'accompagne", b: "Aux étapes clés, il vérifie ta posture en photo.<br>Test réussi ? Palier suivant.<br>Trop facile ? Tu avances plus vite." },
    { t: "Les pauses sont autorisées", b: "Séance express ou mode vacances : ta série tient.<br>L'important, c'est de revenir." },
    { t: "Rien n'est inventé", b: `Un programme recoupé avec des références de la discipline :<span class="ns-src">GMB · GymnasticBodies · Antranik · FitnessVolt</span>` },
    { t: "Je compte sur toi", b: "pour devenir un expert !", sign: true, last: true },
  ];
}

// Affiche les messages dans « host » ; onDone est appelé par le bouton du dernier message
function noelDeck(host, { getI, setI, onDone, doneLabel }) {
  const slides = noelSlides();
  const n = slides.length;
  const draw = (dir = 0) => {
    const i = Math.max(0, Math.min(n - 1, getI()));
    const s = slides[i];
    host.innerHTML = `<div class="g-wrap ns-wrap">
      <div class="ns-stage"><div class="ns-card ${dir > 0 ? "in-next" : dir < 0 ? "in-prev" : ""}">
        ${s.env ? `<div class="ns-env">${ENVELOPE}</div>` : ""}
        <h1 class="ns-title ${s.big ? "big" : ""}">${s.t}</h1>
        <p class="ns-body">${s.b}</p>
        ${s.sign ? `<p class="ns-from">${esc(CONFIG.giftFrom)}</p>` : ""}
      </div></div>
      <div class="ns-bottom">
        <button class="ns-back" aria-label="Message précédent" ${i === 0 ? `style="visibility:hidden"` : ""}>${icon("back")}</button>
        <div class="g-dots">${slides.map((_, k) => `<span class="${k <= i ? "on" : ""}"></span>`).join("")}</div>
        ${s.last ? `<button class="btn ns-go">${doneLabel}</button>` : `<span class="ns-tap">Touche pour continuer</span>`}
      </div></div>`;
    const go = (d) => {
      const j = i + d;
      if (j < 0 || j >= n) return;
      setI(j);
      if (d > 0) bell(81 + Math.min(j, 7), 0, .5, .12); else bell(76, 0, .4, .1);
      draw(d);
    };
    const wrap = $(".ns-wrap", host);
    const back = $(".ns-back", host);
    back.onclick = (e) => { e.stopPropagation(); go(-1); };
    const btn = $(".ns-go", host);
    if (btn) btn.onclick = (e) => { e.stopPropagation(); onDone(); };
    let sx = null, sy = 0, moved = false;
    wrap.onpointerdown = (e) => { sx = e.clientX; sy = e.clientY; moved = false; };
    wrap.onpointerup = (e) => {
      if (sx === null) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      sx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { moved = true; go(dx > 0 ? -1 : 1); }
    };
    wrap.onclick = (e) => {
      if (moved) { moved = false; return; }
      if (e.target.closest("button, a")) return;
      if (!s.last) go(1);
    };
  };
  draw();
}

function drawIntro() {
  noelDeck(GIFT, {
    getI: () => gst().slide || 0,
    setI: (i) => { gst().slide = i; save(); },
    doneLabel: "C'est parti",
    onDone: () => { sfx.unlock(); sfx.success(); giftFinish(); },
  });
}

// Relecture depuis l'onglet Progrès
function noelReplay() {
  const ov = document.createElement("div");
  ov.className = "gift-screen ns-replay";
  document.body.appendChild(ov);
  let i = 0;
  noelDeck(ov, { getI: () => i, setI: (j) => (i = j), doneLabel: "Fermer", onDone: () => { sfx.rep(); ov.remove(); } });
}

// Premier affichage : app.js a déjà appelé render() avant que ce fichier soit chargé
if (!state.startedAt) giftShow();

/* ---------- Écran « Monte le son » (une fois par jour) ----------
   Un site ne peut pas lire le volume ni le mode silencieux : on fait écouter un petit air
   et on ne continue que si Damien confirme l'entendre. */
function soundGate(force = false) {
  const key = "calldam.soundok";
  if (!force && localStorage.getItem(key) === today()) return;
  const g = document.createElement("div");
  g.className = "sound-gate";
  g.setAttribute("data-quiet", "");
  g.innerHTML = `<div class="sg-in">
      <div class="sg-ico">${icon("music")}</div>
      <h1>Monte le son</h1>
      <p>Coupe le mode silencieux et monte le volume : ici, tout se fait en musique.</p>
      <button class="btn" id="sg-play">Lancer la musique</button>
      <button class="btn sun" id="sg-ok" hidden>J'entends la musique !</button>
      <button class="btn ghost light" id="sg-again" hidden>Je n'entends rien : rejouer</button>
    </div>`;
  document.body.appendChild(g);
  const play = () => {
    state.settings.sound = true;
    sfx.unlock();
    const tune = [[79, 3], [81, 1], [79, 2], [76, 6]];
    let t = 0;
    for (const [m, l] of tune) { musicBox(m, t, 1.2, 0.14); t += l * 0.2; }
    setTimeout(() => gsfx.jingle(1.2), t * 1000 + 100);
    $("#sg-play", g).hidden = true;
    setTimeout(() => { $("#sg-ok", g).hidden = false; $("#sg-again", g).hidden = false; }, 900);
  };
  $("#sg-play", g).onclick = play;
  $("#sg-again", g).onclick = play;
  $("#sg-ok", g).onclick = () => {
    state.settings.sound = true; save();
    localStorage.setItem(key, today());
    bell(84, 0, 0.5, 0.18); bell(91, 0.08, 0.6, 0.14);
    g.classList.add("out");
    setTimeout(() => g.remove(), 350);
  };
}
{
  const q = new URLSearchParams(location.search);
  if (q.get("try") === "son") soundGate(true);
  else if (!SANDBOX) soundGate();
}
