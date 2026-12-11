import { reactive } from 'vue';
import { recordSession } from './audio';

/**
 * 戴没戴耳机（聚焦首页"只在戴着耳机时自动放"用）。网页拿不到"耳机插着"这个开关，按系统报给网页的音频设备名认：
 * - 列得出输出设备的（电脑、安卓上的 Chrome / Edge）：看默认的输出设备是不是耳机（名字里有耳机、Headphones、AirPods、Buds……）；
 * - 列不出输出设备的（iPhone、iPad 上的 Safari）：AirPods、有线耳机这类带麦克风的耳机连着时，输入设备里多一个它，系统的声音也走它；
 * - 设备名要允许过麦克风才看得到（按住说话、连麦时会问；这里也能点"认一下耳机"问一次），看不到名字时是"认不出"。
 * 插拔耳机时（devicechange）重新认一遍，订阅的地方跟着变。
 */
export type HeadphoneState = 'on' | 'off' | 'unknown';

/** 认作耳机的设备名（大小写不论）：中英文的耳机、常见的耳机型号 */
const HEADPHONE_NAME = /headphone|headset|earphone|earbud|earpiece|airpods|buds|pods\b|beats|powerbeats|wh-1000|wf-1000|freebuds|耳机|耳麦/i;
/** 认作外放的设备名：扬声器、音箱、显示器，名字里同时带"蓝牙"时也不算耳机 */
const SPEAKER_NAME = /speaker|扬声器|音箱|display|hdmi|monitor/i;

export const headphones = reactive({
  state: 'unknown' as HeadphoneState,
  /** 认出来的那个设备名（认不出时为空） */
  device: '',
  /** 认不出的原因 */
  reason: '',
  checking: false,
});

const isHeadphone = (label: string) => HEADPHONE_NAME.test(label) && !SPEAKER_NAME.test(label);
/** 显示用的设备名：去掉 Chrome 加的"默认 - " */
const shortName = (label: string) => label.replace(/^(default|默认|預設|默认值)\s*-\s*/i, '');

function mediaDevices(): MediaDevices | null {
  const md = typeof navigator !== 'undefined' ? (navigator.mediaDevices as MediaDevices | undefined) : undefined;
  return md && typeof md.enumerateDevices === 'function' ? md : null;
}

/** 按现在的设备名认一遍（不弹权限） */
export async function checkHeadphones(): Promise<HeadphoneState> {
  const md = mediaDevices();
  if (!md) {
    Object.assign(headphones, { state: 'unknown', device: '', reason: '这个浏览器列不出音频设备' });
    return headphones.state;
  }
  headphones.checking = true;
  try {
    const list = await md.enumerateDevices();
    const outputs = list.filter((d) => d.kind === 'audiooutput');
    const inputs = list.filter((d) => d.kind === 'audioinput');
    const named = [...outputs, ...inputs].some((d) => d.label);
    if (!named) {
      Object.assign(headphones, { state: 'unknown', device: '', reason: '要先允许一次麦克风，才看得到设备名' });
      return headphones.state;
    }
    // 列得出输出设备：看默认的那个（Chrome 里 id 是 default，名字是"默认 - 耳机 (…)"）
    const out = outputs.find((d) => d.deviceId === 'default') ?? outputs[0];
    if (out?.label) {
      const on = isHeadphone(out.label);
      Object.assign(headphones, { state: on ? 'on' : 'off', device: on ? shortName(out.label) : '', reason: '' });
      return headphones.state;
    }
    // 列不出输出设备（iPhone）：带麦的耳机连着时它也是一个输入设备
    const hp = inputs.find((d) => isHeadphone(d.label));
    Object.assign(headphones, { state: hp ? 'on' : 'off', device: hp ? shortName(hp.label) : '', reason: '' });
    return headphones.state;
  } catch (e) {
    Object.assign(headphones, { state: 'unknown', device: '', reason: e instanceof Error ? e.message : String(e) });
    return headphones.state;
  } finally {
    headphones.checking = false;
  }
}

/** 问一次麦克风（只为看到设备名，马上关掉），再认一遍 */
export async function askToRecognize(): Promise<HeadphoneState> {
  const md = mediaDevices();
  if (typeof md?.getUserMedia !== 'function') return checkHeadphones();
  // 放着歌时 iPhone 的会话是 playback，开麦克风要先切成 play-and-record，问完换回去
  const releaseSession = recordSession();
  try {
    const stream = await md.getUserMedia({ audio: true });
    for (const t of stream.getTracks()) t.stop();
  } catch (e) {
    Object.assign(headphones, { state: 'unknown', device: '', reason: `没拿到麦克风权限：${e instanceof Error ? e.message : String(e)}` });
    return headphones.state;
  } finally {
    releaseSession();
  }
  return checkHeadphones();
}

/** 插拔耳机时通知（返回取消订阅）；订阅时先认一遍 */
export function watchHeadphones(cb: (state: HeadphoneState) => void): () => void {
  const md = mediaDevices();
  const onChange = () => void checkHeadphones().then(cb);
  void checkHeadphones().then(cb);
  md?.addEventListener('devicechange', onChange);
  return () => md?.removeEventListener('devicechange', onChange);
}
