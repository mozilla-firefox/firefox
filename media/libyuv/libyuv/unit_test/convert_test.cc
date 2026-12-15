/*
 *  Copyright 2011 The LibYuv Project Authors. All rights reserved.
 *
 *  Use of this source code is governed by a BSD-style license
 *  that can be found in the LICENSE file in the root of the source
 *  tree. An additional intellectual property rights grant can be found
 *  in the file PATENTS. All contributing project authors may
 *  be found in the AUTHORS file in the root of the source tree.
 */

#include <assert.h>
#include <limits.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "libyuv/compare.h"
#include "libyuv/convert.h"
#include "libyuv/convert_argb.h"
#include "libyuv/convert_from.h"
#include "libyuv/convert_from_argb.h"
#include "libyuv/cpu_id.h"
#ifdef HAVE_JPEG
#include "libyuv/mjpeg_decoder.h"
#endif
#include "../unit_test/unit_test.h"
#include "libyuv/planar_functions.h"
#include "libyuv/rotate.h"
#include "libyuv/video_common.h"

#if (defined(__riscv) && !defined(__clang__)) || defined(__hexagon__)
#define DISABLE_SLOW_TESTS
#undef ENABLE_FULL_TESTS
#define LEAN_TESTS
#endif

// Some functions fail on big endian. Enable these tests on all cpus except
// PowerPC, but they are not optimized so disabled by default.
#if !defined(DISABLE_SLOW_TESTS) && !defined(__powerpc__)
#define LITTLE_ENDIAN_ONLY_TEST 1
#endif
#if !defined(DISABLE_SLOW_TESTS) || defined(__x86_64__) || defined(__i386__)
// SLOW TESTS are those that are unoptimized C code.
// FULL TESTS are optimized but test many variations of the same code.
#define ENABLE_FULL_TESTS
#endif

namespace libyuv {

// Alias to copy pixels as is
#define AR30ToAR30 ARGBCopy
#define ABGRToABGR ARGBCopy

// subsample amount uses a divide.
#define SUBSAMPLE(v, a) ((((v) + (a) - 1)) / (a))

#define ALIGNINT(V, ALIGN) (((V) + (ALIGN) - 1) / (ALIGN) * (ALIGN))

// Planar test

#define TESTPLANARTOPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,         \
                       SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC,             \
                       DST_SUBSAMP_X, DST_SUBSAMP_Y, W1280, N, NEG, OFF, DOY, \
                       SRC_DEPTH)                                             \
  TEST_F(LibYUVConvertTest, SRC_FMT_PLANAR##To##FMT_PLANAR##N) {              \
    static_assert(SRC_BPC == 1 || SRC_BPC == 2, "SRC BPC unsupported");       \
    static_assert(DST_BPC == 1 || DST_BPC == 2, "DST BPC unsupported");       \
    static_assert(SRC_SUBSAMP_X == 1 || SRC_SUBSAMP_X == 2,                   \
                  "SRC_SUBSAMP_X unsupported");                               \
    static_assert(SRC_SUBSAMP_Y == 1 || SRC_SUBSAMP_Y == 2,                   \
                  "SRC_SUBSAMP_Y unsupported");                               \
    static_assert(DST_SUBSAMP_X == 1 || DST_SUBSAMP_X == 2,                   \
                  "DST_SUBSAMP_X unsupported");                               \
    static_assert(DST_SUBSAMP_Y == 1 || DST_SUBSAMP_Y == 2,                   \
                  "DST_SUBSAMP_Y unsupported");                               \
    const int kWidth = W1280;                                                 \
    const int kHeight = benchmark_height_;                                    \
    const int kSrcHalfWidth = SUBSAMPLE(kWidth, SRC_SUBSAMP_X);               \
    const int kSrcHalfHeight = SUBSAMPLE(kHeight, SRC_SUBSAMP_Y);             \
    const int kDstHalfWidth = SUBSAMPLE(kWidth, DST_SUBSAMP_X);               \
    const int kDstHalfHeight = SUBSAMPLE(kHeight, DST_SUBSAMP_Y);             \
    align_buffer_page_end(src_y, kWidth * kHeight * SRC_BPC + OFF);           \
    align_buffer_page_end(src_u,                                              \
                          kSrcHalfWidth * kSrcHalfHeight * SRC_BPC + OFF);    \
    align_buffer_page_end(src_v,                                              \
                          kSrcHalfWidth * kSrcHalfHeight * SRC_BPC + OFF);    \
    align_buffer_page_end(dst_y_c, kWidth * kHeight * DST_BPC);               \
    align_buffer_page_end(dst_u_c, kDstHalfWidth * kDstHalfHeight * DST_BPC); \
    align_buffer_page_end(dst_v_c, kDstHalfWidth * kDstHalfHeight * DST_BPC); \
    align_buffer_page_end(dst_y_opt, kWidth * kHeight * DST_BPC);             \
    align_buffer_page_end(dst_u_opt,                                          \
                          kDstHalfWidth * kDstHalfHeight * DST_BPC);          \
    align_buffer_page_end(dst_v_opt,                                          \
                          kDstHalfWidth * kDstHalfHeight * DST_BPC);          \
    MemRandomize(src_y + OFF, kWidth * kHeight * SRC_BPC);                    \
    MemRandomize(src_u + OFF, kSrcHalfWidth * kSrcHalfHeight * SRC_BPC);      \
    MemRandomize(src_v + OFF, kSrcHalfWidth * kSrcHalfHeight * SRC_BPC);      \
    SRC_T* src_y_p = reinterpret_cast<SRC_T*>(src_y + OFF);                   \
    SRC_T* src_u_p = reinterpret_cast<SRC_T*>(src_u + OFF);                   \
    SRC_T* src_v_p = reinterpret_cast<SRC_T*>(src_v + OFF);                   \
    for (int i = 0; i < kWidth * kHeight; ++i) {                              \
      src_y_p[i] = src_y_p[i] & ((1 << SRC_DEPTH) - 1);                       \
    }                                                                         \
    for (int i = 0; i < kSrcHalfWidth * kSrcHalfHeight; ++i) {                \
      src_u_p[i] = src_u_p[i] & ((1 << SRC_DEPTH) - 1);                       \
      src_v_p[i] = src_v_p[i] & ((1 << SRC_DEPTH) - 1);                       \
    }                                                                         \
    memset(dst_y_c, 1, kWidth * kHeight * DST_BPC);                           \
    memset(dst_u_c, 2, kDstHalfWidth * kDstHalfHeight * DST_BPC);             \
    memset(dst_v_c, 3, kDstHalfWidth * kDstHalfHeight * DST_BPC);             \
    memset(dst_y_opt, 101, kWidth * kHeight * DST_BPC);                       \
    memset(dst_u_opt, 102, kDstHalfWidth * kDstHalfHeight * DST_BPC);         \
    memset(dst_v_opt, 103, kDstHalfWidth * kDstHalfHeight * DST_BPC);         \
    MaskCpuFlags(disable_cpu_flags_);                                         \
    SRC_FMT_PLANAR##To##FMT_PLANAR(                                           \
        src_y_p, kWidth, src_u_p, kSrcHalfWidth, src_v_p, kSrcHalfWidth,      \
        DOY ? reinterpret_cast<DST_T*>(dst_y_c) : NULL, kWidth,               \
        reinterpret_cast<DST_T*>(dst_u_c), kDstHalfWidth,                     \
        reinterpret_cast<DST_T*>(dst_v_c), kDstHalfWidth, kWidth,             \
        NEG kHeight);                                                         \
    MaskCpuFlags(benchmark_cpu_info_);                                        \
    for (int i = 0; i < benchmark_iterations_; ++i) {                         \
      SRC_FMT_PLANAR##To##FMT_PLANAR(                                         \
          src_y_p, kWidth, src_u_p, kSrcHalfWidth, src_v_p, kSrcHalfWidth,    \
          DOY ? reinterpret_cast<DST_T*>(dst_y_opt) : NULL, kWidth,           \
          reinterpret_cast<DST_T*>(dst_u_opt), kDstHalfWidth,                 \
          reinterpret_cast<DST_T*>(dst_v_opt), kDstHalfWidth, kWidth,         \
          NEG kHeight);                                                       \
    }                                                                         \
    if (DOY) {                                                                \
      for (int i = 0; i < kHeight * kWidth * DST_BPC; ++i) {                  \
        ASSERT_EQ(dst_y_c[i], dst_y_opt[i]);                                  \
      }                                                                       \
    }                                                                         \
    for (int i = 0; i < kDstHalfWidth * kDstHalfHeight * DST_BPC; ++i) {      \
      ASSERT_EQ(dst_u_c[i], dst_u_opt[i]);                                    \
      ASSERT_EQ(dst_v_c[i], dst_v_opt[i]);                                    \
    }                                                                         \
    free_aligned_buffer_page_end(dst_y_c);                                    \
    free_aligned_buffer_page_end(dst_u_c);                                    \
    free_aligned_buffer_page_end(dst_v_c);                                    \
    free_aligned_buffer_page_end(dst_y_opt);                                  \
    free_aligned_buffer_page_end(dst_u_opt);                                  \
    free_aligned_buffer_page_end(dst_v_opt);                                  \
    free_aligned_buffer_page_end(src_y);                                      \
    free_aligned_buffer_page_end(src_u);                                      \
    free_aligned_buffer_page_end(src_v);                                      \
  }

#if defined(ENABLE_FULL_TESTS)
#define TESTPLANARTOP(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,           \
                      SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC,               \
                      DST_SUBSAMP_X, DST_SUBSAMP_Y, SRC_DEPTH)                 \
  TESTPLANARTOPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y, \
                 FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,     \
                 benchmark_width_ + 1, _Any, +, 0, 1, SRC_DEPTH)               \
  TESTPLANARTOPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y, \
                 FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,     \
                 benchmark_width_, _Unaligned, +, 2, 1, SRC_DEPTH)             \
  TESTPLANARTOPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y, \
                 FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,     \
                 benchmark_width_, _Invert, -, 0, 1, SRC_DEPTH)                \
  TESTPLANARTOPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y, \
                 FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,     \
                 benchmark_width_, _Opt, +, 0, 1, SRC_DEPTH)                   \
  TESTPLANARTOPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y, \
                 FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,     \
                 benchmark_width_, _NullY, +, 0, 0, SRC_DEPTH)
#else
#define TESTPLANARTOP(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,           \
                      SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC,               \
                      DST_SUBSAMP_X, DST_SUBSAMP_Y, SRC_DEPTH)                 \
  TESTPLANARTOPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y, \
                 FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,     \
                 benchmark_width_, _NullY, +, 0, 0, SRC_DEPTH)                 \
  TESTPLANARTOPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y, \
                 FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,     \
                 benchmark_width_, _Opt, +, 0, 1, SRC_DEPTH)
#endif

TESTPLANARTOP(I420, uint8_t, 1, 2, 2, I420, uint8_t, 1, 2, 2, 8)
TESTPLANARTOP(I422, uint8_t, 1, 2, 1, I420, uint8_t, 1, 2, 2, 8)
TESTPLANARTOP(I444, uint8_t, 1, 1, 1, I422, uint8_t, 1, 2, 1, 8)
TESTPLANARTOP(I444, uint8_t, 1, 1, 1, I420, uint8_t, 1, 2, 2, 8)
TESTPLANARTOP(J422, uint8_t, 1, 2, 1, J420, uint8_t, 1, 2, 2, 8)
TESTPLANARTOP(J444, uint8_t, 1, 1, 1, J422, uint8_t, 1, 2, 1, 8)
TESTPLANARTOP(J444, uint8_t, 1, 1, 1, J420, uint8_t, 1, 2, 2, 8)
TESTPLANARTOP(H422, uint8_t, 1, 2, 1, H420, uint8_t, 1, 2, 2, 8)
TESTPLANARTOP(H444, uint8_t, 1, 1, 1, H422, uint8_t, 1, 2, 1, 8)
TESTPLANARTOP(H444, uint8_t, 1, 1, 1, H420, uint8_t, 1, 2, 2, 8)
TESTPLANARTOP(I420, uint8_t, 1, 2, 2, I422, uint8_t, 1, 2, 1, 8)
TESTPLANARTOP(I420, uint8_t, 1, 2, 2, I444, uint8_t, 1, 1, 1, 8)
TESTPLANARTOP(I420, uint8_t, 1, 2, 2, I420Mirror, uint8_t, 1, 2, 2, 8)
TESTPLANARTOP(I422, uint8_t, 1, 2, 1, I422, uint8_t, 1, 2, 1, 8)
TESTPLANARTOP(I422, uint8_t, 1, 2, 1, I444, uint8_t, 1, 1, 1, 8)
TESTPLANARTOP(I444, uint8_t, 1, 1, 1, I444, uint8_t, 1, 1, 1, 8)
TESTPLANARTOP(I010, uint16_t, 2, 2, 2, I010, uint16_t, 2, 2, 2, 10)
TESTPLANARTOP(I420, uint8_t, 1, 2, 2, I010, uint16_t, 2, 2, 2, 8)
TESTPLANARTOP(I420, uint8_t, 1, 2, 2, I012, uint16_t, 2, 2, 2, 8)
TESTPLANARTOP(H010, uint16_t, 2, 2, 2, H010, uint16_t, 2, 2, 2, 10)
TESTPLANARTOP(H010, uint16_t, 2, 2, 2, H420, uint8_t, 1, 2, 2, 10)
TESTPLANARTOP(H420, uint8_t, 1, 2, 2, H010, uint16_t, 2, 2, 2, 8)
TESTPLANARTOP(H420, uint8_t, 1, 2, 2, H012, uint16_t, 2, 2, 2, 8)
TESTPLANARTOP(J420, uint8_t, 1, 2, 2, I420, uint8_t, 1, 2, 2, 8)
TESTPLANARTOP(I010, uint16_t, 2, 2, 2, I410, uint16_t, 2, 1, 1, 10)
TESTPLANARTOP(I210, uint16_t, 2, 2, 1, I410, uint16_t, 2, 1, 1, 10)
TESTPLANARTOP(I012, uint16_t, 2, 2, 2, I412, uint16_t, 2, 1, 1, 12)
TESTPLANARTOP(I212, uint16_t, 2, 2, 1, I412, uint16_t, 2, 1, 1, 12)
TESTPLANARTOP(I410, uint16_t, 2, 1, 1, I210, uint16_t, 2, 2, 1, 10)
TESTPLANARTOP(I410, uint16_t, 2, 1, 1, I010, uint16_t, 2, 2, 2, 10)
TESTPLANARTOP(I210, uint16_t, 2, 2, 1, I010, uint16_t, 2, 2, 2, 10)
TESTPLANARTOP(I412, uint16_t, 2, 1, 1, I212, uint16_t, 2, 2, 1, 12)
TESTPLANARTOP(I412, uint16_t, 2, 1, 1, I012, uint16_t, 2, 2, 2, 12)
TESTPLANARTOP(I212, uint16_t, 2, 2, 1, I012, uint16_t, 2, 2, 2, 12)
TESTPLANARTOP(H410, uint16_t, 2, 1, 1, H210, uint16_t, 2, 2, 1, 10)
TESTPLANARTOP(H410, uint16_t, 2, 1, 1, H010, uint16_t, 2, 2, 2, 10)
TESTPLANARTOP(H210, uint16_t, 2, 2, 1, H010, uint16_t, 2, 2, 2, 10)
TESTPLANARTOP(H412, uint16_t, 2, 1, 1, H212, uint16_t, 2, 2, 1, 12)
TESTPLANARTOP(H412, uint16_t, 2, 1, 1, H012, uint16_t, 2, 2, 2, 12)
TESTPLANARTOP(H212, uint16_t, 2, 2, 1, H012, uint16_t, 2, 2, 2, 12)
TESTPLANARTOP(I010, uint16_t, 2, 2, 2, I420, uint8_t, 1, 2, 2, 10)
TESTPLANARTOP(I210, uint16_t, 2, 2, 1, I420, uint8_t, 1, 2, 2, 10)
TESTPLANARTOP(I210, uint16_t, 2, 2, 1, I422, uint8_t, 1, 2, 1, 10)
TESTPLANARTOP(I410, uint16_t, 2, 1, 1, I420, uint8_t, 1, 2, 2, 10)
TESTPLANARTOP(I410, uint16_t, 2, 1, 1, I444, uint8_t, 1, 1, 1, 10)
TESTPLANARTOP(I012, uint16_t, 2, 2, 2, I420, uint8_t, 1, 2, 2, 12)
TESTPLANARTOP(I212, uint16_t, 2, 2, 1, I420, uint8_t, 1, 2, 2, 12)
TESTPLANARTOP(I212, uint16_t, 2, 2, 1, I422, uint8_t, 1, 2, 1, 12)
TESTPLANARTOP(I412, uint16_t, 2, 1, 1, I420, uint8_t, 1, 2, 2, 12)
TESTPLANARTOP(I412, uint16_t, 2, 1, 1, I444, uint8_t, 1, 1, 1, 12)

// Test Android 420 to I420
#define TESTAPLANARTOPI(SRC_FMT_PLANAR, PIXEL_STRIDE, SRC_SUBSAMP_X,          \
                        SRC_SUBSAMP_Y, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
                        W1280, N, NEG, OFF, PN, OFF_U, OFF_V)                 \
  TEST_F(LibYUVConvertTest, SRC_FMT_PLANAR##To##FMT_PLANAR##To##PN##N) {      \
    const int kWidth = W1280;                                                 \
    const int kHeight = benchmark_height_;                                    \
    const int kSizeUV =                                                       \
        SUBSAMPLE(kWidth, SRC_SUBSAMP_X) * SUBSAMPLE(kHeight, SRC_SUBSAMP_Y); \
    align_buffer_page_end(src_y, kWidth * kHeight + OFF);                     \
    align_buffer_page_end(src_uv,                                             \
                          kSizeUV * ((PIXEL_STRIDE == 3) ? 3 : 2) + OFF);     \
    align_buffer_page_end(dst_y_c, kWidth * kHeight);                         \
    align_buffer_page_end(dst_u_c, SUBSAMPLE(kWidth, SUBSAMP_X) *             \
                                       SUBSAMPLE(kHeight, SUBSAMP_Y));        \
    align_buffer_page_end(dst_v_c, SUBSAMPLE(kWidth, SUBSAMP_X) *             \
                                       SUBSAMPLE(kHeight, SUBSAMP_Y));        \
    align_buffer_page_end(dst_y_opt, kWidth * kHeight);                       \
    align_buffer_page_end(dst_u_opt, SUBSAMPLE(kWidth, SUBSAMP_X) *           \
                                         SUBSAMPLE(kHeight, SUBSAMP_Y));      \
    align_buffer_page_end(dst_v_opt, SUBSAMPLE(kWidth, SUBSAMP_X) *           \
                                         SUBSAMPLE(kHeight, SUBSAMP_Y));      \
    uint8_t* src_u = src_uv + OFF_U;                                          \
    uint8_t* src_v = src_uv + (PIXEL_STRIDE == 1 ? kSizeUV : OFF_V);          \
    int src_stride_uv = SUBSAMPLE(kWidth, SUBSAMP_X) * PIXEL_STRIDE;          \
    for (int i = 0; i < kHeight; ++i)                                         \
      for (int j = 0; j < kWidth; ++j)                                        \
        src_y[i * kWidth + j + OFF] = (fastrand() & 0xff);                    \
    for (int i = 0; i < SUBSAMPLE(kHeight, SRC_SUBSAMP_Y); ++i) {             \
      for (int j = 0; j < SUBSAMPLE(kWidth, SRC_SUBSAMP_X); ++j) {            \
        src_u[(i * src_stride_uv) + j * PIXEL_STRIDE + OFF] =                 \
            (fastrand() & 0xff);                                              \
        src_v[(i * src_stride_uv) + j * PIXEL_STRIDE + OFF] =                 \
            (fastrand() & 0xff);                                              \
      }                                                                       \
    }                                                                         \
    memset(dst_y_c, 1, kWidth * kHeight);                                     \
    memset(dst_u_c, 2,                                                        \
           SUBSAMPLE(kWidth, SUBSAMP_X) * SUBSAMPLE(kHeight, SUBSAMP_Y));     \
    memset(dst_v_c, 3,                                                        \
           SUBSAMPLE(kWidth, SUBSAMP_X) * SUBSAMPLE(kHeight, SUBSAMP_Y));     \
    memset(dst_y_opt, 101, kWidth * kHeight);                                 \
    memset(dst_u_opt, 102,                                                    \
           SUBSAMPLE(kWidth, SUBSAMP_X) * SUBSAMPLE(kHeight, SUBSAMP_Y));     \
    memset(dst_v_opt, 103,                                                    \
           SUBSAMPLE(kWidth, SUBSAMP_X) * SUBSAMPLE(kHeight, SUBSAMP_Y));     \
    MaskCpuFlags(disable_cpu_flags_);                                         \
    SRC_FMT_PLANAR##To##FMT_PLANAR(                                           \
        src_y + OFF, kWidth, src_u + OFF, SUBSAMPLE(kWidth, SRC_SUBSAMP_X),   \
        src_v + OFF, SUBSAMPLE(kWidth, SRC_SUBSAMP_X), PIXEL_STRIDE, dst_y_c, \
        kWidth, dst_u_c, SUBSAMPLE(kWidth, SUBSAMP_X), dst_v_c,               \
        SUBSAMPLE(kWidth, SUBSAMP_X), kWidth, NEG kHeight);                   \
    MaskCpuFlags(benchmark_cpu_info_);                                        \
    for (int i = 0; i < benchmark_iterations_; ++i) {                         \
      SRC_FMT_PLANAR##To##FMT_PLANAR(                                         \
          src_y + OFF, kWidth, src_u + OFF, SUBSAMPLE(kWidth, SRC_SUBSAMP_X), \
          src_v + OFF, SUBSAMPLE(kWidth, SRC_SUBSAMP_X), PIXEL_STRIDE,        \
          dst_y_opt, kWidth, dst_u_opt, SUBSAMPLE(kWidth, SUBSAMP_X),         \
          dst_v_opt, SUBSAMPLE(kWidth, SUBSAMP_X), kWidth, NEG kHeight);      \
    }                                                                         \
    for (int i = 0; i < kHeight; ++i) {                                       \
      for (int j = 0; j < kWidth; ++j) {                                      \
        ASSERT_EQ(dst_y_c[i * kWidth + j], dst_y_opt[i * kWidth + j]);        \
      }                                                                       \
    }                                                                         \
    for (int i = 0; i < SUBSAMPLE(kHeight, SUBSAMP_Y); ++i) {                 \
      for (int j = 0; j < SUBSAMPLE(kWidth, SUBSAMP_X); ++j) {                \
        ASSERT_EQ(dst_u_c[i * SUBSAMPLE(kWidth, SUBSAMP_X) + j],              \
                  dst_u_opt[i * SUBSAMPLE(kWidth, SUBSAMP_X) + j]);           \
      }                                                                       \
    }                                                                         \
    for (int i = 0; i < SUBSAMPLE(kHeight, SUBSAMP_Y); ++i) {                 \
      for (int j = 0; j < SUBSAMPLE(kWidth, SUBSAMP_X); ++j) {                \
        ASSERT_EQ(dst_v_c[i * SUBSAMPLE(kWidth, SUBSAMP_X) + j],              \
                  dst_v_opt[i * SUBSAMPLE(kWidth, SUBSAMP_X) + j]);           \
      }                                                                       \
    }                                                                         \
    free_aligned_buffer_page_end(dst_y_c);                                    \
    free_aligned_buffer_page_end(dst_u_c);                                    \
    free_aligned_buffer_page_end(dst_v_c);                                    \
    free_aligned_buffer_page_end(dst_y_opt);                                  \
    free_aligned_buffer_page_end(dst_u_opt);                                  \
    free_aligned_buffer_page_end(dst_v_opt);                                  \
    free_aligned_buffer_page_end(src_y);                                      \
    free_aligned_buffer_page_end(src_uv);                                     \
  }

#if defined(ENABLE_FULL_TESTS)
#define TESTAPLANARTOP(SRC_FMT_PLANAR, PN, PIXEL_STRIDE, OFF_U, OFF_V,         \
                       SRC_SUBSAMP_X, SRC_SUBSAMP_Y, FMT_PLANAR, SUBSAMP_X,    \
                       SUBSAMP_Y)                                              \
  TESTAPLANARTOPI(SRC_FMT_PLANAR, PIXEL_STRIDE, SRC_SUBSAMP_X, SRC_SUBSAMP_Y,  \
                  FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y, benchmark_width_ + 1,      \
                  _Any, +, 0, PN, OFF_U, OFF_V)                                \
  TESTAPLANARTOPI(SRC_FMT_PLANAR, PIXEL_STRIDE, SRC_SUBSAMP_X, SRC_SUBSAMP_Y,  \
                  FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y, benchmark_width_,          \
                  _Unaligned, +, 2, PN, OFF_U, OFF_V)                          \
  TESTAPLANARTOPI(SRC_FMT_PLANAR, PIXEL_STRIDE, SRC_SUBSAMP_X, SRC_SUBSAMP_Y,  \
                  FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y, benchmark_width_, _Invert, \
                  -, 0, PN, OFF_U, OFF_V)                                      \
  TESTAPLANARTOPI(SRC_FMT_PLANAR, PIXEL_STRIDE, SRC_SUBSAMP_X, SRC_SUBSAMP_Y,  \
                  FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y, benchmark_width_, _Opt, +, \
                  0, PN, OFF_U, OFF_V)
#else
#define TESTAPLANARTOP(SRC_FMT_PLANAR, PN, PIXEL_STRIDE, OFF_U, OFF_V,         \
                       SRC_SUBSAMP_X, SRC_SUBSAMP_Y, FMT_PLANAR, SUBSAMP_X,    \
                       SUBSAMP_Y)                                              \
  TESTAPLANARTOPI(SRC_FMT_PLANAR, PIXEL_STRIDE, SRC_SUBSAMP_X, SRC_SUBSAMP_Y,  \
                  FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y, benchmark_width_, _Opt, +, \
                  0, PN, OFF_U, OFF_V)
#endif

TESTAPLANARTOP(Android420, I420, 1, 0, 0, 2, 2, I420, 2, 2)
TESTAPLANARTOP(Android420, NV12, 2, 0, 1, 2, 2, I420, 2, 2)
TESTAPLANARTOP(Android420, NV21, 2, 1, 0, 2, 2, I420, 2, 2)
#undef TESTAPLANARTOP
#undef TESTAPLANARTOPI

// wrapper to keep API the same
static int I400ToNV21(const uint8_t* src_y,
                      int src_stride_y,
                      const uint8_t* /* src_u */,
                      int /* src_stride_u */,
                      const uint8_t* /* src_v */,
                      int /* src_stride_v */,
                      uint8_t* dst_y,
                      int dst_stride_y,
                      uint8_t* dst_vu,
                      int dst_stride_vu,
                      int width,
                      int height) {
  return I400ToNV21(src_y, src_stride_y, dst_y, dst_stride_y, dst_vu,
                    dst_stride_vu, width, height);
}

#define TESTPLANARTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,        \
                        SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC,            \
                        DST_SUBSAMP_X, DST_SUBSAMP_Y, W1280, N, NEG, OFF,     \
                        SRC_DEPTH)                                            \
  TEST_F(LibYUVConvertTest, SRC_FMT_PLANAR##To##FMT_PLANAR##N) {              \
    static_assert(SRC_BPC == 1 || SRC_BPC == 2, "SRC BPC unsupported");       \
    static_assert(DST_BPC == 1 || DST_BPC == 2, "DST BPC unsupported");       \
    static_assert(SRC_SUBSAMP_X == 1 || SRC_SUBSAMP_X == 2,                   \
                  "SRC_SUBSAMP_X unsupported");                               \
    static_assert(SRC_SUBSAMP_Y == 1 || SRC_SUBSAMP_Y == 2,                   \
                  "SRC_SUBSAMP_Y unsupported");                               \
    static_assert(DST_SUBSAMP_X == 1 || DST_SUBSAMP_X == 2,                   \
                  "DST_SUBSAMP_X unsupported");                               \
    static_assert(DST_SUBSAMP_Y == 1 || DST_SUBSAMP_Y == 2,                   \
                  "DST_SUBSAMP_Y unsupported");                               \
    const int kWidth = W1280;                                                 \
    const int kHeight = benchmark_height_;                                    \
    const int kSrcHalfWidth = SUBSAMPLE(kWidth, SRC_SUBSAMP_X);               \
    const int kSrcHalfHeight = SUBSAMPLE(kHeight, SRC_SUBSAMP_Y);             \
    const int kDstHalfWidth = SUBSAMPLE(kWidth, DST_SUBSAMP_X);               \
    const int kDstHalfHeight = SUBSAMPLE(kHeight, DST_SUBSAMP_Y);             \
    align_buffer_page_end(src_y, kWidth * kHeight * SRC_BPC + OFF);           \
    align_buffer_page_end(src_u,                                              \
                          kSrcHalfWidth * kSrcHalfHeight * SRC_BPC + OFF);    \
    align_buffer_page_end(src_v,                                              \
                          kSrcHalfWidth * kSrcHalfHeight * SRC_BPC + OFF);    \
    align_buffer_page_end(dst_y_c, kWidth * kHeight * DST_BPC);               \
    align_buffer_page_end(dst_uv_c,                                           \
                          kDstHalfWidth * kDstHalfHeight * DST_BPC * 2);      \
    align_buffer_page_end(dst_y_opt, kWidth * kHeight * DST_BPC);             \
    align_buffer_page_end(dst_uv_opt,                                         \
                          kDstHalfWidth * kDstHalfHeight * DST_BPC * 2);      \
    MemRandomize(src_y + OFF, kWidth * kHeight * SRC_BPC);                    \
    MemRandomize(src_u + OFF, kSrcHalfWidth * kSrcHalfHeight * SRC_BPC);      \
    MemRandomize(src_v + OFF, kSrcHalfWidth * kSrcHalfHeight * SRC_BPC);      \
    SRC_T* src_y_p = reinterpret_cast<SRC_T*>(src_y + OFF);                   \
    SRC_T* src_u_p = reinterpret_cast<SRC_T*>(src_u + OFF);                   \
    SRC_T* src_v_p = reinterpret_cast<SRC_T*>(src_v + OFF);                   \
    for (int i = 0; i < kWidth * kHeight; ++i) {                              \
      src_y_p[i] = src_y_p[i] & ((1 << SRC_DEPTH) - 1);                       \
    }                                                                         \
    for (int i = 0; i < kSrcHalfWidth * kSrcHalfHeight; ++i) {                \
      src_u_p[i] = src_u_p[i] & ((1 << SRC_DEPTH) - 1);                       \
      src_v_p[i] = src_v_p[i] & ((1 << SRC_DEPTH) - 1);                       \
    }                                                                         \
    memset(dst_y_c, 1, kWidth * kHeight * DST_BPC);                           \
    memset(dst_uv_c, 2, kDstHalfWidth * kDstHalfHeight * DST_BPC * 2);        \
    memset(dst_y_opt, 101, kWidth * kHeight * DST_BPC);                       \
    memset(dst_uv_opt, 102, kDstHalfWidth * kDstHalfHeight * DST_BPC * 2);    \
    MaskCpuFlags(disable_cpu_flags_);                                         \
    SRC_FMT_PLANAR##To##FMT_PLANAR(src_y_p, kWidth, src_u_p, kSrcHalfWidth,   \
                                   src_v_p, kSrcHalfWidth,                    \
                                   reinterpret_cast<DST_T*>(dst_y_c), kWidth, \
                                   reinterpret_cast<DST_T*>(dst_uv_c),        \
                                   kDstHalfWidth * 2, kWidth, NEG kHeight);   \
    MaskCpuFlags(benchmark_cpu_info_);                                        \
    for (int i = 0; i < benchmark_iterations_; ++i) {                         \
      SRC_FMT_PLANAR##To##FMT_PLANAR(                                         \
          src_y_p, kWidth, src_u_p, kSrcHalfWidth, src_v_p, kSrcHalfWidth,    \
          reinterpret_cast<DST_T*>(dst_y_opt), kWidth,                        \
          reinterpret_cast<DST_T*>(dst_uv_opt), kDstHalfWidth * 2, kWidth,    \
          NEG kHeight);                                                       \
    }                                                                         \
    for (int i = 0; i < kHeight * kWidth * DST_BPC; ++i) {                    \
      ASSERT_EQ(dst_y_c[i], dst_y_opt[i]);                                    \
    }                                                                         \
    for (int i = 0; i < kDstHalfWidth * kDstHalfHeight * DST_BPC * 2; ++i) {  \
      ASSERT_EQ(dst_uv_c[i], dst_uv_opt[i]);                                  \
    }                                                                         \
    free_aligned_buffer_page_end(dst_y_c);                                    \
    free_aligned_buffer_page_end(dst_uv_c);                                   \
    free_aligned_buffer_page_end(dst_y_opt);                                  \
    free_aligned_buffer_page_end(dst_uv_opt);                                 \
    free_aligned_buffer_page_end(src_y);                                      \
    free_aligned_buffer_page_end(src_u);                                      \
    free_aligned_buffer_page_end(src_v);                                      \
  }

