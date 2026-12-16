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
3. Prix choisi par Noémie (16 décembre) : ajouter sur la carte « À partir de 75 $ par feuille ». Le prix des plans scannés ou papier à redessiner se donne sur devis. N'afficher aucun autre prix pour ce service.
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

### 2026-12-16 — SEO : « plan pour permis », tout le Québec, et une seule adresse (www)

Noémie a dit oui. Les gens de partout au Québec doivent trouver le site sans hésiter parce qu'Abrisia est au Saguenay. Le Saguenay–Lac-Saint-Jean reste, mais en petit : pied de page, À propos, Contact, Rendez-vous et la page « Plans de maison au Saguenay–Lac-Saint-Jean ». Il sort des titres et descriptions que Google montre.

**A. Une seule adresse : https://www.abrisia-plan.ca**

Vercel renvoie déjà abrisia-plan.ca vers www.abrisia-plan.ca (308). Mais le code donne l'adresse sans www à Google.

1. `frontend/scripts/prerender-seo.js` : `SITE = 'https://www.abrisia-plan.ca'` (adresses canonical, og:url et sitemap).
2. Même chose partout où l'adresse du site est écrite : `components/SEO.jsx`, `public/index.html` (schema.org `url`, `logo`, `image`), `public/robots.txt` (ligne `Sitemap:`), `public/llms.txt`, les schema.org des pages (`ServicePage.jsx`, `PlansRegion.jsx`, etc.). Chercher « abrisia-plan.ca » dans tout le dépôt (sauf les adresses courriel contact@abrisia-plan.ca, à ne pas toucher).
3. Après le déploiement : vérifier que `https://www.abrisia-plan.ca/sitemap.xml` liste des adresses avec www, puis renvoyer le sitemap dans Google Search Console.

**B. Titres, descriptions et H1 : « plan pour permis », partout au Québec, 100 % en ligne**

Mot-clé principal choisi par Noémie : **plan pour permis** (de construction). Il doit être dans le titre, la description et le H1 de l'accueil, et dans le titre de chaque page de services. Ensuite « partout au Québec » et « 100 % en ligne ».

Les titres et descriptions sont dans `frontend/seo/pages.js` et `frontend/src/data/servicePages.json`. Changer les deux pareil, et aussi les mêmes textes dans les composants React (`SEO` et H1 de chaque page), pour que le site et le texte pour les robots disent la même chose.

