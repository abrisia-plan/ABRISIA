import React, { useRef, useState } from 'react';
import { Phone, MapPin, Video } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import SEO from '../components/SEO';
import useSiteSettings from '../hooks/useSiteSettings';
import useTextesSite from '../hooks/useTextesSite';

// Agenda de réservation Google « ABRISIA RENDEZ-VOUS », affiché directement dans la page :
// le client choisit son moment sans quitter le site. Un autre lien peut être inscrit dans l'admin (Paramètres du site).
const AGENDA = 'https://calendar.google.com/calendar/appointments/schedules/AcZssZ3wMJEFYtU2b-6jD-FZaVEbt-ayM8ydn8LU5v8M0ALOUq_zxzv5nRFAnUKWH1erzKvieEWEDdvV?gv=true';

const RendezVous = () => {
  const site = useSiteSettings();
  const lien = String(site.rdv_lien_appel || '').startsWith('https://calendar.google.com/') ? site.rdv_lien_appel : AGENDA;
  const choix = [
    { icone: Phone, titre: 'Par téléphone', mot: 'téléphone', texte: 'Partout au Québec, en français' },
    { icone: Video, titre: 'En vidéo', mot: 'vidéo', texte: 'Partout au Québec, en français' },
    { icone: MapPin, titre: 'En personne', mot: 'en personne, avec l\'adresse du terrain ou de la maison', texte: 'Saguenay–Lac-Saint-Jean seulement' },
  ];
  // Un clic sur une façon de se rencontrer : elle est marquée, et la page descend à l'agenda
  const [choisi, setChoisi] = useState(null);
  // Particulier ou entrepreneur : même agenda ; l'entrepreneur l'indique dans la réservation
  const [searchParams] = useSearchParams();
  // Arrivée juste après une demande de devis : merci, puis l'agenda tout de suite
  const merci = searchParams.get('merci') === '1';
  const textes = useTextesSite();
  const [entrepreneur, setEntrepreneur] = useState(searchParams.get('pour') === 'entrepreneur');
  const aEcrire = [choisi?.mot, entrepreneur ? 'entrepreneur, avec le nom de votre entreprise' : null].filter(Boolean).join(' ; ');
  const agendaRef = useRef(null);
  const choisir = (c) => {
    setChoisi(c);
    setTimeout(() => agendaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  return (
    <div className="min-h-screen pt-28 pb-16 bg-stone-50">
      <SEO title="Prendre rendez-vous" description="Réservez un appel ou une rencontre avec Abrisia Plan pour parler de votre projet de plans." path="/rendez-vous" noindex />
      <div className="max-w-5xl mx-auto px-4">
        <div className="text-center mb-8">
          <h1 className="text-4xl md:text-5xl font-bold text-slate-800 mb-4" data-testid="rdv-titre">{merci ? textes.site_merci_titre : 'Prendre rendez-vous'}</h1>
          <p className="text-lg text-slate-600">{merci ? textes.site_merci_texte : 'Choisissez le moment qui vous convient pour parler de votre projet. Vous recevrez une confirmation par courriel.'}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 mb-5" role="group" aria-label="Vous êtes">
          <span className="text-sm text-slate-600 mr-1">Vous êtes :</span>
          {[['Un particulier', false], ['Un entrepreneur ou un professionnel', true]].map(([texte, valeur]) => (
            <button key={texte} type="button" onClick={() => setEntrepreneur(valeur)} aria-pressed={entrepreneur === valeur}
              data-testid={valeur ? 'rdv-entrepreneur' : 'rdv-particulier'}
              className={`text-sm rounded-full border px-4 py-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-800 ${
                entrepreneur === valeur ? 'bg-slate-800 border-slate-800 text-white' : 'bg-white border-stone-300 text-slate-700 hover:border-slate-500'}`}>
              {texte}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-8">
          {choix.map((c) => {
            const { icone: Icone, titre, texte } = c;
            const actif = choisi?.titre === titre;
            return (
              <button key={titre} type="button" onClick={() => choisir(c)} aria-pressed={actif}
                data-testid={`rdv-choix-${c.mot.split(',')[0].replace(/\s+/g, '-')}`}
                className={`flex items-center gap-3 text-left rounded-xl border p-4 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-800 ${
                  actif ? 'bg-stone-100 border-slate-800 border-2' : 'bg-white border-stone-200 hover:border-slate-400'}`}>
                <div className="w-10 h-10 bg-teal-50 rounded-full flex items-center justify-center flex-shrink-0"><Icone className="w-5 h-5 text-teal-700" /></div>
                <div><p className="font-semibold text-slate-800">{titre}</p><p className="text-sm text-slate-500">{texte}</p></div>
              </button>
            );
          })}
        </div>
        <div ref={agendaRef} className="scroll-mt-24">
          {aEcrire && (
            <p className="mb-3 text-sm text-slate-700 border-l-2 border-slate-800 pl-3" data-testid="rdv-consigne">
              <span className="font-semibold text-slate-800">{[choisi?.titre, entrepreneur ? 'Entrepreneur' : null].filter(Boolean).join(', ')} :</span>{' '}
              choisissez votre moment ci-dessous, puis écrivez « {aEcrire} » dans la case « Appel ou visite en personne ? ».
            </p>
          )}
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