#if defined(ENABLE_FULL_TESTS)
#define TESTPLANARTOBP(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,         \
                       SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC,             \
                       DST_SUBSAMP_X, DST_SUBSAMP_Y, SRC_DEPTH)               \
  TESTPLANARTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,              \
                  SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X,   \
                  DST_SUBSAMP_Y, benchmark_width_ + 1, _Any, +, 0, SRC_DEPTH) \
  TESTPLANARTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,              \
                  SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X,   \
                  DST_SUBSAMP_Y, benchmark_width_, _Unaligned, +, 2,          \
                  SRC_DEPTH)                                                  \
  TESTPLANARTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,              \
                  SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X,   \
                  DST_SUBSAMP_Y, benchmark_width_, _Invert, -, 0, SRC_DEPTH)  \
  TESTPLANARTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,              \
                  SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X,   \
                  DST_SUBSAMP_Y, benchmark_width_, _Opt, +, 0, SRC_DEPTH)
#else
#define TESTPLANARTOBP(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,       \
                       SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC,           \
                       DST_SUBSAMP_X, DST_SUBSAMP_Y, SRC_DEPTH)             \
  TESTPLANARTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,            \
                  SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, \
                  DST_SUBSAMP_Y, benchmark_width_, _Opt, +, 0, SRC_DEPTH)
#endif

TESTPLANARTOBP(I420, uint8_t, 1, 2, 2, NV12, uint8_t, 1, 2, 2, 8)
TESTPLANARTOBP(I420, uint8_t, 1, 2, 2, NV21, uint8_t, 1, 2, 2, 8)
TESTPLANARTOBP(I422, uint8_t, 1, 2, 1, NV12, uint8_t, 1, 2, 2, 8)
TESTPLANARTOBP(I422, uint8_t, 1, 2, 1, NV21, uint8_t, 1, 2, 2, 8)
TESTPLANARTOBP(I444, uint8_t, 1, 1, 1, NV12, uint8_t, 1, 2, 2, 8)
TESTPLANARTOBP(I444, uint8_t, 1, 1, 1, NV21, uint8_t, 1, 2, 2, 8)
TESTPLANARTOBP(I400, uint8_t, 1, 2, 2, NV21, uint8_t, 1, 2, 2, 8)
TESTPLANARTOBP(I010, uint16_t, 2, 2, 2, NV12, uint8_t, 1, 2, 2, 8)
TESTPLANARTOBP(I010, uint16_t, 2, 2, 2, P010, uint16_t, 2, 2, 2, 10)
TESTPLANARTOBP(I210, uint16_t, 2, 2, 1, P210, uint16_t, 2, 2, 1, 10)
TESTPLANARTOBP(I012, uint16_t, 2, 2, 2, P012, uint16_t, 2, 2, 2, 12)
TESTPLANARTOBP(I212, uint16_t, 2, 2, 1, P212, uint16_t, 2, 2, 1, 12)
TESTPLANARTOBP(I420, uint8_t, 1, 2, 2, P010, uint16_t, 2, 2, 2, 8)
TESTPLANARTOBP(I422, uint8_t, 1, 2, 1, P210, uint16_t, 2, 2, 1, 8)
TESTPLANARTOBP(I444, uint8_t, 1, 1, 1, P410, uint16_t, 2, 1, 1, 8)
TESTPLANARTOBP(I420, uint8_t, 1, 2, 2, P210, uint16_t, 2, 2, 1, 8)
TESTPLANARTOBP(I420, uint8_t, 1, 2, 2, P410, uint16_t, 2, 1, 1, 8)
TESTPLANARTOBP(I410, uint16_t, 2, 1, 1, P410, uint16_t, 2, 1, 1, 10)
TESTPLANARTOBP(I412, uint16_t, 2, 1, 1, P412, uint16_t, 2, 1, 1, 12)

#define TESTCONVERTFROMI420I(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y, W1280, N,   \
                             NEG)                                              \
  TEST_F(LibYUVConvertTest, ConvertFromI420_##FMT##N) {                        \
    const int kWidth = W1280;                                                  \
    const int kHeight = benchmark_height_;                                     \
    const int kHalfWidth = SUBSAMPLE(kWidth, 2);                               \
    const int kHalfHeight = SUBSAMPLE(kHeight, 2);                             \
    const int kUvStride = (SUBSAMP_X == 1) ? kWidth * 2 : ((kWidth + 1) & ~1); \
    const int kUvHeight = SUBSAMPLE(kHeight, SUBSAMP_Y);                       \
    const int kSamplePixels = kWidth * kHeight + kUvStride * kUvHeight;        \
    align_buffer_page_end(src_y, kWidth * kHeight);                            \
    align_buffer_page_end(src_u, kHalfWidth * kHalfHeight);                    \
    align_buffer_page_end(src_v, kHalfWidth * kHalfHeight);                    \
    align_buffer_page_end(dst, kSamplePixels * BPC);                           \
    align_buffer_page_end(ref, kSamplePixels * BPC);                           \
    MemRandomize(src_y, kWidth * kHeight);                                     \
    MemRandomize(src_u, kHalfWidth * kHalfHeight);                             \
    MemRandomize(src_v, kHalfWidth * kHalfHeight);                             \
    memset(dst, 0, kSamplePixels * BPC);                                       \
    memset(ref, 1, kSamplePixels * BPC);                                       \
    TYPE* dst_p = reinterpret_cast<TYPE*>(dst);                                \
    TYPE* ref_p = reinterpret_cast<TYPE*>(ref);                                \
    EXPECT_EQ(0,                                                               \
              I420To##FMT(src_y, kWidth, src_u, kHalfWidth, src_v, kHalfWidth, \
                          ref_p, kWidth, ref_p + kWidth * kHeight, kUvStride,  \
                          kWidth, NEG kHeight));                               \
    EXPECT_EQ(0, ConvertFromI420(src_y, kWidth, src_u, kHalfWidth, src_v,      \
                                 kHalfWidth, dst, 0, kWidth, NEG kHeight,      \
                                 FOURCC_##FMT));                               \
    for (int i = 0; i < kSamplePixels; ++i) {                                  \
      ASSERT_EQ(dst_p[i], ref_p[i]);                                           \
    }                                                                          \
    if (BPC == 2) {                                                            \
      EXPECT_EQ(-1, ConvertFromI420(src_y, kWidth, src_u, kHalfWidth, src_v,   \
                                    kHalfWidth, dst, 1, kWidth, kHeight,       \
                                    FOURCC_##FMT));                            \
    }                                                                          \
    free_aligned_buffer_page_end(src_y);                                       \
    free_aligned_buffer_page_end(src_u);                                       \
    free_aligned_buffer_page_end(src_v);                                       \
    free_aligned_buffer_page_end(dst);                                         \
    free_aligned_buffer_page_end(ref);                                         \
  }

#define TESTCONVERTTOI420I(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y, W1280, N,     \
                           NEG)                                                \
  TEST_F(LibYUVConvertTest, ConvertToI420_##FMT##N) {                          \
    const int kWidth = W1280;                                                  \
    const int kHeight = benchmark_height_;                                     \
    const int kHalfWidth = SUBSAMPLE(kWidth, 2);                               \
    const int kHalfHeight = SUBSAMPLE(kHeight, 2);                             \
    const int kUvStride = (SUBSAMP_X == 1) ? kWidth * 2 : ((kWidth + 1) & ~1); \
    const int kUvHeight = SUBSAMPLE(kHeight, SUBSAMP_Y);                       \
    const int kYPixels = kWidth * kHeight;                                     \
    const int kUvPixels = kUvStride * kUvHeight;                               \
    align_buffer_page_end(src, (kYPixels + kUvPixels) * BPC);                  \
    align_buffer_page_end(dst_y, kWidth * kHeight);                            \
    align_buffer_page_end(dst_u, kHalfWidth * kHalfHeight);                    \
    align_buffer_page_end(dst_v, kHalfWidth * kHalfHeight);                    \
    align_buffer_page_end(ref_y, kWidth * kHeight);                            \
    align_buffer_page_end(ref_u, kHalfWidth * kHalfHeight);                    \
    align_buffer_page_end(ref_v, kHalfWidth * kHalfHeight);                    \
    TYPE* src_p = reinterpret_cast<TYPE*>(src);                                \
    MemRandomize(src, (kYPixels + kUvPixels) * BPC);                           \
    if (BPC == 2) {                                                            \
      for (int i = 0; i < kYPixels + kUvPixels; ++i) {                         \
        src_p[i] = static_cast<TYPE>(src_p[i] & 0xffc0);                       \
      }                                                                        \
    }                                                                          \
    memset(dst_y, 1, kWidth * kHeight);                                        \
    memset(dst_u, 2, kHalfWidth * kHalfHeight);                                \
    memset(dst_v, 3, kHalfWidth * kHalfHeight);                                \
    memset(ref_y, 4, kWidth * kHeight);                                        \
    memset(ref_u, 5, kHalfWidth * kHalfHeight);                                \
    memset(ref_v, 6, kHalfWidth * kHalfHeight);                                \
    EXPECT_EQ(0, FMT##ToI420(src_p, kWidth, src_p + kYPixels, kUvStride,       \
                             ref_y, kWidth, ref_u, kHalfWidth, ref_v,          \
                             kHalfWidth, kWidth, NEG kHeight));                \
    EXPECT_EQ(0, ConvertToI420(src, 0, dst_y, kWidth, dst_u, kHalfWidth,       \
                               dst_v, kHalfWidth, 0, 0, kWidth, NEG kHeight,   \
                               kWidth, kHeight, kRotate0, FOURCC_##FMT));      \
    for (int i = 0; i < kWidth * kHeight; ++i) {                               \
      ASSERT_EQ(dst_y[i], ref_y[i]);                                           \
    }                                                                          \
    for (int i = 0; i < kHalfWidth * kHalfHeight; ++i) {                       \
      ASSERT_EQ(dst_u[i], ref_u[i]);                                           \
      ASSERT_EQ(dst_v[i], ref_v[i]);                                           \
    }                                                                          \
    free_aligned_buffer_page_end(src);                                         \
    free_aligned_buffer_page_end(dst_y);                                       \
    free_aligned_buffer_page_end(dst_u);                                       \
    free_aligned_buffer_page_end(dst_v);                                       \
    free_aligned_buffer_page_end(ref_y);                                       \
    free_aligned_buffer_page_end(ref_u);                                       \
    free_aligned_buffer_page_end(ref_v);                                       \
  }

#if defined(ENABLE_FULL_TESTS)
#define TESTCONVERTFROMI420(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y)              \
  TESTCONVERTFROMI420I(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y,                   \
                       benchmark_width_ + 1, _Any, +)                          \
  TESTCONVERTFROMI420I(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y, benchmark_width_, \
                       _Invert, -)                                             \
  TESTCONVERTFROMI420I(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y, benchmark_width_, \
                       _Opt, +)
#define TESTCONVERTTOI420(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y)              \
  TESTCONVERTTOI420I(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y,                   \
                     benchmark_width_ + 1, _Any, +)                          \
  TESTCONVERTTOI420I(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y, benchmark_width_, \
                     _Invert, -)                                             \
  TESTCONVERTTOI420I(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y, benchmark_width_, \
                     _Opt, +)
#else
#define TESTCONVERTFROMI420(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y)              \
  TESTCONVERTFROMI420I(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y, benchmark_width_, \
                       _Opt, +)
#define TESTCONVERTTOI420(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y)              \
  TESTCONVERTTOI420I(FMT, TYPE, BPC, SUBSAMP_X, SUBSAMP_Y, benchmark_width_, \
                     _Opt, +)
#endif

TESTCONVERTFROMI420(P010, uint16_t, 2, 2, 2)
TESTCONVERTFROMI420(P210, uint16_t, 2, 2, 1)
TESTCONVERTFROMI420(P410, uint16_t, 2, 1, 1)
TESTCONVERTTOI420(P010, uint16_t, 2, 2, 2)
TESTCONVERTTOI420(P210, uint16_t, 2, 2, 1)
TESTCONVERTTOI420(P410, uint16_t, 2, 1, 1)
TESTCONVERTTOI420(NV16, uint8_t, 1, 2, 1)
TESTCONVERTTOI420(NV24, uint8_t, 1, 1, 1)

#define TESTCONVERTTOI420SMOKE(FMT, BPC, SUBSAMP_X, SUBSAMP_Y)                 \
  TEST_F(LibYUVConvertTest, ConvertToI420_##FMT) {                             \
    const int kWidth = 64;                                                     \
    const int kHeight = 48;                                                    \
    const int kUvStride = (SUBSAMP_X == 1) ? kWidth * 2 : ((kWidth + 1) & ~1); \
    const int kUvHeight = SUBSAMPLE(kHeight, SUBSAMP_Y);                       \
    const int kSampleSize = (kWidth * kHeight + kUvStride * kUvHeight) * BPC;  \
    align_buffer_page_end(src, kSampleSize);                                   \
    align_buffer_page_end(dst_y, kWidth * kHeight);                            \
    align_buffer_page_end(dst_u, (kWidth / 2) * (kHeight / 2));                \
    align_buffer_page_end(dst_v, (kWidth / 2) * (kHeight / 2));                \
    MemRandomize(src, kSampleSize);                                            \
    memset(dst_y, 0, kWidth * kHeight);                                        \
    memset(dst_u, 0, (kWidth / 2) * (kHeight / 2));                            \
    memset(dst_v, 0, (kWidth / 2) * (kHeight / 2));                            \
    EXPECT_EQ(                                                                 \
        0, ConvertToI420(src, kSampleSize, dst_y, kWidth, dst_u, kWidth / 2,   \
                         dst_v, kWidth / 2, 0, 0, kWidth, kHeight, kWidth,     \
                         kHeight, kRotate0, FOURCC_##FMT));                    \
    free_aligned_buffer_page_end(src);                                         \
    free_aligned_buffer_page_end(dst_y);                                       \
    free_aligned_buffer_page_end(dst_u);                                       \
    free_aligned_buffer_page_end(dst_v);                                       \
  }

#define TESTCONVERTFROMI420SMOKE(FMT, BPC, SUBSAMP_X, SUBSAMP_Y)               \
  TEST_F(LibYUVConvertTest, ConvertFromI420_##FMT) {                           \
    const int kWidth = 64;                                                     \
    const int kHeight = 48;                                                    \
    const int kUvStride = (SUBSAMP_X == 1) ? kWidth * 2 : ((kWidth + 1) & ~1); \
    const int kUvHeight = SUBSAMPLE(kHeight, SUBSAMP_Y);                       \
    const int kDstSize = (kWidth * kHeight + kUvStride * kUvHeight) * BPC;     \
    align_buffer_page_end(src_y, kWidth * kHeight);                            \
    align_buffer_page_end(src_u, (kWidth / 2) * (kHeight / 2));                \
    align_buffer_page_end(src_v, (kWidth / 2) * (kHeight / 2));                \
    align_buffer_page_end(dst, kDstSize);                                      \
    MemRandomize(src_y, kWidth * kHeight);                                     \
    MemRandomize(src_u, (kWidth / 2) * (kHeight / 2));                         \
    MemRandomize(src_v, (kWidth / 2) * (kHeight / 2));                         \
    memset(dst, 0, kDstSize);                                                  \
    EXPECT_EQ(0, ConvertFromI420(src_y, kWidth, src_u, kWidth / 2, src_v,      \
                                 kWidth / 2, dst, kWidth * BPC, kWidth,        \
                                 kHeight, FOURCC_##FMT));                      \
    free_aligned_buffer_page_end(src_y);                                       \
    free_aligned_buffer_page_end(src_u);                                       \
    free_aligned_buffer_page_end(src_v);                                       \
    free_aligned_buffer_page_end(dst);                                         \
  }

TESTCONVERTTOI420SMOKE(NV16, 1, 2, 1)
TESTCONVERTTOI420SMOKE(NV24, 1, 1, 1)
TESTCONVERTFROMI420SMOKE(NV16, 1, 2, 1)
TESTCONVERTFROMI420SMOKE(NV24, 1, 1, 1)

#define TESTBPTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,            \
                    SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, \
                    DST_SUBSAMP_Y, W1280, N, NEG, OFF, DOY, SRC_DEPTH,        \
                    TILE_WIDTH, TILE_HEIGHT)                                  \
  TEST_F(LibYUVConvertTest, SRC_FMT_PLANAR##To##FMT_PLANAR##N) {              \
    static_assert(DST_BPC == 1 || DST_BPC == 2, "DST BPC unsupported");       \
    static_assert(SRC_SUBSAMP_X == 1 || SRC_SUBSAMP_X == 2,                   \
                  "SRC_SUBSAMP_X unsupported");                               \
    static_assert(SRC_SUBSAMP_Y == 1 || SRC_SUBSAMP_Y == 2,                   \
                  "SRC_SUBSAMP_Y unsupported");                               \
    static_assert(DST_SUBSAMP_X == 1 || DST_SUBSAMP_X == 2,                   \
                  "DST_SUBSAMP_X unsupported");                               \
    static_assert(DST_SUBSAMP_Y == 1 || DST_SUBSAMP_Y == 2,                   \
                  "DST_SUBSAMP_Y unsupported");                               \
    const int kWidth = W1280;                                                 \
    const int kHeight = benchmark_height_;                                    \
    const int kSrcHalfWidth = SUBSAMPLE(kWidth, SRC_SUBSAMP_X);               \
    const int kDstHalfWidth = SUBSAMPLE(kWidth, DST_SUBSAMP_X);               \
    const int kDstHalfHeight = SUBSAMPLE(kHeight, DST_SUBSAMP_Y);             \
    const int kPaddedWidth = (kWidth + (TILE_WIDTH - 1)) & ~(TILE_WIDTH - 1); \
    const int kPaddedHeight =                                                 \
        (kHeight + (TILE_HEIGHT - 1)) & ~(TILE_HEIGHT - 1);                   \
    const int kSrcHalfPaddedWidth = SUBSAMPLE(kPaddedWidth, SRC_SUBSAMP_X);   \
    const int kSrcHalfPaddedHeight = SUBSAMPLE(kPaddedHeight, SRC_SUBSAMP_Y); \
    align_buffer_page_end(src_y,                                              \
                          kPaddedWidth * kPaddedHeight * SRC_BPC + OFF);      \
    align_buffer_page_end(                                                    \
        src_uv,                                                               \
        2 * kSrcHalfPaddedWidth * kSrcHalfPaddedHeight * SRC_BPC + OFF);      \
    align_buffer_page_end(dst_y_c, kWidth * kHeight * DST_BPC);               \
    align_buffer_page_end(dst_uv_c,                                           \
                          2 * kDstHalfWidth * kDstHalfHeight * DST_BPC);      \
    align_buffer_page_end(dst_y_opt, kWidth * kHeight * DST_BPC);             \
    align_buffer_page_end(dst_uv_opt,                                         \
                          2 * kDstHalfWidth * kDstHalfHeight * DST_BPC);      \
    SRC_T* src_y_p = reinterpret_cast<SRC_T*>(src_y + OFF);                   \
    SRC_T* src_uv_p = reinterpret_cast<SRC_T*>(src_uv + OFF);                 \
    for (int i = 0;                                                           \
         i < kPaddedWidth * kPaddedHeight * SRC_BPC / (int)sizeof(SRC_T);     \
         ++i) {                                                               \
      src_y_p[i] =                                                            \
          (fastrand() & (((SRC_T)(-1)) << ((8 * SRC_BPC) - SRC_DEPTH)));      \
    }                                                                         \
    for (int i = 0; i < kSrcHalfPaddedWidth * kSrcHalfPaddedHeight * 2 *      \
                            SRC_BPC / (int)sizeof(SRC_T);                     \
         ++i) {                                                               \
      src_uv_p[i] =                                                           \
          (fastrand() & (((SRC_T)(-1)) << ((8 * SRC_BPC) - SRC_DEPTH)));      \
    }                                                                         \
    memset(dst_y_c, 1, kWidth * kHeight * DST_BPC);                           \
    memset(dst_uv_c, 2, 2 * kDstHalfWidth * kDstHalfHeight * DST_BPC);        \
    memset(dst_y_opt, 101, kWidth * kHeight * DST_BPC);                       \
    memset(dst_uv_opt, 102, 2 * kDstHalfWidth * kDstHalfHeight * DST_BPC);    \
    MaskCpuFlags(disable_cpu_flags_);                                         \
    SRC_FMT_PLANAR##To##FMT_PLANAR(                                           \
        src_y_p, kWidth * SRC_BPC / (int)sizeof(SRC_T), src_uv_p,             \
        2 * kSrcHalfWidth * SRC_BPC / (int)sizeof(SRC_T),                     \
        DOY ? reinterpret_cast<DST_T*>(dst_y_c) : NULL, kWidth,               \
        reinterpret_cast<DST_T*>(dst_uv_c), 2 * kDstHalfWidth, kWidth,        \
        NEG kHeight);                                                         \
    MaskCpuFlags(benchmark_cpu_info_);                                        \
    for (int i = 0; i < benchmark_iterations_; ++i) {                         \
      SRC_FMT_PLANAR##To##FMT_PLANAR(                                         \
          src_y_p, kWidth * SRC_BPC / (int)sizeof(SRC_T), src_uv_p,           \
          2 * kSrcHalfWidth * SRC_BPC / (int)sizeof(SRC_T),                   \
          DOY ? reinterpret_cast<DST_T*>(dst_y_opt) : NULL, kWidth,           \
          reinterpret_cast<DST_T*>(dst_uv_opt), 2 * kDstHalfWidth, kWidth,    \
          NEG kHeight);                                                       \
    }                                                                         \
    if (DOY) {                                                                \
      for (int i = 0; i < kHeight; ++i) {                                     \
        for (int j = 0; j < kWidth; ++j) {                                    \
          ASSERT_EQ(dst_y_c[i * kWidth + j], dst_y_opt[i * kWidth + j]);      \
        }                                                                     \
      }                                                                       \
    }                                                                         \
    for (int i = 0; i < kDstHalfHeight; ++i) {                                \
      for (int j = 0; j < 2 * kDstHalfWidth; ++j) {                           \
        ASSERT_EQ(dst_uv_c[i * 2 * kDstHalfWidth + j],                        \
                  dst_uv_opt[i * 2 * kDstHalfWidth + j]);                     \
      }                                                                       \
    }                                                                         \
    free_aligned_buffer_page_end(dst_y_c);                                    \
    free_aligned_buffer_page_end(dst_uv_c);                                   \
    free_aligned_buffer_page_end(dst_y_opt);                                  \
    free_aligned_buffer_page_end(dst_uv_opt);                                 \
    free_aligned_buffer_page_end(src_y);                                      \
    free_aligned_buffer_page_end(src_uv);                                     \
  }

#if defined(ENABLE_FULL_TESTS)
#define TESTBPTOBP(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,            \
                   SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, \
                   DST_SUBSAMP_Y, SRC_DEPTH, TILE_WIDTH, TILE_HEIGHT)        \
  TESTBPTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y,  \
              FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,      \
              benchmark_width_ + 1, _Any, +, 0, 1, SRC_DEPTH, TILE_WIDTH,    \
              TILE_HEIGHT)                                                   \
  TESTBPTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y,  \
              FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,      \
              benchmark_width_, _Unaligned, +, 2, 1, SRC_DEPTH, TILE_WIDTH,  \
              TILE_HEIGHT)                                                   \
  TESTBPTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y,  \
              FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,      \
              benchmark_width_, _Invert, -, 0, 1, SRC_DEPTH, TILE_WIDTH,     \
              TILE_HEIGHT)                                                   \
  TESTBPTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y,  \
              FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,      \
              benchmark_width_, _Opt, +, 0, 1, SRC_DEPTH, TILE_WIDTH,        \
              TILE_HEIGHT)                                                   \
  TESTBPTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y,  \
              FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,      \
              benchmark_width_, _NullY, +, 0, 0, SRC_DEPTH, TILE_WIDTH,      \
              TILE_HEIGHT)
#else
#define TESTBPTOBP(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X,            \
                   SRC_SUBSAMP_Y, FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, \
                   DST_SUBSAMP_Y, SRC_DEPTH, TILE_WIDTH, TILE_HEIGHT)        \
  TESTBPTOBPI(SRC_FMT_PLANAR, SRC_T, SRC_BPC, SRC_SUBSAMP_X, SRC_SUBSAMP_Y,  \
              FMT_PLANAR, DST_T, DST_BPC, DST_SUBSAMP_X, DST_SUBSAMP_Y,      \
              benchmark_width_, _NullY, +, 0, 0, SRC_DEPTH, TILE_WIDTH,      \
              TILE_HEIGHT)
#endif

TESTBPTOBP(NV12, uint8_t, 1, 2, 2, NV21, uint8_t, 1, 2, 2, 8, 1, 1)
TESTBPTOBP(NV21, uint8_t, 1, 2, 2, NV12, uint8_t, 1, 2, 2, 8, 1, 1)
TESTBPTOBP(NV12, uint8_t, 1, 2, 2, NV12Mirror, uint8_t, 1, 2, 2, 8, 1, 1)
TESTBPTOBP(NV12, uint8_t, 1, 2, 2, NV24, uint8_t, 1, 1, 1, 8, 1, 1)
TESTBPTOBP(NV16, uint8_t, 1, 2, 1, NV24, uint8_t, 1, 1, 1, 8, 1, 1)
TESTBPTOBP(NV24, uint8_t, 1, 1, 1, NV16, uint8_t, 1, 2, 1, 8, 1, 1)
TESTBPTOBP(NV16, uint8_t, 1, 2, 1, NV12, uint8_t, 1, 2, 2, 8, 1, 1)
TESTBPTOBP(NV24, uint8_t, 1, 1, 1, NV12, uint8_t, 1, 2, 2, 8, 1, 1)
TESTBPTOBP(P010, uint16_t, 2, 2, 2, P410, uint16_t, 2, 1, 1, 10, 1, 1)
TESTBPTOBP(P210, uint16_t, 2, 2, 1, P410, uint16_t, 2, 1, 1, 10, 1, 1)
TESTBPTOBP(P410, uint16_t, 2, 1, 1, P210, uint16_t, 2, 2, 1, 10, 1, 1)
TESTBPTOBP(P210, uint16_t, 2, 2, 1, P010, uint16_t, 2, 2, 2, 10, 1, 1)
TESTBPTOBP(P410, uint16_t, 2, 1, 1, P010, uint16_t, 2, 2, 2, 10, 1, 1)
TESTBPTOBP(P012, uint16_t, 2, 2, 2, P412, uint16_t, 2, 1, 1, 10, 1, 1)
TESTBPTOBP(P212, uint16_t, 2, 2, 1, P412, uint16_t, 2, 1, 1, 12, 1, 1)
TESTBPTOBP(P412, uint16_t, 2, 1, 1, P212, uint16_t, 2, 2, 1, 12, 1, 1)
TESTBPTOBP(P212, uint16_t, 2, 2, 1, P012, uint16_t, 2, 2, 2, 12, 1, 1)
TESTBPTOBP(P412, uint16_t, 2, 1, 1, P012, uint16_t, 2, 2, 2, 12, 1, 1)
TESTBPTOBP(P016, uint16_t, 2, 2, 2, P416, uint16_t, 2, 1, 1, 12, 1, 1)
TESTBPTOBP(P216, uint16_t, 2, 2, 1, P416, uint16_t, 2, 1, 1, 12, 1, 1)
TESTBPTOBP(P416, uint16_t, 2, 1, 1, P216, uint16_t, 2, 2, 1, 16, 1, 1)
TESTBPTOBP(P216, uint16_t, 2, 2, 1, P016, uint16_t, 2, 2, 2, 16, 1, 1)
TESTBPTOBP(P416, uint16_t, 2, 1, 1, P016, uint16_t, 2, 2, 2, 16, 1, 1)

