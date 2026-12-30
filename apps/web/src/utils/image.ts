/**
 * 把用户选的图片压小再存：背景长边 1440px，头像裁成正方形 320px。
 * 优先 WebP；iOS Safari 的 canvas 不会编码 WebP，退回 JPEG（先铺白底，透明处不会变黑）。
 * 返回 data URL。正式版（M1 起）存进 IndexedDB，按内容哈希传到 R2，随记录同步。
 */
export interface CompressOptions {
  /** 长边最大像素 */
  max: number;
  /** 居中裁成正方形（头像） */
  square?: boolean;
  quality?: number;
}

/** 图片用不了的原因：message 是写给用户看的一句话，说清楚怎么了、怎么办 */
export class ImageProblem extends Error {
  override name = 'ImageProblem';
}

/** 提示里写的原因：认得出的写具体的，别的用一句通用的 */
export function imageProblemText(e: unknown): string {
  return e instanceof ImageProblem ? e.message : '这张图读不出来，换一张试试';
}

/** 用 data URL 读文件（不用 blob: 地址：有些预览环境的内容安全策略不放行 blob: 图片） */
export function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new ImageProblem('手机没把这张图交给 App：先在相册里点开原图，等它加载完再选'));
    reader.readAsDataURL(file);
  });
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片读不出来'));
    img.src = src;
  });
}

const HEIC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs'];

/** 按文件开头的字节认格式：后缀和浏览器给的类型不一定准，内容是 HEIC、名字却是 .jpg 的图很常见 */
async function formatOf(file: Blob): Promise<string> {
  const b = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8) return 'JPEG';
  if (text(1, 4) === 'PNG') return 'PNG';
  if (text(0, 3) === 'GIF') return 'GIF';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'WebP';
  if (text(0, 2) === 'II' || text(0, 2) === 'MM') return 'TIFF';
  if ((b[0] === 0xff && b[1] === 0x0a) || text(4, 8) === 'JXL ') return 'JPEG XL';
  if (text(4, 8) === 'ftyp') {
    // 主品牌常写成通用的 mif1，真正的编码在后面的兼容品牌里
    const brands = text(8, 64);
    if (/avif|avis/.test(brands)) return 'AVIF';
    if (HEIC_BRANDS.some((x) => brands.includes(x)) || /^(mif1|msf1)/.test(brands)) return 'HEIC';
  }
  return '';
}

/**
 * 打开用户选的图。浏览器自己解不开、内容是 HEIC 时（安卓和电脑上的 Chrome 都不认）换自带的解码器转一遍。
 * 返回的 blob 是浏览器真正读得了的那份：没转过就是原文件。
 */
export async function openImage(file: Blob): Promise<{ img: HTMLImageElement; blob: Blob }> {
  if (!file.size) throw new ImageProblem('选到的文件是空的：先在相册里点开原图，等它加载完再选');
  const url = await readAsDataUrl(file);
  const direct = await loadImage(url).catch(() => null);
  if (direct?.naturalWidth && direct.naturalHeight) return { img: direct, blob: file };
  const format = await formatOf(file);
  if (format === 'HEIC') {
    const { heicToImageBlob } = await import('./heic');
    const blob = await heicToImageBlob(file);
    return { img: await loadImage(await readAsDataUrl(blob)), blob };
  }
  if (['JPEG', 'PNG', 'GIF', 'WebP'].includes(format)) throw new ImageProblem(`这张 ${format} 图坏了或者没存完整，重新保存一次再选`);
  throw new ImageProblem(format ? `这张图是 ${format} 格式，这个浏览器打不开，在相册里截个图再选` : '认不出这个文件是什么图片格式，在相册里截个图再选');
}

/** 画图用的 canvas；用完要 releaseCanvas */
export function createCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageProblem('手机分给图片的内存用完了，把 App 关掉重新打开再选');
  return { canvas, ctx };
}

/** iOS 上 canvas 占的内存要手动放掉，不放的话换几次图就再也开不出新的 canvas */
export function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

export async function compressImage(file: Blob, opts: CompressOptions): Promise<string> {
  const { img } = await openImage(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const side = Math.min(w, h);
  const [sx, sy, sw, sh] = opts.square ? [(w - side) / 2, (h - side) / 2, side, side] : [0, 0, w, h];
  const scale = Math.min(1, opts.max / Math.max(sw, sh));
  const { canvas, ctx } = createCanvas(sw * scale, sh * scale);
  try {
    const quality = opts.quality ?? 0.82;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL('image/webp', quality);
    if (webp.startsWith('data:image/webp')) return webp;
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    releaseCanvas(canvas);
  }
}

/**
 * 立绘：保留透明，长边压到 max（默认 2048px，手机上整屏立绘也够清楚），优先存 WebP。
 * 浏览器不会编码 WebP 时（iOS Safari）存 PNG；没缩小、压完反而更大时用原文件。
 */
export async function compressPortrait(file: Blob, max = 2048): Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: string; width: number; height: number }> {
  const { img, blob: source } = await openImage(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const scale = Math.min(1, max / Math.max(w, h));
  const original = async () => ({ bytes: new Uint8Array(await source.arrayBuffer()), mime: source.type || 'image/png', width: w, height: h });
  if (scale === 1 && source.type === 'image/webp') return original();
  const { canvas, ctx } = createCanvas(w * scale, h * scale);
  try {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const encode = (type: string, quality?: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    let blob = await encode('image/webp', 0.9);
    if (!blob || blob.type !== 'image/webp') blob = await encode('image/png');
    if (!blob) throw new Error('图片压缩失败');
    if (scale === 1 && /^image\/(png|webp|avif|gif)$/.test(source.type) && source.size <= blob.size) return original();
    return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type, width: canvas.width, height: canvas.height };
  } finally {
    releaseCanvas(canvas);
  }
}

/**
 * 发给她看的照片：长边压到 max（默认 1600px）存成 JPEG（各家识图都认），返回字节和尺寸。
 * 手机相机拍的照片常有几千万像素，原样存既占地方、识图也慢。
 */
export async function compressPhoto(file: Blob, max = 1600, quality = 0.86): Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: string; width: number; height: number }> {
  const { img } = await openImage(file);
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const { canvas, ctx } = createCanvas(img.naturalWidth * scale, img.naturalHeight * scale);
  try {
    // 透明的 PNG 铺白底，转 JPEG 时不会变黑
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('图片压缩失败');
    return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: 'image/jpeg', width: canvas.width, height: canvas.height };
  } finally {
    releaseCanvas(canvas);
  }
}

/** 字节 → base64（识图要的格式），分段转，大图也不会爆栈 */
export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
