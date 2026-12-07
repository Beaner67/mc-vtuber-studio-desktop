import { afterEach, expect, it, vi } from 'vitest';
import { UiOverlay } from '../ui/notifications';

afterEach(() => vi.unstubAllGlobals());

it('distinguishes searching from a lost face and clears detection history between sessions', () => {
  const face = {textContent: 'Off'};
  const webcam = {dataset: {}, querySelector: () => ({hidden: false})};
  vi.stubGlobal('document', {getElementById: (id: string) => id === 'face-state' ? face : webcam});
  const ui = new UiOverlay();

  ui.setWebcamState('starting');
  ui.setWebcamState('on');
  ui.setFaceSignal(false);
  expect(face.textContent).toBe('Searching');
  ui.setFaceSignal(true);
  expect(face.textContent).toBe('Tracking');
  ui.setFaceSignal(false);
  expect(face.textContent).toBe('Lost');
  ui.setFaceSignal(true);
  expect(face.textContent).toBe('Tracking');
  ui.setWebcamState('off');
  expect(face.textContent).toBe('Off');
  ui.setWebcamState('starting');
  ui.setFaceSignal(false);
  expect(face.textContent).toBe('Searching');
});
