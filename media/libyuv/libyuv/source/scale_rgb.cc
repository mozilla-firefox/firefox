/*
 *  Copyright 2022 The LibYuv Project Authors. All rights reserved.
 *
 *  Use of this source code is governed by a BSD-style license
 *  that can be found in the LICENSE file in the root of the source
 *  tree. An additional intellectual property rights grant can be found
 *  in the file PATENTS. All contributing project authors may
 *  be found in the AUTHORS file in the root of the source tree.
 */

#include "libyuv/scale.h" /* For FilterMode */

#include <assert.h>
#include <limits.h>
#include <stddef.h>
#include <stdint.h>

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#include <omp.h>
#endif

#include "libyuv/cpu_id.h"
#include "libyuv/planar_functions.h"
#include "libyuv/row.h"
#include "libyuv/scale_rgb.h"
#include "libyuv/scale_row.h"

#ifdef __cplusplus
namespace libyuv {
extern "C" {
#endif

// Default OpenMP pixel threshold so small frames avoid thread-pool overhead.
#ifndef LIBYUV_OPENMP_MIN_PIXELS
#define LIBYUV_OPENMP_MIN_PIXELS 65536
#endif

// L1-friendly horizontal chunk sizes for zero-malloc 3-step RGB<->ARGB scaling.
// kChunkDst is a multiple of 32 so interior chunks avoid _Any_ tail wrappers.
#define kRGBChunkDst 512
#define kRGBChunkSrc 1024
#define kRGBChunkPad 32
// Max dst pixels in ScaleRGBBilinearUp's 2-row rolling RGB24 stack buffer
// (4096 * 3 * 2 = 24 KB, covering up to 4K in a single horizontal strip).
#define kRGBUpStripDst 4096

typedef void (*RGB24ToARGBRowFunc)(const uint8_t* src_rgb,
                                   uint8_t* dst_argb,
                                   int width);
typedef void (*ARGBToRGB24RowFunc)(const uint8_t* src_argb,
                                   uint8_t* dst_rgb,
                                   int width);
typedef void (*InterpolateRowFunc)(uint8_t* dst_ptr,
                                   const uint8_t* src_ptr,
                                   ptrdiff_t src_stride,
                                   int width_bytes,
                                   int source_y_fraction);
typedef void (*ScaleARGBColsFunc)(uint8_t* dst_argb,
                                  const uint8_t* src_argb,
                                  int dst_width,
                                  int x,
                                  int dx);
typedef void (*ScaleARGBRowDown2Func)(const uint8_t* src_argb,
                                      ptrdiff_t src_stride,
                                      uint8_t* dst_argb,
                                      int dst_width);
typedef void (*ScaleARGBRowDownEvenFunc)(const uint8_t* src_argb,
                                         ptrdiff_t src_stride,
                                         int src_step,
                                         uint8_t* dst_argb,
                                         int dst_width);

static RGB24ToARGBRowFunc GetRGB24ToARGBRow(int width) {
  RGB24ToARGBRowFunc fn = RGB24ToARGBRow_C;
#if defined(HAS_RGB24TOARGBROW_SSSE3)
  if (TestCpuFlag(kCpuHasSSSE3)) {
    fn = RGB24ToARGBRow_Any_SSSE3;
    if (IS_ALIGNED(width, 16)) {
      fn = RGB24ToARGBRow_SSSE3;
    }
  }
#endif
#if defined(HAS_RGB24TOARGBROW_AVX2)
  if (TestCpuFlag(kCpuHasAVX2)) {
    fn = RGB24ToARGBRow_Any_AVX2;
    if (IS_ALIGNED(width, 32)) {
      fn = RGB24ToARGBRow_AVX2;
    }
  }
#endif
#if defined(HAS_RGB24TOARGBROW_AVX512BW)
  if (TestCpuFlag(kCpuHasAVX512BW)) {
    fn = RGB24ToARGBRow_AVX512BW;
  }
#endif
#if defined(HAS_RGB24TOARGBROW_NEON)
  if (TestCpuFlag(kCpuHasNEON)) {
    fn = RGB24ToARGBRow_Any_NEON;
    if (IS_ALIGNED(width, 8)) {
      fn = RGB24ToARGBRow_NEON;
    }
  }
#endif
#if defined(HAS_RGB24TOARGBROW_SVE2)
  if (TestCpuFlag(kCpuHasSVE2)) {
    fn = RGB24ToARGBRow_SVE2;
  }
#endif
#if defined(HAS_RGB24TOARGBROW_SME)
  if (TestCpuFlag(kCpuHasSME)) {
    fn = RGB24ToARGBRow_SME;
  }
#endif
#if defined(HAS_RGB24TOARGBROW_LSX)
  if (TestCpuFlag(kCpuHasLSX)) {
    fn = RGB24ToARGBRow_Any_LSX;
    if (IS_ALIGNED(width, 16)) {
      fn = RGB24ToARGBRow_LSX;
    }
  }
#endif
#if defined(HAS_RGB24TOARGBROW_LASX)
  if (TestCpuFlag(kCpuHasLASX)) {
    fn = RGB24ToARGBRow_Any_LASX;
    if (IS_ALIGNED(width, 32)) {
      fn = RGB24ToARGBRow_LASX;
    }
  }
#endif
#if defined(HAS_RGB24TOARGBROW_RVV)
  if (TestCpuFlag(kCpuHasRVV)) {
    fn = RGB24ToARGBRow_RVV;
  }
#endif
#if defined(HAS_RGB24TOARGBROW_WASMSIMD)
  if (TestCpuFlag(kCpuHasWASMSIMD)) {
    fn = RGB24ToARGBRow_Any_WASMSIMD;
    if (IS_ALIGNED(width, 16)) {
      fn = RGB24ToARGBRow_WASMSIMD;
    }
  }
#endif
#if defined(HAS_RGB24TOARGBROW_RELAXEDSIMD)
  if (TestCpuFlag(kCpuHasRELAXEDSIMD)) {
    fn = RGB24ToARGBRow_Any_RELAXEDSIMD;
    if (IS_ALIGNED(width, 16)) {
      fn = RGB24ToARGBRow_RELAXEDSIMD;
    }
  }
#endif
  (void)width;
  return fn;
}

static ARGBToRGB24RowFunc GetARGBToRGB24Row(int width) {
  ARGBToRGB24RowFunc fn = ARGBToRGB24Row_C;
#if defined(HAS_ARGBTORGB24ROW_SSSE3)
  if (TestCpuFlag(kCpuHasSSSE3)) {
    fn = ARGBToRGB24Row_Any_SSSE3;
    if (IS_ALIGNED(width, 16)) {
      fn = ARGBToRGB24Row_SSSE3;
    }
  }
#endif
#if defined(HAS_ARGBTORGB24ROW_AVX2)
  if (TestCpuFlag(kCpuHasAVX2)) {
    fn = ARGBToRGB24Row_Any_AVX2;
    if (IS_ALIGNED(width, 32)) {
      fn = ARGBToRGB24Row_AVX2;
    }
  }
#endif
#if defined(HAS_ARGBTORGB24ROW_AVX512BW)
  if (TestCpuFlag(kCpuHasAVX512BW)) {
    fn = ARGBToRGB24Row_AVX512BW;
  }
#endif
#if defined(HAS_ARGBTORGB24ROW_NEON)
  if (TestCpuFlag(kCpuHasNEON)) {
    fn = ARGBToRGB24Row_Any_NEON;
    if (IS_ALIGNED(width, 16)) {
      fn = ARGBToRGB24Row_NEON;
    }
  }
#endif
#if defined(HAS_ARGBTORGB24ROW_SVE2)
  if (TestCpuFlag(kCpuHasSVE2)) {
    fn = ARGBToRGB24Row_SVE2;
  }
#endif
#if defined(HAS_ARGBTORGB24ROW_SME)
  if (TestCpuFlag(kCpuHasSME)) {
    fn = ARGBToRGB24Row_SME;
  }
#endif
#if defined(HAS_ARGBTORGB24ROW_LSX)
  if (TestCpuFlag(kCpuHasLSX)) {
    fn = ARGBToRGB24Row_Any_LSX;
    if (IS_ALIGNED(width, 16)) {
      fn = ARGBToRGB24Row_LSX;
    }
  }
#endif
#if defined(HAS_ARGBTORGB24ROW_LASX)
  if (TestCpuFlag(kCpuHasLASX)) {
    fn = ARGBToRGB24Row_Any_LASX;
    if (IS_ALIGNED(width, 32)) {
      fn = ARGBToRGB24Row_LASX;
    }
  }
#endif
#if defined(HAS_ARGBTORGB24ROW_RVV)
  if (TestCpuFlag(kCpuHasRVV)) {
    fn = ARGBToRGB24Row_RVV;
  }
#endif
#if defined(HAS_ARGBTORGB24ROW_WASMSIMD)
  if (TestCpuFlag(kCpuHasWASMSIMD)) {
    fn = ARGBToRGB24Row_Any_WASMSIMD;
    if (IS_ALIGNED(width, 16)) {
      fn = ARGBToRGB24Row_WASMSIMD;
    }
  }
#endif
#if defined(HAS_ARGBTORGB24ROW_RELAXEDSIMD)
  if (TestCpuFlag(kCpuHasRELAXEDSIMD)) {
    fn = ARGBToRGB24Row_Any_RELAXEDSIMD;
    if (IS_ALIGNED(width, 16)) {
      fn = ARGBToRGB24Row_RELAXEDSIMD;
    }
  }
#endif
  (void)width;
  return fn;
}

static InterpolateRowFunc GetInterpolateRow(int width_bytes) {
  InterpolateRowFunc fn = InterpolateRow_C;
#if defined(HAS_INTERPOLATEROW_AVX2)
  if (TestCpuFlag(kCpuHasAVX2)) {
    fn = InterpolateRow_Any_AVX2;
    if (IS_ALIGNED(width_bytes, 32)) {
      fn = InterpolateRow_AVX2;
    }
  }
#endif
#if defined(HAS_INTERPOLATEROW_AVX512BW)
  if (TestCpuFlag(kCpuHasAVX512BW)) {
    fn = InterpolateRow_AVX512BW;
  }
#endif
#if defined(HAS_INTERPOLATEROW_NEON)
  if (TestCpuFlag(kCpuHasNEON)) {
    fn = InterpolateRow_Any_NEON;
    if (IS_ALIGNED(width_bytes, 16)) {
      fn = InterpolateRow_NEON;
    }
  }
#endif
#if defined(HAS_INTERPOLATEROW_SVE2)
  if (TestCpuFlag(kCpuHasSVE2)) {
    fn = InterpolateRow_SVE2;
  }
#endif
#if defined(HAS_INTERPOLATEROW_SME)
  if (TestCpuFlag(kCpuHasSME)) {
    fn = InterpolateRow_SME;
  }
#endif
#if defined(HAS_INTERPOLATEROW_LSX)
  if (TestCpuFlag(kCpuHasLSX)) {
    fn = InterpolateRow_Any_LSX;
    if (IS_ALIGNED(width_bytes, 16)) {
      fn = InterpolateRow_LSX;
    }
  }
#endif
#if defined(HAS_INTERPOLATEROW_LASX)
  if (TestCpuFlag(kCpuHasLASX)) {
    fn = InterpolateRow_Any_LASX;
    if (IS_ALIGNED(width_bytes, 32)) {
      fn = InterpolateRow_LASX;
    }
  }
#endif
#if defined(HAS_INTERPOLATEROW_RVV)
  if (TestCpuFlag(kCpuHasRVV)) {
    fn = InterpolateRow_RVV;
  }
#endif
#if defined(HAS_INTERPOLATEROW_HVX)
  if (TestCpuFlag(kCpuHasHVX)) {
    fn = InterpolateRow_HVX;
  }
#endif
#if defined(HAS_INTERPOLATEROW_WASMSIMD)
  if (TestCpuFlag(kCpuHasWASMSIMD)) {
    fn = InterpolateRow_Any_WASMSIMD;
    if (IS_ALIGNED(width_bytes, 16)) {
      fn = InterpolateRow_WASMSIMD;
    }
  }
#endif
  (void)width_bytes;
  return fn;
}

static ScaleARGBColsFunc GetScaleARGBCols(int dst_width,
                                          int x,
                                          int dx,
                                          int filtering) {
  ScaleARGBColsFunc fn = filtering ? ScaleARGBFilterCols_C : ScaleARGBCols_C;
#if defined(HAS_SCALEARGBFILTERCOLS_AVX2)
  if (filtering && TestCpuFlag(kCpuHasAVX2)) {
    fn = ScaleARGBFilterCols_AVX2;
  }
#endif
#if defined(HAS_SCALEARGBFILTERCOLS_AVX512BW)
  if (filtering && TestCpuFlag(kCpuHasAVX512BW)) {
    fn = ScaleARGBFilterCols_AVX512BW;
  }
#endif
#if defined(HAS_SCALEARGBFILTERCOLS_NEON)
  if (filtering && TestCpuFlag(kCpuHasNEON)) {
    fn = ScaleARGBFilterCols_NEON;
  }
#endif
#if defined(HAS_SCALEARGBFILTERCOLS_LSX)
  if (filtering && TestCpuFlag(kCpuHasLSX)) {
    fn = ScaleARGBFilterCols_LSX;
  }
#endif
#if defined(HAS_SCALEARGBFILTERCOLS_LASX)
  if (filtering && TestCpuFlag(kCpuHasLASX)) {
    fn = ScaleARGBFilterCols_LASX;
  }
#endif
#if defined(HAS_SCALEARGBFILTERCOLS_RVV)
  if (filtering && TestCpuFlag(kCpuHasRVV)) {
    fn = ScaleARGBFilterCols_RVV;
  }
#endif
#if defined(HAS_SCALEARGBFILTERCOLS_HVX)
  if (filtering && TestCpuFlag(kCpuHasHVX)) {
    fn = ScaleARGBFilterCols_HVX;
  }
#endif
#if defined(HAS_SCALEARGBFILTERCOLS_WASMSIMD)
  if (filtering && TestCpuFlag(kCpuHasWASMSIMD)) {
    fn = ScaleARGBFilterCols_WASMSIMD;
  }
#endif
#if defined(HAS_SCALEARGBCOLS_AVX2)
  if (!filtering && TestCpuFlag(kCpuHasAVX2)) {
    fn = ScaleARGBCols_AVX2;
  }
#endif
#if defined(HAS_SCALEARGBCOLS_NEON)
  if (!filtering && TestCpuFlag(kCpuHasNEON)) {
    fn = ScaleARGBCols_Any_NEON;
    if (IS_ALIGNED(dst_width, 8)) {
      fn = ScaleARGBCols_NEON;
    }
  }
#endif
#if defined(HAS_SCALEARGBCOLS_LSX)
  if (!filtering && TestCpuFlag(kCpuHasLSX)) {
    fn = ScaleARGBCols_Any_LSX;
    if (IS_ALIGNED(dst_width, 4)) {
      fn = ScaleARGBCols_LSX;
    }
  }
#endif
#if defined(HAS_SCALEARGBCOLS_LASX)
  if (!filtering && TestCpuFlag(kCpuHasLASX)) {
    fn = ScaleARGBCols_Any_LASX;
    if (IS_ALIGNED(dst_width, 8)) {
      fn = ScaleARGBCols_LASX;
    }
  }
#endif
#if defined(HAS_SCALEARGBCOLS_WASMSIMD)
  if (!filtering && TestCpuFlag(kCpuHasWASMSIMD)) {
    fn = ScaleARGBCols_Any_WASMSIMD;
    if (IS_ALIGNED(dst_width, 4)) {
      fn = ScaleARGBCols_WASMSIMD;
    }
  }
#endif
  if (!filtering && dx == 0x8000 && x < 0x8000) {
    fn = ScaleARGBColsUp2_C;
#if defined(HAS_SCALEARGBCOLSUP2_AVX2)
    if (TestCpuFlag(kCpuHasAVX2) && IS_ALIGNED(dst_width, 8)) {
      fn = ScaleARGBColsUp2_AVX2;
    }
#endif
#if defined(HAS_SCALEARGBCOLSUP2_WASMSIMD)
    if (TestCpuFlag(kCpuHasWASMSIMD) && IS_ALIGNED(dst_width, 8)) {
      fn = ScaleARGBColsUp2_WASMSIMD;
    }
#endif
  }
  (void)dst_width;
  (void)x;
  (void)dx;
  return fn;
}

static ScaleARGBRowDown2Func GetScaleARGBRowDown2(int dst_width,
                                                  enum FilterMode filtering) {
  ScaleARGBRowDown2Func fn =
      filtering == kFilterNone
          ? ScaleARGBRowDown2_C
          : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_C
                                        : ScaleARGBRowDown2Box_C);
#if defined(HAS_SCALEARGBROWDOWN2_AVX2)
  if (TestCpuFlag(kCpuHasAVX2)) {
    fn = filtering == kFilterNone
             ? ScaleARGBRowDown2_Any_AVX2
             : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_Any_AVX2
                                           : ScaleARGBRowDown2Box_Any_AVX2);
    if (IS_ALIGNED(dst_width, 8)) {
      fn = filtering == kFilterNone
               ? ScaleARGBRowDown2_AVX2
               : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_AVX2
                                             : ScaleARGBRowDown2Box_AVX2);
    }
  }
