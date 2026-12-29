import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Checkbox } from '../components/ui/checkbox';
import { Send, CheckCircle, Loader2, Calculator, Paperclip, X } from 'lucide-react';
import { useToast } from '../hooks/use-toast';
import SEO from '../components/SEO';
import useHiddenPages from '../hooks/useHiddenPages';
import useTextesSite, { offreActive } from '../hooks/useTextesSite';
import { devisService, handleApiError } from '../services/api';
import QuestionFields from '../components/QuestionFields';
import { NOTE_CHAUFFAGE, QUESTIONNAIRE, QUESTIONS_PROJET, answersToList, sectionDuType, PIECES_SUGGEREES, ETAGES_PIECE, piecesToList } from '../data/questionnaire';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Valeurs par défaut; les vraies limites viennent du serveur (/api/devis/limites)
// Choix du formulaire : modifiables dans l'admin (Formulaire devis). Ces listes servent
// seulement si le serveur ne répond pas.
// 2 à 4 logements (duplex, triplex, quadruplex, jumelés) : limite plus petite que pour une maison
const estMultilogement = (type) => /plex|logement|jumel|rangée/i.test(String(type || ''));

const DEFAULT_FORM_OPTIONS = {
  plan_types: [
    { label: 'Plans techniques détaillés', description: 'Dimensions précises, détails construction, matériaux spécifiés' },
    { label: 'Représentation visuelle/esthétique', description: 'Images 3D, croquis, visualisation de votre maison de rêve' },
    { label: 'Les deux (technique + visuel)', description: 'Plans de construction ET visualisations' },
  ],
  contact_methods: [
    { label: 'Par téléphone', description: 'Un appel pour discuter de votre projet' },
    { label: 'Par courriel', description: 'Une réponse écrite avec les documents utiles' },
    { label: 'Par texto', description: 'Un message texte à votre numéro de téléphone' },
    { label: 'Peu importe', description: 'Nous choisirons le moyen le plus pratique' },
  ],
  types_projet: ['Maison', 'Chalet', 'Mini-maison', 'Mini-maison dans la cour', 'Duplex, triplex ou quadruplex',
    'Garage'].map((label) => ({ label })),
  fondations: ['Sous-sol', 'Sous-sol aménagé', 'Rez-de-jardin', 'Dalle sur sol', 'Vide sanitaire', 'Pieux', 'À discuter'].map((label) => ({ label })),
  architectural_styles: [
    'Moderne/Contemporain', 'Traditionnel québécois', 'Rustique/Chalet',
    'Minimaliste', 'Industriel', 'Scandinave', 'Autre (à préciser)',
  ].map((label) => ({ label })),
};

