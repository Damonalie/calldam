// Contenu du programme : exercices, paliers, badges.
// Durées en secondes. Chaque séance vise environ 5 minutes.
//
// Principes (recoupés avec GMB, r/bodyweightfitness, Overcoming Gravity, FitnessVolt) :
// - le travail de planche lourd (bras tendus) 3 fois par semaine maximum, pour ménager poignets et tendons ;
// - échauffement des poignets à chaque séance ;
// - on passe au palier suivant sur un critère de tenue, pas sur une date ;
// - beaucoup de volume sur le palier actuel, quelques tenues courtes sur le palier suivant ;
// - du tirage (barre) pour équilibrer les épaules, de la compression pour le L-sit.

const EXERCISES = {
  wrist: { name: "Échauffement poignets", pose: "wrist", cues: [
    "À quatre pattes, mains à plat au sol.",
    "Fais des cercles avec le buste, doigts vers l'avant.",
    "Puis retourne les mains, doigts vers les genoux, et balance doucement." ] },
  stretch: { name: "Étirement pike", pose: "stretch", cues: [
    "Assis, jambes tendues et serrées.",
    "Penche le buste vers les jambes en gardant le dos long.",
    "Respire lentement, relâche un peu plus à chaque expiration." ] },
  scap: { name: "Pompes scapulaires", pose: "scap", cues: [
    "En planche, mains sur les parallettes, bras tendus.",
    "Sans plier les coudes, laisse la poitrine descendre entre les épaules.",
    "Puis pousse fort pour arrondir le haut du dos. Marque 1 s en haut." ] },
  support: { name: "Appui tendu, genoux pliés", pose: "support", cues: [
    "Mains sur les parallettes, bras verrouillés.",
    "Pousse vers le bas pour éloigner les épaules des oreilles.",
    "Genoux pliés, pieds décollés. Respire calmement." ] },
  lsit: { name: "L-sit", pose: "lsit", cues: [
    "Bras verrouillés, épaules basses et poussées vers le bas.",
    "Jambes tendues et serrées, pointes de pied tendues.",
    "Jambes à l'horizontale. Si elles tombent, plie un genou plutôt que de lâcher la posture." ] },
  compression: { name: "Compression assise", pose: "compression", cues: [
    "Assis jambes tendues, mains au sol à côté des genoux.",
    "Décolle les talons de quelques centimètres sans te pencher en arrière.",
    "Tiens 1 s en haut, redescends lentement. C'est ce qui rend le L-sit facile." ] },
  hollow: { name: "Hollow body", pose: "hollow", cues: [
    "Sur le dos, lombaires plaquées au sol.",
    "Bras tendus derrière la tête, jambes tendues décollées.",
    "Si les lombaires se décollent, remonte les jambes." ] },
  lean: { name: "Planche lean", pose: "lean", cues: [
    "En planche sur les parallettes, sur la pointe des pieds.",
    "Avance les épaules au-delà des mains, bras verrouillés.",
    "Haut du dos arrondi, corps gainé. Plus tu te penches, plus c'est dur." ] },
  pseudo: { name: "Pompes pseudo-planche", pose: "pseudo", cues: [
    "Position de planche lean, épaules devant les mains.",
    "Descends en gardant les coudes près du corps et les épaules en avant.",
    "Remonte en poussant fort. Lent et contrôlé." ] },
  frog: { name: "Frog stand", pose: "frog", cues: [
    "Accroupi entre les parallettes, mains dessus.",
    "Pose les genoux sur l'arrière des bras.",
    "Penche-toi en avant jusqu'à ce que les pieds décollent. Regard un peu devant." ] },
  tuckAssist: { name: "Tuck planche, pieds qui frôlent", pose: "tuckAssist", cues: [
    "Bras verrouillés, épaules devant les mains, dos rond.",
    "Genoux contre la poitrine, pointes de pied qui touchent à peine le sol.",
    "Mets le moins de poids possible sur les pieds. Essaie de les décoller." ] },
  tuck: { name: "Tuck planche", pose: "tuck", cues: [
    "Bras verrouillés, épaules devant les mains.",
    "Dos rond, genoux serrés contre la poitrine, pieds décollés.",
    "Pousse les parallettes loin de toi et monte les hanches." ] },
  adv: { name: "Advanced tuck planche", pose: "adv", cues: [
    "Comme le tuck planche, mais avec le dos plat.",
    "Les hanches reculent à hauteur des épaules, genoux sous les hanches.",
    "Bras verrouillés, épaules bien devant les mains." ] },
  oneLeg: { name: "Planche une jambe tendue", pose: "oneLeg", cues: [
    "Depuis l'advanced tuck, tends une jambe vers l'arrière.",
    "Hanches à hauteur des épaules, l'autre genou reste groupé.",
    "Alterne la jambe tendue d'une série à l'autre." ] },
  straddleLean: { name: "Straddle lean", pose: "lean", cues: [
    "Planche lean, jambes très écartées, sur la pointe des pieds.",
    "Penche-toi bien plus loin qu'en lean classique, bras verrouillés.",
    "Fessiers serrés, pointes tendues : c'est la ligne du straddle." ] },
  straddle: { name: "Straddle planche", pose: "straddle", cues: [
    "Jambes tendues et très écartées, corps à l'horizontale.",
    "Épaules loin devant les mains, bras verrouillés.",
    "Fessiers et jambes serrés. Une tenue courte mais propre vaut mieux qu'une longue cassée." ] },
  full: { name: "Full planche", pose: "straddle", cues: [
    "Jambes tendues et serrées, corps à l'horizontale.",
    "Épaules encore plus devant les mains qu'en straddle.",
    "Bras verrouillés, bassin en rétroversion, pointes tendues." ] },
  // Barre de traction
  hang: { name: "Suspension active", pose: "hang", cues: [
    "Suspendu à la barre, prise largeur d'épaules, bras tendus.",
    "Tire les épaules vers le bas, loin des oreilles.",
    "Gaine le corps, jambes serrées, sans te balancer." ] },
  scapPull: { name: "Tractions scapulaires", pose: "hang", cues: [
    "Suspendu bras tendus.",
    "Sans plier les coudes, abaisse les épaules pour monter de quelques centimètres.",
    "Tiens 1 s, redescends lentement. C'est le pendant de la protraction de la planche." ] },
  kneeRaise: { name: "Relevés de genoux suspendu", pose: "kneeRaise", cues: [
    "Suspendu, épaules actives.",
    "Monte les genoux vers la poitrine en arrondissant le bas du dos.",
    "Redescends sans balancer." ] },
  legRaise: { name: "Relevés de jambes suspendu", pose: "legRaise", cues: [
    "Suspendu, épaules actives.",
    "Monte les jambes tendues jusqu'à l'horizontale ou plus haut.",
    "Redescends lentement, sans élan : c'est la compression du L-sit." ] },
  // Remplaçants quand le matériel manque
  lsitChairs: { name: "L-sit sur deux chaises", pose: "lsit", cues: [
    "Deux chaises stables (ou deux piles de livres), mains sur les bords.",
    "Bras verrouillés, épaules basses.",
    "Jambes tendues à l'horizontale. Sinon, plie les genoux (tuck L-sit)." ] },
  lyingLegRaise: { name: "Relevés de jambes allongé", pose: "lyingLegRaise", cues: [
    "Sur le dos, mains sous les fesses, lombaires au sol.",
    "Monte les jambes tendues jusqu'à la verticale.",
    "Redescends lentement sans toucher le sol." ] },
  superman: { name: "Superman", pose: "superman", cues: [
    "À plat ventre, bras tendus devant.",
    "Décolle bras, poitrine et jambes en serrant les fessiers.",
    "Regard vers le sol, respire. Il remplace le travail de tirage à la barre." ] },
  tuckFL: { name: "Tuck front lever", pose: "tuckFL", cues: [
    "Suspendu bras tendus, groupe les genoux contre la poitrine.",
    "Bascule le dos à l'horizontale en tirant la barre vers les hanches.",
    "Bras verrouillés. Il équilibre les épaules face à tout le travail de poussée." ] },
};

