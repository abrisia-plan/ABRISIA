import React, { lazy, Suspense } from "react";
import "./App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { Toaster } from "./components/ui/toaster";
import Header from "./components/Header";
import Footer from "./components/Footer";
import CookieBanner from "./components/CookieBanner";
import ChatBot from "./components/ChatBot";
import ScrollToTop from "./components/ScrollToTop";
import Home from "./pages/Home";
import Inspiration from "./pages/Inspiration";
import Collection from "./pages/Collection";
import EspacePro from "./pages/EspacePro";
import Devis from "./pages/Devis";
import SuiviProjet from "./pages/SuiviProjet";
import ReponseClient from "./pages/ReponseClient";
import Contrat from "./pages/Contrat";
import AutreDevis from "./pages/AutreDevis";
import Facture from "./pages/Facture";
import Modifications from "./pages/Modifications";
import RendezVous from './pages/RendezVous';
import Contact from "./pages/Contact";
import About from "./pages/About";
import FAQ from "./pages/FAQ";
import APropos from "./pages/APropos";
import Carrieres from "./pages/Carrieres";
import PageIntrouvable from "./pages/PageIntrouvable";
import PlansRegion from "./pages/PlansRegion";
import ServicePage from "./pages/ServicePage";
import SERVICE_PAGES from "./data/servicePages.json";
import MentionsLegales from "./pages/Legal/MentionsLegales";
import PolitiqueConfidentialite from "./pages/Legal/PolitiqueConfidentialite";
import ConditionsVente from "./pages/Legal/ConditionsVente";
// L'admin et l'espace employé se chargent seulement quand on les ouvre : le site public s'affiche plus vite
const Login = lazy(() => import("./pages/Admin/Login"));
const AdminPanel = lazy(() => import("./pages/Admin/AdminPanel"));
const Atelier = lazy(() => import("./pages/Admin/Atelier"));
const EmployeePortal = lazy(() => import("./pages/EmployeePortal").then((m) => ({ default: m.EmployeePortal })));
const Charge = ({ children }) => <Suspense fallback={null}>{children}</Suspense>;
import Temoignage from "./pages/Temoignage";

function App() {
  return (
    <HelmetProvider>
    <div className="App">
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          {/* Routes publiques avec Header et Footer */}
          <Route path="/*" element={
            <div className="site-public">
              <Header />
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/inspiration" element={<Inspiration />} />
                <Route path="/kit" element={<Navigate to="/collection" replace />} />
                <Route path="/collection" element={<Collection />} />
                <Route path="/espace-pro" element={<EspacePro />} />
                <Route path="/devis" element={<Devis />} />
                <Route path="/suivi/:id/:etape" element={<SuiviProjet />} />
                <Route path="/reponse/:id" element={<ReponseClient />} />
                <Route path="/contrat/:id" element={<Contrat />} />
                <Route path="/autre-devis/:id" element={<AutreDevis />} />
                <Route path="/facture/:id" element={<Facture />} />
                <Route path="/modifications/:id" element={<Modifications />} />
                <Route path="/feedback" element={<Navigate to="/temoignage" replace />} />
                <Route path="/contact" element={<Contact />} />
                <Route path="/rendez-vous" element={<RendezVous />} />
                <Route path="/about" element={<About />} />
                <Route path="/faq" element={<FAQ />} />
                <Route path="/a-propos" element={<APropos />} />
                <Route path="/carrieres" element={<Carrieres />} />
                <Route path="/plans-maison-saguenay-lac-saint-jean" element={<PlansRegion />} />
                <Route path="/plan-de-chalet" element={<Navigate to="/plan-de-maison" replace />} />
                {SERVICE_PAGES.map((p) => (
                  <Route key={p.slug} path={`/${p.slug}`} element={<ServicePage slug={p.slug} />} />
                ))}
                <Route path="/mentions-legales" element={<MentionsLegales />} />
                <Route path="/politique-confidentialite" element={<PolitiqueConfidentialite />} />
                <Route path="/conditions-de-vente" element={<ConditionsVente />} />
                <Route path="*" element={<PageIntrouvable />} />
              </Routes>
              <Footer />
              <CookieBanner />
              <ChatBot />
            </div>
          } />
          
          {/* Routes admin sans Header/Footer */}
          <Route path="/admin" element={<Charge><Login /></Charge>} />
          <Route path="/admin/dashboard" element={<Navigate to="/admin/panel" replace />} />
          <Route path="/admin/cms" element={<Navigate to="/admin/panel" replace />} />
          <Route path="/admin/panel" element={<Charge><AdminPanel /></Charge>} />
          <Route path="/admin/atelier" element={<Charge><Atelier /></Charge>} />
          <Route path="/temoignage" element={<Temoignage />} />
          
          {/* Routes espace employé */}
          <Route path="/connexion-employe" element={<Navigate to="/admin" replace />} />
          <Route path="/espace-employe" element={<Charge><EmployeePortal /></Charge>} />
        </Routes>
        <Toaster />
      </BrowserRouter>
    </div>
    </HelmetProvider>
  );
}

export default App;