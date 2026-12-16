import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useToast } from '../hooks/use-toast';
import {
  Briefcase, CheckCircle, ArrowRight, Building2, FileText,
  Users, Shield, Loader2, Phone, Mail, Send, Calendar, Paperclip, X
} from 'lucide-react';
import SEO from '../components/SEO';
import useSiteSettings from '../hooks/useSiteSettings';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
// Mêmes fichiers et mêmes limites que la demande de devis
const ACCEPTED_FILES = '.jpg,.jpeg,.png,.gif,.webp,.heic,.heif,.bmp,.tif,.tiff,.pdf,.dwg,.dxf,.skp,.rvt,.ifc,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt,.rtf,.zip';
const MAX_FILES = 10;
const MAX_TOTAL_MB = 18;
const formatSize = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`);

const EspacePro = () => {
  const site = useSiteSettings();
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.company || !formData.contact_name || !formData.email) {
      toast({ title: "Champs requis", description: "Entreprise, nom et courriel sont obligatoires", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const champs = {
        company: formData.company,
        contact_name: formData.contact_name,
        email: formData.email,
        phone: formData.phone,
        message: formData.message,
      };
      let res;
      if (files.length) {
        const envoi = new FormData();
        envoi.append('data', JSON.stringify(champs));
        files.forEach((f) => envoi.append('files', f));
        res = await fetch(`${BACKEND_URL}/api/pro-contact/avec-fichiers`, { method: 'POST', body: envoi });
      } else {
        res = await fetch(`${BACKEND_URL}/api/pro-contact`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(champs),
        });
      }
      const data = await res.json();
      if (data.success) {
        setSubmitted(true);
        toast({ title: "Demande envoyée", description: "Nous vous contacterons dans les 24 heures ouvrables." });
      } else {
        toast({ title: "Erreur", description: data.detail || "Veuillez réessayer.", variant: "destructive" });
      }
    } catch {
      toast({ title: "Erreur", description: "Veuillez réessayer.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const advantages = [
    { icon: FileText, title: "Plans sur mesure", desc: "Plans architecturaux adaptés à vos projets de construction" },
    { icon: Users, title: "Partenariat dédié", desc: "Un dessinateur attitré qui connaît vos standards" },
    { icon: Shield, title: "Conformité aux codes", desc: "Plans conçus selon le Code de construction du Québec et le Code national du bâtiment" },
    { icon: Building2, title: "Volume avantageux", desc: "Tarif préférentiel pour les entrepreneurs réguliers, selon votre volume" },
  ];

  return (
    <div className="min-h-screen pt-20">
      <SEO
        title="Espace Pro : plans pour permis sur AutoCAD, pour entrepreneurs"
        description="Sous-traitance de dessin pour entrepreneurs : plans pour permis et soumissions sur AutoCAD, et vos vieux plans PDF ou papier remis en AutoCAD. Partout au Québec et au Canada, en français."
        path="/espace-pro"
      />

      {/* Hero */}
      <section className="py-16 bg-gradient-to-r from-teal-900 to-teal-800 text-white">
        <div className="max-w-5xl mx-auto text-center px-4 sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2 bg-teal-700/30 text-teal-300 px-4 py-1.5 rounded-full text-sm font-medium mb-6">
            <Briefcase className="w-4 h-4" />
            Espace Pro ABRISIA
          </div>
          <h1 className="text-4xl md:text-6xl font-bold mb-6">
            Votre service de dessin, sans avoir à l'embaucher
          </h1>
          <p className="text-lg text-stone-200 max-w-3xl mx-auto leading-relaxed">
            Envoyez vos croquis et vos mesures, et recevez des plans propres sur AutoCAD, prêts à déposer à la municipalité.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl mx-auto mt-10 text-left" data-testid="pro-avantages-hero">
            {[
              ["Vos plans suivent le rythme de vos chantiers", "Une dessinatrice attitrée qui connaît vos façons de faire et qui planifie vos plans selon vos échéanciers."],
              ["Montrez son projet à votre client avant qu'il signe", "Un plan préliminaire pour conclure la vente. Si le projet se confirme, nous le complétons pour le permis."],
            ].map(([titre, texte]) => (
              <div key={titre} className="bg-white/10 border border-white/15 rounded-xl p-5">
                <h2 className="font-semibold text-white mb-1 flex items-start gap-2">
                  <CheckCircle className="w-5 h-5 text-teal-300 mt-0.5 flex-shrink-0" />
                  {titre}
                </h2>
                <p className="text-sm text-stone-200">{texte}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pour qui ? */}
      <section className="py-14 bg-stone-50" data-testid="pour-qui">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-stone-800 text-center mb-8">Pour qui ?</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              ["Entrepreneurs en construction", "Plans pour vos soumissions, vos permis et vos chantiers."],
              ["Entreprises manufacturières", "Dessins techniques de vos bâtiments, de vos aménagements et de vos produits."],
              ["Firmes d'ingénierie", "Dessin en sous-traitance quand votre équipe déborde."],
              ["Consultants et professionnels", "Plans et dessins clairs pour appuyer vos rapports et vos projets."],
              ["Travailleurs autonomes", "Un service de dessin flexible, au projet, sans engagement."],
            ].map(([titre, texte]) => (
              <div key={titre} className="bg-white rounded-xl p-5 border border-stone-200 text-center">
                <CheckCircle className="w-6 h-6 text-teal-600 mx-auto mb-2" />
                <h3 className="font-semibold text-stone-800 mb-1">{titre}</h3>
                <p className="text-sm text-stone-600">{texte}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Avantages */}
      <section className="py-16 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-stone-800 text-center mb-12">
            Pourquoi choisir Abrisia pour vos projets ?
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {advantages.map((adv) => (
              <Card key={adv.title} className="border-stone-200 hover:border-teal-300 hover:shadow-lg transition-all">
                <CardContent className="p-6 text-center">
                  <div className="w-12 h-12 bg-teal-50 rounded-xl flex items-center justify-center mx-auto mb-4">
                    <adv.icon className="w-6 h-6 text-teal-700" />
                  </div>
                  <h3 className="font-semibold text-stone-800 mb-2">{adv.title}</h3>
                  <p className="text-sm text-stone-600">{adv.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Programme entrepreneur : l'offre Abrisia */}
      <section className="py-16 bg-stone-50" data-testid="programme-entrepreneur">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-stone-800 text-center mb-3">
            Le programme entrepreneur Abrisia
          </h2>
          <p className="text-stone-600 text-center max-w-2xl mx-auto mb-10">
            Pour les entrepreneurs et constructeurs qui ont des projets réguliers au Saguenay–Lac-Saint-Jean et partout au Québec et au Canada.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[
              ["Vos dossiers passent en priorité", "Vos demandes sont traitées avant les nouvelles demandes de particuliers, pour respecter vos échéanciers de chantier."],
              ["Plan préliminaire pour vos soumissions", "Un plan simple, à l'échelle, pour chiffrer un projet et le présenter à votre client avant qu'il signe. Si le projet se confirme, on le complète."],
              ["Vos modèles, adaptés à chaque client", "Vous avez un modèle qui se vend bien ? Nous l'ajustons pour chaque nouveau terrain ou chaque demande du client, sans repartir de zéro."],
              ["Modifications de plans existants", "Un plan acheté ailleurs, un ancien projet ou un modèle de la Collection ABRISIA : nous l'adaptons à votre chantier et aux règles de la municipalité."],
              ["Vos vieux plans PDF ou papier, en AutoCAD", "Vous avez seulement un plan en PDF ou sur papier ? Nous le remettons en AutoCAD (fichier DWG) pour que vous puissiez le modifier. Vous devez être propriétaire du plan ou avoir le droit de le faire modifier.", "À partir de 75 $ par feuille"],
              ["Plans prêts pour le permis", "Implantation, fondation, vues en plan, élévations, coupes et mécanique du bâtiment, livrés en PDF. Pour des copies papier, vous les faites imprimer dans un centre de reprographie ou une imprimerie (grand format)."],
              ["Mini-maisons, mini-maisons dans la cour et chalets", "Nous connaissons les règles des mini-maisons dans la cour (UHA) et des chalets de villégiature."],
            ].map(([titre, texte, prix], i, cartes) => (
              <div
                key={titre}
                className={`bg-white rounded-xl p-6 border border-stone-200 ${cartes.length % 2 === 1 && i === cartes.length - 1 ? 'md:col-span-2 md:w-1/2 md:mx-auto md:px-6' : ''}`}
              >
                <h3 className="font-semibold text-stone-800 mb-2 flex items-start gap-2">
                  <CheckCircle className="w-5 h-5 text-teal-600 mt-0.5 flex-shrink-0" />
                  {titre}
                </h3>
                <p className="text-sm text-stone-600">{texte}</p>
                {prix && <p className="mt-3 text-sm font-semibold text-teal-800">{prix}</p>}
              </div>
            ))}
          </div>
          <p className="text-xs text-stone-400 text-center mt-6">Les modalités sont établies avec chaque entrepreneur selon le volume et le type de projets.</p>
        </div>
      </section>

      {/* Tarif Pro */}
      <section className="py-12 bg-gradient-to-r from-teal-700 to-teal-800 text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl font-bold mb-3">Tarif entrepreneur</h2>
          <p className="text-teal-100 text-lg max-w-xl mx-auto mb-6">
            Un tarif préférentiel pour vos projets résidentiels, établi selon votre volume.
            Contactez-nous pour une entente de partenariat sur mesure.
          </p>
          <a href="#contact-pro">
            <Button size="lg" className="bg-white text-teal-800 hover:bg-teal-50 font-semibold px-8 rounded-full" data-testid="pro-cta-btn">
              Devenir partenaire <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          </a>
        </div>
      </section>

      {/* Ce que nous faisons / ne faisons pas */}
      <section className="py-16 bg-stone-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="bg-white rounded-xl p-8 border border-teal-200">
              <h3 className="text-xl font-bold text-teal-800 mb-4 flex items-center gap-2">
                <CheckCircle className="w-5 h-5" /> Ce que fait Abrisia
              </h3>
              <ul className="space-y-3 text-stone-700">
                {[
                  "Dessin de plans architecturaux complets",
                  "Plans conçus selon le Code de construction du Québec et le Code national du bâtiment",
                  "Dessins techniques de fabrication",
                  "Plans de mini-maisons, chalets, maisons",
                  "Plans de garages, abris et remises",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm">
                    <CheckCircle className="w-4 h-4 text-teal-600 mt-0.5 flex-shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="bg-white rounded-xl p-8 border border-red-100">
              <h3 className="text-xl font-bold text-red-700 mb-4 flex items-center gap-2">
                <Shield className="w-5 h-5" /> Là où notre mandat s'arrête
              </h3>
              <ul className="space-y-3 text-stone-700">
                {[
                  "Nous ne faisons PAS de construction",
                  "Nous ne supervisons pas les chantiers",
                  "Nous ne fournissons pas de matériaux",
                  "Nous ne sommes pas ingénieurs en structure",
                  "Les plans sont un guide — l'entrepreneur est responsable de l'exécution",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm">
                    <span className="w-4 h-4 bg-red-100 text-red-500 rounded-full flex items-center justify-center text-xs mt-0.5 flex-shrink-0">✕</span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Formulaire de contact Pro */}
      <section className="py-16 bg-white" id="contact-pro">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-stone-800 text-center mb-3">
            Devenir partenaire
          </h2>
          <p className="text-stone-600 text-center mb-8">
            Remplissez ce formulaire et un conseiller vous contactera pour établir un partenariat.
          </p>

          {submitted ? (
            <Card className="border-teal-200" data-testid="pro-form-success">
              <CardContent className="p-8 text-center">
                <CheckCircle className="w-16 h-16 text-teal-600 mx-auto mb-4" />
                <h3 className="text-2xl font-bold text-stone-800 mb-2">Demande reçue !</h3>
                <p className="text-stone-600 mb-6">Nous vous contacterons dans les prochaines 24 heures ouvrables.</p>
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
