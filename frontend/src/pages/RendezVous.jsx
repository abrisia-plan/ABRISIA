import React from 'react';
import { Link } from 'react-router-dom';
import { Phone, MapPin, ArrowRight } from 'lucide-react';
import SEO from '../components/SEO';
import useSiteSettings from '../hooks/useSiteSettings';

// Page « Prendre rendez-vous » : deux choix, chacun mène vers sa page de réservation
// Google Agenda (liens collés dans l'admin, Paramètres du site). Sans lien : l'agenda ABRISIA RENDEZ-VOUS.
// Page de réservation Google Agenda « ABRISIA RENDEZ-VOUS » (utilisée tant qu'aucun lien n'est inscrit dans l'admin)
const LIEN_AGENDA = 'https://calendar.app.google/8QRdB79Z44KFrh3v6';

const RendezVous = () => {
  const site = useSiteSettings();
  const choix = [
    {
      titre: 'Abrisia en appel',
      texte: 'Un appel d\'une heure, par téléphone ou en vidéo, pour parler de votre projet. Partout au Québec.',
      icone: Phone,
      lien: site.rdv_lien_appel || LIEN_AGENDA,
      testid: 'rdv-appel',
    },
    {
      titre: 'Abrisia en personne',
      texte: 'Une rencontre d\'une heure chez vous ou sur votre terrain. Seulement au Saguenay–Lac-Saint-Jean.',
      icone: MapPin,
      lien: site.rdv_lien_personne || LIEN_AGENDA,
      testid: 'rdv-personne',
    },
  ];

  return (
    <div className="min-h-screen pt-28 pb-16 bg-stone-50">
      <SEO title="Prendre rendez-vous" description="Réservez un appel ou une rencontre avec Abrisia Plan pour parler de votre projet de plans." path="/rendez-vous" />
      <div className="max-w-4xl mx-auto px-4">
        <div className="text-center mb-10">
          <h1 className="text-4xl md:text-5xl font-bold text-slate-800 mb-4">Prendre rendez-vous</h1>
          <p className="text-lg text-slate-600">Choisissez comment vous préférez nous parler, puis le moment qui vous convient.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {choix.map(({ titre, texte, icone: Icone, lien, testid }) => {
            const contenu = (
              <>
                <div className="w-14 h-14 bg-teal-50 rounded-full flex items-center justify-center mb-4">
                  <Icone className="w-7 h-7 text-teal-700" />
                </div>
                <h2 className="text-2xl font-bold text-slate-800 mb-2">{titre}</h2>
                <p className="text-slate-600 mb-6 flex-1">{texte}</p>
                <span className="inline-flex items-center gap-2 bg-teal-700 group-hover:bg-teal-800 text-white font-semibold rounded-full px-5 py-2.5 transition-colors">
                  Choisir mon moment <ArrowRight className="w-4 h-4" />
                </span>
              </>
            );
            const classe = 'group flex flex-col items-start bg-white rounded-2xl border border-stone-200 shadow-sm hover:shadow-lg hover:border-teal-300 p-8 transition-all';
            return lien ? (
              <a key={titre} href={lien} target="_blank" rel="noopener noreferrer" className={classe} data-testid={testid}>{contenu}</a>
            ) : (
              <Link key={titre} to="/contact" className={classe} data-testid={testid}>{contenu}</Link>
            );
          })}
        </div>
        <p className="text-center text-sm text-slate-500 mt-8">Vous recevrez une confirmation par courriel, avec un rappel avant le rendez-vous.</p>
      </div>
    </div>
  );
};

export default RendezVous;