#endif
#if defined(HAS_SCALEARGBROWDOWN2_AVX512BW)
  if (TestCpuFlag(kCpuHasAVX512BW)) {
    fn = filtering == kFilterNone
             ? ScaleARGBRowDown2_AVX512BW
             : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_AVX512BW
                                           : ScaleARGBRowDown2Box_AVX512BW);
  }
#endif
#if defined(HAS_SCALEARGBROWDOWN2_NEON)
  if (TestCpuFlag(kCpuHasNEON)) {
    fn = filtering == kFilterNone
             ? ScaleARGBRowDown2_Any_NEON
             : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_Any_NEON
                                           : ScaleARGBRowDown2Box_Any_NEON);
    if (IS_ALIGNED(dst_width, 8)) {
      fn = filtering == kFilterNone
               ? ScaleARGBRowDown2_NEON
               : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_NEON
                                             : ScaleARGBRowDown2Box_NEON);
    }
  }
#endif
#if defined(HAS_SCALEARGBROWDOWN2_SME)
  if (TestCpuFlag(kCpuHasSME)) {
    fn = filtering == kFilterNone
             ? ScaleARGBRowDown2_SME
             : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_SME
                                           : ScaleARGBRowDown2Box_SME);
  }
#endif
#if defined(HAS_SCALEARGBROWDOWN2_LSX)
  if (TestCpuFlag(kCpuHasLSX)) {
    fn = filtering == kFilterNone
             ? ScaleARGBRowDown2_Any_LSX
             : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_Any_LSX
                                           : ScaleARGBRowDown2Box_Any_LSX);
    if (IS_ALIGNED(dst_width, 4)) {
      fn = filtering == kFilterNone
               ? ScaleARGBRowDown2_LSX
               : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_LSX
                                             : ScaleARGBRowDown2Box_LSX);
    }
  }
