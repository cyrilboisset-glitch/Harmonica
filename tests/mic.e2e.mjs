// Test E2E du micro : Chromium reçoit un fichier WAV à la place du micro.
// Usage : serveur lancé (npm start), puis node tests/mic.e2e.mjs [url]
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { wav } from './make-wav.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const URL_APP = process.argv[2] || 'http://localhost:8080/';
const dir = mkdtempSync(join(tmpdir(), 'hb-mic-'));
const errors = [];
const ok = (c, m) => { if (!c) errors.push(m); console.log((c ? '✓ ' : '✗ ') + m); };

// Leçon B2, exercice 1 : | 4:4 | -4:4 | 4:4 | -4:4 |  (harmonica réglé +15 cents, comme beaucoup de vrais)
wav(join(dir, 'juste.wav'), [[null, 0.6], ['4', 1.1], [null, 0.35], ['-4', 1.1], [null, 0.35], ['4', 1.1], [null, 0.35], ['-4', 1.1], [null, 1]], { detune: 15 });
wav(join(dir, 'faux.wav'), [[null, 0.5], ['5', 4]]);
wav(join(dir, 'tenue.wav'), [['4', 8]]);

async function session(file, fn) {
  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${file}`, '--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 }, permissions: ['microphone'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('Erreur JS : ' + e.message));
  await page.goto(URL_APP);
  await page.evaluate(() => localStorage.setItem('harmonica-blues-v1', JSON.stringify({ toutDebloque: true })));
  try { await fn(page); } finally { await browser.close(); }
}

// 1. Pas à pas, notes justes → l'exercice se termine
await session(join(dir, 'juste.wav'), async (page) => {
  await page.goto(URL_APP + '#/lecon/B2');
  await page.reload();
  const exo = page.locator('.exo').first();
  await exo.locator('[data-mode="pas"]').click();
  await exo.locator('.mic-on').click();
  await exo.locator('.step-note').waitFor();
  ok(await exo.locator('.harp-hole.target').count() === 1, 'Pas à pas : le trou attendu est entouré sur le schéma');
  await exo.locator('.step-done').waitFor({ timeout: 20000 }).catch(() => {});
  ok(await exo.locator('.step-done').count() === 1, 'Pas à pas : les 4 notes justes reconnues, exercice terminé');
  ok(await exo.locator('.tp-chip.res-ok').count() === 4, 'Pas à pas : 4 notes marquées ✓');
  console.log('   ' + (await exo.locator('.step-done').innerText().catch(() => '')));
});

// 2. Pas à pas, mauvais trou → correction
await session(join(dir, 'faux.wav'), async (page) => {
  await page.goto(URL_APP + '#/lecon/B2');
  await page.reload();
  const exo = page.locator('.exo').first();
  await exo.locator('[data-mode="pas"]').click();
  await exo.locator('.mic-on').click();
  await exo.locator('.tp-feedback.fb-ko').waitFor({ timeout: 8000 }).catch(() => {});
  const txt = await exo.locator('.tp-feedback').innerText().catch(() => '');
  ok(/Trou 5 au lieu de 4/.test(txt) && /plus à gauche/.test(txt), `Correction affichée : « ${txt.replace(/\n/g, ' ')} »`);
  ok(await exo.locator('.harp-hole.played-ko[data-hole="5"]').count() === 1, 'Schéma : le trou 5 joué est entouré en rouge');
});

// 3. À toi (en rythme) avec le micro → bilan
await session(join(dir, 'tenue.wav'), async (page) => {
  await page.goto(URL_APP + '#/lecteur');
  await page.fill('.tab-input', 'tempo=120\n| 4:2 4:2 | 4:4 |');
  await page.click('.load');
  await page.locator('[data-mode="atoi"]').click();
  await page.locator('.mic-on').click();
  await page.locator('.live').waitFor();
  await page.locator('.tp-countin').click();
  await page.locator('.tp-play').click();
  await page.locator('.tp-report:not([hidden])').waitFor({ timeout: 10000 }).catch(() => {});
  const rep = await page.locator('.tp-report').innerText().catch(() => '');
  ok(/100%/.test(rep), `À toi : bilan affiché (${rep.split('\n')[0]})`);
  await page.screenshot({ path: join(dir, 'atoi.png'), fullPage: false });
});

console.log('captures :', dir);
if (errors.length) { console.error('\nÉCHECS :\n' + errors.join('\n')); process.exit(1); }
console.log('\nTests micro OK.');
