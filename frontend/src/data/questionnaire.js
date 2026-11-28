// Questions envoyées aux clients, regroupées par section.
// - QUESTIONNAIRE : avant la soumission
// - VERIFICATION : après le dépôt de 50 %, avant le début des dessins
// Tout est facultatif; seules les réponses remplies sont envoyées.

const NE_SAIS_PAS = 'Je ne sais pas encore';

export const QUESTIONNAIRE = [
  {
    section: 'Votre terrain',
    questions: [
      { id: 'adresse', label: 'Adresse ou numéro de lot', placeholder: 'Ex. : 123, rang Saint-Paul ou lot 1 234 567' },
      { id: 'municipalite', label: 'Municipalité', placeholder: 'Ex. : Alma' },
      { id: 'services', label: 'Services sur le terrain', options: ['Égout et aqueduc municipaux', 'Installation septique et puits', NE_SAIS_PAS] },
      { id: 'pente', label: 'Le terrain est…', options: ['Plat', 'En pente douce', 'En pente forte', NE_SAIS_PAS] },
      { id: 'zonage', label: 'Avez-vous vérifié le zonage auprès de la municipalité ?', options: ['Oui, j\'ai les règles (marges, hauteur, superficie)', 'Pas encore', 'Je ne sais pas comment faire'] },
      { id: 'certificat', label: 'Avez-vous un certificat de localisation ?', options: ['Oui, je le joins plus bas', 'Oui, mais pas sous la main', 'Non', NE_SAIS_PAS] },
    ],
  },
  {
    section: 'Vos besoins',
    questions: [
      { id: 'fondation', label: 'Fondation', options: ['Sous-sol', 'Dalle sur sol', 'Vide sanitaire', 'Pieux', 'À discuter'] },
      { id: 'particuliers', label: 'Besoins particuliers', placeholder: 'Ex. : plain-pied pour vieillir chez soi, logement pour un proche' },
    ],
  },
  {
    section: 'Votre budget et votre échéancier',
    questions: [
      { id: 'budget', label: 'Budget total de construction (approximatif)', options: ['Moins de 100 000 $', '100 000 à 250 000 $', '250 000 à 400 000 $', '400 000 à 600 000 $', 'Plus de 600 000 $', 'À déterminer'] },
      { id: 'financement', label: 'Votre financement', options: ['Déjà approuvé', 'En cours', 'Pas encore commencé', 'Pas besoin de financement'] },
      { id: 'debut', label: 'Quand souhaitez-vous commencer les travaux ?', placeholder: 'Ex. : printemps 2027' },
      { id: 'constructeur', label: 'Qui va construire ?', options: ['Moi-même (autoconstruction)', 'Un entrepreneur déjà choisi', 'Un entrepreneur à trouver', NE_SAIS_PAS] },
    ],
  },
];

const ETAT = ['C\'est fait', 'Je joins le document', 'Pas encore', 'Ne s\'applique pas', 'À discuter'];

export const VERIFICATION = [
  {
    section: 'Auprès de la municipalité',
    questions: [
      { id: 'v_zonage', label: 'Règles de zonage confirmées par écrit (marges, hauteur, superficie, matériaux)', options: ETAT },
      { id: 'v_exigences', label: 'Documents exigés pour le permis (liste de la municipalité)', options: ETAT },
      { id: 'v_environnement', label: 'Rive, zone inondable ou milieu humide : autorisations vérifiées', options: ETAT },
    ],
  },
  {
    section: 'Votre terrain et l\'existant',
    questions: [
      { id: 'v_certificat', label: 'Certificat de localisation ou plan d\'implantation', options: ETAT },
      { id: 'v_septique', label: 'Étude de sol / installation septique (si pas d\'égout municipal)', options: ETAT },
      { id: 'v_existant', label: 'Agrandissement ou rénovation : mesures et photos de l\'existant', options: ETAT },
      { id: 'v_anciens_plans', label: 'Anciens plans de la maison, si vous en avez', options: ETAT },
    ],
  },
  {
    section: 'Vos choix pour les dessins',
    questions: [
      { id: 'v_pieces', label: 'Liste finale des pièces et superficie confirmées', options: ETAT },
      { id: 'v_fondation', label: 'Type de fondation choisi', options: ETAT },
      { id: 'v_exterieur', label: 'Toiture et revêtements extérieurs choisis', options: ETAT },
      { id: 'v_appareils', label: 'Vos choix d\'appareils (voir le Guide des appareils)', options: ETAT, forfaits: ['complet', 'sur_mesure'] },
      { id: 'v_croquis', label: 'Croquis ou images d\'inspiration envoyés', options: ETAT },
    ],
  },
  {
    section: 'Organisation',
    questions: [
      { id: 'v_entrepreneur', label: 'Exigences de votre entrepreneur ou de votre institution financière', options: ETAT },
      { id: 'v_date_permis', label: 'Date visée pour déposer la demande de permis', placeholder: 'Ex. : 15 mars 2027' },
      { id: 'v_contact', label: 'Personne qui approuve les plans (si ce n\'est pas vous)', placeholder: 'Nom et courriel' },
    ],
  },
];

