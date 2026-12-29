import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X, Users } from 'lucide-react';
import { Button } from './ui/button';
import useSiteSettings from '../hooks/useSiteSettings';
import useMenu from '../hooks/useMenu';
import useHiddenPages from '../hooks/useHiddenPages';
import ThemeBouton from './ThemeBouton';
import { enregistrerVisite, enregistrerPage } from '../lib/visits';
import useTextesSite from '../hooks/useTextesSite';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Menu affiché pendant que le serveur se réveille : le même que dans l'admin (Menu du site)
const defaultNav = [
  { name: 'Accueil', href: '/' },
  { name: 'Inspiration', href: '/inspiration' },
  { name: 'Collection', href: '/collection' },
  { name: 'Demander un devis', href: '/devis' },
  { name: 'Espace Pro', href: '/espace-pro' },
  { name: 'Contact', href: '/contact' }
];

// Bande dorée au-dessus du menu : ses phrases (admin, une par ligne) changent toutes seules
export const BandeDoree = ({ phrases }) => {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (phrases.length < 2) return undefined;
    const minuterie = setInterval(() => setI(n => (n + 1) % phrases.length), 7000);
    return () => clearInterval(minuterie);
  }, [phrases.length]);
  if (!phrases.length) return null;
  return (
    <div className="h-9 bg-[#B08D57] text-white flex items-center justify-center px-3" data-testid="bande-doree">
      <p key={i % phrases.length} className="text-[13px] sm:text-[15px] font-semibold truncate animate-in fade-in duration-700">
        {phrases[i % phrases.length]}
      </p>
    </div>
  );
};

const Header = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const textes = useTextesSite();
  const phrases = String(textes.site_bandes_haut || '').split('\n').map(p => p.trim()).filter(Boolean);
  // Une page masquée dans l'admin n'apparaît jamais dans le menu (ordi et téléphone)
  const pagesMasquees = useHiddenPages();
  const navigation = useMenu(defaultNav).filter((item) => !pagesMasquees.includes(item.href));
  const location = useLocation();

  // Chaque changement de page est compté (anonyme)
  useEffect(() => {
    enregistrerPage(location.pathname);
  }, [location.pathname]);
  const site = useSiteSettings();

  useEffect(() => {
    enregistrerVisite(window.location.pathname);
  }, []);

  const isActive = (path) => location.pathname === path;

  // Ligne verte : seulement en haut de la page, au-dessus de la photo d'accueil ; elle ne suit pas quand on défile
  const [enHaut, setEnHaut] = useState(true);
  useEffect(() => {
    const surDefilement = () => setEnHaut(window.scrollY < 8);
    surDefilement();
    window.addEventListener('scroll', surDefilement, { passive: true });
    return () => window.removeEventListener('scroll', surDefilement);
  }, []);

  return (
    <>
    <header className="fixed top-0 left-0 right-0 z-50 bg-stone-50/95 backdrop-blur-sm border-b border-stone-200/50 shadow-sm pb-1">
      <BandeDoree phrases={phrases} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center py-2 lg:py-1">
          <Link to="/" className="flex items-center space-x-3 group">
            <div className="w-[4.5rem] h-[4.5rem] lg:w-20 lg:h-20 rounded-full overflow-hidden flex-shrink-0 bg-white">
              <img 
                src={site.logo_url || "/logo-abrisia.jpg"} 
                alt="Logo Abrisia" 
                className="w-full h-full object-contain"
              />
            </div>
            <span className="text-3xl font-bold text-slate-800 group-hover:text-teal-700 transition-colors">
              ABRISIA
            </span>
          </Link>

          <nav className="hidden lg:flex items-center space-x-8" data-testid="desktop-nav">
            {navigation.map((item) => (
              <Link
                key={item.name}
                to={item.href}
                className={`text-lg font-medium transition-colors hover:text-teal-700 ${
                  isActive(item.href) 
                    ? 'text-teal-700 border-b-2 border-teal-700 pb-1' 
                    : 'text-slate-700'
                }`}
              >
                {item.name}
              </Link>
            ))}
            <ThemeBouton />
            <Link
              to="/admin"
              className="flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-teal-700 transition-colors border border-slate-300 hover:border-teal-400 rounded-full px-3 py-1.5"
              data-testid="team-space-link"
            >
              <Users className="w-3.5 h-3.5" />
              Espace équipe
            </Link>
          </nav>

          <div className="lg:hidden flex items-center gap-2">
            <ThemeBouton />
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="text-slate-700"
              data-testid="mobile-menu-button"
            >
              {isMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </Button>
          </div>
        </div>

        {isMenuOpen && (
          <div className="lg:hidden py-4 border-t border-teal-100/20">
            <nav className="flex flex-col space-y-3" data-testid="mobile-nav">
              {navigation.map((item) => (
                <Link
                  key={item.name}
                  to={item.href}
                  className={`text-lg font-medium transition-colors hover:text-teal-700 py-2 ${
                    isActive(item.href) ? 'text-teal-700' : 'text-slate-700'
                  }`}
                  onClick={() => setIsMenuOpen(false)}
                >
                  {item.name}
                </Link>
              ))}
              <Link
                to="/admin"
                className="flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-teal-700 py-2 border-t border-slate-200 pt-3 mt-1"
                onClick={() => setIsMenuOpen(false)}
              >
                <Users className="w-4 h-4" />
                Espace équipe
              </Link>
            </nav>
          </div>
        )}
      </div>
      {/* Elle déborde de 2 px : elle couvre la bordure pâle du menu, à tous les niveaux de zoom */}
      <div className={`absolute inset-x-0 -bottom-0.5 h-1.5 bg-[#10635c] transition-opacity duration-200 ${enHaut ? 'opacity-100' : 'opacity-0'}`} aria-hidden="true" data-testid="ligne-verte" />
    </header>
    {/* Même hauteur que la bande dorée : les pages gardent leur espace sous le menu */}
    {phrases.length > 0 && <div className="h-9" aria-hidden="true" />}
    </>
  );
};

export default Header;
