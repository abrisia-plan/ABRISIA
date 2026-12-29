import React from 'react';

// Textes des plans de meubles dans la Collection. Un modèle est un meuble quand sa catégorie contient « meuble ».
// Si la catégorie contient aussi « bois franc », on parle des planches et des tenons, pas des trous à percer.
export const estMeuble = (modele) => /meuble/i.test(modele?.typeModele || '');
const enBoisFranc = (modele) => /bois franc/i.test(modele?.typeModele || '');

export const MeublesEntete = () => (
  <div className="mb-6 max-w-3xl" data-testid="meubles-entete">
    <h2 className="text-2xl md:text-3xl font-bold text-slate-800 mb-2">Le meuble que vous voulez, fait pour chez vous</h2>
    <p className="text-slate-600 leading-relaxed">
      Procurez-vous le plan, puis construisez le meuble vous-même ou confiez-le à l'ébéniste de votre choix.
    </p>
    <p className="text-sm text-slate-500 mt-2">Vous achetez le plan, pas le meuble.</p>
  </div>
);

export const MeubleConstruire = ({ modele }) => (
  <div data-testid="meuble-construire">
    <div className="grid md:grid-cols-2 gap-4">
      <div className="border border-stone-200 rounded-lg p-4">
        <h4 className="font-semibold mb-1">Vous aimez bricoler ?</h4>
        <p className="text-sm text-gray-600">
          {enBoisFranc(modele)
            ? 'Le plan comprend la liste de coupe, le bois à acheter, les assemblages, la quincaillerie et les étapes de montage.'
            : 'Le plan comprend la liste de coupe, les trous à percer, la quincaillerie et les étapes de montage.'}
        </p>
      </div>
      <div className="border border-stone-200 rounded-lg p-4">
        <h4 className="font-semibold mb-1">Vous préférez le faire construire ?</h4>
        <p className="text-sm text-gray-600">Remettez le plan à votre ébéniste : les mesures et les assemblages sont déjà dedans.</p>
      </div>
    </div>
    <p className="text-sm text-gray-600 mt-3">Pas tout à fait la bonne grandeur ? Demandez-nous de l'adapter à votre espace.</p>
  </div>
);
