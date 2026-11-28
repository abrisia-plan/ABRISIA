import React from 'react';
import LegalPage from '../../components/LegalPage';

// Texte modifiable dans l'admin : Pages légales → Conditions de vente
const ConditionsVente = () => (
  <LegalPage pageId="conditions-de-vente" defaultTitle="Conditions de vente" path="/conditions-de-vente" />
);

export default ConditionsVente;
