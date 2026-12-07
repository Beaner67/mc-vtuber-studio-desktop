import { hasWindowsMic, nativeInputs, nativeLevel, startNativeMic, stopNativeMic } from './windowsMic';

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

export async function listAudioDevices(): Promise<AudioDeviceOption[]> {
  if (hasWindowsMic) return nativeInputs();
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === 'audioinput')
    .map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label || `Microphone ${idx + 1}`,
    }));
}

export class MicManager {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private buffer: Float32Array<ArrayBuffer> | null = null;
  private active = false;
  private smoothed = 0;
  private deviceId = '';
  private noiseSuppression = true;

  isActive(): boolean {
    return this.active;
  }

  async start(deviceId = '', noiseSuppression = true): Promise<void> {
    this.deviceId = deviceId;
    this.noiseSuppression = noiseSuppression;
    this.active = true;
    if (hasWindowsMic) {
      try { await startNativeMic(deviceId); } catch (error) { this.active = false; throw error; }
    } else await this.openStream();
  }

  private async openStream(): Promise<void> {
    this.stopStreamOnly();
    const audioConstraint: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: this.noiseSuppression,
      autoGainControl: true,
      ...(this.deviceId ? { deviceId: { exact: this.deviceId } } : {}),
    };

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint, video: false });
    } catch (err) {
      if (this.deviceId) {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: this.noiseSuppression,
            autoGainControl: true,
          },
          video: false,
        });
      } else {
        throw err;
      }
    }

    if (!this.active) {
      for (const t of stream.getTracks()) t.stop();
      return;
    }

    this.stream = stream;
    this.ctx = new AudioContext();
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    const source = this.ctx.createMediaStreamSource(stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    source.connect(this.analyser);
    this.buffer = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
  }

  async reconfigure(deviceId: string, noiseSuppression: boolean): Promise<void> {
    const deviceChanged = deviceId !== this.deviceId;
    const changed = deviceChanged || noiseSuppression !== this.noiseSuppression;
    this.deviceId = deviceId;
    this.noiseSuppression = noiseSuppression;
    if (this.active && changed) {
      if (hasWindowsMic) { if (deviceChanged) await startNativeMic(deviceId); }
      else await this.openStream();
    }
  }

  getLevel(boost = 2.5): number {
    if (!this.active) return 0;
    if (hasWindowsMic) {
      const rms = nativeLevel();
      return this.smoothLevel(this.noiseSuppression ? Math.max(0,rms - 0.008) : rms, boost);
    }
    if (!this.analyser || !this.buffer) return 0;
    this.analyser.getFloatTimeDomainData(this.buffer);

    let sum = 0;
    for (let i = 0; i < this.buffer.length; i++) {
      const v = this.buffer[i];
      sum += v * v;
    }
    const rms = Math.sqrt(sum / this.buffer.length);
    return this.smoothLevel(rms, boost);
  }

  private smoothLevel(rms: number, boost: number) {
    const target = Math.min(1, rms * boost * 2.2);
    const rate = target > this.smoothed ? 0.55 : 0.25;
    this.smoothed += (target - this.smoothed) * rate;
    return this.smoothed;
  }

  private stopStreamOnly(): void {
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop();
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.analyser = null;
    this.buffer = null;
    this.smoothed = 0;
  }

  stop(): void {
    this.active = false;
    if (hasWindowsMic) stopNativeMic();
    this.stopStreamOnly();
  }
}
