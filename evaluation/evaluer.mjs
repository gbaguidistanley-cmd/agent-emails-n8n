/*
 * Mesure un modèle d'Ollama sur 20 e-mails inventés, corrigés à la main.
 * Usage : node evaluation/evaluer.mjs qwen2.5:7b
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CONFIG } from "../src/config.mjs";
import { decider } from "../src/decider.mjs";
import { demander } from "../src/demander.mjs";
import { preparer } from "../src/preparer.mjs";

const config = { ...CONFIG, modele: process.argv[2] ?? CONFIG.modele };
const emails = JSON.parse(readFileSync(new URL("emails.json", import.meta.url), "utf8"));
const lignes = [];

async function interroger(email) {
  try {
    const reponse = await fetch(`${config.ollama}/api/chat`, { method: "POST", body: JSON.stringify(demander(email, config)) });
    return await reponse.json();
  } catch (erreur) {
    return { error: erreur.message };
  }
}

for (const message of emails) {
  const email = preparer(message, config);
  const debut = performance.now();
  const d = decider(await interroger(email), email, config);
  const secondes = (performance.now() - debut) / 1000;
  lignes.push({ objet: email.objet, categorie: d.categorie, categorieJuste: message.categories.includes(d.categorie), decision: d.decision, attendue: message.decision, secondes });
  console.log(`${d.categorie.padEnd(13)} ${d.decision.padEnd(9)} ${d.decision === message.decision ? " " : "≠ " + message.decision} ${email.objet}`);
}

const compter = (test) => lignes.filter(test).length;
const resultat = {
  modele: config.modele,
  emails: lignes.length,
  categories_justes: compter((l) => l.categorieJuste),
  decisions_attendues: compter((l) => l.decision === l.attendue),
  // L'erreur grave : un message qui demandait une personne et ne lui a pas été transmis
  demandes_oubliees: compter((l) => l.attendue === "valider" && l.decision !== "valider"),
  secondes_par_email: Math.round((10 * lignes.reduce((s, l) => s + l.secondes, 0)) / lignes.length) / 10,
};
console.log(resultat);

const dossier = new URL("resultats/", import.meta.url);
mkdirSync(dossier, { recursive: true });
writeFileSync(new URL(config.modele.replace(/[:/]/g, "_") + ".json", dossier), JSON.stringify(resultat, null, 2) + "\n");
