// Contenu de chaque page, écrit directement dans le HTML au moment de la construction du site.
// Les robots qui ne lisent pas le JavaScript (Bing, ChatGPT, Perplexity, aperçus de liens)
// voient ainsi le bon titre, la bonne description et le texte principal de chaque page.
// Le site normal (React) remplace ce contenu dès qu'il démarre.
// Garder ces textes fidèles à ce qui est réellement affiché sur les pages.

const DEVIS = { href: '/devis', text: 'Demander un devis' };
const CONTACT = { href: '/contact', text: 'Nous écrire' };

const SERVICES = require('../src/data/servicePages.json');

const servicePages = SERVICES.map((p) => ({
  path: `/${p.slug}`,
  title: `${p.title} | Abrisia Plan`,
  description: p.description,
  h1: p.h1,
  sections: [
    { p: p.intro },
    { h2: 'Ce que comprennent les plans', list: p.contenu },
    // Même phrase que NOTE_PLANS dans src/pages/ServicePage.jsx
    { p: ["Nos plans représentent votre projet pour vous aider à le visualiser et à vous situer selon vos désirs. Nous ne sommes pas le constructeur : les détails de construction sont déterminés par votre entrepreneur. Nos plans sont dessinés en mesures impériales (pieds et pouces)."] },
    ...(p.mesures ? [{ h2: 'Ce dont nous avons besoin', list: p.mesures }] : []),
    { h2: 'Comment ça se passe', list: p.etapes },
    { h2: 'Questions fréquentes', list: p.faq.map(([q, a]) => `${q} ${a}`) },
  ],
  links: [DEVIS, ...SERVICES.filter((o) => o.slug !== p.slug).map((o) => ({ href: `/${o.slug}`, text: o.h1 }))],
}));

