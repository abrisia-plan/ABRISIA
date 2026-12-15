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

### 2026-12-12 — Page À propos : retirer la photo de Noémie

Noémie garde la page, mais ne veut plus que sa photo soit visible.

1. Dans `frontend/src/pages/APropos.jsx`, retirer la photo (`FOUNDER_PHOTO`, `/images/a-propos/noemie.jpg`) et son bloc d'affichage. Le reste de la mise en page doit rester propre (pas de cadre vide).
2. Supprimer le fichier `/images/a-propos/noemie.jpg` du site.
3. Vérifier qu'aucune autre page (accueil, contact, schema.org, image de partage Facebook/Open Graph) n'utilise cette photo.
4. La page signe simplement « Noémie, fondatrice d'Abrisia » : pas de nom de famille. Si un nom de famille apparaît ailleurs sur le site, le retirer.
5. Garder les autres photos (maisons, foyer, région).
6. Déployer sur Vercel et vérifier la page `/a-propos`.

### 2026-12-12 — Photo de fond de l'accueil : couleurs naturelles

Noémie trouve que la grande photo de fond de la page d'accueil a une couleur étrange. La cause : un filtre bleu-vert est posé par-dessus.

1. Dans `frontend/src/pages/Home.jsx` (section Hero), supprimer le filtre « crépuscule » : `bg-[#2f6f6a] mix-blend-multiply opacity-30`.
2. Remplacer le dégradé `from-black/35 via-[#115e59]/15 to-black/50` par un voile neutre, sans bleu-vert (par exemple `from-black/30 via-black/10 to-black/45`).
3. Garder le halo sombre derrière le texte pour que le titre reste lisible.
4. Vérifier que la photo garde ses vraies couleurs et que le texte blanc reste facile à lire, sur ordinateur et sur téléphone.
5. Vérifier qu'aucune autre page n'a le même filtre bleu-vert sur ses photos de fond ; si oui, faire la même correction.
6. Déployer sur Vercel.

---

## Fait

- 2026-12-15 — Mots simples partout sur le site : « unifamiliale », « multilogement », « mitoyen », « UHA », « élévations », « plan d'implantation », « superficie brute », « zonage » remplacés par des mots de tous les jours (ou expliqués entre parenthèses). L'assistant (chatbot) a aussi la consigne de parler simplement.
- 2026-12-11 — Site relié à Google Search Console (validation DNS dans Vercel) et sitemap envoyé : 14 pages lues.
