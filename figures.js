// Silhouettes minimalistes, vue de profil. viewBox 200 x 120, sol à y = 110.

const POSES = {
  wrist:      { par: false, head: [124, 72], lines: [[[30,108],[62,108],[62,80],[112,80]], [[112,80],[112,108]]] },
  stretch:    { par: false, head: [128, 86], lines: [[[70,106],[152,106]], [[70,106],[116,88]], [[110,90],[146,104]]] },
  scap:       { par: true,  head: [111, 52], lines: [[[100,58],[16,106]], [[100,91],[100,60]]] },
  support:    { par: true,  head: [100, 40], lines: [[[101,50],[103,86],[128,76],[126,94]], [[98,54],[98,91]]] },
  lsit:       { par: true,  head: [100, 40], lines: [[[101,50],[104,88],[166,86]], [[98,54],[98,91]]] },
  compression:{ par: false, head: [86, 58],  lines: [[[90,106],[86,68]], [[90,106],[162,96]], [[88,72],[110,106]]] },
  hollow:     { par: false, head: [54, 93],  lines: [[[64,101],[102,107],[164,92]], [[64,100],[26,86]]] },
  lean:       { par: true,  head: [125, 57], lines: [[[114,62],[20,106]], [[100,91],[114,64]]] },
  pseudo:     { par: true,  head: [123, 70], lines: [[[112,74],[20,104]], [[100,91],[94,78],[112,74]]] },
  frog:       { par: true,  head: [124, 60], lines: [[[112,64],[80,58],[98,74],[82,84]], [[100,91],[96,74],[112,64]]] },
  tuckAssist: { par: true,  head: [124, 63], lines: [[[112,64],[80,62],[98,80],[84,108]], [[100,91],[112,64]]] },
  tuck:       { par: true,  head: [124, 64], lines: [[[112,64],[80,60],[100,76],[82,82]], [[100,91],[112,64]]] },
  adv:        { par: true,  head: [124, 66], lines: [[[112,66],[70,64],[72,86],[50,86]], [[100,91],[112,66]]] },
  oneLeg:     { par: true,  head: [124, 66], lines: [[[112,66],[70,64],[72,86],[50,86]], [[70,64],[22,58]], [[100,91],[112,66]]] },
  straddle:   { par: true,  head: [124, 66], lines: [[[112,66],[22,62]], [[100,91],[112,66]]] },
  lyingLegRaise: { par: false, head: [30, 100], lines: [[[40,104],[100,106],[110,48]], [[44,104],[70,106]]] },
  superman:   { par: false, head: [150, 92], lines: [[[140,96],[100,104],[40,96]], [[140,94],[180,86]]] },
  hang:       { bar: true,  head: [107, 40], lines: [[[100,14],[100,46],[100,80],[100,106]]] },
  kneeRaise:  { bar: true,  head: [107, 40], lines: [[[100,14],[100,46],[100,80],[124,70],[122,94]]] },
  legRaise:   { bar: true,  head: [107, 40], lines: [[[100,14],[100,46],[100,80],[156,76]]] },
  tuckFL:     { bar: true,  head: [114, 50], lines: [[[100,14],[104,46]], [[104,46],[64,46],[86,30],[68,30]]] },
};

function figureSVG(poseId, cls = "") {
  const p = POSES[poseId] || POSES.lsit;
  const pts = (l) => l.map((q) => q.join(",")).join(" ");
  const par = p.par
    ? `<path class="fig-par" d="M84 109 L90 92 L110 92 L116 109" />`
    : "";
  const bar = p.bar ? `<line class="fig-par" x1="66" y1="13" x2="134" y2="13" />` : "";
  const lines = p.lines.map((l) => `<polyline class="fig-body" points="${pts(l)}" />`).join("");
  return `<svg class="figure ${cls}" viewBox="0 0 200 120" role="img" aria-hidden="true">
    <line class="fig-ground" x1="6" y1="110" x2="194" y2="110" />
    ${par}${bar}${lines}
    <circle class="fig-head" cx="${p.head[0]}" cy="${p.head[1]}" r="8" />
  </svg>`;
}

// Icônes dessinées (pas d'émoji)
const ICON_PATHS = {
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/><circle cx="12" cy="12" r="6.6"/>',
  sliders: '<path d="M4 7h8M18 7h2M4 17h2M12 17h8"/><circle cx="15" cy="7" r="2.6"/><circle cx="9" cy="17" r="2.6"/>',
  gallery: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5" stroke-linejoin="round"/>',
  flip: '<path d="M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4"/>',
  music: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  mute: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><path d="M3 3l18 18"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  share: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M6 12v7.5h12V12"/>',
  lock: '<rect x="5" y="11" width="14" height="9.5" rx="2.2"/><path d="M8.5 11V8a3.5 3.5 0 017 0v3"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  cross: '<path d="M7 7l10 10M17 7L7 17"/>',
  bolt: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z" fill="currentColor" stroke-linejoin="round"/>',
  spark: '<path d="M12 2.5Q13 11 21.5 12Q13 13 12 21.5Q11 13 2.5 12Q11 11 12 2.5Z" fill="currentColor" stroke="none"/>',
  today: '<path d="M12 3.5Q12.9 11.1 20.5 12Q12.9 12.9 12 20.5Q11.1 12.9 3.5 12Q11.1 11.1 12 3.5Z"/>',
  program: '<circle cx="5" cy="18" r="2"/><circle cx="12" cy="7" r="2"/><circle cx="19" cy="15" r="2"/><path d="M6.2 16.3l4.6-7.6M13.4 8.6l4.4 4.8"/>',
  progress: '<path d="M4 20h16M7 16v-4M12 16V7M17 16v-6"/>',
  badges: '<circle cx="12" cy="9" r="5.5"/><path d="M8.8 13.6L7 21.5l5-2.6 5 2.6-1.8-7.9"/>',
  letter: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/>',
  camera: '<path d="M4 8h3l2-2.5h6L17 8h3v11H4z" stroke-linejoin="round"/><circle cx="12" cy="13.2" r="3.4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="currentColor" stroke-linejoin="round"/>',
  chevrons: '<path d="M6 6l6 6-6 6M12 6l6 6-6 6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  nose: '<path d="M12 4c-1 4-3 7-3 10a3 3 0 006 0c0-3-2-6-3-10z"/>',
};
function icon(name, cls = "") {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">${ICON_PATHS[name] || ""}</svg>`;
}