#define TESTBPTOPI(SRC_FMT, SRC_SUBSAMP_X, SRC_SUBSAMP_Y, DST_FMT,             \
                   DST_SUBSAMP_X, DST_SUBSAMP_Y, W1280, N, NEG, OFF, DOY)      \
  TEST_F(LibYUVConvertTest, SRC_FMT##To##DST_FMT##N) {                         \
    const int kWidth = W1280;                                                  \
    const int kHeight = benchmark_height_;                                     \
    const int kSrcHalfWidth = SUBSAMPLE(kWidth, SRC_SUBSAMP_X);                \
    const int kSrcHalfHeight = SUBSAMPLE(kHeight, SRC_SUBSAMP_Y);              \
    const int kDstHalfWidth = SUBSAMPLE(kWidth, DST_SUBSAMP_X);                \
    const int kDstHalfHeight = SUBSAMPLE(kHeight, DST_SUBSAMP_Y);              \
    align_buffer_page_end(src_y, kWidth * kHeight + OFF);                      \
    align_buffer_page_end(src_uv, 2 * kSrcHalfWidth * kSrcHalfHeight + OFF);   \
    align_buffer_page_end(dst_y_c, kWidth * kHeight);                          \
    align_buffer_page_end(dst_u_c, kDstHalfWidth * kDstHalfHeight);            \
    align_buffer_page_end(dst_v_c, kDstHalfWidth * kDstHalfHeight);            \
    align_buffer_page_end(dst_y_opt, kWidth * kHeight);                        \
    align_buffer_page_end(dst_u_opt, kDstHalfWidth * kDstHalfHeight);          \
    align_buffer_page_end(dst_v_opt, kDstHalfWidth * kDstHalfHeight);          \
    MemRandomize(src_y + OFF, kWidth * kHeight);                               \
    MemRandomize(src_uv + OFF, 2 * kSrcHalfWidth * kSrcHalfHeight);            \
    memset(dst_y_c, 1, kWidth * kHeight);                                      \
    memset(dst_u_c, 2, kDstHalfWidth * kDstHalfHeight);                        \
    memset(dst_v_c, 3, kDstHalfWidth * kDstHalfHeight);                        \
    memset(dst_y_opt, 101, kWidth * kHeight);                                  \
    memset(dst_u_opt, 102, kDstHalfWidth * kDstHalfHeight);                    \
    memset(dst_v_opt, 103, kDstHalfWidth * kDstHalfHeight);                    \
    MaskCpuFlags(disable_cpu_flags_);                                          \
    SRC_FMT##To##DST_FMT(src_y + OFF, kWidth, src_uv + OFF, 2 * kSrcHalfWidth, \
                         DOY ? dst_y_c : NULL, kWidth, dst_u_c, kDstHalfWidth, \
                         dst_v_c, kDstHalfWidth, kWidth, NEG kHeight);         \
    MaskCpuFlags(benchmark_cpu_info_);                                         \
    for (int i = 0; i < benchmark_iterations_; ++i) {                          \
      SRC_FMT##To##DST_FMT(src_y + OFF, kWidth, src_uv + OFF,                  \
                           2 * kSrcHalfWidth, DOY ? dst_y_opt : NULL, kWidth,  \
                           dst_u_opt, kDstHalfWidth, dst_v_opt, kDstHalfWidth, \
                           kWidth, NEG kHeight);                               \
    }                                                                          \
    if (DOY) {                                                                 \
      ASSERT_EQ(0, memcmp(dst_y_c, dst_y_opt, kWidth * kHeight));              \
    }                                                                          \
    ASSERT_EQ(0, memcmp(dst_u_c, dst_u_opt, kDstHalfWidth * kDstHalfHeight));  \
    ASSERT_EQ(0, memcmp(dst_v_c, dst_v_opt, kDstHalfWidth * kDstHalfHeight));  \
    free_aligned_buffer_page_end(dst_y_c);                                     \
    free_aligned_buffer_page_end(dst_u_c);                                     \
    free_aligned_buffer_page_end(dst_v_c);                                     \
    free_aligned_buffer_page_end(dst_y_opt);                                   \
    free_aligned_buffer_page_end(dst_u_opt);                                   \
    free_aligned_buffer_page_end(dst_v_opt);                                   \
    free_aligned_buffer_page_end(src_y);                                       \
    free_aligned_buffer_page_end(src_uv);                                      \
  }

#if defined(ENABLE_FULL_TESTS)
#define TESTBPTOP(SRC_FMT, SRC_SUB_X, SRC_SUB_Y, DST_FMT, DST_SUB_X,       \
                  DST_SUB_Y)                                               \
  TESTBPTOPI(SRC_FMT, SRC_SUB_X, SRC_SUB_Y, DST_FMT, DST_SUB_X, DST_SUB_Y, \
             benchmark_width_ + 1, _Any, +, 0, 1)                          \
  TESTBPTOPI(SRC_FMT, SRC_SUB_X, SRC_SUB_Y, DST_FMT, DST_SUB_X, DST_SUB_Y, \
             benchmark_width_, _Unaligned, +, 2, 1)                        \
  TESTBPTOPI(SRC_FMT, SRC_SUB_X, SRC_SUB_Y, DST_FMT, DST_SUB_X, DST_SUB_Y, \
             benchmark_width_, _Invert, -, 0, 1)                           \
  TESTBPTOPI(SRC_FMT, SRC_SUB_X, SRC_SUB_Y, DST_FMT, DST_SUB_X, DST_SUB_Y, \
             benchmark_width_, _Opt, +, 0, 1)                              \
  TESTBPTOPI(SRC_FMT, SRC_SUB_X, SRC_SUB_Y, DST_FMT, DST_SUB_X, DST_SUB_Y, \
             benchmark_width_, _NullY, +, 0, 0)
#else
#define TESTBPTOP(SRC_FMT, SRC_SUB_X, SRC_SUB_Y, DST_FMT, DST_SUB_X,       \
                  DST_SUB_Y)                                               \
  TESTBPTOPI(SRC_FMT, SRC_SUB_X, SRC_SUB_Y, DST_FMT, DST_SUB_X, DST_SUB_Y, \
             benchmark_width_, _Opt, +, 0, 1)
#endif

TESTBPTOP(NV16, 2, 1, I420, 2, 2)
TESTBPTOP(NV24, 1, 1, I420, 2, 2)
TESTBPTOBP(MM21, uint8_t, 1, 2, 2, NV12, uint8_t, 1, 2, 2, 8, 16, 32)
TESTBPTOBP(MT2T, uint8_t, 10 / 8, 2, 2, P010, uint16_t, 2, 2, 2, 10, 16, 32)
TESTBPTOBP(P010, uint16_t, 2, 2, 2, NV12, uint8_t, 1, 2, 2, 8, 1, 1)

#define TESTATOPLANARI(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y, \
                       W1280, N, NEG, OFF)                                     \
  TEST_F(LibYUVConvertTest, FMT_A##To##FMT_PLANAR##N) {                        \
    const int kWidth = W1280;                                                  \
    const int kHeight = ALIGNINT(benchmark_height_, YALIGN);                   \
    const int kStrideUV = SUBSAMPLE(kWidth, SUBSAMP_X);                        \
    const int kStride = (kStrideUV * SUBSAMP_X * 8 * BPP_A + 7) / 8;           \
    align_buffer_page_end(src_argb, kStride * kHeight + OFF);                  \
    align_buffer_page_end(dst_y_c, kWidth * kHeight);                          \
    align_buffer_page_end(dst_uv_c,                                            \
                          kStrideUV * 2 * SUBSAMPLE(kHeight, SUBSAMP_Y));      \
    align_buffer_page_end(dst_y_opt, kWidth * kHeight);                        \
    align_buffer_page_end(dst_uv_opt,                                          \
                          kStrideUV * 2 * SUBSAMPLE(kHeight, SUBSAMP_Y));      \
    memset(dst_y_c, 1, kWidth * kHeight);                                      \
    memset(dst_uv_c, 2, kStrideUV * 2 * SUBSAMPLE(kHeight, SUBSAMP_Y));        \
    memset(dst_y_opt, 101, kWidth * kHeight);                                  \
    memset(dst_uv_opt, 102, kStrideUV * 2 * SUBSAMPLE(kHeight, SUBSAMP_Y));    \
    for (int i = 0; i < kHeight; ++i)                                          \
      for (int j = 0; j < kStride; ++j)                                        \
        src_argb[(i * kStride) + j + OFF] = (fastrand() & 0xff);               \
    MaskCpuFlags(disable_cpu_flags_);                                          \
    FMT_A##To##FMT_PLANAR(src_argb + OFF, kStride, dst_y_c, kWidth, dst_uv_c,  \
                          kStrideUV * 2, dst_uv_c + kStrideUV, kStrideUV * 2,  \
                          kWidth, NEG kHeight);                                \
    MaskCpuFlags(benchmark_cpu_info_);                                         \
    for (int i = 0; i < benchmark_iterations_; ++i) {                          \
      FMT_A##To##FMT_PLANAR(src_argb + OFF, kStride, dst_y_opt, kWidth,        \
                            dst_uv_opt, kStrideUV * 2, dst_uv_opt + kStrideUV, \
                            kStrideUV * 2, kWidth, NEG kHeight);               \
    }                                                                          \
    for (int i = 0; i < kHeight; ++i) {                                        \
      for (int j = 0; j < kWidth; ++j) {                                       \
        ASSERT_EQ(dst_y_c[i * kWidth + j], dst_y_opt[i * kWidth + j]);         \
      }                                                                        \
    }                                                                          \
    for (int i = 0; i < SUBSAMPLE(kHeight, SUBSAMP_Y) * 2; ++i) {              \
      for (int j = 0; j < kStrideUV; ++j) {                                    \
        ASSERT_EQ(dst_uv_c[i * kStrideUV + j], dst_uv_opt[i * kStrideUV + j]); \
      }                                                                        \
    }                                                                          \
    free_aligned_buffer_page_end(dst_y_c);                                     \
    free_aligned_buffer_page_end(dst_uv_c);                                    \
    free_aligned_buffer_page_end(dst_y_opt);                                   \
    free_aligned_buffer_page_end(dst_uv_opt);                                  \
    free_aligned_buffer_page_end(src_argb);                                    \
  }

#if defined(ENABLE_FULL_TESTS)
#define TESTATOPLANAR(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y) \
  TESTATOPLANARI(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
                 benchmark_width_ + 1, _Any, +, 0)                            \
  TESTATOPLANARI(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
                 benchmark_width_, _Unaligned, +, 2)                          \
  TESTATOPLANARI(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
                 benchmark_width_, _Invert, -, 0)                             \
  TESTATOPLANARI(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
                 benchmark_width_, _Opt, +, 0)
#else
#define TESTATOPLANAR(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y) \
  TESTATOPLANARI(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
                 benchmark_width_, _Opt, +, 0)
#endif

TESTATOPLANAR(ABGR, 4, 1, I420, 2, 2)
TESTATOPLANAR(ARGB, 4, 1, I420, 2, 2)
TESTATOPLANAR(ARGB, 4, 1, I422, 2, 1)
TESTATOPLANAR(ARGB, 4, 1, I444, 1, 1)
TESTATOPLANAR(ARGB, 4, 1, J420, 2, 2)
TESTATOPLANAR(ARGB, 4, 1, J422, 2, 1)
TESTATOPLANAR(ARGB, 4, 1, J444, 1, 1)
TESTATOPLANAR(ABGR, 4, 1, J420, 2, 2)
TESTATOPLANAR(ABGR, 4, 1, J422, 2, 1)
#ifdef LITTLE_ENDIAN_ONLY_TEST
TESTATOPLANAR(ARGB4444, 2, 1, I420, 2, 2)
TESTATOPLANAR(RGB565, 2, 1, I420, 2, 2)
TESTATOPLANAR(ARGB1555, 2, 1, I420, 2, 2)
#endif
TESTATOPLANAR(BGRA, 4, 1, I420, 2, 2)
TESTATOPLANAR(I400, 1, 1, I420, 2, 2)
TESTATOPLANAR(J400, 1, 1, J420, 2, 2)
TESTATOPLANAR(RAW, 3, 1, I420, 2, 2)
TESTATOPLANAR(RAW, 3, 1, I444, 1, 1)
TESTATOPLANAR(RAW, 3, 1, J420, 2, 2)
TESTATOPLANAR(RAW, 3, 1, J444, 1, 1)
TESTATOPLANAR(RGB24, 3, 1, I420, 2, 2)
TESTATOPLANAR(RGB24, 3, 1, J420, 2, 2)
TESTATOPLANAR(RGBA, 4, 1, I420, 2, 2)
TESTATOPLANAR(AR30, 4, 1, I420, 2, 2)
TESTATOPLANAR(AB30, 4, 1, I420, 2, 2)
TESTATOPLANAR(UYVY, 2, 1, I420, 2, 2)
TESTATOPLANAR(UYVY, 2, 1, I422, 2, 1)
TESTATOPLANAR(YUY2, 2, 1, I420, 2, 2)
TESTATOPLANAR(YUY2, 2, 1, I422, 2, 1)

#define TESTATOPLANARAI(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X,           \
                        SUBSAMP_Y, W1280, N, NEG, OFF)                         \
  TEST_F(LibYUVConvertTest, FMT_A##To##FMT_PLANAR##N) {                        \
    const int kWidth = W1280;                                                  \
    const int kHeight = ALIGNINT(benchmark_height_, YALIGN);                   \
    const int kStrideUV = SUBSAMPLE(kWidth, SUBSAMP_X);                        \
    const int kStride = (kStrideUV * SUBSAMP_X * 8 * BPP_A + 7) / 8;           \
    align_buffer_page_end(src_argb, kStride * kHeight + OFF);                  \
    align_buffer_page_end(dst_a_c, kWidth * kHeight);                          \
    align_buffer_page_end(dst_y_c, kWidth * kHeight);                          \
    align_buffer_page_end(dst_uv_c,                                            \
                          kStrideUV * 2 * SUBSAMPLE(kHeight, SUBSAMP_Y));      \
    align_buffer_page_end(dst_a_opt, kWidth * kHeight);                        \
    align_buffer_page_end(dst_y_opt, kWidth * kHeight);                        \
    align_buffer_page_end(dst_uv_opt,                                          \
                          kStrideUV * 2 * SUBSAMPLE(kHeight, SUBSAMP_Y));      \
    memset(dst_a_c, 1, kWidth * kHeight);                                      \
    memset(dst_y_c, 2, kWidth * kHeight);                                      \
    memset(dst_uv_c, 3, kStrideUV * 2 * SUBSAMPLE(kHeight, SUBSAMP_Y));        \
    memset(dst_a_opt, 101, kWidth * kHeight);                                  \
    memset(dst_y_opt, 102, kWidth * kHeight);                                  \
    memset(dst_uv_opt, 103, kStrideUV * 2 * SUBSAMPLE(kHeight, SUBSAMP_Y));    \
    for (int i = 0; i < kHeight; ++i)                                          \
      for (int j = 0; j < kStride; ++j)                                        \
        src_argb[(i * kStride) + j + OFF] = (fastrand() & 0xff);               \
    MaskCpuFlags(disable_cpu_flags_);                                          \
    FMT_A##To##FMT_PLANAR(src_argb + OFF, kStride, dst_y_c, kWidth, dst_uv_c,  \
                          kStrideUV * 2, dst_uv_c + kStrideUV, kStrideUV * 2,  \
                          dst_a_c, kWidth, kWidth, NEG kHeight);               \
    MaskCpuFlags(benchmark_cpu_info_);                                         \
    for (int i = 0; i < benchmark_iterations_; ++i) {                          \
      FMT_A##To##FMT_PLANAR(src_argb + OFF, kStride, dst_y_opt, kWidth,        \
                            dst_uv_opt, kStrideUV * 2, dst_uv_opt + kStrideUV, \
                            kStrideUV * 2, dst_a_opt, kWidth, kWidth,          \
                            NEG kHeight);                                      \
    }                                                                          \
    for (int i = 0; i < kHeight; ++i) {                                        \
      for (int j = 0; j < kWidth; ++j) {                                       \
        ASSERT_EQ(dst_y_c[i * kWidth + j], dst_y_opt[i * kWidth + j]);         \
        ASSERT_EQ(dst_a_c[i * kWidth + j], dst_a_opt[i * kWidth + j]);         \
      }                                                                        \
    }                                                                          \
    for (int i = 0; i < SUBSAMPLE(kHeight, SUBSAMP_Y) * 2; ++i) {              \
      for (int j = 0; j < kStrideUV; ++j) {                                    \
        ASSERT_EQ(dst_uv_c[i * kStrideUV + j], dst_uv_opt[i * kStrideUV + j]); \
      }                                                                        \
    }                                                                          \
    free_aligned_buffer_page_end(dst_a_c);                                     \
    free_aligned_buffer_page_end(dst_y_c);                                     \
    free_aligned_buffer_page_end(dst_uv_c);                                    \
    free_aligned_buffer_page_end(dst_a_opt);                                   \
    free_aligned_buffer_page_end(dst_y_opt);                                   \
    free_aligned_buffer_page_end(dst_uv_opt);                                  \
    free_aligned_buffer_page_end(src_argb);                                    \
  }

#if defined(ENABLE_FULL_TESTS)
#define TESTATOPLANARA(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y) \
  TESTATOPLANARAI(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
                  benchmark_width_ + 1, _Any, +, 0)                            \
  TESTATOPLANARAI(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
                  benchmark_width_, _Unaligned, +, 2)                          \
  TESTATOPLANARAI(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
                  benchmark_width_, _Invert, -, 0)                             \
  TESTATOPLANARAI(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
                  benchmark_width_, _Opt, +, 0)
#else
#define TESTATOPLANARA(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y) \
  TESTATOPLANARAI(FMT_A, BPP_A, YALIGN, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
                  benchmark_width_, _Opt, +, 0)
#endif

TESTATOPLANARA(ARGB, 4, 1, I420Alpha, 2, 2)

#define TESTATOBPI(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,     \
                   W1280, N, NEG, OFF)                                        \
  TEST_F(LibYUVConvertTest, FMT_A##To##FMT_PLANAR##N) {                       \
    const int kWidth = W1280;                                                 \
    const int kHeight = benchmark_height_;                                    \
    const int kStride = SUBSAMPLE(kWidth, SUB_A) * BPP_A;                     \
    const int kStrideUV = SUBSAMPLE(kWidth, SUBSAMP_X);                       \
    align_buffer_page_end(src_argb, kStride * kHeight + OFF);                 \
    align_buffer_page_end(dst_y_c, kWidth * kHeight);                         \
    align_buffer_page_end(dst_uv_c,                                           \
                          kStrideUV * 2 * SUBSAMPLE(kHeight, SUBSAMP_Y));     \
    align_buffer_page_end(dst_y_opt, kWidth * kHeight);                       \
    align_buffer_page_end(dst_uv_opt,                                         \
                          kStrideUV * 2 * SUBSAMPLE(kHeight, SUBSAMP_Y));     \
    for (int i = 0; i < kHeight; ++i)                                         \
      for (int j = 0; j < kStride; ++j)                                       \
        src_argb[(i * kStride) + j + OFF] = (fastrand() & 0xff);              \
    memset(dst_y_c, 1, kWidth * kHeight);                                     \
    memset(dst_uv_c, 2, kStrideUV * 2 * SUBSAMPLE(kHeight, SUBSAMP_Y));       \
    memset(dst_y_opt, 101, kWidth * kHeight);                                 \
    memset(dst_uv_opt, 102, kStrideUV * 2 * SUBSAMPLE(kHeight, SUBSAMP_Y));   \
    MaskCpuFlags(disable_cpu_flags_);                                         \
    FMT_A##To##FMT_PLANAR(src_argb + OFF, kStride, dst_y_c, kWidth, dst_uv_c, \
                          kStrideUV * 2, kWidth, NEG kHeight);                \
    MaskCpuFlags(benchmark_cpu_info_);                                        \
    for (int i = 0; i < benchmark_iterations_; ++i) {                         \
      FMT_A##To##FMT_PLANAR(src_argb + OFF, kStride, dst_y_opt, kWidth,       \
                            dst_uv_opt, kStrideUV * 2, kWidth, NEG kHeight);  \
    }                                                                         \
    for (int i = 0; i < kHeight; ++i) {                                       \
      for (int j = 0; j < kWidth; ++j) {                                      \
        ASSERT_EQ(dst_y_c[i * kWidth + j], dst_y_opt[i * kWidth + j]);        \
      }                                                                       \
    }                                                                         \
    for (int i = 0; i < SUBSAMPLE(kHeight, SUBSAMP_Y); ++i) {                 \
      for (int j = 0; j < kStrideUV * 2; ++j) {                               \
        ASSERT_EQ(dst_uv_c[i * kStrideUV * 2 + j],                            \
                  dst_uv_opt[i * kStrideUV * 2 + j]);                         \
      }                                                                       \
    }                                                                         \
    free_aligned_buffer_page_end(dst_y_c);                                    \
    free_aligned_buffer_page_end(dst_uv_c);                                   \
    free_aligned_buffer_page_end(dst_y_opt);                                  \
    free_aligned_buffer_page_end(dst_uv_opt);                                 \
    free_aligned_buffer_page_end(src_argb);                                   \
  }

#if defined(ENABLE_FULL_TESTS)
#define TESTATOBP(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y) \
  TESTATOBPI(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
             benchmark_width_ + 1, _Any, +, 0)                           \
  TESTATOBPI(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
             benchmark_width_, _Unaligned, +, 2)                         \
  TESTATOBPI(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
             benchmark_width_, _Invert, -, 0)                            \
  TESTATOBPI(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
             benchmark_width_, _Opt, +, 0)
#else
#define TESTATOBP(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y) \
  TESTATOBPI(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
             benchmark_width_, _Opt, +, 0)
#endif

TESTATOBP(ARGB, 1, 4, NV12, 2, 2)
TESTATOBP(ARGB, 1, 4, NV21, 2, 2)
TESTATOBP(ARGB, 1, 4, NV16, 2, 1)
TESTATOBP(ARGB, 1, 4, NV24, 1, 1)
TESTATOBP(ABGR, 1, 4, NV12, 2, 2)
TESTATOBP(ABGR, 1, 4, NV21, 2, 2)
TESTATOBP(YUY2, 2, 4, NV12, 2, 2)
TESTATOBP(UYVY, 2, 4, NV12, 2, 2)
TESTATOBP(AYUV, 1, 4, NV12, 2, 2)
TESTATOBP(AYUV, 1, 4, NV21, 2, 2)

// Matrix API with I601 constants matches the non-matrix wrapper.
#define TESTATOBPMATRIX(FMT_A, BPP_A, FMT_B, SUBSAMP_X, SUBSAMP_Y)            \
  TEST_F(LibYUVConvertTest, Test##FMT_A##To##FMT_B##Matrix) {                 \
    const int kWidth = 16;                                                    \
    const int kHeight = 16;                                                   \
    const int kStrideUV = SUBSAMPLE(kWidth, SUBSAMP_X);                       \
    const int kHeightUV = SUBSAMPLE(kHeight, SUBSAMP_Y);                      \
    align_buffer_page_end(src_argb, kWidth * kHeight * BPP_A);                \
    align_buffer_page_end(dst_y, kWidth * kHeight);                           \
    align_buffer_page_end(dst_uv, kStrideUV * 2 * kHeightUV);                 \
    align_buffer_page_end(ref_y, kWidth * kHeight);                           \
    align_buffer_page_end(ref_uv, kStrideUV * 2 * kHeightUV);                 \
                                                                              \
    MemRandomize(src_argb, kWidth * kHeight * BPP_A);                         \
                                                                              \
    FMT_A##To##FMT_B##Matrix(src_argb, kWidth * BPP_A, dst_y, kWidth, dst_uv, \
                             kStrideUV * 2, &kArgbI601Constants, kWidth,      \
                             kHeight);                                        \
    FMT_A##To##FMT_B(src_argb, kWidth * BPP_A, ref_y, kWidth, ref_uv,         \
                     kStrideUV * 2, kWidth, kHeight);                         \
    for (int i = 0; i < kWidth * kHeight; ++i) {                              \
      ASSERT_EQ(dst_y[i], ref_y[i]);                                          \
    }                                                                         \
    for (int i = 0; i < kStrideUV * 2 * kHeightUV; ++i) {                     \
      ASSERT_EQ(dst_uv[i], ref_uv[i]);                                        \
    }                                                                         \
                                                                              \
    free_aligned_buffer_page_end(src_argb);                                   \
    free_aligned_buffer_page_end(dst_y);                                      \
    free_aligned_buffer_page_end(dst_uv);                                     \
    free_aligned_buffer_page_end(ref_y);                                      \
    free_aligned_buffer_page_end(ref_uv);                                     \
  }

TESTATOBPMATRIX(ARGB, 4, NV12, 2, 2)
TESTATOBPMATRIX(ARGB, 4, NV16, 2, 1)
TESTATOBPMATRIX(ARGB, 4, NV24, 1, 1)

#define TESTATOBPI16(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,    \
                     W1280, N, NEG, OFF)                                       \
  TEST_F(LibYUVConvertTest, FMT_A##To##FMT_PLANAR##N) {                        \
    const int kWidth = W1280;                                                  \
    const int kHeight = benchmark_height_;                                     \
    const int kStride = SUBSAMPLE(kWidth, SUB_A) * BPP_A;                      \
    const int kStrideUV = SUBSAMPLE(kWidth, SUBSAMP_X);                        \
    const int kHeightUV = SUBSAMPLE(kHeight, SUBSAMP_Y);                       \
    align_buffer_page_end(src_argb, kStride * kHeight + OFF);                  \
    align_buffer_page_end(dst_y_c, kWidth * kHeight * 2);                      \
    align_buffer_page_end(dst_uv_c, kStrideUV * 2 * kHeightUV * 2);            \
    align_buffer_page_end(dst_y_opt, kWidth * kHeight * 2);                    \
    align_buffer_page_end(dst_uv_opt, kStrideUV * 2 * kHeightUV * 2);          \
    for (int i = 0; i < kHeight; ++i)                                          \
      for (int j = 0; j < kStride; ++j)                                        \
        src_argb[(i * kStride) + j + OFF] = (fastrand() & 0xff);               \
    memset(dst_y_c, 1, kWidth * kHeight * 2);                                  \
    memset(dst_uv_c, 2, kStrideUV * 2 * kHeightUV * 2);                        \
    memset(dst_y_opt, 101, kWidth * kHeight * 2);                              \
    memset(dst_uv_opt, 102, kStrideUV * 2 * kHeightUV * 2);                    \
    MaskCpuFlags(disable_cpu_flags_);                                          \
    FMT_A##To##FMT_PLANAR(src_argb + OFF, kStride,                             \
                          reinterpret_cast<uint16_t*>(dst_y_c), kWidth,        \
                          reinterpret_cast<uint16_t*>(dst_uv_c),               \
                          kStrideUV * 2, kWidth, NEG kHeight);                 \
    MaskCpuFlags(benchmark_cpu_info_);                                         \
    for (int i = 0; i < benchmark_iterations_; ++i) {                          \
      FMT_A##To##FMT_PLANAR(src_argb + OFF, kStride,                           \
                            reinterpret_cast<uint16_t*>(dst_y_opt), kWidth,    \
                            reinterpret_cast<uint16_t*>(dst_uv_opt),           \
                            kStrideUV * 2, kWidth, NEG kHeight);               \
    }                                                                          \
    const uint16_t* y_c = reinterpret_cast<const uint16_t*>(dst_y_c);          \
    const uint16_t* y_opt = reinterpret_cast<const uint16_t*>(dst_y_opt);      \
    const uint16_t* uv_c = reinterpret_cast<const uint16_t*>(dst_uv_c);        \
    const uint16_t* uv_opt = reinterpret_cast<const uint16_t*>(dst_uv_opt);    \
    for (int i = 0; i < kHeight; ++i) {                                        \
      for (int j = 0; j < kWidth; ++j) {                                       \
        ASSERT_EQ(y_c[i * kWidth + j], y_opt[i * kWidth + j]);                 \
      }                                                                        \
    }                                                                          \
    for (int i = 0; i < kHeightUV; ++i) {                                      \
      for (int j = 0; j < kStrideUV * 2; ++j) {                                \
        ASSERT_EQ(uv_c[i * kStrideUV * 2 + j], uv_opt[i * kStrideUV * 2 + j]); \
      }                                                                        \
    }                                                                          \
    free_aligned_buffer_page_end(dst_y_c);                                     \
    free_aligned_buffer_page_end(dst_uv_c);                                    \
    free_aligned_buffer_page_end(dst_y_opt);                                   \
    free_aligned_buffer_page_end(dst_uv_opt);                                  \
    free_aligned_buffer_page_end(src_argb);                                    \
  }

#if defined(ENABLE_FULL_TESTS)
#define TESTATOBP16(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y) \
  TESTATOBPI16(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
               benchmark_width_ + 1, _Any, +, 0)                           \
  TESTATOBPI16(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
               benchmark_width_, _Unaligned, +, 2)                         \
  TESTATOBPI16(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
               benchmark_width_, _Invert, -, 0)                            \
  TESTATOBPI16(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
               benchmark_width_, _Opt, +, 0)
#else
#define TESTATOBP16(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y) \
  TESTATOBPI16(FMT_A, SUB_A, BPP_A, FMT_PLANAR, SUBSAMP_X, SUBSAMP_Y,      \
               benchmark_width_, _Opt, +, 0)
#endif

TESTATOBP16(ARGB, 1, 4, P010, 2, 2)
TESTATOBP16(ARGB, 1, 4, P210, 2, 1)
TESTATOBP16(ARGB, 1, 4, P410, 1, 1)

#define TESTATOBPMATRIX16(FMT_A, BPP_A, FMT_B, SUBSAMP_X, SUBSAMP_Y)          \
  TEST_F(LibYUVConvertTest, Test##FMT_A##To##FMT_B##Matrix) {                 \
    const int kWidth = 16;                                                    \
    const int kHeight = 16;                                                   \
    const int kStrideUV = SUBSAMPLE(kWidth, SUBSAMP_X);                       \
    const int kHeightUV = SUBSAMPLE(kHeight, SUBSAMP_Y);                      \
    align_buffer_page_end(src_argb, kWidth * kHeight * BPP_A);                \
    align_buffer_page_end(dst_y, kWidth * kHeight * 2);                       \
    align_buffer_page_end(dst_uv, kStrideUV * 2 * kHeightUV * 2);             \
    align_buffer_page_end(ref_y, kWidth * kHeight * 2);                       \
    align_buffer_page_end(ref_uv, kStrideUV * 2 * kHeightUV * 2);             \
                                                                              \
    MemRandomize(src_argb, kWidth * kHeight * BPP_A);                         \
                                                                              \
    FMT_A##To##FMT_B##Matrix(                                                 \
        src_argb, kWidth * BPP_A, reinterpret_cast<uint16_t*>(dst_y), kWidth, \
        reinterpret_cast<uint16_t*>(dst_uv), kStrideUV * 2,                   \
        &kArgbI601Constants, kWidth, kHeight);                                \
    FMT_A##To##FMT_B(                                                         \
        src_argb, kWidth * BPP_A, reinterpret_cast<uint16_t*>(ref_y), kWidth, \
        reinterpret_cast<uint16_t*>(ref_uv), kStrideUV * 2, kWidth, kHeight); \
    const uint16_t* y = reinterpret_cast<const uint16_t*>(dst_y);             \
    const uint16_t* y_ref = reinterpret_cast<const uint16_t*>(ref_y);         \
    const uint16_t* uv = reinterpret_cast<const uint16_t*>(dst_uv);           \
    const uint16_t* uv_ref = reinterpret_cast<const uint16_t*>(ref_uv);       \
    for (int i = 0; i < kWidth * kHeight; ++i) {                              \
      ASSERT_EQ(y[i], y_ref[i]);                                              \
    }                                                                         \
    for (int i = 0; i < kStrideUV * 2 * kHeightUV; ++i) {                     \
      ASSERT_EQ(uv[i], uv_ref[i]);                                            \
    }                                                                         \
                                                                              \
    free_aligned_buffer_page_end(src_argb);                                   \
    free_aligned_buffer_page_end(dst_y);                                      \
    free_aligned_buffer_page_end(dst_uv);                                     \
    free_aligned_buffer_page_end(ref_y);                                      \
    free_aligned_buffer_page_end(ref_uv);                                     \
  }

TESTATOBPMATRIX16(ARGB, 4, P010, 2, 2)
TESTATOBPMATRIX16(ARGB, 4, P210, 2, 1)
TESTATOBPMATRIX16(ARGB, 4, P410, 1, 1)

