// Contenu du programme : exercices, semaines, séances, badges.
// Durées en secondes. Chaque séance vise environ 5 minutes.

const EXERCISES = {
  wrist: {
    name: "Échauffement poignets",
    pose: "wrist",
    cues: [
      "À quatre pattes, mains à plat au sol.",
      "Fais des cercles avec le buste, doigts vers l'avant.",
      "Puis retourne les mains, doigts vers les genoux, et balance doucement.",
    ],
  },
  stretch: {
    name: "Étirement pike",
    pose: "stretch",
    cues: [
      "Assis, jambes tendues et serrées.",
      "Penche le buste vers les jambes en gardant le dos long.",
      "Respire lentement, relâche un peu plus à chaque expiration.",
    ],
  },
  scap: {
    name: "Pompes scapulaires",
    pose: "scap",
    cues: [
      "En planche, mains sur les parallettes, bras tendus.",
      "Sans plier les coudes, laisse la poitrine descendre entre les épaules.",
      "Puis pousse fort pour arrondir le haut du dos. Marque 1 s en haut.",
    ],
  },
  support: {
    name: "Appui tendu, genoux pliés",
    pose: "support",
    cues: [
      "Mains sur les parallettes, bras verrouillés.",
      "Pousse vers le bas pour éloigner les épaules des oreilles.",
      "Genoux pliés, pieds décollés. Respire calmement.",
    ],
  },
  lsit: {
    name: "L-sit",
    pose: "lsit",
    cues: [
      "Bras verrouillés, épaules basses et poussées vers le bas.",
      "Jambes tendues et serrées, pointes de pied tendues.",
      "Jambes à l'horizontale. Si elles tombent, plie un genou plutôt que de lâcher la posture.",
    ],
  },
  compression: {
    name: "Compression assise",
    pose: "compression",
    cues: [
      "Assis jambes tendues, mains au sol à côté des genoux.",
      "Décolle les talons de quelques centimètres sans te pencher en arrière.",
      "Tiens 1 s en haut, redescends lentement. C'est ce qui rend le L-sit facile.",
    ],
  },
  hollow: {
    name: "Hollow body",
    pose: "hollow",
    cues: [
      "Sur le dos, lombaires plaquées au sol.",
      "Bras tendus derrière la tête, jambes tendues décollées.",
      "Si les lombaires se décollent, remonte les jambes.",
    ],
  },
  lean: {
    name: "Planche lean",
    pose: "lean",
    cues: [
      "En planche sur les parallettes, sur la pointe des pieds.",
      "Avance les épaules au-delà des mains, bras verrouillés.",
      "Haut du dos arrondi, corps gainé. Plus tu te penches, plus c'est dur.",
    ],
  },
  pseudo: {
    name: "Pompes pseudo-planche",
    pose: "pseudo",
    cues: [
      "Position de planche lean, épaules devant les mains.",
      "Descends en gardant les coudes près du corps et les épaules en avant.",
      "Remonte en poussant fort. Lent et contrôlé.",
    ],
  },
  frog: {
    name: "Frog stand",
    pose: "frog",
    cues: [
      "Accroupi entre les parallettes, mains dessus.",
      "Pose les genoux sur l'arrière des bras.",
      "Penche-toi en avant jusqu'à ce que les pieds décollent. Regard un peu devant.",
    ],
  },
  tuckAssist: {
    name: "Tuck planche, pieds qui frôlent",
    pose: "tuckAssist",
    cues: [
      "Bras verrouillés, épaules devant les mains, dos rond.",
      "Genoux contre la poitrine, pointes de pied qui touchent à peine le sol.",
      "Mets le moins de poids possible sur les pieds. Essaie de les décoller.",
    ],
  },
  tuck: {
    name: "Tuck planche",
    pose: "tuck",
    cues: [
      "Bras verrouillés, épaules devant les mains.",
      "Dos rond, genoux serrés contre la poitrine, pieds décollés.",
      "Pousse les parallettes loin de toi et monte les hanches.",
    ],
  },
  adv: {
    name: "Advanced tuck planche",
    pose: "adv",
    cues: [
      "Comme le tuck planche, mais avec le dos plat.",
      "Les hanches reculent, les genoux sont sous les hanches.",
      "Garde les bras verrouillés. Commence par de courtes tenues.",
    ],
  },
};

// Raccourcis pour écrire les séances
const H = (ex, sets, sec, rest = 20) => ({ ex, kind: "hold", sets, value: sec, rest });
const R = (ex, sets, reps, rest = 20) => ({ ex, kind: "reps", sets, value: reps, rest });
const T = (ex) => ({ ex, kind: "test", sets: 3, value: 0, rest: 60 });
const W = H("wrist", 1, 30, 0);

