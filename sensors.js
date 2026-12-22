/* calli-dami : aides en direct pendant les tenues.
   - Capteur jambes : en L-sit, le téléphone posé à plat sur les cuisses bipe quand les jambes sont à l'horizontale.
     (Pas sur le dos : trop de risque de faire tomber le téléphone.)
   - Caméra : détection de posture sur le téléphone (MediaPipe, hors ligne), conseils à la voix. */
"use strict";

// Exercices concernés et règles de posture pour la caméra
const SENSOR_RULES = {
  lsit: { arms: true, legs: true, lsit: true },
  lean: { arms: true, line: true },
  tuckAssist: { arms: true, torso: 25 },
  frog: { torso: 25 },
  tuck: { arms: true, torso: 20 },
  adv: { arms: true, torso: 15 },
  oneLeg: { arms: true, torso: 15 },
  straddleLean: { arms: true, line: true },
  straddle: { arms: true, torso: 12, line: true },
  full: { arms: true, torso: 12, line: true, legs: true },
  tuckFL: { arms: true, torso: 20 },
  hollow: { hollow: true },
  hang: { hang: true },
  support: { arms: true, upright: true },
};
// Répétitions : comptage par angle (caméra) ou par tap du nez
const REP_RULES = {
  pseudo: { cam: "elbow", closed: 105, open: 150, nose: true },
  // Pompes scapulaires : pas de nez (on ne descend pas au sol) ni de caméra (mouvement de quelques cm) : Damien compte
  legRaise: { cam: "hip", closed: 115, open: 155 },
  kneeRaise: { cam: "hip", closed: 100, open: 150 },
  lyingLegRaise: { cam: "hip", closed: 115, open: 155 },
  compression: { cam: "lift" },
};
const HORIZONTAL_EX = new Set(["lean", "tuckAssist", "frog", "tuck", "adv", "oneLeg", "straddleLean", "straddle", "full", "tuckFL", "hollow"]);
// Moyenne glissante des points du squelette (réduit le tremblement image par image)
// Sons de posture : seulement quand le verdict change, buzzer au plus toutes les 4 s
function postureSound(j) {
  if (!RUN || !sensorActivePhase() || RUN.paused) return;
  const now = Date.now();
  if (j.ok) { sfx.postureGood(); return; }
  if (now - (SENS.lastBuzz || 0) < 4000) return;
  SENS.lastBuzz = now;
  if (j.unseen) sfx.unseen(); else sfx.postureBad();
}
function smoothLm(prev, L, a = 0.35) {
  if (!prev || prev.length !== L.length) return L.map((p) => ({ ...p, visibility: p.visibility ?? 1 }));
  return L.map((p, i) => ({ x: prev[i].x + a * (p.x - prev[i].x), y: prev[i].y + a * (p.y - prev[i].y), z: p.z, visibility: prev[i].visibility + a * ((p.visibility ?? 1) - prev[i].visibility) }));
}
const TILT_EX = new Set(["lsit", "lsitChairs"]);
const SENS = { rep: null, mode: "off", stream: null, video: null, canvas: null, raf: 0, model: null, loading: false, tilt: null, last: {}, lastSay: 0, goodSince: 0, praised: false, bad: null, badSince: 0, beep: 0 };

let poseModel = null;
async function loadPose(status) {
  if (poseModel) return poseModel;
  status("Chargement du détecteur de mouvement… (20 Mo, une seule fois)");
  const vision = await import("./vendor/vision_bundle.mjs");
  const files = await vision.FilesetResolver.forVisionTasks(new URL("./vendor/wasm", location.href).href);
  const opts = (delegate) => ({ baseOptions: { modelAssetPath: new URL("./vendor/pose_landmarker_lite.task", location.href).href, delegate }, runningMode: "VIDEO", numPoses: 1 });
  try { poseModel = await vision.PoseLandmarker.createFromOptions(files, opts("GPU")); }
  catch { poseModel = await vision.PoseLandmarker.createFromOptions(files, opts("CPU")); }
  return poseModel;
}

