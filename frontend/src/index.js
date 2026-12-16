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

// Retire l'écran d'accueil (logo) une fois le site prêt : au moins 0,8 s pour qu'on voie le logo.
const splash = document.getElementById("splash");
if (splash && document.documentElement.classList.contains("avec-splash")) {
  setTimeout(() => {
    splash.classList.add("cache");
    setTimeout(() => {
      splash.remove();
      document.documentElement.classList.remove("avec-splash");
    }, 500);
  }, 800);
} else if (splash && document.documentElement.classList.contains("recharge")) {
  // Rechargement : le même écran reste 0,5 s, puis s'efface
  setTimeout(() => {
    splash.classList.add("cache");
    setTimeout(() => {
      splash.remove();
      document.documentElement.classList.remove("recharge");
    }, 300);
  }, 500);
} else if (splash) {
  // Rechargement : l'écran se cache tout seul dès que la page est affichée (voir index.html) ;
  // on le retire seulement après, pour éviter un éclair blanc entre les deux
  setTimeout(() => splash.remove(), 3000);
}
