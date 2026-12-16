// Contenus par défaut, utilisés quand le serveur ne répond pas.
// (Les étapes « Comment ça marche ? » se modifient dans l'admin.)

export const approaches = [
  {
    id: 1,
    title: "Sur mesure",
    description: "Un plan fait pour votre terrain, votre façon de vivre et votre budget.",
    icon: "PenTool"
  },
  {
    id: 2,
    title: "100 % en ligne",
    description: "Partout au Québec, surtout par courriel.",
    icon: "Globe"
  },
  {
    id: 3,
    title: "Prêt pour le permis",
    description: "Selon le Code de construction du Québec et les règlements de votre ville.",
    icon: "ShieldCheck"
  }
];

export const processSteps = [
  {
    id: 1,
    title: "Demandez votre devis",
    description: "Remplissez le formulaire. Vous recevez tout de suite une confirmation par courriel.",
    icon: "MessageCircle"
  },
  {
    id: 2,
    title: "Recevez votre devis",
    description: "Votre devis par courriel dans les 24 heures ouvrables. Vous l'acceptez ou le refusez en ligne.",
    icon: "PenTool"
  },
  {
    id: 3,
    title: "Signez et lancez le projet",
    description: "Vous signez le contrat en ligne et payez le dépôt de 50 %.",
    icon: "FileText"
  },
  {
    id: 4,
    title: "Recevez vos plans",
    description: "Un plan préliminaire, vos modifications, puis vos plans finaux.",
    icon: "Star"
  }
];

export const faqItems = [
  {
    id: 1,
    question: "Offrez-vous des services à distance ?",
    answer: "Oui. La plupart des projets se font à distance, surtout par courriel, par téléphone si vous le souhaitez, et nous pouvons nous déplacer dans certains cas. Vous pouvez joindre vos photos, croquis et plans à votre demande de devis."
  },
  {
    id: 2,
    question: "Jusqu'à quelle taille de maison pouvez-vous dessiner ?",
    answer: "Pour une maison détachée (une seule famille), nous pouvons concevoir des plans pour une grandeur totale de planchers de moins de 6 458 pi² (600 m²), sur un rez-de-chaussée et 1 étage, plus 1 sous-sol, conformément à l'article 16.1 de la Loi sur les architectes du Québec."
  },
  {
    id: 3,
    question: "Vos plans respectent-ils le Code du bâtiment ?",
    answer: "Oui. Nos plans sont conçus selon le Code de construction du Québec, basé sur le Code national du bâtiment du Canada, et selon les règlements de votre municipalité, pour votre demande de permis."
  },
  {
    id: 4,
    question: "Que se passe-t-il si mon projet dépasse les limites légales ?",
    answer: "Nous vous le disons dès le départ. Un projet qui dépasse les seuils de la Loi sur les architectes, ou qui demande l'intervention d'un ingénieur, doit être confié à ces professionnels."
  }
];
