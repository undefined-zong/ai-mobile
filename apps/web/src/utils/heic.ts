import { createCanvas, ImageProblem, releaseCanvas } from './image';

/**
 * HEIC → 浏览器读得了的图。解码器（libheif，约 2 MB）只在真的碰到解不开的 HEIC 时才下载。
 * 有透明的存 PNG，没有的存 JPEG；拍照方向由解码器转好。
 */
export async function heicToImageBlob(file: Blob): Promise<Blob> {
  const { default: createLibheif } = await import('libheif-js/libheif-wasm/libheif-bundle.mjs').catch(() => {
    throw new ImageProblem('这张图是 HEIC 格式，解码器没下载下来，连上网再选一次');
  });
  const lib = createLibheif();
  const images = new lib.HeifDecoder().decode(new Uint8Array(await file.arrayBuffer()));
  const image = images.find((x) => x.is_primary()) ?? images[0];
  if (!image) throw new ImageProblem('这张 HEIC 图坏了或者没存完整，重新保存一次再选');
  const { canvas, ctx } = createCanvas(image.get_width(), image.get_height());
  try {
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    await new Promise<void>((resolve, reject) => {
      image.display(pixels, (done) => (done ? resolve() : reject(new ImageProblem('这张 HEIC 图解不开，在相册里截个图再选'))));
    });
    ctx.putImageData(pixels, 0, 0);
    const type = image.has_alpha_channel() ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.95));
    if (!blob) throw new Error('图片压缩失败');
    return blob;
  } finally {
    releaseCanvas(canvas);
  }
}
