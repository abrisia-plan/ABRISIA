import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { Textarea } from '../../components/ui/textarea';
import { Input } from '../../components/ui/input';
import { Loader2, Check, X, Bot, Pencil } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

// Heures d'envoi aux clients (heure du Québec) : 8 h à 20 h
const heureCorrecte = () => {
  try {
    const h = Number(new Intl.DateTimeFormat('fr-CA', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Toronto' }).format(new Date()).replace(/\D/g, ''));
    return h >= 8 && h < 20;
  } catch { return true; }
};

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const NOMS_GUIDES = { guide_1: 'Guide 1 : Avant votre devis', guide_2: 'Guide 2 : Démarrage du contrat', guide_3: 'Guide 3 : Votre projet et votre municipalité', croquis: 'Guide de croquis', appareils: 'Guide des appareils', fiche_choix: 'Fiche de choix (sur mesure)' };
const TYPES = {
  remerciement: { label: 'Remerciement (non)', couleur: 'bg-slate-100 text-slate-700' },
  soumission: { label: 'Soumission', couleur: 'bg-indigo-100 text-indigo-800' },
  premier_contact: { label: 'Premier contact', couleur: 'bg-sky-100 text-sky-800' },
  relance: { label: 'Relance', couleur: 'bg-amber-100 text-amber-800' },
  contrat: { label: 'Contrat', couleur: 'bg-emerald-100 text-emerald-800' },
  demande: { label: 'À votre demande', couleur: 'bg-teal-100 text-teal-800' },
  marketing: { label: 'Publication Facebook', couleur: 'bg-amber-100 text-amber-900' },
};

// « À approuver » : ce que les robots ont préparé. Rien ne part sans un clic « Approuver ».
const AApprouverManager = () => {
  const { toast } = useToast();
  const [actions, setActions] = useState([]);
  const [journal, setJournal] = useState([]);
  const [programmes, setProgrammes] = useState([]);
  const [sauvegardes, setSauvegardes] = useState([]);
  const [textesSauves, setTextesSauves] = useState({});
  const [loading, setLoading] = useState(true);
  const [occupe, setOccupe] = useState(null);
  const [edition, setEdition] = useState({});

  const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` });

  const charger = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/robots/a-approuver`, { headers: headers() });
      const data = await res.json();
      setActions(data.data?.actions || []);
      setJournal(data.data?.journal || []);
      setProgrammes(data.data?.programmes || []);
      setSauvegardes(data.data?.sauvegardes || []);
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de charger. Le serveur se réveille peut-être : réessayez dans une minute.', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { charger(); }, [charger]);

  const [sujetMarketing, setSujetMarketing] = useState('');
  // Réglages des robots : on coche, puis on clique « Enregistrer »
  const [reglages, setReglages] = useState(null);
  const [reglagesSauves, setReglagesSauves] = useState(null);
  useEffect(() => {
    fetch(`${BACKEND_URL}/api/admin/robots/reglages`, { headers: headers() }).then(r => (r.ok ? r.json() : null))
      .then(d => { if (d) { const r = { envoi_auto_simple: !!d.data?.envoi_auto_simple, reponses_auto: !!d.data?.reponses_auto }; setReglages(r); setReglagesSauves(r); } })
      .catch(() => {});
  }, []); // eslint-disable-line
  const enregistrerReglages = async () => {
    setOccupe('reglages');
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/robots/reglages`, { method: 'PUT', headers: headers(), body: JSON.stringify(reglages) });
      if (!res.ok) throw new Error();
      setReglagesSauves(reglages);
      toast({ title: '✅ Réglages enregistrés' });
    } catch {
      toast({ title: 'Erreur', description: 'Réessayez dans une minute.', variant: 'destructive' });
    } finally {
      setOccupe(null);
    }
  };
  // Ce que le Robot Vendeur a appris des corrections de Noémie
  const [lecons, setLecons] = useState([]);
  const chargerLecons = () => fetch(`${BACKEND_URL}/api/admin/robots/lecons`, { headers: headers() })
    .then(r => (r.ok ? r.json() : null)).then(d => d && setLecons(d.data || [])).catch(() => {});
  useEffect(() => { chargerLecons(); }, []); // eslint-disable-line
  // Journal des robots : Noémie peut enlever une ligne ou tout effacer
  const admin = (() => { try { return JSON.parse(localStorage.getItem('adminUser') || '{}').role === 'admin'; } catch { return false; } })();
  const enleverLigne = async (j) => {
    const res = await fetch(`${BACKEND_URL}/api/admin/robots/journal/${j.id}`, { method: 'DELETE', headers: headers() }).catch(() => null);
    if (res && res.ok) setJournal(prev => prev.filter(x => x.id !== j.id));
  };
  const effacerJournal = async () => {
    if (!window.confirm('Effacer tout le journal des robots ? Les courriels à approuver ne sont pas touchés.')) return;
    const res = await fetch(`${BACKEND_URL}/api/admin/robots/journal`, { method: 'DELETE', headers: headers() }).catch(() => null);
    if (res && res.ok) setJournal([]);
  };
  const oublierLecon = async (l) => {
    if (!window.confirm('Le robot oubliera cette consigne. Continuer ?')) return;
    await fetch(`${BACKEND_URL}/api/admin/robots/lecons/${l.id}`, { method: 'DELETE', headers: headers() }).catch(() => {});
    setLecons(prev => prev.filter(x => x.id !== l.id));
  };
  // Aperçu : le courriel exactement comme le client le recevra, avant d'approuver
  const [apercu, setApercu] = useState(null);
  const voirApercu = async (a) => {
    setOccupe(a.id);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/robots/actions/${a.id}/apercu`, {
        method: 'POST', headers: headers(), body: JSON.stringify({ objet: champ(a, 'objet'), texte: champ(a, 'texte') }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || 'Erreur');
      setApercu({ ...d, action: a });
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe(null);
    }
  };
  // Publications : sauvegarder pour plus tard, marquer publiée, retirer
  const actionPublication = async (id, verbe, body, titre) => {
    setOccupe(id);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/robots/publications/${id}/${verbe}`, { method: 'POST', headers: headers(), body: JSON.stringify(body || {}) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || 'Erreur');
      toast({ title: titre });
      charger();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe(null);
    }
  };
  // Robot Vendeur : Noémie choisit le client et dit ce qu'elle veut ; il prépare le courriel ici
  const [clients, setClients] = useState([]);
  const [clientVendeur, setClientVendeur] = useState('');
  const [demandeVendeur, setDemandeVendeur] = useState('');
  useEffect(() => {
    fetch(`${BACKEND_URL}/api/admin/robots/clients`, { headers: headers() }).then(r => (r.ok ? r.json() : null))
      .then(d => d && setClients(d.data || [])).catch(() => {});
  }, []); // eslint-disable-line
  const demanderVendeur = async () => {
    setOccupe('vendeur');
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/robots/demander`, {
        method: 'POST', headers: headers(), body: JSON.stringify({ devis_id: clientVendeur, instruction: demandeVendeur }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Erreur');
      toast({ title: '🤖 ' + data.message });
      setDemandeVendeur('');
      charger();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe(null);
    }
  };

  const demanderMarketing = async () => {
    setOccupe('marketing');
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/robots/marketing`, { method: 'POST', headers: headers(), body: JSON.stringify({ sujet: sujetMarketing }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Erreur');
      toast({ title: '📣 ' + data.message });
      setSujetMarketing('');
      charger();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe(null);
    }
  };

  const champ = (a, cle) => (edition[a.id]?.[cle] ?? a[cle]);
  const modifier = (a, cle, valeur) => setEdition(prev => ({ ...prev, [a.id]: { ...prev[a.id], [cle]: valeur } }));

  // Consigne au robot (réécrire), ou raison du refus (il prépare une nouvelle version)
  const [consigne, setConsigne] = useState({});

  const envoyer = async (a, verbe, body, titre) => {
    setOccupe(a.id);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/robots/actions/${a.id}/${verbe}`, {
        method: 'POST', headers: headers(), body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.detail || 'Erreur');
      toast({ title: data.programme ? '🕗 Approuvé, envoi le matin' : titre, description: data.message || a.client });
      chargerLecons();
      setEdition(prev => ({ ...prev, [a.id]: undefined }));
      setConsigne(prev => ({ ...prev, [a.id]: '' }));
      charger();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe(null);
    }
  };

  // Approuvé par erreur : tant qu'il n'est pas parti, le courriel revient dans « à approuver »
  const annulerEnvoi = async (p) => {
    if (!window.confirm(`Annuler l'envoi à ${p.client} ? Le courriel ne partira pas et reviendra dans « à approuver ».`)) return;
    setOccupe(p.id);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/robots/actions/${p.id}/annuler`, { method: 'POST', headers: headers() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Erreur');
      toast({ title: '✋ Envoi annulé', description: data.message });
      charger();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe(null);
    }
  };

  // Un courriel programmé pour 8 h part tout de suite (ex. un test à soi-même)
  const envoyerMaintenant = async (p) => {
    if (!window.confirm(`Envoyer maintenant à ${p.client}, sans attendre 8 h ?`)) return;
    setOccupe(p.id);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/robots/actions/${p.id}/envoyer-maintenant`, { method: 'POST', headers: headers() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Erreur');
      toast({ title: '✅ Envoyé', description: data.message });
      charger();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe(null);
    }
  };

  const decider = (a, verbe) => {
    if (verbe === 'approuver') {
      // Pour ne jamais envoyer par erreur : on demande une confirmation
      if (!window.confirm(`Envoyer ce courriel à ${a.client || 'ce client'} ?${heureCorrecte() ? '' : ' (il partira à 8 h)'}`)) return;
      return envoyer(a, 'approuver', { objet: champ(a, 'objet'), texte: champ(a, 'texte') }, '✅ Envoyé au client');
    }
    const raison = (consigne[a.id] || '').trim();
    if (!window.confirm(raison
      ? 'Refuser ? Rien ne sera envoyé. Le robot va préparer une nouvelle version selon ce que vous avez écrit.'
      : 'Refuser ? Rien ne sera envoyé au client. (Astuce : écrivez d\'abord pourquoi, et le robot fera une nouvelle version.)')) return;
    return envoyer(a, 'refuser', { raison }, raison ? '🔄 Nouvelle version préparée' : 'Refusé');
  };

  const reviser = (a) => {
    const instruction = (consigne[a.id] || '').trim();
    if (!instruction) return toast({ title: 'Écrivez d\'abord ce que le robot doit changer.' });
    return envoyer(a, 'reviser', { instruction }, '🤖 Le robot a réécrit le courriel');
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-teal-700" /></div>;

  return (
    <div className="space-y-8" data-testid="a-approuver">
      <div>
        <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Check className="w-6 h-6 text-teal-700" /> Mes robots : à approuver</h2>
        <p className="text-gray-600 mt-1">
          Les robots préparent, vous approuvez. Relisez, modifiez si vous voulez, puis cliquez « Approuver ». Les courriels partent entre 8 h et 20 h : approuvés le soir ou la nuit, ils partent tout seuls à 8 h.
          Rien ne part chez un client sans votre clic. Les courriels partent de contact@abrisia-plan.ca, signés « Le service des devis ».
        </p>
      </div>

      {reglages && (
        <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-4 text-sm space-y-3" data-testid="reglages-robots">
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={reglages.reponses_auto} onChange={e => setReglages(r => ({ ...r, reponses_auto: e.target.checked }))} className="mt-1 w-4 h-4 accent-teal-700" data-testid="reponses-auto" />
            <span><strong>Réponses automatiques : le Robot Vendeur envoie ses courriels tout seul.</strong>
              <span className="block text-slate-600">Le premier contact, les relances et le courriel du contrat partent sans attendre votre clic, entre 8 h et 20 h. Décoché : tout attend votre approbation.</span></span>
          </label>
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={reglages.envoi_auto_simple} onChange={e => setReglages(r => ({ ...r, envoi_auto_simple: e.target.checked }))} className="mt-1 w-4 h-4 accent-teal-700" />
            <span><strong>Projet simple : le Robot Vendeur envoie la soumission tout seul.</strong>
              <span className="block text-slate-600">Seulement pour le Plan pour permis ou le Plan complet, avec un prix de votre grille et rien de compliqué. Les projets sur mesure ou compliqués attendent toujours votre approbation (appel avant).</span></span>
          </label>
          <div className="flex items-center gap-3">
            <Button size="sm" onClick={enregistrerReglages} disabled={occupe === 'reglages' || JSON.stringify(reglages) === JSON.stringify(reglagesSauves)} className="bg-teal-700 hover:bg-teal-800" data-testid="enregistrer-reglages">
              {occupe === 'reglages' && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Enregistrer
            </Button>
            {JSON.stringify(reglages) !== JSON.stringify(reglagesSauves) && <span className="text-xs text-amber-700">Pas encore enregistré</span>}
          </div>
        </div>
      )}

      <Card className="border-teal-200 bg-teal-50/60" data-testid="robot-vendeur">
        <CardContent className="p-4 space-y-2">
          <p className="font-semibold text-slate-800">🤖 Robot Vendeur : dites-lui quoi écrire</p>
          <p className="text-xs text-slate-600">Choisissez le client : il sait où il est rendu, part de votre courriel de base, le personnalise avec son profil (sa demande, ses messages, vos notes, vos prix) et fait ses propositions de vendeur. Vos précisions sont facultatives.</p>
          <select value={clientVendeur} onChange={e => setClientVendeur(e.target.value)} className="w-full rounded-md border border-input bg-white px-3 py-2 text-sm" data-testid="vendeur-client">
            <option value="">Choisir le client…</option>
            {clients.map(c => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
          <Textarea value={demandeVendeur} onChange={e => setDemandeVendeur(e.target.value)} rows={3} className="bg-white" data-testid="vendeur-demande"
            placeholder="Vos précisions (facultatif). Ex. : Réponds-lui qu'on peut faire son garage 34x28 avec comble habitable et salle de bain, et envoie-lui sa soumission." />
          <Button onClick={demanderVendeur} disabled={occupe === 'vendeur' || !clientVendeur} className="bg-teal-700 hover:bg-teal-800">
            {occupe === 'vendeur' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Bot className="w-4 h-4 mr-2" />} Préparer le courriel
          </Button>
        </CardContent>
      </Card>

      <Card className="border-amber-200 bg-amber-50/60">
        <CardContent className="p-4 space-y-2">
          <p className="font-semibold text-slate-800">📣 Robot Marketing : une publication Facebook</p>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input value={sujetMarketing} onChange={e => setSujetMarketing(e.target.value)} className="bg-white"
              placeholder="Un sujet (facultatif). Laissez vide : il choisit lui-même le meilleur sujet du moment." />
            <Button onClick={demanderMarketing} disabled={occupe === 'marketing'} className="bg-amber-700 hover:bg-amber-800 whitespace-nowrap">
              {occupe === 'marketing' && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Préparer la publication
            </Button>
          </div>
        </CardContent>
      </Card>

      {sauvegardes.length > 0 && (
        <Card className="border-amber-200" data-testid="sauvegardes">
          <CardContent className="p-4 space-y-3 text-sm">
            <p className="font-semibold text-slate-800">💾 Mes publications sauvegardées ({sauvegardes.length})</p>
            {sauvegardes.map(p => (
              <details key={p.id} className="border-t border-amber-100 pt-2">
                <summary className="cursor-pointer font-medium text-slate-700">{p.objet.replace(/^Publication : /, '')}</summary>
                <Textarea value={textesSauves[p.id] ?? p.texte} onChange={e => setTextesSauves(t => ({ ...t, [p.id]: e.target.value }))} rows={6} className="mt-2 bg-white" />
                <div className="flex flex-wrap gap-6 mt-2">
                  <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(textesSauves[p.id] ?? p.texte); toast({ title: 'Texte copié : collez-le sur votre page Facebook' }); }}>Copier le texte</Button>
                  <Button size="sm" variant="outline" onClick={() => actionPublication(p.id, 'enregistrer', { texte: textesSauves[p.id] ?? p.texte }, '✅ Changements enregistrés')} disabled={occupe === p.id || (textesSauves[p.id] ?? p.texte) === p.texte}>Enregistrer mes changements</Button>
                  <Button size="sm" onClick={() => actionPublication(p.id, 'publiee', null, '✅ Marquée comme publiée')} disabled={occupe === p.id} className="bg-teal-700 hover:bg-teal-800">C'est publié</Button>
                  <Button size="sm" variant="ghost" onClick={() => { if (window.confirm('Retirer cette publication de vos sauvegardes ?')) actionPublication(p.id, 'retirer', null, 'Publication retirée'); }} disabled={occupe === p.id} className="text-red-700">Retirer</Button>
                </div>
              </details>
            ))}
          </CardContent>
        </Card>
      )}

      {programmes.length > 0 && (
        <Card className="border-amber-200 bg-amber-50" data-testid="programmes">
          <CardContent className="p-4 text-sm text-slate-700 space-y-1">
            <p className="font-semibold">🕗 Approuvés, ils partiront aux heures correctes (8 h à 20 h)</p>
            {programmes.map((p, i) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2">
                <p>{p.client} — {p.objet} : <strong>{p.quand}</strong></p>
                <div className="flex flex-wrap items-center gap-8">
                  <Button size="sm" variant="outline" onClick={() => annulerEnvoi(p)} disabled={occupe === p.id} className="border-red-300 text-red-700" data-testid="annuler-envoi">
                    <X className="w-4 h-4 mr-1" /> Annuler l'envoi
                  </Button>
                  <Button size="sm" onClick={() => envoyerMaintenant(p)} disabled={occupe === p.id} className="bg-teal-700 hover:bg-teal-800" data-testid="envoyer-maintenant">
                    <Check className="w-4 h-4 mr-1" /> Envoyer maintenant
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {actions.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-gray-600">🎉 Rien à approuver pour l'instant. Les robots vous préviennent ici dès qu'ils ont préparé quelque chose.</CardContent></Card>
      ) : actions.map(a => (
        <Card key={a.id} className="border-teal-200">
          <CardContent className="p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={(TYPES[a.type] || {}).couleur}>{(TYPES[a.type] || {}).label || a.type}</Badge>
              <span className="font-semibold">{a.client}</span>
              <span className="text-sm text-gray-500">{a.email}</span>
            </div>
            <p className="text-sm bg-gray-50 rounded-md p-2 flex gap-2"><Bot className="w-4 h-4 mt-0.5 shrink-0 text-teal-700" /><span>{a.robot} : {a.note}</span></p>
            {a.echeance && (
              <p className={`text-sm font-semibold ${a.enRetard ? 'text-red-700' : 'text-amber-800'}`} data-testid="echeance">
                ⏰ {a.enRetard ? 'En retard : promise au client avant' : 'Promise au client : à envoyer avant'} {a.echeance}
              </p>
            )}
            {a.type !== 'marketing' && (
              <p className="text-sm text-slate-600" data-testid="guides-joints">📄 Guides joints : {(a.guides || []).length ? a.guides.map(g => NOMS_GUIDES[g] || g).join(', ') : 'aucun'}
                <span className="block text-xs text-slate-400">Pour en ajouter ou en enlever, écrivez-le dans « Parler au robot » (ex. : « ajoute le guide 3 »).</span></p>
            )}
            {a.prixConvenu > 0 && (() => {
              // Les montants écrits dans le courriel, comparés au prix de la fiche
              // Seulement les lignes du prix total et du dépôt (pas le prix de chaque option)
              const lignesPrix = champ(a, 'texte').split('\n').filter(l => /total|prix|dépôt|solde|complet/i.test(l)).join(' ');
              const nombres = (lignesPrix.match(/\d[\d\s]*(?:,\d+)?\s*\$/g) || []).map(n => parseFloat(n.replace(/[\s$]/g, '').replace(',', '.')));
              const prix = Number(a.prixConvenu);
              const attendus = [prix, prix / 2];
              const autres = nombres.filter(n => n >= 100 && !attendus.some(x => Math.abs(x - n) < 1));
              return (
                <div className={`text-sm rounded-md p-2 border ${autres.length ? 'bg-red-50 border-red-200 text-red-800' : 'bg-teal-50 border-teal-200 text-teal-900'}`} data-testid="prix-convenu">
                  Prix convenu dans la fiche : <strong>{prix.toLocaleString('fr-CA')} $</strong> · dépôt {(prix / 2).toLocaleString('fr-CA')} $
                  {a.paye === 'tout' ? ' · tout est déjà payé' : a.paye === 'depot' ? ' · dépôt déjà payé' : ' · rien de payé'}
                  {autres.length > 0 && <span className="block font-medium">⚠ Le courriel mentionne aussi {autres.map(n => n.toLocaleString('fr-CA') + ' $').join(', ')}. Vérifiez avant d'approuver : approuver, c'est accepter ce prix.</span>}
                </div>
              );
            })()}
            <div>
              <label htmlFor={`objet-${a.id}`} className="text-sm font-medium text-gray-700 flex items-center gap-1"><Pencil className="w-3 h-3" /> Objet</label>
              <Input id={`objet-${a.id}`} value={champ(a, 'objet')} onChange={e => modifier(a, 'objet', e.target.value)} className="mt-1" />
            </div>
            <div>
              <label htmlFor={`texte-${a.id}`} className="text-sm font-medium text-gray-700 flex items-center gap-1"><Pencil className="w-3 h-3" /> Texte</label>
              <Textarea id={`texte-${a.id}`} value={champ(a, 'texte')} onChange={e => modifier(a, 'texte', e.target.value)} rows={8} className="mt-1" />
            </div>
            <div className="rounded-md border border-teal-200 bg-teal-50/60 p-3 space-y-2">
              <label htmlFor={`consigne-${a.id}`} className="text-sm font-medium text-teal-900 flex items-center gap-1"><Bot className="w-4 h-4" /> Parler au robot</label>
              <Textarea id={`consigne-${a.id}`} rows={2} value={consigne[a.id] || ''} onChange={e => setConsigne(prev => ({ ...prev, [a.id]: e.target.value }))}
                placeholder="Ex. : Mets 1000 $ et dis que c'est un prix spécial premier client. Ajoute qu'on peut se voir mardi." />
              <Button size="sm" variant="outline" onClick={() => reviser(a)} disabled={occupe === a.id} className="border-teal-300 text-teal-800">
                {occupe === a.id ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Bot className="w-4 h-4 mr-2" />} Réécris selon ma demande
              </Button>
            </div>
            <div className="flex flex-wrap justify-end items-center gap-12 pt-4 mt-2 border-t border-slate-200">
              {a.type !== 'marketing' && (
                <Button variant="outline" onClick={() => voirApercu(a)} disabled={occupe === a.id} className="mr-auto" data-testid="apercu">
                  👁 Aperçu
                </Button>
              )}
              <Button variant="outline" onClick={() => decider(a, 'refuser')} disabled={occupe === a.id} className="border-red-300 text-red-700">
                <X className="w-4 h-4 mr-2" /> Refuser
              </Button>
              <div className="flex flex-wrap gap-3">
              {a.type === 'marketing' ? (
                <>
                  <Button variant="outline" onClick={() => { navigator.clipboard?.writeText(champ(a, 'texte')); toast({ title: 'Texte copié : collez-le sur votre page Facebook' }); }}>Copier le texte</Button>
                  <Button variant="outline" onClick={() => actionPublication(a.id, 'enregistrer', { texte: champ(a, 'texte') }, '✅ Changements enregistrés')} disabled={occupe === a.id} data-testid="enregistrer-publication">Enregistrer mes changements</Button>
                  <Button variant="outline" onClick={() => actionPublication(a.id, 'sauvegarder', { texte: champ(a, 'texte') }, '💾 Sauvegardée pour plus tard')} disabled={occupe === a.id} className="border-amber-300 text-amber-800" data-testid="sauvegarder-publication">💾 Sauvegarder pour plus tard</Button>
                  <Button onClick={() => envoyer(a, 'approuver', { texte: champ(a, 'texte') }, '✅ Marquée comme publiée')} disabled={occupe === a.id} className="bg-teal-700 hover:bg-teal-800">C'est publié</Button>
                </>
              ) : (
              <Button onClick={() => decider(a, 'approuver')} disabled={occupe === a.id} className="bg-teal-700 hover:bg-teal-800">
                {occupe === a.id ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Check className="w-4 h-4 mr-2" />} {heureCorrecte() ? 'Approuver et envoyer' : 'Approuver (part à 8 h)'}
              </Button>
              )}
              </div>
            </div>
          </CardContent>
        </Card>
      ))}

      {lecons.length > 0 && (
        <Card className="border-teal-200" data-testid="lecons">
          <CardContent className="p-4 space-y-2 text-sm">
            <p className="font-semibold text-slate-800">🧠 Ce que vos robots ont appris de vos corrections</p>
            <p className="text-xs text-slate-500">Quand vous demandez de réécrire, le robot s'en souvient pour la suite. Le Robot Marketing s'inspire aussi des publications que vous retouchez. Retirez ce qui ne s'applique qu'à un client.</p>
            {lecons.map(l => (
              <div key={l.id} className="flex items-start justify-between gap-6 border-t border-slate-100 pt-2">
                <span><span className="text-xs text-slate-500 mr-1">{l.robot === 'marketing' ? 'Marketing :' : 'Vendeur :'}</span>« {l.texte} »</span>
                <button type="button" onClick={() => oublierLecon(l)} className="text-xs text-red-700 underline whitespace-nowrap">Oublier</button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold flex items-center gap-2"><Bot className="w-5 h-5 text-teal-700" /> Journal des robots</h3>
          {admin && journal.length > 0 && (
            <Button size="sm" variant="outline" className="text-red-700" onClick={effacerJournal}>Tout effacer</Button>
          )}
        </div>
        {journal.length === 0 ? <p className="text-gray-500 text-sm">Pas encore d'activité.</p> : (
          <ul className="space-y-1 text-sm">
            {journal.map((j, i) => (
              <li key={`${j.date}-${i}`} className="flex gap-2 border-b border-gray-100 py-1">
                <span className="text-gray-500 whitespace-nowrap">{new Date(j.date).toLocaleString('fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                <span className="flex-1"><strong>{j.robot}</strong> — {j.message}</span>
                {admin && j.id && (
                  <button type="button" onClick={() => enleverLigne(j)} className="text-xs text-red-700 underline whitespace-nowrap">Enlever</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {apercu && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setApercu(null)} data-testid="fenetre-apercu">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b text-sm space-y-1">
              <p className="font-semibold text-slate-900">Aperçu : ce que le client va recevoir</p>
              <p><span className="text-slate-500">À : </span>{apercu.a}</p>
              <p><span className="text-slate-500">Objet : </span><strong>{apercu.objet}</strong></p>
            </div>
            <iframe title="Aperçu du courriel" srcDoc={apercu.html} className="flex-1 w-full min-h-[60vh] border-0" />
            <div className="p-3 border-t flex flex-wrap justify-end gap-6">
              <Button variant="outline" onClick={() => setApercu(null)}>Fermer</Button>
              <Button onClick={() => { const a = apercu.action; setApercu(null); decider(a, 'approuver'); }} className="bg-teal-700 hover:bg-teal-800">
                <Check className="w-4 h-4 mr-2" /> {heureCorrecte() ? 'Approuver et envoyer' : 'Approuver (part à 8 h)'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AApprouverManager;
