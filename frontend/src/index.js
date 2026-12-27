import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import "./theme-public.css";
import App from "./App";

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Retire l'écran d'accueil (logo) une fois le site prêt : d'un seul coup, sans fondu (le fondu faisait pâlir le vert).
// Première visite : au moins 0,8 s pour qu'on voie le logo ; rechargement : 0,5 s.
const splash = document.getElementById("splash");
const html = document.documentElement;
if (splash && (html.classList.contains("avec-splash") || html.classList.contains("recharge"))) {
  const debut = Date.now();
  const minimum = html.classList.contains("avec-splash") ? 800 : 500;
  const retirer = () => {
    // L'admin se charge en deux temps : on attend que sa page soit affichée (5 s au plus), pour éviter un éclair vide
    const affichee = (document.querySelector(".App")?.offsetHeight || 0) > 100;
    const attente = Date.now() - debut;
    if (attente < minimum || (!affichee && attente < 5000)) {
      setTimeout(retirer, 50);
      return;
    }
    splash.remove();
    html.classList.remove("avec-splash", "recharge");
  };
  retirer();
} else if (splash) {
  // Rechargement : l'écran se cache tout seul dès que la page est affichée (voir index.html) ;
  // on le retire seulement après, pour éviter un éclair blanc entre les deux
  setTimeout(() => splash.remove(), 3000);
}