const sensorEx = () => { const st = RUN && stepAt(RUN.i); return st ? st.b.ex : null; };
const sensorActivePhase = () => RUN && ["hold", "testRun"].includes(RUN.phase);
const camPhases = ["prep", "hold", "testReady", "testRun", "testRest", "rest", "reps"];
function sensorEligible(ex, mode) {
  if (!ex) return false;
  if (RUN && RUN.phase === "reps") return mode === "cam" && !!(REP_RULES[ex] && REP_RULES[ex].cam);
  return mode === "cam" ? !!SENSOR_RULES[ex] : mode === "tilt" ? TILT_EX.has(ex) : false;
}

function sensorStop() {
  cancelAnimationFrame(SENS.raf);
  SENS.raf = 0;
  if (SENS.stream) SENS.stream.getTracks().forEach((t) => t.stop());
  SENS.stream = null;
  if (SENS.tilt) window.removeEventListener("deviceorientation", SENS.tilt);
  SENS.tilt = null;
  clearInterval(SENS.beep);
  SENS.beep = 0;
}

function sensorChips(ex) {
  const m = state.settings.sensor || "off";
  const opts = [["off", "Sans aide"], ...(TILT_EX.has(ex) ? [["tilt", "Capteur jambes"]] : []), ...(SENSOR_RULES[ex] ? [["cam", "Caméra"]] : [])];
  if (opts.length < 2) return "";
  const help = m === "tilt" ? "Pose le téléphone à plat sur tes cuisses, écran vers le haut : deux notes quand tes jambes sont à l'horizontale, un buzzer quand elles tombent."
    : m === "cam" ? "Pose le téléphone debout à 2 m, de profil : la caméra suit ta posture et te corrige à la voix. Rien ne quitte le téléphone." : "";
  return `<div class="sens-pick"><div class="row" style="gap:6px">${opts.map(([k, l]) => `<button class="chip ${m === k ? "on" : ""}" data-sens="${k}">${l}</button>`).join("")}</div>
    ${help ? `<p class="tiny muted" style="margin:.5dvh 0 0">${help}</p>` : ""}</div>`;
}

async function sensorSetMode(m) {
  if (m === "tilt" && typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
    // iPhone : autorisation obligatoire. Ailleurs on continue, le badge dira s'il n'y a pas de signal.
    try { await DeviceOrientationEvent.requestPermission(); } catch {}
  }
  state.settings.sensor = m;
  save();
  if (m !== "cam") sensorStop();
  renderRunner();
}

// Appelé après chaque affichage du lecteur de séance
function sensorAfterRender() {
  if (!RUN) return;
  const mode = state.settings.sensor || "off";
  const ex = sensorEx();
  if (RUN.phase === "finish") {
    sensorStop();
    if (RUN.day.type === "T" && RUN.certified) {
      const h = $("#overlay h1");
      if (h) h.insertAdjacentHTML("afterend", `<p class="center certified">${icon("check")} Test certifié par la caméra</p>`);
    }
    const s = RUN.sens;
    if (s && s.total > 20) {
      const pct = Math.round((s.ok / s.total) * 100);
      const h = $("#overlay h1");
      if (h) h.insertAdjacentHTML("afterend", `<p class="center small sens-sum">${icon(s.kind === "cam" ? "camera" : "eye")} ${s.kind === "cam" ? "Posture correcte" : "Horizontal"} ${pct} % du temps de tenue</p>`);
    }
    return;
  }
  if (RUN.phase === "intro" && ex) {
    const go = $("#btn-intro-go");
    if (go) {
      go.insertAdjacentHTML("beforebegin", sensorChips(ex));
      document.querySelectorAll("[data-sens]").forEach((b) => (b.onclick = () => sensorSetMode(b.dataset.sens)));
    }
  }
  if (RUN.phase === "reps") {
    repsAfterRender(ex);
    if (repMode(ex) === "cam") return camRun(ex);
    if (SENS.stream) sensorStop();
    return;
  }
  if (!sensorEligible(ex, mode)) {
    const keepForReps = RUN.phase === "rest" && REP_RULES[ex] && repMode(ex) === "cam";
    if (SENS.stream && !keepForReps && !(mode === "cam" && camPhases.includes(RUN.phase) && SENSOR_RULES[ex])) sensorStop();
    return;
  }
  if (mode === "tilt") return tiltRun(ex);
  if (mode === "cam" && camPhases.includes(RUN.phase)) camRun(ex);
}

