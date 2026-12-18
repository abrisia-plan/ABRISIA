import React, { useState, useEffect } from 'react';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { Mail, Phone, Loader2, Trash2, RefreshCw, CheckCircle, AlertTriangle } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

const KIND_LABELS = {
  devis: 'Demande de devis',
  contact: 'Formulaire de contact',
  pro_contact: 'Espace Pro',
  kit_order: 'Commande Collection',
  customize: 'Personnalisation',
  purchase: 'Achat en ligne',
  chatbot: 'Chatbot',
};

const ZOHO_STATUS = {
  sent: { label: 'Envoyé à Zoho', className: 'bg-green-100 text-green-800' },
  failed: { label: 'Échec Zoho', className: 'bg-red-100 text-red-800' },
  pending: { label: 'En attente', className: 'bg-gray-100 text-gray-800' },
};

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('authToken')}` });

const formatDate = (dateStr) => {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleString('fr-CA', { dateStyle: 'medium', timeStyle: 'short' });
};

const MessagesManager = () => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [contacts, setContacts] = useState([]);
  const [leads, setLeads] = useState([]);
  const [zoho, setZoho] = useState(null);
  const [retrying, setRetrying] = useState(null);
  const [ouvert, setOuvert] = useState(null);
  // L'équipe lit les messages et peut créer le prospect ; seule Noémie supprime
  const estAdmin = (() => { try { return JSON.parse(localStorage.getItem('adminUser') || '{}').role === 'admin'; } catch { return false; } })();

  const load = async () => {
    setLoading(true);
    try {
      const [c, l, z] = await Promise.all([
        fetch(`${BACKEND_URL}/api/admin/contacts`, { headers: authHeaders() }).then(r => r.json()),
        fetch(`${BACKEND_URL}/api/zoho/leads`, { headers: authHeaders() }).then(r => r.json()),
        fetch(`${BACKEND_URL}/api/zoho/status`, { headers: authHeaders() }).then(r => r.json()),
      ]);
      setContacts(c.data || []);
      setLeads(l.data || []);
      setZoho(z);
    } catch (err) {
      toast({ title: 'Erreur', description: 'Impossible de charger les messages', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const deleteContact = async (id) => {
    if (!window.confirm('Supprimer ce message ?')) return;
    await fetch(`${BACKEND_URL}/api/admin/contacts/${id}`, { method: 'DELETE', headers: authHeaders() });
    setContacts(prev => prev.filter(c => c.id !== id));
  };

  // Un ancien message devient un prospect dans « Demandes de devis » (le Robot Vendeur s'en occupe)
  const creerProspect = async (id) => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/contacts/${id}/prospect`, { method: 'POST', headers: authHeaders() });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || 'Erreur');
      toast({ title: '✅ ' + d.message });
      setContacts(prev => prev.map(c => (c.id === id ? { ...c, prospect: true } : c)));
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const retryLead = async (id) => {
    setRetrying(id);
    try {
      const res = await fetch(`${BACKEND_URL}/api/zoho/leads/${id}/retry`, { method: 'POST', headers: authHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Échec');
      toast({ title: 'Envoyé à Zoho' });
      setLeads(prev => prev.map(l => (l.id === id ? { ...l, zoho_status: 'sent', zoho_error: '' } : l)));
    } catch (err) {
      toast({ title: 'Zoho a refusé', description: err.message, variant: 'destructive' });
    } finally {
      setRetrying(null);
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
    <div className="space-y-8" data-testid="messages-manager">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Messages</h2>
        <p className="text-gray-600 mt-1">Les messages reçus par le formulaire de contact du site. Les demandes de devis sont dans « Demandes de devis », et celles des entrepreneurs dans « Espace Pro (partenaires) ».</p>
      </div>

      <section className="space-y-3">
        <h3 className="text-lg font-semibold">Formulaire de contact ({contacts.length})</h3>
        {contacts.length === 0 ? (
          <p className="text-gray-500">Aucun message pour le moment.</p>
        ) : contacts.map(c => (
          <Card key={c.id}>
            <CardContent className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{c.nom} {c.sujet && <span className="font-normal text-gray-500">— {c.sujet}</span>}</p>
                  <p className="text-xs text-gray-500">{formatDate(c.created_at)}</p>
                </div>
                {estAdmin && (
                  <Button variant="ghost" size="sm" onClick={() => deleteContact(c.id)} aria-label="Supprimer">
                    <Trash2 className="w-4 h-4 text-red-600" />
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                <a href={`mailto:${c.email}`} className="flex items-center gap-1 text-teal-700"><Mail className="w-4 h-4" />{c.email}</a>
                {c.telephone && <a href={`tel:${c.telephone}`} className="flex items-center gap-1 text-teal-700"><Phone className="w-4 h-4" />{c.telephone}</a>}
              </div>
              <p className="text-gray-800 whitespace-pre-wrap">{c.message}</p>
              {c.prospect ? (
                <p className="text-sm text-teal-700 flex items-center gap-1"><CheckCircle className="w-4 h-4" /> Prospect dans « Demandes de devis »</p>
              ) : (
                <Button size="sm" variant="outline" onClick={() => creerProspect(c.id)} className="border-teal-300 text-teal-800" data-testid="creer-prospect">
                  Créer le prospect
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </section>

      {/* Zoho CRM : facultatif. Le CRM principal est l'admin (Demandes de devis) ; Zoho reste une copie
          de sauvegarde. Caché tant que Zoho n'est pas branché (Noémie ne l'utilise pas). */}
      {zoho?.connected && (
      <details className="rounded-lg border border-gray-200 bg-white p-4">
        <summary className="cursor-pointer font-medium text-gray-700">
          Zoho CRM (copie facultative) {zoho && !zoho.connected ? '— non branché' : ''}
        </summary>
        <div className="space-y-6 mt-4">
      {zoho && (
        <div className={`flex items-start gap-3 p-4 rounded-lg border ${zoho.connected ? 'bg-green-50 border-green-200 text-green-800' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
          {zoho.connected ? <CheckCircle className="w-5 h-5 shrink-0" /> : <AlertTriangle className="w-5 h-5 shrink-0" />}
          <div>
            <p className="font-medium">{zoho.message}</p>
            {!zoho.connected && (
              <p className="text-sm mt-1">Rien n'est perdu : les demandes sont gardées ici et pourront être renvoyées vers Zoho une fois la connexion réglée.</p>
            )}
          </div>
        </div>
      )}

      <section className="space-y-3">
        <h3 className="text-lg font-semibold">Envois vers Zoho ({leads.length})</h3>
        {leads.length === 0 ? (
          <p className="text-gray-500">Aucune demande pour le moment.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Provenance</th>
                  <th className="py-2 pr-3">Client</th>
                  <th className="py-2 pr-3">Zoho</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody>
                {leads.map(l => {
                  const st = ZOHO_STATUS[l.zoho_status] || ZOHO_STATUS.pending;
                  return (
                    <React.Fragment key={l.id}>
                    <tr className="border-b align-top cursor-pointer hover:bg-gray-50" onClick={() => setOuvert(ouvert === l.id ? null : l.id)} title="Cliquer pour voir le message complet">
                      <td className="py-2 pr-3 whitespace-nowrap">{formatDate(l.created_at)}</td>
                      <td className="py-2 pr-3">{KIND_LABELS[l.kind] || l.kind}</td>
                      <td className="py-2 pr-3">
                        {l.data?.first_name} {l.data?.last_name !== l.data?.first_name ? l.data?.last_name : ''}
                        <div className="text-gray-500">{l.data?.email}</div>
                      </td>
                      <td className="py-2 pr-3">
                        <Badge className={st.className}>{st.label}</Badge>
                        {l.zoho_status === 'failed' && l.zoho_error && (
                          <div className="text-xs text-gray-500 mt-1 max-w-xs break-words">{l.zoho_error}</div>
                        )}
                      </td>
                      <td className="py-2 text-right">
                        {l.zoho_status !== 'sent' && (
                          <Button size="sm" variant="outline" disabled={retrying === l.id || !zoho?.connected} onClick={(e) => { e.stopPropagation(); retryLead(l.id); }}>
                            {retrying === l.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-1" />}
                            Renvoyer
                          </Button>
                        )}
                      </td>
                    </tr>
                    {ouvert === l.id && (
                      <tr className="bg-gray-50 border-b">
                        <td colSpan={5} className="p-3 text-sm">
                          <dl className="grid grid-cols-1 sm:grid-cols-[10rem_1fr] gap-x-3 gap-y-1">
                            {Object.entries(l.data || {}).filter(([, v]) => v !== null && v !== '' && typeof v !== 'object').map(([k, v]) => (
                              <React.Fragment key={k}><dt className="text-gray-500">{k.replace(/_/g, ' ')}</dt><dd className="whitespace-pre-wrap break-words">{String(v)}</dd></React.Fragment>
                            ))}
                          </dl>
                          {Array.isArray(l.data?.fichiers) && l.data.fichiers.length > 0 && (
                            <div className="mt-3">
                              <div className="text-gray-500 mb-1">Fichiers joints (touchez un fichier pour l'ouvrir)</div>
                              <ul className="space-y-1">
                                {l.data.fichiers.map((f, i) => (
                                  <li key={f.id || `${f.filename}-${i}`} onClick={(e) => e.stopPropagation()}>
                                    {f.url
                                      ? <a href={f.url} target="_blank" rel="noopener noreferrer" className="underline break-all">{f.filename}</a>
                                      : <span className="break-all">{f.filename} <span className="text-xs text-gray-500">(dans le courriel reçu)</span></span>}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
        </div>
      </details>
      )}
    </div>
  );
};

export default MessagesManager;
