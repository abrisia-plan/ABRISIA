import React from 'react';
import { Phone, MapPin, Video } from 'lucide-react';
import SEO from '../components/SEO';
import useSiteSettings from '../hooks/useSiteSettings';

// Agenda de réservation Google « ABRISIA RENDEZ-VOUS », affiché directement dans la page :
// le client choisit son moment sans quitter le site. Un autre lien peut être inscrit dans l'admin (Paramètres du site).
const AGENDA = 'https://calendar.google.com/calendar/appointments/schedules/AcZssZ3wMJEFYtU2b-6jD-FZaVEbt-ayM8ydn8LU5v8M0ALOUq_zxzv5nRFAnUKWH1erzKvieEWEDdvV?gv=true';

const RendezVous = () => {
  const site = useSiteSettings();
  const lien = String(site.rdv_lien_appel || '').startsWith('https://calendar.google.com/') ? site.rdv_lien_appel : AGENDA;
  const choix = [
    { icone: Phone, titre: 'Par téléphone', texte: 'Partout au Québec et au Canada, en français' },
    { icone: Video, titre: 'En vidéo', texte: 'Partout au Québec et au Canada, en français' },
    { icone: MapPin, titre: 'En personne', texte: 'Saguenay–Lac-Saint-Jean seulement' },
  ];

  return (
    <div className="min-h-screen pt-28 pb-16 bg-stone-50">
      <SEO title="Prendre rendez-vous" description="Réservez un appel ou une rencontre avec Abrisia Plan pour parler de votre projet de plans." path="/rendez-vous" noindex />
      <div className="max-w-5xl mx-auto px-4">
        <div className="text-center mb-8">
          <h1 className="text-4xl md:text-5xl font-bold text-slate-800 mb-4">Prendre rendez-vous</h1>
          <p className="text-lg text-slate-600">Choisissez le moment qui vous convient pour parler de votre projet. Vous recevrez une confirmation par courriel.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-8">
          {choix.map(({ icone: Icone, titre, texte }) => (
            <div key={titre} className="flex items-center gap-3 bg-white rounded-xl border border-stone-200 p-4">
              <div className="w-10 h-10 bg-teal-50 rounded-full flex items-center justify-center flex-shrink-0"><Icone className="w-5 h-5 text-teal-700" /></div>
              <div><p className="font-semibold text-slate-800">{titre}</p><p className="text-sm text-slate-500">{texte}</p></div>
            </div>
          ))}
        </div>
        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden" data-testid="rdv-agenda">
          <iframe src={lien} title="Agenda de réservation Abrisia" className="w-full border-0" style={{ height: 720 }} loading="lazy" />
        </div>
        <p className="text-center text-sm text-slate-500 mt-4">
          L'agenda ne s'affiche pas ? <a href={lien} target="_blank" rel="noopener noreferrer" className="text-teal-700 underline">Ouvrez-le dans une nouvelle fenêtre</a>.
        </p>
      </div>
    </div>
  );
};

export default RendezVous;
