// COPO — tout premier script, chargé dans <head> par index.html (1.739, audit du code : sorti de la page pour la règle de sécurité CSP).
// Thème clair choisi : appliqué avant l'affichage (pas d'éclair sombre au démarrage).
try { if (localStorage.getItem('copo.theme') === 'light') document.documentElement.dataset.theme = 'light'; } catch (e) { }
// Compteur de visites GoatCounter (sans cookie), seulement sur copo-cnc.fr :
if (location.hostname === 'copo-cnc.fr') { var gcs = document.createElement('script'); gcs.async = true; gcs.src = 'https://gc.zgo.at/count.js'; gcs.setAttribute('data-goatcounter', 'https://copo-cnc.goatcounter.com/count'); document.head.appendChild(gcs); }
