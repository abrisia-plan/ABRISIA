import React, { useState, useEffect } from 'react';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Loader2, Save, Send, RotateCcw } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// La page en deux parties claires : ce que le site envoie tout seul, et vos modèles.
// Chaque courriel = une carte, avec quand il part, puis son objet et ses textes.
const SECTIONS = [
  {
    titre: '1. Envoyés automatiquement par le site',
    aide: 'Vous n\'avez rien à faire : le site les envoie au bon moment.',
    courriels: [
      { titre: 'Confirmation de demande de devis', quand: 'Part tout seul quand un client remplit le formulaire de devis.',
        champs: [['confirmation_rappel', 'Phrase sur le moyen de communication']] },
      { titre: 'Dépôt reçu', quand: 'Part tout seul quand vous mettez le statut « Dépôt reçu (50 %) » dans une demande de devis.',
        champs: [['depot_objet', 'Objet'], ['depot_intro', 'Début (pour tous)'],
          ['depot_permis', 'Suite si forfait « Plan pour permis »'], ['depot_complet', 'Suite si forfait « Plan complet »'],
          ['depot_sur_mesure', 'Suite si forfait « Sur mesure »']] },
    ],
  },
  {
    titre: '2. Vos modèles pour écrire aux clients',
    aide: 'Ils apparaissent dans le bouton « Envoyer un courriel » d\'une demande de devis. Vous pouvez toujours les modifier avant d\'envoyer.',
    courriels: [
      { titre: 'Premier contact', quand: 'Pour répondre à une nouvelle demande.',
        champs: [['modele_contact_objet', 'Objet'], ['modele_contact', 'Texte']] },
      { titre: 'Soumission', quand: 'Pour envoyer votre prix.',
        champs: [['modele_soumission_objet', 'Objet'], ['modele_soumission', 'Texte']] },
      { titre: 'Relance', quand: 'Quand le client ne répond pas.',
        champs: [['modele_relance_objet', 'Objet'], ['modele_relance', 'Texte']] },
      { titre: 'Discuter du prix', quand: 'Quand le client trouve le prix trop élevé : on propose des options pour s\'entendre.',
        champs: [['modele_prix_objet', 'Objet'], ['modele_prix', 'Texte']] },
      { titre: 'Contrat', quand: 'Quand le client accepte la soumission.',
        champs: [['modele_contrat_objet', 'Objet'], ['modele_contrat', 'Texte']] },
      { titre: 'Révision reçue', quand: 'Quand le client demande des modifications aux plans.',
        champs: [['modele_revision_recue_objet', 'Objet'], ['modele_revision_recue', 'Texte']] },
      { titre: 'Plans révisés prêts', quand: 'Quand vous envoyez la nouvelle version.',
        champs: [['modele_revision_prete_objet', 'Objet'], ['modele_revision_prete', 'Texte']] },
      { titre: 'Plans finaux', quand: 'Quand les plans sont terminés et prêts pour la ville.',
        champs: [['modele_plans_finaux_objet', 'Objet'], ['modele_plans_finaux', 'Texte']] },
      { titre: 'Rappel de paiement', quand: 'Quand une facture n\'est pas encore payée.',
        champs: [['modele_paiement_objet', 'Objet'], ['modele_paiement', 'Texte']] },
      { titre: 'Remerciement', quand: 'À la fin du projet, avec la demande d\'avis Google.',
        champs: [['modele_merci_objet', 'Objet'], ['modele_merci', 'Texte']] },
    ],
  },
];

const EmailTextsManager = () => {
  const { toast } = useToast();
  const [texts, setTexts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const headers = () => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${localStorage.getItem('authToken')}`,
  });

  useEffect(() => {
    fetch(`${BACKEND_URL}/api/admin/email-texts`, { headers: headers() })
      .then(res => res.json())
      .then(data => setTexts(data.data || []))
      .catch(() => toast({ title: 'Erreur', description: 'Impossible de charger les textes des courriels', variant: 'destructive' }))
      .finally(() => setLoading(false));
  }, []);

  const setValue = (key, value) => setTexts(prev => prev.map(t => (t.key === key ? { ...t, value } : t)));

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/email-texts`, {
        method: 'PUT',
        headers: headers(),
        body: JSON.stringify(Object.fromEntries(texts.map(t => [t.key, t.value]))),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error();
      setTexts(data.data);
      toast({ title: 'Enregistré', description: 'Les prochains courriels utiliseront ces textes.' });
    } catch {
      toast({ title: 'Erreur', description: "Les textes n'ont pas été enregistrés", variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-teal-700" />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="email-texts-manager">
      <div>
        <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <Send className="w-6 h-6 text-teal-700" /> Courriels aux clients
        </h2>
        <p className="text-gray-600 mt-1">
          Tous les textes que vos clients reçoivent, au même endroit. Une ligne vide sépare deux paragraphes.
        </p>
        <p className="text-gray-600 mt-2 text-sm">
          Mots remplacés tout seuls : <strong>{'{prenom}'}</strong> = prénom du client · <strong>{'{moyen}'}</strong> = téléphone,
          courriel ou texto · <strong>{'{projet}'}</strong> = son type de projet (modèles seulement).
          Les guides PDF sont ajoutés en liens selon le forfait.
        </p>
      </div>

      {SECTIONS.map((section) => (
        <section key={section.titre} className="space-y-4">
          <div className="border-b pb-2">
            <h3 className="text-xl font-semibold text-gray-900">{section.titre}</h3>
            <p className="text-sm text-gray-600">{section.aide}</p>
          </div>
          {section.courriels.map((c) => (
            <Card key={c.titre}>
              <CardContent className="p-4 space-y-3">
                <div>
                  <p className="font-semibold text-gray-900">{c.titre}</p>
                  <p className="text-xs text-gray-500">{c.quand}</p>
                </div>
                {c.champs.map(([key, nom]) => {
                  const t = texts.find(x => x.key === key);
                  if (!t) return null;
                  const court = key.endsWith('_objet');
                  return (
                    <div key={key} className="space-y-1">
                      <div className="flex items-center justify-between gap-3">
                        <label htmlFor={`email-${key}`} className="text-sm font-medium text-gray-700">{nom}</label>
                        {t.value !== t.default && (
                          <Button type="button" variant="ghost" size="sm" onClick={() => setValue(key, t.default)}>
                            <RotateCcw className="w-4 h-4 mr-1" /> Texte d'origine
                          </Button>
                        )}
                      </div>
                      {court ? (
                        <input id={`email-${key}`} value={t.value} onChange={(e) => setValue(key, e.target.value)}
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                      ) : (
                        <textarea id={`email-${key}`} value={t.value} onChange={(e) => setValue(key, e.target.value)}
                          rows={Math.min(10, Math.max(3, Math.ceil(t.value.length / 90) + 1))}
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ))}
        </section>
      ))}

      <Button onClick={save} disabled={saving} className="bg-teal-700 hover:bg-teal-800">
        {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
        Enregistrer
      </Button>
    </div>
  );
};

export default EmailTextsManager;
