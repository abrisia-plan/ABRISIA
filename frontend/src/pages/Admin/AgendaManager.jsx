import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Badge } from '../../components/ui/badge';
import { Loader2, Plus, Trash2, CalendarDays } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const TYPES = {
  'rendez-vous': { label: 'Rendez-vous', couleur: 'bg-sky-100 text-sky-800' },
  echeance: { label: 'Échéance', couleur: 'bg-rose-100 text-rose-800' },
  rappel: { label: 'Rappel', couleur: 'bg-amber-100 text-amber-800' },
};

const jourLisible = (j) => new Date(`${j}T12:00`).toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' });

// Agenda Google « Abrisia » : Noémie le crée et le partage dans Google Agenda, puis colle son identifiant ici.
// Chacun le voit s'il est connecté à un compte Google avec qui l'agenda est partagé.
const AgendaGoogle = () => {
  const admin = (() => { try { return JSON.parse(localStorage.getItem('adminUser') || '{}').role === 'admin'; } catch { return false; } })();
  const [ident, setIdent] = useState(null);
  const [champ, setChamp] = useState('');
  const [message, setMessage] = useState('');
  const entetes = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` });

  useEffect(() => {
    fetch(`${BACKEND_URL}/api/admin/agenda-google`, { headers: entetes() })
      .then(r => r.json()).then(d => { setIdent(d.id || ''); setChamp(d.id || ''); })
      .catch(() => setIdent(''));
  }, []);

  const enregistrer = async () => {
    const res = await fetch(`${BACKEND_URL}/api/admin/agenda-google`, { method: 'PUT', headers: entetes(), body: JSON.stringify({ id: champ }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setMessage(d.detail || 'Non enregistré.'); return; }
    setIdent(d.id || ''); setChamp(d.id || ''); setMessage(d.id ? 'Agenda enregistré.' : 'Agenda retiré.');
  };

  if (ident === null) return null;
  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <h3 className="text-lg font-semibold flex items-center gap-2"><CalendarDays className="w-5 h-5 text-teal-700" /> Agenda Google Abrisia</h3>
        {ident ? (
          <>
            <iframe title="Agenda Google Abrisia" className="w-full h-[600px] rounded-lg border border-stone-200 bg-white"
              src={`https://calendar.google.com/calendar/embed?src=${encodeURIComponent(ident)}&ctz=America%2FToronto&mode=WEEK&hl=fr`} />
            <p className="text-xs text-stone-500">
              Pour ajouter ou changer un rendez-vous, ouvrez Google Agenda (même compte Google) : l'agenda « Abrisia » y est.
              Si rien ne s'affiche, connectez-vous à Google avec le compte avec qui l'agenda est partagé.
            </p>
          </>
        ) : (
          <p className="text-sm text-stone-600">{admin ? "Pas encore d'agenda Google. Créez « Abrisia » dans Google Agenda, partagez-le, puis collez son identifiant ici." : "Noémie n'a pas encore branché l'agenda Google Abrisia."}</p>
        )}
        {admin && (
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[16rem]">
              <Label htmlFor="agenda-google-id">Identifiant de l'agenda (Paramètres de l'agenda, « Intégrer l'agenda »)</Label>
              <Input id="agenda-google-id" value={champ} onChange={e => setChamp(e.target.value)} placeholder="...@group.calendar.google.com" className="mt-1" />
            </div>
            <Button onClick={enregistrer}>Enregistrer</Button>
          </div>
        )}
        {message && <p role="status" className="text-sm font-semibold">{message}</p>}
      </CardContent>
    </Card>
  );
};