/* ---------- Capteur jambes (accéléromètre / orientation), L-sit uniquement ---------- */
function tiltRun(ex) {
  if (!SENS.tilt) {
    SENS.tilt = (e) => { SENS.last = { beta: e.beta, gamma: e.gamma, t: Date.now() }; };
    window.addEventListener("deviceorientation", SENS.tilt);
  }
  clearInterval(SENS.beep);
  if (!sensorActivePhase()) return;
  RUN.sens = RUN.sens || { ok: 0, total: 0, kind: "tilt" };
  const fig = $("#overlay .runner-fig");
  if (fig) fig.insertAdjacentHTML("afterend", `<div class="sens-badge" id="sens-b">Capteur jambes</div>`);
  SENS.bad = null; SENS.badSince = 0; SENS.tiltOk = null;
  SENS.beep = setInterval(() => {
    if (!RUN || !sensorActivePhase() || RUN.paused) return;
    const { beta, gamma, t } = SENS.last;
    const b = $("#sens-b");
    if (beta == null || Date.now() - t > 1500) { if (b) b.textContent = "Capteur sans signal"; return; }
    const tol = ex === "lsit" ? 12 : 10;
    const level = Math.abs(beta) <= tol && Math.abs(gamma) <= 14;
    RUN.sens.total++;
    if (level) {
      RUN.sens.ok++;
      if (SENS.tiltOk !== true) { SENS.tiltOk = true; sfx.postureGood(); }
      SENS.bad = null;
      if (b) { b.textContent = "Horizontal"; b.className = "sens-badge ok"; }
    } else {
      // Haut du téléphone vers la tête : beta < 0 = tête plus basse que les hanches
      const msg = ex === "lsit" ? (beta > 0 ? "Lève les jambes" : "Baisse un peu les jambes")
        : Math.abs(gamma) > 14 ? "Reste bien droit, tu penches" : beta < 0 ? "Hanches trop hautes" : "Remonte les hanches";
      if (b) { b.textContent = msg; b.className = "sens-badge ko"; }
      if (SENS.bad !== msg) { SENS.bad = msg; SENS.badSince = Date.now(); }
      if (Date.now() - SENS.badSince > 500 && SENS.tiltOk !== false && Date.now() - (SENS.lastBuzz || 0) > 4000) { SENS.tiltOk = false; SENS.lastBuzz = Date.now(); sfx.postureBad(); }
      if (Date.now() - SENS.badSince > 900 && Date.now() - SENS.lastSay > 3500) { SENS.lastSay = Date.now(); say(msg); }
    }
  }, 250);
}