#define TESTATOBP16FROM8(FMT_A, FMT_16, FMT_8, SUBSAMP_X, SUBSAMP_Y)        \
  TEST_F(LibYUVConvertTest, Test##FMT_A##To##FMT_16##From##FMT_8) {         \
    const int kWidth = 16;                                                  \
    const int kHeight = 16;                                                 \
    const int kStrideUV = SUBSAMPLE(kWidth, SUBSAMP_X);                     \
    const int kHeightUV = SUBSAMPLE(kHeight, SUBSAMP_Y);                    \
    align_buffer_page_end(src_argb, kWidth * kHeight * 4);                  \
    align_buffer_page_end(dst8_y, kWidth * kHeight);                        \
    align_buffer_page_end(dst8_uv, kStrideUV * 2 * kHeightUV);              \
    align_buffer_page_end(dst16_y, kWidth * kHeight * 2);                   \
    align_buffer_page_end(dst16_uv, kStrideUV * 2 * kHeightUV * 2);         \
    MemRandomize(src_argb, kWidth * kHeight * 4);                           \
    FMT_A##To##FMT_8(src_argb, kWidth * 4, dst8_y, kWidth, dst8_uv,         \
                     kStrideUV * 2, kWidth, kHeight);                       \
    FMT_A##To##FMT_16(src_argb, kWidth * 4,                                 \
                      reinterpret_cast<uint16_t*>(dst16_y), kWidth,         \
                      reinterpret_cast<uint16_t*>(dst16_uv), kStrideUV * 2, \
                      kWidth, kHeight);                                     \
    const uint16_t* y16 = reinterpret_cast<const uint16_t*>(dst16_y);       \
    const uint16_t* uv16 = reinterpret_cast<const uint16_t*>(dst16_uv);     \
    for (int i = 0; i < kWidth * kHeight; ++i) {                            \
      ASSERT_EQ(y16[i], static_cast<uint16_t>(                              \
                            ((dst8_y[i] * 1024u * 0x0101u) >> 16) << 6));   \
    }                                                                       \
    for (int i = 0; i < kStrideUV * 2 * kHeightUV; ++i) {                   \
      ASSERT_EQ(uv16[i], static_cast<uint16_t>(                             \
                             ((dst8_uv[i] * 1024u * 0x0101u) >> 16) << 6)); \
    }                                                                       \
    free_aligned_buffer_page_end(src_argb);                                 \
    free_aligned_buffer_page_end(dst8_y);                                   \
    free_aligned_buffer_page_end(dst8_uv);                                  \
    free_aligned_buffer_page_end(dst16_y);                                  \
    free_aligned_buffer_page_end(dst16_uv);                                 \
  }

TESTATOBP16FROM8(ARGB, P010, NV12, 2, 2)
TESTATOBP16FROM8(ARGB, P210, NV16, 2, 1)
TESTATOBP16FROM8(ARGB, P410, NV24, 1, 1)

#define TESTATOBP16TRANSITIVE(FMT_A, FMT_I, FMT_P, SUBSAMP_X, SUBSAMP_Y)       \
  TEST_F(LibYUVConvertTest, Test##FMT_A##To##FMT_P##Transitive) {              \
    const int kWidth = benchmark_width_ | 1;                                   \
    const int kHeight = benchmark_height_;                                     \
    const int kWidthUV = SUBSAMPLE(kWidth, SUBSAMP_X);                         \
    const int kHeightUV = SUBSAMPLE(kHeight, SUBSAMP_Y);                       \
    const int kYSize = kWidth * kHeight;                                       \
    const int kUVSize = kWidthUV * kHeightUV;                                  \
    align_buffer_page_end(src_argb, kYSize * 4);                               \
    align_buffer_page_end(dst_p_y, kYSize * 2);                                \
    align_buffer_page_end(dst_p_uv, kUVSize * 2 * 2);                          \
    align_buffer_page_end(ref_y, kYSize);                                      \
    align_buffer_page_end(ref_u, kUVSize);                                     \
    align_buffer_page_end(ref_v, kUVSize);                                     \
    align_buffer_page_end(ref_p_y, kYSize * 2);                                \
    align_buffer_page_end(ref_p_uv, kUVSize * 2 * 2);                          \
    uint16_t* dst_p_y16 = reinterpret_cast<uint16_t*>(dst_p_y);                \
    uint16_t* dst_p_uv16 = reinterpret_cast<uint16_t*>(dst_p_uv);              \
    uint16_t* ref_p_y16 = reinterpret_cast<uint16_t*>(ref_p_y);                \
    uint16_t* ref_p_uv16 = reinterpret_cast<uint16_t*>(ref_p_uv);              \
    MemRandomize(src_argb, kYSize * 4);                                        \
    memset(dst_p_y, 1, kYSize * 2);                                            \
    memset(dst_p_uv, 2, kUVSize * 2 * 2);                                      \
    memset(ref_y, 3, kYSize);                                                  \
    memset(ref_u, 4, kUVSize);                                                 \
    memset(ref_v, 5, kUVSize);                                                 \
    memset(ref_p_y, 6, kYSize * 2);                                            \
    memset(ref_p_uv, 7, kUVSize * 2 * 2);                                      \
    EXPECT_EQ(0, FMT_A##To##FMT_P(src_argb, kWidth * 4, dst_p_y16, kWidth,     \
                                  dst_p_uv16, kWidthUV * 2, kWidth, kHeight)); \
    EXPECT_EQ(0,                                                               \
              FMT_A##To##FMT_I(src_argb, kWidth * 4, ref_y, kWidth, ref_u,     \
                               kWidthUV, ref_v, kWidthUV, kWidth, kHeight));   \
    EXPECT_EQ(0, FMT_I##To##FMT_P(ref_y, kWidth, ref_u, kWidthUV, ref_v,       \
                                  kWidthUV, ref_p_y16, kWidth, ref_p_uv16,     \
                                  kWidthUV * 2, kWidth, kHeight));             \
    for (int i = 0; i < kYSize; ++i) {                                         \
      ASSERT_EQ(dst_p_y16[i], ref_p_y16[i]);                                   \
    }                                                                          \
    for (int i = 0; i < kUVSize * 2; ++i) {                                    \
      ASSERT_EQ(dst_p_uv16[i], ref_p_uv16[i]);                                 \
    }                                                                          \
    free_aligned_buffer_page_end(src_argb);                                    \
    free_aligned_buffer_page_end(dst_p_y);                                     \
    free_aligned_buffer_page_end(dst_p_uv);                                    \
    free_aligned_buffer_page_end(ref_y);                                       \
    free_aligned_buffer_page_end(ref_u);                                       \
    free_aligned_buffer_page_end(ref_v);                                       \
    free_aligned_buffer_page_end(ref_p_y);                                     \
    free_aligned_buffer_page_end(ref_p_uv);                                    \
  }

TESTATOBP16TRANSITIVE(ARGB, I420, P010, 2, 2)
TESTATOBP16TRANSITIVE(ARGB, I422, P210, 2, 1)
TESTATOBP16TRANSITIVE(ARGB, I444, P410, 1, 1)

#if !defined(LEAN_TESTS)

#ifdef HAVE_JPEG
TEST_F(LibYUVConvertTest, ValidateJpeg) {
  const int kOff = 10;
  const int kMinJpeg = 64;
  const int kImageSize = benchmark_width_ * benchmark_height_ >= kMinJpeg
                             ? benchmark_width_ * benchmark_height_
                             : kMinJpeg;
  const int kSize = kImageSize + kOff;
  align_buffer_page_end(orig_pixels, kSize);

  // No SOI or EOI. Expect fail.
  memset(orig_pixels, 0, kSize);
  ASSERT_FALSE(ValidateJpeg(orig_pixels, kSize));

  // Test special value that matches marker start.
  memset(orig_pixels, 0xff, kSize);
  ASSERT_FALSE(ValidateJpeg(orig_pixels, kSize));

  // EOI, SOI. Expect pass.
  orig_pixels[0] = 0xff;
  orig_pixels[1] = 0xd8;  // SOI.
  orig_pixels[2] = 0xff;
  orig_pixels[kSize - kOff + 0] = 0xff;
  orig_pixels[kSize - kOff + 1] = 0xd9;  // EOI.
  for (int times = 0; times < benchmark_iterations_; ++times) {
    ASSERT_TRUE(ValidateJpeg(orig_pixels, kSize));
  }
  free_aligned_buffer_page_end(orig_pixels);
}

TEST_F(LibYUVConvertTest, ValidateJpegLarge) {
  const int kOff = 10;
  const int kMinJpeg = 64;
  const int kImageSize = benchmark_width_ * benchmark_height_ >= kMinJpeg
                             ? benchmark_width_ * benchmark_height_
                             : kMinJpeg;
  const int kSize = kImageSize + kOff;
  const int kMultiple = 10;
  const int kBufSize = kImageSize * kMultiple + kOff;
  align_buffer_page_end(orig_pixels, kBufSize);

  // No SOI or EOI. Expect fail.
  memset(orig_pixels, 0, kBufSize);
  ASSERT_FALSE(ValidateJpeg(orig_pixels, kBufSize));

  // EOI, SOI. Expect pass.
  orig_pixels[0] = 0xff;
  orig_pixels[1] = 0xd8;  // SOI.
  orig_pixels[2] = 0xff;
  orig_pixels[kSize - kOff + 0] = 0xff;
  orig_pixels[kSize - kOff + 1] = 0xd9;  // EOI.
  for (int times = 0; times < benchmark_iterations_; ++times) {
    ASSERT_TRUE(ValidateJpeg(orig_pixels, kBufSize));
  }
  free_aligned_buffer_page_end(orig_pixels);
}

TEST_F(LibYUVConvertTest, InvalidateJpeg) {
  const int kOff = 10;
  const int kMinJpeg = 64;
  const int kImageSize = benchmark_width_ * benchmark_height_ >= kMinJpeg
                             ? benchmark_width_ * benchmark_height_
                             : kMinJpeg;
  const int kSize = kImageSize + kOff;
  align_buffer_page_end(orig_pixels, kSize);

  // NULL pointer. Expect fail.
  ASSERT_FALSE(ValidateJpeg(NULL, kSize));

  // Negative size. Expect fail.
  ASSERT_FALSE(ValidateJpeg(orig_pixels, -1));

  // Too large size. Expect fail.
  ASSERT_FALSE(ValidateJpeg(orig_pixels, 0xfb000000ull));

  // No SOI or EOI. Expect fail.
  memset(orig_pixels, 0, kSize);
  ASSERT_FALSE(ValidateJpeg(orig_pixels, kSize));

  // SOI but no EOI. Expect fail.
  orig_pixels[0] = 0xff;
  orig_pixels[1] = 0xd8;  // SOI.
  orig_pixels[2] = 0xff;
  for (int times = 0; times < benchmark_iterations_; ++times) {
    ASSERT_FALSE(ValidateJpeg(orig_pixels, kSize));
  }

  // EOI but no SOI. Expect fail.
  orig_pixels[0] = 0;
  orig_pixels[1] = 0;
  orig_pixels[kSize - kOff + 0] = 0xff;
  orig_pixels[kSize - kOff + 1] = 0xd9;  // EOI.
  ASSERT_FALSE(ValidateJpeg(orig_pixels, kSize));

  free_aligned_buffer_page_end(orig_pixels);
}

TEST_F(LibYUVConvertTest, FuzzJpeg) {
  // SOI but no EOI. Expect fail.
  for (int times = 0; times < benchmark_iterations_; ++times) {
    const int kSize = fastrand() % 5000 + 3;
    align_buffer_page_end(orig_pixels, kSize);
    MemRandomize(orig_pixels, kSize);

    // Add SOI so frame will be scanned.
    orig_pixels[0] = 0xff;
    orig_pixels[1] = 0xd8;  // SOI.
    orig_pixels[2] = 0xff;
    orig_pixels[kSize - 1] = 0xff;
    ValidateJpeg(orig_pixels,
                 kSize);  // Failure normally expected.
    free_aligned_buffer_page_end(orig_pixels);
  }
}

// Test data created in GIMP.  In export jpeg, disable
// thumbnails etc, choose a subsampling, and use low quality
// (50) to keep size small. Generated with xxd -i test.jpg
// test 0 is J400
static const uint8_t kTest0Jpg[] = {
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
    0x00, 0x10, 0x0b, 0x0c, 0x0e, 0x0c, 0x0a, 0x10, 0x0e, 0x0d, 0x0e, 0x12,
    0x11, 0x10, 0x13, 0x18, 0x28, 0x1a, 0x18, 0x16, 0x16, 0x18, 0x31, 0x23,
    0x25, 0x1d, 0x28, 0x3a, 0x33, 0x3d, 0x3c, 0x39, 0x33, 0x38, 0x37, 0x40,
    0x48, 0x5c, 0x4e, 0x40, 0x44, 0x57, 0x45, 0x37, 0x38, 0x50, 0x6d, 0x51,
    0x57, 0x5f, 0x62, 0x67, 0x68, 0x67, 0x3e, 0x4d, 0x71, 0x79, 0x70, 0x64,
    0x78, 0x5c, 0x65, 0x67, 0x63, 0xff, 0xc2, 0x00, 0x0b, 0x08, 0x00, 0x10,
    0x00, 0x20, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x17, 0x00, 0x01,
    0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x03, 0x04, 0x01, 0x02, 0xff, 0xda, 0x00, 0x08, 0x01,
    0x01, 0x00, 0x00, 0x00, 0x01, 0x43, 0x7e, 0xa7, 0x97, 0x57, 0xff, 0xc4,
    0x00, 0x1b, 0x10, 0x00, 0x03, 0x00, 0x02, 0x03, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x11, 0x00, 0x03,
    0x10, 0x12, 0x13, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x01, 0x05,
    0x02, 0x3b, 0xc0, 0x6f, 0x66, 0x76, 0x56, 0x23, 0x87, 0x99, 0x0d, 0x26,
    0x62, 0xf6, 0xbf, 0xff, 0xc4, 0x00, 0x1e, 0x10, 0x00, 0x02, 0x01, 0x03,
    0x05, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x11, 0x21, 0x02, 0x12, 0x32, 0x10, 0x31, 0x71, 0x81, 0xa1, 0xff,
    0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x06, 0x3f, 0x02, 0x4b, 0xb3, 0x28,
    0x32, 0xd2, 0xed, 0xf9, 0x1d, 0x3e, 0x13, 0x51, 0x73, 0x83, 0xff, 0xc4,
    0x00, 0x1c, 0x10, 0x01, 0x01, 0x01, 0x00, 0x02, 0x03, 0x01, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x11, 0x00, 0x21, 0x51,
    0x31, 0x61, 0x81, 0xf0, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x01,
    0x3f, 0x21, 0x65, 0x6e, 0x31, 0x86, 0x28, 0xf9, 0x30, 0xdc, 0x27, 0xdb,
    0xa9, 0x01, 0xf3, 0xde, 0x02, 0xa0, 0xed, 0x1e, 0x34, 0x68, 0x23, 0xf9,
    0xc6, 0x48, 0x5d, 0x7a, 0x35, 0x02, 0xf5, 0x6f, 0xff, 0xda, 0x00, 0x08,
    0x01, 0x01, 0x00, 0x00, 0x00, 0x10, 0x35, 0xff, 0xc4, 0x00, 0x1f, 0x10,
    0x01, 0x00, 0x02, 0x01, 0x04, 0x03, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x11, 0x31, 0x41, 0x61, 0x71, 0x91,
    0x21, 0x81, 0xd1, 0xb1, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x01,
    0x3f, 0x10, 0x0b, 0x30, 0xe9, 0x58, 0xbe, 0x1a, 0xfd, 0x88, 0xab, 0x8b,
    0x34, 0x74, 0x80, 0x4b, 0xb5, 0xd5, 0xab, 0xcd, 0x46, 0x96, 0x2e, 0xec,
    0xbd, 0xaa, 0x78, 0x47, 0x5c, 0x47, 0xa7, 0x30, 0x49, 0xad, 0x88, 0x7c,
    0x40, 0x74, 0x30, 0xff, 0x00, 0x23, 0x1d, 0x03, 0x0b, 0xb7, 0xd4, 0xff,
    0xd9};
static const size_t kTest0JpgLen = 421;

// test 1 is J444
static const uint8_t kTest1Jpg[] = {
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
    0x00, 0x10, 0x0b, 0x0c, 0x0e, 0x0c, 0x0a, 0x10, 0x0e, 0x0d, 0x0e, 0x12,
    0x11, 0x10, 0x13, 0x18, 0x28, 0x1a, 0x18, 0x16, 0x16, 0x18, 0x31, 0x23,
    0x25, 0x1d, 0x28, 0x3a, 0x33, 0x3d, 0x3c, 0x39, 0x33, 0x38, 0x37, 0x40,
    0x48, 0x5c, 0x4e, 0x40, 0x44, 0x57, 0x45, 0x37, 0x38, 0x50, 0x6d, 0x51,
    0x57, 0x5f, 0x62, 0x67, 0x68, 0x67, 0x3e, 0x4d, 0x71, 0x79, 0x70, 0x64,
    0x78, 0x5c, 0x65, 0x67, 0x63, 0xff, 0xdb, 0x00, 0x43, 0x01, 0x11, 0x12,
    0x12, 0x18, 0x15, 0x18, 0x2f, 0x1a, 0x1a, 0x2f, 0x63, 0x42, 0x38, 0x42,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0xff, 0xc2, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x20, 0x03,
    0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xc4, 0x00,
    0x17, 0x00, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03, 0x04, 0x01, 0x02, 0xff, 0xc4,
    0x00, 0x16, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x02, 0x01, 0x03, 0xff, 0xda,
    0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x10, 0x03, 0x10, 0x00, 0x00, 0x01,
    0x40, 0x8f, 0x26, 0xe8, 0xf4, 0xcc, 0xf9, 0x69, 0x2b, 0x1b, 0x2a, 0xcb,
    0xff, 0xc4, 0x00, 0x1b, 0x10, 0x00, 0x03, 0x00, 0x02, 0x03, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x11,
    0x00, 0x03, 0x10, 0x12, 0x13, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00,
    0x01, 0x05, 0x02, 0x3b, 0x80, 0x6f, 0x56, 0x76, 0x56, 0x23, 0x87, 0x99,
    0x0d, 0x26, 0x62, 0xf6, 0xbf, 0xff, 0xc4, 0x00, 0x19, 0x11, 0x01, 0x00,
    0x03, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x01, 0x00, 0x10, 0x11, 0x02, 0x12, 0xff, 0xda, 0x00, 0x08,
    0x01, 0x03, 0x01, 0x01, 0x3f, 0x01, 0xf1, 0x00, 0x27, 0x45, 0xbb, 0x31,
    0xaf, 0xff, 0xc4, 0x00, 0x1a, 0x11, 0x00, 0x02, 0x03, 0x01, 0x01, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01,
    0x02, 0x10, 0x11, 0x41, 0x12, 0xff, 0xda, 0x00, 0x08, 0x01, 0x02, 0x01,
    0x01, 0x3f, 0x01, 0xf6, 0x4b, 0x5f, 0x48, 0xb3, 0x69, 0x63, 0x35, 0x72,
    0xbf, 0xff, 0xc4, 0x00, 0x1e, 0x10, 0x00, 0x02, 0x01, 0x03, 0x05, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x11,
    0x21, 0x02, 0x12, 0x32, 0x10, 0x31, 0x71, 0x81, 0xa1, 0xff, 0xda, 0x00,
    0x08, 0x01, 0x01, 0x00, 0x06, 0x3f, 0x02, 0x4b, 0xb3, 0x28, 0x32, 0xd2,
    0xed, 0xf9, 0x1d, 0x3e, 0x13, 0x51, 0x73, 0x83, 0xff, 0xc4, 0x00, 0x1c,
    0x10, 0x01, 0x01, 0x01, 0x00, 0x02, 0x03, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x11, 0x00, 0x21, 0x51, 0x31, 0x61,
    0x81, 0xf0, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x01, 0x3f, 0x21,
    0x75, 0x6e, 0x31, 0x94, 0x28, 0xf9, 0x30, 0xdc, 0x27, 0xdb, 0xa9, 0x01,
    0xf3, 0xde, 0x02, 0xa0, 0xed, 0x1e, 0x34, 0x68, 0x23, 0xf9, 0xc6, 0x48,
    0x5d, 0x7a, 0x35, 0x02, 0xf5, 0x6f, 0xff, 0xda, 0x00, 0x0c, 0x03, 0x01,
    0x00, 0x02, 0x00, 0x03, 0x00, 0x00, 0x00, 0x10, 0x26, 0x61, 0xd4, 0xff,
    0xc4, 0x00, 0x1a, 0x11, 0x00, 0x03, 0x01, 0x00, 0x03, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x11, 0x21,
    0x31, 0x41, 0x51, 0xff, 0xda, 0x00, 0x08, 0x01, 0x03, 0x01, 0x01, 0x3f,
    0x10, 0x54, 0xa8, 0xbf, 0x50, 0x87, 0xb0, 0x9d, 0x8b, 0xc4, 0x6a, 0x26,
    0x6b, 0x2a, 0x9c, 0x1f, 0xff, 0xc4, 0x00, 0x18, 0x11, 0x01, 0x01, 0x01,
    0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x01, 0x00, 0x11, 0x21, 0x51, 0xff, 0xda, 0x00, 0x08, 0x01, 0x02,
    0x01, 0x01, 0x3f, 0x10, 0x70, 0xe1, 0x3e, 0xd1, 0x8e, 0x0d, 0xe1, 0xb5,
    0xd5, 0x91, 0x76, 0x43, 0x82, 0x45, 0x4c, 0x7b, 0x7f, 0xff, 0xc4, 0x00,
    0x1f, 0x10, 0x01, 0x00, 0x02, 0x01, 0x04, 0x03, 0x01, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x11, 0x31, 0x41, 0x61,
    0x71, 0x91, 0x21, 0x81, 0xd1, 0xb1, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01,
    0x00, 0x01, 0x3f, 0x10, 0x1b, 0x30, 0xe9, 0x58, 0xbe, 0x1a, 0xfd, 0x8a,
    0xeb, 0x8b, 0x34, 0x74, 0x80, 0x4b, 0xb5, 0xd5, 0xab, 0xcd, 0x46, 0x96,
    0x2e, 0xec, 0xbd, 0xaa, 0x78, 0x47, 0x5c, 0x47, 0xa7, 0x30, 0x49, 0xad,
    0x88, 0x7c, 0x40, 0x74, 0x30, 0xff, 0x00, 0x23, 0x1d, 0x03, 0x0b, 0xb7,
    0xd4, 0xff, 0xd9};
static const size_t kTest1JpgLen = 735;

// test 2 is J420
static const uint8_t kTest2Jpg[] = {
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
    0x00, 0x10, 0x0b, 0x0c, 0x0e, 0x0c, 0x0a, 0x10, 0x0e, 0x0d, 0x0e, 0x12,
    0x11, 0x10, 0x13, 0x18, 0x28, 0x1a, 0x18, 0x16, 0x16, 0x18, 0x31, 0x23,
    0x25, 0x1d, 0x28, 0x3a, 0x33, 0x3d, 0x3c, 0x39, 0x33, 0x38, 0x37, 0x40,
    0x48, 0x5c, 0x4e, 0x40, 0x44, 0x57, 0x45, 0x37, 0x38, 0x50, 0x6d, 0x51,
    0x57, 0x5f, 0x62, 0x67, 0x68, 0x67, 0x3e, 0x4d, 0x71, 0x79, 0x70, 0x64,
    0x78, 0x5c, 0x65, 0x67, 0x63, 0xff, 0xdb, 0x00, 0x43, 0x01, 0x11, 0x12,
    0x12, 0x18, 0x15, 0x18, 0x2f, 0x1a, 0x1a, 0x2f, 0x63, 0x42, 0x38, 0x42,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0xff, 0xc2, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x20, 0x03,
    0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xc4, 0x00,
    0x18, 0x00, 0x00, 0x02, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03, 0x05, 0x01, 0x02, 0x04, 0xff,
    0xc4, 0x00, 0x16, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03, 0x01, 0x02, 0xff,
    0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x10, 0x03, 0x10, 0x00, 0x00,
    0x01, 0x20, 0xe7, 0x28, 0xa3, 0x0b, 0x2e, 0x2d, 0xcf, 0xff, 0xc4, 0x00,
    0x1b, 0x10, 0x00, 0x03, 0x00, 0x02, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x11, 0x00, 0x03, 0x10,
    0x12, 0x13, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x01, 0x05, 0x02,
    0x3b, 0x80, 0x6f, 0x56, 0x76, 0x56, 0x23, 0x87, 0x99, 0x0d, 0x26, 0x62,
    0xf6, 0xbf, 0xff, 0xc4, 0x00, 0x17, 0x11, 0x01, 0x00, 0x03, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x01, 0x11, 0x21, 0xff, 0xda, 0x00, 0x08, 0x01, 0x03, 0x01, 0x01, 0x3f,
    0x01, 0xc8, 0x53, 0xff, 0xc4, 0x00, 0x16, 0x11, 0x01, 0x01, 0x01, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x11, 0x32, 0xff, 0xda, 0x00, 0x08, 0x01, 0x02, 0x01, 0x01, 0x3f,
    0x01, 0xd2, 0xc7, 0xff, 0xc4, 0x00, 0x1e, 0x10, 0x00, 0x02, 0x01, 0x03,
    0x05, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x11, 0x21, 0x02, 0x12, 0x32, 0x10, 0x31, 0x71, 0x81, 0xa1, 0xff,
    0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x06, 0x3f, 0x02, 0x4b, 0xb3, 0x28,
    0x32, 0xd2, 0xed, 0xf9, 0x1d, 0x3e, 0x13, 0x51, 0x73, 0x83, 0xff, 0xc4,
    0x00, 0x1c, 0x10, 0x01, 0x01, 0x01, 0x00, 0x02, 0x03, 0x01, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x11, 0x00, 0x21, 0x51,
    0x31, 0x61, 0x81, 0xf0, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x01,
    0x3f, 0x21, 0x75, 0x6e, 0x31, 0x94, 0x28, 0xf9, 0x30, 0xdc, 0x27, 0xdb,
    0xa9, 0x01, 0xf3, 0xde, 0x02, 0xa0, 0xed, 0x1e, 0x34, 0x68, 0x23, 0xf9,
    0xc6, 0x48, 0x5d, 0x7a, 0x35, 0x02, 0xf5, 0x6f, 0xff, 0xda, 0x00, 0x0c,
    0x03, 0x01, 0x00, 0x02, 0x00, 0x03, 0x00, 0x00, 0x00, 0x10, 0x13, 0x5f,
    0xff, 0xc4, 0x00, 0x17, 0x11, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x11,
    0x21, 0xff, 0xda, 0x00, 0x08, 0x01, 0x03, 0x01, 0x01, 0x3f, 0x10, 0x0e,
    0xa1, 0x3a, 0x76, 0xff, 0xc4, 0x00, 0x17, 0x11, 0x01, 0x01, 0x01, 0x01,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x21, 0x11, 0xff, 0xda, 0x00, 0x08, 0x01, 0x02, 0x01, 0x01,
    0x3f, 0x10, 0x57, 0x0b, 0x08, 0x70, 0xdb, 0xff, 0xc4, 0x00, 0x1f, 0x10,
    0x01, 0x00, 0x02, 0x01, 0x04, 0x03, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x11, 0x31, 0x41, 0x61, 0x71, 0x91,
    0x21, 0x81, 0xd1, 0xb1, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x01,
    0x3f, 0x10, 0x1b, 0x30, 0xe9, 0x58, 0xbe, 0x1a, 0xfd, 0x8a, 0xeb, 0x8b,
    0x34, 0x74, 0x80, 0x4b, 0xb5, 0xd5, 0xab, 0xcd, 0x46, 0x96, 0x2e, 0xec,
    0xbd, 0xaa, 0x78, 0x47, 0x5c, 0x47, 0xa7, 0x30, 0x49, 0xad, 0x88, 0x7c,
    0x40, 0x74, 0x30, 0xff, 0x00, 0x23, 0x1d, 0x03, 0x0b, 0xb7, 0xd4, 0xff,
    0xd9};
static const size_t kTest2JpgLen = 685;

// test 3 is J422
static const uint8_t kTest3Jpg[] = {
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
    0x00, 0x10, 0x0b, 0x0c, 0x0e, 0x0c, 0x0a, 0x10, 0x0e, 0x0d, 0x0e, 0x12,
    0x11, 0x10, 0x13, 0x18, 0x28, 0x1a, 0x18, 0x16, 0x16, 0x18, 0x31, 0x23,
    0x25, 0x1d, 0x28, 0x3a, 0x33, 0x3d, 0x3c, 0x39, 0x33, 0x38, 0x37, 0x40,
    0x48, 0x5c, 0x4e, 0x40, 0x44, 0x57, 0x45, 0x37, 0x38, 0x50, 0x6d, 0x51,
    0x57, 0x5f, 0x62, 0x67, 0x68, 0x67, 0x3e, 0x4d, 0x71, 0x79, 0x70, 0x64,
    0x78, 0x5c, 0x65, 0x67, 0x63, 0xff, 0xdb, 0x00, 0x43, 0x01, 0x11, 0x12,
    0x12, 0x18, 0x15, 0x18, 0x2f, 0x1a, 0x1a, 0x2f, 0x63, 0x42, 0x38, 0x42,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0xff, 0xc2, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x20, 0x03,
    0x01, 0x21, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xc4, 0x00,
    0x17, 0x00, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03, 0x04, 0x01, 0x02, 0xff, 0xc4,
    0x00, 0x17, 0x01, 0x00, 0x03, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x00, 0xff,
    0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x10, 0x03, 0x10, 0x00, 0x00,
    0x01, 0x43, 0x8d, 0x1f, 0xa2, 0xb3, 0xca, 0x1b, 0x57, 0x0f, 0xff, 0xc4,
    0x00, 0x1b, 0x10, 0x00, 0x03, 0x00, 0x02, 0x03, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x11, 0x00, 0x03,
    0x10, 0x12, 0x13, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x01, 0x05,
    0x02, 0x3b, 0x80, 0x6f, 0x56, 0x76, 0x56, 0x23, 0x87, 0x99, 0x0d, 0x26,
    0x62, 0xf6, 0xbf, 0xff, 0xc4, 0x00, 0x19, 0x11, 0x00, 0x02, 0x03, 0x01,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x01, 0x02, 0x10, 0x11, 0x21, 0xff, 0xda, 0x00, 0x08, 0x01, 0x03,
    0x01, 0x01, 0x3f, 0x01, 0x51, 0xce, 0x8c, 0x75, 0xff, 0xc4, 0x00, 0x18,
    0x11, 0x00, 0x03, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x61, 0x21, 0xff, 0xda,
    0x00, 0x08, 0x01, 0x02, 0x01, 0x01, 0x3f, 0x01, 0xa6, 0xd9, 0x2f, 0x84,
    0xe8, 0xf0, 0xff, 0xc4, 0x00, 0x1e, 0x10, 0x00, 0x02, 0x01, 0x03, 0x05,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x11, 0x21, 0x02, 0x12, 0x32, 0x10, 0x31, 0x71, 0x81, 0xa1, 0xff, 0xda,
    0x00, 0x08, 0x01, 0x01, 0x00, 0x06, 0x3f, 0x02, 0x4b, 0xb3, 0x28, 0x32,
    0xd2, 0xed, 0xf9, 0x1d, 0x3e, 0x13, 0x51, 0x73, 0x83, 0xff, 0xc4, 0x00,
    0x1c, 0x10, 0x01, 0x01, 0x01, 0x00, 0x02, 0x03, 0x01, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x11, 0x00, 0x21, 0x51, 0x31,
    0x61, 0x81, 0xf0, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x01, 0x3f,
    0x21, 0x75, 0x6e, 0x31, 0x94, 0x28, 0xf9, 0x30, 0xdc, 0x27, 0xdb, 0xa9,
    0x01, 0xf3, 0xde, 0x02, 0xa0, 0xed, 0x1e, 0x34, 0x68, 0x23, 0xf9, 0xc6,
    0x48, 0x5d, 0x7a, 0x35, 0x02, 0xf5, 0x6f, 0xff, 0xda, 0x00, 0x0c, 0x03,
    0x01, 0x00, 0x02, 0x00, 0x03, 0x00, 0x00, 0x00, 0x10, 0x2e, 0x45, 0xff,
    0xc4, 0x00, 0x18, 0x11, 0x00, 0x03, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x11, 0x21,
    0x31, 0xff, 0xda, 0x00, 0x08, 0x01, 0x03, 0x01, 0x01, 0x3f, 0x10, 0x53,
    0x50, 0xba, 0x54, 0xc1, 0x67, 0x4f, 0xff, 0xc4, 0x00, 0x18, 0x11, 0x00,
    0x03, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x01, 0x11, 0x21, 0x00, 0x10, 0xff, 0xda, 0x00, 0x08,
    0x01, 0x02, 0x01, 0x01, 0x3f, 0x10, 0x18, 0x81, 0x5c, 0x04, 0x1a, 0xca,
    0x91, 0xbf, 0xff, 0xc4, 0x00, 0x1f, 0x10, 0x01, 0x00, 0x02, 0x01, 0x04,
    0x03, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01,
    0x00, 0x11, 0x31, 0x41, 0x61, 0x71, 0x91, 0x21, 0x81, 0xd1, 0xb1, 0xff,
    0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x01, 0x3f, 0x10, 0x1b, 0x30, 0xe9,
    0x58, 0xbe, 0x1a, 0xfd, 0x8a, 0xeb, 0x8b, 0x34, 0x74, 0x80, 0x4b, 0xb5,
    0xd5, 0xab, 0xcd, 0x46, 0x96, 0x2e, 0xec, 0xbd, 0xaa, 0x78, 0x47, 0x5c,
    0x47, 0xa7, 0x30, 0x49, 0xad, 0x88, 0x7c, 0x40, 0x74, 0x30, 0xff, 0x00,
    0x23, 0x1d, 0x03, 0x0b, 0xb7, 0xd4, 0xff, 0xd9};
