import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Badge } from '../../components/ui/badge';
import { Loader2, Mail, Phone, ChevronDown, ChevronUp, CalendarDays, Paperclip, FileText, Printer } from 'lucide-react';
import { imprimerFiche } from '../../lib/imprimerFiche';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Suivi d'un partenaire : un seul statut de fin, « Dossier fermé » (rien n'est effacé)
const SUIVI_STYLE = {
  Nouveau: 'bg-amber-100 text-amber-900',
  'Partenaire actif': 'bg-green-100 text-green-800',
  'Dossier fermé': 'bg-stone-200 text-stone-700',
};

const TYPE_LABEL = { echeance: 'Devis à envoyer', rappel: 'Rappel', 'rendez-vous': 'Rendez-vous', demande: 'Nouvelle demande' };

const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` });
const jourLisible = (j) => (j ? new Date(`${j}T12:00`).toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' }) : '');
const dateLisible = (d) => (d ? new Date(d.endsWith('Z') || d.includes('+') ? d : `${d}Z`).toLocaleDateString('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

const ListeFichiers = ({ fichiers }) => (
  <ul className="space-y-1">
    {fichiers.map((f, i) => (
      <li key={`${f.filename}-${i}`} className="flex items-center gap-2 text-sm">
        <Paperclip className="w-4 h-4 text-stone-500 shrink-0" />
        {f.url
          ? <a href={f.url} target="_blank" rel="noopener noreferrer" className="underline break-all">{f.filename}</a>
          : <span className="break-all">{f.filename} <span className="text-xs text-stone-500">(dans le courriel reçu)</span></span>}
      </li>
    ))}
  </ul>
);

// Espace Pro de l'admin : les partenaires entrepreneurs, leurs fichiers, leurs devis et ce qui arrive cette semaine
// Noémie confie un dossier Pro à l'équipe ; l'équipe ne voit que les dossiers confiés
const estAdmin = () => {
  try { return JSON.parse(localStorage.getItem('adminUser') || '{}').role === 'admin'; } catch { return false; }
};

const PartenairesManager = ({ onOpen }) => {
  const admin = estAdmin();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [partenaires, setPartenaires] = useState([]);
  const [semaine, setSemaine] = useState([]);
  const [suivis, setSuivis] = useState(['Nouveau', 'Partenaire actif', 'Dossier fermé']);
  const [ouvert, setOuvert] = useState(null);
  const [notes, setNotes] = useState({});
  const [rappel, setRappel] = useState({ titre: '', jour: new Date().toISOString().slice(0, 10) });
  const [voirFermes, setVoirFermes] = useState(false);

  const charger = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/partenaires`, { headers: headers() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Erreur');
      setPartenaires(data.data || []);
      setSemaine(data.semaine || []);
      if (data.suivis) setSuivis(data.suivis);
    } catch {
      toast({ title: 'Erreur', description: "L'Espace Pro n'a pas pu se charger.", variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { charger(); }, [charger]);

  const modifier = async (cle, champs, message) => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/partenaires/${encodeURIComponent(cle)}`, {
        method: 'PUT', headers: headers(), body: JSON.stringify(champs),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || 'Erreur');
      toast({ title: message });
      charger();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const ajouterRappel = async (cle) => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/partenaires/${encodeURIComponent(cle)}/rappel`, {
        method: 'POST', headers: headers(), body: JSON.stringify(rappel),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || 'Erreur');
      toast({ title: 'Rappel ajouté à l’agenda' });
      setRappel({ titre: '', jour: rappel.jour });
      charger();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-stone-700" /></div>;
  }

  const actifs = partenaires.filter(p => p.suivi !== 'Dossier fermé');
  const fermes = partenaires.filter(p => p.suivi === 'Dossier fermé');
  const affiches = voirFermes ? partenaires : actifs;

  return (
    <div className="space-y-6" data-testid="partenaires-manager">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Espace Pro</h2>
        <p className="text-gray-600 mt-1">
          Vos partenaires entrepreneurs : leurs coordonnées, leurs fichiers, leurs demandes de devis et ce qui arrive cette semaine.
          Un partenaire apparaît ici dès qu'il remplit « Devenir partenaire » sur le site.
        </p>
      </div>

      <Card>
        <CardContent className="p-4 space-y-3">
          <h3 className="text-lg font-semibold flex items-center gap-2"><CalendarDays className="w-5 h-5" /> Cette semaine</h3>
          {semaine.length === 0 ? (
            <p className="text-gray-500 text-sm">Rien de prévu avec vos partenaires cette semaine.</p>
          ) : (
            <ul className="divide-y">
              {semaine.map((s, i) => (
                <li key={`${s.cle}-${s.jour}-${i}`} className="py-2 flex flex-wrap items-center gap-2 text-sm">
                  <span className="w-44 shrink-0 capitalize text-stone-600">{jourLisible(s.jour)}{s.heure ? ` à ${s.heure}` : ''}</span>
                  <button type="button" className="font-medium underline" onClick={() => setOuvert(s.cle)}>{s.entreprise}</button>
                  <span>{s.titre}</span>
                  <Badge className="bg-stone-100 text-stone-700">{TYPE_LABEL[s.type] || s.type}</Badge>
                  {s.enRetard && <Badge className="bg-red-100 text-red-800">En retard</Badge>}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold">Partenaires ({actifs.length})</h3>
          {fermes.length > 0 && (
            <Button size="sm" variant="outline" onClick={() => setVoirFermes(!voirFermes)}>
              {voirFermes ? 'Cacher les dossiers fermés' : `Voir les dossiers fermés (${fermes.length})`}
            </Button>
          )}
        </div>

        {affiches.length === 0 && (
          <p className="text-gray-500">
            {admin ? 'Aucun partenaire pour le moment.' : 'Aucun dossier Pro ne vous a été confié pour le moment. Noémie vous les confie un à un.'}
          </p>
        )}

        {affiches.map(p => {
          const estOuvert = ouvert === p.cle;
          const prochain = p.semaine[0];
          const devisOuverts = p.devis.filter(d => d.statut !== 'Dossier fermé');
          return (
            <Card key={p.cle}>
              <CardContent className="p-4 space-y-3">
                <button type="button" className="w-full flex items-start justify-between gap-3 text-left" onClick={() => setOuvert(estOuvert ? null : p.cle)}>
                  <div>
                    <p className="font-semibold">{p.entreprise || p.contact}</p>
                    <p className="text-sm text-stone-600">
                      {p.contact} · {devisOuverts.length} devis en cours · {p.fichiers.length} fichier{p.fichiers.length > 1 ? 's' : ''}
                    </p>
                    {prochain && <p className="text-sm mt-1">Prochain : {jourLisible(prochain.jour)}, {prochain.titre}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {admin && p.confie && <Badge className="bg-violet-100 text-violet-800">Confié à l'équipe</Badge>}
                    <Badge className={SUIVI_STYLE[p.suivi] || ''}>{p.suivi}</Badge>
                    {estOuvert ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </button>

                {estOuvert && (
                  <div className="space-y-5 border-t pt-4">
                    <div>
                      <Button size="sm" variant="outline" onClick={() => {
                        const ok = imprimerFiche({
                          titre: `Demande Pro — ${p.entreprise || p.contact}`,
                          sousTitre: `Suivi : ${p.suivi}`,
                          sections: [
                            { titre: 'Entrepreneur', lignes: [
                              ['Entreprise', p.entreprise], ['Personne contact', p.contact], ['Courriel', p.email],
                              ['Téléphone', p.telephone], ['Partenaire depuis le', dateLisible(p.premiereDemande)],
                            ] },
                            ...p.demandes.map((m, i) => ({ titre: `Message ${i + 1} — ${dateLisible(m.date)}`, texte: m.message || '(sans message)' })),
                            { titre: 'Fichiers reçus', liste: p.fichiers.map(f => f.filename) },
                            { titre: 'Demandes de devis', liste: p.devis.map(d => [dateLisible(d.date), d.projet, d.adresse, d.statut].filter(Boolean).join(' · ')) },
                            { titre: 'Notes de suivi', texte: p.notes },
                          ],
                        });
                        if (!ok) toast({ title: 'Fenêtre bloquée', description: 'Autorisez les fenêtres pour ce site.', variant: 'destructive' });
                      }}>
                        <Printer className="w-4 h-4 mr-1" /> Imprimer / PDF
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-4 text-sm">
                      <a href={`mailto:${p.email}`} className="flex items-center gap-1 underline"><Mail className="w-4 h-4" />{p.email}</a>
                      {p.telephone && <a href={`tel:${p.telephone}`} className="flex items-center gap-1 underline"><Phone className="w-4 h-4" />{p.telephone}</a>}
                      <span className="text-stone-500">Partenaire depuis le {dateLisible(p.premiereDemande)}</span>
                    </div>

                    {admin && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-violet-50 p-3">
                        <p className="text-sm flex-1 min-w-[12rem]">
                          {p.confie ? "L'équipe voit ce dossier (coordonnées, fichiers, devis)." : "L'équipe ne voit pas ce dossier."}
                        </p>
                        <Button size="sm" variant={p.confie ? 'outline' : 'default'}
                          onClick={() => modifier(p.cle, { confie: !p.confie }, p.confie ? "Dossier retiré à l'équipe" : "Dossier confié à l'équipe")}>
                          {p.confie ? "Retirer à l'équipe" : "Confier à l'équipe"}
                        </Button>
                      </div>
                    )}

                    <div className="space-y-2">
                      <p className="text-sm font-medium">Suivi</p>
                      <div className="flex flex-wrap gap-2">
                        {suivis.map(s => (
                          <Button key={s} size="sm" variant={p.suivi === s ? 'default' : 'outline'}
                            className={p.suivi === s ? 'bg-stone-900 hover:bg-stone-800' : ''}
                            onClick={() => p.suivi !== s && modifier(p.cle, { suivi: s }, `Suivi : ${s}`)}>
                            {s}
                          </Button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-sm font-medium">Ce qui arrive cette semaine</p>
                      {p.semaine.length === 0 ? <p className="text-sm text-stone-500">Rien de prévu.</p> : (
                        <ul className="space-y-1 text-sm">
                          {p.semaine.map((s, i) => (
                            <li key={i} className="flex flex-wrap gap-2">
                              <span className="capitalize text-stone-600">{jourLisible(s.jour)}{s.heure ? ` à ${s.heure}` : ''}</span>
                              <span>{s.titre}</span>
                              {s.enRetard && <Badge className="bg-red-100 text-red-800">En retard</Badge>}
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Input className="max-w-xs" placeholder="Rappel (ex. : relancer pour les plans)" value={rappel.titre}
                          onChange={e => setRappel({ ...rappel, titre: e.target.value })} />
                        <Input type="date" className="w-40" value={rappel.jour} onChange={e => setRappel({ ...rappel, jour: e.target.value })} />
                        <Button size="sm" variant="outline" disabled={!rappel.titre.trim()} onClick={() => ajouterRappel(p.cle)}>Ajouter à l'agenda</Button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-sm font-medium flex items-center gap-1"><FileText className="w-4 h-4" /> Demandes de devis ({p.devis.length})</p>
                      {p.devis.length === 0 ? (
                        <p className="text-sm text-stone-500">Aucune demande de devis avec ce courriel pour le moment.</p>
                      ) : (
                        <ul className="space-y-1 text-sm">
                          {p.devis.map(d => (
                            <li key={d.id} className="flex flex-wrap gap-2 items-center">
                              <span className="text-stone-600">{dateLisible(d.date)}</span>
                              <span className="font-medium">{d.projet}</span>
                              {d.adresse && <span className="text-stone-600">{d.adresse}</span>}
                              <Badge className="bg-stone-100 text-stone-800">{d.statut}</Badge>
                              {d.devisPromisLe && <span className="text-stone-600">devis promis le {dateLisible(d.devisPromisLe)}</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                      {p.devis.length > 0 && onOpen && (
                        <Button size="sm" variant="outline" onClick={() => onOpen('devis')}>Ouvrir les demandes de devis</Button>
                      )}
                    </div>

                    <div className="space-y-2">
                      <p className="text-sm font-medium">Fichiers reçus ({p.fichiers.length})</p>
                      {p.fichiers.length === 0 ? <p className="text-sm text-stone-500">Aucun fichier.</p> : <ListeFichiers fichiers={p.fichiers} />}
                    </div>

                    <div className="space-y-2">
                      <p className="text-sm font-medium">Messages reçus ({p.demandes.length})</p>
                      {p.demandes.map((m, i) => (
                        <div key={i} className="rounded border border-stone-200 p-3 text-sm">
                          <p className="text-stone-500 mb-1">{dateLisible(m.date)}</p>
                          <p className="whitespace-pre-wrap">{m.message || '(sans message)'}</p>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2">
                      <p className="text-sm font-medium">Vos notes</p>
                      <textarea className="w-full min-h-[80px] rounded border border-stone-300 p-2 text-sm"
                        value={notes[p.cle] ?? p.notes}
                        onChange={e => setNotes({ ...notes, [p.cle]: e.target.value })}
                        placeholder="Ex. : fait surtout des jumelés, préfère le DWG" />
                      <Button size="sm" className="bg-stone-900 hover:bg-stone-800"
                        disabled={(notes[p.cle] ?? p.notes) === p.notes}
                        onClick={() => modifier(p.cle, { notes: notes[p.cle] }, 'Notes enregistrées')}>
                        Enregistrer les notes
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </section>
    </div>
  );
};

export default PartenairesManager;