1. Accueil `/` : titre « Plans pour permis de construction au Québec | Abrisia Plan ». Description : « Plans pour permis de construction : maison, chalet, mini-maison, plex et garage. Partout au Québec, 100 % en ligne. Plans dès 800 $. » H1 : « Plans pour permis de construction, partout au Québec ». Petit texte sous le H1 (si la mise en page le permet) : « Maison, chalet, mini-maison, plex et garage. 100 % en ligne. » Texte : remplacer « Établie au Saguenay–Lac-Saint-Jean, nous travaillons surtout à distance, partout au Québec, et nous pouvons nous déplacer dans certains cas. » par « Tout se fait en ligne, partout au Québec : vous nous envoyez vos idées, nous vous envoyons vos plans pour permis en PDF. » (garder la phrase sur les codes qui suit). Retirer le lien « Plans de maison au Saguenay–Lac-Saint-Jean » des liens de l'accueil (il reste dans le pied de page).
2. `/plan-de-maison` : titre « Plan de maison ou de chalet pour permis au Québec ». H1 : « Plan de maison ou de chalet pour permis ». Description : « Plan pour permis de maison ou de chalet quatre saisons, de plain-pied ou à étages, dessiné selon votre terrain. Partout au Québec, 100 % en ligne. »
3. `/plan-de-mini-maison` : titre « Plan de mini-maison pour permis au Québec ». H1 : « Plan de mini-maison pour permis ». Description : « Plan pour permis de mini-maison, avec chaque pied carré optimisé : rangements, mezzanine et mobilier, selon votre terrain et votre municipalité. Partout au Québec, 100 % en ligne. »
4. `/plan-mini-maison-dans-la-cour` : titre « Plan de mini-maison dans la cour (UHA) pour permis ». H1 : « Plan de mini-maison dans la cour (UHA) pour permis ». Description : « Plan pour permis d'unité d'habitation accessoire (UHA) : une petite maison dans votre cour, selon les règles de votre ville. Partout au Québec, 100 % en ligne. » Garder les règles de Saguenay plus bas dans la page (exemple utile).
5. `/plan-de-plex` (page masquée pour l'instant, préparer quand même) : titre « Plan de duplex, triplex ou 4 logements pour permis ». H1 : même texte. Description : « Plan pour permis de duplex, triplex ou 4 logements, de maison jumelée ou en rangée. Sans architecte, dans les limites permises. Partout au Québec. »
6. `/plan-de-garage` : titre « Plan de garage, d'abri ou de remise pour permis ». H1 : même texte. Description : « Plan pour permis de garage détaché, d'abri d'auto ou de remise, dessiné selon votre terrain et les règles de votre municipalité. Partout au Québec, 100 % en ligne. »
7. `/espace-pro` (page masquée pour l'instant, préparer quand même) : titre « Espace Pro : plans pour permis sur AutoCAD, pour entrepreneurs ». Description : « Sous-traitance de dessin pour entrepreneurs : plans pour permis et soumissions sur AutoCAD, et vos vieux plans PDF ou papier remis en AutoCAD. Partout au Québec. » H1 : suivre la tâche des accroches de l'Espace Pro.
8. `/faq` : titre « Questions fréquentes : plans pour permis au Québec ».
9. `/collection` : ajouter « Plans pour permis, partout au Québec. » à la fin de la description.
10. `/contact` : description « Écrivez-nous pour vos plans pour permis de maison, chalet ou mini-maison. Service 100 % en ligne, partout au Québec. » L'adresse de la région reste dans la page et le pied de page.
11. `/carrieres` : description sans « au Saguenay–Lac-Saint-Jean ».
12. Toutes les pages de services (`ServicePage.jsx`, ligne sous le titre) : remplacer « Dessinatrice en bâtiment au Saguenay–Lac-Saint-Jean, partout au Québec, à distance ou sur place au besoin. » par « Plans pour permis, partout au Québec, 100 % en ligne. »
13. schema.org des pages de services (`ServicePage.jsx`) : `areaServed` = seulement « Québec ». Dans le schema.org de l'accueil (`public/index.html`), ajouter « Plans pour permis de construction » au début de `serviceType`. Garder l'adresse (Saguenay–Lac-Saint-Jean) dans le schema.org de l'accueil : c'est vrai et ça aide Google à faire confiance.
14. `public/index.html` (textes de secours) : titre, description, og et twitter = ceux de l'accueil ci-dessus ; retirer « extensions » et « kits ». Dans `keywords`, mettre « plan pour permis » en premier.
15. Ne pas toucher : la page « Plans de maison au Saguenay–Lac-Saint-Jean », le pied de page, À propos, Contact (texte), Rendez-vous. Le retrait de « agrandissement » est déjà dans la tâche du 11 décembre : ne pas le refaire ici.
16. Garder les titres à environ 60 caractères avec « | Abrisia Plan » (Google coupe les titres trop longs). Si un titre dépasse, raccourcir la fin, jamais « pour permis ».
17. Déployer sur Vercel, puis vérifier le titre et la description de chaque page dans le code source de la page (`www.abrisia-plan.ca/...`).

---

## Décisions à prendre (ne rien faire sans l'accord de Noémie)

### 2026-12-16 — Prix maximums de la grille de prix

La revue du 16 décembre trouve les maximums bas (1 000 $ permis, 2 000 $ complet, 3 000 $ sur mesure) et le prix de la maison (0,45 $/pi²) plus bas que celui du chalet (1,50 $/pi²). Il manque aussi une ligne « Duplex, triplex ou 4 logements » et une ligne « Abri ». Noémie n'a pas encore choisi les nouveaux chiffres : ne pas changer la grille de prix tant qu'elle ne les a pas donnés.

---

## Fait

- 2026-12-15 — Photo de fond de l'accueil : filtre bleu-vert retiré, vraies couleurs.
- 2026-12-15 — Service « camps de chasse et cabanes à pêche » retiré du site ; l'ancienne adresse redirige vers /plan-de-maison.
- 2026-12-11 — Site relié à Google Search Console (validation DNS dans Vercel) et sitemap envoyé : 14 pages lues.
