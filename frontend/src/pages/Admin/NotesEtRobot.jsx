import React, { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Textarea } from '../../components/ui/textarea';
import { Loader2, Bot, StickyNote } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const quand = (d) => (d ? new Date(d).toLocaleString('fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// Dans la fiche du client : les notes de l'équipe (elles s'accumulent) et « Demander au Robot Vendeur »
const NotesEtRobot = ({ devisId, notesInitiales = [] }) => {
  const { toast } = useToast();
  const [notes, setNotes] = useState(notesInitiales);
  const [note, setNote] = useState('');
  const [demande, setDemande] = useState('');
  const [occupe, setOccupe] = useState('');
  const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` });

  const ajouterNote = async () => {
    if (!note.trim()) return;
    setOccupe('note');
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/devis/${devisId}/notes`, { method: 'POST', headers: headers(), body: JSON.stringify({ texte: note }) });
      if (!res.ok) throw new Error((await res.json()).detail || 'Erreur');
      setNotes(prev => [...prev, { date: new Date().toISOString(), par: 'Moi', texte: note.trim() }]);
      setNote('');
    } catch (e) {
      toast({ title: 'Note non ajoutée', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe('');
    }
  };

  const demanderAuRobot = async () => {
    if (!demande.trim()) return;
    setOccupe('robot');
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/robots/demander`, { method: 'POST', headers: headers(), body: JSON.stringify({ devis_id: devisId, instruction: demande }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Erreur');
      setNotes(prev => [...prev, { date: new Date().toISOString(), par: 'Moi', texte: `Demande au Robot Vendeur : ${demande.trim()}` }]);
      setDemande('');
      toast({ title: '🤖 C\'est prêt', description: data.message });
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-4 space-y-3">
        <h3 className="font-semibold flex items-center gap-2"><StickyNote className="w-4 h-4 text-amber-700" /> Notes du dossier</h3>
        {notes.length === 0 ? <p className="text-sm text-slate-500">Aucune note pour l'instant.</p> : (
          <ul className="space-y-2 max-h-56 overflow-y-auto">
            {[...notes].reverse().map((n, i) => (
              <li key={i} className="text-sm bg-white rounded border border-amber-100 p-2">
                <p className="text-xs text-slate-500">{quand(n.date)}{n.par ? ` · ${n.par}` : ''}</p>
                <p className="whitespace-pre-line">{n.texte}</p>
              </li>
            ))}
          </ul>
        )}
        <Textarea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Ex. : Appelé le 28 nov., il veut commencer au printemps." />
        <Button size="sm" variant="outline" onClick={ajouterNote} disabled={occupe === 'note'}>
          {occupe === 'note' && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Ajouter la note
        </Button>
      </div>

      <div className="rounded-lg border border-violet-200 bg-violet-50/50 p-4 space-y-3">
        <h3 className="font-semibold flex items-center gap-2"><Bot className="w-4 h-4 text-violet-700" /> Demander au Robot Vendeur</h3>
        <p className="text-xs text-slate-600">Il écrit le courriel pour ce client et le met dans « Mes robots ». Rien ne part sans votre approbation.</p>
        <Textarea rows={2} value={demande} onChange={e => setDemande(e.target.value)}
          placeholder="Ex. : Fais-lui une nouvelle offre à 900 $ sans le plan de fondation. / Relance-le gentiment. / Dis-lui que ses plans seront prêts vendredi." />
        <Button size="sm" onClick={demanderAuRobot} disabled={occupe === 'robot'} className="bg-violet-700 hover:bg-violet-800">
          {occupe === 'robot' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Bot className="w-4 h-4 mr-2" />} Demander au robot
        </Button>
      </div>
    </div>
  );
};

export default NotesEtRobot;
