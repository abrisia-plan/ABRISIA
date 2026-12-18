import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { MapPin, Mail, Clock, Send, CalendarDays } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useToast } from '../hooks/use-toast';
import SEO from '../components/SEO';
import useSiteSettings from '../hooks/useSiteSettings';
import useHiddenPages from '../hooks/useHiddenPages';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

const Contact = () => {
  const pagesMasquees = useHiddenPages();
  // Un seul courriel public partout : contact@ (il redirige vers la boîte de Noémie)
  const site = useSiteSettings();
  const courrielPublic = site.contact_email && !site.contact_email.includes("gmail") ? site.contact_email : "contact@abrisia-plan.ca";
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState('message');
  const [formData, setFormData] = useState({ nom: '', email: '', telephone: '', sujet: '', message: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) {
        throw new Error(res.status === 422 ? 'Vérifiez votre courriel et votre message.' : (result.detail || "Le message n'a pas pu être envoyé."));
      }
      toast({ title: "Message envoyé !", description: "Nous vous répondrons dans les plus brefs délais." });
      setFormData({ nom: '', email: '', telephone: '', sujet: '', message: '' });
    } catch (err) {
      toast({ title: "Erreur", description: err.message, variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen pt-20 bg-stone-50" data-testid="contact-page">
      <SEO 
        title="Contact"
        description="Écrivez-nous pour vos plans pour permis de maison, chalet ou mini-maison. Service 100 % en ligne, partout au Québec, en français."
        path="/contact"
      />
      <section className="py-16 bg-gradient-to-r from-teal-800 to-teal-900 text-white">
        <div className="max-w-4xl mx-auto text-center px-4">
          <h1 className="text-4xl md:text-5xl font-bold mb-4">Contactez-nous</h1>
          <p className="text-lg text-teal-100">Une question ? Un projet ? Envoyez-nous un message ou votre CV.</p>
        </div>
      </section>

      <section className="py-16">
        <div className="max-w-7xl mx-auto px-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
            {/* Infos contact */}
            <div className="space-y-8">
              <div>
                <h2 className="text-3xl font-bold text-slate-800 mb-4">Parlons de votre projet</h2>
                <p className="text-slate-600 leading-relaxed">
                  Chaque projet est unique. Contactez-nous pour discuter de vos besoins.
                </p>
              </div>

              <div className="space-y-5">
                <div className="flex items-start space-x-4">
                  <div className="w-11 h-11 bg-teal-50 rounded-lg flex items-center justify-center flex-shrink-0">
                    <MapPin className="w-5 h-5 text-teal-700" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-slate-800">Adresse</h3>
                    <p className="text-slate-600">{site.contact_address || "Saguenay–Lac-Saint-Jean"} — Service partout au Québec, 100 % en ligne, en français</p>
                  </div>
                </div>

                <div className="flex items-start space-x-4">
                  <div className="w-11 h-11 bg-teal-50 rounded-lg flex items-center justify-center flex-shrink-0">
                    <Mail className="w-5 h-5 text-teal-700" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-slate-800">Courriel</h3>
                    <a href={`mailto:${courrielPublic}`} className="text-teal-700 hover:underline">{courrielPublic}</a>{site.contact_phone && <p><a href={`tel:${site.contact_phone}`} className="text-teal-700 hover:underline">{site.contact_phone}</a></p>}
                  </div>
                </div>

                <div className="flex items-start space-x-4">
                  <div className="w-11 h-11 bg-teal-50 rounded-lg flex items-center justify-center flex-shrink-0">
                    <Clock className="w-5 h-5 text-teal-700" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-slate-800">Disponibilité</h3>
                    <p className="text-slate-600">{site.business_hours || "Lun-Jeu : 8h-16h | Ven-Sam-Dim : sur rendez-vous"}</p>
                  </div>
                </div>
              </div>

              {!pagesMasquees.includes('/rendez-vous') && (
              <div className="bg-teal-50 border border-teal-200 rounded-lg p-5" data-testid="contact-rdv">
                <h3 className="font-semibold text-slate-800 mb-1 flex items-center gap-2"><CalendarDays className="w-5 h-5 text-teal-700" /> Vous préférez en parler ?</h3>
                <p className="text-slate-600 text-sm mb-3">Choisissez un moment pour un appel ou une rencontre, directement dans notre agenda.</p>
                <Link to="/rendez-vous" className="inline-flex items-center gap-2 bg-teal-700 hover:bg-teal-800 text-white font-semibold rounded-full px-5 py-2.5 transition-colors">
                  Prendre rendez-vous
                </Link>
              </div>
              )}

              <div className="bg-stone-100 rounded-lg p-5">
                <h3 className="font-semibold text-slate-800 mb-2">Zone de service</h3>
                <p className="text-slate-600 text-sm">Nous offrons nos services partout au Québec, 100 % en ligne, en français. Consultations virtuelles disponibles.</p>
              </div>
            </div>

            {/* Formulaires avec onglets */}
            <div>
              <div className="flex mb-6 bg-stone-100 rounded-lg p-1" data-testid="contact-tabs">
                <button
                  onClick={() => setActiveTab('message')}
                  className={`flex-1 py-2.5 px-4 rounded-md text-sm font-medium transition-all ${
                    activeTab === 'message' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                  data-testid="tab-message"
                >
                  Envoyer un message
                </button>
                <button
                  onClick={() => setActiveTab('cv')}
                  className={`flex-1 py-2.5 px-4 rounded-md text-sm font-medium transition-all ${
                    activeTab === 'cv' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                  data-testid="tab-cv"
                >
                  Envoyer un CV
                </button>
              </div>

              {activeTab === 'message' && (
                <Card className="shadow-xl border-stone-200" data-testid="contact-form-card">
                  <CardHeader className="bg-stone-50 border-b border-stone-200">
                    <CardTitle className="text-xl text-slate-800">Envoyez-nous un message</CardTitle>
                  </CardHeader>
                  <CardContent className="p-6">
                    <form onSubmit={handleSubmit} className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="nom">Nom complet *</Label>
                          <Input id="nom" name="nom" value={formData.nom} onChange={handleInputChange} required placeholder="Votre nom" className="bg-white border-stone-300" data-testid="contact-nom" />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="email">Courriel *</Label>
                          <Input id="email" name="email" type="email" value={formData.email} onChange={handleInputChange} required placeholder="votre@courriel.ca" className="bg-white border-stone-300" data-testid="contact-email" />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="telephone">Téléphone</Label>
                        <Input id="telephone" name="telephone" value={formData.telephone} onChange={handleInputChange} placeholder="514-000-0000" className="bg-white border-stone-300" data-testid="contact-phone" />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="sujet">Sujet *</Label>
                        <Input id="sujet" name="sujet" value={formData.sujet} onChange={handleInputChange} required placeholder="Votre sujet" className="bg-white border-stone-300" data-testid="contact-sujet" />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="message">Message *</Label>
                        <Textarea id="message" name="message" value={formData.message} onChange={handleInputChange} required rows={5} placeholder="Décrivez votre demande..." className="bg-white border-stone-300" data-testid="contact-message" />
                      </div>
                      <Button type="submit" disabled={isSubmitting} className="w-full bg-teal-700 hover:bg-teal-800 text-white py-3 text-lg rounded-lg" data-testid="contact-submit">
                        {isSubmitting ? 'Envoi...' : <><Send className="mr-2 h-5 w-5" /> Envoyer</>}
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              )}

              {activeTab === 'cv' && (
                <Card className="shadow-xl border-stone-200" data-testid="cv-carrieres-card">
                  <CardContent className="p-8 text-center space-y-4">
                    <p className="text-slate-700">Vous souhaitez offrir vos services de dessin ? Dessinateurs, technologues et autres pros du bâtiment sont les bienvenus. Il s'agit de contrats à la pige (freelance), 100 % en ligne.</p>
                    <Link to="/carrieres" className="inline-flex items-center gap-2 bg-teal-700 hover:bg-teal-800 text-white font-semibold rounded-full px-5 py-2.5 transition-colors" data-testid="lien-carrieres">
                      Voir la page Carrières et postuler
                    </Link>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Contact;
