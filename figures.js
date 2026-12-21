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
};

function figureSVG(poseId, cls = "") {
  const p = POSES[poseId] || POSES.lsit;
  const pts = (l) => l.map((q) => q.join(",")).join(" ");
  const par = p.par
    ? `<path class="fig-par" d="M84 109 L90 92 L110 92 L116 109" />`
    : "";
  const lines = p.lines.map((l) => `<polyline class="fig-body" points="${pts(l)}" />`).join("");
  return `<svg class="figure ${cls}" viewBox="0 0 200 120" role="img" aria-hidden="true">
    <line class="fig-ground" x1="6" y1="110" x2="194" y2="110" />
    ${par}${lines}
    <circle class="fig-head" cx="${p.head[0]}" cy="${p.head[1]}" r="8" />
  </svg>`;
}