static const size_t kTest3JpgLen = 704;

// test 4 is J422 vertical - not supported
static const uint8_t kTest4Jpg[] = {
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
    0x00, 0x10, 0x0b, 0x0c, 0x0e, 0x0c, 0x0a, 0x10, 0x0e, 0x0d, 0x0e, 0x12,
    0x11, 0x10, 0x13, 0x18, 0x28, 0x1a, 0x18, 0x16, 0x16, 0x18, 0x31, 0x23,
    0x25, 0x1d, 0x28, 0x3a, 0x33, 0x3d, 0x3c, 0x39, 0x33, 0x38, 0x37, 0x40,
    0x48, 0x5c, 0x4e, 0x40, 0x44, 0x57, 0x45, 0x37, 0x38, 0x50, 0x6d, 0x51,
    0x57, 0x5f, 0x62, 0x67, 0x68, 0x67, 0x3e, 0x4d, 0x71, 0x79, 0x70, 0x64,
    0x78, 0x5c, 0x65, 0x67, 0x63, 0xff, 0xdb, 0x00, 0x43, 0x01, 0x11, 0x12,
    0x12, 0x18, 0x15, 0x18, 0x2f, 0x1a, 0x1a, 0x2f, 0x63, 0x42, 0x38, 0x42,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63, 0x63,
    0x63, 0x63, 0xff, 0xc2, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x20, 0x03,
    0x01, 0x12, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xc4, 0x00,
    0x18, 0x00, 0x00, 0x02, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04, 0x05, 0x01, 0x02, 0x03, 0xff,
    0xc4, 0x00, 0x16, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x03, 0xff,
    0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x10, 0x03, 0x10, 0x00, 0x00,
    0x01, 0xd2, 0x98, 0xe9, 0x03, 0x0c, 0x00, 0x46, 0x21, 0xd9, 0xff, 0xc4,
    0x00, 0x1b, 0x10, 0x00, 0x03, 0x00, 0x02, 0x03, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x11, 0x00, 0x03,
    0x10, 0x12, 0x13, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x01, 0x05,
    0x02, 0x3b, 0x80, 0x6f, 0x56, 0x76, 0x56, 0x23, 0x87, 0x99, 0x0d, 0x26,
    0x62, 0xf6, 0xbf, 0xff, 0xc4, 0x00, 0x17, 0x11, 0x01, 0x01, 0x01, 0x01,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x11, 0x01, 0x21, 0xff, 0xda, 0x00, 0x08, 0x01, 0x03, 0x01, 0x01,
    0x3f, 0x01, 0x98, 0xb1, 0xbd, 0x47, 0xff, 0xc4, 0x00, 0x18, 0x11, 0x00,
    0x03, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x01, 0x12, 0x11, 0x21, 0xff, 0xda, 0x00, 0x08,
    0x01, 0x02, 0x01, 0x01, 0x3f, 0x01, 0xb6, 0x35, 0xa2, 0xe1, 0x47, 0xff,
    0xc4, 0x00, 0x1e, 0x10, 0x00, 0x02, 0x01, 0x03, 0x05, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x11, 0x21, 0x02,
    0x12, 0x32, 0x10, 0x31, 0x71, 0x81, 0xa1, 0xff, 0xda, 0x00, 0x08, 0x01,
    0x01, 0x00, 0x06, 0x3f, 0x02, 0x4b, 0xb3, 0x28, 0x32, 0xd2, 0xed, 0xf9,
    0x1d, 0x3e, 0x13, 0x51, 0x73, 0x83, 0xff, 0xc4, 0x00, 0x1c, 0x10, 0x01,
    0x01, 0x01, 0x00, 0x02, 0x03, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x01, 0x11, 0x00, 0x21, 0x51, 0x31, 0x61, 0x81, 0xf0,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x01, 0x3f, 0x21, 0x75, 0x6e,
    0x31, 0x94, 0x28, 0xf9, 0x30, 0xdc, 0x27, 0xdb, 0xa9, 0x01, 0xf3, 0xde,
    0x02, 0xa0, 0xed, 0x1e, 0x34, 0x68, 0x23, 0xf9, 0xc6, 0x48, 0x5d, 0x7a,
    0x35, 0x02, 0xf5, 0x6f, 0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02,
    0x00, 0x03, 0x00, 0x00, 0x00, 0x10, 0x24, 0xaf, 0xff, 0xc4, 0x00, 0x19,
    0x11, 0x00, 0x03, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x11, 0x51, 0x21, 0x31, 0xff,
    0xda, 0x00, 0x08, 0x01, 0x03, 0x01, 0x01, 0x3f, 0x10, 0x59, 0x11, 0xca,
    0x42, 0x60, 0x9f, 0x69, 0xff, 0xc4, 0x00, 0x19, 0x11, 0x00, 0x02, 0x03,
    0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x01, 0x11, 0x21, 0x31, 0x61, 0xff, 0xda, 0x00, 0x08, 0x01,
    0x02, 0x01, 0x01, 0x3f, 0x10, 0xb0, 0xd7, 0x27, 0x51, 0xb6, 0x41, 0xff,
    0xc4, 0x00, 0x1f, 0x10, 0x01, 0x00, 0x02, 0x01, 0x04, 0x03, 0x01, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x11, 0x31,
    0x41, 0x61, 0x71, 0x91, 0x21, 0x81, 0xd1, 0xb1, 0xff, 0xda, 0x00, 0x08,
    0x01, 0x01, 0x00, 0x01, 0x3f, 0x10, 0x1b, 0x30, 0xe9, 0x58, 0xbe, 0x1a,
    0xfd, 0x8a, 0xeb, 0x8b, 0x34, 0x74, 0x80, 0x4b, 0xb5, 0xd5, 0xab, 0xcd,
    0x46, 0x96, 0x2e, 0xec, 0xbd, 0xaa, 0x78, 0x47, 0x5c, 0x47, 0xa7, 0x30,
    0x49, 0xad, 0x88, 0x7c, 0x40, 0x74, 0x30, 0xff, 0x00, 0x23, 0x1d, 0x03,
    0x0b, 0xb7, 0xd4, 0xff, 0xd9};
static const size_t kTest4JpgLen = 701;

TEST_F(LibYUVConvertTest, TestMJPGSize) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest2Jpg, kTest2JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  printf("test jpeg size %d x %d\n", width, height);
}

TEST_F(LibYUVConvertTest, TestMJPGToI420) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest2Jpg, kTest2JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  int half_width = (width + 1) / 2;
  int half_height = (height + 1) / 2;
  int benchmark_iterations = benchmark_iterations_ * benchmark_width_ *
                             benchmark_height_ / (width * height);
  if (benchmark_iterations < 1) {
    benchmark_iterations = 1;
  }

  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_u, half_width * half_height);
  align_buffer_page_end(dst_v, half_width * half_height);
  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToI420(kTest2Jpg, kTest2JpgLen, dst_y, width, dst_u, half_width,
                     dst_v, half_width, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Test result matches known hash value.
  uint32_t dst_y_hash = HashDjb2(dst_y, width * height, 5381);
  uint32_t dst_u_hash = HashDjb2(dst_u, half_width * half_height, 5381);
  uint32_t dst_v_hash = HashDjb2(dst_v, half_width * half_height, 5381);
  ASSERT_EQ(dst_y_hash, 2682851208u);
  ASSERT_EQ(dst_u_hash, 2501859930u);
  ASSERT_EQ(dst_v_hash, 2126459123u);

  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
}

TEST_F(LibYUVConvertTest, TestMJPGToI420_NV21) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest2Jpg, kTest2JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  int half_width = (width + 1) / 2;
  int half_height = (height + 1) / 2;
  int benchmark_iterations = benchmark_iterations_ * benchmark_width_ *
                             benchmark_height_ / (width * height);
  if (benchmark_iterations < 1) {
    benchmark_iterations = 1;
  }

  // Convert to NV21
  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_vu, half_width * half_height * 2);

  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToNV21(kTest2Jpg, kTest2JpgLen, dst_y, width, dst_vu,
                     half_width * 2, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Convert to I420
  align_buffer_page_end(dst2_y, width * height);
  align_buffer_page_end(dst2_u, half_width * half_height);
  align_buffer_page_end(dst2_v, half_width * half_height);
  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToI420(kTest2Jpg, kTest2JpgLen, dst2_y, width, dst2_u, half_width,
                     dst2_v, half_width, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Convert I420 to NV21
  align_buffer_page_end(dst3_y, width * height);
  align_buffer_page_end(dst3_vu, half_width * half_height * 2);

  I420ToNV21(dst2_y, width, dst2_u, half_width, dst2_v, half_width, dst3_y,
             width, dst3_vu, half_width * 2, width, height);

  for (int i = 0; i < width * height; ++i) {
    ASSERT_EQ(dst_y[i], dst3_y[i]);
  }
  for (int i = 0; i < half_width * half_height * 2; ++i) {
    ASSERT_EQ(dst_vu[i], dst3_vu[i]);
    ASSERT_EQ(dst_vu[i], dst3_vu[i]);
  }

  free_aligned_buffer_page_end(dst3_y);
  free_aligned_buffer_page_end(dst3_vu);

  free_aligned_buffer_page_end(dst2_y);
  free_aligned_buffer_page_end(dst2_u);
  free_aligned_buffer_page_end(dst2_v);

  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_vu);
}

TEST_F(LibYUVConvertTest, TestMJPGToI420_NV12) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest2Jpg, kTest2JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  int half_width = (width + 1) / 2;
  int half_height = (height + 1) / 2;
  int benchmark_iterations = benchmark_iterations_ * benchmark_width_ *
                             benchmark_height_ / (width * height);
  if (benchmark_iterations < 1) {
    benchmark_iterations = 1;
  }

  // Convert to NV12
  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_uv, half_width * half_height * 2);

  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToNV12(kTest2Jpg, kTest2JpgLen, dst_y, width, dst_uv,
                     half_width * 2, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Convert to I420
  align_buffer_page_end(dst2_y, width * height);
  align_buffer_page_end(dst2_u, half_width * half_height);
  align_buffer_page_end(dst2_v, half_width * half_height);
  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToI420(kTest2Jpg, kTest2JpgLen, dst2_y, width, dst2_u, half_width,
                     dst2_v, half_width, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Convert I420 to NV12
  align_buffer_page_end(dst3_y, width * height);
  align_buffer_page_end(dst3_uv, half_width * half_height * 2);

  I420ToNV12(dst2_y, width, dst2_u, half_width, dst2_v, half_width, dst3_y,
             width, dst3_uv, half_width * 2, width, height);

  for (int i = 0; i < width * height; ++i) {
    ASSERT_EQ(dst_y[i], dst3_y[i]);
  }
  for (int i = 0; i < half_width * half_height * 2; ++i) {
    ASSERT_EQ(dst_uv[i], dst3_uv[i]);
    ASSERT_EQ(dst_uv[i], dst3_uv[i]);
  }

  free_aligned_buffer_page_end(dst3_y);
  free_aligned_buffer_page_end(dst3_uv);

  free_aligned_buffer_page_end(dst2_y);
  free_aligned_buffer_page_end(dst2_u);
  free_aligned_buffer_page_end(dst2_v);

  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_uv);
}

TEST_F(LibYUVConvertTest, TestMJPGToNV21_420) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest2Jpg, kTest2JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  int half_width = (width + 1) / 2;
  int half_height = (height + 1) / 2;
  int benchmark_iterations = benchmark_iterations_ * benchmark_width_ *
                             benchmark_height_ / (width * height);
  if (benchmark_iterations < 1) {
    benchmark_iterations = 1;
  }

  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_uv, half_width * half_height * 2);
  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToNV21(kTest2Jpg, kTest2JpgLen, dst_y, width, dst_uv,
                     half_width * 2, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Test result matches known hash value.
  uint32_t dst_y_hash = HashDjb2(dst_y, width * height, 5381);
  uint32_t dst_uv_hash = HashDjb2(dst_uv, half_width * half_height * 2, 5381);
  ASSERT_EQ(dst_y_hash, 2682851208u);
  ASSERT_EQ(dst_uv_hash, 1069662856u);

  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_uv);
}

TEST_F(LibYUVConvertTest, TestMJPGToNV12_420) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest2Jpg, kTest2JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  int half_width = (width + 1) / 2;
  int half_height = (height + 1) / 2;
  int benchmark_iterations = benchmark_iterations_ * benchmark_width_ *
                             benchmark_height_ / (width * height);
  if (benchmark_iterations < 1) {
    benchmark_iterations = 1;
  }

  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_uv, half_width * half_height * 2);
  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToNV12(kTest2Jpg, kTest2JpgLen, dst_y, width, dst_uv,
                     half_width * 2, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Test result matches known hash value. Hashes are for VU so flip the plane.
  uint32_t dst_y_hash = HashDjb2(dst_y, width * height, 5381);
  align_buffer_page_end(dst_vu, half_width * half_height * 2);
  SwapUVPlane(dst_uv, half_width * 2, dst_vu, half_width * 2, half_width,
              half_height);
  uint32_t dst_vu_hash = HashDjb2(dst_vu, half_width * half_height * 2, 5381);
  ASSERT_EQ(dst_y_hash, 2682851208u);
  ASSERT_EQ(dst_vu_hash, 1069662856u);

  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_uv);
  free_aligned_buffer_page_end(dst_vu);
}

// TODO(fbarchard): Improve test to compare against I422, not checksum
TEST_F(LibYUVConvertTest, DISABLED_TestMJPGToNV21_422) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest3Jpg, kTest3JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  int half_width = (width + 1) / 2;
  int half_height = (height + 1) / 2;
  int benchmark_iterations = benchmark_iterations_ * benchmark_width_ *
                             benchmark_height_ / (width * height);
  if (benchmark_iterations < 1) {
    benchmark_iterations = 1;
  }

  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_uv, half_width * half_height * 2);
  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToNV21(kTest3Jpg, kTest3JpgLen, dst_y, width, dst_uv,
                     half_width * 2, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Test result matches known hash value.
  uint32_t dst_y_hash = HashDjb2(dst_y, width * height, 5381);
  uint32_t dst_uv_hash = HashDjb2(dst_uv, half_width * half_height * 2, 5381);
  ASSERT_EQ(dst_y_hash, 2682851208u);
  ASSERT_EQ(dst_uv_hash, 493520167u);

  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_uv);
}

TEST_F(LibYUVConvertTest, DISABLED_TestMJPGToNV12_422) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest3Jpg, kTest3JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  int half_width = (width + 1) / 2;
  int half_height = (height + 1) / 2;
  int benchmark_iterations = benchmark_iterations_ * benchmark_width_ *
                             benchmark_height_ / (width * height);
  if (benchmark_iterations < 1) {
    benchmark_iterations = 1;
  }

  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_uv, half_width * half_height * 2);
  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToNV12(kTest3Jpg, kTest3JpgLen, dst_y, width, dst_uv,
                     half_width * 2, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Test result matches known hash value. Hashes are for VU so flip the plane.
  uint32_t dst_y_hash = HashDjb2(dst_y, width * height, 5381);
  align_buffer_page_end(dst_vu, half_width * half_height * 2);
  SwapUVPlane(dst_uv, half_width * 2, dst_vu, half_width * 2, half_width,
              half_height);
  uint32_t dst_vu_hash = HashDjb2(dst_vu, half_width * half_height * 2, 5381);
  ASSERT_EQ(dst_y_hash, 2682851208u);
  ASSERT_EQ(dst_vu_hash, 493520167u);

  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_uv);
  free_aligned_buffer_page_end(dst_vu);
}

TEST_F(LibYUVConvertTest, TestMJPGToNV21_400) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest0Jpg, kTest0JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  int half_width = (width + 1) / 2;
  int half_height = (height + 1) / 2;
  int benchmark_iterations = benchmark_iterations_ * benchmark_width_ *
                             benchmark_height_ / (width * height);
  if (benchmark_iterations < 1) {
    benchmark_iterations = 1;
  }

  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_uv, half_width * half_height * 2);
  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToNV21(kTest0Jpg, kTest0JpgLen, dst_y, width, dst_uv,
                     half_width * 2, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Test result matches known hash value.
  uint32_t dst_y_hash = HashDjb2(dst_y, width * height, 5381);
  uint32_t dst_uv_hash = HashDjb2(dst_uv, half_width * half_height * 2, 5381);
  ASSERT_EQ(dst_y_hash, 330644005u);
  ASSERT_EQ(dst_uv_hash, 135214341u);

  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_uv);
}

TEST_F(LibYUVConvertTest, TestMJPGToNV12_400) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest0Jpg, kTest0JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  int half_width = (width + 1) / 2;
  int half_height = (height + 1) / 2;
  int benchmark_iterations = benchmark_iterations_ * benchmark_width_ *
                             benchmark_height_ / (width * height);
  if (benchmark_iterations < 1) {
    benchmark_iterations = 1;
  }

  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_uv, half_width * half_height * 2);
  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToNV12(kTest0Jpg, kTest0JpgLen, dst_y, width, dst_uv,
                     half_width * 2, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Test result matches known hash value. Hashes are for VU so flip the plane.
  uint32_t dst_y_hash = HashDjb2(dst_y, width * height, 5381);
  align_buffer_page_end(dst_vu, half_width * half_height * 2);
  SwapUVPlane(dst_uv, half_width * 2, dst_vu, half_width * 2, half_width,
              half_height);
  uint32_t dst_vu_hash = HashDjb2(dst_vu, half_width * half_height * 2, 5381);
  ASSERT_EQ(dst_y_hash, 330644005u);
  ASSERT_EQ(dst_vu_hash, 135214341u);

  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_uv);
  free_aligned_buffer_page_end(dst_vu);
}

TEST_F(LibYUVConvertTest, TestMJPGToNV21_444) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest1Jpg, kTest1JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  int half_width = (width + 1) / 2;
  int half_height = (height + 1) / 2;
  int benchmark_iterations = benchmark_iterations_ * benchmark_width_ *
                             benchmark_height_ / (width * height);
  if (benchmark_iterations < 1) {
    benchmark_iterations = 1;
  }

  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_uv, half_width * half_height * 2);
  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToNV21(kTest1Jpg, kTest1JpgLen, dst_y, width, dst_uv,
                     half_width * 2, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Test result matches known hash value.
  uint32_t dst_y_hash = HashDjb2(dst_y, width * height, 5381);
  uint32_t dst_uv_hash = HashDjb2(dst_uv, half_width * half_height * 2, 5381);
  ASSERT_EQ(dst_y_hash, 2682851208u);
  ASSERT_EQ(dst_uv_hash, 506143297u);

  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_uv);
}

TEST_F(LibYUVConvertTest, TestMJPGToNV12_444) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest1Jpg, kTest1JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  int half_width = (width + 1) / 2;
  int half_height = (height + 1) / 2;
  int benchmark_iterations = benchmark_iterations_ * benchmark_width_ *
                             benchmark_height_ / (width * height);
  if (benchmark_iterations < 1) {
    benchmark_iterations = 1;
  }

  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_uv, half_width * half_height * 2);
  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToNV12(kTest1Jpg, kTest1JpgLen, dst_y, width, dst_uv,
                     half_width * 2, width, height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Test result matches known hash value. Hashes are for VU so flip the plane.
  uint32_t dst_y_hash = HashDjb2(dst_y, width * height, 5381);
  align_buffer_page_end(dst_vu, half_width * half_height * 2);
  SwapUVPlane(dst_uv, half_width * 2, dst_vu, half_width * 2, half_width,
              half_height);
  uint32_t dst_vu_hash = HashDjb2(dst_vu, half_width * half_height * 2, 5381);
  ASSERT_EQ(dst_y_hash, 2682851208u);
  ASSERT_EQ(dst_vu_hash, 506143297u);

  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_uv);
  free_aligned_buffer_page_end(dst_vu);
}

TEST_F(LibYUVConvertTest, TestMJPGToARGB) {
  int width = 0;
  int height = 0;
  int ret = MJPGSize(kTest3Jpg, kTest3JpgLen, &width, &height);
  ASSERT_EQ(0, ret);

  int benchmark_iterations = benchmark_iterations_ * benchmark_width_ *
                             benchmark_height_ / (width * height);
  if (benchmark_iterations < 1) {
    benchmark_iterations = 1;
  }

  align_buffer_page_end(dst_argb, width * height * 4);
  for (int times = 0; times < benchmark_iterations; ++times) {
    ret = MJPGToARGB(kTest3Jpg, kTest3JpgLen, dst_argb, width * 4, width,
                     height, width, height);
  }
  // Expect sucesss
  ASSERT_EQ(0, ret);

  // Test result matches known hash value.
  uint32_t dst_argb_hash = HashDjb2(dst_argb, width * height, 5381);
#ifdef LIBYUV_UNLIMITED_DATA
  ASSERT_EQ(dst_argb_hash, 3900633302u);
#else
  ASSERT_EQ(dst_argb_hash, 2355976473u);
#endif

  free_aligned_buffer_page_end(dst_argb);
}

static bool ShowJPegInfo(const uint8_t* sample, size_t sample_size) {
  MJpegDecoder mjpeg_decoder;
  bool ret = mjpeg_decoder.LoadFrame(sample, sample_size);

  int width = mjpeg_decoder.GetWidth();
  int height = mjpeg_decoder.GetHeight();

  // YUV420
  if (mjpeg_decoder.GetColorSpace() == MJpegDecoder::kColorSpaceYCbCr &&
      mjpeg_decoder.GetNumComponents() == 3 &&
      mjpeg_decoder.GetVertSampFactor(0) == 2 &&
      mjpeg_decoder.GetHorizSampFactor(0) == 2 &&
      mjpeg_decoder.GetVertSampFactor(1) == 1 &&
      mjpeg_decoder.GetHorizSampFactor(1) == 1 &&
      mjpeg_decoder.GetVertSampFactor(2) == 1 &&
      mjpeg_decoder.GetHorizSampFactor(2) == 1) {
    printf("JPeg is J420, %dx%d %d bytes\n", width, height,
           static_cast<int>(sample_size));
    // YUV422
  } else if (mjpeg_decoder.GetColorSpace() == MJpegDecoder::kColorSpaceYCbCr &&
             mjpeg_decoder.GetNumComponents() == 3 &&
             mjpeg_decoder.GetVertSampFactor(0) == 1 &&
             mjpeg_decoder.GetHorizSampFactor(0) == 2 &&
             mjpeg_decoder.GetVertSampFactor(1) == 1 &&
             mjpeg_decoder.GetHorizSampFactor(1) == 1 &&
             mjpeg_decoder.GetVertSampFactor(2) == 1 &&
             mjpeg_decoder.GetHorizSampFactor(2) == 1) {
    printf("JPeg is J422, %dx%d %d bytes\n", width, height,
           static_cast<int>(sample_size));
    // YUV444
  } else if (mjpeg_decoder.GetColorSpace() == MJpegDecoder::kColorSpaceYCbCr &&
             mjpeg_decoder.GetNumComponents() == 3 &&
             mjpeg_decoder.GetVertSampFactor(0) == 1 &&
             mjpeg_decoder.GetHorizSampFactor(0) == 1 &&
             mjpeg_decoder.GetVertSampFactor(1) == 1 &&
             mjpeg_decoder.GetHorizSampFactor(1) == 1 &&
             mjpeg_decoder.GetVertSampFactor(2) == 1 &&
             mjpeg_decoder.GetHorizSampFactor(2) == 1) {
    printf("JPeg is J444, %dx%d %d bytes\n", width, height,
           static_cast<int>(sample_size));
    // YUV400
  } else if (mjpeg_decoder.GetColorSpace() ==
                 MJpegDecoder::kColorSpaceGrayscale &&
             mjpeg_decoder.GetNumComponents() == 1 &&
             mjpeg_decoder.GetVertSampFactor(0) == 1 &&
             mjpeg_decoder.GetHorizSampFactor(0) == 1) {
    printf("JPeg is J400, %dx%d %d bytes\n", width, height,
           static_cast<int>(sample_size));
  } else {
    // Unknown colorspace.
    printf("JPeg is Unknown colorspace.\n");
  }
  mjpeg_decoder.UnloadFrame();
  return ret;
}

TEST_F(LibYUVConvertTest, TestMJPGInfo) {
  ASSERT_TRUE(ShowJPegInfo(kTest0Jpg, kTest0JpgLen));
  ASSERT_TRUE(ShowJPegInfo(kTest1Jpg, kTest1JpgLen));
  ASSERT_TRUE(ShowJPegInfo(kTest2Jpg, kTest2JpgLen));
  ASSERT_TRUE(ShowJPegInfo(kTest3Jpg, kTest3JpgLen));
  ASSERT_TRUE(ShowJPegInfo(kTest4Jpg,
                           kTest4JpgLen));  // Valid but unsupported.
}

TEST_F(LibYUVConvertTest, TestMJPG_OddCropAndNegativeHeight) {
  int width = 0;
  int height = 0;
  ASSERT_EQ(0, MJPGSize(kTest3Jpg, kTest3JpgLen, &width, &height));
  ASSERT_GT(height, 10);

  // Odd vertical crop skip ((height - crop_h) / 2 == 5) on YUV422 must not
  // write past the chroma plane.
  const int crop_h = height - 10;
  const int half_w = (width + 1) / 2;
  const int half_crop_h = (crop_h + 1) / 2;
  align_buffer_page_end(dst_y, width * crop_h);
  align_buffer_page_end(dst_u, half_w * half_crop_h);
  align_buffer_page_end(dst_v, half_w * half_crop_h);
  align_buffer_page_end(dst_uv, half_w * half_crop_h * 2);
  align_buffer_page_end(dst_argb, width * crop_h * 4);

  EXPECT_EQ(0, MJPGToI420(kTest3Jpg, kTest3JpgLen, dst_y, width, dst_u, half_w,
                          dst_v, half_w, width, height, width, crop_h));
  EXPECT_EQ(0, MJPGToNV12(kTest3Jpg, kTest3JpgLen, dst_y, width, dst_uv,
                          half_w * 2, width, height, width, crop_h));
  EXPECT_EQ(0, MJPGToNV21(kTest3Jpg, kTest3JpgLen, dst_y, width, dst_uv,
                          half_w * 2, width, height, width, crop_h));

  // Negative dst_height vertically flips without OOB reads.
  align_buffer_page_end(dst_y_inv, width * crop_h);
  align_buffer_page_end(dst_u_inv, half_w * half_crop_h);
  align_buffer_page_end(dst_v_inv, half_w * half_crop_h);
  align_buffer_page_end(dst_argb_inv, width * crop_h * 4);

  EXPECT_EQ(0, MJPGToI420(kTest3Jpg, kTest3JpgLen, dst_y, width, dst_u, half_w,
                          dst_v, half_w, width, height, width, crop_h));
  EXPECT_EQ(
      0, MJPGToI420(kTest3Jpg, kTest3JpgLen, dst_y_inv, width, dst_u_inv,
                    half_w, dst_v_inv, half_w, width, height, width, -crop_h));
  for (int y = 0; y < crop_h; ++y) {
    ASSERT_EQ(0, memcmp(dst_y + y * width, dst_y_inv + (crop_h - 1 - y) * width,
                        width))
        << "y=" << y;
  }
  EXPECT_EQ(0, MJPGToARGB(kTest3Jpg, kTest3JpgLen, dst_argb, width * 4, width,
                          height, width, crop_h));
  EXPECT_EQ(0, MJPGToARGB(kTest3Jpg, kTest3JpgLen, dst_argb_inv, width * 4,
                          width, height, width, -crop_h));
  for (int y = 0; y < crop_h; ++y) {
    ASSERT_EQ(0, memcmp(dst_argb + y * width * 4,
                        dst_argb_inv + (crop_h - 1 - y) * width * 4, width * 4))
        << "argb y=" << y;
  }

  // Height 1 and -1 are supported cleanly.
  EXPECT_EQ(0, MJPGToI420(kTest3Jpg, kTest3JpgLen, dst_y, width, dst_u, half_w,
                          dst_v, half_w, width, height, width, 1));
  EXPECT_EQ(0, MJPGToI420(kTest3Jpg, kTest3JpgLen, dst_y_inv, width, dst_u_inv,
                          half_w, dst_v_inv, half_w, width, height, width, -1));
  EXPECT_EQ(0, memcmp(dst_y, dst_y_inv, width));
  EXPECT_EQ(0, MJPGToARGB(kTest3Jpg, kTest3JpgLen, dst_argb, width * 4, width,
                          height, width, 1));
  EXPECT_EQ(0, MJPGToARGB(kTest3Jpg, kTest3JpgLen, dst_argb_inv, width * 4,
                          width, height, width, -1));
  EXPECT_EQ(0, memcmp(dst_argb, dst_argb_inv, width * 4));

  // Zero and INT_MIN heights are rejected.
  EXPECT_EQ(-1, MJPGToI420(kTest3Jpg, kTest3JpgLen, dst_y, width, dst_u, half_w,
                           dst_v, half_w, width, height, width, 0));
  EXPECT_EQ(-1,
            MJPGToI420(kTest3Jpg, kTest3JpgLen, dst_y, width, dst_u, half_w,
                       dst_v, half_w, width, height, width, -2147483647 - 1));
  EXPECT_EQ(-1, MJPGToARGB(kTest3Jpg, kTest3JpgLen, dst_argb, width * 4, width,
                           height, width, 0));

  // Direct MJpegDecoder rejects dst_height <= 0.
  MJpegDecoder decoder;
  ASSERT_TRUE(decoder.LoadFrame(kTest3Jpg, kTest3JpgLen));
  EXPECT_FALSE(decoder.DecodeToBuffers(nullptr, width, 0));
  EXPECT_FALSE(decoder.DecodeToBuffers(nullptr, width, -4));
  EXPECT_FALSE(decoder.DecodeToCallback(nullptr, nullptr, width, 0));
  EXPECT_FALSE(decoder.DecodeToCallback(nullptr, nullptr, width, -4));
  decoder.UnloadFrame();

  free_aligned_buffer_page_end(dst_argb_inv);
  free_aligned_buffer_page_end(dst_v_inv);
  free_aligned_buffer_page_end(dst_u_inv);
  free_aligned_buffer_page_end(dst_y_inv);
  free_aligned_buffer_page_end(dst_argb);
  free_aligned_buffer_page_end(dst_uv);
  free_aligned_buffer_page_end(dst_v);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_y);
}
#endif  // HAVE_JPEG

