import React, { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Calculator, Printer } from 'lucide-react';
import { valeursDepart, prixDepart, argent } from '../../lib/calculateurMateriaux';
import { imprimerCalcul } from '../../lib/pdfCalcul';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Fiche du client : ses calculs de matériaux gardés, en PDF, et un bouton pour en faire un nouveau
const CalculsClient = ({ devisId, client }) => {
  const [calculs, setCalculs] = useState(null);

  useEffect(() => {
    fetch(`${BACKEND_URL}/api/admin/calculs-materiaux?devis_id=${devisId}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` },
    })
      .then(res => res.json())
      .then(d => setCalculs(d.success ? d.data : []))
      .catch(() => setCalculs([]));
  }, [devisId]);

  const faireUnCalcul = () => {
    try { sessionStorage.setItem('abrisia-calcul-client', devisId); } catch { /* rien */ }
    window.dispatchEvent(new CustomEvent('abrisia-ouvrir-calculateur'));
  };

  return (
    <div className="bg-gray-50 p-4 rounded-lg space-y-3 my-4" data-testid="calculs-materiaux-fiche">
      <h4 className="font-semibold flex items-center"><Calculator className="w-4 h-4 mr-2" /> Calculs de matériaux</h4>
      {calculs === null ? <p className="text-sm text-gray-500">Chargement…</p>
        : calculs.length === 0 ? <p className="text-sm text-gray-500">Aucun calcul pour ce client.</p>
          : (
            <ul className="space-y-1">
              {calculs.map(k => (
                <li key={k.id} className="flex items-center gap-2 text-sm">
                  <span className="flex-1"><b>{k.titre}</b> · {k.date ? new Date(k.date).toLocaleDateString('fr-CA') : ''} · {argent(k.total)}</span>
                  <Button size="sm" variant="outline"
                    onClick={() => imprimerCalcul({ vals: { ...valeursDepart(), ...k.vals }, prix: { ...prixDepart(), ...k.prix }, client, titre: k.titre, date: k.date || new Date() })}>
                    <Printer className="w-4 h-4 mr-1" /> PDF
                  </Button>
                </li>
              ))}
            </ul>
          )}
      <Button size="sm" onClick={faireUnCalcul}><Calculator className="w-4 h-4 mr-1" /> Faire un calcul de matériaux</Button>
    </div>
  );
};

export default CalculsClient;
