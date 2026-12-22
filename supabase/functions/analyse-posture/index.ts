// Analyse d'une photo de posture de callisthénie avec Claude.
// Secret requis : ANTHROPIC_API_KEY. SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import Anthropic from "npm:@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "npm:@anthropic-ai/sdk/helpers/json-schema";
import { createClient } from "npm:@supabase/supabase-js@2";

const DAILY_LIMIT = 25; // analyses max par 24 h pour Damien
const TEST_LIMIT = 25; // plafond séparé pour les essais de Thibaut (mode essai et simulation)
const MAX_IMAGE_B64 = 4_000_000; // ~3 Mo

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const schema = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: ["valide", "presque", "a_corriger", "illisible"] },
    summary: { type: "string" },
    criteria: {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          ok: { type: "boolean" },
          comment: { type: "string" },
        },
        required: ["label", "ok", "comment"],
        additionalProperties: false,
      },
    },
    tips: { type: "array", items: { type: "string" } },
  },
  required: ["verdict", "summary", "criteria", "tips"],
  additionalProperties: false,
} as const;

const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  let body: { milestone?: string; exercise?: string; criteria?: string[]; image?: string };
  try { body = await req.json(); } catch { return json({ error: "Requête invalide" }, 400); }

  const { milestone = "", exercise = "", criteria = [], image = "", kind = "posture", test = false } = body as typeof body & { kind?: string; test?: boolean };
  const pool = test === true ? "essai" : "damien";
  if (!image || image.length > MAX_IMAGE_B64 || !/^[A-Za-z0-9+/=]+$/.test(image.slice(0, 200))) {
    return json({ error: "Image manquante ou trop lourde" }, 400);
  }
  if (!Array.isArray(criteria) || criteria.length > 8) return json({ error: "Critères invalides" }, 400);

  // Plafond quotidien pour maîtriser le coût
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await db.from("posture_checks").select("id", { count: "exact", head: true }).gte("created_at", since).eq("pool", pool);
  if ((count ?? 0) >= (pool === "essai" ? TEST_LIMIT : DAILY_LIMIT)) return json({ error: "Limite d'analyses atteinte pour aujourd'hui" }, 429);

  const equipmentPrompt = `Tu vérifies une photo prise par un sportif pour prouver qu'il possède son matériel d'entraînement.
Matériel attendu : ${String(exercise).slice(0, 80)}
Critères :
${criteria.map((c, i) => `${i + 1}. ${String(c).slice(0, 160)}`).join("\n")}

- verdict : "valide" si le matériel attendu est clairement visible (peu importe la marque, la couleur ou le modèle ; une barre de traction peut être fixée à une porte, un mur ou un plafond), "illisible" si la photo est floue, trop sombre ou ne permet pas de juger, "a_corriger" si le matériel visible n'est pas celui attendu.
- summary : une phrase en français, en tutoyant, avec une pointe d'humour bienveillant.
- criteria : reprends chaque critère (label = le critère), ok vrai/faux, comment = ce que tu vois.
- tips : un conseil si la photo n'est pas validée, sinon une liste vide.`;

  // Énigmes du cadeau : photo du chien de la maison ou d'une personne, ton complice
  const riddlePrompt = exercise === "dog"
    ? `Petit jeu façon escape game pendant l'ouverture d'un cadeau de Noël : on a demandé au joueur, Damien, de photographier le chien de la maison, Mochi, un teckel.
- verdict : "valide" si un chien est visible sur la photo (même partiellement, même flou, peu importe la race : sois bon public), "illisible" si la photo est noire ou totalement floue, "a_corriger" s'il n'y a aucun chien.
- summary : une phrase drôle en français, en tutoyant. Si c'est validé, complimente le chien (tu peux l'appeler Mochi). Si ce n'est pas un chien, dis avec humour ce que tu vois à la place et relance la recherche.
- criteria : un seul critère, label "Un chien est sur la photo", ok vrai/faux, comment = ce que tu vois, en quelques mots.
- tips : vide si validé, sinon une piste amusante pour le trouver.`
    : `Petit jeu façon escape game pendant l'ouverture d'un cadeau de Noël : on a demandé au joueur, Damien, de photographier « le plus beau gosse de la pièce » (c'est un clin d'œil à l'ami qui lui offre le cadeau, assis à côté de lui).
- verdict : "valide" si au moins une personne est visible sur la photo, "illisible" si la photo est noire ou totalement floue, "a_corriger" s'il n'y a personne.
- Ne cherche jamais à identifier la personne et ne décris pas son physique en détail. Ne te moque jamais du physique.
- summary : une phrase complice et drôle en français, en tutoyant, qui valide le « beau gosse » avec bienveillance. Sans personne sur la photo, dis avec humour ce que tu vois à la place.
- criteria : un seul critère, label "Une personne est sur la photo", ok vrai/faux, comment en quelques mots, sans décrire le physique.
- tips : vide si validé, sinon une piste amusante.`;

  const prompt = kind === "riddle" ? riddlePrompt : kind === "equipment" ? equipmentPrompt : `Tu es un coach de callisthénie bienveillant mais exigeant. Tu reçois la photo d'un sportif (bon niveau général : crossfit, musculation) qui suit un programme sur parallettes.

Figure attendue : ${String(exercise).slice(0, 80)}
Critères à vérifier :
${criteria.map((c, i) => `${i + 1}. ${String(c).slice(0, 160)}`).join("\n")}

Analyse la posture visible sur la photo, critère par critère.
- verdict : "valide" si tous les critères essentiels sont respectés (le critère bonus éventuel n'est pas obligatoire), "presque" s'il manque un détail, "a_corriger" si un point important ne va pas, "illisible" si la photo ne permet pas de juger (corps coupé, trop sombre, mauvais angle, personne absente ou autre figure).
- summary : une ou deux phrases en français, en tutoyant, encourageantes et concrètes.
- criteria : reprends chaque critère dans l'ordre (label = le critère), ok vrai/faux, comment = ce que tu vois sur la photo, en une phrase.
- tips : 1 à 3 conseils précis pour progresser ou corriger. Si la photo est illisible, explique comment la reprendre.
Sois honnête : ne valide pas une posture approximative.`;

  try {
    const res = await anthropic.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      output_config: { effort: "medium", format: jsonSchemaOutputFormat(schema) },
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
          { type: "text", text: prompt },
        ],
      }],
    });

    if (res.stop_reason === "refusal" || !res.parsed_output) {
      return json({ error: "Analyse impossible pour cette photo" }, 502);
    }
    const out = res.parsed_output as { verdict: string };
    await db.from("posture_checks").insert({ milestone: String(milestone).slice(0, 20), verdict: out.verdict, pool });
    return json(out);
  } catch (e) {
    console.error(e);
    if (e instanceof Anthropic.RateLimitError) return json({ error: "Service occupé, réessaie dans une minute" }, 503);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: "Clé API invalide" }, 500);
    if (e instanceof Anthropic.APIError) return json({ error: "Erreur du service d'analyse" }, 502);
    return json({ error: "Erreur inattendue" }, 500);
  }
});