#endif
#if defined(HAS_SCALEARGBROWDOWN2_LASX)
  if (TestCpuFlag(kCpuHasLASX)) {
    fn = filtering == kFilterNone
             ? ScaleARGBRowDown2_Any_LASX
             : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_Any_LASX
                                           : ScaleARGBRowDown2Box_Any_LASX);
    if (IS_ALIGNED(dst_width, 8)) {
      fn = filtering == kFilterNone
               ? ScaleARGBRowDown2_LASX
               : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_LASX
                                             : ScaleARGBRowDown2Box_LASX);
    }
  }
#endif
#if defined(HAS_SCALEARGBROWDOWN2_RVV) &&       \
    defined(HAS_SCALEARGBROWDOWN2LINEAR_RVV) && \
    defined(HAS_SCALEARGBROWDOWN2BOX_RVV)
  if (TestCpuFlag(kCpuHasRVV)) {
    fn = filtering == kFilterNone
             ? ScaleARGBRowDown2_RVV
             : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_RVV
                                           : ScaleARGBRowDown2Box_RVV);
  }
#endif
#if defined(HAS_SCALEARGBROWDOWN2_WASMSIMD)
  if (TestCpuFlag(kCpuHasWASMSIMD)) {
    fn = filtering == kFilterNone
             ? ScaleARGBRowDown2_Any_WASMSIMD
             : (filtering == kFilterLinear
                    ? ScaleARGBRowDown2Linear_Any_WASMSIMD
                    : ScaleARGBRowDown2Box_Any_WASMSIMD);
    if (IS_ALIGNED(dst_width, 4)) {
      fn = filtering == kFilterNone
               ? ScaleARGBRowDown2_WASMSIMD
               : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_WASMSIMD
                                             : ScaleARGBRowDown2Box_WASMSIMD);
    }
  }
#endif
#if defined(HAS_SCALEARGBROWDOWN2_HVX)
  if (TestCpuFlag(kCpuHasHVX)) {
    fn = filtering == kFilterNone
             ? ScaleARGBRowDown2_HVX
             : (filtering == kFilterLinear ? ScaleARGBRowDown2Linear_HVX
                                           : ScaleARGBRowDown2Box_HVX);
  }
#endif
  (void)dst_width;
  return fn;
}

