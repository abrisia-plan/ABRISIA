import React from 'react';
import { Link } from 'react-router-dom';
import SEO from '../components/SEO';

// Adresse qui n'existe pas (lien mal copié, ancienne page)
const PageIntrouvable = () => (
  <div className="min-h-[70vh] pt-28 pb-16 px-4 bg-stone-50 flex items-center justify-center">
    <SEO title="Page introuvable" noindex />
    <div className="text-center max-w-xl">
      <h1 className="text-4xl md:text-5xl font-bold text-slate-800 mb-4">Page introuvable</h1>
      <p className="text-lg text-slate-600 mb-8">Cette adresse n'existe pas ou la page a été déplacée.</p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link to="/" className="px-6 py-3 rounded-full bg-teal-700 hover:bg-teal-800 text-white font-semibold">Retour à l'accueil</Link>
        <Link to="/contact" className="px-6 py-3 rounded-full border border-teal-700 text-teal-700 font-semibold">Nous écrire</Link>
      </div>
    </div>
  </div>
);

export default PageIntrouvable;
