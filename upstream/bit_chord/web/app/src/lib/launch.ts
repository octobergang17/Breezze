export function failLaunch(): void {
  document.getElementById('breezze-launch')?.setAttribute('data-failed', '');
}

export function finishLaunch(): void {
  const launch = document.getElementById('breezze-launch');
  if (!launch || launch.inert) return;

  document.documentElement.removeAttribute('data-launching');
  document.getElementById('root')?.removeAttribute('inert');
  performance.mark('breezze:app-ready');

  // Skip the fade if the destination renders before the mark becomes visible.
  const mark = launch.querySelector('img');
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !mark?.naturalWidth || Number(getComputedStyle(mark).opacity) < 0.5 ||
      launch.hasAttribute('data-slow') || launch.hasAttribute('data-failed')) {
    launch.remove();
    return;
  }

  launch.inert = true;
  launch.style.pointerEvents = 'none';
  const reveal = launch.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out' });
  void reveal.finished.then(() => launch.remove(), () => launch.remove());
}