const H = (ex, sets, sec, rest = 20) => ({ ex, kind: "hold", sets, value: sec, rest });
const R = (ex, sets, reps, rest = 20) => ({ ex, kind: "reps", sets, value: reps, rest });
const T = (ex, target) => ({ ex, kind: "test", sets: 3, value: 0, target, rest: 45 });
const W = H("wrist", 1, 45, 0);

// A = planche (bras tendus, lourd), B = barre + compression, C = mixte plus léger.
// Le jour 6 est un test en fin de palier, sinon une séance C. Le jour 7 est un repos actif.
const STAGES = [
  {
    id: "lsit", phase: 1, title: "L-sit", plannedWeeks: 2, photo: "lsit",
    goal: "Retrouver un L-sit propre et solide sur les parallettes.",
    next: "Si tu tiens 20 s de L-sit, alors tu peux tenter la planche lean et le frog stand.",
    tests: [{ ex: "lsit", target: 20 }],
    weeks: [
      { A: [W, R("scap", 2, 10), H("lsit", 4, 10, 30), R("compression", 2, 8)],
        B: [W, R("scapPull", 2, 8), R("kneeRaise", 2, 8, 30), H("hollow", 2, 20)],
        C: [W, H("support", 2, 20), H("lsit", 3, 12, 30), H("lean", 2, 10)] },
      { A: [W, R("scap", 2, 12), H("lsit", 4, 15, 30), R("compression", 2, 10)],
        B: [W, R("scapPull", 2, 10), R("legRaise", 2, 6, 30), H("hang", 1, 30)],
        C: [W, H("lsit", 3, 20, 40), H("lean", 3, 10), H("hollow", 2, 25)] },
    ],
  },
  {
    id: "bases", phase: 1, title: "Bases de la planche", plannedWeeks: 2, photo: "lean",
    goal: "Porter le poids vers l'avant : planche lean 30 s et frog stand 20 s.",
    next: "Si tu tiens 30 s de lean et 20 s de frog, alors tu peux tenter tes premiers tucks.",
    tests: [{ ex: "lean", target: 30 }, { ex: "frog", target: 20 }],
    weeks: [
      { A: [W, R("scap", 2, 12), H("lean", 4, 15, 30), H("frog", 3, 15, 30)],
        B: [W, R("scapPull", 2, 10), R("legRaise", 2, 6, 30), H("lsit", 2, 15, 30)],
        C: [W, H("frog", 3, 15, 30), R("pseudo", 2, 6, 30), H("hollow", 2, 25)] },
      { A: [W, R("scap", 2, 12), H("lean", 4, 20, 30), H("frog", 3, 20, 30)],
        B: [W, R("scapPull", 2, 10), R("legRaise", 2, 8, 30), H("lsit", 2, 20, 30)],
        C: [W, H("frog", 2, 25, 30), R("pseudo", 2, 8, 30), H("tuckAssist", 4, 3)] },
    ],
  },
  {
    id: "tuck1", phase: 1, title: "Premiers tucks", plannedWeeks: 2, photo: "tuck",
    goal: "Décoller les pieds : tuck planche 8 s, propre.",
    next: "Si tu tiens 8 s de tuck, alors tu peux tenter le tuck solide.",
    tests: [{ ex: "tuck", target: 8 }],
    weeks: [
      { A: [W, H("lean", 2, 20), H("tuckAssist", 6, 5), H("hollow", 2, 25)],
        B: [W, R("scapPull", 2, 10), R("legRaise", 2, 8, 30), H("lsit", 2, 20, 30)],
        C: [W, H("frog", 2, 20), H("tuck", 6, 3), R("pseudo", 2, 8, 30)] },
      { A: [W, H("lean", 2, 20), H("tuck", 6, 4), R("pseudo", 2, 8, 30)],
        B: [W, R("scapPull", 2, 12), R("legRaise", 2, 8, 30), H("hang", 1, 30)],
        C: [W, H("frog", 1, 20), H("tuck", 5, 5, 25), H("hollow", 2, 30)] },
    ],
  },
  {
    id: "tuck2", phase: 1, title: "Tuck solide", plannedWeeks: 3, photo: null,
    goal: "Tenir le tuck planche 20 s, hanches à hauteur des épaules.",
    next: "Si tu tiens 20 s de tuck, alors tu peux tenter l'advanced tuck.",
    tests: [{ ex: "tuck", target: 20 }],
    weeks: [
      { A: [W, H("lean", 2, 20), H("tuck", 5, 6, 30), R("pseudo", 2, 8, 30)],
        B: [W, R("scapPull", 2, 12), R("legRaise", 2, 10, 30), H("lsit", 2, 20, 30)],
        C: [W, R("scap", 2, 12), H("tuck", 4, 8, 30), H("hollow", 2, 30)] },
      { A: [W, H("lean", 2, 25), H("tuck", 4, 10, 30), R("pseudo", 2, 10, 30)],
        B: [W, H("tuckFL", 4, 5), R("legRaise", 2, 10, 30), H("lsit", 1, 25)],
        C: [W, H("tuck", 4, 12, 30), R("compression", 2, 12)] },
      { A: [W, H("lean", 2, 25), H("tuck", 3, 15, 40), R("pseudo", 2, 10, 30)],
        B: [W, H("tuckFL", 4, 6), R("legRaise", 2, 10, 30), H("lsit", 1, 30)],
        C: [W, H("tuck", 3, 15, 40), H("adv", 3, 3)] },
    ],
  },
  {
    id: "adv", phase: 1, title: "Advanced tuck", plannedWeeks: 4, photo: "adv",
    goal: "Dos plat : advanced tuck planche 10 s.",
    next: "Si tu tiens 10 s d'advanced tuck, alors tu peux tenter une jambe tendue.",
    tests: [{ ex: "adv", target: 10 }],
    weeks: [
      { A: [W, H("tuck", 2, 15, 30), H("adv", 6, 3), R("pseudo", 2, 10, 30)],
        B: [W, H("tuckFL", 4, 6), R("legRaise", 2, 10, 30), H("lsit", 1, 30)],
        C: [W, H("lean", 2, 25), H("adv", 5, 4, 25), H("tuck", 1, 15)] },
      { A: [W, H("tuck", 2, 15, 30), H("adv", 5, 5, 25), R("pseudo", 2, 10, 30)],
        B: [W, H("tuckFL", 4, 8), R("legRaise", 2, 12, 30), H("hang", 1, 30)],
        C: [W, H("adv", 5, 5, 25), H("hollow", 2, 30)] },
      { A: [W, H("tuck", 1, 20), H("adv", 4, 7, 30), R("pseudo", 2, 10, 30)],
        B: [W, H("tuckFL", 4, 8), R("legRaise", 2, 12, 30), H("lsit", 1, 30)],
        C: [W, H("adv", 4, 7, 30), R("compression", 2, 12)] },
      { A: [W, H("tuck", 1, 20), H("adv", 4, 8, 30), R("pseudo", 2, 12, 30)],
        B: [W, H("tuckFL", 4, 10), R("legRaise", 2, 12, 30), H("hang", 1, 30)],
        C: [W, H("adv", 3, 10, 40), H("hollow", 2, 30)] },
    ],
  },
  // Phase 2 : sans date imposée
  {
    id: "oneLeg", phase: 2, title: "Ouvrir les hanches", plannedWeeks: 4, photo: null,
    goal: "Advanced tuck 15 s et planche une jambe tendue 5 s.",
    next: "Si tu tiens 15 s d'advanced tuck et 5 s sur une jambe, alors tu peux tenter le straddle.",
    tests: [{ ex: "adv", target: 15 }, { ex: "oneLeg", target: 5 }],
    weeks: [
      { A: [W, H("adv", 3, 8, 30), H("oneLeg", 4, 3), R("pseudo", 2, 10, 30)],
        B: [W, H("tuckFL", 4, 10), R("legRaise", 2, 12, 30), H("lsit", 1, 30)],
        C: [W, H("straddleLean", 3, 15, 30), H("adv", 3, 8, 30)] },
      { A: [W, H("adv", 3, 10, 30), H("oneLeg", 4, 4), R("pseudo", 2, 12, 30)],
        B: [W, H("tuckFL", 4, 12), R("legRaise", 2, 12, 30), H("hang", 1, 30)],
        C: [W, H("straddleLean", 3, 20, 30), H("adv", 3, 10, 30)] },
      { A: [W, H("adv", 3, 12, 40), H("oneLeg", 4, 5, 25)],
        B: [W, H("tuckFL", 3, 15, 30), R("legRaise", 2, 12, 30), H("lsit", 1, 30)],
        C: [W, H("straddleLean", 3, 20, 30), H("oneLeg", 3, 5, 25)] },
    ],
  },
  {
    id: "straddle", phase: 2, title: "Straddle planche", plannedWeeks: 8, photo: "straddle",
    goal: "Straddle planche 5 s, jambes tendues.",
    next: "Si tu tiens 5 s de straddle, alors tu peux tenter la full planche.",
    tests: [{ ex: "straddle", target: 5 }],
    weeks: [
      { A: [W, H("adv", 2, 12, 30), H("straddle", 6, 2), R("pseudo", 2, 12, 30)],
        B: [W, H("tuckFL", 3, 15, 30), R("legRaise", 2, 12, 30), H("lsit", 1, 30)],
        C: [W, H("straddleLean", 2, 20, 30), H("oneLeg", 4, 6, 25)] },
      { A: [W, H("adv", 2, 15, 30), H("straddle", 6, 3), R("pseudo", 2, 12, 30)],
        B: [W, H("tuckFL", 3, 15, 30), R("legRaise", 2, 12, 30), H("hang", 1, 30)],
        C: [W, H("straddleLean", 2, 25, 30), H("oneLeg", 4, 8, 25)] },
      { A: [W, H("oneLeg", 2, 8, 30), H("straddle", 6, 4, 25), R("pseudo", 2, 12, 30)],
        B: [W, H("tuckFL", 3, 15, 30), R("legRaise", 2, 12, 30), H("lsit", 1, 30)],
        C: [W, H("straddleLean", 2, 25, 30), H("straddle", 4, 4, 30)] },
    ],
  },
  {
    id: "full", phase: 2, title: "Full planche", plannedWeeks: 12, photo: "full",
    goal: "Full planche 5 s, jambes serrées.",
    next: "Si tu tiens 5 s de full planche, alors tu as atteint le sommet.",
    tests: [{ ex: "full", target: 5 }],
    weeks: [
      { A: [W, H("straddle", 3, 5, 40), H("full", 6, 2), R("pseudo", 2, 12, 30)],
        B: [W, H("tuckFL", 3, 15, 30), R("legRaise", 2, 12, 30), H("lsit", 1, 30)],
        C: [W, H("straddleLean", 2, 25, 30), H("straddle", 4, 5, 30)] },
      { A: [W, H("straddle", 3, 6, 40), H("full", 6, 3), R("pseudo", 2, 12, 30)],
        B: [W, H("tuckFL", 3, 15, 30), R("legRaise", 2, 12, 30), H("hang", 1, 30)],
        C: [W, H("straddle", 4, 6, 30), H("full", 4, 2, 25)] },
    ],
  },
];

