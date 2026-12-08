const opening = document.getElementById('opening')!;
const studio = document.documentElement.dataset.view === 'studio';

if ('ipc' in window || 'studioWindow' in window) {
  // WebView2 delivers precision touchpad pinches as Ctrl+wheel when zoom gestures are enabled.
  window.addEventListener('wheel', event => {
    if (event.ctrlKey) event.preventDefault();
  }, {capture: true, passive: false});
}

async function openStudio(): Promise<void> {
  if (!studio) opening.remove();
  try {
    const { firstFrame } = await import('./main');
    if (!studio) return;
    await firstFrame;
    opening.remove();
  } catch (error) {
    console.error('Studio startup failed', error);
    if (!studio) return;
    const status = opening.querySelector<HTMLElement>('.opening-status')!;
    status.textContent = /webgl/i.test(String(error))
      ? 'The studio needs WebGL. Enable hardware acceleration and reopen it.'
      : 'The studio could not open. Close the window and try again.';
    opening.classList.add('failed');
  }
}

void openStudio();
