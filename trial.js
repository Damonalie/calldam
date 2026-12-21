/* calli-dami : mode essai, ouvert depuis la page coach (index.html?sandbox&try=…).
   Données séparées de celles de Damien, aucun événement envoyé au journal. */
"use strict";

(() => {
  if (!SANDBOX) return;
  const t = new URLSearchParams(location.search).get("try");
  const flag = document.createElement("div");
  flag.className = "sandbox-flag";
  flag.textContent = "Mode essai";
  document.body.appendChild(flag);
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
    pushups: () => { gift("box"); setTimeout(() => showResist(), 50); },
    open: () => gift("open"),
    equip: () => gift("equip"),
    noel: () => gift("intro"),
    session: () => { atStage(2); render(); runSession(todaySession()); },
    reps: () => { atStage(3); render(); runSession(todaySession()); const i = RUN.steps.findIndex((s) => s.b.ex === "pseudo"); if (i >= 0) { RUN.i = i; RUN.phase = "reps"; renderRunner(); } },
    express: () => { atStage(2); render(); runSession(expressSession()); },
    test: () => { atStage(2, { earlyTest: true }); render(); runSession(todaySession()); },
    tilt: () => { atStage(2, { settings: { sound: true, voice: true, sensor: "tilt" } }); render(); runSession(todaySession()); },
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
      started({ msgs: { start: { body: CONFIG.giftMessage, read: false }, w1: { body: "Exemple de mot du coach : belle régularité cette semaine, cinq séances sur sept. Ton tuck tient déjà 12 secondes. Objectif de la semaine : deux séances de plus sur la barre.", read: false, date: today() } } });
      render();
    },
    voice: () => { started(); render(); openSettings(); },
    gallery: () => { started(); tab = "gallery"; render(); },
    vacation: () => { started(); setVacation(true); render(); },
  };
  if (TRIES[t]) setTimeout(TRIES[t], 0);
})();
