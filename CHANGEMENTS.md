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

### 2026-12-12 — Page À propos : retirer la photo de Noémie

Noémie garde la page, mais ne veut plus que sa photo soit visible.

1. Dans `frontend/src/pages/APropos.jsx`, retirer la photo (`FOUNDER_PHOTO`, `/images/a-propos/noemie.jpg`) et son bloc d'affichage. Le reste de la mise en page doit rester propre (pas de cadre vide).
2. Supprimer le fichier `/images/a-propos/noemie.jpg` du site.
3. Vérifier qu'aucune autre page (accueil, contact, schema.org, image de partage Facebook/Open Graph) n'utilise cette photo.
4. La page signe simplement « Noémie, fondatrice d'Abrisia » : pas de nom de famille. Si un nom de famille apparaît ailleurs sur le site, le retirer.
5. Garder les autres photos (maisons, foyer, région).
6. Déployer sur Vercel et vérifier la page `/a-propos`.

### 2026-12-16 — URGENT : corriger le courriel « Premier contact » (Devis 1)

Le texte qui part aux clients contient une note oubliée.

1. Ce texte est enregistré dans l'admin (page « Courriels », modèle « Premier contact (devis) »). Ce qui est enregistré là passe avant le texte du code. Il faut donc corriger le texte enregistré, pas seulement `backend/email_texts.py`.
2. Enlever la ligne « ( Le prix t'estimé à ) ». Ne pas inventer de montant : si Noémie veut une phrase de prix, lui demander laquelle.
3. Enlever les guillemets « » autour de la phrase sur le téléphone. Phrase proposée : « Dites-nous si vous préférez qu'on vous appelle. Sinon, on continue par courriel. »
4. Montrer le texte final à Noémie avant de l'enregistrer.

### 2026-12-16 — Courriel « Remerciement (le client dit non) » (Devis 6) : retirer « agrandissement »

1. Remplacer « (agrandissement, garage, chalet…) » par « (chalet, mini-maison, garage…) ».
2. Le faire dans le texte enregistré dans l'admin (page « Courriels ») et dans la valeur par défaut de `backend/email_texts.py`.

### 2026-12-16 — Guides clients (PDF dans `frontend/public/guides`) : mettre à jour

Garder les versions de Noémie et changer seulement ce qui suit. Si le fichier source des PDF n'est pas dans le dépôt, demander à Noémie où il est avant de commencer.

1. Guide 1, « Les projets que nous dessinons » : retirer « Agrandissement d'une maison existante ». Ajouter « Chalet ».
2. Guide 1, même liste : remplacer « Maison unifamiliale » par « Maison ».
3. Guide 1, sous « Multilogement, jusqu'à 4 logements », ajouter : « Sans architecte : 2 étages au plus, 1 sous-sol au plus, et moins de 300 m² (environ 3 230 pi²) de plancher en tout. »
4. Guide 1, texte du Plan complet : remplacer « Les élévations, les meubles sur mesure et l'électricité ne sont pas inclus » par « Les élévations de la cuisine et de la salle de bain, les meubles sur mesure et l'électricité ne sont pas inclus ».
5. Guides 1 et 2 : utiliser les mêmes noms d'étapes que les courriels (plan préliminaire, mises à jour, plan d'approbation, plans finaux) à la place de « Esquisse ».
6. Guide 2, « Révisions » : dire la même chose que le contrat (révisions incluses jusqu'à l'approbation du plan ; 2 recommencements inclus, puis 300 $ par recommencement, avec l'accord écrit du client).
7. Les 3 guides : écrire la date en français (ex. « 16 décembre 2026 ») au lieu de « Oct 28, 2026 ».
8. Ne pas toucher au guide 3 sauf la date : la partie « Architecte ou non ? » est correcte.

### 2026-12-16 — Espace Pro : ajouter le service « conversion de plans PDF ou papier en AutoCAD »

Noémie a dit oui pour offrir ce service aux entrepreneurs.

1. Dans `frontend/src/pages/EspacePro.jsx`, section « Le programme entrepreneur Abrisia », ajouter une carte après « Modifications de plans existants » :
   - Titre : « Vos vieux plans PDF ou papier, en AutoCAD »
   - Texte : « Vous avez seulement un plan en PDF ou sur papier ? Nous le remettons en AutoCAD (fichier DWG) pour que vous puissiez le modifier. Vous devez être propriétaire du plan ou avoir le droit de le faire modifier. »
2. Garder la mise en page propre : avec 7 cartes, la dernière ne doit pas avoir l'air oubliée (centrer la dernière carte ou l'équivalent).
3. Ne pas afficher de prix pour ce service. Si un prix est voulu, le demander à Noémie.
4. Ne rien changer d'autre sur la page (les accroches du haut sont dans la tâche suivante).
5. Déployer sur Vercel et vérifier la page Espace Pro.

### 2026-12-16 — Espace Pro : nouvelles accroches en haut de la page, et lien dans le menu du haut

Noémie a choisi les 3 accroches.

1. Dans `frontend/src/pages/EspacePro.jsx`, section Hero :
   - Remplacer le gros titre « Votre partenaire en dessin architectural » par : « Votre service de dessin, sans avoir à l'embaucher »
   - Remplacer le paragraphe sous le titre par : « Envoyez vos croquis et vos mesures, et recevez des plans propres sur AutoCAD, prêts à déposer à la municipalité. »
   - Garder la petite étiquette « Espace Pro ABRISIA » au-dessus.
