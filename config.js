// Réglages modifiables sans toucher au reste du code.
const CONFIG = {
  // Fonction Supabase qui envoie la photo à Claude. Laisser vide pour l'auto-évaluation seule.
  analyseUrl: "https://pdvqceqtzprtqhhdzejt.supabase.co/functions/v1/analyse-posture",
  // Clé publique Supabase (anon) : sans danger dans le code, elle ne donne accès qu'à la fonction.
  analyseKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBkdnFjZXF0enBydHFoaGR6ZWp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4NjM3NzUsImV4cCI6MjExMzQzOTc3NX0.gJ1Q_0ll7ffUbLRWdzfcoBqovhn8A5P2aseLbXT0sJU",

  // Prénom affiché et petit mot de Noël sur l'écran d'accueil.
  name: "Damien",
  giftMessage:
    "Joyeux Noël ! Les parallettes, c'est le matériel. Ici, c'est le programme : 5 minutes par jour, au réveil ou avant de dormir. D'abord le tuck planche, et un jour la full planche. Je compte sur toi.",
  giftFrom: "Thibaut",
};
