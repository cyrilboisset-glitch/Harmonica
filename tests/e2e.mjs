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

// Parcours complet : 25 leçons, modules C à F
await page.goto(URL_APP + '#/parcours');
await page.waitForSelector('.module');
ok(await page.locator('.modules > .module:not(#morceaux) .lesson').count() === 25, 'Parcours : 25 leçons (A à F)');
await page.goto(URL_APP + '#/lecon/E3');
await page.waitForSelector('.tp');
ok(await page.locator('.exo').count() === 3, 'Leçon E3 (bends) : 3 exercices');
await page.goto(URL_APP + '#/lecon/F3');
await page.waitForSelector('.lien-lecon');
ok(await page.locator('.lien-lecon[href="#/jam"]').count() === 1, 'Leçon F3 : lien vers la jam');

// Morceaux
await page.goto(URL_APP + '#/morceaux');
await page.waitForSelector('.levels .lesson');
const nSongs = await page.locator('.levels .lesson').count();
ok(nSongs >= 15 && nSongs <= 20, `Morceaux : ${nSongs} morceaux listés (15 à 20)`);
if (SHOTS) await page.screenshot({ path: `${SHOTS}/7-morceaux.png`, fullPage: true });
await page.goto(URL_APP + '#/morceau/chicken-shack');
await page.waitForSelector('.morceau .tp');
const yt = await page.locator('.ecoute a').first().getAttribute('href');
ok(yt.startsWith('https://www.youtube.com/results?search_query=') && yt.includes('harmonica'), 'Morceau : lien YouTube = lien de recherche');
const dz = await page.locator('.ecoute a').nth(1).getAttribute('href');
ok(dz.startsWith('https://www.deezer.com/search/'), 'Morceau : lien Deezer = lien de recherche');
ok(await page.locator('.badge-arr').count() === 1, 'Morceau : badge « Arrangement simplifié »');
await page.locator('.self-eval .switch').click();
ok(await page.evaluate(() => JSON.parse(localStorage.getItem('harmonica-blues-v1')).morceaux['chicken-shack'] === true), 'Morceau : case « appris » enregistrée');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/8-morceau.png`, fullPage: true });

// Jam
await page.goto(URL_APP + '#/jam');
await page.waitForSelector('.jam-grid .jg-cell');
ok(await page.locator('.jg-cell').count() === 12, 'Jam : grille de 12 mesures');
await page.fill('.tempo', '140');
await page.locator('.tempo').dispatchEvent('input');
await page.click('.jam-play');
await page.waitForTimeout(2600);
ok(await page.locator('.jg-cell.on').count() === 1, 'Jam : la mesure en cours s’allume');
const num = Number(await page.locator('.jb-num').textContent());
ok(num >= 2, `Jam : le compteur avance (mesure ${num})`);
if (SHOTS) await page.screenshot({ path: `${SHOTS}/9-jam.png`, fullPage: true });
await page.click('.jam-play');
ok(await page.locator('.jam-play.on').count() === 0, 'Jam : arrêt');

// Séance du jour
await page.goto(URL_APP + '#/routine');
await page.waitForSelector('.etape');
ok(await page.locator('.etape').count() === 5, 'Séance du jour : 5 étapes');
ok(await page.locator('.cal-day').count() === 28, 'Séance du jour : calendrier de 4 semaines');
await page.locator('.etape .switch').first().click();
ok(await page.locator('.cal-day.today.on').count() === 1, 'Séance du jour : aujourd’hui marqué comme pratiqué');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/10-routine.png`, fullPage: true });

// Réglages : liste « À vérifier » générée depuis le contenu
await page.goto(URL_APP + '#/reglages');
await page.waitForSelector('.todo-list li');
ok(await page.locator('.todo-list li').count() > 10, 'Réglages : liste « À vérifier » complète');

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
