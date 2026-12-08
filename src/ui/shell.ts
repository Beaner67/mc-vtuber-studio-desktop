import { installBindings, type StudioAction } from './bindings';
import GUI, {BooleanController, FunctionController, NumberController, OptionController, type Controller} from 'lil-gui';
import type {GuiCallbacks} from './gui';

import {
  Box, Camera, Check, ChevronDown, Image as ImageIcon, Maximize, Mic, MicOff, Minus, PanelLeftClose, PanelLeftOpen,
  PersonStanding, RotateCcw, ScanFace, Search, Upload, UserRound, Video, VideoOff, X,
  createElement, type IconNode,
} from 'lucide';

const icons: Record<string, IconNode> = {
  mark: Box, Avatar: UserRound, Tracking: ScanFace, Pose: PersonStanding, Scene: ImageIcon, Camera,
  webcam: Video, webcamOff: VideoOff, mic: Mic, micOff: MicOff, upload: Upload,
  collapse: PanelLeftClose, open: PanelLeftOpen, reset: RotateCcw, search: Search,
  minimize: Minus, maximize: Maximize, close: X,
};

function icon(name: string) {
  return createElement(icons[name], {'stroke-width': '1.75', 'aria-hidden': 'true', focusable: 'false'});
}

function notice(name: string): void {
  const titles: Record<string,string> = {shortcuts:'Keyboard shortcuts',privacy:'Privacy policy',terms:'Terms of service'};
  document.getElementById('notice-title')!.textContent = titles[name];
  for (const key of Object.keys(titles)) document.getElementById(key+'-copy')!.hidden = key !== name;
  (document.getElementById('studio-notice') as HTMLDialogElement).showModal();
}

