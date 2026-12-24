// Réglages modifiables sans toucher au reste du code.
const CONFIG = {
  // Fonction Supabase qui envoie la photo à Claude. Laisser vide pour l'auto-évaluation seule.
  analyseUrl: "https://pdvqceqtzprtqhhdzejt.supabase.co/functions/v1/analyse-posture",
  // Clé publique Supabase (anon) : sans danger dans le code, elle ne donne accès qu'à la fonction.
  analyseKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBkdnFjZXF0enBydHFoaGR6ZWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4NjM3NzUsImV4cCI6MjExMzQzOTc3NX0.gJ1Q_0ll7ffUbLRWdzfcoBqovhn8A5P2aseLbXT0sJU",

  // Prénom affiché (les messages de Noël sont dans gift.js, noelSlides).
  name: "Damien",
  giftFrom: "Thibaut",

  // Avant cette date, la page n'affiche qu'un compte à rebours (le mode essai l'ignore).
  unlockAt: "2026-12-24T23:30:00+01:00",
  // Indices mystère : chacun s'affiche à partir de sa date.
  hints: [
    { from: "2026-12-23T00:00:00+01:00", text: "Il te faudra de la force dans les poignets…" },
    { from: "2026-12-24T00:00:00+01:00", text: "Bientôt, ton corps va apprendre à flotter au-dessus du sol." },
    { from: "2026-12-24T18:00:00+01:00", text: "À 23 h 30, tout s'ouvre. Garde un peu d'énergie pour 5 pompes." },
  ],
};
