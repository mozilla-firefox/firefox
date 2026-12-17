/*
 *  Copyright 2015 The LibYuv Project Authors. All rights reserved.
 *
 *  Use of this source code is governed by a BSD-style license
 *  that can be found in the LICENSE file in the root of the source
 *  tree. An additional intellectual property rights grant can be found
 *  in the file PATENTS. All contributing project authors may
 *  be found in the AUTHORS file in the root of the source tree.
 */

#include <string.h>

#include "libyuv/rotate.h"
#include "libyuv/rotate_row.h"

#ifdef __cplusplus
namespace libyuv {
extern "C" {
#endif

#define TANY(NAMEANY, TPOS_SIMD, TPOS_C, MASK)                          \
  void NAMEANY(const uint8_t* src, int src_stride, uint8_t* dst,        \
               int dst_stride, int width) {                             \
    int r = width & MASK;                                               \
    int n = width - r;                                                  \
    if (n > 0) {                                                        \
      TPOS_SIMD(src, src_stride, dst, dst_stride, n);                   \
    }                                                                   \
    ptrdiff_t np = n;                                                   \
    TPOS_C(src + np, src_stride, dst + np * dst_stride, dst_stride, r); \
  }

#ifdef HAS_TRANSPOSEWX8_NEON
TANY(TransposeWx8_Any_NEON, TransposeWx8_NEON, TransposeWx8_C, 7)
#endif
#ifdef HAS_TRANSPOSEWX16_NEON
TANY(TransposeWx16_Any_NEON, TransposeWx16_NEON, TransposeWx16_C, 15)
#endif
#ifdef HAS_TRANSPOSEWX8_SSE2
TANY(TransposeWx8_Any_SSE2, TransposeWx8_SSE2, TransposeWx8_C, 7)
#endif
#ifdef HAS_TRANSPOSEWX8_AVX2
TANY(TransposeWx8_Any_AVX2, TransposeWx8_AVX2, TransposeWx8_C, 15)
#endif
#ifdef HAS_TRANSPOSEWX16_AVX2
TANY(TransposeWx16_Any_AVX2, TransposeWx16_AVX2, TransposeWx16_C, 15)
#endif
#ifdef HAS_TRANSPOSEWX8_LSX
TANY(TransposeWx8_Any_LSX, TransposeWx8_LSX, TransposeWx8_C, 15)
#endif
#ifdef HAS_TRANSPOSEWX8_LASX
TANY(TransposeWx8_Any_LASX, TransposeWx8_LASX, TransposeWx8_C, 31)
#endif
#ifdef HAS_TRANSPOSEWX16_LASX
TANY(TransposeWx16_Any_LASX, TransposeWx16_LASX, TransposeWx16_C, 15)
#endif
#ifdef HAS_TRANSPOSEWX8_WASMSIMD
TANY(TransposeWx8_Any_WASMSIMD, TransposeWx8_WASMSIMD, TransposeWx8_C, 15)
#endif
#ifdef HAS_TRANSPOSEWX16_WASMSIMD
TANY(TransposeWx16_Any_WASMSIMD, TransposeWx16_WASMSIMD, TransposeWx16_C, 15)
#endif
#undef TANY

#define TUVANY(NAMEANY, TPOS_SIMD, TPOS_C, MASK)                               \
  void NAMEANY(const uint8_t* src, int src_stride, uint8_t* dst_a,             \
               int dst_stride_a, uint8_t* dst_b, int dst_stride_b,             \
               int width) {                                                    \
    int r = width & MASK;                                                      \
    int n = width - r;                                                         \
    if (n > 0) {                                                               \
      TPOS_SIMD(src, src_stride, dst_a, dst_stride_a, dst_b, dst_stride_b, n); \
    }                                                                          \
    ptrdiff_t np = n;                                                          \
    TPOS_C(src + np * 2, src_stride, dst_a + np * dst_stride_a, dst_stride_a,  \
           dst_b + np * dst_stride_b, dst_stride_b, r);                        \
  }

#ifdef HAS_TRANSPOSEUVWX8_NEON
TUVANY(TransposeUVWx8_Any_NEON, TransposeUVWx8_NEON, TransposeUVWx8_C, 7)
#endif
#ifdef HAS_TRANSPOSEUVWX8_SSE2
TUVANY(TransposeUVWx8_Any_SSE2, TransposeUVWx8_SSE2, TransposeUVWx8_C, 3)
#endif
#ifdef HAS_TRANSPOSEUVWX8_AVX2
TUVANY(TransposeUVWx8_Any_AVX2, TransposeUVWx8_AVX2, TransposeUVWx8_C, 7)
#endif
#ifdef HAS_TRANSPOSEUVWX16_AVX2
TUVANY(TransposeUVWx16_Any_AVX2, TransposeUVWx16_AVX2, TransposeUVWx16_C, 7)
#endif
#ifdef HAS_TRANSPOSEUVWX8_LSX
TUVANY(TransposeUVWx8_Any_LSX, TransposeUVWx8_LSX, TransposeUVWx8_C, 7)
#endif
#ifdef HAS_TRANSPOSEUVWX8_LASX
TUVANY(TransposeUVWx8_Any_LASX, TransposeUVWx8_LASX, TransposeUVWx8_C, 15)
#endif
#ifdef HAS_TRANSPOSEUVWX16_LASX
TUVANY(TransposeUVWx16_Any_LASX, TransposeUVWx16_LASX, TransposeUVWx16_C, 7)
#endif
#ifdef HAS_TRANSPOSEUVWX8_WASMSIMD
TUVANY(TransposeUVWx8_Any_WASMSIMD,
       TransposeUVWx8_WASMSIMD,
       TransposeUVWx8_C,
       7)
#endif
#ifdef HAS_TRANSPOSEUVWX16_WASMSIMD
TUVANY(TransposeUVWx16_Any_WASMSIMD,
       TransposeUVWx16_WASMSIMD,
       TransposeUVWx16_C,
       7)
#endif
#undef TUVANY

#define TANY32(NAMEANY, TPOS_SIMD, TPOS_C, MASK)                 \
  void NAMEANY(const uint8_t* src, int src_stride, uint8_t* dst, \
               int dst_stride, int width) {                      \
    int r = width & MASK;                                        \
    int n = width - r;                                           \
    if (n > 0) {                                                 \
      TPOS_SIMD(src, src_stride, dst, dst_stride, n);            \
    }                                                            \
    if (r > 0) {                                                 \
      TPOS_C(src + (ptrdiff_t)n * src_stride, src_stride,        \
             dst + (ptrdiff_t)n * 4, dst_stride, 4, r);          \
    }                                                            \
  }

#ifdef HAS_TRANSPOSEWX4_32_SSE2
TANY32(TransposeWx4_32_Any_SSE2, TransposeWx4_32_SSE2, TransposeWxH_32_C, 3)
#endif
#ifdef HAS_TRANSPOSEWX4_32_AVX2
TANY32(TransposeWx4_32_Any_AVX2, TransposeWx4_32_AVX2, TransposeWxH_32_C, 3)
#endif
#ifdef HAS_TRANSPOSEWX4_32_LSX
TANY32(TransposeWx4_32_Any_LSX, TransposeWx4_32_LSX, TransposeWxH_32_C, 3)
#endif
#ifdef HAS_TRANSPOSEWX4_32_LASX
TANY32(TransposeWx4_32_Any_LASX, TransposeWx4_32_LASX, TransposeWxH_32_C, 7)
#endif
#ifdef HAS_TRANSPOSEWX4_32_WASMSIMD
TANY32(TransposeWx4_32_Any_WASMSIMD,
       TransposeWx4_32_WASMSIMD,
       TransposeWxH_32_C,
       3)
#endif
#undef TANY32

#define TANY32_SRC(NAMEANY, TPOS_SIMD, MASK, HEIGHT)                   \
  void NAMEANY(const uint8_t* src, int src_stride, uint8_t* dst,       \
               int dst_stride, int width) {                            \
    int r = width & MASK;                                              \
    int n = width - r;                                                 \
    if (n > 0) {                                                       \
      TPOS_SIMD(src, src_stride, dst, dst_stride, n);                  \
    }                                                                  \
    ptrdiff_t np = n;                                                  \
    TransposeWxH_32_C(src + np * 4, src_stride, dst + np * dst_stride, \
                      dst_stride, r, HEIGHT);                          \
  }

#ifdef HAS_TRANSPOSEWX8_32_AVX2
TANY32_SRC(TransposeWx8_32_Any_AVX2, TransposeWx8_32_AVX2, 3, 8)
#endif
#undef TANY32_SRC

#define TANY16(NAMEANY, TPOS_SIMD, MASK, HEIGHT)                               \
  void NAMEANY(const uint16_t* src, int src_stride, uint16_t* dst,             \
               int dst_stride, int width) {                                    \
    int r = width & MASK;                                                      \
    int n = width - r;                                                         \
    if (n > 0) {                                                               \
      TPOS_SIMD(src, src_stride, dst, dst_stride, n);                          \
    }                                                                          \
    ptrdiff_t np = n;                                                          \
    TransposeWx8_16_C(src + np, src_stride, dst + np * dst_stride, dst_stride, \
                      r);                                                      \
    if ((HEIGHT) == 16) {                                                      \
      TransposeWx8_16_C(src + np + 8 * src_stride, src_stride,                 \
                        dst + np * dst_stride + 8, dst_stride, r);             \
    }                                                                          \
  }

#ifdef HAS_TRANSPOSEWX8_16_NEON
TANY16(TransposeWx8_16_Any_NEON, TransposeWx8_16_NEON, 7, 8)
#endif
#ifdef HAS_TRANSPOSEWX8_16_SSE2
TANY16(TransposeWx8_16_Any_SSE2, TransposeWx8_16_SSE2, 3, 8)
#endif
#ifdef HAS_TRANSPOSEWX8_16_AVX2
TANY16(TransposeWx8_16_Any_AVX2, TransposeWx8_16_AVX2, 7, 8)
#endif
#ifdef HAS_TRANSPOSEWX16_16_AVX2
TANY16(TransposeWx16_16_Any_AVX2, TransposeWx16_16_AVX2, 7, 16)
#endif
#ifdef HAS_TRANSPOSEWX8_16_LSX
TANY16(TransposeWx8_16_Any_LSX, TransposeWx8_16_LSX, 7, 8)
#endif
#ifdef HAS_TRANSPOSEWX8_16_LASX
TANY16(TransposeWx8_16_Any_LASX, TransposeWx8_16_LASX, 15, 8)
#endif
#ifdef HAS_TRANSPOSEWX16_16_LASX
TANY16(TransposeWx16_16_Any_LASX, TransposeWx16_16_LASX, 7, 16)
#endif
#ifdef HAS_TRANSPOSEWX8_16_WASMSIMD
TANY16(TransposeWx8_16_Any_WASMSIMD, TransposeWx8_16_WASMSIMD, 7, 8)
#endif
#undef TANY16

#if defined(HAS_TRANSPOSERGBWX4_SSSE3) || defined(HAS_TRANSPOSERGBWX8_AVX2) || \
    defined(HAS_TRANSPOSERGBWX16_AVX512VBMI) ||                                \
    defined(HAS_TRANSPOSERGBWX16_NEON) || defined(HAS_TRANSPOSERGBWX4_NEON) || \
    defined(HAS_TRANSPOSERGBWX4_LSX) || defined(HAS_TRANSPOSERGBWX8_LASX) ||   \
    defined(HAS_TRANSPOSERGBWX8_WASMSIMD)
typedef void (*TransposeRGBStripFn)(const uint8_t* src,
                                    int src_stride,
                                    uint8_t* dst,
                                    int dst_stride,
                                    int width);

// Stage `bh` rows (`1 <= bh <= tile_h`) x `width` columns through a padded
// stack tile and invoke `tpos` (fixed-height SIMD kernel with width step
// `wstep`, which may read up to 4 extra trailing bytes on the last 4-px group).
static void TransposeRGBTileBuf(const uint8_t* src,
                                int src_stride,
                                uint8_t* dst,
                                int dst_stride,
                                int width,
                                int bh,
                                TransposeRGBStripFn tpos,
                                int wstep,
                                int tile_h) {
  enum { kChunkW = 32, kSrcBufStride = kChunkW * 3 + 16 };
  uint8_t src_buf[16 * kSrcBufStride];
  uint8_t dst_buf[kChunkW * 16 * 3];
  const ptrdiff_t s = src_stride;
  const ptrdiff_t d = dst_stride;
  const int dst_row_bytes = tile_h * 3;
  const int out_bytes = bh * 3;
  int x = 0;
  while (x < width) {
    const int cw = (width - x) > kChunkW ? kChunkW : (width - x);
    const int cw_pad = (cw + wstep - 1) & ~(wstep - 1);
    const int in_bytes = cw * 3;
    const int pad_end = cw_pad * 3 + 4;
    const uint8_t* sp = src + (ptrdiff_t)x * 3;
    uint8_t* dp = dst + (ptrdiff_t)x * d;
    int r;
    for (r = 0; r < bh; ++r) {
      uint8_t* row = src_buf + r * kSrcBufStride;
      memcpy(row, sp + (ptrdiff_t)r * s, (size_t)in_bytes);
      if (pad_end > in_bytes) {
        memset(row + in_bytes, 0, (size_t)(pad_end - in_bytes));
      }
    }
    for (; r < tile_h; ++r) {
      memset(src_buf + r * kSrcBufStride, 0, (size_t)pad_end);
    }
    tpos(src_buf, kSrcBufStride, dst_buf, dst_row_bytes, cw_pad);
    for (r = 0; r < cw; ++r) {
      memcpy(dp + (ptrdiff_t)r * d, dst_buf + r * dst_row_bytes,
             (size_t)out_bytes);
    }
    x += cw;
  }
}

static void TransposeRGBStripAny(const uint8_t* src,
                                 int src_stride,
                                 uint8_t* dst,
                                 int dst_stride,
                                 int width,
                                 TransposeRGBStripFn tpos,
                                 int wstep,
                                 int pad_px,
                                 int tile_h) {
  int n = 0;
  if (width > pad_px) {
    n = (width - pad_px) & ~(wstep - 1);
  }
  if (n > 0) {
    tpos(src, src_stride, dst, dst_stride, n);
  }
  if (n < width) {
    ptrdiff_t np = n;
    TransposeRGBTileBuf(src + np * 3, src_stride,
                        dst + np * (ptrdiff_t)dst_stride, dst_stride, width - n,
                        tile_h, tpos, wstep, tile_h);
  }
}

static void TransposeRGBWxH_Any(const uint8_t* src,
                                int src_stride,
                                uint8_t* dst,
                                int dst_stride,
                                int width,
                                int height,
                                TransposeRGBStripFn tpos,
                                int wstep,
                                int pad_px,
                                int tile_h) {
  const ptrdiff_t s = src_stride;
  if (height >= tile_h) {
    do {
      TransposeRGBStripAny(src, src_stride, dst, dst_stride, width, tpos, wstep,
                           pad_px, tile_h);
      src += (ptrdiff_t)tile_h * s;
      dst += tile_h * 3;
      height -= tile_h;
    } while (height >= tile_h);
    if (height > 0) {
      ptrdiff_t back = tile_h - height;
      TransposeRGBStripAny(src - back * s, src_stride, dst - back * 3,
                           dst_stride, width, tpos, wstep, pad_px, tile_h);
    }
    return;
  }
  TransposeRGBTileBuf(src, src_stride, dst, dst_stride, width, height, tpos,
                      wstep, tile_h);
}

#define TANYRGB_WXH(NAMEANY, TPOS_SIMD, WSTEP, PAD_PX, TILE_H)           \
  void NAMEANY(const uint8_t* src, int src_stride, uint8_t* dst,         \
               int dst_stride, int width, int height) {                  \
    TransposeRGBWxH_Any(src, src_stride, dst, dst_stride, width, height, \
                        TPOS_SIMD, WSTEP, PAD_PX, TILE_H);               \
  }

#ifdef HAS_TRANSPOSERGBWX4_SSSE3
TANYRGB_WXH(TransposeRGBWxH_Any_SSSE3, TransposeRGBWx4_SSSE3, 4, 2, 4)
#endif
#ifdef HAS_TRANSPOSERGBWX8_AVX2
TANYRGB_WXH(TransposeRGBWxH_Any_AVX2, TransposeRGBWx8_AVX2, 4, 2, 8)
#endif
#ifdef HAS_TRANSPOSERGBWX16_AVX512VBMI
TANYRGB_WXH(TransposeRGBWxH_Any_AVX512VBMI,
            TransposeRGBWx16_AVX512VBMI,
            16,
            0,
            16)
#endif
#ifdef HAS_TRANSPOSERGBWX16_NEON
TANYRGB_WXH(TransposeRGBWxH_Any_NEON, TransposeRGBWx16_NEON, 4, 2, 16)
#elif defined(HAS_TRANSPOSERGBWX4_NEON)
TANYRGB_WXH(TransposeRGBWxH_Any_NEON, TransposeRGBWx4_NEON, 4, 0, 4)
#endif
#ifdef HAS_TRANSPOSERGBWX4_LSX
TANYRGB_WXH(TransposeRGBWxH_Any_LSX, TransposeRGBWx4_LSX, 4, 2, 4)
#endif
#ifdef HAS_TRANSPOSERGBWX8_LASX
TANYRGB_WXH(TransposeRGBWxH_Any_LASX, TransposeRGBWx8_LASX, 4, 2, 8)
#endif
#ifdef HAS_TRANSPOSERGBWX8_WASMSIMD
TANYRGB_WXH(TransposeRGBWxH_Any_WASMSIMD, TransposeRGBWx8_WASMSIMD, 4, 2, 8)
#endif
#undef TANYRGB_WXH
#endif

#ifdef __cplusplus
}  // extern "C"
}  // namespace libyuv
#endif
