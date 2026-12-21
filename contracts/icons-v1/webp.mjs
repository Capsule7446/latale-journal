// 无损 WebP 头部检查：只读 RIFF 容器与 VP8L 头，不解码像素。拒绝有损（VP8／ALPH）、动画与 32×32、54×54 以外的尺寸。
// 像素哈希（文件名）与文件字节哈希由生产者计算；读取方可用 SubtleCrypto 复核字节哈希，像素哈希需要解码器，不在本契约内。
import { FRAME_SIZES } from './model.mjs';

const fail = message => { throw new Error(`icons-v1 webp: ${message}`); };
const tag = (bytes, at) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
const u32 = (bytes, at) => (bytes[at] | bytes[at + 1] << 8 | bytes[at + 2] << 16 | bytes[at + 3] << 24) >>> 0;
const u24 = (bytes, at) => bytes[at] | bytes[at + 1] << 8 | bytes[at + 2] << 16;

export function inspectWebp(bytes) {
  if (!(bytes instanceof Uint8Array)) fail('input must be bytes');
  if (bytes.length < 20 || tag(bytes, 0) !== 'RIFF' || tag(bytes, 8) !== 'WEBP') fail('not a RIFF/WEBP file');
  if (u32(bytes, 4) !== bytes.length - 8) fail('RIFF size differs from file length');
  let canvas = null, lossless = null;
  for (let at = 12; at < bytes.length;) {
    if (at + 8 > bytes.length) fail('truncated chunk header');
    const name = tag(bytes, at), size = u32(bytes, at + 4), data = at + 8;
    if (data + size > bytes.length) fail('chunk exceeds file');
    if (name === 'VP8X') {
      if (size < 10) fail('short VP8X');
      if (bytes[data] & 0x02) fail('animated image');
      canvas = { width: u24(bytes, data + 4) + 1, height: u24(bytes, data + 7) + 1 };
    } else if (name === 'VP8 ' || name === 'ALPH') fail('lossy WebP');
    else if (name === 'ANIM' || name === 'ANMF') fail('animated image');
    else if (name === 'VP8L') {
      if (lossless || size < 5 || bytes[data] !== 0x2f) fail('invalid VP8L chunk');
      const bits = u32(bytes, data + 1);
      if (bits >>> 29 !== 0) fail('unsupported VP8L version');
      lossless = { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    at = data + size + (size & 1);
  }
  if (!lossless) fail('no lossless VP8L image');
  if (canvas && (canvas.width !== lossless.width || canvas.height !== lossless.height)) fail('canvas differs from image size');
  return { format: 'lossless', ...lossless };
}

// 图片文件行校验：长度与 images 行一致、无损、正方形且边长是 32 或 54；给出帧行的 { width, height } 时须与它相同。
// 哈希由调用方另行复核。
export function assertImageFile(bytes, row, frame) {
  if (bytes.length !== row.bytes) fail('byte length differs from images row');
  const info = inspectWebp(bytes);
  if (info.width !== info.height || !FRAME_SIZES.includes(info.width))
    fail(`frame must be ${FRAME_SIZES.map(size => `${size}x${size}`).join(' or ')}, got ${info.width}x${info.height}`);
  if (frame && (frame.width !== info.width || frame.height !== info.height))
    fail(`image is ${info.width}x${info.height}, frame row says ${frame.width}x${frame.height}`);
  return info;
}