// Agenda de l'équipe : rendez-vous, échéances de plans et rappels (les robots peuvent en ajouter)
const AgendaManager = () => {
  const { toast } = useToast();
  // « Pour qui ? » : une liste (Toute l'équipe, Noémie, chaque membre) au lieu d'écrire le nom
  const [personnes, setPersonnes] = useState(["Toute l'équipe", 'Noémie seulement']);
  const [moi, setMoi] = useState('');
  useEffect(() => {
    fetch(`${BACKEND_URL}/api/admin/agenda/personnes`, { headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } })
      .then(r => r.json()).then(d => { if (d.success) { setPersonnes(d.data); setMoi(d.moi || ''); } })
      .catch(() => {});
  }, []);
  const [items, setItems] = useState([]);
  const [ouvertId, setOuvertId] = useState(null);
  const [aujourdhui, setAujourdhui] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ titre: '', jour: new Date().toISOString().slice(0, 10), heure: '', type: 'rappel', pour: "Toute l'équipe" });
  const [voirFaits, setVoirFaits] = useState(false);

  const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` });

  const charger = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/agenda`, { headers: headers() });
      const data = await res.json();
      setItems(data.data || []);
      if (data.aujourdhui) setAujourdhui(data.aujourdhui);
    } catch {
      toast({ title: 'Erreur', description: "L'agenda n'a pas pu se charger.", variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { charger(); }, [charger]);

  const appel = async (url, method, body) => {
    const res = await fetch(url, { method, headers: headers(), body: body ? JSON.stringify(body) : undefined });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.detail || 'Erreur');
    return data;
  };

  const ajouter = async (e) => {
    e.preventDefault();
    try {
      await appel(`${BACKEND_URL}/api/admin/agenda`, 'POST', form);
      setForm(f => ({ ...f, titre: '', heure: '' }));
      charger();
    } catch (err) {
      toast({ title: 'Erreur', description: err.message, variant: 'destructive' });
    }
  };

  const basculer = async (it) => {
    try { await appel(`${BACKEND_URL}/api/admin/agenda/${it.id}`, 'PUT', { fait: !it.fait }); charger(); }
    catch (err) { toast({ title: 'Erreur', description: err.message, variant: 'destructive' }); }
  };

  const effacer = async (it) => {
    if (!window.confirm(`Effacer « ${it.titre} » ?`)) return;
    try { await appel(`${BACKEND_URL}/api/admin/agenda/${it.id}`, 'DELETE'); charger(); }
    catch (err) { toast({ title: 'Erreur', description: err.message, variant: 'destructive' }); }
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-teal-700" /></div>;

  const aFaire = items.filter(i => !i.fait);
  const groupes = [
    ['En retard', aFaire.filter(i => i.jour < aujourdhui), 'text-red-700'],
    ["Aujourd'hui", aFaire.filter(i => i.jour === aujourdhui), 'text-teal-800'],
    ['À venir', aFaire.filter(i => i.jour > aujourdhui), 'text-gray-800'],
  ];
  const faits = items.filter(i => i.fait);

  // Un clic sur le rappel l'ouvre (détails) ; seul le bouton « Fait » le marque comme fait
  const Ligne = ({ it }) => {
    const ouvert = ouvertId === it.id;
    return (
      <li className="py-2 border-b border-gray-100">
        <div className="flex items-start gap-3">
          <button type="button" onClick={() => setOuvertId(ouvert ? null : it.id)} className="flex-1 min-w-0 text-left" aria-expanded={ouvert}>
            <p className={`font-medium ${it.fait ? 'line-through text-gray-400' : ''}`}>{it.titre}</p>
            <p className="text-xs text-gray-500 flex flex-wrap gap-2 items-center mt-0.5">
              <Badge className={(TYPES[it.type] || TYPES.rappel).couleur}>{(TYPES[it.type] || TYPES.rappel).label}</Badge>
              <span className="capitalize">{jourLisible(it.jour)}{it.heure ? ` à ${it.heure}` : ''}</span>
              <span>· Pour : {it.pour}</span>
              {moi && it.pour === moi && <Badge className="bg-amber-100 text-amber-800">Pour vous</Badge>}
              {it.creePar && <span>· Ajouté par {it.creePar}</span>}
            </p>
          </button>
          <Button variant="outline" size="sm" onClick={() => basculer(it)} className={it.fait ? '' : 'border-teal-300 text-teal-800'}>
            {it.fait ? 'Remettre à faire' : 'Fait ✓'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => effacer(it)} aria-label={`Effacer « ${it.titre} »`}><Trash2 className="w-4 h-4 text-red-600" /></Button>
        </div>
        {ouvert && (
          <div className="mt-2 ml-1 text-sm text-gray-700 bg-gray-50 rounded-md p-3 space-y-1">
            {it.notes ? <p className="whitespace-pre-line">{it.notes}</p> : <p className="text-gray-500">Pas de note.</p>}
            {it.devisId && <p className="text-xs text-gray-500">Ce rappel est lié à une demande de devis : ouvrez « Demandes de devis » pour voir la fiche du client.</p>}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-6" data-testid="agenda">
      <div>
        <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><CalendarDays className="w-6 h-6 text-teal-700" /> Agenda et rappels</h2>
        <p className="text-gray-600 mt-1">Rendez-vous, échéances de plans et rappels de toute l'équipe. Le Robot Vendeur y ajoute aussi ses rappels.</p>
      </div>

      <AgendaGoogle />

      <Card>
        <CardContent className="p-4">
          <form onSubmit={ajouter} autoComplete="off" className="grid gap-3 md:grid-cols-6 items-end">
            <div className="md:col-span-2">
              <Label htmlFor="ag-titre">Quoi ?</Label>
              <Input id="ag-titre" autoComplete="off" value={form.titre} onChange={e => setForm({ ...form, titre: e.target.value })} placeholder="Ex. : Appeler David pour son chalet" className="mt-1" required />
            </div>
            <div>
              <Label htmlFor="ag-jour">Jour</Label>
              <Input id="ag-jour" type="date" value={form.jour} onChange={e => setForm({ ...form, jour: e.target.value })} className="mt-1" required />
            </div>
            <div>
              <Label htmlFor="ag-heure">Heure (facultatif)</Label>
              <Input id="ag-heure" type="time" value={form.heure} onChange={e => setForm({ ...form, heure: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="ag-type">Type</Label>
              <select id="ag-type" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })} className="mt-1 w-full rounded-md border border-input bg-white px-3 py-2 text-sm">
                <option value="rappel">Rappel</option>
                <option value="rendez-vous">Rendez-vous</option>
                <option value="echeance">Échéance</option>
              </select>
              {form.pour === 'Noémie seulement' && <p className="text-xs text-stone-500 mt-1">Seule Noémie verra ce rappel.</p>}
            </div>
            <Button type="submit" className="bg-teal-700 hover:bg-teal-800"><Plus className="w-4 h-4 mr-1" /> Ajouter</Button>
            <div className="md:col-span-2">
              <Label htmlFor="ag-pour">Pour qui ?</Label>
              <select id="ag-pour" value={form.pour} onChange={e => setForm({ ...form, pour: e.target.value })}
                className="mt-1 w-full h-10 rounded-md border border-stone-300 bg-white px-3 text-sm text-gray-900">
                {(personnes.includes(form.pour) ? personnes : [...personnes, form.pour]).map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          </form>
        </CardContent>
      </Card>

      {groupes.map(([titre, liste, couleur]) => liste.length > 0 && (
        <section key={titre}>
          <h3 className={`font-semibold ${couleur}`}>{titre} ({liste.length})</h3>
          <ul>{liste.map(it => <Ligne key={it.id} it={it} />)}</ul>
        </section>
      ))}
      {aFaire.length === 0 && <p className="text-gray-500">Rien à faire pour l'instant. 🎉</p>}

      {faits.length > 0 && (
        <section>
          <Button variant="ghost" size="sm" onClick={() => setVoirFaits(v => !v)}>{voirFaits ? 'Cacher' : 'Voir'} ce qui est fait ({faits.length})</Button>
          {voirFaits && <ul>{faits.map(it => <Ligne key={it.id} it={it} />)}</ul>}
        </section>
      )}
    </div>
  );
};

export default AgendaManager;
