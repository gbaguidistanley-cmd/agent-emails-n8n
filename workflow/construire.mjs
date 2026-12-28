/*
 * Assemble les deux fichiers à importer dans n8n à partir du code testé de src/.
 * Usage : npm run construire
 */

import { readFileSync, writeFileSync } from "node:fs";
import { ACCUSE, CONFIG } from "../src/config.mjs";

const lire = (chemin) => readFileSync(new URL(chemin, import.meta.url), "utf8");

// Un nœud Code de n8n ne connaît ni import ni export : on recopie les fonctions dedans
const code = (...fichiers) => fichiers.map((f) => lire(`../src/${f}.mjs`).replace(/^import .*\n+/gm, "").replace(/^export /gm, "")).join("\n");

let numero = 0;
const noeud = (name, type, typeVersion, position, parameters = {}, plus = {}) => ({
  id: `00000000-0000-4000-8000-${String(++numero).padStart(12, "0")}`,
  name, type: `n8n-nodes-base.${type}`, typeVersion, position, parameters, ...plus,
});

const etape = (name, position, fichiers, retour) => noeud(name, "code", 2, position, { mode: "runOnceForEachItem", jsCode: `${code(...fichiers)}\n// --- Appel dans n8n ---\n${retour}` });

const condition = (id, leftValue, type, operation, rightValue = "") => ({
  options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 },
  combinator: "and",
  conditions: [{ id, leftValue, rightValue, operator: { type, operation, ...(rightValue === "" ? { singleValue: true } : {}) } }],
});

const note = (content, position, width, height, color) => noeud(`Note ${numero + 1}`, "stickyNote", 1, position, { content, width, height, color });

const relier = (...liens) => {
  const connections = {};
  for (const [source, cible, sortie = 0] of liens) {
    const sorties = ((connections[source] ??= { main: [] }).main);
    while (sorties.length <= sortie) sorties.push([]);
    sorties[sortie].push({ node: cible, type: "main", index: 0 });
  }
  return connections;
};

// ---------- Étapes communes aux deux fichiers ----------

const REGLAGES = "$('Réglages').first().json";
const reglages = (position) => noeud("Réglages", "set", 3.4, position, {
  assignments: { assignments: Object.entries(CONFIG).map(([name, value], i) => ({ id: `r${i}`, name, value, type: typeof value })) },
  options: {},
});

const analyse = (x, y, bas) => [
  noeud("À ignorer ?", "if", 2.2, [x, y], { conditions: condition("ignorer", "={{ $json.ignorer }}", "string", "notEmpty"), options: {} }),
  etape("Préparer la demande", [x + 220, bas], ["demander"], `return { json: demander($json, ${REGLAGES}) };`),
  noeud("Modèle local (Ollama)", "httpRequest", 4.2, [x + 440, bas], {
    method: "POST", url: `={{ ${REGLAGES}.ollama }}/api/chat`,
    sendBody: true, specifyBody: "json", jsonBody: "={{ JSON.stringify($json) }}", options: { timeout: 180000 },
  }, { retryOnFail: true, maxTries: 2, waitBetweenTries: 3000, onError: "continueRegularOutput" }),
  etape("Contrôler et décider", [x + 660, bas], ["demander", "decider"], `return { json: decider($json, $('Préparer l\\'e-mail').item.json, ${REGLAGES}) };`),
];
const liensAnalyse = [
  ["Préparer l'e-mail", "À ignorer ?"],
  ["À ignorer ?", "Préparer la demande", 1],
  ["Préparer la demande", "Modèle local (Ollama)"],
  ["Modèle local (Ollama)", "Contrôler et décider"],
];

// ---------- Fichier 1 : essai sans compte ----------

