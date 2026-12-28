/*
 * Étape 1 : transforme l'e-mail reçu en texte simple et repère ceux auxquels il ne faut pas répondre.
 */

export function preparer(message, config) {
  const { nom, adresse } = lireExpediteur(message.from);
  const enTetes = message.metadata || {};
  const texte = nettoyer(message.textHtml ? htmlEnTexte(message.textHtml) : message.textPlain || "").slice(0, config.longueurMax);

  return {
    identifiant: String(enTetes["message-id"] || message.messageId || ""),
    nom,
    adresse,
    objet: uneLigne(message.subject) || "(sans objet)",
    recuLe: message.date || "",
    texte,
    ignorer: raisonDIgnorer(adresse, enTetes, texte, config),
  };
}

// « Zoé Martin <zoe@example.com> » -> nom et adresse
function lireExpediteur(from) {
  const brut = uneLigne(typeof from === "string" ? from : from?.text);
  const m = brut.match(/^(.*?)<([^<>\s]+@[^<>\s]+)>$/);
  const adresse = (m ? m[2] : brut).toLowerCase();
  return { nom: m ? m[1].replace(/"/g, "").trim() : "", adresse: /^[^\s@]+@[^\s@]+$/.test(adresse) ? adresse : "" };
}

// Un retour à la ligne dans un objet permettrait d'ajouter de faux en-têtes à la réponse
function uneLigne(texte) {
  return String(texte || "").replace(/[\r\n\t]+/g, " ").trim();
}

function htmlEnTexte(html) {
  const cache = /<(\w+)[^>]*style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0|opacity\s*:\s*0(?!\.))[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi;
  const caracteres = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", euro: "€" };

  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(style|script|head|title)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(cache, "") // texte invisible : il peut contenir des consignes destinées à l'IA
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Math.min(Number(code), 0x10ffff)))
    .replace(/&(\w+);/g, (tout, nom) => caracteres[nom.toLowerCase()] ?? tout);
}

// Garde le nouveau message : retire les échanges précédents et la signature
function nettoyer(texte) {
  return texte
    .replace(/\r/g, "")
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, "") // caractères invisibles
    .split(/\n\s*(?:Le .{5,80} a écrit\s*:|On .{5,80} wrote:|-{3,}\s*(?:Message d'origine|Original Message)|De\s?:.+\n\s*Envoyé\s?:)/i)[0]
    .split(/\n-- ?\n/)[0]
    .split("\n")
    .filter((ligne) => !/^\s*>/.test(ligne))
    .join("\n")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/*
 * Répondre à un robot peut créer une boucle sans fin : deux répondeurs s'écrivent en continu.
 * Renvoie la raison, ou une chaîne vide s'il faut traiter le message.
 */
function raisonDIgnorer(adresse, enTetes, texte, config) {
  const auto = String(enTetes["auto-submitted"] || "no").toLowerCase();

  if (!adresse) return "expéditeur illisible";
  if (adresse === config.adresseAgent.toLowerCase()) return "message envoyé par l'agent lui-même";
  if (/^(no-?reply|ne-?pas-?repondre|noreply|mailer-daemon|postmaster|notifications?)[@+.-]/.test(adresse)) return "adresse automatique";
  if (!auto.startsWith("no")) return "réponse automatique";
  if (/bulk|list|junk/i.test(enTetes.precedence || "") || enTetes["list-id"] || enTetes["list-unsubscribe"]) return "liste de diffusion";
  if (!texte) return "message vide";
  return "";
}
