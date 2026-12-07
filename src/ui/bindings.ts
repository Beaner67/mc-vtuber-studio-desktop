export interface StudioAction {
  id: string;
  label: string;
  run: () => void;
  defaultKey?: string;
}

const storageKey = 'mc-vtuber:bindings:v1';

function keyboardChord(event: KeyboardEvent): string {
  if (['Control','Shift','Alt','Meta','Tab','Escape','Dead','Process','Unidentified'].includes(event.key)) return '';
  const key = event.key === ' ' ? 'Space' : event.key.length === 1 ? event.key.toUpperCase() : event.key;
  return [event.ctrlKey && 'Ctrl',event.altKey && 'Alt',event.shiftKey && 'Shift',event.metaKey && 'Meta',key].filter(Boolean).join('+');
}

export function installBindings(actions: StudioAction[], refreshHints: (key: (id: string) => string) => void) {
  const host = document.getElementById('shortcut-list')!;
  const message = document.getElementById('shortcut-message')!;
  const bindings = new Map<string,string>();
  let saved: Record<string,string> = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch { /* Use the defaults. */ }
  let editing: StudioAction | null = null;
  const buttons = new Map<string,HTMLButtonElement>();
  for (const action of actions) {
    const value = typeof saved[action.id] === 'string' ? saved[action.id] : action.defaultKey || '';
    bindings.set(action.id, value && ![...bindings.values()].includes(value) ? value : '');
    const row = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = action.label;
    const button = document.createElement('button');
    button.type = 'button';
    button.onclick = () => {
      editing = action;
      message.textContent = 'Press a key combination or a mouse side button. Delete clears it. Escape cancels.';
      render();
    };
    buttons.set(action.id, button);
    row.append(label, button);
    host.append(row);
  }
  const filter = document.getElementById('binding-filter') as HTMLInputElement;
  filter.oninput = () => {
    const query = filter.value.toLowerCase().trim();
    actions.forEach(a => { buttons.get(a.id)!.parentElement!.hidden = !a.label.toLowerCase().includes(query); });
    if (editing) finish();
  };
  const keyFor = (id: string) => bindings.get(id) || '';
  function render() {
    for (const action of actions) {
      const button = buttons.get(action.id)!;
      button.textContent = editing === action ? 'Listening…' : keyFor(action.id) || 'Unassigned';
      button.setAttribute('aria-label', action.label + ', ' + button.textContent);
    }
    refreshHints(keyFor);
  }
  function finish() {
    editing = null;
    message.textContent = '';
    render();
  }
  function handle(event: Event, chord: string) {
    if (editing) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!chord) return;
      if (chord === 'Escape') { finish(); return; }
      const value = ['Delete','Backspace'].includes(chord) ? '' : chord;
      const owner = value && actions.find(a => a !== editing && keyFor(a.id) === value);
      if (owner) { message.textContent = value + ' is assigned to ' + owner.label + '. Choose another binding.'; return; }
      bindings.set(editing.id, value);
      localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(bindings)));
      finish();
      return;
    }
    const target = event.target;
    if (!chord || document.querySelector('dialog[open]') || (target instanceof HTMLElement &&
      (target.isContentEditable || target.closest('textarea,select,input:not([type=checkbox]):not([type=radio])')))) return;
    const action = actions.find(a => keyFor(a.id) === chord);
    if (!action) return;
    event.preventDefault();
    action.run();
  }
  window.addEventListener('keydown', e => {
    if (e.isComposing || e.repeat) return;
    if (editing && e.key === 'Tab') { finish(); return; }
    if (!editing && e.key === 'Escape' && document.body.classList.contains('hide-controls')) {
      actions.find(a => a.id === 'ui')!.run();
      return;
    }
    handle(e, e.key === 'Escape' ? 'Escape' : keyboardChord(e));
  }, true);
  window.addEventListener('mousedown', e => { if (e.button === 3 || e.button === 4) handle(e, 'Mouse ' + (e.button + 1)); });
  window.addEventListener('auxclick', e => {
    if (e.button >= 3 && [...bindings.values()].includes('Mouse ' + (e.button + 1))) e.preventDefault();
  });
  host.closest('dialog')!.addEventListener('close', finish);
  document.getElementById('shortcut-defaults')!.onclick = () => {
    actions.forEach(a => bindings.set(a.id, a.defaultKey || ''));
    localStorage.removeItem(storageKey);
    finish();
  };
  render();
}