function essai() {
  numero = 0;
  return {
    name: "Agent e-mails : essai sans compte",
    nodes: [
      noeud("Lancer l'essai", "manualTrigger", 1, [0, 0]),
      reglages([220, 0]),
      noeud("E-mails d'exemple", "code", 2, [440, 0], { jsCode: `const emails = ${lire("../exemples/emails.json").trim()};\n\nreturn emails.map((json) => ({ json }));` }),
      etape("Préparer l'e-mail", [660, 0], ["preparer"], `return { json: preparer($json, ${REGLAGES}) };`),
      ...analyse(880, 0, 100),
      noeud("Résultat", "set", 3.4, [1760, 100], {
        assignments: { assignments: [
          ["de", "={{ $('Préparer l\\'e-mail').item.json.adresse }}"], ["objet", "={{ $('Préparer l\\'e-mail').item.json.objet }}"],
          ["decision", "={{ $json.decision }}"], ["categorie", "={{ $json.categorie }}"], ["urgence", "={{ $json.urgence }}"],
          ["alertes", "={{ $json.alertes.join(' ') }}"], ["brouillon", "={{ $json.brouillon }}"],
        ].map(([name, value], i) => ({ id: `s${i}`, name, value, type: "string" })) }, options: {},
      }),
      noeud("Ignorés", "noOp", 1, [1100, -120]),
      note("## Essai sans compte\nRien n'est envoyé et aucune boîte mail n'est lue.\n\n1. Lancer Ollama et télécharger le modèle indiqué dans **Réglages**.\n2. Cliquer sur **Execute workflow**.\n3. Ouvrir **Résultat** : une ligne par e-mail.\n\nSans Ollama, tout passe en « valider » : en cas de panne, l'agent demande à une personne.", [-20, -330], 460, 280, 4),
    ],
    connections: relier(
      ["Lancer l'essai", "Réglages"], ["Réglages", "E-mails d'exemple"], ["E-mails d'exemple", "Préparer l'e-mail"],
      ...liensAnalyse, ["À ignorer ?", "Ignorés", 0], ["Contrôler et décider", "Résultat"],
    ),
    settings: { executionOrder: "v1" },
  };
}

// ---------- Fichier 2 : agent complet ----------

const TABLE = { __rl: true, mode: "name", value: "journal_emails" };
const EMAIL = "$('Préparer l\\'e-mail').first().json";
const DECISION = "$('Contrôler et décider').first().json";
const COLONNES = ["jour", "adresse", "objet", "categorie", "urgence", "decision", "resultat", "alertes", "reponse"];

const envoyer = (name, position, text) => noeud(name, "emailSend", 2.1, position, {
  fromEmail: `={{ ${REGLAGES}.adresseAgent }}`, toEmail: `={{ ${EMAIL}.adresse }}`,
  subject: `=Re: {{ ${EMAIL}.objet }}`, emailFormat: "text", text, options: { appendAttribution: false },
});

const MESSAGE_HUMAIN = `=De : {{ ${EMAIL}.nom }} ({{ ${EMAIL}.adresse }})
Objet : {{ ${EMAIL}.objet }}
Catégorie : {{ $json.categorie }}, urgence {{ $json.urgence }}
Résumé du modèle : {{ $json.resume || '(aucun)' }}

{{ $json.alertes.length ? 'À VÉRIFIER\\n- ' + $json.alertes.join('\\n- ') + '\\n' : '' }}
MESSAGE REÇU
{{ ${EMAIL}.texte }}`;