module.exports = [
  ...servicePages,
  {
    path: '/',
    title: 'Plans pour permis de construction au Québec | Abrisia Plan',
    description: "Plans pour permis de construction : maison, chalet, mini-maison, plex et garage. Partout au Québec et au Canada, en français, 100 % en ligne. Plans dès 800 $.",
    h1: 'Abrisia Plan',
    sections: [
      { p: ["Abrisia Plan conçoit et dessine les plans de votre projet résidentiel : maison, chalet, mini-maison, garage et meubles sur mesure.", "Tout se fait en ligne, partout au Québec et au Canada, en français : vous nous envoyez vos idées, nous vous envoyons vos plans pour permis en PDF. Nos plans sont conçus selon le Code de construction du Québec et le Code national du bâtiment du Canada, et selon les règlements de votre municipalité, pour votre demande de permis."] },
      { h2: 'Comment pouvons-nous vous aider ?', list: ["Je réalise mon projet : plans sur mesure de maison, chalet ou mini-maison.", "Je suis entrepreneur : sous-traitance de dessin pour vos soumissions et chantiers (Espace Pro).", "Je veux un modèle prêt : plans de la Collection ABRISIA, personnalisables."] },
    ],
    links: [DEVIS, ...SERVICES.map((o) => ({ href: `/${o.slug}`, text: o.h1 })), { href: '/collection', text: 'Voir la Collection de plans' }, { href: '/faq', text: 'Questions fréquentes' }],
  },
  {
    path: '/plans-maison-saguenay-lac-saint-jean',
    title: 'Plans de maison au Saguenay–Lac-Saint-Jean | Abrisia Plan',
    description: "Dessinatrice en bâtiment au Saguenay–Lac-Saint-Jean : plans de maison, de chalet, de mini-maison et de garage pour Chicoutimi, Jonquière, La Baie, Alma, Roberval, Saint-Félicien, Dolbeau-Mistassini et toute la région.",
    h1: 'Plans de maison au Saguenay–Lac-Saint-Jean',
    sections: [
      { p: ["Abrisia Plan est un studio de dessin en bâtiment établi au Saguenay–Lac-Saint-Jean. Nous préparons les plans de maisons, chalets, mini-maisons et garages de la région, prêts pour la demande de permis à votre municipalité."] },
      { h2: 'Où travaillons-nous ?', p: ["Partout au Saguenay–Lac-Saint-Jean : Saguenay (Chicoutimi, Jonquière, La Baie), Alma, Roberval, Saint-Félicien, Dolbeau-Mistassini, Saint-Honoré, Saint-Fulgence, L'Anse-Saint-Jean, Métabetchouan–Lac-à-la-Croix, Desbiens, Saint-Prime, Normandin et les environs, ainsi qu'ailleurs au Québec et au Canada, à distance, en français."] },
      { h2: 'Ce que contiennent nos plans', list: ["Plan de fondation : une représentation, avec des mesures approximatives déterminées par l'entrepreneur", "Plan de chaque étage (vu de haut) : pièces, murs, portes, fenêtres, appareils et mobilier de base", "Les dessins des 4 façades", "Vue en coupe (comme si on tranchait la maison)", "Plan du toit", "Plan du terrain (plan d'implantation) : où sera le bâtiment sur votre terrain, à partir de votre certificat de localisation"] },
      { h2: 'Comment ça se passe', list: ['Vous décrivez votre projet dans le formulaire de devis (photos, croquis et plans acceptés).', 'Nous en discutons et préparons des croquis.', 'Nous réalisons les plans détaillés.', 'Vous recevez vos plans en PDF, prêts pour votre demande de permis.'] },
    ],
    links: [DEVIS, CONTACT, { href: '/faq', text: 'Questions fréquentes' }],
  },
  {
    path: '/a-propos',
    title: 'À propos | Abrisia Plan',
    description: "Abrisia Plan est un studio indépendant de conception et de dessin de plans sur mesure, au Québec : maisons, chalets, mini-maisons, garages, aménagements et mobilier.",
    h1: 'Chaque grand projet commence par une idée.',
    sections: [
      { h2: 'Qui sommes-nous ?', p: ["Abrisia Plan est un studio indépendant de conception et de dessin de plans sur mesure établi au Saguenay–Lac-Saint-Jean.", "Maisons, chalets, mini-maisons, garages, aménagements intérieurs et mobilier : nous donnons forme à vos projets, une étape à la fois."] },
    ],
    links: [{ href: '/devis', text: 'Parlez-nous de votre projet' }],
  },
  {
    path: '/about',
    title: 'Services de dessin en bâtiment | Abrisia Plan',
    description: "Services professionnels de dessin en bâtiment et conception de plans : maisons détachées, bâtiments de 2 à 4 logements (duplex, triplex, quadruplex), maisons jumelées ou en rangée, petits commerces et ateliers. Partout au Québec et au Canada, en français, 100 % en ligne.",
    h1: 'Services de dessin en bâtiment',
    sections: [
      { h2: 'Types de bâtiments', list: ['Maisons détachées', 'Bâtiments de 2 à 4 logements : duplex, triplex, quadruplex', 'Maisons collées (jumelées ou en rangée)', 'Petits commerces et ateliers'] },
      { h2: 'Livrables', list: ["Plan de fondation : une représentation, avec des mesures approximatives déterminées par l'entrepreneur", "Plan de chaque étage (vu de haut) : pièces, murs, portes, fenêtres, appareils et mobilier de base", "Les dessins des 4 façades", "Vue en coupe (comme si on tranchait la maison)", "Plan du toit", "Plan du terrain (plan d'implantation) : où sera le bâtiment sur votre terrain, à partir de votre certificat de localisation"] },
      { h2: 'Pourquoi Abrisia Plan', list: ['Services à distance, déplacement au besoin', 'Plans conçus selon les codes, dans les limites de la Loi sur les architectes du Québec', 'Approche personnalisée', 'Des plans pour faire vos démarches avec votre entrepreneur'] },
    ],
    links: [DEVIS],
  },
  {
    path: '/faq',
    title: 'Questions fréquentes : plans pour permis au Québec | Abrisia Plan',
    description: "Dessinatrice en bâtiment au Québec : faut-il un architecte, quels plans pour un permis, codes suivis, contenu d'un plan de fondation, prix et déroulement d'un projet.",
    h1: 'Questions fréquentes',
    sections: [
      { list: ["Qu'est-ce qu'une dessinatrice en bâtiment ?", "Ai-je besoin d'un architecte pour faire les plans de ma maison ou de mon chalet ?", 'Quels plans faut-il pour obtenir un permis de construction ?', 'Quels codes et normes vos plans respectent-ils ?', 'Que contient un plan de fondation ?', 'Combien coûtent des plans de maison ou de chalet ?', 'Offrez-vous vos services en anglais ?'] },
    ],
    links: [DEVIS, CONTACT],
  },
  {
    path: '/collection',
    title: 'Collection de plans de maisons et chalets prêts à construire | Abrisia Plan',
    description: 'Découvrez notre collection de modèles de plans. Mini-maisons, chalets, maisons. Choisissez un modèle, personnalisez-le et commandez en ligne. Plans pour permis, partout au Québec et au Canada, en français.',
    h1: 'Collection ABRISIA',
    sections: [{ p: ['Des modèles de plans de maisons, chalets et mini-maisons déjà dessinés : plus rapides à obtenir, plus abordables, et personnalisables selon vos besoins.'] }],
    links: [DEVIS],
  },
  {
    path: '/inspiration',
    title: 'Inspirations : plans de maisons, chalets et mini-maisons | Abrisia Plan',
    description: 'Découvrez nos réalisations et projets d\'inspiration. Mini-maisons, chalets, maisons modernes et écologiques au Québec.',
    h1: "Galerie d'inspiration",
    sections: [{ p: ["Découvrez nos réalisations et trouvez l'inspiration pour votre projet : maisons, chalets, mini-maisons, garages et ébénisterie."] }],
    links: [DEVIS],
  },
  {
    path: '/devis',
    title: 'Demander un devis | Abrisia Plan',
    description: 'Demandez un devis pour vos plans. Plans de maison, chalet, mini-maison ou garage au Québec. Joignez photos, croquis et plans.',
    h1: 'Demander un devis',
    sections: [{ p: ['Décrivez votre projet, joignez vos photos, croquis ou plans, et indiquez comment vous préférez être contacté. Même si votre projet n\'est pas encore décidé, décrivez-le-nous.'] }],
    links: [CONTACT],
  },
  {
    path: '/espace-pro',
    title: 'Espace Pro : plans pour permis sur AutoCAD, pour entrepreneurs | Abrisia Plan',
    description: 'Sous-traitance de dessin pour entrepreneurs : plans pour permis et soumissions sur AutoCAD, et vos vieux plans PDF ou papier remis en AutoCAD. Partout au Québec et au Canada, en français.',
    h1: "Votre service de dessin, sans avoir à l'embaucher",
    sections: [{ p: ['Envoyez vos croquis et vos mesures, et recevez des plans propres sur AutoCAD, prêts à déposer à la municipalité.', 'Vos vieux plans PDF ou papier, en AutoCAD : à partir de 75 $ par feuille.'] }],
    links: [CONTACT],
  },
  {
    path: '/contact',
    title: 'Contact | Abrisia Plan',
    description: 'Écrivez-nous pour vos plans pour permis de maison, chalet ou mini-maison. Service 100 % en ligne, partout au Québec et au Canada, en français.',
    h1: 'Contactez-nous',
    sections: [{ p: ['Courriel : contact@abrisia-plan.ca. Établie au Saguenay–Lac-Saint-Jean, nous travaillons à distance partout au Québec et au Canada, en français.'] }],
    links: [DEVIS],
  },
  {
    path: '/carrieres',
    title: 'Carrières : envoyer votre CV | Abrisia Plan',
    description: 'Dessinateur, technicien en architecture ou passionné de construction ? Envoyez votre CV à Abrisia Plan.',
    h1: "Rejoignez l'équipe Abrisia",
    sections: [{ p: ['Vous êtes dessinateur, technicien en architecture ou passionné de construction ? Envoyez-nous votre CV.'] }],
    links: [],
  },
];