TEST_F(LibYUVConvertTest, NV12Crop) {
  const int SUBSAMP_X = 2;
  const int SUBSAMP_Y = 2;
  const int kWidth = benchmark_width_;
  const int kHeight = benchmark_height_;
  const int crop_y =
      ((benchmark_height_ - (benchmark_height_ * 360 / 480)) / 2 + 1) & ~1;
  const int kDestWidth = benchmark_width_;
  const int kDestHeight = benchmark_height_ - crop_y * 2;
  const int kStrideUV = SUBSAMPLE(kWidth, SUBSAMP_X);
  const int sample_size =
      kWidth * kHeight + kStrideUV * SUBSAMPLE(kHeight, SUBSAMP_Y) * 2;
  align_buffer_page_end(src_y, sample_size);
  uint8_t* src_uv = src_y + kWidth * kHeight;

  align_buffer_page_end(dst_y, kDestWidth * kDestHeight);
  align_buffer_page_end(dst_u, SUBSAMPLE(kDestWidth, SUBSAMP_X) *
                                   SUBSAMPLE(kDestHeight, SUBSAMP_Y));
  align_buffer_page_end(dst_v, SUBSAMPLE(kDestWidth, SUBSAMP_X) *
                                   SUBSAMPLE(kDestHeight, SUBSAMP_Y));

  align_buffer_page_end(dst_y_2, kDestWidth * kDestHeight);
  align_buffer_page_end(dst_u_2, SUBSAMPLE(kDestWidth, SUBSAMP_X) *
                                     SUBSAMPLE(kDestHeight, SUBSAMP_Y));
  align_buffer_page_end(dst_v_2, SUBSAMPLE(kDestWidth, SUBSAMP_X) *
                                     SUBSAMPLE(kDestHeight, SUBSAMP_Y));

  for (int i = 0; i < kHeight * kWidth; ++i) {
    src_y[i] = (fastrand() & 0xff);
  }
  for (int i = 0; i < (SUBSAMPLE(kHeight, SUBSAMP_Y) * kStrideUV) * 2; ++i) {
    src_uv[i] = (fastrand() & 0xff);
  }
  memset(dst_y, 1, kDestWidth * kDestHeight);
  memset(dst_u, 2,
         SUBSAMPLE(kDestWidth, SUBSAMP_X) * SUBSAMPLE(kDestHeight, SUBSAMP_Y));
  memset(dst_v, 3,
         SUBSAMPLE(kDestWidth, SUBSAMP_X) * SUBSAMPLE(kDestHeight, SUBSAMP_Y));
  memset(dst_y_2, 1, kDestWidth * kDestHeight);
  memset(dst_u_2, 2,
         SUBSAMPLE(kDestWidth, SUBSAMP_X) * SUBSAMPLE(kDestHeight, SUBSAMP_Y));
  memset(dst_v_2, 3,
         SUBSAMPLE(kDestWidth, SUBSAMP_X) * SUBSAMPLE(kDestHeight, SUBSAMP_Y));

  ConvertToI420(src_y, sample_size, dst_y_2, kDestWidth, dst_u_2,
                SUBSAMPLE(kDestWidth, SUBSAMP_X), dst_v_2,
                SUBSAMPLE(kDestWidth, SUBSAMP_X), 0, crop_y, kWidth, kHeight,
                kDestWidth, kDestHeight, libyuv::kRotate0, libyuv::FOURCC_NV12);

  NV12ToI420(src_y + crop_y * kWidth, kWidth,
             src_uv + (crop_y / 2) * kStrideUV * 2, kStrideUV * 2, dst_y,
             kDestWidth, dst_u, SUBSAMPLE(kDestWidth, SUBSAMP_X), dst_v,
             SUBSAMPLE(kDestWidth, SUBSAMP_X), kDestWidth, kDestHeight);

  for (int i = 0; i < kDestHeight; ++i) {
    for (int j = 0; j < kDestWidth; ++j) {
      ASSERT_EQ(dst_y[i * kWidth + j], dst_y_2[i * kWidth + j]);
    }
  }
  for (int i = 0; i < SUBSAMPLE(kDestHeight, SUBSAMP_Y); ++i) {
    for (int j = 0; j < SUBSAMPLE(kDestWidth, SUBSAMP_X); ++j) {
      ASSERT_EQ(dst_u[i * SUBSAMPLE(kDestWidth, SUBSAMP_X) + j],
                dst_u_2[i * SUBSAMPLE(kDestWidth, SUBSAMP_X) + j]);
    }
  }
  for (int i = 0; i < SUBSAMPLE(kDestHeight, SUBSAMP_Y); ++i) {
    for (int j = 0; j < SUBSAMPLE(kDestWidth, SUBSAMP_X); ++j) {
      ASSERT_EQ(dst_v[i * SUBSAMPLE(kDestWidth, SUBSAMP_X) + j],
                dst_v_2[i * SUBSAMPLE(kDestWidth, SUBSAMP_X) + j]);
    }
  }
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
  free_aligned_buffer_page_end(dst_y_2);
  free_aligned_buffer_page_end(dst_u_2);
  free_aligned_buffer_page_end(dst_v_2);
  free_aligned_buffer_page_end(src_y);
}

TEST_F(LibYUVConvertTest, I420CropOddY) {
  const int SUBSAMP_X = 2;
  const int SUBSAMP_Y = 2;
  const int kWidth = benchmark_width_;
  const int kHeight = benchmark_height_;
  const int crop_y = benchmark_height_ > 1 ? 1 : 0;
  const int kDestWidth = benchmark_width_;
  const int kDestHeight = benchmark_height_ - crop_y * 2;
  const int kStrideU = SUBSAMPLE(kWidth, SUBSAMP_X);
  const int kStrideV = SUBSAMPLE(kWidth, SUBSAMP_X);
  const int sample_size = kWidth * kHeight +
                          kStrideU * SUBSAMPLE(kHeight, SUBSAMP_Y) +
                          kStrideV * SUBSAMPLE(kHeight, SUBSAMP_Y);
  align_buffer_page_end(src_y, sample_size);
  uint8_t* src_u = src_y + kWidth * kHeight;
  uint8_t* src_v = src_u + kStrideU * SUBSAMPLE(kHeight, SUBSAMP_Y);

  align_buffer_page_end(dst_y, kDestWidth * kDestHeight);
  align_buffer_page_end(dst_u, SUBSAMPLE(kDestWidth, SUBSAMP_X) *
                                   SUBSAMPLE(kDestHeight, SUBSAMP_Y));
  align_buffer_page_end(dst_v, SUBSAMPLE(kDestWidth, SUBSAMP_X) *
                                   SUBSAMPLE(kDestHeight, SUBSAMP_Y));

  for (int i = 0; i < kHeight * kWidth; ++i) {
    src_y[i] = (fastrand() & 0xff);
  }
  for (int i = 0; i < SUBSAMPLE(kHeight, SUBSAMP_Y) * kStrideU; ++i) {
    src_u[i] = (fastrand() & 0xff);
  }
  for (int i = 0; i < SUBSAMPLE(kHeight, SUBSAMP_Y) * kStrideV; ++i) {
    src_v[i] = (fastrand() & 0xff);
  }
  memset(dst_y, 1, kDestWidth * kDestHeight);
  memset(dst_u, 2,
         SUBSAMPLE(kDestWidth, SUBSAMP_X) * SUBSAMPLE(kDestHeight, SUBSAMP_Y));
  memset(dst_v, 3,
         SUBSAMPLE(kDestWidth, SUBSAMP_X) * SUBSAMPLE(kDestHeight, SUBSAMP_Y));

  MaskCpuFlags(benchmark_cpu_info_);
  for (int i = 0; i < benchmark_iterations_; ++i) {
    ConvertToI420(src_y, sample_size, dst_y, kDestWidth, dst_u,
                  SUBSAMPLE(kDestWidth, SUBSAMP_X), dst_v,
                  SUBSAMPLE(kDestWidth, SUBSAMP_X), 0, crop_y, kWidth, kHeight,
                  kDestWidth, kDestHeight, libyuv::kRotate0,
                  libyuv::FOURCC_I420);
  }

  for (int i = 0; i < kDestHeight; ++i) {
    for (int j = 0; j < kDestWidth; ++j) {
      ASSERT_EQ(src_y[crop_y * kWidth + i * kWidth + j],
                dst_y[i * kDestWidth + j]);
    }
  }
  for (int i = 0; i < SUBSAMPLE(kDestHeight, SUBSAMP_Y); ++i) {
    for (int j = 0; j < SUBSAMPLE(kDestWidth, SUBSAMP_X); ++j) {
      ASSERT_EQ(src_u[(crop_y / 2 + i) * kStrideU + j],
                dst_u[i * SUBSAMPLE(kDestWidth, SUBSAMP_X) + j]);
    }
  }
  for (int i = 0; i < SUBSAMPLE(kDestHeight, SUBSAMP_Y); ++i) {
    for (int j = 0; j < SUBSAMPLE(kDestWidth, SUBSAMP_X); ++j) {
      ASSERT_EQ(src_v[(crop_y / 2 + i) * kStrideV + j],
                dst_v[i * SUBSAMPLE(kDestWidth, SUBSAMP_X) + j]);
    }
  }

  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
  free_aligned_buffer_page_end(src_y);
}

#define TESTPTOB(NAME, UYVYTOI420, UYVYTONV12)                                \
  TEST_F(LibYUVConvertTest, NAME) {                                           \
    const int kWidth = benchmark_width_;                                      \
    const int kHeight = benchmark_height_;                                    \
                                                                              \
    align_buffer_page_end(orig_uyvy, 4 * SUBSAMPLE(kWidth, 2) * kHeight);     \
    align_buffer_page_end(orig_y, kWidth * kHeight);                          \
    align_buffer_page_end(orig_u,                                             \
                          SUBSAMPLE(kWidth, 2) * SUBSAMPLE(kHeight, 2));      \
    align_buffer_page_end(orig_v,                                             \
                          SUBSAMPLE(kWidth, 2) * SUBSAMPLE(kHeight, 2));      \
                                                                              \
    align_buffer_page_end(dst_y_orig, kWidth * kHeight);                      \
    align_buffer_page_end(dst_uv_orig,                                        \
                          2 * SUBSAMPLE(kWidth, 2) * SUBSAMPLE(kHeight, 2));  \
                                                                              \
    align_buffer_page_end(dst_y, kWidth * kHeight);                           \
    align_buffer_page_end(dst_uv,                                             \
                          2 * SUBSAMPLE(kWidth, 2) * SUBSAMPLE(kHeight, 2));  \
                                                                              \
    MemRandomize(orig_uyvy, 4 * SUBSAMPLE(kWidth, 2) * kHeight);              \
                                                                              \
    /* Convert UYVY to NV12 in 2 steps for reference */                       \
    libyuv::UYVYTOI420(orig_uyvy, 4 * SUBSAMPLE(kWidth, 2), orig_y, kWidth,   \
                       orig_u, SUBSAMPLE(kWidth, 2), orig_v,                  \
                       SUBSAMPLE(kWidth, 2), kWidth, kHeight);                \
    libyuv::I420ToNV12(orig_y, kWidth, orig_u, SUBSAMPLE(kWidth, 2), orig_v,  \
                       SUBSAMPLE(kWidth, 2), dst_y_orig, kWidth, dst_uv_orig, \
                       2 * SUBSAMPLE(kWidth, 2), kWidth, kHeight);            \
                                                                              \
    /* Convert to NV12 */                                                     \
    for (int i = 0; i < benchmark_iterations_; ++i) {                         \
      libyuv::UYVYTONV12(orig_uyvy, 4 * SUBSAMPLE(kWidth, 2), dst_y, kWidth,  \
                         dst_uv, 2 * SUBSAMPLE(kWidth, 2), kWidth, kHeight);  \
    }                                                                         \
                                                                              \
    for (int i = 0; i < kWidth * kHeight; ++i) {                              \
      ASSERT_EQ(orig_y[i], dst_y[i]);                                         \
    }                                                                         \
    for (int i = 0; i < kWidth * kHeight; ++i) {                              \
      ASSERT_EQ(dst_y_orig[i], dst_y[i]);                                     \
    }                                                                         \
    for (int i = 0; i < 2 * SUBSAMPLE(kWidth, 2) * SUBSAMPLE(kHeight, 2);     \
         ++i) {                                                               \
      ASSERT_EQ(dst_uv_orig[i], dst_uv[i]);                                   \
    }                                                                         \
                                                                              \
    free_aligned_buffer_page_end(orig_uyvy);                                  \
    free_aligned_buffer_page_end(orig_y);                                     \
    free_aligned_buffer_page_end(orig_u);                                     \
    free_aligned_buffer_page_end(orig_v);                                     \
    free_aligned_buffer_page_end(dst_y_orig);                                 \
    free_aligned_buffer_page_end(dst_uv_orig);                                \
    free_aligned_buffer_page_end(dst_y);                                      \
    free_aligned_buffer_page_end(dst_uv);                                     \
  }

TESTPTOB(TestYUY2ToNV12, YUY2ToI420, YUY2ToNV12)
TESTPTOB(TestUYVYToNV12, UYVYToI420, UYVYToNV12)

TEST_F(LibYUVConvertTest, MM21ToYUY2) {
  const int kWidth = (benchmark_width_ + 15) & (~15);
  const int kHeight = (benchmark_height_ + 31) & (~31);

  align_buffer_page_end(orig_y, kWidth * kHeight);
  align_buffer_page_end(orig_uv,
                        2 * SUBSAMPLE(kWidth, 2) * SUBSAMPLE(kHeight, 2));

  align_buffer_page_end(tmp_y, kWidth * kHeight);
  align_buffer_page_end(tmp_u, SUBSAMPLE(kWidth, 2) * SUBSAMPLE(kHeight, 2));
  align_buffer_page_end(tmp_v, SUBSAMPLE(kWidth, 2) * SUBSAMPLE(kHeight, 2));

  align_buffer_page_end(dst_yuyv, 4 * SUBSAMPLE(kWidth, 2) * kHeight);
  align_buffer_page_end(golden_yuyv, 4 * SUBSAMPLE(kWidth, 2) * kHeight);

  MemRandomize(orig_y, kWidth * kHeight);
  MemRandomize(orig_uv, 2 * SUBSAMPLE(kWidth, 2) * SUBSAMPLE(kHeight, 2));

  /* Convert MM21 to YUY2 in 2 steps for reference */
  libyuv::MM21ToI420(orig_y, kWidth, orig_uv, 2 * SUBSAMPLE(kWidth, 2), tmp_y,
                     kWidth, tmp_u, SUBSAMPLE(kWidth, 2), tmp_v,
                     SUBSAMPLE(kWidth, 2), kWidth, kHeight);
  libyuv::I420ToYUY2(tmp_y, kWidth, tmp_u, SUBSAMPLE(kWidth, 2), tmp_v,
                     SUBSAMPLE(kWidth, 2), golden_yuyv,
                     4 * SUBSAMPLE(kWidth, 2), kWidth, kHeight);

  /* Convert to NV12 */
  for (int i = 0; i < benchmark_iterations_; ++i) {
    libyuv::MM21ToYUY2(orig_y, kWidth, orig_uv, 2 * SUBSAMPLE(kWidth, 2),
                       dst_yuyv, 4 * SUBSAMPLE(kWidth, 2), kWidth, kHeight);
  }

  for (int i = 0; i < 4 * SUBSAMPLE(kWidth, 2) * kHeight; ++i) {
    ASSERT_EQ(dst_yuyv[i], golden_yuyv[i]);
  }

  free_aligned_buffer_page_end(orig_y);
  free_aligned_buffer_page_end(orig_uv);
  free_aligned_buffer_page_end(tmp_y);
  free_aligned_buffer_page_end(tmp_u);
  free_aligned_buffer_page_end(tmp_v);
  free_aligned_buffer_page_end(dst_yuyv);
  free_aligned_buffer_page_end(golden_yuyv);
}

// Test RGB24 to J420 is exact
TEST_F(LibYUVConvertTest, TestRGB24ToJ420) {
  const int kSize = 256;
  align_buffer_page_end(orig_rgb24, kSize * 3 * 2);  // 2 rows of RGB24
  align_buffer_page_end(dest_j420, kSize * 3 / 2 * 2);
  int iterations256 = (benchmark_width_ * benchmark_height_ + (kSize * 2 - 1)) /
                      (kSize * 2) * benchmark_iterations_;

  for (int i = 0; i < kSize * 3 * 2; ++i) {
    orig_rgb24[i] = i;
  }

  for (int i = 0; i < iterations256; ++i) {
    RGB24ToJ420(orig_rgb24, kSize * 3, dest_j420, kSize,  // Y plane
                dest_j420 + kSize * 2, kSize / 2,         // U plane
                dest_j420 + kSize * 5 / 2, kSize / 2,     // V plane
                kSize, 2);
  }

  uint32_t checksum = HashDjb2(dest_j420, kSize * 3 / 2 * 2, 5381);
  ASSERT_EQ(223551344u, checksum);

  free_aligned_buffer_page_end(orig_rgb24);
  free_aligned_buffer_page_end(dest_j420);
}

// Test RGB24 to I420 is exact
TEST_F(LibYUVConvertTest, TestRGB24ToI420) {
  const int kSize = 256;
  align_buffer_page_end(orig_rgb24, kSize * 3 * 2);  // 2 rows of RGB24
  align_buffer_page_end(dest_i420, kSize * 3 / 2 * 2);
  int iterations256 = (benchmark_width_ * benchmark_height_ + (kSize * 2 - 1)) /
                      (kSize * 2) * benchmark_iterations_;

  for (int i = 0; i < kSize * 3 * 2; ++i) {
    orig_rgb24[i] = i;
  }

  for (int i = 0; i < iterations256; ++i) {
    RGB24ToI420(orig_rgb24, kSize * 3, dest_i420, kSize,  // Y plane
                dest_i420 + kSize * 2, kSize / 2,         // U plane
                dest_i420 + kSize * 5 / 2, kSize / 2,     // V plane
                kSize, 2);
  }

  uint32_t checksum = HashDjb2(dest_i420, kSize * 3 / 2 * 2, 5381);
  ASSERT_EQ(4197774805u, checksum);

  free_aligned_buffer_page_end(orig_rgb24);
  free_aligned_buffer_page_end(dest_i420);
}

TEST_F(LibYUVConvertTest, TestJ420ToI420) {
  const uint8_t src_y[12] = {0, 0, 128, 128, 255, 255,
                             0, 0, 128, 128, 255, 255};
  const uint8_t src_u[3] = {0, 128, 255};
  const uint8_t src_v[3] = {0, 128, 255};
  uint8_t dst_y[12];
  uint8_t dst_u[3];
  uint8_t dst_v[3];
  ASSERT_EQ(J420ToI420(src_y, 6, src_u, 3, src_v, 3, dst_y, 6, dst_u, 3, dst_v,
                       3, 6, 2),
            0);
  ASSERT_EQ(dst_y[0], 16);
  ASSERT_EQ(dst_y[2], 126);
  ASSERT_EQ(dst_y[4], 235);
  ASSERT_EQ(dst_u[0], 16);
  ASSERT_EQ(dst_u[1], 128);
  ASSERT_EQ(dst_u[2], 240);
  ASSERT_EQ(dst_v[0], 16);
  ASSERT_EQ(dst_v[1], 128);
  ASSERT_EQ(dst_v[2], 240);
}

TEST_F(LibYUVConvertTest, TestABGRToI420Matrix) {
  const int kWidth = 16;
  const int kHeight = 16;
  align_buffer_page_end(src_abgr, kWidth * kHeight * 4);
  align_buffer_page_end(dst_y, kWidth * kHeight);
  align_buffer_page_end(dst_u, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(dst_v, kWidth / 2 * kHeight / 2);

  MemRandomize(src_abgr, kWidth * kHeight * 4);

  // BT.601
  ARGBToI420Matrix(src_abgr, kWidth * 4, dst_y, kWidth, dst_u, kWidth / 2,
                   dst_v, kWidth / 2, &kAbgrI601Constants, kWidth, kHeight);
  // Verify against non-matrix version
  align_buffer_page_end(ref_y, kWidth * kHeight);
  align_buffer_page_end(ref_u, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(ref_v, kWidth / 2 * kHeight / 2);
  ABGRToI420(src_abgr, kWidth * 4, ref_y, kWidth, ref_u, kWidth / 2, ref_v,
             kWidth / 2, kWidth, kHeight);
  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth / 2 * kHeight / 2; ++i) {
    ASSERT_EQ(dst_u[i], ref_u[i]);
    ASSERT_EQ(dst_v[i], ref_v[i]);
  }

  // JPEG
  ARGBToI420Matrix(src_abgr, kWidth * 4, dst_y, kWidth, dst_u, kWidth / 2,
                   dst_v, kWidth / 2, &kAbgrJPEGConstants, kWidth, kHeight);
  // Verify against non-matrix version
  ABGRToJ420(src_abgr, kWidth * 4, ref_y, kWidth, ref_u, kWidth / 2, ref_v,
             kWidth / 2, kWidth, kHeight);
  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth / 2 * kHeight / 2; ++i) {
    ASSERT_EQ(dst_u[i], ref_u[i]);
    ASSERT_EQ(dst_v[i], ref_v[i]);
  }

  free_aligned_buffer_page_end(src_abgr);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_u);
  free_aligned_buffer_page_end(ref_v);
}

TEST_F(LibYUVConvertTest, TestRAWToI420) {
  const int kWidth = 16;
  const int kHeight = 16;
  align_buffer_page_end(src_raw, kWidth * kHeight * 3);
  align_buffer_page_end(dst_y, kWidth * kHeight);
  align_buffer_page_end(dst_u, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(dst_v, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(src_argb, kWidth * kHeight * 4);
  align_buffer_page_end(ref_y, kWidth * kHeight);
  align_buffer_page_end(ref_u, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(ref_v, kWidth / 2 * kHeight / 2);

  MemRandomize(src_raw, kWidth * kHeight * 3);

  RAWToI420(src_raw, kWidth * 3, dst_y, kWidth, dst_u, kWidth / 2, dst_v,
            kWidth / 2, kWidth, kHeight);

  // Verify against RAWToARGB + ARGBToI420
  RAWToARGB(src_raw, kWidth * 3, src_argb, kWidth * 4, kWidth, kHeight);
  ARGBToI420(src_argb, kWidth * 4, ref_y, kWidth, ref_u, kWidth / 2, ref_v,
             kWidth / 2, kWidth, kHeight);

  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth / 2 * kHeight / 2; ++i) {
    ASSERT_EQ(dst_u[i], ref_u[i]);
    ASSERT_EQ(dst_v[i], ref_v[i]);
  }

  free_aligned_buffer_page_end(src_raw);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
  free_aligned_buffer_page_end(src_argb);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_u);
  free_aligned_buffer_page_end(ref_v);
}

TEST_F(LibYUVConvertTest, TestRAWToI444) {
  const int kWidth = 16;
  const int kHeight = 16;
  align_buffer_page_end(src_raw, kWidth * kHeight * 3);
  align_buffer_page_end(dst_y, kWidth * kHeight);
  align_buffer_page_end(dst_u, kWidth * kHeight);
  align_buffer_page_end(dst_v, kWidth * kHeight);
  align_buffer_page_end(src_argb, kWidth * kHeight * 4);
  align_buffer_page_end(ref_y, kWidth * kHeight);
  align_buffer_page_end(ref_u, kWidth * kHeight);
  align_buffer_page_end(ref_v, kWidth * kHeight);

  MemRandomize(src_raw, kWidth * kHeight * 3);

  RAWToI444(src_raw, kWidth * 3, dst_y, kWidth, dst_u, kWidth, dst_v, kWidth,
            kWidth, kHeight);

  // Verify against RAWToARGB + ARGBToI444
  RAWToARGB(src_raw, kWidth * 3, src_argb, kWidth * 4, kWidth, kHeight);
  ARGBToI444(src_argb, kWidth * 4, ref_y, kWidth, ref_u, kWidth, ref_v, kWidth,
             kWidth, kHeight);

  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
    ASSERT_EQ(dst_u[i], ref_u[i]);
    ASSERT_EQ(dst_v[i], ref_v[i]);
  }

  free_aligned_buffer_page_end(src_raw);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
  free_aligned_buffer_page_end(src_argb);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_u);
  free_aligned_buffer_page_end(ref_v);
}

TEST_F(LibYUVConvertTest, TestRAWToJ444) {
  const int kWidth = 16;
  const int kHeight = 16;
  align_buffer_page_end(src_raw, kWidth * kHeight * 3);
  align_buffer_page_end(dst_y, kWidth * kHeight);
  align_buffer_page_end(dst_u, kWidth * kHeight);
  align_buffer_page_end(dst_v, kWidth * kHeight);
  align_buffer_page_end(src_argb, kWidth * kHeight * 4);
  align_buffer_page_end(ref_y, kWidth * kHeight);
  align_buffer_page_end(ref_u, kWidth * kHeight);
  align_buffer_page_end(ref_v, kWidth * kHeight);

  MemRandomize(src_raw, kWidth * kHeight * 3);

  RAWToJ444(src_raw, kWidth * 3, dst_y, kWidth, dst_u, kWidth, dst_v, kWidth,
            kWidth, kHeight);

  // Verify against RAWToARGB + ARGBToJ444
  RAWToARGB(src_raw, kWidth * 3, src_argb, kWidth * 4, kWidth, kHeight);
  ARGBToJ444(src_argb, kWidth * 4, ref_y, kWidth, ref_u, kWidth, ref_v, kWidth,
             kWidth, kHeight);

  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
    ASSERT_EQ(dst_u[i], ref_u[i]);
    ASSERT_EQ(dst_v[i], ref_v[i]);
  }

  free_aligned_buffer_page_end(src_raw);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
  free_aligned_buffer_page_end(src_argb);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_u);
  free_aligned_buffer_page_end(ref_v);
}

TEST_F(LibYUVConvertTest, TestRAWToNV21) {
  const int kWidth = 16;
  const int kHeight = 16;
  align_buffer_page_end(src_raw, kWidth * kHeight * 3);
  align_buffer_page_end(dst_y, kWidth * kHeight);
  align_buffer_page_end(dst_vu, kWidth * kHeight / 2);
  align_buffer_page_end(ref_y, kWidth * kHeight);
  align_buffer_page_end(ref_u, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(ref_v, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(ref_vu, kWidth * kHeight / 2);

  MemRandomize(src_raw, kWidth * kHeight * 3);

  RAWToNV21(src_raw, kWidth * 3, dst_y, kWidth, dst_vu, kWidth, kWidth,
            kHeight);

  // Verify against RAWToI420 + interleaving V and U
  RAWToI420(src_raw, kWidth * 3, ref_y, kWidth, ref_u, kWidth / 2, ref_v,
            kWidth / 2, kWidth, kHeight);
  for (int i = 0; i < kWidth / 2 * kHeight / 2; ++i) {
    ref_vu[i * 2] = ref_v[i];
    ref_vu[i * 2 + 1] = ref_u[i];
  }

  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth * kHeight / 2; ++i) {
    ASSERT_EQ(dst_vu[i], ref_vu[i]);
  }

  free_aligned_buffer_page_end(src_raw);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_vu);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_u);
  free_aligned_buffer_page_end(ref_v);
  free_aligned_buffer_page_end(ref_vu);
}

TEST_F(LibYUVConvertTest, TestRAWToJNV21) {
  const int kWidth = 16;
  const int kHeight = 16;
  align_buffer_page_end(src_raw, kWidth * kHeight * 3);
  align_buffer_page_end(dst_y, kWidth * kHeight);
  align_buffer_page_end(dst_vu, kWidth * kHeight / 2);
  align_buffer_page_end(ref_y, kWidth * kHeight);
  align_buffer_page_end(ref_u, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(ref_v, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(ref_vu, kWidth * kHeight / 2);

  MemRandomize(src_raw, kWidth * kHeight * 3);

  RAWToJNV21(src_raw, kWidth * 3, dst_y, kWidth, dst_vu, kWidth, kWidth,
             kHeight);

  // Verify against RAWToJ420 + interleaving V and U
  RAWToJ420(src_raw, kWidth * 3, ref_y, kWidth, ref_u, kWidth / 2, ref_v,
            kWidth / 2, kWidth, kHeight);
  for (int i = 0; i < kWidth / 2 * kHeight / 2; ++i) {
    ref_vu[i * 2] = ref_v[i];
    ref_vu[i * 2 + 1] = ref_u[i];
  }

  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth * kHeight / 2; ++i) {
    ASSERT_EQ(dst_vu[i], ref_vu[i]);
  }

  free_aligned_buffer_page_end(src_raw);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_vu);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_u);
  free_aligned_buffer_page_end(ref_v);
  free_aligned_buffer_page_end(ref_vu);
}

TEST_F(LibYUVConvertTest, TestRGB24ToNV12) {
  const int kWidth = 16;
  const int kHeight = 16;
  align_buffer_page_end(src_rgb24, kWidth * kHeight * 3);
  align_buffer_page_end(dst_y, kWidth * kHeight);
  align_buffer_page_end(dst_uv, kWidth * kHeight / 2);
  align_buffer_page_end(ref_y, kWidth * kHeight);
  align_buffer_page_end(ref_u, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(ref_v, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(ref_uv, kWidth * kHeight / 2);

  MemRandomize(src_rgb24, kWidth * kHeight * 3);

  RGB24ToNV12(src_rgb24, kWidth * 3, dst_y, kWidth, dst_uv, kWidth, kWidth,
              kHeight);

  // Verify against RGB24ToI420 + interleaving U and V
  RGB24ToI420(src_rgb24, kWidth * 3, ref_y, kWidth, ref_u, kWidth / 2, ref_v,
              kWidth / 2, kWidth, kHeight);
  for (int i = 0; i < kWidth / 2 * kHeight / 2; ++i) {
    ref_uv[i * 2] = ref_u[i];
    ref_uv[i * 2 + 1] = ref_v[i];
  }

  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth * kHeight / 2; ++i) {
    ASSERT_EQ(dst_uv[i], ref_uv[i]);
  }

  free_aligned_buffer_page_end(src_rgb24);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_uv);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_u);
  free_aligned_buffer_page_end(ref_v);
  free_aligned_buffer_page_end(ref_uv);
}

