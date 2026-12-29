import React from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Mail, Phone, Users } from 'lucide-react';
import SERVICE_PAGES from '../data/servicePages.json';

// Noms courts pour le bas de page (les pages gardent leur titre complet pour Google)
const NOMS_COURTS = {
  'plan-de-maison': 'Maisons et chalets',
  'plan-de-mini-maison': 'Mini-maisons',
  'plan-mini-maison-dans-la-cour': 'Mini-maison dans la cour',
  'plan-de-plex': 'Duplex, triplex et maisons collées',
  'plan-de-garage': 'Garages et remises',
};
import useSiteSettings from '../hooks/useSiteSettings';
import useMenu from '../hooks/useMenu';
import useHiddenServicePages from '../hooks/useHiddenServicePages';
import useHiddenPages from '../hooks/useHiddenPages';
import useTextesSite from '../hooks/useTextesSite';

// Page Facebook d'Abrisia (modifiable dans l'admin : Design et images › Page Facebook)
const FACEBOOK_ABRISIA = 'https://www.facebook.com/profile.php?id=61595755656587';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Menu affiché pendant que le serveur se réveille : le même que dans l'admin (Menu du site)
const defaultFooterNav = [
  { name: 'Accueil', href: '/' },
  { name: 'Inspiration', href: '/inspiration' },
  { name: 'Collection', href: '/collection' },
  { name: 'Demander un devis', href: '/devis' },
  { name: 'Contact', href: '/contact' }
];

const Footer = () => {
  const site = useSiteSettings();
  // Une page masquée dans l'admin n'a aucun lien dans le bas de page
  const pagesCachees = useHiddenPages();
  const visible = (href) => !pagesCachees.includes(href);
  const navigation = useMenu(defaultFooterNav).filter((item) => visible(item.href));
  const { hidden: pagesMasquees } = useHiddenServicePages();
  const liensFixes = [
    { href: '/faq', name: 'Questions fréquentes' },
    { href: '/plans-maison-saguenay-lac-saint-jean', name: 'Plans au Saguenay–Lac-Saint-Jean' },
    { href: '/carrieres', name: 'Carrières' },
  ].filter((l) => visible(l.href));

  // Vrais liens (<a href>) : Google peut les suivre pour découvrir les pages
  const textes = useTextesSite();
  const scrollTop = () => setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 100);

  return (
    <>
    {/* Bande dorée juste au-dessus du bas de page (texte modifiable dans l'admin) */}
    {textes.site_bande_bas && (
      <div className="bg-[#B08D57] text-white text-center font-semibold px-4 py-3 text-[15px] sm:text-base" data-testid="bande-doree-bas">
        {textes.site_bande_bas}
      </div>
    )}
    <footer className="bg-slate-800 text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="space-y-4">
            <div className="flex items-center space-x-3">
              {/* Fond foncé : la version blanche du logo, sans rond autour */}
              <div className="w-16 h-16 flex-shrink-0">
                <img 
                  src="/logos/logo-blanc.png"
                  alt="Logo Abrisia" 
                  className="w-full h-full object-contain"
                />
              </div>
              <span className="text-2xl md:text-xl lg:text-2xl font-bold leading-tight">ABRISIA<br className="hidden md:inline lg:hidden" /> PLAN</span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              {textes.site_pied_texte}
            </p>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-teal-400">Navigation</h3>
            <ul className="space-y-2 text-slate-300" data-testid="footer-navigation">
              {navigation.map((item) => (
                <li key={item.href}>
                  <Link to={item.href} onClick={scrollTop} className="hover:text-teal-400 transition-colors">
                    {item.name}
                  </Link>
                </li>
              ))}
              {liensFixes.filter((l) => !navigation.some((item) => item.href === l.href)).map((l) => (
                <li key={l.href}>
                  <Link to={l.href} onClick={scrollTop} className="hover:text-teal-400 transition-colors">
                    {l.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-teal-400">Nos plans</h3>
            <ul className="space-y-2 text-slate-300">
              {SERVICE_PAGES.filter((p) => !pagesMasquees.includes(p.slug)).map((p) => (
                <li key={p.slug}>
                  <Link to={`/${p.slug}`} onClick={scrollTop} className="hover:text-teal-400 transition-colors">
                    {NOMS_COURTS[p.slug] || p.h1}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-teal-400">Contact</h3>
            <div className="space-y-3 text-slate-300">
              <div className="flex items-center space-x-3">
                <MapPin className="w-5 h-5 text-teal-400 flex-shrink-0" />
                <span>{site.contact_address || 'Saguenay–Lac-Saint-Jean, Québec'}</span>
              </div>
              <div className="flex items-center space-x-3">
                <Mail className="w-5 h-5 text-teal-400 flex-shrink-0" />
                <a href={`mailto:${site.contact_email || 'contact@abrisia-plan.ca'}`} className="hover:text-teal-400 transition-colors">
                  {site.contact_email || 'contact@abrisia-plan.ca'}
                </a>
              </div>
              <div className="flex items-center space-x-3">
                <svg aria-hidden="true" className="w-5 h-5 text-teal-400 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path></svg>
                <a href={site.facebook_url || FACEBOOK_ABRISIA} target="_blank" rel="noopener noreferrer" className="hover:text-teal-400 transition-colors">
                  Facebook : Abrisia Plan
                </a>
              </div>
              {site.contact_phone && (
                <div className="flex items-center space-x-3">
                  <Phone className="w-5 h-5 text-teal-400 flex-shrink-0" />
                  <a href={`tel:${site.contact_phone}`} className="hover:text-teal-400 transition-colors">{site.contact_phone}</a>
                </div>
              )}
            </div>
            {visible('/rendez-vous') && (
            <Link to="/rendez-vous" onClick={scrollTop} className="inline-flex items-center gap-2 bg-teal-700 hover:bg-teal-600 text-white font-semibold rounded-full px-5 py-2.5 transition-colors" data-testid="footer-rdv">
              Prendre rendez-vous
            </Link>
            )}
          </div>
        </div>

        <div className="border-t border-slate-700 mt-8 pt-8 pb-16 md:pb-0">
          <div className="flex flex-col items-center text-center space-y-4">
            <div>
              <p className="text-slate-400">&copy; {new Date().getFullYear()} Abrisia Plan. Tous droits réservés.</p>
            </div>
            <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-slate-400">
              <Link to="/mentions-legales" onClick={scrollTop} className="hover:text-teal-400 transition-colors">
                Mentions légales
              </Link>
              <Link to="/politique-confidentialite" onClick={scrollTop} className="hover:text-teal-400 transition-colors">
                Politique de confidentialité
              </Link>
              <Link to="/conditions-de-vente" onClick={scrollTop} className="hover:text-teal-400 transition-colors">
                Conditions de vente
              </Link>
              <Link 
                to="/admin"
                rel="nofollow"
                className="hover:text-teal-400 transition-colors font-medium flex items-center gap-1"
                data-testid="footer-team-link"
              >
                <Users className="w-3.5 h-3.5" />
                Espace équipe
              </Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
    </>
  );
};

export default Footer;
