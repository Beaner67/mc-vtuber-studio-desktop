import type { AudioDeviceOption } from './mic';

const bridge = (window as Window & {ipc?: {postMessage(s: string): void}}).ipc;
export const hasWindowsMic = Boolean(bridge);
let serial = 0;
const pending = new Map<number, {resolve(value: unknown):void; reject(error: Error):void}>();
let session = 0;
let level = 0;
let generation = 0;

window.addEventListener('studio-mic', ((e: CustomEvent) => {
  const data = e.detail;
  if (data.id !== undefined) {
    const task = pending.get(data.id);
    if (!task) return;
    pending.delete(data.id);
    if (data.error) task.reject(new Error(data.error));
    else task.resolve(data.value);
  } else if (session && data.session === session) {
    if (data.error) {
      session = 0; level = 0;
      window.dispatchEvent(new CustomEvent('studio-mic-lost', {detail:data.error}));
    } else level = data.level;
  }
}) as EventListener);

function request<T>(op: string, device = ''): Promise<T> {
  const id = ++serial;
  return new Promise<T>((resolve,reject) => {
    pending.set(id,{resolve:value=>resolve(value as T),reject});
    bridge!.postMessage('mic-request ' + JSON.stringify({id,op,device}));
  });
}
export const nativeInputs = () => request<AudioDeviceOption[]>('list');
export const nativeLevel = () => level;

export async function startNativeMic(device: string) {
  const token = ++generation;
  if (device && !device.startsWith('win:')) {
    // Older desktop profiles store an origin-specific browser ID.
    const old = (await navigator.mediaDevices.enumerateDevices().catch(()=>[])).find(d=>d.deviceId === device);
    device = old?.label ? (await nativeInputs()).find(d => d.label === old.label)?.deviceId || '' : '';
  }
  if (token !== generation) return;
  try {
    const id = await request<number>('start',device);
    if (token === generation) { session = id; level = 0; }
  } catch (error) {
    if (token === generation) { session = 0; level = 0; throw error; }
  }
}
export function stopNativeMic() {
  generation++; session = 0; level = 0;
  void request('stop').catch(()=>{});
}