TEST_F(LibYUVConvertTest, TestABGRToNV12Matrix) {
  const int kWidth = 16;
  const int kHeight = 16;
  align_buffer_page_end(src_abgr, kWidth * kHeight * 4);
  align_buffer_page_end(dst_y, kWidth * kHeight);
  align_buffer_page_end(dst_uv, kWidth * kHeight / 2);

  MemRandomize(src_abgr, kWidth * kHeight * 4);

  // BT.601
  ARGBToNV12Matrix(src_abgr, kWidth * 4, dst_y, kWidth, dst_uv, kWidth,
                   &kAbgrI601Constants, kWidth, kHeight);
  // Verify against non-matrix version
  align_buffer_page_end(ref_y, kWidth * kHeight);
  align_buffer_page_end(ref_uv, kWidth * kHeight / 2);
  ABGRToNV12(src_abgr, kWidth * 4, ref_y, kWidth, ref_uv, kWidth, kWidth,
             kHeight);
  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth * kHeight / 2; ++i) {
    ASSERT_EQ(dst_uv[i], ref_uv[i]);
  }

  free_aligned_buffer_page_end(src_abgr);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_uv);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_uv);
}

TEST_F(LibYUVConvertTest, TestARGBToI420Matrix) {
  const int kWidth = 16;
  const int kHeight = 16;
  align_buffer_page_end(src_argb, kWidth * kHeight * 4);
  align_buffer_page_end(dst_y, kWidth * kHeight);
  align_buffer_page_end(dst_u, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(dst_v, kWidth / 2 * kHeight / 2);

  MemRandomize(src_argb, kWidth * kHeight * 4);

  // BT.601
  ARGBToI420Matrix(src_argb, kWidth * 4, dst_y, kWidth, dst_u, kWidth / 2,
                   dst_v, kWidth / 2, &kArgbI601Constants, kWidth, kHeight);
  // Verify against non-matrix version
  align_buffer_page_end(ref_y, kWidth * kHeight);
  align_buffer_page_end(ref_u, kWidth / 2 * kHeight / 2);
  align_buffer_page_end(ref_v, kWidth / 2 * kHeight / 2);
  ARGBToI420(src_argb, kWidth * 4, ref_y, kWidth, ref_u, kWidth / 2, ref_v,
             kWidth / 2, kWidth, kHeight);
  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth / 2 * kHeight / 2; ++i) {
    ASSERT_EQ(dst_u[i], ref_u[i]);
    ASSERT_EQ(dst_v[i], ref_v[i]);
  }

  // JPEG
  ARGBToI420Matrix(src_argb, kWidth * 4, dst_y, kWidth, dst_u, kWidth / 2,
                   dst_v, kWidth / 2, &kArgbJPEGConstants, kWidth, kHeight);
  // Verify against non-matrix version
  ARGBToJ420(src_argb, kWidth * 4, ref_y, kWidth, ref_u, kWidth / 2, ref_v,
             kWidth / 2, kWidth, kHeight);
  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth / 2 * kHeight / 2; ++i) {
    ASSERT_EQ(dst_u[i], ref_u[i]);
    ASSERT_EQ(dst_v[i], ref_v[i]);
  }

  // BT.709
  ARGBToI420Matrix(src_argb, kWidth * 4, dst_y, kWidth, dst_u, kWidth / 2,
                   dst_v, kWidth / 2, &kArgbH709Constants, kWidth, kHeight);
  // Just check if it returns 0 for now.
  // In a real test we'd have reference values.

  // BT.2020
  ARGBToI420Matrix(src_argb, kWidth * 4, dst_y, kWidth, dst_u, kWidth / 2,
                   dst_v, kWidth / 2, &kArgbU2020Constants, kWidth, kHeight);

  // Reference BT.709 (limited range)
  // Y = round(0.2126 * 219 / 255 * R + 0.7152 * 219 / 255 * G + 0.0722 * 219 /
  // 255 * B + 16) Y = round(0.1826 * R + 0.6142 * G + 0.0620 * B + 16) 47 * 255
  // + 157 * 255 + 16 * 255 + 4224 = 11985 + 40035 + 4080 + 4224 = 60324 60324 /
  // 256 = 235.64 -> 235. Correct.

  for (int i = 0; i < kWidth * kHeight * 4; ++i)
    src_argb[i] = 255;
  ARGBToI420Matrix(src_argb, kWidth * 4, dst_y, kWidth, dst_u, kWidth / 2,
                   dst_v, kWidth / 2, &kArgbH709Constants, kWidth, kHeight);
  ASSERT_EQ(dst_y[0], 235);
  ASSERT_EQ(dst_u[0], 128);
  ASSERT_EQ(dst_v[0], 128);

  for (int i = 0; i < kWidth * kHeight * 4; i += 4) {
    src_argb[i + 0] = 0;    // B
    src_argb[i + 1] = 0;    // G
    src_argb[i + 2] = 255;  // R
    src_argb[i + 3] = 255;  // A
  }
  ARGBToI420Matrix(src_argb, kWidth * 4, dst_y, kWidth, dst_u, kWidth / 2,
                   dst_v, kWidth / 2, &kArgbH709Constants, kWidth, kHeight);
  // Y = 47 * 255 + 4224 = 11985 + 4224 = 16209. 16209 / 256 = 63.3 -> 63.
  ASSERT_EQ(dst_y[0], 63);
  // U = -26 * 255 + 32768 = -6630 + 32768 = 26138. 26138 / 256 = 102.1 -> 102.
  ASSERT_EQ(dst_u[0], 102);
  // V = 112 * 255 + 32768 = 28560 + 32768 = 61328. 61328 / 256 = 239.5 -> 239.
  ASSERT_EQ(dst_v[0], 239);

  free_aligned_buffer_page_end(src_argb);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_u);
  free_aligned_buffer_page_end(ref_v);
}

TEST_F(LibYUVConvertTest, TestARGBToI422Matrix) {
  const int kWidth = 16;
  const int kHeight = 16;
  align_buffer_page_end(src_argb, kWidth * kHeight * 4);
  align_buffer_page_end(dst_y, kWidth * kHeight);
  align_buffer_page_end(dst_u, kWidth / 2 * kHeight);
  align_buffer_page_end(dst_v, kWidth / 2 * kHeight);

  MemRandomize(src_argb, kWidth * kHeight * 4);

  // BT.601
  ARGBToI422Matrix(src_argb, kWidth * 4, dst_y, kWidth, dst_u, kWidth / 2,
                   dst_v, kWidth / 2, &kArgbI601Constants, kWidth, kHeight);
  // Verify against non-matrix version
  align_buffer_page_end(ref_y, kWidth * kHeight);
  align_buffer_page_end(ref_u, kWidth / 2 * kHeight);
  align_buffer_page_end(ref_v, kWidth / 2 * kHeight);
  ARGBToI422(src_argb, kWidth * 4, ref_y, kWidth, ref_u, kWidth / 2, ref_v,
             kWidth / 2, kWidth, kHeight);
  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth / 2 * kHeight; ++i) {
    ASSERT_EQ(dst_u[i], ref_u[i]);
    ASSERT_EQ(dst_v[i], ref_v[i]);
  }

  // JPEG
  ARGBToI422Matrix(src_argb, kWidth * 4, dst_y, kWidth, dst_u, kWidth / 2,
                   dst_v, kWidth / 2, &kArgbJPEGConstants, kWidth, kHeight);
  // Verify against non-matrix version
  ARGBToJ422(src_argb, kWidth * 4, ref_y, kWidth, ref_u, kWidth / 2, ref_v,
             kWidth / 2, kWidth, kHeight);
  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth / 2 * kHeight / 2; ++i) {
    ASSERT_EQ(dst_u[i], ref_u[i]);
    ASSERT_EQ(dst_v[i], ref_v[i]);
  }

  free_aligned_buffer_page_end(src_argb);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_u);
  free_aligned_buffer_page_end(ref_v);
}

TEST_F(LibYUVConvertTest, TestARGBToI444Matrix) {
  const int kWidth = 16;
  const int kHeight = 16;
  align_buffer_page_end(src_argb, kWidth * kHeight * 4);
  align_buffer_page_end(dst_y, kWidth * kHeight);
  align_buffer_page_end(dst_u, kWidth * kHeight);
  align_buffer_page_end(dst_v, kWidth * kHeight);

  MemRandomize(src_argb, kWidth * kHeight * 4);

  // BT.601
  ARGBToI444Matrix(src_argb, kWidth * 4, dst_y, kWidth, dst_u, kWidth, dst_v,
                   kWidth, &kArgbI601Constants, kWidth, kHeight);
  // Verify against non-matrix version
  align_buffer_page_end(ref_y, kWidth * kHeight);
  align_buffer_page_end(ref_u, kWidth * kHeight);
  align_buffer_page_end(ref_v, kWidth * kHeight);
  ARGBToI444(src_argb, kWidth * 4, ref_y, kWidth, ref_u, kWidth, ref_v, kWidth,
             kWidth, kHeight);
  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_u[i], ref_u[i]);
    ASSERT_EQ(dst_v[i], ref_v[i]);
  }

  // JPEG
  ARGBToI444Matrix(src_argb, kWidth * 4, dst_y, kWidth, dst_u, kWidth / 2,
                   dst_v, kWidth / 2, &kArgbJPEGConstants, kWidth, kHeight);
  // Verify against non-matrix version
  ARGBToJ444(src_argb, kWidth * 4, ref_y, kWidth, ref_u, kWidth / 2, ref_v,
             kWidth / 2, kWidth, kHeight);
  for (int i = 0; i < kWidth * kHeight; ++i) {
    ASSERT_EQ(dst_y[i], ref_y[i]);
  }
  for (int i = 0; i < kWidth / 2 * kHeight / 2; ++i) {
    ASSERT_EQ(dst_u[i], ref_u[i]);
    ASSERT_EQ(dst_v[i], ref_v[i]);
  }

  free_aligned_buffer_page_end(src_argb);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_u);
  free_aligned_buffer_page_end(ref_v);
}

template <typename ConvertToYUV, typename ConvertToARGB>
static void TestRGBToI420(ConvertToYUV convert_to_yuv,
                          ConvertToARGB convert_to_argb,
                          int width,
                          int height,
                          int disable_cpu_flags,
                          int benchmark_cpu_info) {
  align_buffer_page_end(src_rgb, width * height * 4);
  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_u, (width + 1) / 2 * (height + 1) / 2);
  align_buffer_page_end(dst_v, (width + 1) / 2 * (height + 1) / 2);

  align_buffer_page_end(tmp_argb, width * height * 4);
  align_buffer_page_end(ref_y, width * height);
  align_buffer_page_end(ref_u, (width + 1) / 2 * (height + 1) / 2);
  align_buffer_page_end(ref_v, (width + 1) / 2 * (height + 1) / 2);

  MemRandomize(src_rgb, width * height * 4);

  {
    SCOPED_TRACE("C_Version");
    MaskCpuFlags(disable_cpu_flags);

    // Clear buffers
    memset(dst_y, 0, width * height);
    memset(dst_u, 0, (width + 1) / 2 * (height + 1) / 2);
    memset(dst_v, 0, (width + 1) / 2 * (height + 1) / 2);
    memset(ref_y, 0, width * height);
    memset(ref_u, 0, (width + 1) / 2 * (height + 1) / 2);
    memset(ref_v, 0, (width + 1) / 2 * (height + 1) / 2);
    memset(tmp_argb, 0, width * height * 4);

    int r1 =
        convert_to_yuv(src_rgb, width * 4, dst_y, width, dst_u, (width + 1) / 2,
                       dst_v, (width + 1) / 2, width, height);
    ASSERT_EQ(r1, 0);

    int r2 =
        convert_to_argb(src_rgb, width * 4, tmp_argb, width * 4, width, height);
    ASSERT_EQ(r2, 0);

    int r3 = ARGBToI420(tmp_argb, width * 4, ref_y, width, ref_u,
                        (width + 1) / 2, ref_v, (width + 1) / 2, width, height);
    ASSERT_EQ(r3, 0);

    for (int i = 0; i < width * height; ++i) {
      ASSERT_EQ(dst_y[i], ref_y[i]);
    }
    for (int i = 0; i < (width + 1) / 2 * (height + 1) / 2; ++i) {
      ASSERT_EQ(dst_u[i], ref_u[i]);
      ASSERT_EQ(dst_v[i], ref_v[i]);
    }
  }

  {
    SCOPED_TRACE("SIMD_Version");
    MaskCpuFlags(benchmark_cpu_info);

    // Clear buffers
    memset(dst_y, 0, width * height);
    memset(dst_u, 0, (width + 1) / 2 * (height + 1) / 2);
    memset(dst_v, 0, (width + 1) / 2 * (height + 1) / 2);
    memset(ref_y, 0, width * height);
    memset(ref_u, 0, (width + 1) / 2 * (height + 1) / 2);
    memset(ref_v, 0, (width + 1) / 2 * (height + 1) / 2);
    memset(tmp_argb, 0, width * height * 4);

    int r1 =
        convert_to_yuv(src_rgb, width * 4, dst_y, width, dst_u, (width + 1) / 2,
                       dst_v, (width + 1) / 2, width, height);
    ASSERT_EQ(r1, 0);

    int r2 =
        convert_to_argb(src_rgb, width * 4, tmp_argb, width * 4, width, height);
    ASSERT_EQ(r2, 0);

    int r3 = ARGBToI420(tmp_argb, width * 4, ref_y, width, ref_u,
                        (width + 1) / 2, ref_v, (width + 1) / 2, width, height);
    ASSERT_EQ(r3, 0);

    for (int i = 0; i < width * height; ++i) {
      ASSERT_EQ(dst_y[i], ref_y[i]);
    }
    for (int i = 0; i < (width + 1) / 2 * (height + 1) / 2; ++i) {
      ASSERT_EQ(dst_u[i], ref_u[i]);
      ASSERT_EQ(dst_v[i], ref_v[i]);
    }
  }

  free_aligned_buffer_page_end(src_rgb);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
  free_aligned_buffer_page_end(tmp_argb);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_u);
  free_aligned_buffer_page_end(ref_v);
}

TEST_F(LibYUVConvertTest, BGRAToI420_Check) {
  TestRGBToI420(BGRAToI420, BGRAToARGB, 16, 16, disable_cpu_flags_,
                benchmark_cpu_info_);
  TestRGBToI420(BGRAToI420, BGRAToARGB, 17, 17, disable_cpu_flags_,
                benchmark_cpu_info_);
  TestRGBToI420(BGRAToI420, BGRAToARGB, 1280, 720, disable_cpu_flags_,
                benchmark_cpu_info_);
}

TEST_F(LibYUVConvertTest, RGBAToI420_Check) {
  TestRGBToI420(RGBAToI420, RGBAToARGB, 16, 16, disable_cpu_flags_,
                benchmark_cpu_info_);
  TestRGBToI420(RGBAToI420, RGBAToARGB, 17, 17, disable_cpu_flags_,
                benchmark_cpu_info_);
  TestRGBToI420(RGBAToI420, RGBAToARGB, 1280, 720, disable_cpu_flags_,
                benchmark_cpu_info_);
}

TEST_F(LibYUVConvertTest, ABGRToI420_Check) {
  TestRGBToI420(ABGRToI420, ABGRToARGB, 16, 16, disable_cpu_flags_,
                benchmark_cpu_info_);
  TestRGBToI420(ABGRToI420, ABGRToARGB, 17, 17, disable_cpu_flags_,
                benchmark_cpu_info_);
  TestRGBToI420(ABGRToI420, ABGRToARGB, 1280, 720, disable_cpu_flags_,
                benchmark_cpu_info_);
}

// I210ToI420/I212ToI420 funnel through I21xToI420, which scales chroma
// vertically. Verify oversize heights do not overflow a signed int.
TEST_F(LibYUVConvertTest, I21xToI420NoHeightOverflow) {
  int width = 4;
  int height = 40000;
  int half_width = (width + 1) / 2;
  int half_height = (height + 1) / 2;
  // I21x: 16-bit 4:2:2
  align_buffer_page_end_16(src_y, width * height);
  align_buffer_page_end_16(src_u, half_width * height);
  align_buffer_page_end_16(src_v, half_width * height);
  // I420: 8-bit 4:2:0
  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_u, half_width * half_height);
  align_buffer_page_end(dst_v, half_width * half_height);

  memset(src_y, 0, width * height * sizeof(uint16_t));
  memset(src_u, 0, half_width * height * sizeof(uint16_t));
  memset(src_v, 0, half_width * height * sizeof(uint16_t));

  EXPECT_EQ(0, I210ToI420(src_y, 4, src_u, 2, src_v, 2, dst_y, 4, dst_u, 2,
                          dst_v, 2, 4, 32767));
  EXPECT_EQ(0, I210ToI420(src_y, 4, src_u, 2, src_v, 2, dst_y, 4, dst_u, 2,
                          dst_v, 2, 4, 32768));
  EXPECT_EQ(0, I210ToI420(src_y, 4, src_u, 2, src_v, 2, dst_y, 4, dst_u, 2,
                          dst_v, 2, 4, 32769));
  EXPECT_EQ(0, I210ToI420(src_y, 4, src_u, 2, src_v, 2, dst_y, 4, dst_u, 2,
                          dst_v, 2, 4, -32767));
  EXPECT_EQ(0, I210ToI420(src_y, 4, src_u, 2, src_v, 2, dst_y, 4, dst_u, 2,
                          dst_v, 2, 4, -32768));
  EXPECT_EQ(0, I210ToI420(src_y, 4, src_u, 2, src_v, 2, dst_y, 4, dst_u, 2,
                          dst_v, 2, 4, -32769));
  EXPECT_EQ(0, I212ToI420(src_y, 4, src_u, 2, src_v, 2, dst_y, 4, dst_u, 2,
                          dst_v, 2, 4, 32767));
  EXPECT_EQ(0, I212ToI420(src_y, 4, src_u, 2, src_v, 2, dst_y, 4, dst_u, 2,
                          dst_v, 2, 4, 32768));
  EXPECT_EQ(0, I212ToI420(src_y, 4, src_u, 2, src_v, 2, dst_y, 4, dst_u, 2,
                          dst_v, 2, 4, 32769));
  EXPECT_EQ(0, I212ToI420(src_y, 4, src_u, 2, src_v, 2, dst_y, 4, dst_u, 2,
                          dst_v, 2, 4, -32767));
  EXPECT_EQ(0, I212ToI420(src_y, 4, src_u, 2, src_v, 2, dst_y, 4, dst_u, 2,
                          dst_v, 2, 4, -32768));
  EXPECT_EQ(0, I212ToI420(src_y, 4, src_u, 2, src_v, 2, dst_y, 4, dst_u, 2,
                          dst_v, 2, 4, -32769));

  free_aligned_buffer_page_end_16(src_y);
  free_aligned_buffer_page_end_16(src_u);
  free_aligned_buffer_page_end_16(src_v);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
}

// Call YUY2ToNV12() with a width that is not a multiple of 32. Verify there is
// no stack buffer overflow in YUY2ToNVUVRow_Any_AVX2().
TEST_F(LibYUVConvertTest, YUY2ToNV12Overflow) {
  int width = 40 * 32 + 30;  // 1310
  int height = 4;
  int src_stride_yuy2 = width * 2;
  align_buffer_page_end(src_yuy2, src_stride_yuy2 * height);
  align_buffer_page_end(dst_y, width * height);
  align_buffer_page_end(dst_uv, width * ((height + 1) / 2));
  memset(src_yuy2, 0xA5, src_stride_yuy2 * height);
  EXPECT_EQ(0, YUY2ToNV12(src_yuy2, src_stride_yuy2, dst_y, width, dst_uv,
                          width, width, height));
  free_aligned_buffer_page_end(src_yuy2);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_uv);
}

static int GetI422TestCpuMasks(int benchmark_cpu_info, int cpu_masks[4]) {
  const int base_mask = benchmark_cpu_info ? benchmark_cpu_info : -1;
  int num_masks = 0;
  cpu_masks[num_masks++] = benchmark_cpu_info;
#if defined(__x86_64__) || defined(_M_X64) || defined(__i386__) || \
    defined(_M_IX86)
  if (TestCpuFlag(kCpuHasAVX512BW)) {
    cpu_masks[num_masks++] = base_mask & ~kCpuHasAVX512BW;
  }
  if (TestCpuFlag(kCpuHasAVX2)) {
    cpu_masks[num_masks++] = base_mask & ~(kCpuHasAVX512BW | kCpuHasAVX2);
  }
#elif defined(__aarch64__)
  if (TestCpuFlag(kCpuHasSME)) {
    cpu_masks[num_masks++] = base_mask & ~kCpuHasSME;
  }
  if (TestCpuFlag(kCpuHasSVE2)) {
    cpu_masks[num_masks++] = base_mask & ~(kCpuHasSME | kCpuHasSVE2);
  }
#elif defined(__loongarch__)
  if (TestCpuFlag(kCpuHasLASX)) {
    cpu_masks[num_masks++] = base_mask & ~kCpuHasLASX;
  }
#endif
  return num_masks;
}

TEST_F(LibYUVConvertTest, I422ToNV21Widths) {
  const int kHeights[] = {1, 2, 3, 4, -1, -3, -4};
  const int kWidths[] = {1,   2,   3,   15,  16,  17,  30,  31,  32,
                         33,  62,  63,  64,  65,  66,  126, 127, 128,
                         129, 130, 254, 255, 256, 257, 258};
  const int kMaxWidth = 258;
  const int kMaxHalfWidth = (kMaxWidth + 1) >> 1;
  const int kMaxHeight = 4;

  int cpu_masks[4];
  const int num_masks = GetI422TestCpuMasks(benchmark_cpu_info_, cpu_masks);

  size_t total_y = 0;
  size_t total_vu = 0;
  for (int height : kHeights) {
    const int abs_h = height < 0 ? -height : height;
    const int halfheight = (abs_h + 1) >> 1;
    for (int width : kWidths) {
      const int halfwidth = (width + 1) >> 1;
      total_y += static_cast<size_t>(width) * abs_h;
      total_vu += static_cast<size_t>(halfwidth) * 2 * halfheight;
    }
  }

  align_buffer_page_end(master_y, kMaxWidth * kMaxHeight);
  align_buffer_page_end(master_u, kMaxHalfWidth * kMaxHeight);
  align_buffer_page_end(master_v, kMaxHalfWidth * kMaxHeight);
  align_buffer_page_end(ref_y, total_y);
  align_buffer_page_end(ref_vu, total_vu);
  MemRandomize(master_y, kMaxWidth * kMaxHeight);
  MemRandomize(master_u, kMaxHalfWidth * kMaxHeight);
  MemRandomize(master_v, kMaxHalfWidth * kMaxHeight);

  MaskCpuFlags(disable_cpu_flags_);
  size_t y_off = 0;
  size_t vu_off = 0;
  for (int height : kHeights) {
    const int abs_h = height < 0 ? -height : height;
    const int halfheight = (abs_h + 1) >> 1;
    for (int width : kWidths) {
      const int halfwidth = (width + 1) >> 1;
      EXPECT_EQ(0, I422ToNV21(master_y, width, master_u, halfwidth, master_v,
                              halfwidth, ref_y + y_off, width, ref_vu + vu_off,
                              halfwidth * 2, width, height));
      y_off += static_cast<size_t>(width) * abs_h;
      vu_off += static_cast<size_t>(halfwidth) * 2 * halfheight;
    }
  }

  for (int m = 0; m < num_masks; ++m) {
    const int cpu_mask = cpu_masks[m];
    MaskCpuFlags(cpu_mask);
    y_off = 0;
    vu_off = 0;
    for (int height : kHeights) {
      const int abs_h = height < 0 ? -height : height;
      const int halfheight = (abs_h + 1) >> 1;
      for (int width : kWidths) {
        const int halfwidth = (width + 1) >> 1;
        align_buffer_page_end(src_y, width * abs_h);
        align_buffer_page_end(src_u, halfwidth * abs_h);
        align_buffer_page_end(src_v, halfwidth * abs_h);
        align_buffer_page_end(dst_y_opt, width * abs_h);
        align_buffer_page_end(dst_vu_opt, halfwidth * 2 * halfheight);
        memcpy(src_y, master_y, width * abs_h);
        memcpy(src_u, master_u, halfwidth * abs_h);
        memcpy(src_v, master_v, halfwidth * abs_h);

        memset(dst_y_opt, 0, width * abs_h);
        memset(dst_vu_opt, 0, halfwidth * 2 * halfheight);
        EXPECT_EQ(0, I422ToNV21(src_y, width, src_u, halfwidth, src_v,
                                halfwidth, dst_y_opt, width, dst_vu_opt,
                                halfwidth * 2, width, height));
        EXPECT_EQ(0, memcmp(ref_y + y_off, dst_y_opt, width * abs_h))
            << "cpu_mask=" << cpu_mask << " width=" << width
            << " height=" << height;
        EXPECT_EQ(
            0, memcmp(ref_vu + vu_off, dst_vu_opt, halfwidth * 2 * halfheight))
            << "cpu_mask=" << cpu_mask << " width=" << width
            << " height=" << height;

        // Also test NULL dst_y (UV-only conversion).
        memset(dst_vu_opt, 0, halfwidth * 2 * halfheight);
        EXPECT_EQ(
            0, I422ToNV21(NULL, 0, src_u, halfwidth, src_v, halfwidth, NULL, 0,
                          dst_vu_opt, halfwidth * 2, width, height));
        EXPECT_EQ(
            0, memcmp(ref_vu + vu_off, dst_vu_opt, halfwidth * 2 * halfheight))
            << "cpu_mask=" << cpu_mask << " width=" << width
            << " height=" << height;

        y_off += static_cast<size_t>(width) * abs_h;
        vu_off += static_cast<size_t>(halfwidth) * 2 * halfheight;

        free_aligned_buffer_page_end(src_y);
        free_aligned_buffer_page_end(src_u);
        free_aligned_buffer_page_end(src_v);
        free_aligned_buffer_page_end(dst_y_opt);
        free_aligned_buffer_page_end(dst_vu_opt);
      }
    }
  }
  if (cpu_masks[num_masks - 1] != benchmark_cpu_info_) {
    MaskCpuFlags(benchmark_cpu_info_);
  }

  free_aligned_buffer_page_end(master_y);
  free_aligned_buffer_page_end(master_u);
  free_aligned_buffer_page_end(master_v);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_vu);
}

TEST_F(LibYUVConvertTest, I422ToI420Widths) {
  const int kHeights[] = {1, 2, 3, 4, -1, -3, -4};
  const int kWidths[] = {1,   2,   3,   15,  16,  17,  30,  31,  32,
                         33,  62,  63,  64,  65,  66,  126, 127, 128,
                         129, 130, 254, 255, 256, 257, 258};
  const int kMaxWidth = 258;
  const int kMaxHalfWidth = (kMaxWidth + 1) >> 1;
  const int kMaxHeight = 4;

  int cpu_masks[4];
  const int num_masks = GetI422TestCpuMasks(benchmark_cpu_info_, cpu_masks);

  size_t total_y = 0;
  size_t total_uv = 0;
  for (int height : kHeights) {
    const int abs_h = height < 0 ? -height : height;
    const int halfheight = (abs_h + 1) >> 1;
    for (int width : kWidths) {
      const int halfwidth = (width + 1) >> 1;
      total_y += static_cast<size_t>(width) * abs_h;
      total_uv += static_cast<size_t>(halfwidth) * halfheight;
    }
  }

  align_buffer_page_end(master_y, kMaxWidth * kMaxHeight);
  align_buffer_page_end(master_u, kMaxHalfWidth * kMaxHeight);
  align_buffer_page_end(master_v, kMaxHalfWidth * kMaxHeight);
  align_buffer_page_end(ref_y, total_y);
  align_buffer_page_end(ref_u, total_uv);
  align_buffer_page_end(ref_v, total_uv);
  MemRandomize(master_y, kMaxWidth * kMaxHeight);
  MemRandomize(master_u, kMaxHalfWidth * kMaxHeight);
  MemRandomize(master_v, kMaxHalfWidth * kMaxHeight);

  MaskCpuFlags(disable_cpu_flags_);
  size_t y_off = 0;
  size_t uv_off = 0;
  for (int height : kHeights) {
    const int abs_h = height < 0 ? -height : height;
    const int halfheight = (abs_h + 1) >> 1;
    for (int width : kWidths) {
      const int halfwidth = (width + 1) >> 1;
      EXPECT_EQ(
          0, I422ToI420(master_y, width, master_u, halfwidth, master_v,
                        halfwidth, ref_y + y_off, width, ref_u + uv_off,
                        halfwidth, ref_v + uv_off, halfwidth, width, height));
      y_off += static_cast<size_t>(width) * abs_h;
      uv_off += static_cast<size_t>(halfwidth) * halfheight;
    }
  }

  for (int m = 0; m < num_masks; ++m) {
    const int cpu_mask = cpu_masks[m];
    MaskCpuFlags(cpu_mask);
    y_off = 0;
    uv_off = 0;
    for (int height : kHeights) {
      const int abs_h = height < 0 ? -height : height;
      const int halfheight = (abs_h + 1) >> 1;
      for (int width : kWidths) {
        const int halfwidth = (width + 1) >> 1;
        align_buffer_page_end(src_y, width * abs_h);
        align_buffer_page_end(src_u, halfwidth * abs_h);
        align_buffer_page_end(src_v, halfwidth * abs_h);
        align_buffer_page_end(dst_y_opt, width * abs_h);
        align_buffer_page_end(dst_u_opt, halfwidth * halfheight);
        align_buffer_page_end(dst_v_opt, halfwidth * halfheight);
        memcpy(src_y, master_y, width * abs_h);
        memcpy(src_u, master_u, halfwidth * abs_h);
        memcpy(src_v, master_v, halfwidth * abs_h);

        memset(dst_y_opt, 0, width * abs_h);
        memset(dst_u_opt, 0, halfwidth * halfheight);
        memset(dst_v_opt, 0, halfwidth * halfheight);
        EXPECT_EQ(0,
                  I422ToI420(src_y, width, src_u, halfwidth, src_v, halfwidth,
                             dst_y_opt, width, dst_u_opt, halfwidth, dst_v_opt,
                             halfwidth, width, height));
        EXPECT_EQ(0, memcmp(ref_y + y_off, dst_y_opt, width * abs_h))
            << "cpu_mask=" << cpu_mask << " width=" << width
            << " height=" << height;
        EXPECT_EQ(0, memcmp(ref_u + uv_off, dst_u_opt, halfwidth * halfheight))
            << "cpu_mask=" << cpu_mask << " width=" << width
            << " height=" << height;
        EXPECT_EQ(0, memcmp(ref_v + uv_off, dst_v_opt, halfwidth * halfheight))
            << "cpu_mask=" << cpu_mask << " width=" << width
            << " height=" << height;

        // Also test NULL dst_y (UV-only conversion).
        memset(dst_u_opt, 0, halfwidth * halfheight);
        memset(dst_v_opt, 0, halfwidth * halfheight);
        EXPECT_EQ(0, I422ToI420(NULL, 0, src_u, halfwidth, src_v, halfwidth,
                                NULL, 0, dst_u_opt, halfwidth, dst_v_opt,
                                halfwidth, width, height));
        EXPECT_EQ(0, memcmp(ref_u + uv_off, dst_u_opt, halfwidth * halfheight))
            << "cpu_mask=" << cpu_mask << " width=" << width
            << " height=" << height;
        EXPECT_EQ(0, memcmp(ref_v + uv_off, dst_v_opt, halfwidth * halfheight))
            << "cpu_mask=" << cpu_mask << " width=" << width
            << " height=" << height;

        y_off += static_cast<size_t>(width) * abs_h;
        uv_off += static_cast<size_t>(halfwidth) * halfheight;

        free_aligned_buffer_page_end(src_y);
        free_aligned_buffer_page_end(src_u);
        free_aligned_buffer_page_end(src_v);
        free_aligned_buffer_page_end(dst_y_opt);
        free_aligned_buffer_page_end(dst_u_opt);
        free_aligned_buffer_page_end(dst_v_opt);
      }
    }
  }
  if (cpu_masks[num_masks - 1] != benchmark_cpu_info_) {
    MaskCpuFlags(benchmark_cpu_info_);
  }

  free_aligned_buffer_page_end(master_y);
  free_aligned_buffer_page_end(master_u);
  free_aligned_buffer_page_end(master_v);
  free_aligned_buffer_page_end(ref_y);
  free_aligned_buffer_page_end(ref_u);
  free_aligned_buffer_page_end(ref_v);
}

