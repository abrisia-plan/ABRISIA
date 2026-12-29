import React from 'react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { FileText, User, Home, Check, Loader2, Mail, FolderClosed, Printer } from 'lucide-react';
import { imprimerFiche } from '../../lib/imprimerFiche';
import NotesEtRobot from './NotesEtRobot';
import PreparerAppel from './PreparerAppel';
import PaiementsInterac from './PaiementsInterac';
import CalculsClient from './CalculsClient';
import { STATUTS, STATUT_FERME } from '../../lib/statuts';

// L'équipe (rôle « editor ») ne voit pas les prix : seule la propriétaire fixe le forfait et le budget
const estAdmin = () => {
  try { return JSON.parse(localStorage.getItem('adminUser') || '{}').role === 'admin'; } catch { return false; }
};

// Visite photo (facultatif) : seulement si le client a coché la case photo au contrat (article 12)
const AvisPhoto = ({ devis }) => {
  const [date, setDate] = React.useState('');
  const [envoi, setEnvoi] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const [visites, setVisites] = React.useState(devis.visitesPhoto || []);
  const signe = devis.contratSigne || {};
  if (!signe.photos) return null;
  const envoyer = async () => {
    setEnvoi(true); setMessage('');
    try {
      const res = await fetch(`${process.env.REACT_APP_BACKEND_URL}/api/admin/devis/${devis.id}/avis-photo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
        body: JSON.stringify({ date }),
      });
      const d = await res.json();
      setMessage(res.ok ? d.message : (d.detail || 'Le courriel n\'a pas pu partir.'));
      if (res.ok) { setVisites(v => [...v, date]); setDate(''); }
    } catch { setMessage('Le courriel n\'a pas pu partir.'); } finally { setEnvoi(false); }
  };
  return (
    <div className="border-t pt-4 space-y-2 text-sm" data-testid="avis-photo">
      <h3 className="font-semibold">Photos de la construction</h3>
      <p>Photos : accepté ✓ &nbsp;·&nbsp; Prénom et ville : {signe.prenomVille ? 'accepté ✓' : 'non'}</p>
      <p>Visites photo annoncées : {visites.length ? visites.join(', ') : 'aucune'}</p>
      <p className="text-slate-500">Facultatif : vous pouvez aussi passer sans l'envoyer. Le client n'a pas besoin de répondre.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input value={date} onChange={e => setDate(e.target.value)} placeholder="Date de la visite (ex. : samedi 15 mai)" className="max-w-xs" />
        <Button type="button" onClick={envoyer} disabled={envoi || !date.trim()} className="bg-teal-800 hover:bg-teal-900 text-white">
          {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4 mr-1" />} Envoyer l'avis de visite photo
        </Button>
      </div>
      {message && <p className="text-teal-800">{message}</p>}
    </div>
  );
};

const DevisDetailModal = ({
  isOpen,
  onClose,
  selectedDevis,
  updateForm,
  setUpdateForm,
  employees,
  onUpdate,
  updating,
  formatDate,
  onEmail
}) => {
  if (!selectedDevis) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Home className="w-5 h-5 text-foret" />
            {selectedDevis.projectType}
          </DialogTitle>
        </DialogHeader>
        <div>
          <Button type="button" size="sm" variant="outline" onClick={() => {
            const d = selectedDevis;
            const ok = imprimerFiche({
              titre: `Demande de devis — ${`${d.prenom || ''} ${d.nom || ''}`.trim() || d.email}`,
              sousTitre: `${d.projectType || ''}${d.status ? ` · ${d.status}` : ''}`,
              sections: [
                { titre: 'Client', lignes: [
                  ['Nom', `${d.prenom || ''} ${d.nom || ''}`.trim()], ['Courriel', d.email], ['Téléphone', d.telephone],
                  ['Adresse du projet', d.adresseProjet], ["Ce qu'il veut recevoir", d.representationType],
                  ['Moyen de communication', d.contactPreference], ['Date de la demande', formatDate(d.createdAt)],
                ] },
                { titre: 'Plans demandés', liste: d.plansChoisis || [] },
                { titre: 'Description du projet', texte: d.notes },
                { titre: 'Questionnaire du projet', lignes: (d.questionnaire || []).map(q => [q.question, q.reponse]) },
                { titre: 'Vérification avant les dessins', lignes: (d.verification || []).map(q => [q.question, q.reponse]) },
                { titre: 'Fichiers reçus', liste: (d.fichiers || []).map(f => f.filename) },
                { titre: 'Notes de suivi', texte: d.notesCrm },
              ],
            });
            if (!ok) window.alert('Le navigateur a bloqué la fenêtre : autorisez les fenêtres pour ce site.');
          }}>
            <Printer className="w-4 h-4 mr-1" /> Imprimer / PDF
          </Button>
        </div>

        <div className="space-y-6">
          {/* Infos client */}
          <div className="bg-gray-50 p-4 rounded-lg">
            <h4 className="font-semibold mb-3 flex items-center">
              <User className="w-4 h-4 mr-2" />
              Client
            </h4>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-gray-500">Nom:</span>
                <p className="font-medium">{selectedDevis.nom}</p>
              </div>
              <div>
                <span className="text-gray-500">Email:</span>
                <p className="font-medium">{selectedDevis.email}</p>
              </div>
              <div>
                <span className="text-gray-500">Telephone:</span>
                <p className="font-medium">{selectedDevis.telephone || '-'}</p>
              </div>
              {selectedDevis.adresseProjet && (
                <div>
                  <span className="text-gray-500">Adresse du projet :</span>
                  <p className="font-medium">{selectedDevis.adresseProjet}</p>
                </div>
              )}
              {selectedDevis.representationType && (
                <div>
                  <span className="text-gray-500">Ce qu'il veut recevoir :</span>
                  <p className="font-medium">{selectedDevis.representationType}</p>
                </div>
              )}
              {selectedDevis.contactPreference && (
                <div>
                  <span className="text-gray-500">Moyen de communication :</span>
                  <p className="font-medium">{selectedDevis.contactPreference}</p>
                </div>
              )}
              <div>
                <span className="text-gray-500">Date demande:</span>
                <p className="font-medium">{formatDate(selectedDevis.createdAt)}</p>
              </div>
            </div>
          </div>

          {/* Détails projet */}
          <div className="bg-teal-50 p-4 rounded-lg">
            <h4 className="font-semibold mb-3 flex items-center">
              <FileText className="w-4 h-4 mr-2" />
              Details du projet
            </h4>
            
            {selectedDevis.plansChoisis && selectedDevis.plansChoisis.length > 0 && (
              <div className="mb-3">
                <span className="text-gray-600 text-sm">Plans demandes:</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {selectedDevis.plansChoisis.map((plan) => (
                    <Badge key={`sel-plan-${plan}`} className="bg-teal-100 text-teal-800">
                      {plan}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            
            {selectedDevis.notes && (
              <div>
                <span className="text-gray-600 text-sm">Description / Notes:</span>
                <p className="mt-1 text-gray-800 whitespace-pre-wrap">{selectedDevis.notes}</p>
              </div>
            )}

            {selectedDevis.questionnaire?.length > 0 && (
              <div className="mb-3">
                <span className="text-gray-600 text-sm">Questionnaire du projet :</span>
                <dl className="mt-1 space-y-1 text-sm">
                  {selectedDevis.questionnaire.map((item, i) => (
                    <div key={`${item.question}-${i}`} className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
                      <dt className="text-gray-600">{item.question}</dt>
                      <dd className="text-gray-800 font-medium">{item.reponse}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {selectedDevis.verification?.length > 0 && (
              <div className="mb-3">
                <span className="text-gray-600 text-sm">Vérification avant les dessins :</span>
                <dl className="mt-1 space-y-1 text-sm">
                  {selectedDevis.verification.map((item, i) => (
                    <div key={`${item.question}-${i}`} className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
                      <dt className="text-gray-600">{item.question}</dt>
                      <dd className="text-gray-800 font-medium">{item.reponse}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            {selectedDevis.verificationEnvoyeeLe && (
              <p className="mb-3 text-sm text-teal-800">
                Liste de vérification envoyée au client le {new Date(selectedDevis.verificationEnvoyeeLe).toLocaleDateString('fr-CA')}.
              </p>
            )}

            {selectedDevis.fichiers?.length > 0 && (
              <div>
                <span className="text-gray-600 text-sm">Fichiers du client (touchez un fichier pour l’ouvrir) :</span>
                <ul className="mt-1 space-y-1">
                  {selectedDevis.fichiers.map((f) => (
                    <li key={f.id || f.filename} className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-gray-500 shrink-0" />
                      {f.url ? (
                        <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-foret underline break-all">
                          {f.filename}
                        </a>
                      ) : (
                        <span className="break-all">{f.filename} <span className="text-xs text-gray-500">(à ouvrir dans le courriel reçu)</span></span>
                      )}
                      <span className="text-xs text-gray-500">({f.size < 1024 * 1024 ? `${Math.max(1, Math.round(f.size / 1024))} Ko` : `${(f.size / 1024 / 1024).toFixed(1)} Mo`})</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Gestion */}
          <div className="space-y-4 border-t pt-4">
            <h4 className="font-semibold">Gestion du devis</h4>
            
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Statut</Label>
                <Select
                  value={updateForm.status}
                  onValueChange={(value) => setUpdateForm(prev => ({ ...prev, status: value }))}
                >
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {STATUTS.map(st => <SelectItem key={st} value={st}>{st}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              
              <div style={estAdmin() ? undefined : { display: 'none' }}>
                <Label>Forfait accepté</Label>
                <Select
                  value={updateForm.forfait || 'aucun'}
                  onValueChange={(value) => setUpdateForm(prev => ({ ...prev, forfait: value === 'aucun' ? '' : value }))}
                >
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="aucun">À choisir</SelectItem>
                    <SelectItem value="permis">Plan pour permis</SelectItem>
                    <SelectItem value="complet">Plan complet</SelectItem>
                    <SelectItem value="sur_mesure">Sur mesure</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {estAdmin() && (
                <PaiementsInterac key={selectedDevis.id} devisId={selectedDevis.id} prix={Number(selectedDevis.estimatedBudget || 0)}
                  paiement={selectedDevis.paiement || 'attente'} />
              )}

              {updateForm.status === STATUT_FERME && (
                <div>
                  <Label>Fin du dossier</Label>
                  <Select
                    value={updateForm.issue || 'aucune'}
                    onValueChange={(value) => setUpdateForm(prev => ({ ...prev, issue: value === 'aucune' ? '' : value }))}
                  >
                    <SelectTrigger className="mt-1" data-testid="case-issue"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="aucune">À choisir</SelectItem>
                      <SelectItem value="gagne">Gagné et terminé</SelectItem>
                      <SelectItem value="perdu">Perdu</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {updateForm.status === 'Plan en cours' && (
                <div>
                  <Label>Délai du dessin</Label>
                  <Input className="mt-1" value={updateForm.delai_dessin || ''} placeholder="Ex. : 2 semaines"
                    onChange={(e) => setUpdateForm(prev => ({ ...prev, delai_dessin: e.target.value }))} />
                </div>
              )}

              <div>
                <Label>Priorite</Label>
                <Select
                  value={updateForm.priority}
                  onValueChange={(value) => setUpdateForm(prev => ({ ...prev, priority: value }))}
                >
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Basse</SelectItem>
                    <SelectItem value="normal">Normale</SelectItem>
                    <SelectItem value="high">Haute</SelectItem>
                    <SelectItem value="urgent">Urgente</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Dessinatrice assignée</Label>
                <Select
                  value={updateForm.assigned_designer}
                  onValueChange={(value) => setUpdateForm(prev => ({ ...prev, assigned_designer: value }))}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Sélectionner…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="non-assigne">Personne pour l'instant</SelectItem>
                    {/* Les dessinatrices d'Abrisia, puis les autres membres de l'équipe */}
                    {['Noémie', 'Claudia', ...employees.map(e => e.name).filter(n => n && !['Noémie', 'Claudia'].includes(n))].map((nom) => (
                      <SelectItem key={nom} value={nom}>{nom}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div style={estAdmin() ? undefined : { display: 'none' }}>
                <Label>Prix convenu avec le client ($)</Label>
                <Input
                  type="number"
                  value={updateForm.estimated_budget}
                  onChange={(e) => setUpdateForm(prev => ({ ...prev, estimated_budget: e.target.value }))}
                  placeholder="Ex: 1000"
                  className="mt-1"
                />
                <p className="text-xs text-slate-500 mt-1">Sert au contrat et à la facture du dépôt (50 %).</p>
              </div>
            </div>

            <div>
              <Label>Note principale (résumé)</Label>
              <Textarea
                value={updateForm.admin_notes}
                onChange={(e) => setUpdateForm(prev => ({ ...prev, admin_notes: e.target.value }))}
                placeholder="Notes internes..."
                className="mt-1"
                rows={3}
              />
            </div>
          </div>

          {(selectedDevis.contratSigne || selectedDevis.reponseNon || (selectedDevis.paiements || []).length > 0) && (
            <div className="border-t pt-4 space-y-2 text-sm" data-testid="suivi-contrat">
              <h3 className="font-semibold">Devis, contrat et paiements</h3>
              {selectedDevis.estimatedBudget > 0 && <p>Prix convenu : <strong>{Number(selectedDevis.estimatedBudget).toLocaleString('fr-CA')} $</strong></p>}
              {selectedDevis.contratSigne && (
                <p className="text-teal-800">✍️ Devis accepté et contrat signé le <strong>{new Date(selectedDevis.contratSigne.date).toLocaleString('fr-CA')}</strong> par « {selectedDevis.contratSigne.nom} »
                  {selectedDevis.contratSigne.commentaire && <span className="block text-slate-600">Son commentaire : {selectedDevis.contratSigne.commentaire}</span>}</p>
              )}
              {selectedDevis.reponseNon && !selectedDevis.contratSigne && (
                <p className="text-amber-800">Le client a répondu <strong>non</strong>{selectedDevis.reponseNon.date ? ` le ${new Date(selectedDevis.reponseNon.date).toLocaleDateString('fr-CA')}` : ''}.
                  <span className="block text-slate-600">Son commentaire : {selectedDevis.reponseNon.commentaire || '(aucun)'}</span>
                  <span className="block text-slate-600">À vous de décider : « Fermer le dossier », « Devis à réviser », ou réviser avec « Demander au Robot Vendeur » plus bas.</span></p>
              )}
              {(selectedDevis.factures || []).map(f => (
                <p key={f.numero} className="text-slate-700">🧾 Facture <strong>no {f.numero}</strong> ({f.quoi.toLowerCase()}){f.date ? ` envoyée le ${new Date(f.date).toLocaleDateString('fr-CA')}` : ''}</p>
              ))}
              {(selectedDevis.paiements || []).map(p => (
                <p key={p.quoi} className="text-teal-800">💳 {p.quoi} payé : {Number(p.montant || 0).toLocaleString('fr-CA')} $ ({p.mode})</p>
              ))}
            </div>
          )}

          <AvisPhoto key={selectedDevis.id} devis={selectedDevis} />

          <div className="border-t pt-4">
            <PreparerAppel key={`appel-${selectedDevis.id}`} devisId={selectedDevis.id} />
            <CalculsClient key={`calc-${selectedDevis.id}`} devisId={selectedDevis.id}
              client={`${selectedDevis.prenom || ''} ${selectedDevis.nom || ''}`.trim()} />
            <NotesEtRobot key={selectedDevis.id} devisId={selectedDevis.id} notesInitiales={selectedDevis.notesCrm || []} />
          </div>

          {selectedDevis.historique && selectedDevis.historique.length > 0 && (
            <div className="border-t pt-4">
              <h3 className="font-semibold mb-2 flex items-center gap-2"><Mail className="w-4 h-4" /> Courriels envoyés</h3>
              <div className="space-y-2">
                {[...selectedDevis.historique].reverse().map((h, i) => (
                  <details key={`${h.date}-${i}`} className="bg-gray-50 rounded-md p-2 text-sm">
                    <summary className="cursor-pointer">
                      <strong>{h.objet}</strong> — {formatDate(h.date)}{h.par ? ` — par ${h.par}` : ''}
                    </summary>
                    <pre className="whitespace-pre-wrap font-sans text-gray-700 mt-2">{h.texte}</pre>
                  </details>
                ))}
              </div>
            </div>
          )}

          <div className="flex gap-3 pt-4 border-t">
            {onEmail && (
              <Button variant="outline" onClick={onEmail}>
                <Mail className="w-4 h-4 mr-2" /> Envoyer un courriel
              </Button>
            )}
            <Button
              onClick={onUpdate}
              disabled={updating}
              className="flex-1 bg-foret hover:bg-bois"
            >
              {updating ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Enregistrement...</>
              ) : (
                <><Check className="w-4 h-4 mr-2" /> Enregistrer</>
              )}
            </Button>
            {selectedDevis.status !== STATUT_FERME && (
              <Button variant="outline" onClick={() => onUpdate(STATUT_FERME)} disabled={updating}
                title="Range le dossier dans « Dossiers fermés ». Rien n'est effacé." data-testid="devis-fermer-dossier">
                <FolderClosed className="w-4 h-4 mr-2" /> Fermer le dossier
              </Button>
            )}
            <Button variant="outline" onClick={() => onClose(false)}>
              Fermer
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default DevisDetailModal;
