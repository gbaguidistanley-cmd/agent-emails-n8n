/*
 * Réglages : c'est la seule partie à modifier après l'import dans n8n (nœud « Réglages »).
 */

export const CONFIG = {
  adresseAgent: "contact@example.com", // boîte lue par l'agent
  adresseHumain: "responsable@example.com", // personne qui valide les brouillons
  signature: "L'équipe Exemple",
  ollama: "http://127.0.0.1:11434",
  modele: "qwen2.5:7b",
  longueurMax: 4000, // caractères lus dans chaque message
  accuseAutomatique: true, // false : même les accusés de réception demandent un accord
};

export const ACCUSE = "Bonjour,\n\nNous avons bien reçu votre message et nous vous en remercions.\nCette réponse est automatique.\n\n";