TEST_F(LibYUVConvertTest, I422OverflowGuards) {
  const int width = 64;
  const int halfwidth = 32;
  align_buffer_page_end(src_y, width);
  align_buffer_page_end(src_u, halfwidth);
  align_buffer_page_end(src_v, halfwidth);
  align_buffer_page_end(dst_y, width);
  align_buffer_page_end(dst_u, halfwidth);
  align_buffer_page_end(dst_v, halfwidth);
  align_buffer_page_end(dst_vu, halfwidth * 2);
  align_buffer_page_end(dst_u_ref, halfwidth);
  align_buffer_page_end(dst_v_ref, halfwidth);
  align_buffer_page_end(dst_vu_ref, halfwidth * 2);
  MemRandomize(src_y, width);
  MemRandomize(src_u, halfwidth);
  MemRandomize(src_v, halfwidth);

  // Invalid dimensions including INT_MAX width and INT_MIN height must not
  // trigger signed integer overflow before returning -1.
  EXPECT_EQ(-1, I422ToNV21(src_y, width, src_u, halfwidth, src_v, halfwidth,
                           dst_y, width, dst_vu, width, 0, 2));
  EXPECT_EQ(-1, I422ToNV21(src_y, width, src_u, halfwidth, src_v, halfwidth,
                           dst_y, width, dst_vu, width, -2, 2));
  EXPECT_EQ(-1, I422ToNV21(src_y, width, src_u, halfwidth, src_v, halfwidth,
                           dst_y, width, dst_vu, width, INT_MIN, 2));
  EXPECT_EQ(-1, I422ToNV21(src_y, width, src_u, halfwidth, src_v, halfwidth,
                           dst_y, width, dst_vu, width, INT_MAX, 0));
  EXPECT_EQ(-1, I422ToNV21(src_y, width, src_u, halfwidth, src_v, halfwidth,
                           dst_y, width, NULL, width, INT_MAX, 2));
  EXPECT_EQ(-1, I422ToNV21(src_y, width, src_u, halfwidth, src_v, halfwidth,
                           dst_y, width, dst_vu, width, width, INT_MIN));

  EXPECT_EQ(-1,
            I422ToI420(src_y, width, src_u, halfwidth, src_v, halfwidth, dst_y,
                       width, dst_u, halfwidth, dst_v, halfwidth, 0, 2));
  EXPECT_EQ(-1,
            I422ToI420(src_y, width, src_u, halfwidth, src_v, halfwidth, dst_y,
                       width, dst_u, halfwidth, dst_v, halfwidth, -2, 2));
  EXPECT_EQ(-1,
            I422ToI420(src_y, width, src_u, halfwidth, src_v, halfwidth, dst_y,
                       width, dst_u, halfwidth, dst_v, halfwidth, INT_MIN, 2));
  EXPECT_EQ(-1,
            I422ToI420(src_y, width, src_u, halfwidth, src_v, halfwidth, dst_y,
                       width, dst_u, halfwidth, dst_v, halfwidth, INT_MAX, 0));
  EXPECT_EQ(-1,
            I422ToI420(src_y, width, src_u, halfwidth, src_v, halfwidth, dst_y,
                       width, NULL, halfwidth, dst_v, halfwidth, INT_MAX, 2));
  EXPECT_EQ(-1, I422ToI420(src_y, width, src_u, halfwidth, src_v, halfwidth,
                           dst_y, width, dst_u, halfwidth, dst_v, halfwidth,
                           width, INT_MIN));

  // Negative height with INT_MIN source strides must not overflow signed int.
  EXPECT_EQ(0, I422ToNV21(NULL, 0, src_u, halfwidth, src_v, halfwidth, NULL, 0,
                          dst_vu_ref, width, width, 1));
  EXPECT_EQ(0, I422ToNV21(NULL, INT_MIN, src_u, INT_MIN, src_v, INT_MIN, NULL,
                          0, dst_vu, width, width, -1));
  EXPECT_EQ(0, memcmp(dst_vu_ref, dst_vu, width));

  EXPECT_EQ(0,
            I422ToI420(NULL, 0, src_u, halfwidth, src_v, halfwidth, NULL, 0,
                       dst_u_ref, halfwidth, dst_v_ref, halfwidth, width, 1));
  EXPECT_EQ(0, I422ToI420(NULL, INT_MIN, src_u, INT_MIN, src_v, INT_MIN, NULL,
                          0, dst_u, halfwidth, dst_v, halfwidth, width, -1));
  EXPECT_EQ(0, memcmp(dst_u_ref, dst_u, halfwidth));
  EXPECT_EQ(0, memcmp(dst_v_ref, dst_v, halfwidth));

  free_aligned_buffer_page_end(src_y);
  free_aligned_buffer_page_end(src_u);
  free_aligned_buffer_page_end(src_v);
  free_aligned_buffer_page_end(dst_y);
  free_aligned_buffer_page_end(dst_u);
  free_aligned_buffer_page_end(dst_v);
  free_aligned_buffer_page_end(dst_vu);
  free_aligned_buffer_page_end(dst_u_ref);
  free_aligned_buffer_page_end(dst_v_ref);
  free_aligned_buffer_page_end(dst_vu_ref);
}

TEST_F(LibYUVConvertTest, HalfConvertWidthsAndIdentities) {
  const int kHeights[] = {1, 2, 3, 4, -1, -3, -4};
  const int kWidths[] = {1,  2,  3,  15, 16,  17,  31,  32,
                         33, 63, 64, 65, 127, 128, 129, 257};
  const int kMaxW = 260;
  const int kMaxH = 4;

  align_buffer_page_end(y8, kMaxW * kMaxH);
  align_buffer_page_end(u8, kMaxW * kMaxH);
  align_buffer_page_end(v8, kMaxW * kMaxH);
  align_buffer_page_end(uv8, kMaxW * 2 * kMaxH);
  align_buffer_page_end(dy8_c, kMaxW * kMaxH);
  align_buffer_page_end(du8_c, kMaxW * kMaxH);
  align_buffer_page_end(dv8_c, kMaxW * kMaxH);
  align_buffer_page_end(duv8_c, kMaxW * 2 * kMaxH);
  align_buffer_page_end(dy8_opt, kMaxW * kMaxH);
  align_buffer_page_end(du8_opt, kMaxW * kMaxH);
  align_buffer_page_end(dv8_opt, kMaxW * kMaxH);
  align_buffer_page_end(duv8_opt, kMaxW * 2 * kMaxH);

  align_buffer_page_end_16(y16, kMaxW * kMaxH);
  align_buffer_page_end_16(u16, kMaxW * kMaxH);
  align_buffer_page_end_16(v16, kMaxW * kMaxH);
  align_buffer_page_end_16(uv16, kMaxW * 2 * kMaxH);
  align_buffer_page_end_16(dy16_c, kMaxW * kMaxH);
  align_buffer_page_end_16(du16_c, kMaxW * kMaxH);
  align_buffer_page_end_16(dv16_c, kMaxW * kMaxH);
  align_buffer_page_end_16(duv16_c, kMaxW * 2 * kMaxH);
  align_buffer_page_end_16(dy16_opt, kMaxW * kMaxH);
  align_buffer_page_end_16(du16_opt, kMaxW * kMaxH);
  align_buffer_page_end_16(dv16_opt, kMaxW * kMaxH);
  align_buffer_page_end_16(duv16_opt, kMaxW * 2 * kMaxH);

  MemRandomize(y8, kMaxW * kMaxH);
  MemRandomize(u8, kMaxW * kMaxH);
  MemRandomize(v8, kMaxW * kMaxH);
  MemRandomize(uv8, kMaxW * 2 * kMaxH);

  const uint16_t kEdgeVals[] = {0x0000u, 0x0001u, 0x7fffu,
                                0x8000u, 0xfffeu, 0xffffu};
  for (int i = 0; i < kMaxW * kMaxH; ++i) {
    y16[i] = (i < 24) ? kEdgeVals[i % 6] : static_cast<uint16_t>(fastrand());
    u16[i] =
        (i < 24) ? kEdgeVals[(i + 1) % 6] : static_cast<uint16_t>(fastrand());
    v16[i] =
        (i < 24) ? kEdgeVals[(i + 2) % 6] : static_cast<uint16_t>(fastrand());
  }
  for (int i = 0; i < kMaxW * 2 * kMaxH; ++i) {
    uv16[i] = (i < 48) ? kEdgeVals[i % 6] : static_cast<uint16_t>(fastrand());
  }

  int cpu_masks[4];
  const int num_masks = GetI422TestCpuMasks(benchmark_cpu_info_, cpu_masks);

  for (int height : kHeights) {
    const int abs_h = height < 0 ? -height : height;
    const int half_h = (abs_h + 1) >> 1;
    for (int width : kWidths) {
      const int half_w = (width + 1) >> 1;

      // Mathematical 1-pass vs 2-step identities in C:
      MaskCpuFlags(disable_cpu_flags_);
      // 1) NV24ToI420 == NV24ToNV12 + NV12ToI420
      EXPECT_EQ(0, NV24ToI420(y8, width, uv8, width * 2, dy8_c, width, du8_c,
                              half_w, dv8_c, half_w, width, height));
      EXPECT_EQ(0, NV24ToNV12(y8, width, uv8, width * 2, dy8_opt, width, duv8_c,
                              half_w * 2, width, height));
      EXPECT_EQ(0,
                NV12ToI420(dy8_opt, width, duv8_c, half_w * 2, dy8_opt, width,
                           du8_opt, half_w, dv8_opt, half_w, width, abs_h));
      ASSERT_EQ(0, memcmp(dy8_c, dy8_opt, width * abs_h));
      ASSERT_EQ(0, memcmp(du8_c, du8_opt, half_w * half_h));
      ASSERT_EQ(0, memcmp(dv8_c, dv8_opt, half_w * half_h));

      // 2) NV16ToI420 == NV16ToNV12 + NV12ToI420
      EXPECT_EQ(0, NV16ToI420(y8, width, uv8, half_w * 2, dy8_c, width, du8_c,
                              half_w, dv8_c, half_w, width, height));
      EXPECT_EQ(0, NV16ToNV12(y8, width, uv8, half_w * 2, dy8_opt, width,
                              duv8_c, half_w * 2, width, height));
      EXPECT_EQ(0,
                NV12ToI420(dy8_opt, width, duv8_c, half_w * 2, dy8_opt, width,
                           du8_opt, half_w, dv8_opt, half_w, width, abs_h));
      ASSERT_EQ(0, memcmp(dy8_c, dy8_opt, width * abs_h));
      ASSERT_EQ(0, memcmp(du8_c, du8_opt, half_w * half_h));
      ASSERT_EQ(0, memcmp(dv8_c, dv8_opt, half_w * half_h));

      // 3) I422ToNV12 == I422ToI420 + I420ToNV12
      EXPECT_EQ(0, I422ToNV12(y8, width, u8, half_w, v8, half_w, dy8_c, width,
                              duv8_c, half_w * 2, width, height));
      EXPECT_EQ(0, I422ToI420(y8, width, u8, half_w, v8, half_w, dy8_opt, width,
                              du8_opt, half_w, dv8_opt, half_w, width, height));
      EXPECT_EQ(0,
                I420ToNV12(dy8_opt, width, du8_opt, half_w, dv8_opt, half_w,
                           dy8_opt, width, duv8_opt, half_w * 2, width, abs_h));
      ASSERT_EQ(0, memcmp(dy8_c, dy8_opt, width * abs_h));
      ASSERT_EQ(0, memcmp(duv8_c, duv8_opt, half_w * 2 * half_h));

      // Multi-CPU-mask exact byte-level verification (including full 16-bit
      // unsigned values 0..65535 for P416/P216/P016/I410/I210/I010):
      for (int m = 0; m < num_masks; ++m) {
        const int cpu_mask = cpu_masks[m];

        // I444ToI422 & I444ToI420
        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0, I444ToI422(y8, width, u8, width, v8, width, dy8_c, width,
                                du8_c, half_w, dv8_c, half_w, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(0,
                  I444ToI422(y8, width, u8, width, v8, width, dy8_opt, width,
                             du8_opt, half_w, dv8_opt, half_w, width, height));
        ASSERT_EQ(0, memcmp(dy8_c, dy8_opt, width * abs_h));
        ASSERT_EQ(0, memcmp(du8_c, du8_opt, half_w * abs_h));
        ASSERT_EQ(0, memcmp(dv8_c, dv8_opt, half_w * abs_h));

        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0, I444ToI420(y8, width, u8, width, v8, width, dy8_c, width,
                                du8_c, half_w, dv8_c, half_w, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(0,
                  I444ToI420(y8, width, u8, width, v8, width, dy8_opt, width,
                             du8_opt, half_w, dv8_opt, half_w, width, height));
        ASSERT_EQ(0, memcmp(dy8_c, dy8_opt, width * abs_h));
        ASSERT_EQ(0, memcmp(du8_c, du8_opt, half_w * half_h));
        ASSERT_EQ(0, memcmp(dv8_c, dv8_opt, half_w * half_h));

        // I422ToNV12, NV16ToI420, NV24ToI420, NV24ToNV16, NV16ToNV12,
        // NV24ToNV12
        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0, I422ToNV12(y8, width, u8, half_w, v8, half_w, dy8_c, width,
                                duv8_c, half_w * 2, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(0, I422ToNV12(y8, width, u8, half_w, v8, half_w, dy8_opt,
                                width, duv8_opt, half_w * 2, width, height));
        ASSERT_EQ(0, memcmp(dy8_c, dy8_opt, width * abs_h));
        ASSERT_EQ(0, memcmp(duv8_c, duv8_opt, half_w * 2 * half_h));

        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0, NV16ToI420(y8, width, uv8, half_w * 2, dy8_c, width, du8_c,
                                half_w, dv8_c, half_w, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(
            0, NV16ToI420(y8, width, uv8, half_w * 2, dy8_opt, width, du8_opt,
                          half_w, dv8_opt, half_w, width, height));
        ASSERT_EQ(0, memcmp(dy8_c, dy8_opt, width * abs_h));
        ASSERT_EQ(0, memcmp(du8_c, du8_opt, half_w * half_h));
        ASSERT_EQ(0, memcmp(dv8_c, dv8_opt, half_w * half_h));

        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0, NV24ToI420(y8, width, uv8, width * 2, dy8_c, width, du8_c,
                                half_w, dv8_c, half_w, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(0,
                  NV24ToI420(y8, width, uv8, width * 2, dy8_opt, width, du8_opt,
                             half_w, dv8_opt, half_w, width, height));
        ASSERT_EQ(0, memcmp(dy8_c, dy8_opt, width * abs_h));
        ASSERT_EQ(0, memcmp(du8_c, du8_opt, half_w * half_h));
        ASSERT_EQ(0, memcmp(dv8_c, dv8_opt, half_w * half_h));

        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0, NV24ToNV16(y8, width, uv8, width * 2, dy8_c, width, duv8_c,
                                half_w * 2, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(0, NV24ToNV16(y8, width, uv8, width * 2, dy8_opt, width,
                                duv8_opt, half_w * 2, width, height));
        ASSERT_EQ(0, memcmp(dy8_c, dy8_opt, width * abs_h));
        ASSERT_EQ(0, memcmp(duv8_c, duv8_opt, half_w * 2 * abs_h));

        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0, NV16ToNV12(y8, width, uv8, half_w * 2, dy8_c, width,
                                duv8_c, half_w * 2, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(0, NV16ToNV12(y8, width, uv8, half_w * 2, dy8_opt, width,
                                duv8_opt, half_w * 2, width, height));
        ASSERT_EQ(0, memcmp(dy8_c, dy8_opt, width * abs_h));
        ASSERT_EQ(0, memcmp(duv8_c, duv8_opt, half_w * 2 * half_h));

        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0, NV24ToNV12(y8, width, uv8, width * 2, dy8_c, width, duv8_c,
                                half_w * 2, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(0, NV24ToNV12(y8, width, uv8, width * 2, dy8_opt, width,
                                duv8_opt, half_w * 2, width, height));
        ASSERT_EQ(0, memcmp(dy8_c, dy8_opt, width * abs_h));
        ASSERT_EQ(0, memcmp(duv8_c, duv8_opt, half_w * 2 * half_h));

        // 16-bit full-range (0..65535) byte-exact comparisons:
        // I410ToI210, I410ToI010, I210ToI010, P410ToP210, P210ToP010,
        // P410ToP010
        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0,
                  I410ToI210(y16, width, u16, width, v16, width, dy16_c, width,
                             du16_c, half_w, dv16_c, half_w, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(
            0, I410ToI210(y16, width, u16, width, v16, width, dy16_opt, width,
                          du16_opt, half_w, dv16_opt, half_w, width, height));
        ASSERT_EQ(0, memcmp(dy16_c, dy16_opt, width * abs_h * 2));
        ASSERT_EQ(0, memcmp(du16_c, du16_opt, half_w * abs_h * 2));
        ASSERT_EQ(0, memcmp(dv16_c, dv16_opt, half_w * abs_h * 2));

        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0,
                  I410ToI010(y16, width, u16, width, v16, width, dy16_c, width,
                             du16_c, half_w, dv16_c, half_w, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(
            0, I410ToI010(y16, width, u16, width, v16, width, dy16_opt, width,
                          du16_opt, half_w, dv16_opt, half_w, width, height));
        ASSERT_EQ(0, memcmp(dy16_c, dy16_opt, width * abs_h * 2));
        ASSERT_EQ(0, memcmp(du16_c, du16_opt, half_w * half_h * 2));
        ASSERT_EQ(0, memcmp(dv16_c, dv16_opt, half_w * half_h * 2));

        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(
            0, I210ToI010(y16, width, u16, half_w, v16, half_w, dy16_c, width,
                          du16_c, half_w, dv16_c, half_w, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(
            0, I210ToI010(y16, width, u16, half_w, v16, half_w, dy16_opt, width,
                          du16_opt, half_w, dv16_opt, half_w, width, height));
        ASSERT_EQ(0, memcmp(dy16_c, dy16_opt, width * abs_h * 2));
        ASSERT_EQ(0, memcmp(du16_c, du16_opt, half_w * half_h * 2));
        ASSERT_EQ(0, memcmp(dv16_c, dv16_opt, half_w * half_h * 2));

        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0, P410ToP210(y16, width, uv16, width * 2, dy16_c, width,
                                duv16_c, half_w * 2, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(0, P410ToP210(y16, width, uv16, width * 2, dy16_opt, width,
                                duv16_opt, half_w * 2, width, height));
        ASSERT_EQ(0, memcmp(dy16_c, dy16_opt, width * abs_h * 2));
        ASSERT_EQ(0, memcmp(duv16_c, duv16_opt, half_w * 2 * abs_h * 2));

        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0, P210ToP010(y16, width, uv16, half_w * 2, dy16_c, width,
                                duv16_c, half_w * 2, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(0, P210ToP010(y16, width, uv16, half_w * 2, dy16_opt, width,
                                duv16_opt, half_w * 2, width, height));
        ASSERT_EQ(0, memcmp(dy16_c, dy16_opt, width * abs_h * 2));
        ASSERT_EQ(0, memcmp(duv16_c, duv16_opt, half_w * 2 * half_h * 2));

        MaskCpuFlags(disable_cpu_flags_);
        EXPECT_EQ(0, P410ToP010(y16, width, uv16, width * 2, dy16_c, width,
                                duv16_c, half_w * 2, width, height));
        MaskCpuFlags(cpu_mask);
        EXPECT_EQ(0, P410ToP010(y16, width, uv16, width * 2, dy16_c, width,
                                duv16_opt, half_w * 2, width, height));
        ASSERT_EQ(0, memcmp(duv16_c, duv16_opt, half_w * 2 * half_h * 2));
      }
    }
  }
  MaskCpuFlags(benchmark_cpu_info_);

  free_aligned_buffer_page_end(y8);
  free_aligned_buffer_page_end(u8);
  free_aligned_buffer_page_end(v8);
  free_aligned_buffer_page_end(uv8);
  free_aligned_buffer_page_end(dy8_c);
  free_aligned_buffer_page_end(du8_c);
  free_aligned_buffer_page_end(dv8_c);
  free_aligned_buffer_page_end(duv8_c);
  free_aligned_buffer_page_end(dy8_opt);
  free_aligned_buffer_page_end(du8_opt);
  free_aligned_buffer_page_end(dv8_opt);
  free_aligned_buffer_page_end(duv8_opt);
  free_aligned_buffer_page_end_16(y16);
  free_aligned_buffer_page_end_16(u16);
  free_aligned_buffer_page_end_16(v16);
  free_aligned_buffer_page_end_16(uv16);
  free_aligned_buffer_page_end_16(dy16_c);
  free_aligned_buffer_page_end_16(du16_c);
  free_aligned_buffer_page_end_16(dv16_c);
  free_aligned_buffer_page_end_16(duv16_c);
  free_aligned_buffer_page_end_16(dy16_opt);
  free_aligned_buffer_page_end_16(du16_opt);
  free_aligned_buffer_page_end_16(dv16_opt);
  free_aligned_buffer_page_end_16(duv16_opt);
}

TEST_F(LibYUVConvertTest, HalfConvertOverflowGuards) {
  const int w = 32;
  const int hw = 16;
  align_buffer_page_end(y8, w);
  align_buffer_page_end(u8, w);
  align_buffer_page_end(v8, w);
  align_buffer_page_end(uv8, w * 2);
  align_buffer_page_end(dy8, w);
  align_buffer_page_end(du8, w);
  align_buffer_page_end(dv8, w);
  align_buffer_page_end(duv8, w * 2);
  align_buffer_page_end_16(y16, w);
  align_buffer_page_end_16(u16, w);
  align_buffer_page_end_16(v16, w);
  align_buffer_page_end_16(uv16, w * 2);
  align_buffer_page_end_16(dy16, w);
  align_buffer_page_end_16(du16, w);
  align_buffer_page_end_16(dv16, w);
  align_buffer_page_end_16(duv16, w * 2);
  MemRandomize(y8, w);
  MemRandomize(u8, w);
  MemRandomize(v8, w);
  MemRandomize(uv8, w * 2);
  MemRandomize(reinterpret_cast<uint8_t*>(y16), w * 2);
  MemRandomize(reinterpret_cast<uint8_t*>(u16), w * 2);
  MemRandomize(reinterpret_cast<uint8_t*>(v16), w * 2);
  MemRandomize(reinterpret_cast<uint8_t*>(uv16), w * 4);

  EXPECT_EQ(-1, I444ToI422(y8, w, u8, w, v8, w, dy8, w, du8, hw, dv8, hw,
                           INT_MAX, 0));
  EXPECT_EQ(-1, I444ToI422(y8, w, u8, w, v8, w, dy8, w, du8, hw, dv8, hw, w,
                           INT_MIN));
  EXPECT_EQ(0, I444ToI422(NULL, INT_MIN, u8, INT_MIN, v8, INT_MIN, NULL, 0, du8,
                          hw, dv8, hw, w, -1));

  EXPECT_EQ(-1, I444ToI420(y8, w, u8, w, v8, w, dy8, w, du8, hw, dv8, hw,
                           INT_MAX, 0));
  EXPECT_EQ(-1, I444ToI420(y8, w, u8, w, v8, w, dy8, w, du8, hw, dv8, hw, w,
                           INT_MIN));
  EXPECT_EQ(0, I444ToI420(NULL, INT_MIN, u8, INT_MIN, v8, INT_MIN, NULL, 0, du8,
                          hw, dv8, hw, w, -1));

  EXPECT_EQ(-1, I422ToNV12(y8, w, u8, hw, v8, hw, dy8, w, duv8, w, INT_MAX, 0));
  EXPECT_EQ(-1, I422ToNV12(y8, w, u8, hw, v8, hw, dy8, w, duv8, w, w, INT_MIN));
  EXPECT_EQ(0, I422ToNV12(NULL, INT_MIN, u8, INT_MIN, v8, INT_MIN, NULL, 0,
                          duv8, w, w, -1));

  EXPECT_EQ(-1,
            NV16ToI420(y8, w, uv8, w, dy8, w, du8, hw, dv8, hw, INT_MAX, 2));
  EXPECT_EQ(-1,
            NV16ToI420(y8, w, uv8, w, dy8, w, du8, hw, dv8, hw, w, INT_MIN));
  EXPECT_EQ(0, NV16ToI420(NULL, INT_MIN, uv8, INT_MIN, NULL, 0, du8, hw, dv8,
                          hw, w, -1));

  EXPECT_EQ(
      -1, NV24ToI420(y8, w, uv8, w * 2, dy8, w, du8, hw, dv8, hw, INT_MAX, 2));
  EXPECT_EQ(
      -1, NV24ToI420(y8, w, uv8, w * 2, dy8, w, du8, hw, dv8, hw, w, INT_MIN));
  EXPECT_EQ(0, NV24ToI420(NULL, INT_MIN, uv8, INT_MIN, NULL, 0, du8, hw, dv8,
                          hw, w, -1));

  EXPECT_EQ(-1, NV24ToNV16(y8, w, uv8, w * 2, dy8, w, duv8, w, INT_MAX, 0));
  EXPECT_EQ(-1, NV24ToNV16(y8, w, uv8, w * 2, dy8, w, NULL, w, INT_MAX, 2));
  EXPECT_EQ(-1, NV24ToNV16(y8, w, uv8, w * 2, dy8, w, duv8, w, w, INT_MIN));
  EXPECT_EQ(0,
            NV24ToNV16(NULL, INT_MIN, uv8, INT_MIN, NULL, 0, duv8, w, w, -1));

  EXPECT_EQ(-1, NV16ToNV12(y8, w, uv8, w, dy8, w, duv8, w, INT_MAX, 2));
  EXPECT_EQ(-1, NV16ToNV12(y8, w, uv8, w, dy8, w, duv8, w, w, INT_MIN));
  EXPECT_EQ(0,
            NV16ToNV12(NULL, INT_MIN, uv8, INT_MIN, NULL, 0, duv8, w, w, -1));

  EXPECT_EQ(-1, NV24ToNV12(y8, w, uv8, w * 2, dy8, w, duv8, w, INT_MAX, 0));
  EXPECT_EQ(-1, NV24ToNV12(y8, w, uv8, w * 2, dy8, w, NULL, w, INT_MAX, 2));
  EXPECT_EQ(-1, NV24ToNV12(y8, w, uv8, w * 2, dy8, w, duv8, w, w, INT_MIN));
  EXPECT_EQ(0,
            NV24ToNV12(NULL, INT_MIN, uv8, INT_MIN, NULL, 0, duv8, w, w, -1));

  EXPECT_EQ(-1, I410ToI210(y16, w, u16, w, v16, w, dy16, w, du16, hw, dv16, hw,
                           INT_MAX, 0));
  EXPECT_EQ(-1, I410ToI210(y16, w, u16, w, v16, w, dy16, w, NULL, hw, dv16, hw,
                           INT_MAX, 2));
  EXPECT_EQ(0, I410ToI210(NULL, INT_MIN, u16, INT_MIN, v16, INT_MIN, NULL, 0,
                          du16, hw, dv16, hw, w, -1));
  EXPECT_EQ(0, I410ToI010(NULL, INT_MIN, u16, INT_MIN, v16, INT_MIN, NULL, 0,
                          du16, hw, dv16, hw, w, -1));
  EXPECT_EQ(0, I210ToI010(NULL, INT_MIN, u16, INT_MIN, v16, INT_MIN, NULL, 0,
                          du16, hw, dv16, hw, w, -1));

  EXPECT_EQ(-1, P410ToP210(y16, w, uv16, w * 2, dy16, w, duv16, w, INT_MAX, 0));
  EXPECT_EQ(-1, P410ToP210(y16, w, uv16, w * 2, dy16, w, NULL, w, INT_MAX, 2));
  EXPECT_EQ(0,
            P410ToP210(NULL, INT_MIN, uv16, INT_MIN, NULL, 0, duv16, w, w, -1));
  EXPECT_EQ(-1, P210ToP010(y16, w, uv16, w, dy16, w, duv16, w, INT_MAX, 2));
  EXPECT_EQ(0,
            P210ToP010(NULL, INT_MIN, uv16, INT_MIN, NULL, 0, duv16, w, w, -1));
  EXPECT_EQ(-1, P410ToP010(y16, w, uv16, w * 2, dy16, w, duv16, w, INT_MAX, 0));
  EXPECT_EQ(-1, P410ToP010(y16, w, uv16, w * 2, dy16, w, NULL, w, INT_MAX, 2));
  EXPECT_EQ(0,
            P410ToP010(NULL, INT_MIN, uv16, INT_MIN, NULL, 0, duv16, w, w, -1));

  free_aligned_buffer_page_end(y8);
  free_aligned_buffer_page_end(u8);
  free_aligned_buffer_page_end(v8);
  free_aligned_buffer_page_end(uv8);
  free_aligned_buffer_page_end(dy8);
  free_aligned_buffer_page_end(du8);
  free_aligned_buffer_page_end(dv8);
  free_aligned_buffer_page_end(duv8);
  free_aligned_buffer_page_end_16(y16);
  free_aligned_buffer_page_end_16(u16);
  free_aligned_buffer_page_end_16(v16);
  free_aligned_buffer_page_end_16(uv16);
  free_aligned_buffer_page_end_16(dy16);
  free_aligned_buffer_page_end_16(du16);
  free_aligned_buffer_page_end_16(dv16);
  free_aligned_buffer_page_end_16(duv16);
}

#endif  // !defined(LEAN_TESTS)

}  // namespace libyuv