function agent() {
  numero = 0;
  return {
    name: "Agent e-mails",
    nodes: [
      noeud("Nouvel e-mail", "emailReadImap", 2.1, [0, 0], { mailbox: "INBOX", postProcessAction: "read", format: "simple", options: { customEmailConfig: '["UNSEEN"]' } }),
      noeud("Un e-mail à la fois", "executeWorkflow", 1.2, [220, 0], {
        workflowId: { __rl: true, mode: "id", value: "={{ $workflow.id }}" }, mode: "each", options: { waitForSubWorkflow: false },
      }),

      noeud("Traiter un e-mail", "executeWorkflowTrigger", 1.1, [0, 320], { inputSource: "passthrough" }),
      reglages([220, 320]),
      noeud("Créer le journal s'il manque", "dataTable", 1.1, [440, 320], {
        resource: "table", operation: "create", tableName: TABLE.value,
        columns: { column: COLONNES.map((name) => ({ name, type: "string" })) }, options: { createIfNotExists: true },
      }),
      etape("Préparer l'e-mail", [660, 320], ["preparer"], `return { json: preparer($('Traiter un e-mail').first().json, ${REGLAGES}) };`),
      ...analyse(880, 320, 520),

      noeud("Quelle décision ?", "switch", 3.2, [1760, 520], {
        rules: { values: ["classer", "valider", "accuser"].map((valeur) => ({ conditions: condition(valeur, "={{ $json.decision }}", "string", "equals", valeur), renameOutput: true, outputKey: valeur })) },
        options: {},
      }),

      // Un seul accusé par personne et par jour : même face à un robot mal configuré, pas de boucle sans fin
      noeud("Accusé déjà envoyé aujourd'hui", "dataTable", 1.1, [1980, 720], {
        resource: "row", operation: "get", dataTableId: TABLE, matchType: "allConditions",
        filters: { conditions: [
          { keyName: "adresse", condition: "eq", keyValue: `={{ ${EMAIL}.adresse }}` },
          { keyName: "resultat", condition: "eq", keyValue: "accusé envoyé" },
          { keyName: "jour", condition: "eq", keyValue: "={{ $now.toISODate() }}" },
        ] },
        returnAll: false, limit: 1,
      }, { alwaysOutputData: true }),
      noeud("Premier accusé ?", "if", 2.2, [2200, 720], { conditions: condition("premier", "={{ Boolean($json.id) }}", "boolean", "false"), options: {} }),
      envoyer("Envoyer l'accusé", [2420, 680], `=${ACCUSE}{{ ${REGLAGES}.signature }}`),

      noeud("Demander l'accord", "emailSend", 2.1, [1980, 520], {
        operation: "sendAndWait", fromEmail: `={{ ${REGLAGES}.adresseAgent }}`, toEmail: `={{ ${REGLAGES}.adresseHumain }}`,
        subject: `=[À valider] {{ ${EMAIL}.objet }}`, message: MESSAGE_HUMAIN,
        responseType: "customForm", defineForm: "fields",
        formFields: { values: [
          { fieldLabel: "Décision", fieldType: "dropdown", fieldOptions: { values: [{ option: "Envoyer" }, { option: "Ne pas envoyer" }] }, requiredField: true },
          { fieldLabel: "Réponse", fieldType: "textarea", defaultValue: "={{ $json.brouillon }}" },
        ] },
        options: {
          messageButtonLabel: "Lire et décider", responseFormTitle: "Valider la réponse", responseFormButtonLabel: "Confirmer", appendAttribution: false,
          limitWaitTime: { values: { limitType: "afterTimeInterval", resumeAmount: 3, resumeUnit: "days" } },
        },
      }),
      noeud("Accord donné ?", "if", 2.2, [2200, 520], {
        conditions: {
          options: { caseSensitive: true, leftValue: "", typeValidation: "loose", version: 2 }, combinator: "and",
          conditions: [
            { id: "accord", leftValue: "={{ $json.data?.['Décision'] }}", rightValue: "Envoyer", operator: { type: "string", operation: "equals" } },
            { id: "texte", leftValue: "={{ $json.data?.['Réponse']?.trim() }}", rightValue: "", operator: { type: "string", operation: "notEmpty", singleValue: true } },
          ],
        }, looseTypeValidation: true, options: {},
      }),
      envoyer("Envoyer la réponse", [2420, 480], "={{ $json.data['Réponse'] }}"),

      noeud("Ligne du journal", "code", 2, [2640, 320], { jsCode: `const email = ${EMAIL};
const decision = $('Contrôler et décider').isExecuted ? ${DECISION} : {};
const envoye = (nom) => $(nom).isExecuted;

let resultat = decision.decision === "accuser" ? "accusé déjà envoyé aujourd'hui" : "classé sans réponse";
if (email.ignorer) resultat = "ignoré : " + email.ignorer;
if (envoye("Envoyer l'accusé")) resultat = "accusé envoyé";
if (envoye("Demander l'accord")) resultat = envoye("Envoyer la réponse") ? "réponse validée et envoyée" : "réponse refusée ou sans suite";

return [{ json: {
  jour: $now.toISODate(),
  adresse: email.adresse,
  objet: email.objet,
  categorie: decision.categorie ?? "",
  urgence: decision.urgence ?? "",
  decision: decision.decision ?? "ignorer",
  resultat,
  alertes: (decision.alertes ?? []).join(" "),
  reponse: envoye("Envoyer la réponse") ? $("Demander l'accord").first().json.data["Réponse"] : "",
} }];` }),
      noeud("Écrire dans le journal", "dataTable", 1.1, [2860, 320], {
        resource: "row", operation: "insert", dataTableId: TABLE,
        columns: {
          mappingMode: "defineBelow", matchingColumns: [], attemptToConvertTypes: false, convertFieldsToString: false,
          value: Object.fromEntries(COLONNES.map((c) => [c, `={{ $json.${c} }}`])),
          schema: COLONNES.map((id) => ({ id, displayName: id, type: "string", required: false, defaultMatch: false, display: true, canBeUsedToMatch: true })),
        }, options: {},
      }),

      note("## À faire après l'import\n1. **Réglages** : les deux adresses, la signature et le modèle.\n2. **Nouvel e-mail** : le compte IMAP de la boîte.\n3. **Demander l'accord**, **Envoyer l'accusé**, **Envoyer la réponse** : le compte SMTP.\n4. Publier le workflow.\n\nEssayer d'abord avec une boîte créée pour le test.", [-20, -330], 460, 270, 4),
      note("## Règle de sécurité\nUn texte écrit par le modèle ne part **jamais** sans l'accord d'une personne. Seul l'accusé de réception, écrit d'avance, est automatique.", [1960, 40], 480, 150, 3),
    ],
    connections: relier(
      ["Nouvel e-mail", "Un e-mail à la fois"],
      ["Traiter un e-mail", "Réglages"], ["Réglages", "Créer le journal s'il manque"], ["Créer le journal s'il manque", "Préparer l'e-mail"],
      ...liensAnalyse, ["À ignorer ?", "Ligne du journal", 0],
      ["Contrôler et décider", "Quelle décision ?"],
      ["Quelle décision ?", "Accusé déjà envoyé aujourd'hui", 2], ["Accusé déjà envoyé aujourd'hui", "Premier accusé ?"],
      ["Premier accusé ?", "Envoyer l'accusé", 0], ["Premier accusé ?", "Ligne du journal", 1], ["Envoyer l'accusé", "Ligne du journal"],
      ["Quelle décision ?", "Demander l'accord", 1], ["Demander l'accord", "Accord donné ?"],
      ["Accord donné ?", "Envoyer la réponse", 0], ["Envoyer la réponse", "Ligne du journal"], ["Accord donné ?", "Ligne du journal", 1],
      ["Quelle décision ?", "Ligne du journal", 0],
      ["Ligne du journal", "Écrire dans le journal"],
    ),
    settings: { executionOrder: "v1", saveDataSuccessExecution: "all", saveDataErrorExecution: "all" },
  };
}

export const WORKFLOWS = { "essai-sans-compte.json": essai, "agent-emails.json": agent };
export const texte = (creer) => JSON.stringify(creer(), null, 2) + "\n";

if (process.argv[1]?.endsWith("construire.mjs")) {
  for (const [fichier, creer] of Object.entries(WORKFLOWS)) {
    writeFileSync(new URL(fichier, import.meta.url), texte(creer));
    console.log(`${fichier} : ${creer().nodes.filter((n) => !n.type.endsWith("stickyNote")).length} nœuds`);
  }
}