const WEEKS = [
  {
    title: "Consolider le L-sit",
    goal: "Retrouver un L-sit propre et solide sur les parallettes.",
    A: [W, R("scap", 2, 10), H("lsit", 4, 10, 30), R("compression", 2, 8)],
    B: [W, H("support", 2, 20), H("lsit", 3, 12, 30), H("hollow", 2, 20)],
  },
  {
    title: "L-sit solide",
    goal: "Tenir 20 s et plus, épaules basses, jambes tendues.",
    A: [W, R("scap", 2, 12), H("lsit", 4, 15, 30), R("compression", 2, 10)],
    B: [W, H("lsit", 3, 20, 40), H("lean", 3, 10), H("hollow", 2, 25)],
    test: { ex: "lsit", milestone: "lsit", warm: [W, H("lsit", 1, 10, 30)] },
  },
  {
    title: "Bases de la planche",
    goal: "Apprendre à porter le poids vers l'avant, épaules devant les mains.",
    A: [W, R("scap", 2, 12), H("lean", 4, 15, 30), H("lsit", 2, 15, 30)],
    B: [W, H("frog", 4, 15, 30), R("pseudo", 2, 6, 30), H("hollow", 2, 25)],
  },
  {
    title: "Se pencher plus loin",
    goal: "Planche lean à 20 s, premiers décollages en tuck.",
    A: [W, R("scap", 2, 12), H("lean", 4, 20, 30), R("pseudo", 2, 8, 30)],
    B: [W, H("frog", 3, 25, 30), H("tuckAssist", 5, 3), R("compression", 2, 10)],
    test: { ex: "lean", milestone: "lean", warm: [W, R("scap", 1, 10), H("lean", 1, 10, 30)] },
  },
  {
    title: "Entrée en tuck",
    goal: "Charger le tuck planche, les pieds frôlent encore le sol.",
    A: [W, H("lean", 2, 20), H("tuckAssist", 6, 4), H("hollow", 2, 25)],
    B: [W, H("frog", 2, 20), H("tuckAssist", 6, 5), R("pseudo", 2, 8, 30)],
  },
  {
    title: "Premiers tucks",
    goal: "Décoller les pieds : des tenues courtes mais propres.",
    A: [W, H("lean", 2, 20), H("tuck", 6, 3), H("lsit", 2, 15, 30)],
    B: [W, R("scap", 2, 12), H("tuck", 5, 5, 25), R("pseudo", 2, 10, 30)],
  },
  {
    title: "Le tuck s'installe",
    goal: "Enchaîner des tenues de 6 à 8 s.",
    A: [W, H("lean", 2, 20), H("tuck", 5, 6, 30), H("hollow", 2, 30)],
    B: [W, R("scap", 2, 12), H("tuck", 4, 8, 30), H("lsit", 2, 20, 30)],
    test: { ex: "tuck", milestone: "tuck", warm: [W, H("lean", 1, 15), H("tuck", 1, 3, 30)] },
  },
  {
    title: "Tuck 10 secondes",
    goal: "Stabiliser 10 s, hanches à hauteur des épaules.",
    A: [W, H("lean", 2, 25), H("tuck", 4, 10, 30), R("compression", 2, 12)],
    B: [W, R("scap", 2, 12), H("tuck", 4, 10, 30), R("pseudo", 2, 10, 30)],
  },
  {
    title: "Vers l'advanced tuck",
    goal: "Ouvrir les hanches et aplatir le dos.",
    A: [W, H("tuck", 3, 12, 30), H("adv", 4, 3), H("hollow", 2, 30)],
    B: [W, H("lean", 2, 25), H("tuck", 3, 12, 30), H("adv", 4, 3)],
  },
  {
    title: "Le final",
    goal: "Tuck planche 15 s et advanced tuck 5 s.",
    A: [W, H("tuck", 3, 15, 30), H("adv", 4, 5)],
    B: [W, H("tuck", 3, 15, 30), H("adv", 4, 5), H("lsit", 1, 30)],
    test: { ex: "tuck", milestone: "final", warm: [W, H("lean", 1, 15), H("tuck", 1, 5, 30)] },
  },
];

const REST_DAY = [H("wrist", 1, 60, 10), H("stretch", 1, 60, 10), H("hollow", 2, 20)];

