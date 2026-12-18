import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { 
  BarChart3, 
  Users, 
  FileText, 
  LogOut, 
  Home as HomeIcon,
  Settings,
  Image as ImageIcon,
  ShoppingCart,
  MessageSquare,
  Palette,
  Loader2,
  LayoutDashboard,
  DollarSign,
  Navigation,
  Mail,
  Menu,
  X,
  Check,
  CalendarDays,
  Calculator,
  Briefcase,
  Printer
} from 'lucide-react';
import ModeSombre from '../../components/ModeSombre';
import SERVICE_PAGES from '../../data/servicePages.json';
import { useToast } from '../../hooks/use-toast';
import { devisService, authService, handleApiError } from '../../services/api';

// Import des composants de gestion
import ProjectsManager from './ProjectsManager';
import KitsManager from './KitsManager';
import CMSSettings from './CMSSettings';
import ContentManager from './ContentManager';
import CategoriesManager from './CategoriesManager';
import TestimonialsManager from './TestimonialsManager';
import LegalPagesManager from './LegalPagesManager';
import KitOrdersManager from './KitOrdersManager';
import PlanOptionsManager from './PlanOptionsManager';
import CandidaturesManager from './CandidaturesManager';
import MessagesManager from './MessagesManager';
import PartenairesManager from './PartenairesManager';
import CalculateurMateriaux from './CalculateurMateriaux';
import DevisManager from './DevisManager';
import ChatbotNotesManager from './ChatbotNotesManager';
import EmailTextsManager from './EmailTextsManager';
import HomepageServicesManager from './HomepageServicesManager';
import CalculatorRatesManager from './CalculatorRatesManager';
import { marquerAppareilAdmin } from '../../lib/visits';
import TeamManager from './TeamManager';
import GraphiquesVisiteurs from './GraphiquesVisiteurs';
import GrillePrixManager from './GrillePrixManager';
import MonMotDePasse from './MonMotDePasse';
import AApprouverManager from './AApprouverManager';
import AgendaManager from './AgendaManager';
import BranchementsManager from './BranchementsManager';