const REST_DAY = [H("wrist", 1, 60, 10), H("stretch", 1, 60, 10), H("hollow", 2, 20)];

const MILESTONES = {
  lsit: { title: "Test photo : L-sit", ex: "lsit", criteria: [
    "Bras tendus, coudes verrouillés",
    "Épaules basses, loin des oreilles",
    "Jambes tendues et serrées, à l'horizontale ou plus haut",
    "Pointes de pied tendues" ] },
  lean: { title: "Test photo : planche lean", ex: "lean", criteria: [
    "Bras tendus, coudes verrouillés",
    "Épaules nettement devant les mains",
    "Haut du dos légèrement arrondi (omoplates écartées)",
    "Corps gainé en ligne droite, bassin ni cassé ni en l'air" ] },
  tuck: { title: "Test photo : tuck planche", ex: "tuck", criteria: [
    "Bras tendus, coudes verrouillés",
    "Épaules devant les mains",
    "Dos arrondi, omoplates écartées",
    "Hanches proches de la hauteur des épaules",
    "Pieds décollés, genoux serrés contre la poitrine" ] },
  adv: { title: "Test photo : advanced tuck", ex: "adv", criteria: [
    "Bras tendus, coudes verrouillés",
    "Épaules bien devant les mains",
    "Dos plat, hanches à hauteur des épaules",
    "Genoux sous les hanches, pieds décollés" ] },
  straddle: { title: "Test photo : straddle planche", ex: "straddle", criteria: [
    "Bras tendus, coudes verrouillés",
    "Épaules loin devant les mains",
    "Corps à l'horizontale, bassin ni cassé ni en l'air",
    "Jambes tendues et écartées, pointes tendues" ] },
  full: { title: "Test photo : full planche", ex: "full", criteria: [
    "Bras tendus, coudes verrouillés",
    "Épaules loin devant les mains",
    "Corps aligné et horizontal des épaules aux pieds",
    "Jambes tendues et serrées, pointes tendues" ] },
};

