// Test de bout en bout (Playwright) : l'appli se charge, le schéma joue, le lecteur avance.
// Usage : lancer un serveur (npm start) puis : node tests/e2e.mjs [url] [dossier-captures]
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const URL_APP = process.argv[2] || 'http://localhost:8080/';
const SHOTS = process.argv[3] || null;
const errors = [];
const ok = (cond, msg) => { if (!cond) errors.push(msg); console.log((cond ? '✓ ' : '✗ ') + msg); };

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ ...devices['Pixel 7'] });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('Erreur JS : ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('Console : ' + m.text()); });

await page.goto(URL_APP);
await page.waitForSelector('.hero .harp-svg');
ok(true, 'Accueil chargé');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/1-accueil.png`, fullPage: true });

// Toucher le trou 4 (moitié haute = souffler)
const hit = page.locator('.hero .hit-blow[data-hole="4"]');
const box = await hit.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.waitForTimeout(150);
ok(await page.locator('.hero .harp-hole[data-hole="4"].on-blow').count() === 1, 'Trou 4 soufflé s’allume au toucher');
const state = await page.evaluate(async () => (await import('./js/audio/engine.js')).getContext()?.state);
ok(state === 'running', `AudioContext démarré par le geste (${state})`);
await page.mouse.up();

// Parcours
await page.goto(URL_APP + '#/parcours');
await page.waitForSelector('.module');
ok(await page.locator('.lesson').count() >= 9, 'Parcours : leçons listées');
ok(await page.locator('.lesson.locked').count() >= 1, 'Parcours : leçons verrouillées dans l’ordre');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-parcours.png`, fullPage: true });

// Leçon B6 (via « tout débloquer »)
await page.locator('.switch').first().click();
await page.goto(URL_APP + '#/lecon/B6');
await page.waitForSelector('.tp');
ok(await page.locator('.exo').count() === 3, 'Leçon B6 : 3 exercices');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/3-lecon.png`, fullPage: true });

// Lecture du 2e exercice (shuffle) sans décompte
const tp = page.locator('.exo').nth(1);
await tp.locator('.tp-countin').click();
await tp.locator('.tp-play').click();
await page.waitForTimeout(900);
ok(await tp.locator('.tp.playing').count() === 1 || await tp.locator('.playing').count() === 1, 'Lecture en cours');
ok(await tp.locator('.tp-chip.now').count() >= 1, 'Curseur : une note surlignée dans la tab');
ok(await tp.locator('.harp-hole.on-draw, .harp-hole.on-blow').count() >= 1, 'Schéma : trous allumés pendant la lecture');
if (SHOTS) await tp.screenshot({ path: `${SHOTS}/4-lecteur-en-lecture.png` });
await tp.locator('.tp-play').click();
ok(await tp.locator('.playing').count() === 0, 'Pause');

// Page harmonica
await page.goto(URL_APP + '#/harmonica');
await page.waitForSelector('.bend-chip');
ok(await page.locator('.bend-chip').count() === 12, 'Schéma : 12 bends (1+2+3+1+1 aspirés, 1+1+2 soufflés)');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/5-harmonica.png`, fullPage: true });

// Lecteur libre
await page.goto(URL_APP + '#/lecteur');
await page.waitForSelector('.tp-strip');
await page.fill('.tab-input', 'tempo=80\n| -5\':1 |');
await page.click('.load');
ok(await page.locator('.tp-error').count() === 1, 'Lecteur libre : note impossible (-5\') refusée');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/6-lecteur-libre.png`, fullPage: true });

// Hors-ligne : le service worker est actif
await page.goto(URL_APP);
const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
ok(sw, 'Service worker actif (hors-ligne)');

await browser.close();
if (errors.length) {
  console.error('\nÉCHECS :\n' + errors.join('\n'));
  process.exit(1);
}
console.log('\nTous les tests E2E passent.');
