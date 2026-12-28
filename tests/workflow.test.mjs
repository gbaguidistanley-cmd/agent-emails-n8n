import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { texte, WORKFLOWS } from "../workflow/construire.mjs";

for (const [fichier, creer] of Object.entries(WORKFLOWS)) {
  const contenu = readFileSync(new URL(`../workflow/${fichier}`, import.meta.url), "utf8");
  const workflow = JSON.parse(contenu);

  test(`${fichier} correspond au code de src/`, () => {
    assert.equal(contenu, texte(creer), "lancer « npm run construire »");
  });

  test(`${fichier} ne contient ni compte ni secret`, () => {
    assert.ok(workflow.nodes.every((n) => !n.credentials));
    assert.doesNotMatch(contenu, /gmail\.com|bot\d+:|sk-[A-Za-z0-9]{8}|"password"/i);
  });

  test(`${fichier} : les liens et les références pointent vers des nœuds existants`, () => {
    const noms = new Set(workflow.nodes.map((n) => n.name));
    assert.equal(noms.size, workflow.nodes.length);
    for (const [source, { main }] of Object.entries(workflow.connections)) {
      assert.ok(noms.has(source), source);
      for (const lien of main.flat()) assert.ok(noms.has(lien.node), lien.node);
    }
    const tout = JSON.stringify(workflow.nodes).replaceAll("\\\\'", "’").replaceAll('\\"', '"');
    const references = [...tout.matchAll(/\$\('([^']+)'\)/g), ...tout.matchAll(/\$\("([^"]+)"\)/g)];
    assert.ok(references.length > 5);
    for (const [, nom] of references) assert.ok(noms.has(nom.replaceAll("’", "'")), nom);
  });

  test(`${fichier} : le code des nœuds est valide`, () => {
    for (const n of workflow.nodes.filter((n) => n.type.endsWith(".code"))) {
      assert.doesNotThrow(() => new Function("$input", "$json", "$", "$now", n.parameters.jsCode), n.name);
    }
  });
}

test("le texte du modèle ne peut partir qu'après l'accord d'une personne", () => {
  const { nodes, connections } = WORKFLOWS["agent-emails.json"]();
  const vers = (cible) => Object.entries(connections).flatMap(([source, { main }]) => main.flatMap((liens, sortie) => liens.filter((l) => l.node === cible).map(() => [source, sortie])));

  assert.deepEqual(vers("Envoyer la réponse"), [["Accord donné ?", 0]]);
  assert.deepEqual(vers("Accord donné ?"), [["Demander l'accord", 0]]);
  // Le seul autre envoi vers un client a un texte fixe
  const accuse = nodes.find((n) => n.name === "Envoyer l'accusé").parameters.text;
  assert.doesNotMatch(accuse, /brouillon|resume/);
  const envois = nodes.filter((n) => n.type.endsWith(".emailSend")).map((n) => n.name);
  assert.deepEqual(envois.sort(), ["Demander l'accord", "Envoyer l'accusé", "Envoyer la réponse"]);
});