const DEFAULT_LIMITS = { max_total_mb: 18, max_files: 10 };
const formatSize = (bytes) => bytes < 1024 * 1024
  ? `${Math.max(1, Math.round(bytes / 1024))} Ko`
  : `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
const ACCEPTED_FILES = '.jpg,.jpeg,.png,.gif,.webp,.heic,.heif,.bmp,.tif,.tiff,.pdf,.dwg,.dxf,.skp,.rvt,.ifc,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt,.rtf,.zip';


// Estimation affichée : une fourchette (le prix final vient dans le devis)
// Le rez-de-chaussée ne compte pas comme un étage
const etagesTexte = (e) => ({ '1': 'Rez-de-chaussée', '1.25': 'Rez-de-chaussée avec mezzanine', '1.5': 'Rez-de-chaussée et demi-étage', '2': 'Rez-de-chaussée et 1 étage' }[String(e)] || `${e} étages`);
// La fourchette part du prix de la grille (déjà au moins le minimum du forfait) et monte de 15 % : jamais sous le prix calculé
const fourchette = (n) => `${Math.round(n).toLocaleString('fr-CA')} $ à ${Math.round(n * 1.15).toLocaleString('fr-CA')} $`;

const Devis = () => {
  const pagesMasquees = useHiddenPages();
  const { toast } = useToast();
  const navigate = useNavigate();
  // Textes modifiables dans l'admin (page « Courriels », onglet « Site »)
  const textes = useTextesSite();
  const [searchParams] = useSearchParams();
  const [planOptions, setPlanOptions] = useState([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [formData, setFormData] = useState({
    prenom: '',
    nom: '',
    email: '',
    telephone: '',
    adresseProjet: '',
    projectType: '',
    plansChoisis: [],
    notes: '',
    representationType: '',
    contactPreference: '',
    styles: []
  });

  const [answers, setAnswers] = useState({});
  const setAnswer = (id, value) => setAnswers(prev => ({ ...prev, [id]: value }));
  // Pièces souhaitées, ajoutées au besoin
  const [pieces, setPieces] = useState([]);
  const setPiece = (i, champ, v) => setPieces(prev => prev.map((p, j) => (j === i ? { ...p, [champ]: v } : p)));

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [limits, setLimits] = useState(DEFAULT_LIMITS);
  const MAX_TOTAL_MB = limits.max_total_mb;
  const MAX_FILES = limits.max_files;

  useEffect(() => {
    fetch(`${BACKEND_URL}/api/devis/limites`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (data?.max_total_mb) setLimits(data); })
      .catch(() => {});
  }, []);

  // Choix du formulaire (types de plans, moyens de contact, styles) venant de l'admin
  const [formOptions, setFormOptions] = useState(DEFAULT_FORM_OPTIONS);
  useEffect(() => {
    fetch(`${BACKEND_URL}/api/content/form-options`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!data?.success || !data.data) return;
        setFormOptions(prev => {
          const next = { ...prev };
          for (const key of Object.keys(prev)) {
            const list = (data.data[key] || []).filter(o => o.label && o.is_active !== false);
            if (list.length) next[key] = list;
          }
          return next;
        });
      })
      .catch(() => {});
  }, []);

  // Fondation, besoins particuliers et croquis : les choix de fondation viennent de l'admin
  const questionsProjet = QUESTIONS_PROJET.map(sec => ({ ...sec, questions: sec.questions.map(q => (
    q.id === 'fondation' ? { ...q, options: formOptions.fondations.map(o => o.label) } : q)) }));

  // Contenu dynamique de la page (titre, sous-titre)
  const [pageTexts, setPageTexts] = useState({
    title: 'Demander un devis',
    subtitle: 'Parlez-nous de votre idée'
  });

  // Charger les textes de la page depuis l'API
  useEffect(() => {
    const loadPageContent = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/api/content/pages/devis`);
        const data = await res.json();
        if (data.success && data.content) {
          setPageTexts(prev => ({
            title: data.content.title?.value || prev.title,
            subtitle: data.content.subtitle?.value || prev.subtitle
          }));
        }
      } catch (err) {
        console.error('Erreur chargement textes page:', err);
      }
    };
    loadPageContent();
  }, []);

  // Calculateur de prix préliminaire
  const [calcWidth, setCalcWidth] = useState('');
  const [calcDepth, setCalcDepth] = useState('');
  const [calcFloors, setCalcFloors] = useState('1');
  const [baseRate, setBaseRate] = useState(3.50);
  // Grille de prix (type de construction × forfait), réglée dans l'admin
  const [grille, setGrille] = useState(null);
  const [calcType, setCalcType] = useState('');
  const [calcForfait, setCalcForfait] = useState('');
  // « À la carte » : seulement des plans techniques, sans forfait
  const [alaCarte, setAlaCarte] = useState(false);
  const calcUnit = 'pi'; // Abrisia dessine en pieds ; l'équivalent en mètres est affiché sous le résultat

  useEffect(() => {
    fetch(`${process.env.REACT_APP_BACKEND_URL}/api/grille-prix`)
      .then(r => r.json())
      .then(d => { if (d.success && d.data?.configuree) setGrille(d.data); })
      .catch(() => {});
  }, []);

  // Charger le tarif de base depuis l'API (moyenne des tarifs configurés)
  useEffect(() => {
    const loadRates = async () => {
      try {
        const res = await fetch(`${process.env.REACT_APP_BACKEND_URL}/api/calculator-rates`);
        const data = await res.json();
        if (data.success && data.data) {
          const nonZero = data.data.filter(r => r.rate > 0);
          if (nonZero.length > 0) {
            const avg = nonZero.reduce((sum, r) => sum + r.rate, 0) / nonZero.length;
            setBaseRate(Math.round(avg * 100) / 100);
          }
        }
      } catch {
        // Fallback
        setBaseRate(3.50);
      }
    };
    loadRates();
  }, []);

  // Fondation avec sous-sol : supplément « Avec sous-sol » de la grille, comme dans les soumissions
  const calcSousSol = /sous-sol/i.test(answers.fondation || '');

  const calcEstimate = useMemo(() => {
    const w = parseFloat(calcWidth) || 0;
    const d = parseFloat(calcDepth) || 0;
    if (alaCarte) return null; // à la carte : seulement le prix des plans choisis
    const f = parseFloat(calcFloors) || 1; // 1, 1,5 (étage et demi), 2 ou 3
    // Toujours calculé en pieds carrés ; 1 m² = 10,7639 pi²
    const surface = w * d * f * (calcUnit === 'm' ? 10.7639 : 1);
    if (surface === 0) return null;
    const ligne = grille && grille.types.find(t => t.type === calcType);
    // Surface maximum du type (ex. mini-maison dans la cour) : le prix ne monte pas plus haut
    const surfaceMax = ligne && Number(ligne.surface_max) > 0 ? Number(ligne.surface_max) : 0;
    const tropGrand = surfaceMax > 0 && surface > surfaceMax;
    const surfacePrix = tropGrand ? surfaceMax : surface;
    if (ligne && calcForfait) {
      // Grille : prix du type et du forfait, supplément selon les étages, minimum du forfait
      const rate = Number(ligne.tarifs[calcForfait]) || 0;
      const supplement = (f > 1 ? Number(grille.etages[f < 2 ? String(f) : String(Math.min(f, 3))]) || 0 : 0)
        + (calcSousSol ? Number(grille.etages.sous_sol) || 0 : 0);
      const minimum = Number(grille.minimums[calcForfait]) || 0;
      // Pieds carrés × prix au pi² du type de construction, supplément d'étages, puis le minimum et le maximum
      const base = 0;
      const maximum = Number((grille.maximums || {})[calcForfait]) || 0; // 0 = pas de maximum
      let price = Math.max(minimum, Math.round(base + surfacePrix * rate * (1 + supplement / 100)));
      if (maximum > 0) price = Math.min(price, maximum);
      return { surface: Math.round(surface), price, rate, supplement, minimum, tropGrand, surfaceMax };
    }
    // Prix minimum d'un projet complet : les petits projets demandent autant de travail
    // (optimisation de l'espace, mobilier, mécanique du bâtiment).
    const price = Math.max(1000, Math.round(surface * baseRate));
    return { surface: Math.round(surface), price, rate: baseRate, supplement: 0, minimum: 1000 };
  }, [calcWidth, calcDepth, calcFloors, baseRate, grille, calcType, calcForfait, calcUnit, alaCarte, calcSousSol]);

  useEffect(() => {
    // Pré-sélectionner la catégorie depuis l'URL ?service=Mini-maison
    const serviceFromUrl = searchParams.get('service');
    if (serviceFromUrl) {
      setFormData(prev => ({ ...prev, notes: `Service demandé: ${serviceFromUrl}` }));
    }
  }, [searchParams]);

  useEffect(() => {
    const loadPlanOptions = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/api/plan-options`);
        const data = await res.json();
        if (data.success && data.data?.length > 0) {
          setPlanOptions(data.data);
        }
      } catch (err) {
        console.error("Erreur silencieuse:", err);
      } finally {
        setLoadingOptions(false);
      }
    };
    loadPlanOptions();
  }, []);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  // Les forfaits (« Forfait : Plan complet »…) : un seul à la fois, lié au choix du calculateur
  const ORDRE_FORFAITS = ['permis', 'complet', 'sur_mesure'];
  const sansAccents = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const cleForfait = (plan) => {
    const n = sansAccents(plan.name);
    if (!n.startsWith('forfait') && plan.category !== 'forfaits') return null;
    if (n.includes('sur mesure')) return 'sur_mesure';
    if (n.includes('complet')) return 'complet';
    if (n.includes('permis')) return 'permis';
    return null;
  };
  const forfaitsListe = planOptions.filter(p => cleForfait(p));
  const forfaitChoisi = calcForfait || (forfaitsListe.find(p => formData.plansChoisis.includes(p.id)) ? cleForfait(forfaitsListe.find(p => formData.plansChoisis.includes(p.id))) : '');
  // Ce qu'inclut le forfait choisi (un forfait plus complet inclut les précédents)
  const texteInclus = sansAccents(forfaitsListe
    .filter(p => ORDRE_FORFAITS.indexOf(cleForfait(p)) <= ORDRE_FORFAITS.indexOf(forfaitChoisi) && forfaitChoisi)
    .map(p => p.description).join(' '));
  const MOTS_VIDES = ['plan', 'plans', 'indicatif', 'indicative', 'pour', 'votre', 'avec', 'inclut', 'complet', 'detaille', 'detailles'];
  const dejaInclus = (plan) => {
    // Un service (ébénisterie, meubles sur mesure, calculs…) est toujours à part : jamais « inclus »
    if (!forfaitChoisi || cleForfait(plan) || plan.category === 'services' || plan.category === 'projets') return false;
    const mots = (sansAccents(plan.name).match(/[a-z]+/g) || []).filter(m => m.length >= 5 && !MOTS_VIDES.includes(m));
    return mots.some(m => texteInclus.includes(m.slice(0, 7)));
  };
  const prixNombre = (prix) => {
    const m = String(prix || '').replace(/\s/g, '').match(/(\d+)\$?/);
    return m ? parseInt(m[1], 10) : 0;
  };

  // Le forfait du calculateur coche le même forfait dans la liste (et décoche les autres)
  useEffect(() => {
    if (!forfaitsListe.length) return;
    setFormData(prev => {
      const sans = prev.plansChoisis.filter(id => !forfaitsListe.some(f => f.id === id));
      const cible = forfaitsListe.find(f => cleForfait(f) === calcForfait);
      return { ...prev, plansChoisis: cible ? [...sans, cible.id] : sans };
    });
  }, [calcForfait, planOptions.length]);

  const handlePlanChange = (planId, checked) => {
    const plan = planOptions.find(p => p.id === planId);
    const cle = plan && cleForfait(plan);
    if (cle) {
      // Cocher un forfait dans la liste change aussi le forfait du calculateur
      if (checked) setAlaCarte(false);
      setCalcForfait(checked ? cle : '');
      if (!grille) {
        setFormData(prev => {
          const sans = prev.plansChoisis.filter(id => !forfaitsListe.some(f => f.id === id));
          return { ...prev, plansChoisis: checked ? [...sans, planId] : sans };
        });
      }
      return;
    }
    setFormData(prev => ({
      ...prev,
      plansChoisis: checked 
        ? [...prev.plansChoisis, planId]
        : prev.plansChoisis.filter(p => p !== planId)
    }));
  };

  // Total estimé : forfait (calculateur) + options cochées qui ne sont pas déjà incluses
  const optionsComptees = planOptions.filter(p => formData.plansChoisis.includes(p.id) && p.category !== 'projets' && !cleForfait(p) && !dejaInclus(p));
  const totalOptions = optionsComptees.reduce((t, p) => t + prixNombre(p.price), 0);
  const optionsSurDevis = optionsComptees.filter(p => !prixNombre(p.price));

  const handleFilesChange = (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = ''; // permet de rechoisir le même fichier
    const maxBytes = MAX_TOTAL_MB * 1024 * 1024;
    const accepted = [...files];
    const refused = [];
    let total = files.reduce((sum, f) => sum + f.size, 0);
    picked.forEach(f => {
      if (accepted.length < MAX_FILES && total + f.size <= maxBytes) {
        accepted.push(f);
        total += f.size;
      } else {
        refused.push(f.name);
      }
    });
    setFileError(refused.length
      ? `Non ajouté (maximum ${MAX_FILES} fichiers et ${MAX_TOTAL_MB} Mo au total) : ${refused.join(', ')}. Vous pourrez nous envoyer ces fichiers par courriel après votre demande.`
      : '');
    setFiles(accepted);
  };

  const removeFile = (index) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
    setFileError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      // Envoyer vers l'API réelle
      // Tout ce que le client a choisi est envoyé, y compris le calculateur
      const payload = {
        ...formData,
        plansChoisisNoms: planOptions
          .filter(p => formData.plansChoisis.includes(p.id))
          .map(p => p.price ? `${p.name} (${p.price})` : p.name),
        // Dimensions toujours envoyées en pieds (converties si le client a écrit en mètres)
        calcWidth: calcWidth ? Math.round(parseFloat(calcWidth) * (calcUnit === 'm' ? 3.28084 : 1) * 10) / 10 : null,
        calcDepth: calcDepth ? Math.round(parseFloat(calcDepth) * (calcUnit === 'm' ? 3.28084 : 1) * 10) / 10 : null,
        calcType: calcEstimate && calcType ? calcType : null,
        calcForfait: calcEstimate && calcForfait ? calcForfait : null,
        calcFloors: calcEstimate ? calcFloors : null,
        calcSousSol: calcEstimate ? calcSousSol : null,
        calcSurface: calcEstimate ? calcEstimate.surface : null,
        calcEstimate: calcEstimate ? calcEstimate.price : null,
        // La fourchette exacte affichée au client : reprise telle quelle dans le courriel 1
        estimationAffichee: (calcEstimate && forfaitChoisi) || totalOptions > 0
          ? fourchette(((calcEstimate && forfaitChoisi && !alaCarte) ? calcEstimate.price : 0) + totalOptions) : null,
        questionnaire: [...answersToList(questionsProjet, answers), ...piecesToList(pieces), ...answersToList(QUESTIONNAIRE, answers)],
      };
      const response = files.length
        ? await devisService.submitWithFiles(payload, files)
        : await devisService.submit(payload);
      
      if (response.success) {
        // Le client choisit son rendez-vous tout de suite (agenda Google), au lieu d'attendre un appel
        if (!pagesMasquees.includes('/rendez-vous')) {
          navigate('/rendez-vous?merci=1');
          window.scrollTo({ top: 0 });
          return;
        }
        toast({
          title: "Demande envoyée !",
          description: response.message || "Une confirmation vous a été envoyée par courriel.",
        });
        
        // Reset form
        setFormData({
          prenom: '', nom: '', email: '', telephone: '', adresseProjet: '', projectType: '', plansChoisis: [], notes: '',
          representationType: '', contactPreference: '', styles: []
        });
        setAnswers({});
        setPieces([]);
        setFiles([]);
        setFileError('');
      } else {
        throw new Error(response.message || 'Erreur lors de l\'envoi');
      }
      
    } catch (error) {
      const errorMessage = handleApiError(error);
      toast({
        title: "Erreur",
        description: errorMessage,
        variant: "destructive"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const calculateTotal = () => {
    const calcPrice = calcEstimate ? calcEstimate.price : 0;
    return { total: calcPrice, hasCustomPricing: false };
  };

  return (
    <div className="min-h-screen pt-20 bg-gradient-to-b from-amber-50 to-stone-50">
      <SEO 
        title="Demander un devis"
        description="Demandez un devis pour vos plans. Plans de maison, chalet, mini-maison ou garage au Québec."
        path="/devis"
      />
      {/* Hero Section */}
      <section className="py-16 bg-gradient-to-r from-teal-800 to-teal-900 text-white">
        <div className="max-w-4xl mx-auto text-center px-4 sm:px-6 lg:px-8">
          <h1 className="text-4xl md:text-6xl font-bold mb-6">
            {pageTexts.title}
          </h1>
          <p className="text-xl text-teal-100 leading-relaxed" data-testid="devis-confiance">
            {textes.site_devis_confiance || pageTexts.subtitle}
          </p>
          {textes.site_devis_rdv && (
            <p className="text-lg text-teal-100 mt-3">
              {pagesMasquees.includes('/rendez-vous') ? textes.site_devis_rdv : (
                <Link to="/rendez-vous" className="underline underline-offset-4 hover:text-white">{textes.site_devis_rdv}</Link>
              )}
            </p>
          )}
        </div>
      </section>

      {/* Form Section */}
      <section className="py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <Card className="shadow-xl border-stone-200 bg-white">
            <CardHeader className="bg-white border-b border-stone-200">
              <CardTitle className="text-2xl text-slate-800 text-center">
                Tableau de demande de devis
              </CardTitle>
            </CardHeader>
            <CardContent className="p-8">
              <form onSubmit={handleSubmit} className="space-y-8">
                
                {/* Vos coordonnées */}
                <div className="space-y-6">
                  <h3 className="text-xl font-semibold text-slate-800 border-b border-stone-200 pb-2">
                    Vos coordonnées
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <Label htmlFor="prenom" className="text-slate-700 font-medium">Prénom *</Label>
                      <Input
                        id="prenom"
                        name="prenom"
                        value={formData.prenom}
                        onChange={handleInputChange}
                        required
                        className="border-stone-300 focus:border-teal-500"
                        placeholder="Votre prénom"
                        data-testid="devis-prenom"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="nom" className="text-slate-700 font-medium">Nom *</Label>
                      <Input
                        id="nom"
                        name="nom"
                        value={formData.nom}
                        onChange={handleInputChange}
                        required
                        className="border-stone-300 focus:border-teal-500"
                        placeholder="Votre nom de famille"
                        data-testid="devis-nom"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <Label htmlFor="email" className="text-slate-700 font-medium">Courriel *</Label>
                      <Input
                        id="email"
                        name="email"
                        type="email"
                        value={formData.email}
                        onChange={handleInputChange}
                        required
                        className="border-stone-300 focus:border-teal-500"
                        placeholder="votre@email.com"
                        data-testid="devis-email"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="telephone" className="text-slate-700 font-medium">Téléphone (optionnel)</Label>
                      <Input
                        id="telephone"
                        name="telephone"
                        type="tel"
                        value={formData.telephone}
                        onChange={handleInputChange}
                        className="border-stone-300 focus:border-teal-500"
                        placeholder="(418) 555-1234"
                        data-testid="devis-telephone"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <Label htmlFor="adresseProjet" className="text-slate-700 font-medium">Adresse du projet</Label>
                      <Input id="adresseProjet" name="adresseProjet" value={formData.adresseProjet} onChange={handleInputChange}
                        className="border-stone-300 focus:border-teal-500" placeholder="Numéro, rue, ville (sert aussi pour la facture)" data-testid="devis-adresse" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="contactPreference" className="text-slate-700 font-medium">Moyen de communication préféré</Label>
                      <select id="contactPreference" name="contactPreference" value={formData.contactPreference} onChange={handleInputChange}
                        className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm h-10" data-testid="devis-contact-pref">
                        <option value="">Choisir…</option>
                        {formOptions.contact_methods.map((opt) => <option key={opt.label} value={opt.label}>{opt.label}</option>)}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Plans désirés - Cases à cocher */}
                <div className="space-y-4">
                  <h3 className="text-xl font-semibold text-slate-800 border-b border-stone-200 pb-2">
                    Cochez les services qui vous intéressent
                  </h3>

                  {/* Calculateur de prix préliminaire */}
                  <div className="bg-gradient-to-r from-teal-50 to-emerald-50 border border-teal-200 rounded-xl p-5 space-y-4" data-testid="price-calculator">
                    <h4 className="font-semibold text-slate-800 flex items-center gap-2">
                      <Calculator className="w-5 h-5 text-teal-700" />
                      1. Votre projet
                    </h4>
                    <p className="text-sm text-slate-600">Le type, les dimensions et les étages de votre construction. Vous choisirez votre forfait juste en dessous.</p>

                    {grille && (
                      <div className="grid grid-cols-1 gap-3">
                        <div>
                          <Label className="text-sm">Type de construction</Label>
                          <select value={calcType} onChange={(e) => setCalcType(e.target.value)}
                            className="mt-1 w-full rounded-md border border-input bg-white px-3 py-2 text-sm" data-testid="calc-type">
                            <option value="">Choisir…</option>
                            {/* Seulement les types de la grille de prix de l'admin : chacun a son prix */}
                            {grille.types.map(t => <option key={t.type} value={t.type}>{t.type}</option>)}
                            <option value="Autre">Autre (précisez plus bas)</option>
                          </select>
                        </div>
                      </div>
                    )}



                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <Label className="text-sm">Largeur (pi)</Label>
                        <Input
                          type="number"
                          min="1"
                          value={calcWidth}
                          onChange={(e) => setCalcWidth(e.target.value)}
                          placeholder="Ex: 30"
                          className="mt-1"
                          data-testid="calc-width"
                        />
                      </div>
                      <div>
                        <Label className="text-sm">Profondeur (pi)</Label>
                        <Input
                          type="number"
                          min="1"
                          value={calcDepth}
                          onChange={(e) => setCalcDepth(e.target.value)}
                          placeholder="Ex: 40"
                          className="mt-1"
                          data-testid="calc-depth"
                        />
                      </div>
                      <div>
                        <Label className="text-sm">Étages</Label>
                        <select
                          value={calcFloors}
                          onChange={(e) => setCalcFloors(e.target.value)}
                          className="mt-1 w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
                          data-testid="calc-floors"
                        >
                          <option value="1">Rez-de-chaussée</option>
                          <option value="1.25">Rez-de-chaussée avec mezzanine</option>
                          <option value="1.5">Rez-de-chaussée et demi-étage</option>
                          <option value="2">Rez-de-chaussée et 1 étage</option>
                        </select>
                      </div>
                    </div>


                    {calcEstimate && (
                      <div className="bg-white rounded-lg p-4 border border-teal-200 flex items-center justify-between" data-testid="calc-result">
                        <div className="text-sm text-slate-600">
                          <p>Surface totale : <strong>{calcEstimate.surface.toLocaleString('fr-CA')} pi²</strong></p>
                          <p className="text-xs text-slate-500">
                            En mètres : {(parseFloat(calcWidth) * 0.3048).toLocaleString('fr-CA', { maximumFractionDigits: 1 })} m × {(parseFloat(calcDepth) * 0.3048).toLocaleString('fr-CA', { maximumFractionDigits: 1 })} m
                            {' '}· {Math.round(calcEstimate.surface / 10.7639).toLocaleString('fr-CA')} m² au total
                          </p>
                          {calcEstimate.tropGrand && <p className="text-amber-700 font-medium">⚠ Un projet « {calcType} » fait au plus {calcEstimate.surfaceMax.toLocaleString('fr-CA')} pi² : vérifiez vos dimensions.</p>}
                          {grille && !calcType && <p className="text-amber-700">Choisissez le type de construction pour un prix plus juste.</p>}
                        </div>

                      </div>
                    )}


                  </div>
                  {/* Votre forfait : un seul, lié au calculateur ; ce qui est inclus se déroule */}
                  {forfaitsListe.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="text-sm font-semibold uppercase tracking-wide text-teal-800 border-b border-stone-200 pb-1 mt-4">2. Votre forfait (choisissez-en un)</h4>
                      {offreActive(textes) && (
                        <div className="rounded-lg border-2 border-[#B08D57] bg-[#FBF6EC] p-4" data-testid="devis-offre">
                          <p className="font-semibold text-teal-900">{textes.site_offre_titre}</p>
                          {textes.offre_places_restantes !== null && textes.offre_places_restantes !== undefined && (
                            <p className="text-sm text-slate-700 mt-1">Places restantes : {textes.offre_places_restantes} sur {textes.site_offre_places}</p>
                          )}
                        </div>
                      )}
                      {forfaitsListe.map((plan) => {
                        const choisi = cleForfait(plan) === forfaitChoisi;
                        // Le délai du forfait, écrit dans sa description (admin) : « Environ 3 semaines. »
                        const delai = (String(plan.description || '').match(/environ[^.;]*/i) || [''])[0];
                        return (
                          <label key={plan.id} className={`rounded-lg border p-4 flex items-center justify-between gap-3 cursor-pointer ${choisi ? 'border-teal-600 bg-teal-50' : 'border-stone-300'}`}>
                            <span className="flex items-center gap-3">
                              <input type="radio" name="forfait-liste" checked={choisi} aria-label={plan.name}
                                onChange={() => handlePlanChange(plan.id, true)} className="w-4 h-4 accent-teal-700" />
                              <span>
                                <span className="font-medium text-slate-800">{plan.name.replace(/^forfait\s*:\s*/i, '')}</span>
                                {delai && <span className="text-sm text-slate-600"> · {delai.charAt(0).toUpperCase() + delai.slice(1)}</span>}
                                {cleForfait(plan) === 'sur_mesure' && textes.site_sur_mesure_phrase && (
                                  <span className="block text-sm text-teal-800 mt-0.5">{textes.site_sur_mesure_phrase}</span>
                                )}
                              </span>
                            </span>
                            {choisi && <span className="text-sm text-teal-800">Choisi ✓</span>}
                          </label>
                        );
                      })}
                      <div className={`rounded-lg border p-4 ${alaCarte ? 'border-teal-600 bg-teal-50' : 'border-stone-300'}`}>
                        <label className="flex items-center justify-between gap-3 cursor-pointer">
                          <span className="flex items-center gap-3">
                            <input type="radio" name="forfait-liste" checked={alaCarte} aria-label="À la carte, sans forfait"
                              onChange={() => { setAlaCarte(true); setCalcForfait(''); }} className="w-4 h-4 accent-teal-700" />
                            <span className="font-medium text-slate-800">À la carte : seulement un ou des plans techniques</span>
                          </span>
                          {alaCarte && <span className="text-sm text-teal-800">Choisi ✓</span>}
                        </label>

                      </div>
                    </div>
                  )}

                  {[
                    ['plans', alaCarte ? '3. Plans techniques à la carte' : '3. Plans techniques'],
                    ['services', 'Services en option'],
                    ['__autres', 'Autres'],
                  ].map(([cat, titre]) => {
                    const known = ['plans', 'projets', 'services', 'forfaits'];
                    const items = planOptions.filter((p) => !cleForfait(p) &&
                      (cat === '__autres' ? !known.includes(p.category) : p.category === cat));
                    if (items.length === 0) return null;
                    return (
                  <div key={cat} className="space-y-3">
                  <h4 className="text-sm font-semibold uppercase tracking-wide text-teal-800 border-b border-stone-200 pb-1 mt-4">{titre}</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {items.map((plan) => {
                      const inclus = dejaInclus(plan);
                      return (
                      <div key={plan.id} className={`flex items-center justify-between p-4 border rounded-lg transition-colors ${inclus ? 'border-teal-300 bg-teal-50' : 'border-stone-300 hover:bg-amber-50'}`}>
                        <div className="flex items-center space-x-3 flex-1">
                          <Checkbox
                            id={`plan-${plan.id}`}
                            checked={formData.plansChoisis.includes(plan.id)}
                            onCheckedChange={(checked) => handlePlanChange(plan.id, checked)}
                            className="border-stone-400"
                          />
                          <div className="flex-1">
                            <Label htmlFor={`plan-${plan.id}`} className="cursor-pointer font-medium text-slate-700 block">
                              {plan.name}
                            </Label>
                            {inclus ? (
                              <p className="text-sm text-teal-800 mt-1">Compris dans votre forfait, sans frais : cochez-le si vous le voulez</p>
                            ) : plan.description && (
                              <p className="text-sm text-slate-600 mt-1">{plan.description}</p>
                            )}
                            {/implantation/i.test(plan.name) && (
                              <p className="text-xs text-slate-500 mt-1">Indicatif : fait à partir de votre certificat de localisation. Il ne remplace pas celui d'un arpenteur-géomètre.</p>
                            )}
                          </div>
                        </div>
                        {plan.price && (
                          <span className="font-semibold ml-4 whitespace-nowrap text-teal-800">{inclus ? 'Inclus' : plan.price}</span>
                        )}
                      </div>
                      );
                    })}
                  </div>
                  </div>
                    );
                  })}


                  {/* 4. Récapitulatif : tous les choix au même endroit */}
                  {(calcType || forfaitChoisi || alaCarte || optionsComptees.length > 0) && (
                    <div className="bg-teal-50 border border-teal-200 rounded-lg p-4 mt-6 space-y-1 text-slate-700" data-testid="total-estime">
                      <h4 className="text-sm font-semibold uppercase tracking-wide text-teal-800 mb-2">4. Récapitulatif</h4>
                      {calcType && <div className="flex justify-between gap-3"><span>Type de projet</span><span className="text-right">{calcType}</span></div>}
                      {calcWidth && calcDepth && <div className="flex justify-between gap-3"><span>Dimensions</span><span className="text-right">{calcWidth} × {calcDepth} pi · {etagesTexte(calcFloors)}</span></div>}
                      <div className="flex justify-between gap-3"><span>Forfait</span><span className="text-right">{alaCarte ? 'À la carte (plans seulement)' : forfaitChoisi ? (forfaitsListe.find(f => cleForfait(f) === forfaitChoisi) || {}).name?.replace(/^forfait\s*:\s*/i, '') : 'À choisir'}</span></div>
                      {planOptions.filter(o => formData.plansChoisis.includes(o.id) && dejaInclus(o)).map(o => (
                        <div key={o.id} className="flex justify-between gap-3 text-sm"><span>+ {o.name}</span><span>compris</span></div>
                      ))}
                      {optionsComptees.map(o => (
                        <div key={o.id} className="flex justify-between gap-3 text-sm"><span>+ {o.name}</span><span>{prixNombre(o.price) ? `${prixNombre(o.price).toLocaleString('fr-CA')} $` : 'sur devis'}</span></div>
                      ))}
                      <div className="flex items-center justify-between border-t border-teal-200 pt-2 mt-2">
                        <span className="text-lg font-semibold text-slate-800">Estimation</span>
                        <span className="text-xl sm:text-2xl font-bold text-teal-800 text-right">{(calcEstimate && forfaitChoisi) || totalOptions > 0 ? fourchette(((calcEstimate && forfaitChoisi && !alaCarte) ? calcEstimate.price : 0) + totalOptions) : '—'}</span>
                      </div>
                      {((calcEstimate && forfaitChoisi && !alaCarte) || totalOptions > 0) && (
                        <div className="flex items-center justify-between text-sm text-slate-700" data-testid="depot-estime">
                          <span>Pour commencer (dépôt de 50 %)</span>
                          <span className="font-semibold text-teal-800">environ {Math.round((((calcEstimate && forfaitChoisi && !alaCarte) ? calcEstimate.price : 0) + totalOptions) / 2).toLocaleString('fr-CA')} $</span>
                        </div>
                      )}
                      <p className="text-xs text-slate-500 mt-1">Le prix final viendra dans votre devis. Sans taxes.</p>
                    </div>
                  )}
                </div>

                {/* Section guide pour préciser les attentes */}
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 space-y-6">
                  <h3 className="text-lg font-semibold text-slate-800 flex items-center">
                    <span className="w-6 h-6 bg-blue-600 text-white rounded-full flex items-center justify-center text-sm font-bold mr-3">?</span>
                    Aidez-nous à mieux comprendre vos attentes
                  </h3>
                  
                  <div className="grid grid-cols-1 gap-6">
                    {/* Type de représentation souhaité */}
                    <div className="space-y-3">
                      <h4 className="font-medium text-slate-700">Que recherchez-vous principalement ?</h4>
                      <div className="space-y-2">
                        {formOptions.plan_types.map((opt) => (
                          <label key={opt.label} className="flex items-start space-x-3 cursor-pointer">
                            <input
                              type="radio"
                              name="representationType"
                              value={opt.label}
                              checked={formData.representationType === opt.label}
                              onChange={handleInputChange}
                              className="mt-1 text-teal-600 focus:ring-teal-500"
                            />
                            <div>
                              <span className="text-sm font-medium text-slate-700">{opt.label}</span>
                              {opt.description && <p className="text-xs text-slate-600">{opt.description}</p>}
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>

                </div>

                {/* Questionnaire du projet : facultatif, une section qu'on ouvre ou qu'on ferme ; tout est envoyé en une fois */}
                <details className="bg-white border border-teal-100 rounded-lg" data-testid="devis-questionnaire">
                  <summary className="cursor-pointer list-none p-5 flex items-center justify-between gap-3">
                    <span>
                      <span className="block text-lg font-semibold text-slate-800">Quelques questions pour votre projet</span>
                      <span className="block text-sm text-slate-500">Facultatif : terrain, pièces, budget. Répondez seulement à ce que vous savez déjà.</span>
                    </span>
                    <span className="text-sm text-teal-800 whitespace-nowrap">Ouvrir ▾</span>
                  </summary>
                  <div className="px-5 pb-5 space-y-6">
                    <QuestionFields sections={QUESTIONNAIRE.slice(0, 1)} answers={answers} onChange={setAnswer} />
                    <div className="space-y-3" data-testid="pieces">
                      <div>
                        <h4 className="text-sm font-semibold uppercase tracking-wide text-teal-800 border-b border-teal-200 pb-1">Vos besoins</h4>
                        <p className="text-xs text-slate-500">Les pièces importantes que vous aimeriez avoir : choisissez à peu près la grandeur et l'étage.</p>
                      </div>
                      <datalist id="pieces-suggerees">{PIECES_SUGGEREES.map(n => <option key={n} value={n} />)}</datalist>
                      {pieces.map((p, i) => (
                        <div key={i} className="grid grid-cols-2 sm:grid-cols-[1.3fr_1fr_1fr_auto] gap-2 items-center">
                          <Input list="pieces-suggerees" value={p.nom} onChange={(e) => setPiece(i, 'nom', e.target.value)} placeholder="Pièce (ex. : Chambre)" aria-label="Pièce" />
                          <select value={p.etage || ''} onChange={(e) => setPiece(i, 'etage', e.target.value)} aria-label="Sur quel étage"
                            className="rounded-md border border-input bg-white px-2 py-2 text-sm">
                            <option value="">Étage…</option>
                            {ETAGES_PIECE.map(n => <option key={n} value={n}>{n}</option>)}
                          </select>
                          <Input value={p.grandeur} onChange={(e) => setPiece(i, 'grandeur', e.target.value)} placeholder="Grandeur (ex. : 12 × 14 pi)" aria-label="Grandeur souhaitée" />
                          <button type="button" onClick={() => setPieces(prev => prev.filter((_, j) => j !== i))}
                            className="text-slate-400 hover:text-red-600 px-2 text-lg" aria-label="Retirer cette pièce">×</button>
                        </div>
                      ))}
                      <button type="button" onClick={() => setPieces(prev => [...prev, { nom: '', etage: '', grandeur: '' }])}
                        className="text-sm font-medium text-teal-700 hover:text-teal-900" data-testid="ajouter-piece">+ Ajouter une pièce</button>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                        <div>
                          <Label htmlFor="q-fondation" className="text-sm text-slate-700">Fondation</Label>
                          <select id="q-fondation" value={answers.fondation || ''} onChange={(e) => setAnswer('fondation', e.target.value)}
                            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm">
                            <option value="">Choisir…</option>
                            {formOptions.fondations.map(o => <option key={o.label} value={o.label}>{o.label}</option>)}
                          </select>
                        </div>
                        <div>
                          <Label htmlFor="q-particuliers" className="text-sm text-slate-700">Besoins particuliers</Label>
                          <Input id="q-particuliers" value={answers.particuliers || ''} onChange={(e) => setAnswer('particuliers', e.target.value)}
                            className="mt-1 border-stone-300" placeholder="Ex. : plain-pied pour vieillir chez soi, logement pour un proche" />
                        </div>
                      </div>
                    </div>
                    <QuestionFields sections={QUESTIONNAIRE.slice(1)} answers={answers} onChange={setAnswer} />
                  </div>
                </details>

                {/* Zone de notes */}
                <div className="space-y-2">
                  <Label htmlFor="notes" className="text-slate-700 font-medium">
                    Décrivez votre projet en détail
                  </Label>
                  <div className="text-sm text-slate-600 mb-3 p-3 bg-amber-50 border border-amber-200 rounded">
                    <strong>💡 Conseil :</strong> Plus vous êtes précis, mieux nous pourrons vous aider ! 
                    Mentionnez : dimensions, budget, délais, contraintes du terrain, inspirations, etc.
                  </div>
                  <Textarea
                    id="notes"
                    name="notes"
                    value={formData.notes}
                    onChange={handleInputChange}
                    rows={8}
                    className="border-stone-300 focus:border-teal-500"
                    placeholder="Exemple : Mini-maison de 16 × 24 pi sur fondations béton, style scandinave moderne (écrivez ici le style que vous aimez). Bois local, isolation supérieure, chauffage géothermique. Terrain plat avec pente douce vers sud, services municipaux à 50m. Budget construction 180000$, plans requis pour printemps 2027. Inspiration : grandes fenêtres, toit cathédrale, foyer central..."
                  />
                </div>

                {/* Pièces jointes */}
                <div className="space-y-2">
                  <Label htmlFor="files" className="text-slate-700 font-medium">
                    Joindre des fichiers (optionnel)
                  </Label>
                  <p className="text-sm text-slate-600">
                    Photos du terrain, croquis, certificat de localisation, plans PDF ou DWG, etc. Maximum {MAX_FILES} fichiers et {MAX_TOTAL_MB} Mo au total.
                  </p>
                  <label
                    htmlFor="files"
                    className="flex items-center justify-center gap-2 w-full p-4 border-2 border-dashed border-stone-300 rounded-lg cursor-pointer hover:border-teal-500 hover:bg-teal-50 transition-colors text-slate-700"
                  >
                    <Paperclip className="h-5 w-5" />
                    Choisir des fichiers
                  </label>
                  <input
                    id="files"
                    type="file"
                    multiple
                    accept={ACCEPTED_FILES}
                    onChange={handleFilesChange}
                    className="hidden"
                  />
                  {fileError && (
                    <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3" role="alert">
                      {fileError}
                    </p>
                  )}
                  {files.length > 0 && (
                    <ul className="space-y-2">
                      {files.map((file, index) => (
                        <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 p-2 bg-stone-50 border border-stone-200 rounded text-sm">
                          <span className="truncate">{file.name}</span>
                          <span className="flex items-center gap-2 shrink-0 text-slate-500">
                            {formatSize(file.size)}
                            <button
                              type="button"
                              onClick={() => removeFile(index)}
                              className="p-1 rounded hover:bg-stone-200"
                              aria-label={`Retirer ${file.name}`}
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Soumission */}
                <div className="pt-6 border-t border-stone-200">
                  <Button 
                    type="submit" 
                    size="lg" 
                    disabled={isSubmitting}
                    className="w-full bg-teal-800 hover:bg-teal-900 text-white py-4 text-lg font-semibold rounded-full transition-all duration-300 transform hover:scale-105"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-3"></div>
                        {files.length ? 'Envoi des fichiers en cours...' : 'Envoi en cours...'}
                      </>
                    ) : (
                      <>
                        <Send className="mr-3 h-5 w-5" />
                        Envoyer ma demande de devis
                      </>
                    )}
                  </Button>
                  {/* Ce qui rassure : révisions incluses et disponible pendant la construction (textes de l'admin) */}
                  <div className="mt-6 rounded-xl bg-stone-50 border border-stone-200 p-5 text-center space-y-2" data-testid="devis-rassure">
                    {textes.site_rassure_titre && <p className="font-semibold text-teal-900">{textes.site_rassure_titre}</p>}
                    {textes.site_rassure_texte && <p className="text-slate-700">{textes.site_rassure_texte}</p>}
                    {textes.site_construction && <p className="text-slate-700">{textes.site_construction}</p>}
                  </div>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Informations complémentaires */}
          <div className="mt-12 text-center">
            <div className="flex items-center justify-center mb-6">
              <CheckCircle className="h-6 w-6 text-teal-600 mr-2" />
              <span className="text-lg font-medium text-slate-700">Même si votre projet n'est pas encore décidé, décrivez-le-nous</span>
            </div>
            <div className="max-w-3xl mx-auto space-y-4 text-slate-600">
              <p className="text-lg">
                <strong>Contact :</strong> contact@abrisia-plan.ca
                {!pagesMasquees.includes('/rendez-vous') && (
                  <> — <Link to="/rendez-vous" className="text-teal-700 font-semibold underline underline-offset-2 hover:text-teal-800"
                    data-testid="devis-rendez-vous">Prévoyez votre rendez-vous</Link></>
                )}
              </p>
              <p>
                Nous étudions votre projet et vous proposons un devis détaillé 
                incluant les plans nécessaires (fondation, architecture, etc.) selon vos besoins.
              </p>
              {/* Petit rappel de la limite : il change selon le type de construction choisi */}
              <p className="text-sm text-slate-500 border-l-2 border-slate-800 pl-3" data-testid="devis-limite">
                <span className="font-semibold text-slate-800">Limite :</span>{' '}
                {estMultilogement(`${calcType} ${searchParams.get('service') || ''}`)
                  ? 'moins de 3 229 pi², rez-de-chaussée + 1 étage.'
                  : 'moins de 6 458 pi², rez-de-chaussée + 1 étage.'}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Devis;