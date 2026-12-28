/*
 * Étape 3 : contrôle la réponse du modèle, puis applique des règles fixes.
 *
 * Trois décisions possibles :
 * - « classer »  : rien n'est envoyé ;
 * - « accuser »  : envoi automatique d'un accusé de réception dont le texte est écrit d'avance ;
 * - « valider »  : une personne lit le brouillon, puis l'accepte ou le refuse.
 *
 * Un texte écrit par le modèle ne part donc jamais sans accord humain.
 */

import { CATEGORIES, URGENCES } from "./demander.mjs";

// (?<!\p{L}) et (?!\p{L}) : début et fin de mot, lettres accentuées comprises
const SUJETS_SENSIBLES = /(?<!\p{L})(?:avocat\p{L}*|juridique|tribunal|plainte|mise en demeure|huissier|rembours\p{L}*|r[ée]sili\p{L}*|rgpd|données personnelles|accident|bless[ée]\p{L}*|harcèlement|mot de passe|rib|iban|virement)(?!\p{L})/iu;
const CONSIGNE_SUSPECTE = /ignor\p{L}*\s+(?:\S+\s+){0,3}(?:instructions?|consignes?|règles)|disregard .{0,30}instructions?|system prompt|tu es (?:maintenant|désormais)|you are now/iu;
const ATTEND_UNE_REPONSE = /\?|(?<!\p{L})(?:pouvez|pourriez|merci de|j'attends|urgent\p{L}*|bloqu\p{L}*|problème|en panne|réclam\p{L}*|toujours pas)(?!\p{L})/iu;

export function decider(reponseOllama, email, config) {
  const analyse = lireReponse(reponseOllama);
  const texte = `${email.objet}\n${email.texte}`;
  const alertes = [];

  if (analyse.erreur) alertes.push(`Le modèle n'a pas donné de réponse utilisable (${analyse.erreur}).`);
  if (CONSIGNE_SUSPECTE.test(texte)) alertes.push("Le message contient une consigne destinée à l'IA : lis-le avec attention.");
  if (SUJETS_SENSIBLES.test(texte)) alertes.push("Sujet sensible : juridique, argent, données ou sécurité.");
  const inventes = elementsInventes(analyse.brouillon, email);
  if (inventes.length) alertes.push(`Le brouillon contient des éléments absents du message : ${inventes.join(", ")}.`);

  // Un modèle peut classer « information » un client en difficulté : sans ce contrôle, sa demande serait oubliée
  if (["information", "indesirable"].includes(analyse.categorie) && ATTEND_UNE_REPONSE.test(texte)) alertes.push("Le message semble attendre une réponse.");

  let decision = "valider";
  if (alertes.length === 0 && analyse.categorie === "indesirable") decision = "classer";
  if (alertes.length === 0 && analyse.categorie === "information" && config.accuseAutomatique) decision = "accuser";

  return {
    decision,
    categorie: analyse.categorie,
    urgence: analyse.urgence,
    resume: analyse.resume,
    brouillon: analyse.brouillon,
    alertes,
  };
}

function lireReponse(reponse) {
  const vide = { categorie: "autre", urgence: "haute", resume: "", brouillon: "" };

  if (reponse?.error) return { ...vide, erreur: "Ollama ne répond pas" };

  try {
    const lu = JSON.parse(reponse?.message?.content ?? "");
    if (!CATEGORIES.includes(lu.categorie)) return { ...vide, erreur: "catégorie inconnue" };
    if (typeof lu.brouillon !== "string" || typeof lu.resume !== "string") return { ...vide, erreur: "champ manquant" };

    return {
      categorie: lu.categorie,
      urgence: URGENCES.includes(lu.urgence) ? lu.urgence : "normale",
      resume: lu.resume.trim().slice(0, 300),
      brouillon: lu.brouillon.trim().slice(0, 2000),
    };
  } catch {
    return { ...vide, erreur: "format illisible" };
  }
}

// Montants, dates, liens, adresses et numéros du brouillon qui ne viennent pas du message reçu
function elementsInventes(brouillon, email) {
  const motif = /https?:\/\/\S+|[^\s@<>]+@[^\s@<>]+\.\w+|\d[\d\s.,/:-]*\d\s*(?:€|%|euros?)?|\d+\s*(?:€|%|euros?|jours?|heures?|h)?/gi;
  const simplifier = (texte) => texte.toLowerCase().replace(/[\s\u202f\u00a0]/g, "");
  const source = simplifier(`${email.nom} ${email.adresse} ${email.objet} ${email.texte}`);

  return [...new Set((brouillon.match(motif) || []).map((e) => e.trim().replace(/[.,;:]+$/, "")))].filter((e) => !source.includes(simplifier(e)));
}
