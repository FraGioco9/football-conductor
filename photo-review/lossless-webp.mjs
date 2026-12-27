/** Encode the displayed pixels when the browser's WebP encoder is not lossless (notably WebKit).
 * Vendored @jsquash/webp 1.5.0 / libwebp; see vendor licenses. The codec is loaded only if needed. */
let codec;
const options = {
  quality: 75, target_size: 0, target_PSNR: 0, method: 4, sns_strength: 50, filter_strength: 60,
  filter_sharpness: 0, filter_type: 1, partitions: 0, segments: 4, pass: 1, show_compressed: 0,
  preprocessing: 0, autofilter: 0, partition_limit: 0, alpha_compression: 1, alpha_filtering: 1,
  alpha_quality: 100, lossless: 1, exact: 1, image_hint: 0, emulate_jpeg_size: 0, thread_level: 0,
  low_memory: 0, near_lossless: 100, use_delta_palette: 0, use_sharp_yuv: 0
};
function isLossless(bytes) {
  if (bytes.length < 20 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'RIFF' || String.fromCharCode(...bytes.subarray(8, 12)) !== 'WEBP') return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 12; at + 8 <= bytes.length;) {
    const tag = String.fromCharCode(...bytes.subarray(at, at + 4)), length = view.getUint32(at + 4, true);
    if (at + 8 + length > bytes.length) return false;
    if (tag === 'VP8L') return true;
    at += 8 + length + (length & 1);
  }
  return false;
}
export async function losslessWebP(canvas) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 1));
  const native = blob?.type === 'image/webp' ? new Uint8Array(await blob.arrayBuffer()) : null;
  if (native && isLossless(native)) return native;
  if (!codec) codec = import('./vendor/webp-encoder.mjs').then(({default: init}) => init({
    locateFile: () => new URL('./vendor/webp-encoder.wasm', import.meta.url).href
  })).catch(error => { codec = null; throw error; });
  const module = await codec, {width, height} = canvas;
  const pixels = canvas.getContext('2d').getImageData(0, 0, width, height);
  const result = module.encode(pixels.data, width, height, options);
  if (!result || !isLossless(result)) throw Error('Cannot encode lossless WebP');
  return result;
}
