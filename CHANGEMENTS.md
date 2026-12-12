# Changements à faire sur abrisia-plan.ca

Liste partagée des changements demandés par Noémie.
N'importe quelle conversation avec Claude peut ajouter des tâches ici.

**Règles pour Claude Code :**
- Fais les tâches de la section « À faire », une à la fois.
- Quand une tâche est terminée et déployée, déplace-la dans « Fait » avec la date.
- Ne change rien d'autre que ce qui est demandé.
- Si une tâche n'est pas claire, demande à Noémie avant de la faire.

**Pour ajouter une tâche :** écris-la en bas de « À faire », avec la date et une phrase simple.

---

## À faire

### 2026-12-11 — Retirer le service « agrandissement / verrière / solarium »

Abrisia n'offre plus ce service pour l'instant.

1. Supprimer la page `/plan-agrandissement-maison`.
2. Ajouter une redirection permanente (301) de `/plan-agrandissement-maison` vers `/plan-de-maison` (Google connaît déjà cette adresse).
3. Retirer cette page du `sitemap.xml`.
4. Retirer le lien « Plan d'agrandissement, de verrière ou de solarium » du menu, du pied de page et de tous les liens internes.
5. Page d'accueil : enlever « agrandissement » et « solarium » de la meta description, du texte d'introduction et de la liste des services.
6. Chercher dans TOUT le site (pages, FAQ, formulaire de devis, Collection, données structurées schema.org, textes alt, llms.txt, README.md) les mots : agrandissement, agrandir, extension, verrière, solarium, rénovation. Les enlever ou les remplacer par un service que l'on garde.
7. Dans le formulaire de devis, retirer l'option « agrandissement » s'il y en a une.
8. Ne pas toucher aux autres services : maisons, chalets, mini-maisons, mini-maisons dans la cour, plex, garages.
9. Déployer sur Vercel, puis vérifier que `https://abrisia-plan.ca/plan-agrandissement-maison` redirige bien.

### 2026-12-11 — Retirer le service « camps de chasse et cabanes à pêche »

Abrisia n'offre plus ce service pour l'instant.

1. Supprimer la page `/plan-camp-et-cabane-a-peche`.
2. Ajouter une redirection permanente (301) de `/plan-camp-et-cabane-a-peche` vers `/plan-de-maison`.
3. Retirer cette page du `sitemap.xml` (si elle y est).
4. Retirer le lien « Camps de chasse démontables et cabanes à pêche » du menu, du pied de page et de tous les liens internes.
5. Chercher dans TOUT le site (pages, FAQ, formulaire de devis, Collection, schema.org, textes alt, llms.txt, README.md) les mots : camp, camp de chasse, cabane, cabane à pêche, démontable. Les enlever ou les remplacer par un service que l'on garde.
6. Dans le formulaire de devis, retirer l'option « camp / cabane » s'il y en a une.
7. Déployer sur Vercel, puis vérifier que l'ancienne adresse redirige bien.

---

## Fait

- 2026-12-11 — Site relié à Google Search Console (validation DNS dans Vercel) et sitemap envoyé : 14 pages lues.
