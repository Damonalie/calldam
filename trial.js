/* calli-dami : mode essai, ouvert depuis la page coach (index.html?sandbox&try=…).
   Données séparées de celles de Damien, aucun événement envoyé au journal. */
"use strict";

(() => {
  if (!SANDBOX) return;
  const t = new URLSearchParams(location.search).get("try");
  // Barre permanente du mode essai : retour à la page coach, aux tests, à la simulation
  const bar = document.createElement("nav");
  bar.className = "sandbox-bar";
  bar.setAttribute("data-quiet", "");
  bar.innerHTML = `<a href="coach.html#suivi">‹ Coach</a><a href="coach.html#tests">Tests</a>${SIM ? `<button class="sim-flag" type="button"></button>` : `<a href="./?sandbox&sim">Simulation</a><span class="sb-tag">Mode essai</span>`}`;
  document.body.classList.add("sandbox");
  document.body.appendChild(bar);
  const flag = SIM ? bar.querySelector(".sim-flag") : bar.querySelector(".sb-tag");
  if (SIM) { simPanel(flag); return; }
  if (!t) return;

  const fresh = (patch = {}) => {
    sensorStop();
    state = Object.assign(defaultState(), patch);
    save();
  };
  const started = (patch = {}) => fresh({ startedAt: new Date().toISOString(), gift: { step: "done", equip: {} }, ...patch });
  const atStage = (stage, patch = {}) => started({ pos: { stage, week: 0, day: 1 }, ...patch });
  const gift = (step) => {
    fresh({ gift: { step, equip: {} } });
    render();
  };

  const TRIES = {
    countdown: () => gift("ribbons"),
    gift: () => gift("ribbons"),
    paper: () => gift("paper"),
    lock: () => gift("lock"),
    attente: () => { gift("ribbons"); setTimeout(() => drawWait(false), 50); },
    magique: () => { gift("ribbons"); setTimeout(() => drawMagic(), 50); },
    pushups: () => { gift("box"); setTimeout(() => showResist(), 50); },
    open: () => gift("open"),
    equip: () => gift("equip"),
    noel: () => gift("intro"),
    session: () => { atStage(2); render(); runSession(todaySession()); },
    reps: () => { atStage(3); render(); runSession(todaySession()); const i = RUN.steps.findIndex((s) => s.b.ex === "pseudo"); if (i >= 0) { RUN.i = i; RUN.phase = "reps"; renderRunner(); } },
    express: () => { atStage(2); render(); runSession(expressSession()); },
    test: () => { atStage(2, { earlyTest: true }); render(); runSession(todaySession()); },
    tilt: () => { atStage(0, { settings: { sound: true, voice: true, sensor: "tilt" } }); render(); runSession(todaySession()); },
    cam: () => { atStage(2, { settings: { sound: true, voice: true, sensor: "cam" } }); render(); runSession(todaySession()); },
    photo: () => { atStage(2, { stagePassed: { lsit: today(), bases: today(), tuck1: today() } }); render(); openPhoto("tuck"); },
    badges: () => {
      atStage(4, { stagePassed: { lsit: today(), bases: today(), tuck1: today(), tuck2: today() }, records: { lsit: 32, tuck: 12 },
        history: [{ date: today(), kind: "A", feeling: "ok" }], activity: { [today()]: true } });
      tab = "badges";
      checkBadges();
      render();
    },
    letter: () => {
      started({ msgs: { w1: { body: "Exemple de mot du coach : belle régularité cette semaine, cinq séances sur sept. Ton tuck tient déjà 12 secondes. Objectif de la semaine : deux séances de plus sur la barre.", read: false, date: today() } } });
      render();
    },
    voice: () => { started(); render(); openSettings(); },
    gallery: () => { started(); tab = "gallery"; render(); },
    sons: () => {
      started(); render();
      const L = [["repOk", "Répétition validée (nez ou caméra)", () => { [1, 2, 3].forEach((n, i) => setTimeout(() => sfx.repOk(n), i * 450)); }],
        ["setDone", "Série terminée", () => sfx.setDone()],
        ["postureGood", "Posture devenue bonne", () => sfx.postureGood()],
        ["postureBad", "Posture à corriger", () => sfx.postureBad()],
        ["unseen", "Corps hors champ", () => sfx.unseen()],
        ["success", "Test ou photo réussi", () => sfx.success()],
        ["fail", "Test ou photo raté", () => sfx.fail()],
        ["tick", "Décompte 3, 2, 1", () => [3, 2, 1].forEach((n, i) => setTimeout(() => sfx.tick(n), i * 600))],
        ["go", "Top départ", () => sfx.go()], ["holdEnd", "Fin de tenue", () => sfx.holdEnd()],
        ["sessionEnd", "Séance terminée", () => sfx.sessionEnd()], ["badge", "Nouveau badge", () => sfx.badge()]];
      openOverlay(`<div class="runner-top"><span class="kicker">Tous les sons</span><button class="icon-btn" id="x">${icon("close")}</button></div>
        <div class="sound-list">${L.map(([k, t], i) => `<button class="btn secondary" data-snd="${i}">${icon("music")} ${t}</button>`).join("")}</div>`);
      $("#x").onclick = closeOverlay;
      document.querySelectorAll("[data-snd]").forEach((b) => (b.onclick = () => { sfx.unlock(); L[+b.dataset.snd][2](); }));
    },
    vacation: () => { started(); setVacation(true); render(); },
  };
  if (TRIES[t]) setTimeout(TRIES[t], 0);
})();

