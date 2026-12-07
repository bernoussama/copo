// Pilote de Chrome pour les tests : puppeteer-core (installé par « npm --prefix tests install »),
// ou à défaut Playwright s'il est installé sur la machine (même interface, adaptée ici).
'use strict';
const fs = require('node:fs');

function cheminChrome() {
  const c = [process.env.COPO_CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return c.find(p => p && fs.existsSync(p)) || null;
}

async function lancer({ headless = true, args = [] } = {}) {
  let pup = null;
  try { pup = require('puppeteer-core'); } catch { }
  if (pup) {
    const chemin = cheminChrome();
    if (!chemin) throw new Error('Chrome ou Edge introuvable : indiquez son chemin dans la variable COPO_CHROME.');
    return pup.launch({ executablePath: chemin, headless, defaultViewport: headless ? undefined : null, args, protocolTimeout: 0 });
  }
  let pw = null;
  try { pw = require('playwright'); } catch { }
  if (!pw) throw new Error('Ni puppeteer-core ni Playwright : lancez « npm --prefix tests install ».');
  const nav = await pw.chromium.launch({ headless, args, ...(process.env.COPO_CHROME ? { executablePath: process.env.COPO_CHROME } : {}) });
  // interface de puppeteer utilisée par les tests
  const page = p => Object.assign(Object.create(p), {
    evaluateOnNewDocument: f => p.addInitScript(f),
    // puppeteer passe plusieurs arguments, Playwright un seul : la fonction est appelée dans la page avec tous ses arguments
    evaluate: (f, ...a) => p.evaluate(([src, a2]) => (0, eval)('(' + src + ')')(...a2), [f.toString(), a]),
    waitForFunction: f => p.waitForFunction(f, null, { timeout: 0 }),
    on: (ev, cb) => p.on(ev, cb),
    goto: (u, o) => p.goto(u, o),
    close: () => p.close(),
    setDefaultTimeout: t => p.setDefaultTimeout(t),
  });
  const nouvellePage = async () => { const p = await nav.newPage(); p.setDefaultTimeout(0); return page(p); };
  return {
    newPage: nouvellePage,
    // avec Playwright, chaque browser.newPage() a déjà son propre contexte, fermé avec la page
    createBrowserContext: async () => {
      let p = null;
      return { newPage: async () => (p = await nouvellePage()), close: async () => { if (p) await p.close(); } };
    },
    pages: async () => [page(await nav.newPage())],
    close: () => nav.close(),
    on: (ev, cb) => nav.on(ev, cb),
  };
}

module.exports = { lancer, cheminChrome };