const MILESTONES = {
  lsit: {
    title: "Test photo : L-sit",
    ex: "lsit",
    criteria: [
      "Bras tendus, coudes verrouillés",
      "Épaules basses, loin des oreilles",
      "Jambes tendues et serrées, à l'horizontale ou plus haut",
      "Pointes de pied tendues",
    ],
  },
  lean: {
    title: "Test photo : planche lean",
    ex: "lean",
    criteria: [
      "Bras tendus, coudes verrouillés",
      "Épaules nettement devant les mains",
      "Haut du dos légèrement arrondi (omoplates écartées)",
      "Corps gainé en ligne droite, bassin ni cassé ni en l'air",
    ],
  },
  tuck: {
    title: "Test photo : tuck planche",
    ex: "tuck",
    criteria: [
      "Bras tendus, coudes verrouillés",
      "Épaules devant les mains",
      "Dos arrondi, omoplates écartées",
      "Hanches proches de la hauteur des épaules",
      "Pieds décollés, genoux serrés contre la poitrine",
    ],
  },
  final: {
    title: "Test photo final : tuck planche",
    ex: "tuck",
    criteria: [
      "Bras tendus, coudes verrouillés",
      "Épaules devant les mains",
      "Hanches à hauteur des épaules",
      "Pieds décollés, posture stable",
      "Bonus : dos plus plat (vers l'advanced tuck)",
    ],
  },
};

// Construit la liste des 70 jours
function buildDays() {
  const days = [];
  WEEKS.forEach((w, wi) => {
    for (let d = 1; d <= 7; d++) {
      const num = wi * 7 + d;
      let day;
      if (d === 7) {
        day = { num, week: wi + 1, type: "rest", title: "Repos actif", blocks: REST_DAY };
      } else if (d === 6 && w.test) {
        const m = MILESTONES[w.test.milestone];
        day = {
          num, week: wi + 1, type: "test", milestone: w.test.milestone,
          title: m.title.replace("Test photo", "Test"),
          blocks: [...w.test.warm, T(w.test.ex)],
        };
      } else {
        const v = d % 2 === 1 ? "A" : "B";
        day = { num, week: wi + 1, type: "train", title: `Séance ${v}`, blocks: w[v] };
      }
      days.push(day);
    }
  });
  return days;
}

const DAYS = buildDays();
const TOTAL_DAYS = DAYS.length;

const BADGES = [
  { id: "first", icon: "1", name: "Premier pas", desc: "Faire la première séance" },
  { id: "streak3", icon: "3", name: "Lancé", desc: "3 jours d'affilée" },
  { id: "streak7", icon: "7", name: "Une semaine", desc: "7 jours d'affilée" },
  { id: "streak21", icon: "21", name: "Habitude", desc: "21 jours d'affilée" },
  { id: "streak50", icon: "50", name: "Machine", desc: "50 jours d'affilée" },
  { id: "week", icon: "S", name: "Semaine complète", desc: "Finir les 7 jours d'une semaine du programme" },
  { id: "early", icon: "☀", name: "Lève-tôt", desc: "5 séances avant 8 h" },
  { id: "lsit20", icon: "L", name: "L-sit 20 s", desc: "Tenir un L-sit 20 s" },
  { id: "lsit30", icon: "L+", name: "L-sit 30 s", desc: "Tenir un L-sit 30 s" },
  { id: "lean30", icon: "/", name: "Lean 30 s", desc: "Tenir une planche lean 30 s" },
  { id: "tuck5", icon: "T", name: "Tuck 5 s", desc: "Tenir un tuck planche 5 s" },
  { id: "tuck10", icon: "T+", name: "Tuck 10 s", desc: "Tenir un tuck planche 10 s" },
  { id: "tuck15", icon: "T★", name: "Tuck 15 s", desc: "Tenir un tuck planche 15 s" },
  { id: "adv5", icon: "A", name: "Advanced 5 s", desc: "Tenir un advanced tuck 5 s" },
  { id: "m_lsit", icon: "✓", name: "Posture L-sit validée", desc: "Réussir le test photo du L-sit" },
  { id: "m_lean", icon: "✓", name: "Posture lean validée", desc: "Réussir le test photo de la planche lean" },
  { id: "m_tuck", icon: "✓", name: "Posture tuck validée", desc: "Réussir le test photo du tuck planche" },
  { id: "m_final", icon: "✓", name: "Test final validé", desc: "Réussir le test photo final" },
  { id: "half", icon: "½", name: "Mi-parcours", desc: "Atteindre le jour 35" },
  { id: "done", icon: "★", name: "Programme terminé", desc: "Finir les 70 jours" },
];