/* ---------- Simulation jour après jour ---------- */
function simPanel(flag) {
  const DAY = 86400000;
  const RealNow = () => Date.now() - window.__simOff;
  const setNow = (ms) => { window.__simOff = ms - RealNow(); localStorage.setItem("calldam.sim.offset", String(window.__simOff)); };
  const reload = () => location.reload();
  const fmt = (d) => d.toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  flag.textContent = "Simu · " + new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

  // Fait la séance du jour sans passer par l'écran guidé
  const doSession = (feeling) => {
    ensureStarted();
    if (doneToday() || finished()) return false;
    const s = todaySession();
    if (s.type === "T") return doTest(true, feeling);
    completeSession(s, { feeling });
    return true;
  };
  const doTest = (pass, feeling = "ok") => {
    ensureStarted();
    if (finished()) return false;
    let s = todaySession();
    if (s.type !== "T") s = sessionAt(state.pos, { early: true });
    const results = {};
    for (const x of s.stage.tests) results[x.ex] = pass ? x.target + 2 : Math.max(1, Math.round(x.target * 0.6));
    for (const [ex, v] of Object.entries(results)) state.records[ex] = Math.max(state.records[ex] || 0, v);
    completeSession(s, { feeling, results });
    return true;
  };
  // Les boutons qui font avancer le programme considèrent le cadeau comme déjà ouvert
  const ensureStarted = () => {
    if (state.startedAt) return;
    state.startedAt = new Date().toISOString();
    state.gift = { ...state.gift, step: "done" };
    save();
    if (typeof giftHide === "function") giftHide();
  };
  const nextDay = (n = 1) => { const d = new Date(Date.now() + n * DAY); d.setHours(18, 0, 0, 0); setNow(d.getTime()); };
  const preXmas = async (iso) => { localStorage.removeItem("calldam.sim"); setNow(new Date(iso).getTime()); await galleryClearSandbox(); reload(); };

  // Le badge « Simu » en haut sert de bouton : rien ne masque le contenu
  const btn = flag;
  flag.classList.add("sim-flag"); flag.setAttribute("role", "button");
  flag.textContent += " ▾";
  const box = document.createElement("div");
  box.className = "sim-box"; box.hidden = true;
  document.body.append(box);
  const draw = () => {
    const st = STAGES[Math.min(state.pos.stage, STAGES.length - 1)];
    const where = !state.startedAt ? "Cadeau pas encore ouvert"
      : finished() ? "Programme terminé"
      : `Palier ${state.pos.stage + 1} · ${esc(st.title)}<br>Semaine ${state.pos.week + 1}, jour ${state.pos.day} · ${esc(todaySession().title)}${doneToday() ? " (faite)" : ""}`;
    box.innerHTML = `<p class="sim-now"><b>${esc(fmt(new Date()))}</b><br><span>${where}</span></p>
      <p class="sim-l">Séance du jour</p>
      <div class="sim-row"><button data-a="easy">Facile</button><button data-a="ok">Bien</button><button data-a="hard">Trop dur</button></div>
      <p class="sim-l">Test du palier</p>
      <div class="sim-row"><button data-a="pass">Réussi</button><button data-a="fail">Raté</button></div>
      <p class="sim-l">Avancer le temps</p>
      <div class="sim-row"><button data-a="d1">Jour suivant</button><button data-a="w1">+7 j avec séances</button></div>
      <p class="sim-l">Avant Noël (repart de zéro)</p>
      <div class="sim-row"><button data-a="x23">23 déc.</button><button data-a="x24">24 déc. 18 h</button><button data-a="x25">Minuit le 25</button></div>
      <div class="sim-row"><button data-a="now" class="ghost">Revenir à aujourd'hui</button><button data-a="reset" class="warn">Réinitialiser</button></div>`;
  };
  btn.onclick = (e) => { e.stopPropagation(); draw(); box.hidden = !box.hidden; };
  box.addEventListener("pointerdown", (e) => e.stopPropagation());
  box.onclick = (e) => {
    const a = e.target.closest("button")?.dataset.a;
    if (!a) return;
    if (["easy", "ok", "hard"].includes(a)) {
      if (!doSession(a)) { toast(finished() ? "Programme terminé" : "Séance déjà faite aujourd'hui"); return; }
      render(); draw(); toast("Séance notée"); return;
    }
    if (a === "pass" || a === "fail") {
      if (!doTest(a === "pass")) { toast("Programme terminé"); return; }
      render(); draw(); toast(a === "pass" ? "Test réussi" : "Test raté"); return;
    }
    if (a === "d1") { ensureStarted(); nextDay(1); reload(); }
    if (a === "w1") { for (let i = 0; i < 7; i++) { doSession("ok"); nextDay(1); } save(); reload(); }
    if (a === "x23") preXmas("2026-12-23T09:00:00+01:00");
    if (a === "x24") preXmas("2026-12-24T18:00:00+01:00");
    if (a === "x25") preXmas("2026-12-24T23:59:45+01:00");
    if (a === "now") { localStorage.removeItem("calldam.sim.offset"); reload(); }
    if (a === "reset") { localStorage.removeItem("calldam.sim"); localStorage.removeItem("calldam.sim.offset"); galleryClearSandbox().then(reload); }
  };
}
