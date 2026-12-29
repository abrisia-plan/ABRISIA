import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useToast } from '../hooks/use-toast';
import {
  Briefcase, CheckCircle, Loader2, Phone, Mail, Send, Calendar, Paperclip, X
} from 'lucide-react';
import SEO from '../components/SEO';
import useSiteSettings from '../hooks/useSiteSettings';
import useTextesSite, { estOui } from '../hooks/useTextesSite';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
// Mêmes fichiers et mêmes limites que la demande de devis
const ACCEPTED_FILES = '.jpg,.jpeg,.png,.gif,.webp,.heic,.heif,.bmp,.tif,.tiff,.pdf,.dwg,.dxf,.skp,.rvt,.ifc,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt,.rtf,.zip';
const MAX_FILES = 10;
const MAX_TOTAL_MB = 18;
// Le serveur gratuit s'endort après 15 minutes sans visite et prend jusqu'à une minute à se réveiller
const ESSAIS_MAX = 5;
const PAUSE_ENTRE_ESSAIS_MS = 15000;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
// Message lisible à partir de la réponse d'erreur du serveur
const messageErreur = (data) => {
  if (!data) return '';
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) return 'Vérifiez votre courriel et les champs obligatoires.';
  return '';
};
const formatSize = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`);

const EspacePro = () => {
  const site = useSiteSettings();
  const textes = useTextesSite();
  const { toast } = useToast();
  const [formData, setFormData] = useState({
    company: '', contact_name: '', email: '', phone: '', message: ''
  });
  // Le tarif entrepreneur n'est plus affiché (choix de Noémie) ; il reste enregistré dans l'admin
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [survol, setSurvol] = useState(false);

  // Ajoute les fichiers glissés ou choisis, sans dépasser les limites
  const ajouterFichiers = (liste) => {
    const permis = ACCEPTED_FILES.split(',');
    const maxBytes = MAX_TOTAL_MB * 1024 * 1024;
    const accepted = [...files];
    const refused = [];
    let total = files.reduce((t, f) => t + f.size, 0);
    Array.from(liste || []).forEach((f) => {
      const ext = (f.name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
      if (permis.includes(ext) && accepted.length < MAX_FILES && total + f.size <= maxBytes) {
        accepted.push(f);
        total += f.size;
      } else {
        refused.push(f.name);
      }
    });
    setFileError(refused.length
      ? `Non ajouté (type non accepté, ou plus de ${MAX_FILES} fichiers ou ${MAX_TOTAL_MB} Mo au total) : ${refused.join(', ')}. Vous pourrez nous les envoyer par courriel ensuite.`
      : '');
    setFiles(accepted);
  };

  // Réveille le serveur dès l'arrivée sur la page, pour que l'envoi parte tout de suite
  useEffect(() => {
    fetch(`${BACKEND_URL}/api/`).catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.company || !formData.contact_name || !formData.email) {
      toast({ title: "Champs requis", description: "Entreprise, nom et courriel sont obligatoires", variant: "destructive" });
      return;
    }
    setLoading(true);
    const champs = {
      company: formData.company,
      contact_name: formData.contact_name,
      email: formData.email,
      phone: formData.phone,
      message: formData.message,
    };
    // Un nouvel envoi à chaque essai (les fichiers sont relus à chaque fois)
    const envoyer = () => {
      if (files.length) {
        const envoi = new FormData();
        envoi.append('data', JSON.stringify(champs));
        files.forEach((f) => envoi.append('files', f));
        return fetch(`${BACKEND_URL}/api/pro-contact/avec-fichiers`, { method: 'POST', body: envoi });
      }
      return fetch(`${BACKEND_URL}/api/pro-contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(champs),
      });
    };
    try {
      for (let essai = 1; essai <= ESSAIS_MAX; essai += 1) {
        let res = null;
        try {
          res = await envoyer();
        } catch {
          res = null; // le serveur ne répond pas encore (il se réveille)
        }
        if (res && ![502, 503, 504].includes(res.status)) {
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.success) {
            setSubmitted(true);
            toast({ title: "Demande envoyée", description: "Vous recevez une confirmation par courriel. Votre devis suit dans les 24 heures ouvrables." });
          } else {
            toast({
              title: "La demande n'est pas partie",
              description: messageErreur(data) || "Réessayez, ou écrivez-nous à contact@abrisia-plan.ca.",
              variant: "destructive",
            });
          }
          return;
        }
        if (essai === 1) {
          toast({ title: "Un instant…", description: "Le serveur se réveille. Votre demande part dans moins d'une minute, gardez la page ouverte." });
        }
        if (essai < ESSAIS_MAX) await attendre(PAUSE_ENTRE_ESSAIS_MS);
      }
      toast({
        title: "La demande n'est pas partie",
        description: "Le serveur ne répond pas. Réessayez dans quelques minutes, ou écrivez-nous à contact@abrisia-plan.ca.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen pt-20">
      <SEO
        title="Espace Pro : plans pour permis sur AutoCAD, pour entrepreneurs"
        description="Sous-traitance de dessin pour entrepreneurs : plans pour permis et soumissions sur AutoCAD, et vos vieux plans PDF ou papier remis en AutoCAD. Partout au Québec et au Canada, en français."
        path="/espace-pro"
      />

      {/* Hero */}
      <section className="py-16 bg-gradient-to-r from-teal-900 to-teal-800 text-white">
        <div className="max-w-4xl mx-auto text-center px-4 sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2 bg-teal-700/30 text-teal-300 px-4 py-1.5 rounded-full text-sm font-medium mb-6">
            <Briefcase className="w-4 h-4" />
            Espace Pro ABRISIA
          </div>
          <h1 className="text-4xl md:text-5xl font-bold mb-5">
            Votre service de dessin, sans avoir à l'embaucher
          </h1>
          <p className="text-lg text-stone-200 max-w-2xl mx-auto leading-relaxed">
            Plans pour permis et conversion en AutoCAD, 100 % en ligne, partout au Québec.
          </p>
        </div>
      </section>

      {/* Ce qu'on fait */}
      <section className="py-14 bg-stone-50" data-testid="pro-ce-quon-fait">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-stone-800 text-center mb-8">Ce qu'on fait pour vous</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[
              ["Plans pour permis", "Maisons, chalets, mini-maisons et garages. Maisons de moins de 6 458 pi² ; 2 à 4 logements de moins de 3 229 pi² ; rez-de-chaussée + 1 étage."],
              ["Plans préliminaires pour vos soumissions", "Un plan simple, à l'échelle, pour chiffrer le projet et le montrer à votre client avant qu'il signe."],
              ["Vos modèles, ajustés à chaque terrain", "Vous avez un modèle qui se vend bien ? On l'adapte au terrain et aux demandes du client."],
              ["Vos vieux plans PDF ou papier, en AutoCAD", "On les redessine en AutoCAD (DWG) et on nettoie vos dessins. Vous devez être propriétaire du plan ou avoir le droit de le faire modifier.", "À partir de 75 $ par feuille"],
            ].map(([titre, texte, prix]) => (
              <div key={titre} className="bg-white rounded-xl p-6 border border-stone-200">
                <h3 className="font-semibold text-stone-800 mb-2 flex items-start gap-2">
                  <CheckCircle className="w-5 h-5 text-teal-600 mt-0.5 flex-shrink-0" />
                  {titre}
                </h3>
                <p className="text-sm text-stone-600">{texte}</p>
                {prix && <p className="mt-3 text-sm font-semibold text-teal-800">{prix}</p>}
              </div>
            ))}
          </div>
          <p className="text-sm text-stone-500 text-center mt-6" data-testid="pro-firmes">Les firmes, par exemple d'ingénierie, peuvent aussi nous confier du dessin en sous-traitance.</p>
        </div>
      </section>

      {/* Trois étapes */}
      <section className="py-14 bg-white" data-testid="pro-etapes">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-stone-800 text-center mb-8">Comment ça marche ?</h2>
          <ol className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              ["Envoyez vos fichiers", "Croquis, mesures, photos ou vieux plans, avec le formulaire ci-dessous."],
              ["Recevez votre devis", "Par courriel, dans les 24 heures ouvrables."],
              ["Recevez vos plans", "En AutoCAD (DWG) ou en PDF, prêts pour vos soumissions ou votre permis."],
            ].map(([titre, texte], i) => (
              <li key={titre} className="bg-stone-50 rounded-xl p-6 border border-stone-200 text-center">
                <div className="w-10 h-10 bg-teal-800 text-white rounded-full flex items-center justify-center mx-auto mb-3 font-bold">{i + 1}</div>
                <h3 className="font-semibold text-stone-800 mb-1">{titre}</h3>
                <p className="text-sm text-stone-600">{texte}</p>
              </li>
            ))}
          </ol>
          {/* Parrainage : affiché seulement quand Noémie dit « oui » dans l'admin (montant à choisir) */}
          {estOui(textes.site_parrainage_afficher) && (
            <div className="mt-8 rounded-xl border-2 border-[#B08D57] bg-[#FBF6EC] p-5 text-center" data-testid="pro-parrainage">
              <p className="font-semibold text-teal-900">{textes.site_parrainage_titre}</p>
              <p className="text-stone-700 mt-1">{textes.site_parrainage_texte}</p>
            </div>
          )}
        </div>
      </section>

      {/* Où le mandat s'arrête */}
      <section className="py-14 bg-stone-50" data-testid="pro-limites">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-stone-800 text-center mb-6">Où notre mandat s'arrête</h2>
          <ul className="bg-white rounded-xl p-6 border border-stone-200 space-y-3 text-stone-700">
            {[
              "Nous ne construisons pas et nous ne supervisons pas les chantiers.",
              "Pas de sceau d'ingénieur ni de technologue : si votre projet en demande un, il faut un de ces professionnels.",
              "Pas de projets plus grands que les limites ci-dessus.",
              "L'entrepreneur reste responsable de l'exécution des travaux.",
            ].map((texte) => (
              <li key={texte} className="flex items-start gap-2 text-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-stone-800 mt-2 flex-shrink-0" />
                {texte}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Formulaire de contact Pro */}
      <section className="py-16 bg-white" id="contact-pro">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-stone-800 text-center mb-3">
            Devenir partenaire
          </h2>
          <p className="text-stone-600 text-center mb-8">
            Décrivez votre besoin et joignez vos fichiers. Vous recevez votre devis par courriel dans les 24 heures ouvrables.
          </p>

          {submitted ? (
            <Card className="border-teal-200" data-testid="pro-form-success">
              <CardContent className="p-8 text-center">
                <CheckCircle className="w-16 h-16 text-teal-600 mx-auto mb-4" />
                <h3 className="text-2xl font-bold text-stone-800 mb-2">Demande reçue !</h3>
                <p className="text-stone-600 mb-6">Une confirmation part à votre courriel. Vous recevez votre devis dans les 24 heures ouvrables.</p>
                <Link to="/">
                  <Button className="bg-teal-700 hover:bg-teal-800">Retour à l'accueil</Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <Card className="border-stone-200 shadow-lg" data-testid="pro-contact-form">
              <CardContent className="p-8">
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div>
                    <Label>Nom de l'entreprise *</Label>
                    <Input
                      value={formData.company}
                      onChange={(e) => setFormData(f => ({ ...f, company: e.target.value }))}
                      placeholder="Construction ABC inc."
                      data-testid="pro-company"
                    />
                  </div>
                  <div>
                    <Label>Personne contact *</Label>
                    <Input
                      value={formData.contact_name}
                      onChange={(e) => setFormData(f => ({ ...f, contact_name: e.target.value }))}
                      placeholder="Jean Tremblay"
                      data-testid="pro-contact-name"
                    />
                  </div>
                  <div>
                    <Label>Courriel *</Label>
                    <Input
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData(f => ({ ...f, email: e.target.value }))}
                      placeholder="jean@construction.ca"
                      data-testid="pro-email"
                    />
                  </div>
                  <div>
                    <Label>Téléphone</Label>
                    <Input
                      value={formData.phone}
                      onChange={(e) => setFormData(f => ({ ...f, phone: e.target.value }))}
                      placeholder="418-555-1234"
                      data-testid="pro-phone"
                    />
                  </div>
                  <div>
                    <Label>Décrivez vos besoins</Label>
                    <textarea
                      className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[100px]"
                      value={formData.message}
                      onChange={(e) => setFormData(f => ({ ...f, message: e.target.value }))}
                      placeholder="Type de projets, volume annuel, besoins spécifiques..."
                      data-testid="pro-message"
                    />
                  </div>
                  {/* Fichiers : glisser-déposer, ou bouton pour choisir (téléphone) */}
                  <div>
                    <Label htmlFor="pro-files">Joindre des fichiers (optionnel)</Label>
                    <p className="text-xs text-stone-500 mt-1">Plans PDF ou DWG, croquis, photos, etc. Maximum {MAX_FILES} fichiers et {MAX_TOTAL_MB} Mo au total.</p>
                    <label
                      htmlFor="pro-files"
                      onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
                      onDragLeave={() => setSurvol(false)}
                      onDrop={(e) => { e.preventDefault(); setSurvol(false); ajouterFichiers(e.dataTransfer.files); }}
                      className={`mt-2 flex flex-col items-center justify-center gap-1 w-full p-5 border-2 border-dashed rounded-lg cursor-pointer text-center text-sm text-stone-700 transition-colors ${survol ? 'border-slate-800 bg-stone-100' : 'border-stone-300 hover:border-slate-800 hover:bg-stone-50'}`}
                      data-testid="pro-files-zone"
                    >
                      <Paperclip className="h-5 w-5" />
                      <span className="font-medium">Glissez vos fichiers ici</span>
                      <span className="text-stone-500">ou touchez pour les choisir</span>
                    </label>
                    <input
                      id="pro-files"
                      type="file"
                      multiple
                      accept={ACCEPTED_FILES}
                      onChange={(e) => { ajouterFichiers(e.target.files); e.target.value = ''; }}
                      className="hidden"
                      data-testid="pro-files-input"
                    />
                    {fileError && (
                      <p className="mt-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3" role="alert">{fileError}</p>
                    )}
                    {files.length > 0 && (
                      <ul className="mt-2 space-y-2" data-testid="pro-files-list">
                        {files.map((file, index) => (
                          <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 p-2 bg-stone-50 border border-stone-200 rounded text-sm">
                            <span className="truncate">{file.name}</span>
                            <span className="flex items-center gap-2 shrink-0 text-stone-500">
                              {formatSize(file.size)}
                              <button type="button" onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))} className="p-1 rounded hover:bg-stone-200" aria-label={`Retirer ${file.name}`}>
                                <X className="h-4 w-4" />
                              </button>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <Button
                    type="submit"
                    className="w-full bg-teal-700 hover:bg-teal-800"
                    disabled={loading}
                    data-testid="pro-submit-btn"
                  >
                    {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                    {loading && files.length ? 'Envoi des fichiers en cours...' : 'Envoyer ma demande'}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-sm text-stone-500">
            {site.contact_phone && (
              <a href={`tel:${site.contact_phone}`} className="flex items-center gap-1 hover:text-teal-700"><Phone className="w-4 h-4" /> {site.contact_phone}</a>
            )}
            <a href={`mailto:${site.contact_email || 'contact@abrisia-plan.ca'}`} className="flex items-center gap-1 hover:text-teal-700"><Mail className="w-4 h-4" /> {site.contact_email || 'contact@abrisia-plan.ca'}</a>
            <Link to="/rendez-vous?pour=entrepreneur" className="flex items-center gap-1 font-semibold text-slate-800 underline underline-offset-2 hover:text-slate-600"
              data-testid="pro-rendez-vous"><Calendar className="w-4 h-4" /> Prendre rendez-vous</Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default EspacePro;