static ScaleARGBRowDownEvenFunc GetScaleARGBRowDownEven(
    int dst_width,
    enum FilterMode filtering) {
  ScaleARGBRowDownEvenFunc fn =
      filtering ? ScaleARGBRowDownEvenBox_C : ScaleARGBRowDownEven_C;
#if defined(HAS_SCALEARGBROWDOWNEVEN_AVX2)
  if (TestCpuFlag(kCpuHasAVX2)) {
    fn = filtering ? ScaleARGBRowDownEvenBox_Any_AVX2
                   : ScaleARGBRowDownEven_Any_AVX2;
    if (IS_ALIGNED(dst_width, 8)) {
      fn = filtering ? ScaleARGBRowDownEvenBox_AVX2 : ScaleARGBRowDownEven_AVX2;
    }
  }
#endif
#if defined(HAS_SCALEARGBROWDOWNEVEN_NEON)
  if (TestCpuFlag(kCpuHasNEON)) {
    fn = filtering ? ScaleARGBRowDownEvenBox_Any_NEON
                   : ScaleARGBRowDownEven_Any_NEON;
    if (IS_ALIGNED(dst_width, 4)) {
      fn = filtering ? ScaleARGBRowDownEvenBox_NEON : ScaleARGBRowDownEven_NEON;
    }
  }
#endif
#if defined(HAS_SCALEARGBROWDOWNEVEN_LSX)
  if (TestCpuFlag(kCpuHasLSX)) {
    fn = filtering ? ScaleARGBRowDownEvenBox_Any_LSX
                   : ScaleARGBRowDownEven_Any_LSX;
    if (IS_ALIGNED(dst_width, 4)) {
      fn = filtering ? ScaleARGBRowDownEvenBox_LSX : ScaleARGBRowDownEven_LSX;
    }
  }
#endif
#if defined(HAS_SCALEARGBROWDOWNEVEN_LASX)
  if (TestCpuFlag(kCpuHasLASX)) {
    fn = filtering ? ScaleARGBRowDownEvenBox_Any_LASX
                   : ScaleARGBRowDownEven_Any_LASX;
    if (IS_ALIGNED(dst_width, 8)) {
      fn = filtering ? ScaleARGBRowDownEvenBox_LASX : ScaleARGBRowDownEven_LASX;
    }
  }
#endif
#if defined(HAS_SCALEARGBROWDOWNEVENBOX_RVV)
  if (filtering && TestCpuFlag(kCpuHasRVV)) {
    fn = ScaleARGBRowDownEvenBox_RVV;
  }
#endif
#if defined(HAS_SCALEARGBROWDOWNEVEN_RVV)
  if (!filtering && TestCpuFlag(kCpuHasRVV)) {
    fn = ScaleARGBRowDownEven_RVV;
  }
#endif
#if defined(HAS_SCALEARGBROWDOWNEVEN_WASMSIMD)
  if (TestCpuFlag(kCpuHasWASMSIMD)) {
    fn = filtering ? ScaleARGBRowDownEvenBox_Any_WASMSIMD
                   : ScaleARGBRowDownEven_Any_WASMSIMD;
    if (IS_ALIGNED(dst_width, 4)) {
      fn = filtering ? ScaleARGBRowDownEvenBox_WASMSIMD
                     : ScaleARGBRowDownEven_WASMSIMD;
    }
  }
#endif
  (void)dst_width;
  return fn;
}

static inline int ComputeHorizChunkDst(int dx, int extra_x) {
  int chunk_dst = kRGBChunkDst;
  if (dx > 0x10000) {
    int max_w = (int)((((int64_t)(kRGBChunkSrc - extra_x - 2) << 16) / dx) + 1);
    if (max_w < 1) {
      chunk_dst = 1;
    } else if (max_w < chunk_dst) {
      // Align down to 32 when possible so interior chunks avoid _Any_ wrappers.
      chunk_dst = (max_w >= 32) ? (max_w & ~31) : max_w;
    }
  }
  return chunk_dst;
}

// Convert a single chunk of src_rgb pixels to ARGB, padding up to a multiple of
// 32 pixels on interior chunks to avoid _Any_ tail wrappers when valid.
static inline void ConvertRGBChunkToARGB(const uint8_t* src_rgb_row,
                                         int sx0,
                                         int sw,
                                         int src_width,
                                         uint8_t* dst_argb,
                                         RGB24ToARGBRowFunc fn_aligned,
                                         RGB24ToARGBRowFunc fn_any) {
  int aligned_sw = (sw + 31) & ~31;
  if (sx0 + aligned_sw <= src_width) {
    fn_aligned(src_rgb_row + (ptrdiff_t)sx0 * 3, dst_argb, aligned_sw);
  } else {
    fn_any(src_rgb_row + (ptrdiff_t)sx0 * 3, dst_argb, sw);
  }
}

// 3-step horizontal scaling of one RGB24 row segment [0, dst_width):
//   1. RGB24 -> ARGB (stack chunk buffer)
//   2. ScaleARGBCols / ScaleARGBFilterCols (stack chunk buffer)
//   3. ARGB -> RGB24 (directly into dst_rgb)
// When yf != 0, first interpolates vertically between src_rgb and
// src_rgb + src_stride directly on the RGB24 chunk bytes via InterpolateRow.
static inline void ScaleRGBRow3Step(uint8_t* dst_rgb,
                                    const uint8_t* src_rgb,
                                    ptrdiff_t src_stride,
                                    int src_width,
                                    int dst_width,
                                    int64_t x_start,
                                    int dx,
                                    int yf,
                                    int extra_x,
                                    int chunk_dst,
                                    uint8_t* tmp_rgb,
                                    uint8_t* src_argb,
                                    uint8_t* dst_argb,
                                    InterpolateRowFunc interp_aligned,
                                    InterpolateRowFunc interp_any,
                                    RGB24ToARGBRowFunc rgb_to_argb_aligned,
                                    RGB24ToARGBRowFunc rgb_to_argb_any,
                                    ScaleARGBColsFunc scale_cols_chunk,
                                    ScaleARGBColsFunc scale_cols_any,
                                    ARGBToRGB24RowFunc argb_to_rgb_chunk,
                                    ARGBToRGB24RowFunc argb_to_rgb_any) {
  for (int cx = 0; cx < dst_width; cx += chunk_dst) {
    int cw = (cx + chunk_dst <= dst_width) ? chunk_dst : (dst_width - cx);
    int64_t xf_start = x_start + (int64_t)cx * dx;
    int64_t xf_end = x_start + (int64_t)(cx + cw - 1) * dx;

    int sx0 = (int)(xf_start >> 16);
    if (sx0 < 0) {
      sx0 = 0;
    } else if (sx0 >= src_width) {
      sx0 = src_width - 1;
    }
    int sx1 = (int)(xf_end >> 16) + extra_x;
    if (sx1 <= sx0) {
      sx1 = sx0 + 1;
    }
    if (sx1 > src_width) {
      sx1 = src_width;
    }
    int sw = sx1 - sx0;
    int chunk_x = (int)(xf_start - ((int64_t)sx0 << 16));

    // Step 1: optional vertical RGB24 interpolation + RGB24 -> ARGB.
    int aligned_sw = (sw + 31) & ~31;
    int use_aligned_src = (sx0 + aligned_sw <= src_width);
    if (yf) {
      const uint8_t* sptr = src_rgb + (ptrdiff_t)sx0 * 3;
      if (use_aligned_src) {
        interp_aligned(tmp_rgb, sptr, src_stride, aligned_sw * 3, yf);
        rgb_to_argb_aligned(tmp_rgb, src_argb, aligned_sw);
      } else {
        interp_any(tmp_rgb, sptr, src_stride, sw * 3, yf);
        rgb_to_argb_any(tmp_rgb, src_argb, sw);
      }
    } else {
      ConvertRGBChunkToARGB(src_rgb, sx0, sw, src_width, src_argb,
                            rgb_to_argb_aligned, rgb_to_argb_any);
    }
    // Duplicate right-edge pixel so filtered SIMD reads at xi == sw - 1 with
    // weight 0 never touch uninitialized stack bytes.
    if (!use_aligned_src && extra_x > 1) {
      uint32_t* p = (uint32_t*)src_argb;
      p[sw] = p[sw - 1];
    }

    // Step 2: horizontal ARGB scaling.
    if (cw == chunk_dst) {
      scale_cols_chunk(dst_argb, src_argb, cw, chunk_x, dx);
      // Step 3: ARGB -> RGB24.
      argb_to_rgb_chunk(dst_argb, dst_rgb + (ptrdiff_t)cx * 3, cw);
    } else {
      scale_cols_any(dst_argb, src_argb, cw, chunk_x, dx);
      argb_to_rgb_any(dst_argb, dst_rgb + (ptrdiff_t)cx * 3, cw);
    }
  }
}

