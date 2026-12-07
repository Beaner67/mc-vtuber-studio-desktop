import { parseMediaUrl } from './mediaUrl';

export type BackgroundType = 'color' | 'green' | 'transparent' | 'image' | 'video';
export type BackgroundFit = 'cover' | 'contain' | 'stretch' | 'tile';

export interface BackgroundConfig {
  type: BackgroundType;
  color: string;
  useThemeColor?: boolean;
  greenColor: string;
  url: string;
  fit: BackgroundFit;
  blurPx: number;
  darken: number;
}

export const DEFAULT_BACKGROUND_CONFIG: BackgroundConfig = {
  type: 'color',
  color: '#45423c',
  useThemeColor: true,
  greenColor: '#00b140',
  url: '',
  fit: 'cover',
  blurPx: 0,
  darken: 0,
};

export class BackgroundController {
  private readonly image = document.createElement('img');
  private readonly video = document.createElement('video');
  private readonly playerHost = document.getElementById('youtube-player')!;
  private source = '';
  private kind: 'image' | 'video' | null = null;
  private objectUrl = '';

  constructor(private layer: HTMLElement, private reportError: (text: string) => void) {
    this.image.alt = '';
    this.video.autoplay = true;
    this.video.loop = true;
    this.video.muted = true;
    this.video.playsInline = true;
    for (const el of [this.image, this.video]) {
      el.hidden = true;
      el.className = 'bg-media';
      el.onerror = () => {
        if (el.getAttribute('src') !== this.source || !this.source) return;
        this.reportError('Could not open this ' + this.kind + '. Use a direct media link or upload the file.');
      };
      layer.append(el);
    }
  }

  private removePlayer() {
    this.playerHost.replaceChildren();
    this.playerHost.hidden = true;
    document.documentElement.classList.remove('with-youtube');
  }

  private clearMedia() {
    this.source = '';
    this.kind = null;
    this.removePlayer();
    this.video.pause();
    if (this.video.hasAttribute('src')) {
      this.video.removeAttribute('src');
      this.video.load();
    }
    this.image.removeAttribute('src');
    this.image.hidden = this.video.hidden = true;
    this.layer.style.backgroundImage = '';
    this.layer.style.filter = '';
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = '';
  }

  setFile(file: File): 'image' | 'video' {
    const kind = file.type.startsWith('video/') || /\.(mp4|webm|mov|og[vg])$/i.test(file.name) ? 'video' : 'image';
    const url = URL.createObjectURL(file);
    this.open(url, kind);
    this.objectUrl = url;
    return kind;
  }

  private open(url: string, kind: 'image' | 'video', embed = '') {
    this.clearMedia();
    this.kind = kind;
    this.source = url;
    if (embed) {
      const frame = document.createElement('iframe');
      frame.title = 'YouTube video player';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.allow = 'encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      frame.src = embed;
      this.playerHost.append(frame);
      this.playerHost.hidden = false;
      document.documentElement.classList.add('with-youtube');
    } else {
      (kind === 'video' ? this.video : this.image).src = url;
    }
  }

  setMediaUrl(url: string, kind: 'image' | 'video') {
    if (url.startsWith('/api/background?')) { this.open(url, kind); return; }
    try {
      const media = parseMediaUrl(url, kind);
      this.open(media.url, kind, media.embed);
    } catch (e) {
      this.clearMedia();
      this.reportError((e as Error).message);
    }
  }

  applyConfig(cfg: BackgroundConfig) {
    document.documentElement.classList.toggle('transparent-bg', cfg.type === 'transparent');
    this.layer.style.filter = '';
    this.layer.style.backgroundImage = '';
    this.image.hidden = this.video.hidden = true;
    this.layer.style.backgroundColor = cfg.type === 'transparent' ? 'transparent'
      : cfg.type === 'green' ? cfg.greenColor : cfg.useThemeColor ? 'var(--viewport)' : cfg.color;
    if (cfg.type !== 'video') this.video.pause();
    if (cfg.type !== 'video' && this.playerHost.firstChild) this.clearMedia();
    if (cfg.type !== 'video' && cfg.type !== 'image') return;
    if (cfg.url && (cfg.url !== this.source || this.kind !== cfg.type)) this.setMediaUrl(cfg.url, cfg.type);
    if (this.playerHost.firstChild || this.kind !== cfg.type || !this.source) return;
    const filter = `blur(${cfg.blurPx}px) brightness(${Math.max(0.05, 1 - cfg.darken)})`;
    if (cfg.type === 'image' && cfg.fit === 'tile') {
      this.layer.style.backgroundImage = 'url(' + JSON.stringify(this.source) + ')';
      this.layer.style.backgroundRepeat = 'repeat';
      this.layer.style.filter = filter;
      return;
    }
    const el = cfg.type === 'video' ? this.video : this.image;
    el.hidden = false;
    el.style.objectFit = cfg.fit === 'stretch' ? 'fill' : cfg.fit === 'tile' ? 'none' : cfg.fit;
    el.style.filter = filter;
    if (el === this.video && this.video.paused) void this.video.play().catch(() => {});
  }

  dispose() { this.clearMedia(); }
}
