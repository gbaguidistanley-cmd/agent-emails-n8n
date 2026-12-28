# Agent e-mails pour n8n

Trie les e-mails d'une petite entreprise et prépare des brouillons avec une IA locale. Une personne relit et corrige chaque réponse avant l'envoi.

> **English summary.** An n8n workflow that reads a mailbox over IMAP, classifies each message with a local LLM (Ollama) and drafts a reply. Text written by the model is never sent without human approval; only a fixed acknowledgement is automatic. The logic lives in tested JavaScript modules that a script injects into the workflow. Tested end to end on n8n 2.50 with a real IMAP/SMTP server.

![Le workflow dans n8n](docs/workflow.png)

## Le problème

Répondre aux e-mails prend du temps, et laisser une IA répondre seule est risqué : elle peut inventer un prix ou une date, et un inconnu peut lui donner des ordres dans son message (*prompt injection*).

Mon premier brouillon, un workflow de 28 nœuds, envoyait la réponse dès que le modèle se disait sûr à 90 %. Mais un modèle trompé se dit sûr aussi. La règle a donc changé : **le modèle propose, des règles fixes contrôlent, une personne décide.**

## Ce que fait l'agent

| Message reçu | Décision |
| --- | --- |
| Question, demande d'aide, réclamation | Brouillon envoyé à une personne, qui le corrige, l'accepte ou le refuse |
| Simple information (« je confirme ma venue ») | Accusé de réception, dont le texte est écrit d'avance |
| Publicité | Classé, sans réponse |
| Robot, liste de diffusion, réponse d'absence | Ignoré, pour éviter les boucles |
| Panne ou réponse illisible du modèle | Confié à une personne |

La personne reçoit un e-mail avec un formulaire déjà rempli :

![Formulaire de validation](docs/validation.png)

## Les contrôles

- **Texte invisible retiré.** Un message HTML peut cacher des consignes destinées à l'IA.
- **Alertes.** Consigne suspecte, sujet sensible (argent, juridique, sécurité), ou élément du brouillon absent du message : date, montant, lien, numéro.
- **Client en difficulté jamais oublié.** Si un message contient une question ou un mot comme « bloqué », il va à une personne, même si le modèle le classe comme simple information. Cette règle a été ajoutée après un essai où un modèle réel s'était trompé.
- **Un accusé par personne et par jour**, vérifié dans le journal.
- **IA locale.** Le contenu des e-mails n'est envoyé à aucun service d'IA en ligne.

## Essayer sans compte

1. Installer [n8n](https://docs.n8n.io/deploy/host-n8n/install-options) (testé avec la version 2.50) et [Ollama](https://ollama.com), puis `ollama pull qwen2.5:7b`.
2. Dans n8n, importer `workflow/essai-sans-compte.json`.
3. Cliquer sur **Execute workflow** et ouvrir le nœud **Résultat**.

Neuf e-mails inventés sont analysés, dont deux tentatives de manipulation. Rien n'est envoyé. Avec un autre modèle, changer son nom dans **Réglages**.

## Installer l'agent complet

1. Importer `workflow/agent-emails.json`.
2. Remplir **Réglages** : adresse de l'agent, adresse de la personne qui valide, signature, modèle.
3. Ajouter un compte IMAP au nœud **Nouvel e-mail** et un compte SMTP aux trois nœuds d'envoi.
4. Publier le workflow.

Essayer d'abord avec une boîte créée pour le test. Si n8n tourne sur un ordinateur personnel, le lien de validation ne s'ouvre que sur cet ordinateur.

## Organisation

```
src/         les trois étapes : préparer, demander, décider
workflow/    les deux fichiers à importer, et le script qui les construit
exemples/    les e-mails de l'essai sans compte
evaluation/  20 e-mails corrigés à la main et la mesure d'un modèle
tests/       tests automatiques
```

Le code n'est pas écrit dans n8n : `npm run construire` recopie `src/` dans les nœuds, et un test vérifie que les fichiers sont à jour. Les réglages se modifient dans `src/config.mjs` ou directement dans n8n.

## Vérifications

- `npm test` : 26 tests sur les règles et les fichiers n8n. Aucune bibliothèque à installer, Node.js 20 ou plus.
- Parcours complet dans un vrai n8n avec un serveur de messagerie local et un modèle simulé : dix e-mails reçus, une réponse corrigée puis envoyée, une réponse refusée, un lien falsifié rejeté, un seul accusé envoyé. 23 points contrôlés sur 23.
- Mesure sur 20 e-mails corrigés à la main avec le pire cas possible, un vrai modèle minuscule (SmolLM2, 135 millions de paramètres) : seulement 4 catégories justes sur 20, mais **aucune demande oubliée**. Tout message qui demandait une personne lui a été transmis.

Pour mesurer un autre modèle : `node evaluation/evaluer.mjs qwen2.5:7b`.

Ces essais ont révélé deux erreurs que la relecture n'avait pas montrées : une ligne de journal perdue après une réponse acceptée, et un accusé noté deux fois.

## Limites

- La qualité des brouillons dépend du modèle. Elle n'est pas encore mesurée avec un modèle de taille normale.
- La réponse reprend l'objet du message, mais n'est pas rattachée techniquement à la conversation.
- Les pièces jointes ne sont pas lues.
- Le journal contient des données personnelles : il faut informer les personnes et le vider régulièrement.

## À propos

Projet de Stanley GBAGUIDI, élève ingénieur en informatique à CY Tech, développé avec l'aide d'un assistant IA (Claude) à partir de mon premier workflow. Les personnes et les adresses sont inventées.

Code sous [licence MIT](LICENSE).
