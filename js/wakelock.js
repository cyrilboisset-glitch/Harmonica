// Garder l'écran allumé pendant la lecture (Screen Wake Lock API, si disponible).
let lock = null;
let wanted = false;

export async function keepAwake(on) {
  wanted = on;
  try { window.AndroidBridge?.keepAwake(!!on); } catch { /* hors appli Android */ }
  try {
    if (on && !lock && 'wakeLock' in navigator) {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } else if (!on && lock) {
      await lock.release();
      lock = null;
    }
  } catch { /* refusé (batterie faible, onglet caché…) : sans gravité */ }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wanted) keepAwake(true);
});
