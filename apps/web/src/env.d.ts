/// <reference types="vite/client" />

declare module 'virtual:uno.css';

/** HEIC 解码器：只写用到的几个 */
declare module 'libheif-js/libheif-wasm/libheif-bundle.mjs' {
  interface HeifImage {
    get_width(): number;
    get_height(): number;
    is_primary(): boolean;
    has_alpha_channel(): boolean;
    display(target: ImageData, done: (result: ImageData | null) => void): void;
  }
  export default function createLibheif(): { HeifDecoder: new () => { decode(data: Uint8Array): HeifImage[] } };
}

interface ImportMetaEnv {
  readonly MODE: string;
  /** 构建这份 App 的 GitHub 仓库（owner/repo，见 vite.config.ts）；不知道时为空 */
  readonly VITE_GITHUB_REPO: string;
}

/** 安卓壳注入的原生桥（M3 实现）。在浏览器/iPhone PWA 里不存在。 */
interface Window {
  AiCompanionNative?: {
    getInfo(): string;
    vibrate(pattern: string): string;
    notify(json: string): string;
    scheduleAlarms(json: string): string;
  };
}