export const ETAPES = {
  questionnaire: {
    sections: QUESTIONNAIRE,
    titre: 'Questionnaire de votre projet',
    intro: 'Répondez à ce que vous savez déjà et joignez vos photos, croquis, certificat de localisation, PDF ou DWG. Nous nous en servons pour préparer votre soumission.',
    guides: [
      ['Abrisia — Guide 1 : Avant la soumission', '/guides/guide-1-avant-la-soumission.pdf'],
      ['Guide de croquis — Abrisia Plan', '/guides/guide-de-croquis.pdf'],
    ],
  },
  verification: {
    sections: VERIFICATION,
    titre: 'À vérifier avant le début des dessins',
    intro: 'Merci pour votre dépôt ! Avant de commencer vos dessins, confirmez ces points et joignez les documents que vous avez. Ça évite de redessiner plus tard.',
    // `forfaits` : envoyé seulement pour ces forfaits (Fiche de choix : sur mesure, jamais avant le dépôt)
    guides: [
      ['Abrisia — Guide 2 : Démarrage du contrat', '/guides/guide-2-demarrage-du-contrat.pdf'],
      ['Abrisia — Guide des appareils', '/guides/guide-des-appareils.pdf', ['complet', 'sur_mesure']],
      ['Abrisia — Fiche de choix (sur mesure)', '/guides/fiche-de-choix-sur-mesure.pdf', ['sur_mesure']],
    ],
  },
};

// Garde ce qui s'applique au forfait du client (sans forfait connu : seulement ce qui vaut pour tous)
const pourForfait = (forfaits, forfait) => !forfaits || (forfait && forfaits.includes(forfait));

export const guidesFor = (etape, forfait) =>
  ETAPES[etape].guides.filter(([, , forfaits]) => pourForfait(forfaits, forfait));