/* ---------- Caméra : posture en direct ---------- */
async function camRun(ex) {
  const fig = $("#overlay .runner-fig");
  if (!fig) return;
  fig.classList.add("live");
  if (!SENS.video) {
    SENS.video = document.createElement("video");
    SENS.video.playsInline = true; SENS.video.muted = true; SENS.video.autoplay = true;
    SENS.canvas = document.createElement("canvas");
  }
  fig.innerHTML = `<div class="live-mirror${camFacing() === "user" ? "" : " nomirror"}"></div><div class="live-cue" id="live-cue">${SENS.cue || ""}</div>${camTools()}`;
  $(".cam-flip", fig).onclick = (e) => { e.stopPropagation(); flipFacing(); cancelAnimationFrame(SENS.raf); if (SENS.stream) SENS.stream.getTracks().forEach((t) => t.stop()); SENS.stream = null; camRun(ex); };
  $(".live-mirror", fig).append(SENS.video, SENS.canvas);
  if (SENS.video.srcObject && SENS.video.paused) SENS.video.play().catch(() => {});
  SENS.ex = ex;
  if (sensorActivePhase()) { RUN.sens = RUN.sens || { ok: 0, total: 0, kind: "cam" }; SENS.goodSince = 0; SENS.praised = false; SENS.bad = null; SENS.testGood = 0; SENS.v = null; }
  const cue = (t, cls = "") => { SENS.cue = t; const c = $("#live-cue"); if (c) { c.textContent = t; c.className = "live-cue " + cls; } };
  if (SENS.stream || SENS.loading) return;
  SENS.loading = true;
  try {
    SENS.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: camFacing(), width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    SENS.video.srcObject = SENS.stream;
    await SENS.video.play().catch(() => {});
    SENS.model = await loadPose((t) => cue(t));
    cue("Je te vois quand tu es en place");
  } catch {
    SENS.loading = false;
    sensorStop();
    toast("Caméra ou détecteur indisponible");
    state.settings.sensor = "off";
    save();
    return;
  } finally { SENS.loading = false; }
  if (!RUN) return sensorStop();
  camLoop(cue);
}

function poseAngle(a, b, c, W, H) {
  const v1x = (a.x - b.x) * W, v1y = (a.y - b.y) * H, v2x = (c.x - b.x) * W, v2y = (c.y - b.y) * H;
  const cos = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}
