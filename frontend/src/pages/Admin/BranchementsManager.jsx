import React, { useEffect, useState, useCallback } from 'react';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Loader2, RefreshCw, PlugZap } from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// État des branchements : chaque service en vert ou en rouge, avec quoi faire s'il est rouge
const BranchementsManager = () => {
  const [lignes, setLignes] = useState(null);
  const [erreur, setErreur] = useState('');
  const [test, setTest] = useState('');

  const charger = useCallback(() => {
    setLignes(null); setErreur('');
    fetch(`${BACKEND_URL}/api/admin/branchements`, { headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } })
      .then(r => r.json())
      .then(d => (d.success ? setLignes(d.data) : setErreur(d.detail || 'Erreur')))
      .catch(() => setErreur('Le serveur ne répond pas. Il se réveille peut-être : réessayez dans une minute.'));
  }, []);

  useEffect(() => { charger(); }, [charger]);

  const envoyerTest = () => {
    setTest('envoi');
    fetch(`${BACKEND_URL}/api/admin/branchements/test-courriel`, { method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } })
      .then(r => r.json()).then(d => setTest(d.message || 'Erreur'))
      .catch(() => setTest('Le serveur ne répond pas.'));
  };

  return (
    <div className="space-y-6" data-testid="branchements">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><PlugZap className="w-6 h-6 text-teal-700" /> État des branchements</h2>
          <p className="text-gray-600 mt-1">Vert : le service fonctionne. Rouge : il manque quelque chose, et on vous dit quoi faire. Les clés ne sont jamais affichées.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={envoyerTest} disabled={test === 'envoi'}>{test === 'envoi' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null} Envoyer un courriel test</Button>
          <Button variant="outline" onClick={charger}><RefreshCw className="w-4 h-4 mr-2" /> Vérifier</Button>
        </div>
      </div>
      {test && test !== 'envoi' && <p className="rounded-md bg-teal-50 border border-teal-200 p-3 text-sm text-teal-900">{test}</p>}
      {erreur && <p className="text-red-700">{erreur}</p>}
      {!lignes && !erreur ? <div className="flex justify-center py-10"><Loader2 className="w-8 h-8 animate-spin text-teal-700" /></div> : (
        <div className="space-y-3">
          {(lignes || []).map(l => (
            <Card key={l.nom} className={l.ok ? 'border-green-200' : 'border-red-200'}>
              <CardContent className="p-4 flex items-start gap-3">
                <span className={`mt-1 inline-block w-4 h-4 rounded-full shrink-0 ${l.ok ? 'bg-green-500' : 'bg-red-500'}`} aria-label={l.ok ? 'vert' : 'rouge'} />
                <div>
                  <p className="font-semibold text-gray-900">{l.nom}</p>
                  <p className="text-sm text-gray-700">{l.message}</p>
                  {!l.ok && l.aide && <p className="text-sm text-amber-800 mt-1">À faire : {l.aide}</p>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default BranchementsManager;
