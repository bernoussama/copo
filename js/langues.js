// COPO — liste des langues de l'interface, chargée par index.html juste avant lang/en.js (1.739 : sortie de la page pour la règle de sécurité CSP).
/* langues de l'interface : le français est la langue des textes, l'anglais est intégré, les autres sont des dictionnaires dans lang/xx.js,
   chargés seulement quand on les choisit (un texte absent d'un dictionnaire s'affiche en anglais). Pour ajouter une langue : une ligne ici + lang/xx.js. */
window.COPO_LANGS = [
  { k: 'fr', name: 'Français', short: 'FR', ok: 'Interface en français.' },
  { k: 'en', name: 'English', short: 'EN', ok: 'Interface in English.' },
  { k: 'de', name: 'Deutsch', short: 'DE', ok: 'Oberfläche auf Deutsch.', file: 'lang/de.js?v=1.739', html: 'de', plur: false },
  { k: 'zh', name: '中文（简体）', short: '中文', ok: '界面已切换为中文。', file: 'lang/zh.js?v=1.739', html: 'zh-CN', plur: false },
];
window.LDICT = {}; window.COPO_LANG = (k, d) => { LDICT[k] = d; };
(() => { let v = null; try { v = localStorage.getItem('copo.lang'); } catch (e) { } const nav = (navigator.language || '').toLowerCase();
  const L = COPO_LANGS.find(l => l.k === v) || COPO_LANGS.find(l => nav.startsWith(l.k)); if (L && L.file) document.write('<script src="' + L.file + '"><\/script>'); })();