// Angle d'un segment par rapport à l'horizontale (0 = horizontal), signe : positif si b est plus haut que a
function slope(a, b, W, H) {
  const dx = Math.abs(b.x - a.x) * W, dy = (a.y - b.y) * H;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

function judge(L, ex, W, H) {
  const r = SENSOR_RULES[ex] || {};
  const vis = (i) => L[i].visibility ?? 1;
  const side = vis(11) + vis(13) + vis(15) + vis(23) >= vis(12) + vis(14) + vis(16) + vis(24) ? 0 : 1;
  const [S, E, Wr, Hp, K, A] = (side ? [12, 14, 16, 24, 26, 28] : [11, 13, 15, 23, 25, 27]).map((i) => L[i]);
  const idx = side ? [12, 14, 16, 24, 26, 28] : [11, 13, 15, 23, 25, 27];
  const pts = [S, E, Wr, Hp, K, A];
  if (vis(idx[0]) < 0.5 || vis(idx[3]) < 0.5) return { msg: "Mets-toi de profil, en entier dans l'image", pts, ok: false, unseen: true };
  // Ce que la règle doit voir : une partie hors champ n'est jamais comptée comme bonne
  const need = new Set();
  if (r.arms || r.hang) { need.add(1); need.add(2); }
  if (r.line || r.lsit || r.hollow) need.add(5);
  if (r.legs) { need.add(4); need.add(5); }
  const off = (i) => vis(idx[i]) < 0.5 || L[idx[i]].x < 0.01 || L[idx[i]].x > 0.99 || L[idx[i]].y < 0.01 || L[idx[i]].y > 0.99;
  if ((need.has(5) && off(5)) || (need.has(4) && off(4))) return { msg: "Recule : je ne vois pas tes pieds", pts, ok: false, unseen: true };
  if (need.has(2) && off(2)) return { msg: "Recule : je ne vois pas tes mains", pts, ok: false, unseen: true };
  if (need.has(1) && off(1)) return { msg: "Je ne vois pas ton bras : mets-toi bien de profil", pts, ok: false, unseen: true };
  const issues = [];
  if (r.arms && poseAngle(S, E, Wr, W, H) < 150) issues.push("Tends les bras");
  if (r.torso) {
    const sl = slope(S, Hp, W, H); // >0 : hanches plus hautes que les épaules
    if (sl > r.torso) issues.push("Hanches trop hautes");
    else if (sl < -r.torso) issues.push("Remonte les hanches");
  }
  if (r.line && vis(idx[5]) > 0.4) {
    const line = poseAngle(S, Hp, A, W, H);
    if (line < 155) issues.push(Hp.y < Math.min(S.y, A.y) ? "Rentre le bassin, aligne-toi" : "Gaine, aligne ton corps");
  }
  if (r.legs && poseAngle(Hp, K, A, W, H) < 155) issues.push("Tends les jambes");
  if (r.lsit && vis(idx[5]) > 0.4) { const sl = slope(Hp, A, W, H); if (sl < -12) issues.push("Lève les jambes"); }
  if (r.hollow && vis(idx[5]) > 0.4) {
    // Allongé : épaules et pieds décollés, corps en banane
    if (S.y > Hp.y - 0.01) issues.push("Décolle les épaules");
    else if (A.y > Hp.y - 0.005) issues.push("Décolle les pieds");
    else if (poseAngle(S, Hp, A, W, H) < 125) issues.push("Allonge-toi plus, jambes plus basses");
  }
  if (r.hang) {
    if (poseAngle(S, E, Wr, W, H) < 150) issues.push("Bras tendus, laisse-toi pendre");
    else if (Wr.y > S.y) issues.push("Accroche-toi à la barre");
  }
  if (r.upright && Math.abs(slope(S, Hp, W, H)) < 60) issues.push("Reste droit au-dessus des mains");
  return { msg: issues[0] || "", pts, ok: !issues.length };
}

function camLoop(cue) {
  const v = SENS.video, cv = SENS.canvas, g = cv.getContext("2d");
  let lastT = -1;
  const loop = () => {
    if (!RUN || !SENS.stream) return;
    SENS.raf = requestAnimationFrame(loop);
    if (v.readyState < 2 || v.currentTime === lastT) return;
    lastT = v.currentTime;
    const W = v.videoWidth, H = v.videoHeight;
    if (cv.width !== W) { cv.width = W; cv.height = H; }
    let res;
    try { res = SENS.model.detectForVideo(v, performance.now()); } catch { return; }
    g.clearRect(0, 0, W, H);
    const L = res && res.landmarks && res.landmarks[0];
    detMark($("#overlay .runner-fig"), L);
    if (RUN.phase === "reps") {
      if (!L) { cue("Je ne te vois pas", "ko"); return; }
      const t = repCam(L, W, H);
      cue(t, t === "Vas-y" ? "ok" : "");
      return;
    }
    const active = sensorActivePhase() && !RUN.paused;
    if (!L) { SENS.sm = null; cue(active ? "Je ne te vois pas" : "Place-toi dans l'image", "ko"); if (active) RUN.sens.unseen = (RUN.sens.unseen || 0) + 1; return; }
    // Lissage des points (~0,3 s) puis verdict stable : il doit tenir 0,4 s avant de changer
    SENS.sm = smoothLm(SENS.sm, L);
    const raw = judge(SENS.sm, SENS.ex, W, H);
    const now0 = Date.now();
    const key = raw.ok ? "ok" : raw.msg;
    if (!SENS.v || SENS.v.key === key) { if (!SENS.v && raw.ok) postureSound(raw); SENS.v = { key, j: raw }; SENS.pend = null; }
    else if (!SENS.pend || SENS.pend.key !== key) SENS.pend = { key, since: now0 };
    else if (now0 - SENS.pend.since > 400) { SENS.v = { key, j: raw }; SENS.pend = null; postureSound(raw); }
    const j = { ...SENS.v.j, pts: raw.pts };
    if (!active && raw.unseen === undefined && W < H && HORIZONTAL_EX.has(SENS.ex) && !SENS.tipShown) { SENS.tipShown = true; say("Astuce : pose le téléphone couché, je te verrai mieux"); }
    g.strokeStyle = j.ok ? "rgba(120,220,160,.95)" : "rgba(240,168,104,.95)";
    g.lineWidth = Math.max(4, W / 110); g.lineCap = "round"; g.lineJoin = "round";
    const [S, E, Wr, Hp, K, A] = j.pts;
    g.beginPath(); g.moveTo(Wr.x * W, Wr.y * H); g.lineTo(E.x * W, E.y * H); g.lineTo(S.x * W, S.y * H); g.lineTo(Hp.x * W, Hp.y * H); g.lineTo(K.x * W, K.y * H); g.lineTo(A.x * W, A.y * H); g.stroke();
    if (!active) {
      cue(j.unseen ? j.msg : W < H && HORIZONTAL_EX.has(SENS.ex) ? "Prêt · astuce : téléphone couché" : "Prêt quand tu veux", j.unseen ? "ko" : "");
      if (j.unseen && Date.now() - SENS.lastSay > 5000) { SENS.lastSay = Date.now(); say(j.msg); }
      return;
    }
    // Hors champ : ni bon ni mauvais pour le %, mais jamais validé
    if (j.unseen) RUN.sens.unseen = (RUN.sens.unseen || 0) + 1;
    else RUN.sens.total++;
    const now = Date.now();
    if (RUN.phase === "testRun") {
      RUN.certified = true;
      if (j.ok) SENS.testGood = now;
      else if (SENS.testGood && now - SENS.testGood > 900 && now - RUN.t0 > 1500) {
        SENS.testGood = 0;
        const stop = $("#btn-sw-stop");
        const why = j.unseen ? "Je ne te vois plus" : "Posture cassée";
        if (stop) { cue(why + " : chrono arrêté", "ko"); buzzer(0.5); say(why + ", chrono arrêté"); stop.click(); }
        return;
      }
    }
    if (j.ok) {
      RUN.sens.ok++;
      SENS.bad = null;
      cue("Bonne posture", "ok");
      if (!SENS.goodSince) SENS.goodSince = now;
      if (!SENS.praised && now - SENS.goodSince > 2500 && now - SENS.lastSay > 3000) { SENS.praised = true; SENS.lastSay = now; say(pick(["Parfait, tiens !", "C'est ça !", "Belle ligne !"])); }
    } else {
      SENS.goodSince = 0;
      cue(j.msg, "ko");
      if (SENS.bad !== j.msg) { SENS.bad = j.msg; SENS.badSince = now; }
      if (now - SENS.badSince > 900 && now - SENS.lastSay > 3500) { SENS.lastSay = now; say(j.msg); }
    }
  };
  loop();
}

/* ---------- Répétitions : caméra ou tap du nez ---------- */
function repModes(ex) {
  const r = REP_RULES[ex];
  if (!r) return [];
  return [["off", "Je compte"], ...(r.cam ? [["cam", "Caméra"]] : []), ...(r.nose ? [["nose", "Nez"]] : [])];
}
function repMode(ex) {
  const m = (state.settings.repMode || {})[ex] || "off";
  return repModes(ex).some(([k]) => k === m) ? m : "off";
}
function repSetMode(ex, m) {
  state.settings.repMode = { ...(state.settings.repMode || {}), [ex]: m };
  if (RUN) RUN.repCount = null;
  save();
  if (m !== "cam") sensorStop();
  renderRunner();
}
function repsAfterRender(ex) {
  const st = stepAt(RUN.i);
  const modes = repModes(ex);
  if (!modes.length) return;
  const m = repMode(ex);
  RUN.repCount = RUN.repCount && RUN.repCount.i === RUN.i ? RUN.repCount : { i: RUN.i, n: 0, mode: m };
  RUN.repCount.mode = m;
  const target = st.b.value;
  const btn = $("#btn-reps");
  if (btn) btn.insertAdjacentHTML("beforebegin", `<div class="sens-pick"><div class="row" style="gap:6px">${modes.map(([k, l]) => `<button class="chip ${m === k ? "on" : ""}" data-rep="${k}">${l}</button>`).join("")}</div>
    <p class="tiny muted" style="margin:.5dvh 0 0">${m === "cam" ? "Téléphone debout à 2 m, de profil : chaque répétition complète est comptée." : m === "nose" ? "Téléphone sous ton visage : touche l'écran avec le nez à chaque répétition." : "Compte toi-même, puis touche « Fait »."}</p></div>`);
  document.querySelectorAll("[data-rep]").forEach((b) => (b.onclick = () => repSetMode(ex, b.dataset.rep)));
  const tm = $("#overlay .timer.small");
  if (m !== "off" && tm) tm.innerHTML = `<span id="rep-n">${RUN.repCount.n}</span> / ${target}`;
  if (m === "nose") {
    const fig = $("#overlay .runner-fig");
    if (fig) {
      fig.outerHTML = `<button class="nose-target runner-nose" id="rep-tap"><span>Le nez ici</span></button>`;
      let last = 0;
      $("#rep-tap").addEventListener("pointerdown", (e) => {
        e.preventDefault();
        const now = Date.now();
        if (now - last < 650) return;
        last = now;
        e.currentTarget.classList.remove("hit"); void e.currentTarget.offsetWidth; e.currentTarget.classList.add("hit");
        repHit();
      });
    }
  }
}
function repHit() {
  if (!RUN || RUN.phase !== "reps" || !RUN.repCount) return;
  const st = stepAt(RUN.i);
  RUN.repCount.n++;
  const n = RUN.repCount.n;
  const el = $("#rep-n");
  if (el) { el.textContent = n; el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }
  if (n >= st.b.value) sfx.setDone(); else sfx.repOk(n);
  buzz(20);
  if (n >= st.b.value) {
    RUN.verified = (RUN.verified || 0) + 1;
    recordReps(st.b.ex, n, RUN.repCount.mode === "cam" ? "cam" : "nose");
    RUN.repCount = null;
    say(pick(LINES.holdEnd));
    setTimeout(() => { if (RUN && RUN.phase === "reps") afterSet(); }, 500);
  } else if (st.b.value - n <= 3) say(String(st.b.value - n === 1 ? "Dernière !" : st.b.value - n));
}
function repCam(L, W, H) {
  const ex = SENS.ex, r = REP_RULES[ex];
  if (!r || !r.cam || !RUN.repCount) return "";
  const vis = (i) => L[i].visibility ?? 1;
  const left = vis(11) + vis(13) + vis(23) + vis(25) >= vis(12) + vis(14) + vis(24) + vis(26);
  const [S, E, Wr, Hp, K, A] = (left ? [11, 13, 15, 23, 25, 27] : [12, 14, 16, 24, 26, 28]).map((i) => L[i]);
  const rc = RUN.repCount;
  let v;
  if (r.cam === "elbow") v = poseAngle(S, E, Wr, W, H);
  else if (r.cam === "hip") v = poseAngle(S, Hp, K, W, H);
  else {
    // Compression : on suit la hauteur des chevilles par rapport à leur position au sol
    const torso = Math.hypot((S.x - Hp.x) * W, (S.y - Hp.y) * H) || 1;
    rc.floor = rc.floor == null ? A.y : Math.max(rc.floor, A.y);
    const lift = ((rc.floor - A.y) * H) / torso;
    v = 180 - lift * 300; // lift 0.15 du buste ≈ 135
    r.closed = 140; r.open = 168;
  }
  rc.ema = rc.ema == null ? v : rc.ema * 0.55 + v * 0.45;
  if (!rc.st && rc.ema > r.open) rc.st = "open";
  else if (rc.st === "open" && rc.ema < r.closed) { rc.st = "closed"; bell(72, 0, 0.1, 0.05); }
  else if (rc.st === "closed" && rc.ema > r.open) { rc.st = "open"; repHit(); }
  return rc.st ? (rc.st === "open" ? "Vas-y" : "Reviens") : "Mets-toi en position de départ";
}