2. Juste sous le titre (dans le Hero, ou dans une courte bande juste en dessous), ajouter 2 avantages côte à côte (l'un sous l'autre sur téléphone) :
   - « Vos plans suivent le rythme de vos chantiers » : « Une dessinatrice attitrée qui connaît vos façons de faire et qui planifie vos plans selon vos échéanciers. »
   - « Montrez son projet à votre client avant qu'il signe » : « Un plan préliminaire pour conclure la vente. Si le projet se confirme, nous le complétons pour le permis. »
3. Menu du haut : ajouter le lien « Espace Pro » vers `/espace-pro`, juste avant « Contact ».
   - Le menu affiché vient de l'admin (« Menu du site ») : l'ajouter là, dans le menu enregistré.
   - L'ajouter aussi à `defaultNav` dans `frontend/src/components/Header.jsx`, pour que le menu de secours soit le même.
   - Vérifier que le lien apparaît aussi dans le menu téléphone.
4. Ne rien changer d'autre : pas de prix nouveau, pas d'autres textes de la page.
5. Déployer sur Vercel et vérifier la page Espace Pro et le menu, à l'ordi et au téléphone.

### 2026-12-16 — Règle pour tout le site : une page masquée n'a plus aucun lien ni place dans Google

Noémie l'a demandé : quand une page est masquée dans l'admin, tous les boutons et liens qui y mènent disparaissent, et Google ne la voit plus. Quand elle la rend visible, tout revient tout seul, sans autre changement.

Aujourd'hui, le site a 2 listes : les pages masquées du « Menu du site » (`/api/navigation/hidden-pages`, hook `useHiddenPages`) et les pages de services masquées (`/api/navigation/service-pages`, hook `useHiddenServicePages`). La liste `hidden-pages` contient déjà les deux. Le noindex et le sitemap marchent déjà (`scripts/prerender-seo.js` et `components/SEO.jsx`). Ce sont les liens qui ne suivent pas partout.

1. Utiliser une seule source pour savoir si une page est masquée : la liste `hidden-pages` (hook `useHiddenPages`), partout dans le site.
2. Faire disparaître tout lien ou bouton vers une page masquée, partout. Points connus à corriger :
   - `pages/Home.jsx` : la carte « Je suis entrepreneur » qui mène à `/espace-pro` s'affiche même quand l'Espace Pro est masqué.
   - `components/Header.jsx` : le menu de secours (`defaultNav`) doit aussi retirer les pages masquées (il s'affiche quand le serveur dort).
   - `components/Footer.jsx` : les liens fixes (FAQ, Plans au Saguenay–Lac-Saint-Jean, Carrières, Rendez-vous) doivent aussi suivre la liste.
   - `seo/pages.js` et `scripts/prerender-seo.js` : le texte écrit pour les robots met des liens vers toutes les pages de services, même masquées (ex. plex, agrandissement). Ne garder que les liens vers les pages visibles.
   - `public/llms.txt` : retirer les pages masquées de la liste (ou générer ce fichier au moment de la construction, avec la même liste).
   - Chercher dans tout le site les autres liens (`to="/…"`, `navigate('/…')`, `href`) et les faire suivre la même règle.
3. Une page masquée garde : `noindex` + retirée du `sitemap.xml` (déjà en place, vérifier que ça marche toujours).
4. Quand une page masquée est rendue visible dans l'admin : liens, menu, sitemap et Google reviennent tout seuls. Rappel : le sitemap et le noindex sont écrits au moment de la construction du site. Après avoir caché ou montré une page, il faut redéployer sur Vercel. Si possible, faire que l'admin relance le déploiement tout seul (Deploy Hook de Vercel) ; sinon, l'écrire clairement dans l'admin à côté du bouton.
5. Attention à la tâche « Espace Pro : lien dans le menu du haut » plus haut : Noémie garde l'Espace Pro et la page Plex masquées pour l'instant (16 déc.). Ajouter le lien « Espace Pro » au menu, mais laisser la page masquée dans l'admin. Le lien apparaîtra tout seul quand elle la rendra visible. Avec la façon actuelle de faire (une page cochée invisible dans le menu = page masquée), rendre le lien visible dans le menu rendrait la page visible à Google : ne pas le faire.
6. Ne rien changer d'autre. Déployer sur Vercel, puis vérifier avec l'Espace Pro (masqué) : aucun bouton ni lien vers `/espace-pro` sur le site, à l'ordi et au téléphone, page absente du sitemap et marquée noindex.

---

## Décisions à prendre (ne rien faire sans l'accord de Noémie)

### 2026-12-16 — Prix maximums de la grille de prix

La revue du 16 décembre trouve les maximums bas (1 000 $ permis, 2 000 $ complet, 3 000 $ sur mesure) et le prix de la maison (0,45 $/pi²) plus bas que celui du chalet (1,50 $/pi²). Il manque aussi une ligne « Duplex, triplex ou 4 logements » et une ligne « Abri ». Noémie n'a pas encore choisi les nouveaux chiffres : ne pas changer la grille de prix tant qu'elle ne les a pas donnés.

---

## Fait

- 2026-12-15 — Photo de fond de l'accueil : filtre bleu-vert retiré, vraies couleurs.
- 2026-12-15 — Service « camps de chasse et cabanes à pêche » retiré du site ; l'ancienne adresse redirige vers /plan-de-maison.
- 2026-12-11 — Site relié à Google Search Console (validation DNS dans Vercel) et sitemap envoyé : 14 pages lues.