const BADGES = [
  { id: "certified", cat: "special", icon: "g:check", name: "Certifié", desc: "Réussir un test de palier certifié par la caméra" },
  { id: "first", cat: "special", icon: "1", name: "Premier pas", desc: "Faire la première séance" },
  { id: "streak7", cat: "streak", icon: "7", name: "Une semaine", desc: "7 jours d'affilée" },
  { id: "streak21", cat: "streak", icon: "21", name: "Habitude", desc: "21 jours d'affilée" },
  { id: "streak50", cat: "streak", icon: "50", name: "Machine", desc: "50 jours d'affilée" },
  { id: "s100", cat: "special", icon: "100", name: "Centurion", desc: "100 séances" },
  { id: "early", cat: "streak", icon: "g:sun", name: "Lève-tôt", desc: "10 séances avant 8 h" },
  { id: "lsit30", cat: "record", icon: "L", name: "L-sit 30 s", desc: "Tenir un L-sit 30 s" },
  { id: "tuck10", cat: "record", icon: "T", name: "Tuck 10 s", desc: "Tenir un tuck planche 10 s" },
  { id: "tuck30", cat: "record", icon: "T+", name: "Tuck 30 s", desc: "Tenir un tuck planche 30 s" },
  { id: "adv15", cat: "record", icon: "A", name: "Advanced 15 s", desc: "Tenir un advanced tuck 15 s" },
  { id: "early_test", cat: "special", icon: "g:chevrons", name: "En avance", desc: "Réussir un test avant la date prévue" },
  { cat: "stage", id: "stage_lsit", icon: "I", name: "Palier 1", desc: "Valider le L-sit" },
  { cat: "stage", id: "stage_bases", icon: "II", name: "Palier 2", desc: "Valider les bases de la planche" },
  { cat: "stage", id: "stage_tuck1", icon: "III", name: "Palier 3", desc: "Valider les premiers tucks" },
  { cat: "stage", id: "stage_tuck2", icon: "IV", name: "Palier 4", desc: "Valider le tuck solide" },
  { cat: "stage", id: "stage_adv", icon: "V", name: "Phase 1 terminée", desc: "Valider l'advanced tuck" },
  { cat: "stage", id: "stage_oneLeg", icon: "VI", name: "Palier 6", desc: "Valider la jambe tendue" },
  { cat: "stage", id: "stage_straddle", icon: "S", name: "Straddle", desc: "Valider la straddle planche" },
  { cat: "stage", id: "stage_full", icon: "g:star", name: "Full planche", desc: "Valider la full planche" },
  { id: "express", cat: "special", icon: "g:bolt", name: "Express", desc: "Faire 5 séances express les jours pressés" },
  { id: "photo_ok", cat: "special", icon: "g:eye", name: "Œil du coach", desc: "Faire valider une posture en photo" },
];