export function mountShell(sections: Record<string, (GUI | Controller)[]>, actions: GuiCallbacks): void {
  for (const [name, node] of Object.entries({chevron: ChevronDown, check: Check, dash: Minus})) {
    const svg = createElement(node, {'stroke-width': name === 'chevron' ? '1.75' : '3'});
    document.documentElement.style.setProperty('--' + name, 'url("data:image/svg+xml,' + encodeURIComponent(svg.outerHTML) + '")');
  }
  const tabs = document.getElementById('panel-tabs')!;
  const search = document.getElementById('settings-search') as HTMLInputElement;
  const title = document.getElementById('panel-title')!;
  const preferences = 'mc-vtuber:shell:';
  let panel = localStorage.getItem(preferences+'panel') || 'Avatar';
  if (!Object.hasOwn(sections,panel)) panel = 'Avatar';
  const compact = matchMedia('(max-width:1099px)');
  const openPanel = document.getElementById('open-panel')!;
  let collapsed = compact.matches || localStorage.getItem(preferences+'collapsed') === 'true';
  let searchFolders: GUI[] = [];
  const buttons = new Map<string, HTMLButtonElement>();
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach(el=>el.append(icon(el.dataset.icon!)));
  document.querySelectorAll<HTMLButtonElement>('button[aria-label]').forEach(b => {
    if (!b.textContent?.trim() && !b.dataset.tooltip) b.dataset.tooltip = b.getAttribute('aria-label')!;
  });
  function filter(): void {
    const query = search.value.trim().toLowerCase();
    searchFolders.forEach(folder => folder.close());
    searchFolders = [];
    let found = false;
    for (const [name, items] of Object.entries(sections)) for (const item of items) {
      const active = name === panel;
      let match = !query;
      if (active && query && item instanceof GUI) {
        const whole = item.$title.textContent!.toLowerCase().includes(query);
        for (const c of item.controllersRecursive()) {
          const visible = whole || c.$name.textContent!.toLowerCase().includes(query);
          c.domElement.classList.toggle('search-hidden',!visible);
          if (visible) match = true;
        }
        if (match && item._closed) { searchFolders.push(item); item.open(); }
      } else if (item instanceof GUI) {
        item.controllersRecursive().forEach(c=>c.domElement.classList.remove('search-hidden'));
      } else {
        match = item.$name.textContent!.toLowerCase().includes(query);
      }
      item.domElement.classList.toggle('other-section',!active || !match);
      if (active && match && !item._hidden) found = true;
    }
    document.getElementById('avatar-settings')!.hidden = panel !== 'Avatar';
    if (panel === 'Avatar') document.querySelectorAll<HTMLElement>('#avatar-settings [data-search]').forEach(row => {
      const match = !query || row.dataset.search!.includes(query) || row.textContent!.toLowerCase().includes(query);
      row.classList.toggle('search-hidden', !match);
      if (match && !row.hidden) found = true;
    });
    const mouth = document.getElementById('mouth-activity')!;
    mouth.hidden = panel !== 'Tracking' || (!!query && !'mouth activity expression source level'.includes(query));
    if (!mouth.hidden) found = true;
    document.getElementById('empty-search')!.hidden = !query || found;
  }
  function display(): void {
    title.textContent = panel;
    document.body.classList.toggle('inspector-closed',collapsed);
    for (const [key,button] of buttons) button.setAttribute('aria-pressed',String(key === panel && !collapsed));
    openPanel.hidden = !collapsed;
    document.querySelector('.panel-scroll')!.scrollTop = 0;
    window.dispatchEvent(new Event('studio-layout-change'));
    localStorage.setItem(preferences+'panel',panel);
    if (!compact.matches) localStorage.setItem(preferences+'collapsed',String(collapsed));
    search.value = '';
    filter();
  }
  function select(name: string): void { panel = name; collapsed = false; display(); }
  for (const name of ['Avatar','Tracking','Pose','Scene','Camera']) {
    const button = document.createElement('button');
    button.append(icon(name),document.createTextNode(name));
    button.onclick = () => select(name);
    tabs.append(button); buttons.set(name,button);
  }
  const toggle = () => { collapsed = !collapsed; display(); };
  openPanel.onclick = () => { collapsed = false; display(); document.getElementById('collapse-panel')!.focus(); };
  document.getElementById('collapse-panel')!.onclick = () => { toggle(); openPanel.focus(); };
  compact.addEventListener('change', () => {
    collapsed = compact.matches || localStorage.getItem(preferences+'collapsed') === 'true';
    display();
  });
  search.oninput = filter;
  display();

  const tour = document.getElementById('studio-tour') as HTMLDialogElement;
  const steps = [...tour.querySelectorAll('section')];
  const progress = document.getElementById('tour-progress')!;
  const back = document.getElementById('tour-back') as HTMLButtonElement;
  const next = document.getElementById('tour-next')!;
  let step = 0;
  function showStep(index: number) {
    step = index;
    steps.forEach((section, i) => section.hidden = i !== step);
    progress.textContent = `Step ${step + 1} of ${steps.length}`;
    back.disabled = step === 0;
    next.textContent = step === steps.length - 1 ? 'Finish' : 'Next';
    const heading = steps[step].querySelector('h3')!;
    heading.setAttribute('aria-describedby', 'tour-progress');
    heading.focus();
  }
  function openTour() {
    tour.showModal();
    showStep(0);
  }
  back.onclick = () => showStep(step - 1);
  next.onclick = () => step === steps.length - 1 ? tour.close() : showStep(step + 1);
  document.getElementById('tour-close')!.onclick = () => tour.close();
  document.getElementById('open-tour')!.onclick = openTour;

  type Command = [string, () => void];
  const menus: Record<string,Command[]> = {
    File: [['Load skin…',actions.onUploadClick],['Default skin',actions.onResetPlaceholder],['Load VRM…',actions.onUploadVrmClick],
      ['Import settings…',actions.onImportSettingsClick],['Export settings…',actions.onExportSettings],['Reset all settings',actions.onResetAll]],
    View: [['Hide UI',actions.onToggleUi],['Toggle inspector',toggle],['Performance',()=>select('Performance')],['OBS overlay',()=>select('OBS overlay')]],
    Help: [['Studio tour',openTour],['Keyboard shortcuts',()=>notice('shortcuts')],['Getting started',()=>{document.getElementById('first-guide')!.hidden=false; select('Avatar');}],
      ['Privacy policy',()=>notice('privacy')],['Terms of service',()=>notice('terms')]],
  };
  const click = (id: string) => () => document.getElementById(id)?.click();
  const shortcuts: StudioAction[] = [
    {id:'ui', label:'Hide or show interface', defaultKey:'H', run:actions.onToggleUi},
    {id:'webcam', label:'Start or stop webcam', defaultKey:'W', run:actions.onToggleWebcam},
    {id:'preview', label:'Show or hide preview', defaultKey:'V', run:actions.onTogglePreview},
    {id:'calibrate', label:'Calibrate neutral pose', defaultKey:'C', run:actions.onCalibrate},
    {id:'mic', label:'Start or stop microphone', run:actions.onToggleMic},
    {id:'body', label:'Track body', run:click('body-toggle')}, {id:'hands',label:'Track hands',run:click('hands-toggle')},
    {id:'inspector', label:'Toggle settings panel', run:toggle},
    {id:'reset-view',label:'Reset camera',run:click('reset-view')},
    ...['full','upper','head'].map((id,i)=>({id, label:['Full body view','Half view','Face view'][i],run:()=>document.querySelector<HTMLButtonElement>('[data-frame='+id+']')!.click()})),
    ...Object.keys(sections).map(id=>({id:'panel-'+id,label:'Open '+id,run:()=>select(id)})),
    {id:'search',label:'Search current settings',run:()=>{select(panel); search.focus();}},
    ...['auto','slim','classic'].map(mode => ({id:'arm-'+mode,label:'Arm model / '+mode,run:()=>document.querySelector<HTMLButtonElement>('[data-arm='+mode+']')?.click()})),
    ...['minecraft','vrm'].map(mode=>({id:'model-'+mode,label:mode==='vrm'?'Use custom model':'Use Minecraft skin',run:()=>document.querySelector<HTMLButtonElement>('[data-model='+mode+']')?.click()})),
    ...['light','dark','system'].map(mode=>({id:'theme-'+mode,label:'Theme / '+mode,run:()=>window.dispatchEvent(new CustomEvent('studio-theme-select',{detail:mode}))})),
    ...menus.File.map(([label,run])=>({id:'file-'+label,label,run})),
  ];
  const covered = new Set(['toggleWebcam','togglePreview','calibrate','toggleMic','enabled','handTracking','toggleUi']);
  for (const [section,items] of Object.entries(sections)) for (const item of items) {
    const controls = item instanceof GUI ? item.controllersRecursive() : [item];
    for (const c of controls) {
      if (covered.has(c.property)) continue;
      const id = section + '-' + c.property;
      if (shortcuts.some(a=>a.id === id) || c.property === 'remove') continue;
      if (c instanceof NumberController) {
        for (const direction of [-1,1]) {
          shortcuts.push({id:id+'-'+(direction>0?'up':'down'),label:section+' / '+c._name+(direction>0?' increase':' decrease'),run:()=>{
            if (c._disabled || c._hidden) return;
            const step = c._step || 1;
            const value = Number((c.getValue() + direction * step).toFixed(6));
            c.setValue(Math.max(c._min ?? -Infinity, Math.min(c._max ?? Infinity,value)));
          }});
        }
        continue;
      }
      if (c instanceof OptionController) {
        shortcuts.push({id,label:section+' / Next '+c._name,run:()=>{
          const current = c.parent.controllers.find(candidate=>candidate.property===c.property);
          if (!(current instanceof OptionController) || current._disabled || current._hidden || !current._values.length) return;
          current.setValue(current._values[(current._values.indexOf(current.getValue()) + 1) % current._values.length]);
        }});
        continue;
      }
      if (!(c instanceof BooleanController || c instanceof FunctionController)) continue;
      shortcuts.push({id,label:section + ' / ' + c._name,run:()=>{
        if (c._disabled || c._hidden) return;
        if (c instanceof BooleanController) c.setValue(!c.getValue());
        else c.domElement.querySelector('button')?.click();
      }});
    }
  }
  installBindings(shortcuts, key => {
    const kbd = document.querySelector<HTMLElement>('#webcam-toggle-btn kbd')!;
    kbd.textContent = key('webcam'); kbd.hidden = !kbd.textContent;
    document.getElementById('preview-start-hint')!.textContent = key('webcam') ? 'Press ' + key('webcam') + ' to start' : 'Use Start webcam in the dock';
  });
  const menuBar = document.getElementById('menus')!;
  let opened: HTMLDetailsElement | undefined;
  for (const [label,commands] of Object.entries(menus)) {
    const group = document.createElement('details');
    group.name = 'app-menu';
    const trigger = document.createElement('summary');
    trigger.textContent = label;
    const list = document.createElement('div');
    for (const [name,action] of commands) {
      const button = document.createElement('button');
      button.textContent = name;
      button.onclick = () => { group.open=false; trigger.focus(); action(); };
      list.append(button);
    }
    if (label === 'View') {
      const themes = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = 'Theme';
      themes.append(legend);
      for (const name of ['Light', 'Dark', 'System']) {
        const button = document.createElement('button');
        button.textContent = name;
        const choice = name.toLowerCase();
        const sync = () => button.setAttribute('aria-pressed', String(document.documentElement.dataset.themeChoice === choice));
        button.onclick = () => {
          window.dispatchEvent(new CustomEvent('studio-theme-select', {detail: choice}));
          group.open = false;
          trigger.focus();
        };
        sync();
        window.addEventListener('studio-theme-change', sync);
        themes.append(button);
      }
      list.append(themes);
    }
    group.addEventListener('toggle',()=>{if(group.open) opened=group;});
    group.onkeydown = e => {
      const keys = ['ArrowDown','ArrowUp','Escape'];
      if (!keys.includes(e.key)) return;
      e.preventDefault();
      if(e.key==='Escape') { group.open=false; trigger.focus(); return; }
      group.open = true;
      const entries=Array.from(list.querySelectorAll('button'));
      const i=entries.indexOf(document.activeElement as HTMLButtonElement);
      entries[(i+(e.key==='ArrowDown'?1:-1)+entries.length)%entries.length].focus();
    };
    group.append(trigger,list);menuBar.append(group);
  }
  document.addEventListener('pointerdown',e=>{if(opened && !opened.contains(e.target as Node)) opened.open=false;});
  document.addEventListener('focusin',e=>{if(opened && !opened.contains(e.target as Node)) opened.open=false;});
  const guide = document.getElementById('first-guide')!;
  guide.hidden = localStorage.getItem(preferences+'guide') === 'dismissed';
  document.getElementById('dismiss-guide')!.onclick = () => {guide.hidden=true;localStorage.setItem(preferences+'guide','dismissed');};
  guide.querySelector<HTMLElement>('[data-guide=load]')!.onclick = actions.onUploadClick;
  guide.querySelector<HTMLElement>('[data-guide=webcam]')!.onclick = () => {void actions.onToggleWebcam();};
  guide.querySelector<HTMLElement>('[data-guide=adjust]')!.onclick = () => select('Tracking');

  type WindowControls = {postMessage: (message: string) => void};
  const host = window as Window & {ipc?: WindowControls; studioWindow?: WindowControls};
  const ipc = host.ipc ?? host.studioWindow;
  document.body.classList.toggle('chromium-window', Boolean(host.studioWindow));
  document.body.classList.toggle('native-window',Boolean(ipc));
  document.addEventListener('contextmenu',e=>e.preventDefault());
  document.querySelectorAll<HTMLElement>('[data-window]').forEach(b=>b.onclick=()=>ipc?.postMessage(b.dataset.window!));
  document.querySelectorAll<HTMLElement>('[data-drag]').forEach(region=>{
    region.onmousedown=e=>{if(e.button===0) ipc?.postMessage(e.detail===2?'maximize':'drag');};
  });
}
