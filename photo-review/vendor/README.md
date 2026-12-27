The WebP encoder is the non-SIMD build from @jsquash/webp 1.5.0
(https://www.npmjs.com/package/@jsquash/webp/v/1.5.0), which includes libwebp.
The original `codec/enc/webp_enc.js` was renamed to `webp-encoder.mjs` and one blank line was normalized; the
matching `codec/enc/webp_enc.wasm` is unmodified. See the accompanying Apache
2.0 and libwebp licenses. It is loaded on demand, only for Photo Review.