// Questions selon le type de projet (dans le formulaire de devis, sous le type choisi) :
// pour connaître tous ses besoins avant de faire l'offre
const OUI_NON = ['Oui', 'Non', 'À discuter'];
export const QUESTIONS_PAR_TYPE = [
  { mot: 'garage', section: 'Votre garage', questions: [
    { id: 'g_usage', label: 'Votre garage', options: ['Garage simple', 'Avec atelier', 'Avec étage habitable', 'À discuter'] },
    { id: 'g_portes', label: 'Nombre de portes de garage', options: ['1', '2', '3 ou plus'] },
    { id: 'g_sdb', label: 'Une salle de bain ?', options: OUI_NON },
    { id: 'g_chauffage', label: 'Chauffage', options: ['Aucun', 'Plancher chauffant', 'Plinthes ou thermopompe', 'À discuter'] },
    { id: 'g_mecanique', label: 'Une salle mécanique ?', options: OUI_NON },
    { id: 'g_autres', label: 'Autres plans au besoin', placeholder: 'Ex. : plan électrique, fondation, galerie' },
  ] },
  { mot: 'mini', section: 'Votre mini-maison', questions: [
    { id: 'm_base', label: 'Elle sera', options: ['Sur fondation', 'Sur pieux', 'Sur roues', 'À discuter'] },
    { id: 'm_mezzanine', label: 'Une mezzanine ?', options: OUI_NON },
    { id: 'm_sdb', label: 'Salle de bain', options: ['Complète (douche ou bain)', 'Toilette et lavabo seulement', 'À discuter'] },
    { id: 'm_cuisine', label: 'Cuisine', options: ['Complète', 'Petite cuisinette', 'À discuter'] },
    { id: 'm_autres', label: 'Autres besoins', placeholder: 'Ex. : rangement, galerie, poêle à bois' },
  ] },
  { mot: 'chalet', section: 'Votre chalet', questions: [
    { id: 'c_saisons', label: 'Utilisation', options: ['4 saisons', '3 saisons', 'À discuter'] },
    { id: 'c_acces', label: 'Accès au terrain', options: ['Par la route toute l\'année', 'Chemin d\'été seulement', 'Par l\'eau', 'À discuter'] },
    { id: 'c_vue', label: 'Vue à mettre en valeur', placeholder: 'Ex. : le lac, côté ouest' },
    { id: 'c_autres', label: 'Autres besoins', placeholder: 'Ex. : galerie couverte, poêle à bois, mezzanine' },
  ] },
  { mot: 'agrandissement', section: 'Votre agrandissement', questions: [
    { id: 'a_quoi', label: 'Votre agrandissement', options: ['Sur le côté', 'À l\'arrière', 'Un étage de plus', 'Un garage attaché', 'À discuter'] },
    { id: 'a_plans', label: 'Avez-vous les plans de la maison existante ?', options: ['Oui, je les joins', 'Oui, mais pas sous la main', 'Non'] },
    { id: 'a_annee', label: 'Année de construction de la maison', placeholder: 'Ex. : 1985' },
  ] },
  { mot: 'maison', section: 'Votre maison', questions: [
    { id: 'h_soussol', label: 'Sous-sol', options: ['Oui, aménagé', 'Oui, non aménagé', 'Non', 'À discuter'] },
    { id: 'h_garage', label: 'Garage attaché ?', options: OUI_NON },
    { id: 'h_cuisine', label: 'Cuisine', options: ['Aire ouverte', 'Fermée', 'À discuter'] },
  ] },
];

export const sectionDuType = (typeProjet) => {
  const t = String(typeProjet || '').toLowerCase();
  const g = QUESTIONS_PAR_TYPE.find(x => t.includes(x.mot));
  return g ? [{ section: g.section, questions: g.questions }] : [];
};

export const sectionsFor = (etape, forfait, typeProjet) => ETAPES[etape].sections
  .map(({ section, questions }) => ({ section, questions: questions.filter(q => pourForfait(q.forfaits, forfait)) }))
  .filter(({ questions }) => questions.length);

export const answersToList = (sections, answers) => sections.flatMap(({ section, questions }) =>
  questions
    .filter(q => String(answers[q.id] ?? '').trim())
    .map(q => ({ section, question: q.label, reponse: String(answers[q.id]).trim() })));

// Réponses déjà enregistrées (liste) -> valeurs du formulaire (par id)
export const listToAnswers = (sections, list) => {
  const byLabel = Object.fromEntries((list || []).map(item => [item.question, item.reponse]));
  const answers = {};
  sections.forEach(({ questions }) => questions.forEach((q) => {
    if (byLabel[q.label] !== undefined) answers[q.id] = byLabel[q.label];
  }));
  return answers;
};

// Pièces souhaitées (formulaire de devis) : le client ajoute les pièces au besoin, avec la grandeur s'il la connaît
export const PIECES_SUGGEREES = ['Chambre', 'Salle de bain', 'Salle d\'eau', 'Cuisine', 'Salon', 'Salle à manger', 'Bureau',
  'Salle de lavage', 'Garde-manger', 'Rangement', 'Atelier', 'Salle mécanique', 'Garage', 'Mezzanine', 'Salle de jeux', 'Vestibule'];
export const ETAGES_PIECE = ['Sous-sol', 'Rez-de-chaussée', 'Étage', 'Mezzanine'];
export const piecesToList = (pieces) => (pieces || [])
  .filter(p => String(p.nom || '').trim())
  .map(p => ({ section: 'Vos pièces', question: String(p.nom).trim(),
    reponse: [p.etage, String(p.grandeur || '').trim() || 'grandeur à discuter'].filter(Boolean).join(' · ') }));


// À préciser partout où l'on parle de ce qui est inclus (devis, soumission, guides)
export const NOTE_CHAUFFAGE = "Le chauffage et la ventilation ne sont pas calculés : nous n'en choisissons ni le modèle ni la puissance. "
  + 'Vous les choisirez au moment de vos choix d\'appareils.';