const AdminPanel = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [user, setUser] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  // Sur téléphone, la liste des sections est repliée sous un bouton
  const [menuOuvert, setMenuOuvert] = useState(false);
  // Mode travail : seulement l'essentiel de tous les jours (clients, tableau de bord, rapports).
  // « Tout afficher » ouvre les réglages du site, les prix et l'équipe.
  const [modeTravail, setModeTravail] = useState(() => {
    try { return localStorage.getItem('abrisia_mode_admin') !== 'complet'; } catch { return true; }
  });
  const changerMode = (travail) => {
    setModeTravail(travail);
    try { localStorage.setItem('abrisia_mode_admin', travail ? 'travail' : 'complet'); } catch { /* navigation privée */ }
    if (travail && !menuVisible(true).some(i => i.id === activeTab || (i.sous || []).some(s => s.id === activeTab))) {
      setActiveTab('dashboard');
    }
  };
  useEffect(() => { setMenuOuvert(false); }, [activeTab]);
  // « Faire un calcul de matériaux » dans la fiche d'un client : ouvre le calculateur avec ce client
  useEffect(() => {
    const ouvrir = () => { setActiveTab('materiaux'); window.scrollTo(0, 0); };
    window.addEventListener('abrisia-ouvrir-calculateur', ouvrir);
    return () => window.removeEventListener('abrisia-ouvrir-calculateur', ouvrir);
  }, []);
  // Les demandes reçues arrivent par courriel (et dans Zoho) : ici, seulement des copies de sauvegarde

  useEffect(() => {
    // Vérifier l'authentification
    const isAuthenticated = localStorage.getItem('authToken');
    const adminUser = localStorage.getItem('adminUser');
    
    if (!isAuthenticated || !adminUser) {
      navigate('/admin');
      return;
    }
    
    const parsed = JSON.parse(adminUser);
    setUser(parsed);
    // Équipe (Claudia…) : commence sur son petit tableau de bord
    if (parsed.role === 'editor') {
      setActiveTab('tableau');
      setLoading(false);
      return;
    }
    loadStats();
  }, [navigate]);

  const loadStats = async () => {
    try {
      setLoading(true);
      const statsResponse = await devisService.getStats();
      setStats(statsResponse);
    } catch (error) {
      console.error('Erreur chargement stats:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await authService.logout();
      toast({
        title: "Déconnexion réussie",
        description: "À bientôt !",
      });
      navigate('/');
    } catch (error) {
      localStorage.removeItem('authToken');
      localStorage.removeItem('adminUser');
      navigate('/');
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-foret" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 admin-lisible">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-3 md:px-6 py-3 md:py-4 sticky top-0 z-40">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-4">
            <div className="w-10 h-10 bg-teal-800 rounded-full flex items-center justify-center">
              <HomeIcon className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold text-slate-800">ABRISIA PLAN</h1>
              <p className="text-sm text-slate-600">Panneau d'administration</p>
            </div>
          </div>
          
          <div className="flex flex-wrap items-center gap-2 md:gap-4">
            <Button 
              variant="outline" 
              onClick={() => navigate('/')}
              className="border-teal-300 text-teal-700 hover:bg-teal-50"
            >
              <HomeIcon className="w-4 h-4 mr-2" />
              Voir le site
            </Button>
            <span className="hidden md:inline text-slate-700">Bienvenue, {user.name}</span>
            <ModeSombre />
            <MonMotDePasse />
            <Button variant="outline" onClick={handleLogout} className="border-red-300 text-red-700 hover:bg-red-50">
              <LogOut className="w-4 h-4 mr-2" />
              Déconnexion
            </Button>
          </div>
        </div>
      </header>

      <div className="md:flex">
        {/* Bouton des sections (téléphone seulement) */}
        <div className="md:hidden bg-white border-b border-gray-200 px-3 py-2">
          <Button variant="outline" className="w-full justify-center" onClick={() => setMenuOuvert(!menuOuvert)}>
            {menuOuvert ? <X className="w-4 h-4 mr-2" /> : <Menu className="w-4 h-4 mr-2" />}
            {menuOuvert ? 'Fermer la liste' : 'Choisir une section'}
          </Button>
        </div>

        {/* Sidebar */}
        <aside className={`${menuOuvert ? 'block' : 'hidden'} md:block w-full md:w-64 md:shrink-0 bg-white border-b md:border-b-0 md:border-r border-gray-200 md:min-h-[calc(100vh-73px)] p-4`}>
          {user?.role === 'editor' ? (
          <nav className="space-y-1">
            <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Mon travail</p>
            {MENU_EQUIPE.map((item) => {
              const Icone = item.icone;
              const actif = activeTab === item.id;
              return (
                <Button key={item.id} variant={actif ? 'default' : 'ghost'}
                  className={`w-full justify-start ${actif ? 'bg-foret' : ''}`}
                  onClick={() => { setActiveTab(item.id); setMenuOuvert(false); }}>
                  <Icone className="w-4 h-4 mr-2" />
                  {item.label}
                </Button>
              );
            })}
            <p className="px-3 pt-3 text-xs text-gray-500">Les prix, la comptabilité et les réglages du site sont gérés par Noémie.</p>
          </nav>
          ) : (
          <nav className="space-y-1">
            <div className="flex rounded-full bg-stone-100 p-1 mb-3 text-sm" role="group" aria-label="Mode de l'admin">
              {[[true, 'Mode travail'], [false, 'Tout afficher']].map(([travail, nom]) => (
                <button key={nom} type="button" onClick={() => changerMode(travail)}
                  className={`flex-1 rounded-full px-3 py-1.5 ${modeTravail === travail ? 'bg-white shadow text-teal-800 font-semibold' : 'text-slate-600'}`}>
                  {nom}
                </button>
              ))}
            </div>
            {MENU_ADMIN.map(g => (modeTravail ? { ...g, items: g.items.filter(i => i.travail) } : g))
              .filter(g => g.items.length > 0).map((groupe, gi) => (
              <div key={groupe.titre || gi} className={gi > 0 ? 'pt-3' : ''}>
                {groupe.titre && (
                  <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">{groupe.titre}</p>
                )}
                {groupe.items.map((item) => {
                  const actif = item.sous ? item.sous.some(s => s.id === activeTab) : activeTab === item.id;
                  const Icone = item.icone;
                  return (
                    <Button
                      key={item.id}
                      variant={actif ? 'default' : 'ghost'}
                      className={`w-full justify-start ${actif ? 'bg-foret' : ''}`}
                      onClick={() => { setActiveTab(item.sous ? item.sous[0].id : item.id); setMenuOuvert(false); }}
                    >
                      <Icone className="w-4 h-4 mr-2" />
                      {item.label}
                    </Button>
                  );
                })}
              </div>
            ))}
          </nav>
          )}
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-3 md:p-6">
          {loading && activeTab === 'dashboard' ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 animate-spin text-foret" />
            </div>
          ) : (
            <>
              <SousOnglets activeTab={activeTab} onChange={setActiveTab} />
              {activeTab === 'dashboard' && (
                <DashboardTab onOpen={setActiveTab} />
              )}
              {activeTab === 'tableau' && <TableauEquipe onOpen={setActiveTab} />}
              {activeTab === 'reports' && (
                <ReportsTab />
              )}
              {activeTab === 'materiaux' && <CalculateurMateriaux />}
              
              {activeTab === 'projects' && (
                <ProjectsManager />
              )}
              
              {activeTab === 'categories' && (
                <CategoriesManager />
              )}
              
              {(activeTab === 'kits' || activeTab === 'kits-prix') && (
                <KitsManager />
              )}
              
              {activeTab === 'content' && (
                <ContentManager />
              )}
              
              {activeTab === 'cms' && (
                <CMSSettings />
              )}
              
              {activeTab === 'testimonials' && (
                <TestimonialsManager />
              )}
              
              {activeTab === 'legal' && (
                <LegalPagesManager />
              )}
              
              {activeTab === 'kit-orders' && (
                <KitOrdersManager />
              )}
              
              {activeTab === 'plan-options' && (
                <PlanOptionsManager />
              )}
              
              {activeTab === 'agenda' && (
                <AgendaManager />
              )}

              {activeTab === 'a-approuver' && (
                <AApprouverManager />
              )}

              {activeTab === 'grille-prix' && (
                <GrillePrixManager />
              )}

              {activeTab === 'calculator-rates' && (
                <CalculatorRatesManager />
              )}
              
              {activeTab === 'navigation' && (
                <NavigationManager />
              )}
              
              {activeTab === 'devis' && (
                <DevisManager />
              )}

              {activeTab === 'courriels' && (
                <EmailTextsManager />
              )}
              
              {activeTab === 'messages' && (
                <MessagesManager />
              )}
              
              {activeTab === 'partenaires' && <PartenairesManager onOpen={setActiveTab} />}

              {activeTab === 'branchements' && <BranchementsManager />}
              {activeTab === 'assistant' && (
                <ChatbotNotesManager />
              )}
              {activeTab === 'team' && user?.role !== 'editor' && (
                <TeamManager />
              )}
              
              {activeTab === 'candidatures' && (
                <CandidaturesManager />
              )}
              
              {activeTab === 'homepage-services' && (
                <HomepageServicesManager />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

// Menu de l'admin, en groupes. Les pages qui se ressemblent sont réunies en une seule entrée
// avec des onglets en haut (sous) : rien n'est enlevé, chaque page garde ses fonctions.
const MENU_ADMIN = [
  { titre: null, items: [
    { id: 'dashboard', label: 'Tableau de bord', icone: LayoutDashboard, travail: true },
    { id: 'a-approuver', label: '🤖 Mes robots (à approuver)', icone: Check, travail: true },
    { id: 'agenda', label: 'Agenda et rappels', icone: CalendarDays, travail: true },
  ] },
  { titre: 'Clients', items: [
    { id: 'devis', label: 'Demandes de devis', icone: FileText, travail: true },
    { id: 'kit-orders', label: 'Commandes Collection', icone: ShoppingCart, travail: true },
    { id: 'messages', label: 'Messages', icone: MessageSquare, travail: true },
    { id: 'partenaires', label: 'Espace Pro (partenaires)', icone: Briefcase, travail: true },
    { id: 'courriels', label: 'Courriels et modèles', icone: Mail, travail: true },
  ] },
  { titre: 'Apparence du site', items: [
    { id: 'groupe-pages', label: 'Pages du site', icone: Navigation, sous: [
      { id: 'navigation', label: 'Menu du site (pages affichées)' },
      { id: 'content', label: 'Textes des pages' },
      { id: 'legal', label: 'Pages légales' },
      { id: 'cms', label: 'Design et images' },
    ] },
    { id: 'groupe-accueil', label: "Page d'accueil", icone: HomeIcon, sous: [
      { id: 'categories', label: 'Catégories' },
      { id: 'homepage-services', label: 'Services' },
      { id: 'testimonials', label: 'Témoignages' },
    ] },
    { id: 'groupe-vitrine', label: 'Inspirations et Collection', icone: ImageIcon, sous: [
      { id: 'projects', label: 'Inspirations' },
      { id: 'kits', label: 'Collection ABRISIA' },
    ] },
  ] },
  { titre: 'Comptabilité', items: [
    { id: 'reports', label: 'Rapports et comptable', icone: BarChart3, travail: true },
    { id: 'materiaux', label: 'Calculateur de matériaux', icone: Calculator, travail: true },
    { id: 'groupe-prix', label: 'Prix et tarifs', icone: DollarSign, sous: [
      { id: 'plan-options', label: 'Prix du devis' },
      { id: 'grille-prix', label: 'Grille de prix (type × forfait)' },
      { id: 'calculator-rates', label: 'Tarif général et Espace Pro' },
      { id: 'kits-prix', label: 'Prix de la Collection' },
    ] },
  ] },
  { titre: 'Équipe et réglages', items: [
    { id: 'team', label: 'Équipe', icone: Users },
    { id: 'candidatures', label: 'Candidatures CV', icone: FileText },
    { id: 'assistant', label: 'Assistant du site', icone: Settings },
    { id: 'branchements', label: 'État des branchements', icone: Settings },
  ] },
];

// Onglets en haut de la page quand l'entrée du menu réunit plusieurs pages
// Menu de l'équipe (rôle « editor ») : le travail de tous les jours, sans prix ni réglages
const MENU_EQUIPE = [
  { id: 'tableau', label: 'Mon tableau de bord', icone: BarChart3 },
  { id: 'a-approuver', label: '🤖 Mes robots (à approuver)', icone: Check },
  { id: 'agenda', label: 'Agenda et rappels', icone: CalendarDays },
  { id: 'devis', label: 'Demandes de devis', icone: FileText },
  { id: 'messages', label: 'Messages', icone: MessageSquare },
  { id: 'partenaires', label: 'Espace Pro (partenaires)', icone: Briefcase },
  { id: 'materiaux', label: 'Calculateur de matériaux', icone: Calculator },
  { id: 'projects', label: 'Inspirations', icone: ImageIcon },
  { id: 'kits', label: 'Collection ABRISIA', icone: HomeIcon },
];

// Entrées du menu visibles selon le mode (travail = seulement celles marquées « travail »)
const menuVisible = (travail) => MENU_ADMIN.flatMap(g => g.items).filter(i => !travail || i.travail);

const SousOnglets = ({ activeTab, onChange }) => {
  const groupe = MENU_ADMIN.flatMap(g => g.items).find(i => i.sous && i.sous.some(s => s.id === activeTab));
  if (!groupe) return null;
  return (
    <div className="mb-6">
      <p className="text-sm text-slate-500 mb-2">{groupe.label}</p>
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        {groupe.sous.map(s => (
          <Button key={s.id} size="sm" variant={s.id === activeTab ? 'default' : 'outline'}
            className={s.id === activeTab ? 'bg-foret hover:bg-bois' : ''} onClick={() => onChange(s.id)}>
            {s.label}
          </Button>
        ))}
      </div>
    </div>
  );
};

// Composant Dashboard avec graphiques
const DASHBOARD_URL = process.env.REACT_APP_BACKEND_URL;

const authHeaders = () => ({ 'Authorization': `Bearer ${localStorage.getItem('authToken')}` });

// Petit tableau de bord de l'équipe (Claudia…) : le travail à faire et les visites, jamais d'argent
const TableauEquipe = ({ onOpen }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch(`${DASHBOARD_URL}/api/admin/tableau-equipe`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => (d.success ? setData(d) : setError(true)))
      .catch(() => setError(true));
  }, []);

  if (error) {
    return <p className="text-slate-500">Le tableau de bord n'a pas pu se charger. Le serveur se réveille peut-être : réessayez dans une minute.</p>;
  }
  if (!data) {
    return <div className="flex justify-center py-10"><Loader2 className="w-8 h-8 animate-spin text-foret" /></div>;
  }

  // Même style que le tableau de Noémie : chiffre en couleur et petite icône (jamais de bleu, jamais d'argent)
  const cases = [
    { titre: 'Demandes de devis à traiter', valeur: data.devis_a_traiter, detail: 'Nouvelles demandes', onglet: 'devis', Icone: FileText, couleur: 'text-amber-600' },
    { titre: 'Devis en cours', valeur: data.devis_en_cours, detail: 'Envoyés, à réviser, signés ou plan en cours', onglet: 'devis', Icone: FileText, couleur: 'text-teal-700' },
    { titre: 'Demandes de devis', valeur: data.devis_mois, detail: `En ${data.mois} · ${data.devis_total} au total`, onglet: 'devis', Icone: BarChart3, couleur: 'text-amber-600' },
    { titre: 'Visiteurs différents', valeur: data.visiteurs_mois, detail: `En ${data.mois} · ${data.visiteurs_jour} aujourd'hui`, Icone: Users, couleur: 'text-slate-700' },
    { titre: 'Messages', valeur: data.messages_a_traiter ?? 0, detail: `Pas encore prospects · ${data.messages_total ?? 0} au total`, onglet: 'messages', Icone: MessageSquare, couleur: 'text-amber-700' },
    { titre: 'À approuver', valeur: data.a_approuver, detail: 'Préparé par les robots', onglet: 'a-approuver', Icone: Check, couleur: 'text-green-700' },
    { titre: 'Rappels', valeur: data.rappels, detail: "Aujourd'hui et en retard", onglet: 'agenda', Icone: CalendarDays, couleur: 'text-rose-700' },
    { titre: 'Partenaires Pro actifs', valeur: data.partenaires_actifs, detail: `${data.pro_a_traiter} demande(s) Pro à traiter`, onglet: 'partenaires', Icone: Briefcase, couleur: 'text-teal-700' },
    { titre: 'Mes modèles vendus', valeur: data.mes_modeles_vendus ?? 0, detail: `${data.mes_modeles ?? 0} modèle(s) à mon nom dans la Collection`, onglet: 'kits', Icone: ShoppingCart, couleur: 'text-green-700' },
    { titre: 'Visites de mes modèles', valeur: data.mes_modeles_vues ?? 0, detail: 'Fois où mes modèles ont été vus sur le site', onglet: 'kits', Icone: Users, couleur: 'text-slate-700' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Mon tableau de bord</h2>
        <p className="text-gray-600 mt-1">{data.mois}</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cases.map(({ titre, valeur, detail, onglet, Icone, couleur }) => (
          <Card key={titre} className={`border-stone-200 ${onglet ? 'cursor-pointer hover:shadow-md transition-shadow' : ''}`}
            onClick={onglet ? () => onOpen(onglet) : undefined}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-600">{titre}</p>
                  <p className={`text-3xl font-bold ${couleur}`}>{valeur}</p>
                  <p className="text-xs text-slate-500 mt-1">{detail}</p>
                </div>
                <Icone className={`w-8 h-8 ${couleur}`} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <GraphiquesVisiteurs data={data} typesSeulement />
    </div>
  );
};

// Tableau de bord : seulement l'essentiel du mois. Les tests de la propriétaire ne sont pas comptés.
const PERIODES = { mois: 'Ce mois', annee: 'Cette année', tout: 'Depuis le début' };
const NOMS_MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
// Années offertes : depuis le lancement du site (2026) jusqu'à cette année
const ANNEES_CHOIX = (() => {
  const fin = new Date().getFullYear();
  return Array.from({ length: Math.max(1, fin - 2026 + 1) }, (_, i) => fin - i);
})();
const nomPeriode = (periode, data) => {
  if (periode === 'mois') return `${NOMS_MOIS[new Date().getMonth()]} ${new Date().getFullYear()}`;
  if (periode === 'annee') return `Année ${data.annee}`;
  if (periode === 'tout') return 'Depuis le début';
  return `${NOMS_MOIS[Number(periode.slice(5)) - 1]} ${periode.slice(0, 4)}`;
};

const DashboardTab = ({ onOpen }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [periode, setPeriode] = useState('mois');

  useEffect(() => {
    marquerAppareilAdmin();
    setError(false);
    fetch(`${DASHBOARD_URL}/api/admin/dashboard?periode=${periode}`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => (d.success ? setData(d) : setError(true)))
      .catch(() => setError(true));
  }, [periode]);

  if (error) {
    return <p className="text-slate-500">Le tableau de bord n'a pas pu se charger. Le serveur se réveille peut-être : réessayez dans une minute.</p>;
  }
  if (!data) {
    return <div className="flex justify-center py-10"><Loader2 className="w-8 h-8 animate-spin text-foret" /></div>;
  }

  const Tuile = ({ titre, valeur, detail, Icone, couleur, onClick }) => (
    <Card className={`border-stone-200 ${onClick ? 'cursor-pointer hover:shadow-md transition-shadow' : ''}`} onClick={onClick}>
      <CardContent className="p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-slate-600">{titre}</p>
            <p className={`text-3xl font-bold ${couleur}`}>{valeur}</p>
            {detail && <p className="text-xs text-slate-500 mt-1">{detail}</p>}
          </div>
          <Icone className={`w-8 h-8 ${couleur}`} />
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-6 zone-impression">
      {/* À l'impression, seul le tableau de bord sort (sans le menu de l'admin) */}
      <style>{`@media print {
        body * { visibility: hidden !important; }
        .zone-impression, .zone-impression * { visibility: visible !important; }
        .zone-impression { position: absolute; left: 0; top: 0; width: 100%; padding: 8mm; }
        .pas-imprimer { display: none !important; }
      }`}</style>
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Tableau de bord</h2>
        <div className="flex flex-wrap items-center gap-3 mt-2">
          <div className="inline-flex rounded-lg border border-stone-300 overflow-hidden pas-imprimer" role="group" aria-label="Période">
            {Object.entries(PERIODES).map(([cle, nom]) => (
              <button key={cle} type="button" onClick={() => setPeriode(cle)}
                className={`px-3 py-1.5 text-sm border-l first:border-l-0 border-stone-300 ${periode === cle ? 'bg-foret text-white' : 'bg-white text-stone-700 hover:bg-stone-100'}`}>
                {nom}
              </button>
            ))}
          </div>
          <div className={`flex items-center gap-2 rounded-lg border px-2 py-1 pas-imprimer ${/^\d{4}-\d{2}$/.test(periode) ? 'border-foret bg-stone-50' : 'border-stone-300 bg-white'}`}>
            <span className="text-sm text-stone-600">Mois :</span>
            <select aria-label="Mois" className="text-sm bg-transparent text-stone-800 focus:outline-none"
              value={/^\d{4}-\d{2}$/.test(periode) ? Number(periode.slice(5)) - 1 : new Date().getMonth()}
              onChange={(e) => {
                const an = /^\d{4}-\d{2}$/.test(periode) ? periode.slice(0, 4) : String(new Date().getFullYear());
                setPeriode(`${an}-${String(Number(e.target.value) + 1).padStart(2, '0')}`);
              }}>
              {NOMS_MOIS.map((nom, i) => <option key={nom} value={i}>{nom}</option>)}
            </select>
            <select aria-label="Année" className="text-sm bg-transparent text-stone-800 focus:outline-none"
              value={/^\d{4}-\d{2}$/.test(periode) ? periode.slice(0, 4) : String(new Date().getFullYear())}
              onChange={(e) => {
                const m = /^\d{4}-\d{2}$/.test(periode) ? periode.slice(5) : String(new Date().getMonth() + 1).padStart(2, '0');
                setPeriode(`${e.target.value}-${m}`);
              }}>
              {ANNEES_CHOIX.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <p className="text-stone-700 font-medium">{nomPeriode(periode, data)}</p>
          <Button type="button" size="sm" variant="outline" className="pas-imprimer" onClick={() => window.print()}>
            <Printer className="w-4 h-4 mr-1" /> Imprimer / PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Tuile titre="Demandes de devis" valeur={data.devis_periode ?? data.devis_mois} detail={`${data.devis_attente} en attente au total`}
          Icone={FileText} couleur="text-amber-600" onClick={() => onOpen('devis')} />
        <Tuile titre="Demandes Pro" valeur={data.pro_periode ?? data.pro_mois ?? 0} detail={`${data.pro_a_traiter ?? 0} à traiter au total`}
          Icone={Briefcase} couleur="text-teal-700" onClick={() => onOpen('partenaires')} />
        <Tuile titre="Commandes Collection" valeur={data.commandes_periode ?? data.commandes_mois} detail={`${data.commandes_annee} depuis janvier ${data.annee}`}
          Icone={ShoppingCart} couleur="text-teal-700" onClick={() => onOpen('kit-orders')} />
        <Tuile titre="Revenus Collection" valeur={`${Math.round(data.revenus_collection_periode ?? data.revenus_annee)} $`} detail="Commandes payées"
          Icone={DollarSign} couleur="text-green-700" />
        <Tuile titre="Revenus sur mesure" valeur={`${Math.round(data.revenus_sur_mesure ?? 0)} $`} detail="Dépôts et soldes reçus"
          Icone={DollarSign} couleur="text-green-700" onClick={() => onOpen('devis')} />
        <Tuile titre="Revenus Pro" valeur={`${Math.round(data.revenus_pro ?? 0)} $`} detail="Payés par les entrepreneurs"
          Icone={DollarSign} couleur="text-green-700" onClick={() => onOpen('partenaires')} />
        <Tuile titre="Visiteurs différents" valeur={data.visiteurs_periode ?? data.visiteurs_mois} detail={`${data.visiteurs_jour} aujourd'hui`}
          Icone={Users} couleur="text-slate-700" />
      </div>

      {data.devis_sans_reponse > 0 && (
        <Card className="border-red-300 bg-red-50 cursor-pointer" onClick={() => onOpen('devis')}>
          <CardContent className="p-4 text-red-800 font-medium">
            ⚠️ {data.devis_sans_reponse} demande{data.devis_sans_reponse > 1 ? 's' : ''} de devis sans réponse depuis plus de 24 h. Cliquez pour répondre.
          </CardContent>
        </Card>
      )}

      <GraphiquesVisiteurs data={data} />

      <p className="text-xs text-slate-500">
        Ne sont jamais comptés : vos propres visites et celles de l'équipe (l'appareil est reconnu dès la connexion), les robots (Google, Facebook…) et les copies de test du site,
        ni les devis et commandes faits avec vos courriels de test : {data.courriels_test.join(', ')}.
        Les visiteurs sont comptés depuis le 26 octobre 2026 ; leur provenance et les pages vues, depuis la mise en ligne de ces graphiques. Tout est anonyme : aucun nom ni adresse n'est gardé. Pour l'historique d'une année, voyez la section Rapports.
      </p>
    </div>
  );
};

// Rapports annuels en Excel (résumé par mois, liste des devis, liste des commandes)
const ReportsTab = () => {
  const [years, setYears] = useState([new Date().getFullYear()]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    fetch(`${DASHBOARD_URL}/api/admin/dashboard`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => { if (d.success && d.annees?.length) setYears(d.annees); })
      .catch(() => {});
  }, []);

  // Excel (.xlsx) ou CSV (s'ouvre partout, accents compris). On vérifie que c'est bien un fichier, pas une page d'erreur.
  const [question, setQuestion] = useState('');
  const [reponse, setReponse] = useState('');
  const demanderComptable = async () => {
    setBusy('question'); setReponse('');
    try {
      const res = await fetch(`${DASHBOARD_URL}/api/admin/comptable/demander`, {
        method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ question, annee: year }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || 'Erreur');
      setReponse(d.reponse);
    } catch (e) {
      setReponse("L'assistant n'a pas pu répondre. Réessayez dans une minute.");
    } finally {
      setBusy(false);
    }
  };

  const telecharger = async (format = 'xlsx') => {
    setBusy(format);
    try {
      const res = await fetch(`${DASHBOARD_URL}/api/admin/reports/${year}${format === 'csv' ? '/csv' : ''}`, { headers: authHeaders() });
      const type = res.headers.get('content-type') || '';
      if (!res.ok || type.includes('json') || type.includes('html')) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `Abrisia-rapport-${year}.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      toast({ title: "Erreur", description: "Le rapport n'a pas pu être créé. Réessayez dans une minute.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Rapports</h2>
        <p className="text-gray-600 mt-1">Téléchargez le rapport d'une année en Excel, pour vos totaux, vos impôts ou votre comptable.</p>
      </div>
      <Card className="border-teal-200 bg-teal-50">
        <CardContent className="p-6 space-y-2">
          <h3 className="font-semibold text-teal-900">🤖 Assistant comptable</h3>
          <p className="text-sm text-teal-900">
            Le 1er de chaque mois, il prépare votre résumé : l'argent à mettre de côté pour les impôts, les revenus,
            les dépenses, le profit, les factures impayées et l'alerte TPS/TVQ. Le résumé arrive dans votre Gmail.
          </p>
          <p className="text-xs text-teal-800">
            Pour qu'il fonctionne : Zoho Books au forfait gratuit et le compte bancaire d'entreprise branché à Zoho Books.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-6 space-y-3">
          <h3 className="font-semibold text-gray-900">💬 Écrire à l'assistant comptable</h3>
          <p className="text-sm text-slate-600">Il répond avec les vrais chiffres du site : paiements reçus, montants à recevoir, demandes, et si vos prix fonctionnent (soumissions acceptées ou refusées).</p>
          <textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={2}
            className="w-full rounded-md border border-input bg-white px-3 py-2 text-sm placeholder:text-slate-400"
            placeholder="Ex. : Combien j'ai gagné cette année ? Est-ce que mes prix sont trop bas ?" />
          <Button onClick={demanderComptable} disabled={!!busy || !question.trim()} className="bg-teal-700 hover:bg-teal-800">
            {busy === 'question' && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Demander
          </Button>
          {reponse && <div className="rounded-md bg-teal-50 border border-teal-200 p-3 text-sm text-teal-950 whitespace-pre-line">{reponse}</div>}
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-6 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Année</label>
              <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="border rounded-md px-3 py-2 bg-white">
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <Button onClick={() => telecharger('xlsx')} disabled={!!busy} className="bg-foret hover:bg-bois">
              {busy === 'xlsx' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FileText className="w-4 h-4 mr-2" />}
              Rapport Excel (.xlsx)
            </Button>
            <Button variant="outline" onClick={() => telecharger('csv')} disabled={!!busy}>
              {busy === 'csv' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FileText className="w-4 h-4 mr-2" />}
              Version CSV (s'ouvre partout)
            </Button>
          </div>
          <ul className="text-sm text-slate-600 list-disc pl-5 space-y-1">
            <li><strong>Résumé</strong> : devis, commandes, revenus payés et visiteurs, mois par mois.</li>
            <li><strong>Devis</strong> : chaque demande avec le client, les services choisis et le statut.</li>
            <li><strong>Commandes</strong> : chaque vente de la Collection avec les montants et les taxes.</li>
          </ul>
          <p className="text-xs text-slate-500">Si le fichier Excel s'affiche en signes bizarres, c'est qu'il s'est ouvert dans un éditeur de texte : ouvrez-le avec Excel, ou prenez la version CSV. Vos devis et commandes de test ne sont pas inclus. Pour un PDF, ouvrez le fichier dans Excel puis Fichier &gt; Enregistrer sous &gt; PDF.</p>
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminPanel;

// Composant de gestion du menu de navigation
const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

const NavigationManager = () => {
  const { toast } = useToast();
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // Pages de services masquées : retirées du bas de page, la page renvoie vers la demande de devis
  const [hiddenServices, setHiddenServices] = useState([]);
  // Pages masquées d'elles-mêmes : aucun de leurs types de construction dans la grille de prix
  const [autoHiddenServices, setAutoHiddenServices] = useState([]);

  useEffect(() => {
    fetch(`${BACKEND_URL}/api/admin/cms/service-pages`, { headers: { 'Authorization': `Bearer ${localStorage.getItem('authToken')}` } })
      .then(res => res.json())
      .then(data => { if (data.success) { setHiddenServices(data.hidden || []); setAutoHiddenServices(data.auto_hidden || []); } })
      .catch(() => {});
  }, []);

  const toggleServicePage = async (slug) => {
    const previous = hiddenServices;
    const next = previous.includes(slug) ? previous.filter(s => s !== slug) : [...previous, slug];
    setHiddenServices(next);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/cms/service-pages`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('authToken')}` },
        body: JSON.stringify({ hidden: next }),
      });
      const data = await res.json();
      if (!data.success) throw new Error();
      toast({ title: "Pages de services enregistrées", description: "Rechargez le site (Ctrl + F5) pour voir le changement" });
    } catch {
      setHiddenServices(previous);
      toast({ title: "Erreur", description: "Impossible de sauvegarder", variant: "destructive" });
    }
  };

  const allPages = [
    { name: 'Accueil', href: '/', locked: true },
    { name: 'Inspiration', href: '/inspiration' },
    { name: 'Collection', href: '/collection' },
    { name: 'Espace Pro', href: '/espace-pro' },
    { name: 'Demander un devis', href: '/devis' },
    { name: 'À propos', href: '/a-propos' },
    { name: 'Contact', href: '/contact' },
  ];

  useEffect(() => {
    loadNavigation();
  }, []);

  const loadNavigation = async () => {
    try {
      const token = localStorage.getItem('authToken');
      const res = await fetch(`${BACKEND_URL}/api/admin/cms/navigation`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.pages) {
        // L'accueil reste toujours visible
        setPages(data.pages.map(p => ({ ...p, locked: p.href === '/' })));
      } else {
        setPages(allPages.map((p, i) => ({ ...p, visible: true, order: i })));
      }
    } catch {
      setPages(allPages.map((p, i) => ({ ...p, visible: true, order: i })));
    } finally {
      setLoading(false);
    }
  };

  // Chaque clic (Visible/Masqué, monter, descendre) est enregistré tout de suite.
  const togglePage = (href) => {
    const newPages = pages.map(p =>
      p.href === href && !p.locked ? { ...p, visible: !p.visible } : p
    );
    setPages(newPages);
    saveNavigation(newPages);
  };

  const moveUp = (index) => {
    if (index <= 0) return;
    const newPages = pages.map(p => ({ ...p }));
    [newPages[index - 1], newPages[index]] = [newPages[index], newPages[index - 1]];
    newPages.forEach((p, i) => p.order = i);
    setPages(newPages);
    saveNavigation(newPages);
  };

  const moveDown = (index) => {
    if (index >= pages.length - 1) return;
    const newPages = pages.map(p => ({ ...p }));
    [newPages[index], newPages[index + 1]] = [newPages[index + 1], newPages[index]];
    newPages.forEach((p, i) => p.order = i);
    setPages(newPages);
    saveNavigation(newPages);
  };

  const saveNavigation = async (pagesToSave = pages) => {
    try {
      setSaving(true);
      const token = localStorage.getItem('authToken');
      const res = await fetch(`${BACKEND_URL}/api/admin/cms/navigation`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}` 
        },
        body: JSON.stringify({ pages: pagesToSave.map(({ locked, ...p }) => p) })
      });
      const data = await res.json();
      if (!data.success) throw new Error();
      toast({ title: "Menu enregistré", description: "Rechargez le site (Ctrl + F5) pour voir le changement" });
    } catch {
      toast({ title: "Erreur", description: "Impossible de sauvegarder", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-10"><Loader2 className="w-8 h-8 animate-spin text-foret" /></div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Menu du site</h2>
        <p className="text-gray-600 mt-1">Choisissez quelles pages apparaissent dans le menu de navigation</p>
      </div>

      <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" data-testid="rappel-redeploiement">
        <strong>Important :</strong> une page masquée perd tous ses boutons et liens sur le site, tout de suite.
        Mais pour que Google la retire (ou la retrouve quand vous la rendez visible), il faut <strong>redéployer le site
        sur Vercel</strong> après votre changement : Vercel › projet du site › Deployments › « Redeploy ».
      </div>

      <Card>
        <CardContent className="p-6 space-y-3">
          {pages.map((page, index) => (
            <div key={page.href} className="flex items-center justify-between p-3 rounded-lg border border-gray-200 bg-white">
              <div className="flex items-center space-x-4">
                <div className="flex flex-col space-y-1">
                  <button onClick={() => moveUp(index)} className="text-gray-400 hover:text-gray-700 text-xs" disabled={index === 0}>▲</button>
                  <button onClick={() => moveDown(index)} className="text-gray-400 hover:text-gray-700 text-xs" disabled={index === pages.length - 1}>▼</button>
                </div>
                <div>
                  <span className="font-medium text-gray-900">{page.name}</span>
                  <span className="text-sm text-gray-500 ml-2">{page.href}</span>
                </div>
              </div>
              <div className="flex items-center space-x-2">
                {page.locked ? (
                  <Badge className="bg-gray-100 text-gray-600">Toujours visible</Badge>
                ) : (
                  <Button
                    variant={page.visible ? "default" : "outline"}
                    size="sm"
                    onClick={() => togglePage(page.href)}
                    className={page.visible ? "bg-foret hover:bg-bois" : "text-gray-500"}
                    data-testid={`toggle-${page.href.replace('/', '')}`}
                  >
                    {page.visible ? 'Visible' : 'Masqué'}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Button 
        onClick={() => saveNavigation()}
        disabled={saving}
        className="bg-foret hover:bg-bois"
        data-testid="save-navigation-button"
      >
        {saving ? <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Sauvegarde...</> : 'Sauvegarder le menu'}
      </Button>

      <div className="pt-4">
        <h3 className="text-xl font-bold text-gray-900">Pages de services</h3>
        <p className="text-gray-600 mt-1">
          Un service masqué disparaît de la liste « Nos plans » en bas du site et des suggestions des autres pages.
          Si quelqu'un ouvre son adresse, il arrive sur la demande de devis. Une page se masque aussi d'elle-même
          quand sa sorte de construction n'est plus dans votre grille de prix.
        </p>
      </div>
      <Card>
        <CardContent className="p-6 space-y-3">
          {SERVICE_PAGES.map((p) => {
            const visible = !hiddenServices.includes(p.slug);
            const auto = autoHiddenServices.includes(p.slug);
            return (
              <div key={p.slug} className="flex items-center justify-between p-3 rounded-lg border border-gray-200 bg-white">
                <div>
                  <span className="font-medium text-gray-900">{p.h1}</span>
                  <span className="text-sm text-gray-500 ml-2">/{p.slug}</span>
                </div>
                {auto ? (
                  <Badge className="bg-gray-100 text-gray-600">Masquée : pas dans la grille de prix</Badge>
                ) : (
                <Button
                  variant={visible ? "default" : "outline"}
                  size="sm"
                  onClick={() => toggleServicePage(p.slug)}
                  className={visible ? "bg-foret hover:bg-bois" : "text-gray-500"}
                  data-testid={`toggle-service-${p.slug}`}
                >
                  {visible ? 'Visible' : 'Masqué'}
                </Button>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
};