// Optimized 1/2 RGB24 downsample using row-level 3-step stack buffers.
static void ScaleRGBDown2(int src_width,
                          int dst_width,
                          int dst_height,
                          ptrdiff_t src_stride,
                          ptrdiff_t dst_stride,
                          const uint8_t* src_rgb,
                          uint8_t* dst_rgb,
                          int x,
                          int y,
                          int dy,
                          enum FilterMode filtering) {
  const int kDown2Chunk = 256;  // 512 src px (2 KB/row ARGB).
  const int xi0 = filtering ? (x >> 16) : ((x >> 16) - 1);
  const int yi0 = y >> 16;
  const int row_step = dy >> 16;
  const int need_two_rows =
      (filtering != kFilterNone && filtering != kFilterLinear);

  RGB24ToARGBRowFunc rgb_to_argb_aligned = GetRGB24ToARGBRow(32);
  RGB24ToARGBRowFunc rgb_to_argb_any = GetRGB24ToARGBRow(1);
  ARGBToRGB24RowFunc argb_to_rgb_chunk = GetARGBToRGB24Row(kDown2Chunk);
  ARGBToRGB24RowFunc argb_to_rgb_any = GetARGBToRGB24Row(1);
  ScaleARGBRowDown2Func down2_chunk =
      GetScaleARGBRowDown2(kDown2Chunk, filtering);
  ScaleARGBRowDown2Func down2_any = GetScaleARGBRowDown2(1, filtering);
  (void)src_width;

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#if LIBYUV_OPENMP > 1
#pragma omp parallel num_threads(LIBYUV_OPENMP) \
    if ((int64_t)dst_width * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#else
#pragma omp parallel \
    if ((int64_t)dst_width * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#endif
#endif
  {
    const ptrdiff_t kSrcRowStride = (kDown2Chunk * 2) * 4;
    SIMD_ALIGNED(uint8_t src_argb[2 * (kDown2Chunk * 2) * 4]);
    SIMD_ALIGNED(uint8_t dst_argb[kDown2Chunk * 4]);

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#pragma omp for schedule(static)
#endif
    for (int j = 0; j < dst_height; ++j) {
      const uint8_t* srow =
          src_rgb + (ptrdiff_t)(yi0 + j * row_step) * src_stride;
      uint8_t* drow = dst_rgb + (ptrdiff_t)j * dst_stride;
      for (int cx = 0; cx < dst_width; cx += kDown2Chunk) {
        int cw =
            (cx + kDown2Chunk <= dst_width) ? kDown2Chunk : (dst_width - cx);
        int sw = cw * 2;
        const uint8_t* sptr = srow + (ptrdiff_t)(xi0 + cx * 2) * 3;
        if (cw == kDown2Chunk) {
          rgb_to_argb_aligned(sptr, src_argb, sw);
          if (need_two_rows) {
            rgb_to_argb_aligned(sptr + src_stride, src_argb + kSrcRowStride,
                                sw);
            down2_chunk(src_argb, kSrcRowStride, dst_argb, cw);
          } else {
            down2_chunk(src_argb, 0, dst_argb, cw);
          }
          argb_to_rgb_chunk(dst_argb, drow + (ptrdiff_t)cx * 3, cw);
        } else {
          rgb_to_argb_any(sptr, src_argb, sw);
          if (need_two_rows) {
            rgb_to_argb_any(sptr + src_stride, src_argb + kSrcRowStride, sw);
            down2_any(src_argb, kSrcRowStride, dst_argb, cw);
          } else {
            down2_any(src_argb, 0, dst_argb, cw);
          }
          argb_to_rgb_any(dst_argb, drow + (ptrdiff_t)cx * 3, cw);
        }
      }
    }
  }
}

// Optimized 1/4 box RGB24 downsample using row-level 3-step stack buffers.
static void ScaleRGBDown4Box(int dst_width,
                             int dst_height,
                             ptrdiff_t src_stride,
                             ptrdiff_t dst_stride,
                             const uint8_t* src_rgb,
                             uint8_t* dst_rgb,
                             int x,
                             int y,
                             int dy) {
  const int kDown4Chunk = 128;  // 512 src px (2 KB/row ARGB).
  const int xi0 = x >> 16;
  const int yi0 = y >> 16;
  const int row_step = dy >> 16;

  RGB24ToARGBRowFunc rgb_to_argb_aligned = GetRGB24ToARGBRow(32);
  RGB24ToARGBRowFunc rgb_to_argb_any = GetRGB24ToARGBRow(1);
  ARGBToRGB24RowFunc argb_to_rgb_chunk = GetARGBToRGB24Row(kDown4Chunk);
  ARGBToRGB24RowFunc argb_to_rgb_any = GetARGBToRGB24Row(1);
  ScaleARGBRowDown2Func down2_chunk =
      GetScaleARGBRowDown2(kDown4Chunk, kFilterBox);
  ScaleARGBRowDown2Func down2_any = GetScaleARGBRowDown2(1, kFilterBox);

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#if LIBYUV_OPENMP > 1
#pragma omp parallel num_threads(LIBYUV_OPENMP) \
    if ((int64_t)dst_width * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#else
#pragma omp parallel \
    if ((int64_t)dst_width * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#endif
#endif
  {
    const ptrdiff_t kSrcRowStride = (kDown4Chunk * 4) * 4;
    const ptrdiff_t kMidRowStride = (kDown4Chunk * 2) * 4;
    SIMD_ALIGNED(uint8_t src_argb[2 * (kDown4Chunk * 4) * 4]);
    SIMD_ALIGNED(uint8_t mid_argb[2 * (kDown4Chunk * 2) * 4]);
    SIMD_ALIGNED(uint8_t dst_argb[kDown4Chunk * 4]);

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#pragma omp for schedule(static)
#endif
    for (int j = 0; j < dst_height; ++j) {
      const uint8_t* srow =
          src_rgb + (ptrdiff_t)(yi0 + j * row_step) * src_stride;
      uint8_t* drow = dst_rgb + (ptrdiff_t)j * dst_stride;
      for (int cx = 0; cx < dst_width; cx += kDown4Chunk) {
        int cw =
            (cx + kDown4Chunk <= dst_width) ? kDown4Chunk : (dst_width - cx);
        int sw = cw * 4;
        const uint8_t* sptr = srow + (ptrdiff_t)(xi0 + cx * 4) * 3;
        RGB24ToARGBRowFunc to_argb =
            (cw == kDown4Chunk) ? rgb_to_argb_aligned : rgb_to_argb_any;
        ScaleARGBRowDown2Func d2 =
            (cw == kDown4Chunk) ? down2_chunk : down2_any;
        ARGBToRGB24RowFunc to_rgb =
            (cw == kDown4Chunk) ? argb_to_rgb_chunk : argb_to_rgb_any;

        to_argb(sptr, src_argb, sw);
        to_argb(sptr + src_stride, src_argb + kSrcRowStride, sw);
        d2(src_argb, kSrcRowStride, mid_argb, cw * 2);

        to_argb(sptr + src_stride * 2, src_argb, sw);
        to_argb(sptr + src_stride * 3, src_argb + kSrcRowStride, sw);
        d2(src_argb, kSrcRowStride, mid_argb + kMidRowStride, cw * 2);

        d2(mid_argb, kMidRowStride, dst_argb, cw);
        to_rgb(dst_argb, drow + (ptrdiff_t)cx * 3, cw);
      }
    }
  }
}

// Optimized even integer RGB24 downsample (4x non-box, 6x, 8x, ...).
static void ScaleRGBDownEven(int src_width,
                             int dst_width,
                             int dst_height,
                             ptrdiff_t src_stride,
                             ptrdiff_t dst_stride,
                             const uint8_t* src_rgb,
                             uint8_t* dst_rgb,
                             int x,
                             int dx,
                             int y,
                             int dy,
                             enum FilterMode filtering) {
  const int col_step = dx >> 16;
  const int row_step = dy >> 16;
  const int xi0 = x >> 16;
  const int yi0 = y >> 16;
  const int extra_x = filtering ? 2 : 1;
  const int need_two_rows =
      (filtering != kFilterNone && filtering != kFilterLinear);
  int chunk_dst = ((kRGBChunkSrc - extra_x) / col_step) + 1;
  if (chunk_dst < 1) {
    chunk_dst = 1;
  } else if (chunk_dst > 256) {
    chunk_dst = 256;
  } else if (chunk_dst >= 32) {
    chunk_dst &= ~31;
  }

  RGB24ToARGBRowFunc rgb_to_argb_aligned = GetRGB24ToARGBRow(32);
  RGB24ToARGBRowFunc rgb_to_argb_any = GetRGB24ToARGBRow(1);
  ARGBToRGB24RowFunc argb_to_rgb_chunk = GetARGBToRGB24Row(chunk_dst);
  ARGBToRGB24RowFunc argb_to_rgb_any = GetARGBToRGB24Row(1);
  ScaleARGBRowDownEvenFunc down_chunk =
      GetScaleARGBRowDownEven(chunk_dst, filtering);
  ScaleARGBRowDownEvenFunc down_any = GetScaleARGBRowDownEven(1, filtering);

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#if LIBYUV_OPENMP > 1
#pragma omp parallel num_threads(LIBYUV_OPENMP) \
    if ((int64_t)dst_width * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#else
#pragma omp parallel \
    if ((int64_t)dst_width * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#endif
#endif
  {
    const ptrdiff_t kSrcRowStride = (kRGBChunkSrc + kRGBChunkPad) * 4;
    SIMD_ALIGNED(uint8_t src_argb[2 * (kRGBChunkSrc + kRGBChunkPad) * 4]);
    SIMD_ALIGNED(uint8_t dst_argb[256 * 4]);

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#pragma omp for schedule(static)
#endif
    for (int j = 0; j < dst_height; ++j) {
      const uint8_t* srow =
          src_rgb + (ptrdiff_t)(yi0 + j * row_step) * src_stride;
      uint8_t* drow = dst_rgb + (ptrdiff_t)j * dst_stride;
      for (int cx = 0; cx < dst_width; cx += chunk_dst) {
        int cw = (cx + chunk_dst <= dst_width) ? chunk_dst : (dst_width - cx);
        int sx0 = xi0 + cx * col_step;
        int sw = (cw - 1) * col_step + extra_x;
        ConvertRGBChunkToARGB(srow, sx0, sw, src_width, src_argb,
                              rgb_to_argb_aligned, rgb_to_argb_any);
        if (need_two_rows) {
          ConvertRGBChunkToARGB(srow + src_stride, sx0, sw, src_width,
                                src_argb + kSrcRowStride, rgb_to_argb_aligned,
                                rgb_to_argb_any);
        }
        ptrdiff_t eff_stride = need_two_rows ? kSrcRowStride : 0;
        if (cw == chunk_dst) {
          down_chunk(src_argb, eff_stride, col_step, dst_argb, cw);
          argb_to_rgb_chunk(dst_argb, drow + (ptrdiff_t)cx * 3, cw);
        } else {
          down_any(src_argb, eff_stride, col_step, dst_argb, cw);
          argb_to_rgb_any(dst_argb, drow + (ptrdiff_t)cx * 3, cw);
        }
      }
    }
  }
}

// Vertical-only RGB24 scale directly using InterpolateRow (no ARGB conversion).
static void ScaleRGBVertical(int src_height,
                             int dst_width,
                             int dst_height,
                             ptrdiff_t src_stride,
                             ptrdiff_t dst_stride,
                             const uint8_t* src_rgb,
                             uint8_t* dst_rgb,
                             int x,
                             int y,
                             int dy,
                             enum FilterMode filtering) {
  const int dst_width_bytes = dst_width * 3;
  const int interpolate = (filtering == kFilterBilinear);
  int64_t max_y = 0;
  if (src_height > 1) {
    max_y = ((int64_t)src_height - 1) << 16;
    if (interpolate) {
      --max_y;
    }
  }
  const ptrdiff_t interp_stride = interpolate ? src_stride : 0;
  InterpolateRowFunc interp_row = GetInterpolateRow(dst_width_bytes);
  src_rgb += (ptrdiff_t)(x >> 16) * 3;

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#if LIBYUV_OPENMP > 1
#pragma omp parallel for schedule(static) num_threads(LIBYUV_OPENMP) \
    if ((int64_t)dst_width * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#else
#pragma omp parallel for schedule(static) \
    if ((int64_t)dst_width * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#endif
#endif
  for (int j = 0; j < dst_height; ++j) {
    int64_t y64 = (int64_t)y + (int64_t)j * dy;
    if (y64 > max_y) {
      y64 = max_y;
    }
    int yi = (int)(y64 >> 16);
    int yf = interpolate ? (int)((y64 >> 8) & 255) : 0;
    interp_row(dst_rgb + (ptrdiff_t)j * dst_stride,
               src_rgb + (ptrdiff_t)yi * src_stride, interp_stride,
               dst_width_bytes, yf);
  }
}

// Bilinear / linear vertical downscale:
// Interpolate vertically directly on RGB24 rows, then 3-step horizontal scale.
static void ScaleRGBBilinearDown(int src_width,
                                 int src_height,
                                 int dst_width,
                                 int dst_height,
                                 ptrdiff_t src_stride,
                                 ptrdiff_t dst_stride,
                                 const uint8_t* src_rgb,
                                 uint8_t* dst_rgb,
                                 int x,
                                 int dx,
                                 int y,
                                 int dy,
                                 enum FilterMode filtering) {
  const int64_t max_y = (int64_t)(src_height - 1) << 16;
  const int chunk_dst = ComputeHorizChunkDst(dx, /*extra_x=*/2);

  InterpolateRowFunc interp_aligned = GetInterpolateRow(32);
  InterpolateRowFunc interp_any = GetInterpolateRow(1);
  RGB24ToARGBRowFunc rgb_to_argb_aligned = GetRGB24ToARGBRow(32);
  RGB24ToARGBRowFunc rgb_to_argb_any = GetRGB24ToARGBRow(1);
  ScaleARGBColsFunc scale_cols_chunk = GetScaleARGBCols(chunk_dst, x, dx, 1);
  ScaleARGBColsFunc scale_cols_any = GetScaleARGBCols(1, x, dx, 1);
  ARGBToRGB24RowFunc argb_to_rgb_chunk = GetARGBToRGB24Row(chunk_dst);
  ARGBToRGB24RowFunc argb_to_rgb_any = GetARGBToRGB24Row(1);

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#if LIBYUV_OPENMP > 1
#pragma omp parallel num_threads(LIBYUV_OPENMP) \
    if ((int64_t)dst_width * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#else
#pragma omp parallel \
    if ((int64_t)dst_width * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#endif
#endif
  {
    SIMD_ALIGNED(uint8_t tmp_rgb[(kRGBChunkSrc + kRGBChunkPad) * 3]);
    SIMD_ALIGNED(uint8_t src_argb[(kRGBChunkSrc + kRGBChunkPad) * 4]);
    SIMD_ALIGNED(uint8_t dst_argb[kRGBChunkDst * 4]);

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#pragma omp for schedule(static)
#endif
    for (int j = 0; j < dst_height; ++j) {
      int64_t y64 = (int64_t)y + (int64_t)j * dy;
      if (y64 > max_y) {
        y64 = max_y;
      }
      int yi = (int)(y64 >> 16);
      int yf = (filtering == kFilterLinear) ? 0 : (int)((y64 >> 8) & 255);
      const uint8_t* srow = src_rgb + (ptrdiff_t)yi * src_stride;
      uint8_t* drow = dst_rgb + (ptrdiff_t)j * dst_stride;
      ScaleRGBRow3Step(drow, srow, src_stride, src_width, dst_width, x, dx, yf,
                       /*extra_x=*/2, chunk_dst, tmp_rgb, src_argb, dst_argb,
                       interp_aligned, interp_any, rgb_to_argb_aligned,
                       rgb_to_argb_any, scale_cols_chunk, scale_cols_any,
                       argb_to_rgb_chunk, argb_to_rgb_any);
    }
  }
}

// Bilinear / linear vertical upscale:
// Scale each source row horizontally once (3-step) into a 2-row rolling RGB24
// buffer, then interpolate vertically directly on RGB24 bytes into dst_rgb.
static void ScaleRGBBilinearUp(int src_width,
                               int src_height,
                               int dst_width,
                               int dst_height,
                               ptrdiff_t src_stride,
                               ptrdiff_t dst_stride,
                               const uint8_t* src_rgb,
                               uint8_t* dst_rgb,
                               int x,
                               int dx,
                               int y,
                               int dy,
                               enum FilterMode filtering) {
  const int64_t max_y = (int64_t)(src_height - 1) << 16;
  const int chunk_dst = ComputeHorizChunkDst(dx, /*extra_x=*/2);

  RGB24ToARGBRowFunc rgb_to_argb_aligned = GetRGB24ToARGBRow(32);
  RGB24ToARGBRowFunc rgb_to_argb_any = GetRGB24ToARGBRow(1);
  ScaleARGBColsFunc scale_cols_chunk = GetScaleARGBCols(chunk_dst, x, dx, 1);
  ScaleARGBColsFunc scale_cols_any = GetScaleARGBCols(1, x, dx, 1);
  ARGBToRGB24RowFunc argb_to_rgb_chunk = GetARGBToRGB24Row(chunk_dst);
  ARGBToRGB24RowFunc argb_to_rgb_any = GetARGBToRGB24Row(1);

  for (int sx_dst = 0; sx_dst < dst_width; sx_dst += kRGBUpStripDst) {
    int strip_w = (sx_dst + kRGBUpStripDst <= dst_width) ? kRGBUpStripDst
                                                         : (dst_width - sx_dst);
    int strip_bytes = strip_w * 3;
    int64_t strip_x = (int64_t)x + (int64_t)sx_dst * dx;
    InterpolateRowFunc interp_strip = GetInterpolateRow(strip_bytes);
    ptrdiff_t roll_stride = ((ptrdiff_t)strip_bytes + 63) & ~(ptrdiff_t)63;

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#if LIBYUV_OPENMP > 1
#pragma omp parallel num_threads(LIBYUV_OPENMP) \
    if ((int64_t)strip_w * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#else
#pragma omp parallel \
    if ((int64_t)strip_w * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#endif
#endif
    {
      int tid = 0;
      int nthreads = 1;
#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
      tid = omp_get_thread_num();
      nthreads = omp_get_num_threads();
#endif
      int j_start = (int)((int64_t)dst_height * tid / nthreads);
      int j_end = (int)((int64_t)dst_height * (tid + 1) / nthreads);
      if (j_start < j_end) {
        SIMD_ALIGNED(uint8_t roll_rgb[2 * ((kRGBUpStripDst * 3 + 63) & ~63)]);
        SIMD_ALIGNED(uint8_t src_argb[(kRGBChunkSrc + kRGBChunkPad) * 4]);
        SIMD_ALIGNED(uint8_t dst_argb[kRGBChunkDst * 4]);

        int64_t y64 = (int64_t)y + (int64_t)j_start * dy;
        if (y64 > max_y) {
          y64 = max_y;
        }
        int yi = (int)(y64 >> 16);
        int lasty = yi;
        uint8_t* rowptr = roll_rgb;
        ptrdiff_t rowstride = roll_stride;

        ScaleRGBRow3Step(rowptr, src_rgb + (ptrdiff_t)yi * src_stride, 0,
                         src_width, strip_w, strip_x, dx, /*yf=*/0,
                         /*extra_x=*/2, chunk_dst, NULL, src_argb, dst_argb,
                         NULL, NULL, rgb_to_argb_aligned, rgb_to_argb_any,
                         scale_cols_chunk, scale_cols_any, argb_to_rgb_chunk,
                         argb_to_rgb_any);
        int next_src_y = (yi + 1 < src_height) ? (yi + 1) : (src_height - 1);
        if (filtering != kFilterLinear) {
          ScaleRGBRow3Step(rowptr + rowstride,
                           src_rgb + (ptrdiff_t)next_src_y * src_stride, 0,
                           src_width, strip_w, strip_x, dx, /*yf=*/0,
                           /*extra_x=*/2, chunk_dst, NULL, src_argb, dst_argb,
                           NULL, NULL, rgb_to_argb_aligned, rgb_to_argb_any,
                           scale_cols_chunk, scale_cols_any, argb_to_rgb_chunk,
                           argb_to_rgb_any);
          if (next_src_y + 1 < src_height) {
            ++next_src_y;
          }
        }

        uint8_t* drow =
            dst_rgb + (ptrdiff_t)j_start * dst_stride + (ptrdiff_t)sx_dst * 3;
        for (int j = j_start; j < j_end; ++j) {
          if (y64 > max_y) {
            y64 = max_y;
          }
          yi = (int)(y64 >> 16);
          if (filtering == kFilterLinear) {
            if (yi != lasty) {
              ScaleRGBRow3Step(rowptr, src_rgb + (ptrdiff_t)yi * src_stride, 0,
                               src_width, strip_w, strip_x, dx, /*yf=*/0,
                               /*extra_x=*/2, chunk_dst, NULL, src_argb,
                               dst_argb, NULL, NULL, rgb_to_argb_aligned,
                               rgb_to_argb_any, scale_cols_chunk,
                               scale_cols_any, argb_to_rgb_chunk,
                               argb_to_rgb_any);
              lasty = yi;
            }
            interp_strip(drow, rowptr, 0, strip_bytes, 0);
          } else {
            if (yi != lasty) {
              ScaleRGBRow3Step(rowptr,
                               src_rgb + (ptrdiff_t)next_src_y * src_stride, 0,
                               src_width, strip_w, strip_x, dx, /*yf=*/0,
                               /*extra_x=*/2, chunk_dst, NULL, src_argb,
                               dst_argb, NULL, NULL, rgb_to_argb_aligned,
                               rgb_to_argb_any, scale_cols_chunk,
                               scale_cols_any, argb_to_rgb_chunk,
                               argb_to_rgb_any);
              rowptr += rowstride;
              rowstride = -rowstride;
              lasty = yi;
              if (next_src_y + 1 < src_height) {
                ++next_src_y;
              }
            }
            int yf = (int)((y64 >> 8) & 255);
            interp_strip(drow, rowptr, rowstride, strip_bytes, yf);
          }
          drow += dst_stride;
          y64 += dy;
        }
      }
    }
  }
}

// Point-sampled (kFilterNone) RGB24 scale; converts only sampled source rows.
static void ScaleRGBSimple(int src_width,
                           int src_height,
                           int dst_width,
                           int dst_height,
                           ptrdiff_t src_stride,
                           ptrdiff_t dst_stride,
                           const uint8_t* src_rgb,
                           uint8_t* dst_rgb,
                           int x,
                           int dx,
                           int y,
                           int dy) {
  const int64_t max_y = (int64_t)(src_height - 1) << 16;
  const int chunk_dst = ComputeHorizChunkDst(dx, /*extra_x=*/1);

  RGB24ToARGBRowFunc rgb_to_argb_aligned = GetRGB24ToARGBRow(32);
  RGB24ToARGBRowFunc rgb_to_argb_any = GetRGB24ToARGBRow(1);
  ScaleARGBColsFunc scale_cols_chunk = GetScaleARGBCols(chunk_dst, x, dx, 0);
  ScaleARGBColsFunc scale_cols_any = GetScaleARGBCols(1, x, dx, 0);
  ARGBToRGB24RowFunc argb_to_rgb_chunk = GetARGBToRGB24Row(chunk_dst);
  ARGBToRGB24RowFunc argb_to_rgb_any = GetARGBToRGB24Row(1);

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#if LIBYUV_OPENMP > 1
#pragma omp parallel num_threads(LIBYUV_OPENMP) \
    if ((int64_t)dst_width * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#else
#pragma omp parallel \
    if ((int64_t)dst_width * dst_height >= LIBYUV_OPENMP_MIN_PIXELS && \
        dst_height > 1)
#endif
#endif
  {
    SIMD_ALIGNED(uint8_t src_argb[(kRGBChunkSrc + kRGBChunkPad) * 4]);
    SIMD_ALIGNED(uint8_t dst_argb[kRGBChunkDst * 4]);

#if defined(LIBYUV_OPENMP) && defined(_OPENMP)
#pragma omp for schedule(static)
#endif
    for (int j = 0; j < dst_height; ++j) {
      int64_t y64 = (int64_t)y + (int64_t)j * dy;
      if (y64 > max_y) {
        y64 = max_y;
      }
      int yi = (int)(y64 >> 16);
      const uint8_t* srow = src_rgb + (ptrdiff_t)yi * src_stride;
      uint8_t* drow = dst_rgb + (ptrdiff_t)j * dst_stride;
      ScaleRGBRow3Step(drow, srow, 0, src_width, dst_width, x, dx, /*yf=*/0,
                       /*extra_x=*/1, chunk_dst, NULL, src_argb, dst_argb, NULL,
                       NULL, rgb_to_argb_aligned, rgb_to_argb_any,
                       scale_cols_chunk, scale_cols_any, argb_to_rgb_chunk,
                       argb_to_rgb_any);
    }
  }
}

// Scale a 24 bit image using row-based scaling (mirroring ARGBScale) with
// direct RGB24 vertical interpolation and zero-malloc L1 stack buffers.
LIBYUV_API
int RGBScale(const uint8_t* src_rgb,
             int src_stride_rgb,
             int src_width,
             int src_height,
             uint8_t* dst_rgb,
             int dst_stride_rgb,
             int dst_width,
             int dst_height,
             enum FilterMode filtering) {
  if (!src_rgb || !dst_rgb || src_width <= 0 || src_width > 32768 ||
      src_height == 0 || src_height == INT_MIN || dst_width <= 0 ||
      dst_width > INT_MAX / 4 || dst_height <= 0) {
    return -1;
  }
  const int abs_src_height = (src_height < 0) ? -src_height : src_height;
  if (abs_src_height > 32768) {
    return -1;
  }
  if (src_height < 0) {
    src_rgb = src_rgb + (ptrdiff_t)(abs_src_height - 1) * src_stride_rgb;
    src_stride_rgb = -src_stride_rgb;
  }

  filtering = ScaleFilterReduce(src_width, abs_src_height, dst_width,
                                dst_height, filtering);
  int x = 0;
  int y = 0;
  int dx = 0;
  int dy = 0;
  ScaleSlope(src_width, abs_src_height, dst_width, dst_height, filtering, &x,
             &y, &dx, &dy);

  // Special case for integer step values (mirrors ScaleARGB).
  if (((dx | dy) & 0xffff) == 0) {
    if (!dx || !dy) {  // 1 pixel wide and/or tall.
      filtering = kFilterNone;
    } else {
      // Optimized even scale down: 2, 4, 6, 8, ...
      if (!(dx & 0x10000) && !(dy & 0x10000)) {
        if (dx == 0x20000 && dy == 0x20000) {
          ScaleRGBDown2(src_width, dst_width, dst_height, src_stride_rgb,
                        dst_stride_rgb, src_rgb, dst_rgb, x, y, dy, filtering);
          return 0;
        }
        if (dx == 0x40000 && dy == 0x40000 && filtering == kFilterBox) {
          ScaleRGBDown4Box(dst_width, dst_height, src_stride_rgb,
                           dst_stride_rgb, src_rgb, dst_rgb, x, y, dy);
          return 0;
        }
        ScaleRGBDownEven(src_width, dst_width, dst_height, src_stride_rgb,
                         dst_stride_rgb, src_rgb, dst_rgb, x, dx, y, dy,
                         filtering);
        return 0;
      }
      // Optimized odd scale down: 1, 3, 5, 7, ...
      if ((dx & 0x10000) && (dy & 0x10000)) {
        filtering = kFilterNone;
        if (dx == 0x10000 && dy == 0x10000) {
          CopyPlane(src_rgb + (ptrdiff_t)(y >> 16) * src_stride_rgb +
                        (ptrdiff_t)(x >> 16) * 3,
                    src_stride_rgb, dst_rgb, dst_stride_rgb, dst_width * 3,
                    dst_height);
          return 0;
        }
      }
    }
  }
  if (dx == 0x10000 && (x & 0xffff) == 0) {
    ScaleRGBVertical(abs_src_height, dst_width, dst_height, src_stride_rgb,
                     dst_stride_rgb, src_rgb, dst_rgb, x, y, dy, filtering);
    return 0;
  }
  if (filtering && dy < 65536) {
    ScaleRGBBilinearUp(src_width, abs_src_height, dst_width, dst_height,
                       src_stride_rgb, dst_stride_rgb, src_rgb, dst_rgb, x, dx,
                       y, dy, filtering);
    return 0;
  }
  if (filtering) {
    ScaleRGBBilinearDown(src_width, abs_src_height, dst_width, dst_height,
                         src_stride_rgb, dst_stride_rgb, src_rgb, dst_rgb, x,
                         dx, y, dy, filtering);
    return 0;
  }
  ScaleRGBSimple(src_width, abs_src_height, dst_width, dst_height,
                 src_stride_rgb, dst_stride_rgb, src_rgb, dst_rgb, x, dx, y,
                 dy);
  return 0;
}

#ifdef __cplusplus
}  // extern "C"
}  // namespace libyuv
#endif
