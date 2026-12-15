/*
 *  Copyright 2014 The LibYuv Project Authors. All rights reserved.
 *
 *  Use of this source code is governed by a BSD-style license
 *  that can be found in the LICENSE file in the root of the source
 *  tree. An additional intellectual property rights grant can be found
 *  in the file PATENTS. All contributing project authors may
 *  be found in the AUTHORS file in the root of the source tree.
 */

#include "libyuv/convert_from_argb.h"
#include "libyuv/row.h"

#ifdef __cplusplus
namespace libyuv {
extern "C" {
#endif

// Enable LIBYUV_USE_ST2, LIBYUV_USE_ST3, LIBYUV_USE_ST4 for CPUs that prefer
// STn over ZIP1+ST1
// Exynos M1, M2, M3 are slow with ST2, ST3 and ST4 instructions.

// Note: every register written by an inline asm block (vector, general
// purpose, mask/predicate, "cc" for flags and "memory" for stores) must be
// listed in its clobber list, even when the ABI treats it as caller-saved.
// With LTO/LTCG the compiler may keep values live in any register across the
// asm statement, and other OS ABIs (e.g. Windows) differ in which registers
// are callee-saved. List "memory" first, then "cc", then registers.

// This module is for GCC Neon armv8 64 bit.
#if !defined(LIBYUV_DISABLE_NEON) && defined(__aarch64__)

#if defined(__clang__)
#pragma clang attribute push(__attribute__((target("dotprod,i8mm"))), \
                             apply_to = function)
#elif defined(__GNUC__)
#pragma GCC push_options
#pragma GCC target("+dotprod+i8mm")
#endif

// v0.8h: Y
// v1.16b: 8U, 8V

// Read 8 Y, 4 U and 4 V from 422
#define READYUV422                               \
  "ldr        d0, [%[src_y]], #8             \n" \
  "ldr        s1, [%[src_u]], #4             \n" \
  "ldr        s2, [%[src_v]], #4             \n" \
  "zip1       v0.16b, v0.16b, v0.16b         \n" \
  "prfm       pldl1keep, [%[src_y], 448]     \n" \
  "zip1       v1.8b, v1.8b, v1.8b            \n" \
  "zip1       v2.8b, v2.8b, v2.8b            \n" \
  "prfm       pldl1keep, [%[src_u], 128]     \n" \
  "prfm       pldl1keep, [%[src_v], 128]     \n"

// Read 8 Y, 4 U and 4 V from 210
#define READYUV210                               \
  "ldr        q2, [%[src_y]], #16            \n" \
  "ldr        d1, [%[src_u]], #8             \n" \
  "ldr        d3, [%[src_v]], #8             \n" \
  "shl        v0.8h, v2.8h, #6               \n" \
  "usra       v0.8h, v2.8h, #4               \n" \
  "prfm       pldl1keep, [%[src_y], 448]     \n" \
  "zip1       v2.8h, v3.8h, v3.8h            \n" \
  "zip1       v3.8h, v1.8h, v1.8h            \n" \
  "uqshrn     v1.8b, v3.8h, #2               \n" \
  "uqshrn2    v1.16b, v2.8h, #2              \n" \
  "prfm       pldl1keep, [%[src_u], 128]     \n" \
  "prfm       pldl1keep, [%[src_v], 128]     \n"

// Read 8 Y, 4 U and 4 V interleaved from 210
#define READYUVP210                              \
  "ldr        q0, [%[src_y]], #16            \n" \
  "ldr        q1, [%[src_uv]], #16           \n" \
  "prfm       pldl1keep, [%[src_y], 448]     \n" \
  "tbl        v1.16b, {v1.16b}, v2.16b       \n"

// Read 8 Y, 4 U and 4 V from 212
#define READYUV212                               \
  "ldr        q2, [%[src_y]], #16            \n" \
  "ldr        d1, [%[src_u]], #8             \n" \
  "ldr        d3, [%[src_v]], #8             \n" \
  "shl        v0.8h, v2.8h, #4               \n" \
  "usra       v0.8h, v2.8h, #8               \n" \
  "prfm       pldl1keep, [%[src_y], 448]     \n" \
  "zip1       v2.8h, v3.8h, v3.8h            \n" \
  "zip1       v3.8h, v1.8h, v1.8h            \n" \
  "uqshrn     v1.8b, v3.8h, #4               \n" \
  "uqshrn2    v1.16b, v2.8h, #4              \n" \
  "prfm       pldl1keep, [%[src_u], 128]     \n" \
  "prfm       pldl1keep, [%[src_v], 128]     \n"

// Read 8 Y, 8 U and 8 V from 410
#define READYUV410                               \
  "ldr        q1, [%[src_y]], #16            \n" \
  "ldr        q2, [%[src_u]], #16            \n" \
  "ldr        q3, [%[src_v]], #16            \n" \
  "shl        v0.8h, v1.8h, #6               \n" \
  "usra       v0.8h, v1.8h, #4               \n" \
  "prfm       pldl1keep, [%[src_y], 448]     \n" \
  "uqshrn     v1.8b, v2.8h, #2               \n" \
  "uqshrn2    v1.16b, v3.8h, #2              \n" \
  "prfm       pldl1keep, [%[src_u], 128]     \n" \
  "prfm       pldl1keep, [%[src_v], 128]     \n"

// Read 8 Y, 8 U and 8 V interleaved from 410
#define READYUVP410                                \
  "ldr        q0, [%[src_y]], #16              \n" \
  "ldp        q4, q5, [%[src_uv]], #32         \n" \
  "prfm       pldl1keep, [%[src_y], 448]       \n" \
  "tbl        v1.16b, {v4.16b, v5.16b}, v2.16b \n"

// Read 8 Y, 8 U and 8 V from 444
#define READYUV444                               \
  "ldr        d0, [%[src_y]], #8             \n" \
  "ldr        d1, [%[src_u]], #8             \n" \
  "ldr        d2, [%[src_v]], #8             \n" \
  "prfm       pldl1keep, [%[src_y], 448]     \n" \
  "prfm       pldl1keep, [%[src_u], 448]     \n" \
  "zip1       v0.16b, v0.16b, v0.16b         \n" \
  "prfm       pldl1keep, [%[src_v], 448]     \n"

// Read 8 Y
#define READYUV400                               \
  "ldr        d0, [%[src_y]], #8             \n" \
  "prfm       pldl1keep, [%[src_y], 448]     \n" \
  "zip1       v0.16b, v0.16b, v0.16b         \n"

static const uvec8 kNV12Table = {0, 0, 2, 2, 4, 4, 6, 6,
                                 1, 1, 3, 3, 5, 5, 7, 7};
static const uvec8 kNV12InterleavedTable = {0, 0, 4, 4, 8,  8,  12, 12,
                                            2, 2, 6, 6, 10, 10, 14, 14};
static const uvec8 kNV21Table = {1, 1, 3, 3, 5, 5, 7, 7,
                                 0, 0, 2, 2, 4, 4, 6, 6};
static const uvec8 kNV21InterleavedTable = {1, 1, 5, 5, 9,  9,  13, 13,
                                            3, 3, 7, 7, 11, 11, 15, 15};

// Read 8 Y and 4 UV from NV12 or NV21
#define READNV12                                 \
  "ldr        d0, [%[src_y]], #8             \n" \
  "ldr        d1, [%[src_uv]], #8            \n" \
  "zip1       v0.16b, v0.16b, v0.16b         \n" \
  "prfm       pldl1keep, [%[src_y], 448]     \n" \
  "tbl        v1.16b, {v1.16b}, v2.16b       \n" \
  "prfm       pldl1keep, [%[src_uv], 448]    \n"

// Read 8 YUY2
#define READYUY2                                 \
  "ld1        {v3.16b}, [%[src_yuy2]], #16   \n" \
  "trn1       v0.16b, v3.16b, v3.16b         \n" \
  "prfm       pldl1keep, [%[src_yuy2], 448]  \n" \
  "tbl        v1.16b, {v3.16b}, v2.16b       \n"

// Read 8 UYVY
#define READUYVY                                 \
  "ld1        {v3.16b}, [%[src_uyvy]], #16   \n" \
  "trn2       v0.16b, v3.16b, v3.16b         \n" \
  "prfm       pldl1keep, [%[src_uyvy], 448]  \n" \
  "tbl        v1.16b, {v3.16b}, v2.16b       \n"

// UB VR UG VG
// YG BB BG BR
#define YUVTORGB_SETUP                                                \
  "ld4r       {v28.16b, v29.16b, v30.16b, v31.16b}, [%[kUVCoeff]] \n" \
  "ld4r       {v24.8h, v25.8h, v26.8h, v27.8h}, [%[kRGBCoeffBias]] \n"

#define YUVTORGB_SETUP_AR30                                           \
  YUVTORGB_SETUP                                                      \
  "movi       v2.8h, #24                                          \n" \
  "add        v25.8h, v25.8h, v2.8h                               \n" \
  "sub        v26.8h, v26.8h, v2.8h                               \n" \
  "add        v27.8h, v27.8h, v2.8h                               \n"

// v16.8h: B
// v17.8h: G
// v18.8h: R

// Convert from YUV (NV12 or NV21) to 2.14 fixed point RGB.
// Similar to I4XXTORGB but U/V components are in the low/high halves of v1.
#define NVTORGB                                           \
  "umull2     v3.4s, v0.8h, v24.8h           \n"          \
  "umull      v6.8h, v1.8b, v30.8b           \n"          \
  "umull      v0.4s, v0.4h, v24.4h           \n"          \
  "umlal2     v6.8h, v1.16b, v31.16b         \n" /* DG */ \
  "uzp2       v0.8h, v0.8h, v3.8h            \n" /* Y */  \
  "umull      v4.8h, v1.8b, v28.8b           \n" /* DB */ \
  "umull2     v5.8h, v1.16b, v29.16b         \n" /* DR */ \
  "add        v17.8h, v0.8h, v26.8h          \n" /* G */  \
  "add        v16.8h, v0.8h, v4.8h           \n" /* B */  \
  "add        v18.8h, v0.8h, v5.8h           \n" /* R */  \
  "uqsub      v17.8h, v17.8h, v6.8h          \n" /* G */  \
  "uqsub      v16.8h, v16.8h, v25.8h         \n" /* B */  \
  "uqsub      v18.8h, v18.8h, v27.8h         \n" /* R */

// Convert from YUV (I444 or I420) to 2.14 fixed point RGB.
// Similar to NVTORGB but U/V components are in v1/v2.
#define I4XXTORGB                                         \
  "umull2     v3.4s, v0.8h, v24.8h           \n"          \
  "umull      v6.8h, v1.8b, v30.8b           \n"          \
  "umull      v0.4s, v0.4h, v24.4h           \n"          \
  "umlal      v6.8h, v2.8b, v31.8b           \n" /* DG */ \
  "uzp2       v0.8h, v0.8h, v3.8h            \n" /* Y */  \
  "umull      v4.8h, v1.8b, v28.8b           \n" /* DB */ \
  "umull      v5.8h, v2.8b, v29.8b           \n" /* DR */ \
  "add        v17.8h, v0.8h, v26.8h          \n" /* G */  \
  "add        v16.8h, v0.8h, v4.8h           \n" /* B */  \
  "add        v18.8h, v0.8h, v5.8h           \n" /* R */  \
  "uqsub      v17.8h, v17.8h, v6.8h          \n" /* G */  \
  "uqsub      v16.8h, v16.8h, v25.8h         \n" /* B */  \
  "uqsub      v18.8h, v18.8h, v27.8h         \n" /* R */

// Convert from YUV I400 to 2.14 fixed point RGB
#define I400TORGB                                        \
  "umull2     v3.4s, v0.8h, v24.8h           \n"         \
  "umull      v0.4s, v0.4h, v24.4h           \n"         \
  "uzp2       v0.8h, v0.8h, v3.8h            \n" /* Y */ \
  "add        v17.8h, v0.8h, v26.8h          \n" /* G */ \
  "add        v16.8h, v0.8h, v4.8h           \n" /* B */ \
  "add        v18.8h, v0.8h, v5.8h           \n" /* R */ \
  "uqsub      v17.8h, v17.8h, v6.8h          \n" /* G */ \
  "uqsub      v16.8h, v16.8h, v25.8h         \n" /* B */ \
  "uqsub      v18.8h, v18.8h, v27.8h         \n" /* R */

// Convert from 2.14 fixed point RGB To 8 bit RGB
#define RGBTORGB8                                \
  "uqshrn     v17.8b, v17.8h, #6             \n" \
  "uqshrn     v16.8b, v16.8h, #6             \n" \
  "uqshrn     v18.8b, v18.8h, #6             \n"

// Convert from 2.14 fixed point RGB to 8 bit RGB, placing the results in the
// top half of each lane.
#define RGBTORGB8_TOP                            \
  "uqshl      v17.8h, v17.8h, #2             \n" \
  "uqshl      v16.8h, v16.8h, #2             \n" \
  "uqshl      v18.8h, v18.8h, #2             \n"

// Store 2.14 fixed point RGB as AR30 elements
#define STOREAR30                                                         \
  /* Inputs:                                                              \
   *   v16.8h: xxbbbbbbbbbbxxxx                                           \
   *   v17.8h: xxggggggggggxxxx                                           \
   *   v18.8h: xxrrrrrrrrrrxxxx                                           \
   *   v22.8h: 0011111111110000 (umin limit)                              \
   *   v23.8h: 1100000000000000 (alpha)                                   \
   */                                                                     \
  "uqshl    v0.8h, v16.8h, #2                  \n" /* bbbbbbbbbbxxxxxx */ \
  "uqshl    v1.8h, v17.8h, #2                  \n" /* ggggggggggxxxxxx */ \
  "umin     v6.8h, v18.8h, v22.8h              \n" /* 00rrrrrrrrrrxxxx */ \
  "shl      v4.8h, v1.8h, #4                   \n" /* ggggggxxxxxx0000 */ \
  "orr      v5.16b, v6.16b, v23.16b            \n" /* 11rrrrrrrrrrxxxx */ \
  "sri      v4.8h, v0.8h, #6                   \n" /* ggggggbbbbbbbbbb */ \
  "sri      v5.8h, v1.8h, #12                  \n" /* 11rrrrrrrrrrgggg */ \
  "st2      {v4.8h, v5.8h}, [%[dst_ar30]], #32 \n"

#define YUVTORGB_REGS                                                         \
  "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16", "v17", "v18", "v24", \
      "v25", "v26", "v27", "v28", "v29", "v30", "v31"

void I444ToARGBRow_NEON(const uint8_t* src_y,
                        const uint8_t* src_u,
                        const uint8_t* src_v,
                        uint8_t* dst_argb,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  asm volatile(
      YUVTORGB_SETUP
      "movi        v19.8b, #255                  \n" /* A */
      "1:          \n"                               //
      READYUV444
      "subs        %w[width], %w[width], #8      \n" I4XXTORGB RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [dst_argb] "+r"(dst_argb),                         // %[dst_argb]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

void I444ToRGB24Row_NEON(const uint8_t* src_y,
                         const uint8_t* src_u,
                         const uint8_t* src_v,
                         uint8_t* dst_rgb24,
                         const struct YuvConstants* yuvconstants,
                         int width) {
  asm volatile(
      YUVTORGB_SETUP
      "1:          \n"  //
      READYUV444
      "subs        %w[width], %w[width], #8      \n" I4XXTORGB RGBTORGB8
      "st3         {v16.8b,v17.8b,v18.8b}, [%[dst_rgb24]], #24 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [dst_rgb24] "+r"(dst_rgb24),                       // %[dst_rgb24]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS);
}

void I210ToAR30Row_NEON(const uint16_t* src_y,
                        const uint16_t* src_u,
                        const uint16_t* src_v,
                        uint8_t* dst_ar30,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  const uvec8* uv_coeff = &yuvconstants->kUVCoeff;
  const vec16* rgb_coeff = &yuvconstants->kRGBCoeffBias;
  uint16_t limit = 0x3ff0;
  uint16_t alpha = 0xc000;
  asm volatile(YUVTORGB_SETUP
               "dup         v22.8h, %w[limit]             \n"
               "dup         v23.8h, %w[alpha]             \n"
               "1:          \n"  //
               READYUV210
               "subs        %w[width], %w[width], #8      \n" NVTORGB STOREAR30
               "b.gt        1b                            \n"
               : [src_y] "+r"(src_y),             // %[src_y]
                 [src_u] "+r"(src_u),             // %[src_u]
                 [src_v] "+r"(src_v),             // %[src_v]
                 [dst_ar30] "+r"(dst_ar30),       // %[dst_ar30]
                 [width] "+r"(width)              // %[width]
               : [kUVCoeff] "r"(uv_coeff),        // %[kUVCoeff]
                 [kRGBCoeffBias] "r"(rgb_coeff),  // %[kRGBCoeffBias]
                 [limit] "r"(limit),              // %[limit]
                 [alpha] "r"(alpha)               // %[alpha]
               : "cc", "memory", YUVTORGB_REGS, "v22", "v23");
}

void I410ToAR30Row_NEON(const uint16_t* src_y,
                        const uint16_t* src_u,
                        const uint16_t* src_v,
                        uint8_t* dst_ar30,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  const uvec8* uv_coeff = &yuvconstants->kUVCoeff;
  const vec16* rgb_coeff = &yuvconstants->kRGBCoeffBias;
  uint16_t limit = 0x3ff0;
  uint16_t alpha = 0xc000;
  asm volatile(YUVTORGB_SETUP
               "dup         v22.8h, %w[limit]             \n"
               "dup         v23.8h, %w[alpha]             \n"
               "1:          \n"  //
               READYUV410
               "subs        %w[width], %w[width], #8      \n" NVTORGB STOREAR30
               "b.gt        1b                            \n"
               : [src_y] "+r"(src_y),             // %[src_y]
                 [src_u] "+r"(src_u),             // %[src_u]
                 [src_v] "+r"(src_v),             // %[src_v]
                 [dst_ar30] "+r"(dst_ar30),       // %[dst_ar30]
                 [width] "+r"(width)              // %[width]
               : [kUVCoeff] "r"(uv_coeff),        // %[kUVCoeff]
                 [kRGBCoeffBias] "r"(rgb_coeff),  // %[kRGBCoeffBias]
                 [limit] "r"(limit),              // %[limit]
                 [alpha] "r"(alpha)               // %[alpha]
               : "cc", "memory", YUVTORGB_REGS, "v22", "v23");
}

void I212ToAR30Row_NEON(const uint16_t* src_y,
                        const uint16_t* src_u,
                        const uint16_t* src_v,
                        uint8_t* dst_ar30,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  const uvec8* uv_coeff = &yuvconstants->kUVCoeff;
  const vec16* rgb_coeff = &yuvconstants->kRGBCoeffBias;
  const uint16_t limit = 0x3ff0;
  asm volatile(YUVTORGB_SETUP
               "dup         v22.8h, %w[limit]             \n"
               "movi        v23.8h, #0xc0, lsl #8         \n"  // A
               "1:          \n"                                //
               READYUV212
               "subs        %w[width], %w[width], #8      \n" NVTORGB STOREAR30
               "b.gt        1b                            \n"
               : [src_y] "+r"(src_y),             // %[src_y]
                 [src_u] "+r"(src_u),             // %[src_u]
                 [src_v] "+r"(src_v),             // %[src_v]
                 [dst_ar30] "+r"(dst_ar30),       // %[dst_ar30]
                 [width] "+r"(width)              // %[width]
               : [kUVCoeff] "r"(uv_coeff),        // %[kUVCoeff]
                 [kRGBCoeffBias] "r"(rgb_coeff),  // %[kRGBCoeffBias]
                 [limit] "r"(limit)               // %[limit]
               : "cc", "memory", YUVTORGB_REGS, "v22", "v23");
}

void I210ToARGBRow_NEON(const uint16_t* src_y,
                        const uint16_t* src_u,
                        const uint16_t* src_v,
                        uint8_t* dst_argb,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  asm volatile(
      YUVTORGB_SETUP
      "movi        v19.8b, #255                  \n"
      "1:          \n"  //
      READYUV210
      "subs        %w[width], %w[width], #8      \n" NVTORGB RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [dst_argb] "+r"(dst_argb),                         // %[dst_argb]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

void I410ToARGBRow_NEON(const uint16_t* src_y,
                        const uint16_t* src_u,
                        const uint16_t* src_v,
                        uint8_t* dst_argb,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  asm volatile(
      YUVTORGB_SETUP
      "movi        v19.8b, #255                  \n"
      "1:          \n"  //
      READYUV410
      "subs        %w[width], %w[width], #8      \n" NVTORGB RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [dst_argb] "+r"(dst_argb),                         // %[dst_argb]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

void I212ToARGBRow_NEON(const uint16_t* src_y,
                        const uint16_t* src_u,
                        const uint16_t* src_v,
                        uint8_t* dst_argb,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  const uvec8* uv_coeff = &yuvconstants->kUVCoeff;
  const vec16* rgb_coeff = &yuvconstants->kRGBCoeffBias;
  asm volatile(
      YUVTORGB_SETUP
      "movi        v19.8b, #255                  \n"
      "1:          \n"  //
      READYUV212
      "subs        %w[width], %w[width], #8      \n" NVTORGB RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),            // %[src_y]
        [src_u] "+r"(src_u),            // %[src_u]
        [src_v] "+r"(src_v),            // %[src_v]
        [dst_argb] "+r"(dst_argb),      // %[dst_argb]
        [width] "+r"(width)             // %[width]
      : [kUVCoeff] "r"(uv_coeff),       // %[kUVCoeff]
        [kRGBCoeffBias] "r"(rgb_coeff)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

void I422ToARGBRow_NEON(const uint8_t* src_y,
                        const uint8_t* src_u,
                        const uint8_t* src_v,
                        uint8_t* dst_argb,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  asm volatile(
      YUVTORGB_SETUP
      "movi        v19.8b, #255                  \n" /* A */
      "1:          \n"                               //
      READYUV422
      "subs        %w[width], %w[width], #8      \n" I4XXTORGB RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [dst_argb] "+r"(dst_argb),                         // %[dst_argb]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

uint8_t kP210LoadShuffleIndices[] = {1, 1, 5, 5, 9,  9,  13, 13,
                                     3, 3, 7, 7, 11, 11, 15, 15};

void P210ToARGBRow_NEON(const uint16_t* src_y,
                        const uint16_t* src_uv,
                        uint8_t* dst_argb,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  const uvec8* uv_coeff = &yuvconstants->kUVCoeff;
  const vec16* rgb_coeff = &yuvconstants->kRGBCoeffBias;
  asm volatile(
      YUVTORGB_SETUP
      "movi        v19.8b, #255                  \n"
      "ldr         q2, [%[kIndices]]             \n"
      "1:          \n"  //
      READYUVP210
      "subs        %w[width], %w[width], #8      \n" NVTORGB RGBTORGB8
      "st4         {v16.8b, v17.8b, v18.8b, v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                     // %[src_y]
        [src_uv] "+r"(src_uv),                   // %[src_uv]
        [dst_argb] "+r"(dst_argb),               // %[dst_argb]
        [width] "+r"(width)                      // %[width]
      : [kUVCoeff] "r"(uv_coeff),                // %[kUVCoeff]
        [kRGBCoeffBias] "r"(rgb_coeff),          // %[kRGBCoeffBias]
        [kIndices] "r"(kP210LoadShuffleIndices)  // %[kIndices]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

uint8_t kP410LoadShuffleIndices[] = {1, 5, 9,  13, 17, 21, 25, 29,
                                     3, 7, 11, 15, 19, 23, 27, 31};

void P410ToARGBRow_NEON(const uint16_t* src_y,
                        const uint16_t* src_uv,
                        uint8_t* dst_argb,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  const uvec8* uv_coeff = &yuvconstants->kUVCoeff;
  const vec16* rgb_coeff = &yuvconstants->kRGBCoeffBias;
  asm volatile(
      YUVTORGB_SETUP
      "movi        v19.8b, #255                  \n"
      "ldr         q2, [%[kIndices]]             \n"
      "1:          \n"  //
      READYUVP410
      "subs        %w[width], %w[width], #8      \n" NVTORGB RGBTORGB8
      "st4         {v16.8b, v17.8b, v18.8b, v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                     // %[src_y]
        [src_uv] "+r"(src_uv),                   // %[src_uv]
        [dst_argb] "+r"(dst_argb),               // %[dst_argb]
        [width] "+r"(width)                      // %[width]
      : [kUVCoeff] "r"(uv_coeff),                // %[kUVCoeff]
        [kRGBCoeffBias] "r"(rgb_coeff),          // %[kRGBCoeffBias]
        [kIndices] "r"(kP410LoadShuffleIndices)  // %[kIndices]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

void P210ToAR30Row_NEON(const uint16_t* src_y,
                        const uint16_t* src_uv,
                        uint8_t* dst_ar30,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  const uvec8* uv_coeff = &yuvconstants->kUVCoeff;
  const vec16* rgb_coeff = &yuvconstants->kRGBCoeffBias;
  const uint16_t limit = 0x3ff0;
  asm volatile(YUVTORGB_SETUP
               "dup         v22.8h, %w[limit]             \n"
               "movi        v23.8h, #0xc0, lsl #8         \n"  // A
               "ldr         q2, [%[kIndices]]             \n"
               "1:          \n"  //
               READYUVP210
               "subs        %w[width], %w[width], #8      \n" NVTORGB STOREAR30
               "b.gt        1b                            \n"
               : [src_y] "+r"(src_y),                     // %[src_y]
                 [src_uv] "+r"(src_uv),                   // %[src_uv]
                 [dst_ar30] "+r"(dst_ar30),               // %[dst_ar30]
                 [width] "+r"(width)                      // %[width]
               : [kUVCoeff] "r"(uv_coeff),                // %[kUVCoeff]
                 [kRGBCoeffBias] "r"(rgb_coeff),          // %[kRGBCoeffBias]
                 [limit] "r"(limit),                      // %[limit]
                 [kIndices] "r"(kP210LoadShuffleIndices)  // %[kIndices]
               : "cc", "memory", YUVTORGB_REGS, "v22", "v23");
}

void P410ToAR30Row_NEON(const uint16_t* src_y,
                        const uint16_t* src_uv,
                        uint8_t* dst_ar30,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  const uvec8* uv_coeff = &yuvconstants->kUVCoeff;
  const vec16* rgb_coeff = &yuvconstants->kRGBCoeffBias;
  uint16_t limit = 0x3ff0;
  asm volatile(YUVTORGB_SETUP
               "dup         v22.8h, %w[limit]             \n"
               "movi        v23.8h, #0xc0, lsl #8         \n"  // A
               "ldr         q2, [%[kIndices]]             \n"
               "1:          \n"  //
               READYUVP410
               "subs        %w[width], %w[width], #8      \n" NVTORGB STOREAR30
               "b.gt        1b                            \n"
               : [src_y] "+r"(src_y),                     // %[src_y]
                 [src_uv] "+r"(src_uv),                   // %[src_uv]
                 [dst_ar30] "+r"(dst_ar30),               // %[dst_ar30]
                 [width] "+r"(width)                      // %[width]
               : [kUVCoeff] "r"(uv_coeff),                // %[kUVCoeff]
                 [kRGBCoeffBias] "r"(rgb_coeff),          // %[kRGBCoeffBias]
                 [limit] "r"(limit),                      // %[limit]
                 [kIndices] "r"(kP410LoadShuffleIndices)  // %[kIndices]
               : "cc", "memory", YUVTORGB_REGS, "v22", "v23");
}

void I422ToAR30Row_NEON(const uint8_t* src_y,
                        const uint8_t* src_u,
                        const uint8_t* src_v,
                        uint8_t* dst_ar30,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  const uvec8* uv_coeff = &yuvconstants->kUVCoeff;
  const vec16* rgb_coeff = &yuvconstants->kRGBCoeffBias;
  const uint16_t limit = 0x3ff0;
  asm volatile(
      YUVTORGB_SETUP_AR30
      "dup         v22.8h, %w[limit]             \n"
      "movi        v23.8h, #0xc0, lsl #8         \n"  // A
      "1:          \n"                                //
      READYUV422
      "subs        %w[width], %w[width], #8      \n" I4XXTORGB STOREAR30
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),             // %[src_y]
        [src_u] "+r"(src_u),             // %[src_u]
        [src_v] "+r"(src_v),             // %[src_v]
        [dst_ar30] "+r"(dst_ar30),       // %[dst_ar30]
        [width] "+r"(width)              // %[width]
      : [kUVCoeff] "r"(uv_coeff),        // %[kUVCoeff]
        [kRGBCoeffBias] "r"(rgb_coeff),  // %[kRGBCoeffBias]
        [limit] "r"(limit)               // %[limit]
      : "cc", "memory", YUVTORGB_REGS, "v22", "v23");
}

void I444AlphaToARGBRow_NEON(const uint8_t* src_y,
                             const uint8_t* src_u,
                             const uint8_t* src_v,
                             const uint8_t* src_a,
                             uint8_t* dst_argb,
                             const struct YuvConstants* yuvconstants,
                             int width) {
  asm volatile(
      YUVTORGB_SETUP
      "1:          \n"
      "ld1         {v19.8b}, [%[src_a]], #8      \n" READYUV444
      "subs        %w[width], %w[width], #8      \n"
      "prfm        pldl1keep, [%[src_a], 448]    \n" I4XXTORGB RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [src_a] "+r"(src_a),                               // %[src_a]
        [dst_argb] "+r"(dst_argb),                         // %[dst_argb]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

void I410AlphaToARGBRow_NEON(const uint16_t* src_y,
                             const uint16_t* src_u,
                             const uint16_t* src_v,
                             const uint16_t* src_a,
                             uint8_t* dst_argb,
                             const struct YuvConstants* yuvconstants,
                             int width) {
  asm volatile(
      YUVTORGB_SETUP
      "1:          \n"
      "ld1         {v19.16b}, [%[src_a]], #16    \n" READYUV410
      "subs        %w[width], %w[width], #8      \n"
      "uqshrn      v19.8b, v19.8h, #2            \n" NVTORGB RGBTORGB8
      "st4         {v16.8b, v17.8b, v18.8b, v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [src_a] "+r"(src_a),                               // %[src_a]
        [dst_argb] "+r"(dst_argb),                         // %[dst_argb]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

void I210AlphaToARGBRow_NEON(const uint16_t* src_y,
                             const uint16_t* src_u,
                             const uint16_t* src_v,
                             const uint16_t* src_a,
                             uint8_t* dst_argb,
                             const struct YuvConstants* yuvconstants,
                             int width) {
  asm volatile(
      YUVTORGB_SETUP
      "1:          \n"
      "ld1         {v19.16b}, [%[src_a]], #16    \n" READYUV210
      "subs        %w[width], %w[width], #8      \n"
      "uqshrn      v19.8b, v19.8h, #2            \n" NVTORGB RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [src_a] "+r"(src_a),                               // %[src_a]
        [dst_argb] "+r"(dst_argb),                         // %[dst_argb]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

void I422AlphaToARGBRow_NEON(const uint8_t* src_y,
                             const uint8_t* src_u,
                             const uint8_t* src_v,
                             const uint8_t* src_a,
                             uint8_t* dst_argb,
                             const struct YuvConstants* yuvconstants,
                             int width) {
  asm volatile(
      YUVTORGB_SETUP
      "1:          \n"
      "ld1         {v19.8b}, [%[src_a]], #8      \n" READYUV422
      "subs        %w[width], %w[width], #8      \n"
      "prfm        pldl1keep, [%[src_a], 448]    \n" I4XXTORGB RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [src_a] "+r"(src_a),                               // %[src_a]
        [dst_argb] "+r"(dst_argb),                         // %[dst_argb]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

void I422ToRGBARow_NEON(const uint8_t* src_y,
                        const uint8_t* src_u,
                        const uint8_t* src_v,
                        uint8_t* dst_rgba,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  asm volatile(
      YUVTORGB_SETUP
      "movi        v15.8b, #255                  \n" /* A */
      "1:          \n"                               //
      READYUV422
      "subs        %w[width], %w[width], #8      \n" I4XXTORGB RGBTORGB8
      "st4         {v15.8b,v16.8b,v17.8b,v18.8b}, [%[dst_rgba]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [dst_rgba] "+r"(dst_rgba),                         // %[dst_rgba]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v15");
}

void I422ToRGB24Row_NEON(const uint8_t* src_y,
                         const uint8_t* src_u,
                         const uint8_t* src_v,
                         uint8_t* dst_rgb24,
                         const struct YuvConstants* yuvconstants,
                         int width) {
  asm volatile(
      YUVTORGB_SETUP
      "1:          \n"  //
      READYUV422
      "subs        %w[width], %w[width], #8      \n" I4XXTORGB RGBTORGB8
      "st3         {v16.8b,v17.8b,v18.8b}, [%[dst_rgb24]], #24 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [dst_rgb24] "+r"(dst_rgb24),                       // %[dst_rgb24]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS);
}

#define ARGBTORGB565                                                \
  /* Inputs:                                                        \
   * v16: bbbbbxxx                                                  \
   * v17: ggggggxx                                                  \
   * v18: rrrrrxxx */                                               \
  "shll       v18.8h, v18.8b, #8     \n" /* rrrrrrxx00000000     */ \
  "shll       v17.8h, v17.8b, #8     \n" /* gggggxxx00000000     */ \
  "shll       v16.8h, v16.8b, #8     \n" /* bbbbbbxx00000000     */ \
  "sri        v18.8h, v17.8h, #5     \n" /* rrrrrgggggg00000     */ \
  "sri        v18.8h, v16.8h, #11    \n" /* rrrrrggggggbbbbb     */

#define ARGBTORGB565_FROM_TOP                                       \
  /* Inputs:                                                        \
   * v16: bbbbbxxxxxxxxxxx                                          \
   * v17: ggggggxxxxxxxxxx                                          \
   * v18: rrrrrxxxxxxxxxxx */                                       \
  "sri        v18.8h, v17.8h, #5     \n" /* rrrrrgggggg00000     */ \
  "sri        v18.8h, v16.8h, #11    \n" /* rrrrrggggggbbbbb     */

void I422ToRGB565Row_NEON(const uint8_t* src_y,
                          const uint8_t* src_u,
                          const uint8_t* src_v,
                          uint8_t* dst_rgb565,
                          const struct YuvConstants* yuvconstants,
                          int width) {
  asm volatile(
      YUVTORGB_SETUP
      "1:          \n"  //
      READYUV422 "subs        %w[width], %w[width], #8      \n" I4XXTORGB
          RGBTORGB8_TOP ARGBTORGB565_FROM_TOP
      "st1         {v18.8h}, [%[dst_rgb565]], #16 \n"  // store 8 pixels RGB565.
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [dst_rgb565] "+r"(dst_rgb565),                     // %[dst_rgb565]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS);
}

#define ARGBTOARGB1555                                                  \
  /* Inputs:                                                            \
   * v16: gggggxxxbbbbbxxx  v17: axxxxxxxrrrrrxxx  */                   \
  "shl        v1.8h, v16.8h, #8              \n" /* bbbbbxxx00000000 */ \
  "shl        v2.8h, v17.8h, #8              \n" /* rrrrrxxx00000000 */ \
  "sri        v17.8h, v2.8h, #1              \n" /* arrrrrxxxrrrrxxx */ \
  "sri        v17.8h, v16.8h, #6             \n" /* arrrrrgggggxxxbb */ \
  "sri        v17.8h, v1.8h, #11             \n" /* arrrrrgggggbbbbb */

#define ARGBTOARGB1555_FROM_TOP                                         \
  /* Inputs:                                                            \
   * v16: bbbbbxxxxxxxxxxx  v17: gggggxxxxxxxxxxx                       \
   * v18: rrrrrxxxxxxxxxxx  v19: axxxxxxxxxxxxxxx */                    \
  "sri        v19.8h,  v18.8h, #1            \n" /* arrrrrxxxxxxxxxx */ \
  "sri        v19.8h,  v17.8h, #6            \n" /* arrrrrgggggxxxxx */ \
  "sri        v19.8h,  v16.8h, #11           \n" /* arrrrrgggggbbbbb */

void I422ToARGB1555Row_NEON(const uint8_t* src_y,
                            const uint8_t* src_u,
                            const uint8_t* src_v,
                            uint8_t* dst_argb1555,
                            const struct YuvConstants* yuvconstants,
                            int width) {
  asm volatile(
      YUVTORGB_SETUP
      "movi        v19.8h, #0x80, lsl #8         \n"
      "1:          \n"                                           //
      READYUV422 "subs        %w[width], %w[width], #8      \n"  //
      I4XXTORGB RGBTORGB8_TOP ARGBTOARGB1555_FROM_TOP
      "st1         {v19.8h}, [%[dst_argb1555]], #16 \n"  // store 8 pixels
                                                         // RGB1555.
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [dst_argb1555] "+r"(dst_argb1555),                 // %[dst_argb1555]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

#define ARGBTOARGB4444                                   \
  /* Input v16.8b<=B, v17.8b<=G, v18.8b<=R, v19.8b<=A */ \
  "sri    v17.8b, v16.8b, #4       \n" /* BG */          \
  "sri    v19.8b, v18.8b, #4       \n" /* RA */          \
  "zip1   v0.16b, v17.16b, v19.16b \n" /* BGRA */

void I422ToARGB4444Row_NEON(const uint8_t* src_y,
                            const uint8_t* src_u,
                            const uint8_t* src_v,
                            uint8_t* dst_argb4444,
                            const struct YuvConstants* yuvconstants,
                            int width) {
  asm volatile(
      YUVTORGB_SETUP
      "1:          \n"  //
      READYUV422
      "subs        %w[width], %w[width], #8      \n" I4XXTORGB RGBTORGB8
      "movi        v19.8b, #255                  \n" ARGBTOARGB4444
      "st1         {v0.8h}, [%[dst_argb4444]], #16 \n"  // store 8
                                                        // pixels
                                                        // ARGB4444.
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [src_u] "+r"(src_u),                               // %[src_u]
        [src_v] "+r"(src_v),                               // %[src_v]
        [dst_argb4444] "+r"(dst_argb4444),                 // %[dst_argb4444]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

void I400ToARGBRow_NEON(const uint8_t* src_y,
                        uint8_t* dst_argb,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  asm volatile(
      YUVTORGB_SETUP
      "movi        v1.16b, #128                  \n"
      "movi        v19.8b, #255                  \n"
      "umull       v6.8h, v1.8b, v30.8b          \n"
      "umlal2      v6.8h, v1.16b, v31.16b        \n" /* DG */
      "umull       v4.8h, v1.8b, v28.8b          \n" /* DB */
      "umull2      v5.8h, v1.16b, v29.16b        \n" /* DR */
      "1:          \n"                               //
      READYUV400 I400TORGB
      "subs        %w[width], %w[width], #8      \n" RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                               // %[src_y]
        [dst_argb] "+r"(dst_argb),                         // %[dst_argb]
        [width] "+r"(width)                                // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),           // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias)  // %[kRGBCoeffBias]
      : "cc", "memory", YUVTORGB_REGS, "v19");
}

#if defined(LIBYUV_USE_ST4)
void J400ToARGBRow_NEON(const uint8_t* src_y, uint8_t* dst_argb, int width) {
  asm volatile(
      "movi        v23.8b, #255                  \n"
      "1:          \n"
      "ld1         {v20.8b}, [%0], #8            \n"
      "subs        %w2, %w2, #8                  \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "mov         v21.8b, v20.8b                \n"
      "mov         v22.8b, v20.8b                \n"
      "st4         {v20.8b,v21.8b,v22.8b,v23.8b}, [%1], #32 \n"
      "b.gt        1b                            \n"
      : "+r"(src_y),     // %0
        "+r"(dst_argb),  // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v20", "v21", "v22", "v23");
}
#else
void J400ToARGBRow_NEON(const uint8_t* src_y, uint8_t* dst_argb, int width) {
  asm volatile(
      "movi        v20.8b, #255                  \n"
      "1:          \n"
      "ldr         d16, [%0], #8                 \n"
      "subs        %w2, %w2, #8                  \n"
      "zip1        v18.16b, v16.16b, v16.16b     \n"  // YY
      "zip1        v19.16b, v16.16b, v20.16b     \n"  // YA
      "prfm        pldl1keep, [%0, 448]          \n"
      "zip1        v16.16b, v18.16b, v19.16b     \n"  // YYYA
      "zip2        v17.16b, v18.16b, v19.16b     \n"
      "stp         q16, q17, [%1], #32           \n"
      "b.gt        1b                            \n"
      : "+r"(src_y),     // %0
        "+r"(dst_argb),  // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v16", "v17", "v18", "v19", "v20");
}
#endif  // LIBYUV_USE_ST4

void NV12ToARGBRow_NEON(const uint8_t* src_y,
                        const uint8_t* src_uv,
                        uint8_t* dst_argb,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  asm volatile(
      YUVTORGB_SETUP
      "movi        v19.8b, #255                  \n"
      "ldr         q2, [%[kNV12Table]]           \n"
      "1:          \n"  //
      READNV12 "subs        %w[width], %w[width], #8      \n" NVTORGB RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                                // %[src_y]
        [src_uv] "+r"(src_uv),                              // %[src_uv]
        [dst_argb] "+r"(dst_argb),                          // %[dst_argb]
        [width] "+r"(width)                                 // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),            // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias),  // %[kRGBCoeffBias]
        [kNV12Table] "r"(&kNV12Table)
      : "cc", "memory", YUVTORGB_REGS, "v2", "v19");
}

void NV21ToARGBRow_NEON(const uint8_t* src_y,
                        const uint8_t* src_vu,
                        uint8_t* dst_argb,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  asm volatile(
      YUVTORGB_SETUP
      "movi        v19.8b, #255                  \n"
      "ldr         q2, [%[kNV12Table]]           \n"
      "1:          \n"  //
      READNV12 "subs        %w[width], %w[width], #8      \n" NVTORGB RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                                // %[src_y]
        [src_uv] "+r"(src_vu),                              // %[src_uv]
        [dst_argb] "+r"(dst_argb),                          // %[dst_argb]
        [width] "+r"(width)                                 // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),            // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias),  // %[kRGBCoeffBias]
        [kNV12Table] "r"(&kNV21Table)
      : "cc", "memory", YUVTORGB_REGS, "v2", "v19");
}

void NV12ToRGB24Row_NEON(const uint8_t* src_y,
                         const uint8_t* src_uv,
                         uint8_t* dst_rgb24,
                         const struct YuvConstants* yuvconstants,
                         int width) {
  asm volatile(
      YUVTORGB_SETUP
      "ldr         q2, [%[kNV12Table]]           \n"
      "1:          \n"  //
      READNV12 "subs        %w[width], %w[width], #8      \n" NVTORGB RGBTORGB8
      "st3         {v16.8b,v17.8b,v18.8b}, [%[dst_rgb24]], #24 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                                // %[src_y]
        [src_uv] "+r"(src_uv),                              // %[src_uv]
        [dst_rgb24] "+r"(dst_rgb24),                        // %[dst_rgb24]
        [width] "+r"(width)                                 // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),            // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias),  // %[kRGBCoeffBias]
        [kNV12Table] "r"(&kNV12Table)
      : "cc", "memory", YUVTORGB_REGS, "v2");
}

void NV21ToRGB24Row_NEON(const uint8_t* src_y,
                         const uint8_t* src_vu,
                         uint8_t* dst_rgb24,
                         const struct YuvConstants* yuvconstants,
                         int width) {
  asm volatile(
      YUVTORGB_SETUP
      "ldr         q2, [%[kNV12Table]]           \n"
      "1:          \n"  //
      READNV12 "subs        %w[width], %w[width], #8      \n" NVTORGB RGBTORGB8
      "st3         {v16.8b,v17.8b,v18.8b}, [%[dst_rgb24]], #24 \n"
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                                // %[src_y]
        [src_uv] "+r"(src_vu),                              // %[src_uv]
        [dst_rgb24] "+r"(dst_rgb24),                        // %[dst_rgb24]
        [width] "+r"(width)                                 // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),            // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias),  // %[kRGBCoeffBias]
        [kNV12Table] "r"(&kNV21Table)
      : "cc", "memory", YUVTORGB_REGS, "v2");
}

void NV12ToRGB565Row_NEON(const uint8_t* src_y,
                          const uint8_t* src_uv,
                          uint8_t* dst_rgb565,
                          const struct YuvConstants* yuvconstants,
                          int width) {
  asm volatile(
      YUVTORGB_SETUP
      "ldr         q2, [%[kNV12Table]]           \n"
      "1:          \n"  //
      READNV12 "subs        %w[width], %w[width], #8      \n" NVTORGB
          RGBTORGB8_TOP ARGBTORGB565_FROM_TOP
      "st1         {v18.8h}, [%[dst_rgb565]], #16 \n"  // store 8
                                                       // pixels
                                                       // RGB565.
      "b.gt        1b                            \n"
      : [src_y] "+r"(src_y),                                // %[src_y]
        [src_uv] "+r"(src_uv),                              // %[src_uv]
        [dst_rgb565] "+r"(dst_rgb565),                      // %[dst_rgb565]
        [width] "+r"(width)                                 // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),            // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias),  // %[kRGBCoeffBias]
        [kNV12Table] "r"(&kNV12Table)
      : "cc", "memory", YUVTORGB_REGS, "v2");
}

void YUY2ToARGBRow_NEON(const uint8_t* src_yuy2,
                        uint8_t* dst_argb,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  asm volatile(
      YUVTORGB_SETUP
      "movi        v19.8b, #255                  \n"
      "ldr         q2, [%[kNV21InterleavedTable]] \n"
      "1:          \n"  //
      READYUY2 "subs        %w[width], %w[width], #8      \n" NVTORGB RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_yuy2] "+r"(src_yuy2),                          // %[src_yuy2]
        [dst_argb] "+r"(dst_argb),                          // %[dst_argb]
        [width] "+r"(width)                                 // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),            // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias),  // %[kRGBCoeffBias]
        [kNV21InterleavedTable] "r"(&kNV21InterleavedTable)
      : "cc", "memory", YUVTORGB_REGS, "v2", "v19");
}

void UYVYToARGBRow_NEON(const uint8_t* src_uyvy,
                        uint8_t* dst_argb,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  asm volatile(
      YUVTORGB_SETUP
      "movi        v19.8b, #255                  \n"
      "ldr         q2, [%[kNV12InterleavedTable]] \n"
      "1:          \n"  //
      READUYVY "subs        %w[width], %w[width], #8      \n" NVTORGB RGBTORGB8
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%[dst_argb]], #32 \n"
      "b.gt        1b                            \n"
      : [src_uyvy] "+r"(src_uyvy),                          // %[src_yuy2]
        [dst_argb] "+r"(dst_argb),                          // %[dst_argb]
        [width] "+r"(width)                                 // %[width]
      : [kUVCoeff] "r"(&yuvconstants->kUVCoeff),            // %[kUVCoeff]
        [kRGBCoeffBias] "r"(&yuvconstants->kRGBCoeffBias),  // %[kRGBCoeffBias]
        [kNV12InterleavedTable] "r"(&kNV12InterleavedTable)
      : "cc", "memory", YUVTORGB_REGS, "v2", "v19");
}

// Reads 16 pairs of UV and write even values to dst_u and odd to dst_v.
void SplitUVRow_NEON(const uint8_t* src_uv,
                     uint8_t* dst_u,
                     uint8_t* dst_v,
                     int width) {
  asm volatile(
      "1:          \n"
      "ld2         {v0.16b,v1.16b}, [%0], #32    \n"  // load 16 pairs of UV
      "subs        %w3, %w3, #16                 \n"  // 16 processed per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "st1         {v0.16b}, [%1], #16           \n"  // store U
      "st1         {v1.16b}, [%2], #16           \n"  // store V
      "b.gt        1b                            \n"
      : "+r"(src_uv),               // %0
        "+r"(dst_u),                // %1
        "+r"(dst_v),                // %2
        "+r"(width)                 // %3  // Output registers
      :                             // Input registers
      : "memory", "cc", "v0", "v1"  // Clobber List
  );
}

// Reads 16 byte Y's from tile and writes out 16 Y's.
// MM21 Y tiles are 16x32 so src_tile_stride = 512 bytes
// MM21 UV tiles are 8x16 so src_tile_stride = 256 bytes
// width measured in bytes so 8 UV = 16.
void DetileRow_NEON(const uint8_t* src,
                    ptrdiff_t src_tile_stride,
                    uint8_t* dst,
                    int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v0.16b}, [%0], %3            \n"  // load 16 bytes
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop
      "prfm        pldl1keep, [%0, 1792]         \n"  // 7 tiles of 256b ahead
      "st1         {v0.16b}, [%1], #16           \n"  // store 16 bytes
      "b.gt        1b                            \n"
      : "+r"(src),            // %0
        "+r"(dst),            // %1
        "+r"(width)           // %2
      : "r"(src_tile_stride)  // %3
      : "cc", "memory", "v0"  // Clobber List
  );
}

// Reads 16 byte Y's of 16 bits from tile and writes out 16 Y's.
void DetileRow_16_NEON(const uint16_t* src,
                       ptrdiff_t src_tile_stride,
                       uint16_t* dst,
                       int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v0.8h,v1.8h}, [%0], %3       \n"  // load 16 pixels
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop
      "prfm        pldl1keep, [%0, 3584]         \n"  // 7 tiles of 512b ahead
      "st1         {v0.8h,v1.8h}, [%1], #32      \n"  // store 16 pixels
      "b.gt        1b                            \n"
      : "+r"(src),                  // %0
        "+r"(dst),                  // %1
        "+r"(width)                 // %2
      : "r"(src_tile_stride * 2)    // %3
      : "cc", "memory", "v0", "v1"  // Clobber List
  );
}

// Read 16 bytes of UV, detile, and write 8 bytes of U and 8 bytes of V.
void DetileSplitUVRow_NEON(const uint8_t* src_uv,
                           ptrdiff_t src_tile_stride,
                           uint8_t* dst_u,
                           uint8_t* dst_v,
                           int width) {
  asm volatile(
      "1:          \n"
      "ld2         {v0.8b,v1.8b}, [%0], %4       \n"
      "subs        %w3, %w3, #16                 \n"
      "prfm        pldl1keep, [%0, 1792]         \n"
      "st1         {v0.8b}, [%1], #8             \n"
      "st1         {v1.8b}, [%2], #8             \n"
      "b.gt        1b                            \n"
      : "+r"(src_uv),               // %0
        "+r"(dst_u),                // %1
        "+r"(dst_v),                // %2
        "+r"(width)                 // %3
      : "r"(src_tile_stride)        // %4
      : "cc", "memory", "v0", "v1"  // Clobber List
  );
}

#if defined(LIBYUV_USE_ST2)
// Read 16 Y, 8 UV, and write 8 YUY2
void DetileToYUY2_NEON(const uint8_t* src_y,
                       ptrdiff_t src_y_tile_stride,
                       const uint8_t* src_uv,
                       ptrdiff_t src_uv_tile_stride,
                       uint8_t* dst_yuy2,
                       int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v0.16b}, [%0], %4            \n"  // load 16 Ys
      "subs        %w3, %w3, #16                 \n"  // store 8 YUY2
      "prfm        pldl1keep, [%0, 1792]         \n"
      "ld1         {v1.16b}, [%1], %5            \n"  // load 8 UVs
      "prfm        pldl1keep, [%1, 1792]         \n"
      "st2         {v0.16b,v1.16b}, [%2], #32    \n"
      "b.gt        1b                            \n"
      : "+r"(src_y),                // %0
        "+r"(src_uv),               // %1
        "+r"(dst_yuy2),             // %2
        "+r"(width)                 // %3
      : "r"(src_y_tile_stride),     // %4
        "r"(src_uv_tile_stride)     // %5
      : "cc", "memory", "v0", "v1"  // Clobber list
  );
}
#else
// Read 16 Y, 8 UV, and write 8 YUY2
void DetileToYUY2_NEON(const uint8_t* src_y,
                       ptrdiff_t src_y_tile_stride,
                       const uint8_t* src_uv,
                       ptrdiff_t src_uv_tile_stride,
                       uint8_t* dst_yuy2,
                       int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v0.16b}, [%0], %4            \n"  // load 16 Ys
      "ld1         {v1.16b}, [%1], %5            \n"  // load 8 UVs
      "subs        %w3, %w3, #16                 \n"
      "prfm        pldl1keep, [%0, 1792]         \n"
      "zip1        v2.16b, v0.16b, v1.16b        \n"
      "prfm        pldl1keep, [%1, 1792]         \n"
      "zip2        v3.16b, v0.16b, v1.16b        \n"
      "st1         {v2.16b,v3.16b}, [%2], #32    \n"  // store 8 YUY2
      "b.gt        1b                            \n"
      : "+r"(src_y),                            // %0
        "+r"(src_uv),                           // %1
        "+r"(dst_yuy2),                         // %2
        "+r"(width)                             // %3
      : "r"(src_y_tile_stride),                 // %4
        "r"(src_uv_tile_stride)                 // %5
      : "cc", "memory", "v0", "v1", "v2", "v3"  // Clobber list
  );
}
#endif

// Unpack MT2T into tiled P010 64 pixels at a time. See
// tinyurl.com/mtk-10bit-video-format for format documentation.
void UnpackMT2T_NEON(const uint8_t* src, uint16_t* dst, size_t size) {
  asm volatile(
      "1:          \n"
      "ld1         {v7.16b}, [%0], #16           \n"
      "ld1         {v0.16b-v3.16b}, [%0], #64    \n"
      "subs        %2, %2, #80                   \n"
      "shl         v4.16b, v7.16b, #6            \n"
      "shl         v5.16b, v7.16b, #4            \n"
      "shl         v6.16b, v7.16b, #2            \n"
      "zip1        v16.16b, v4.16b, v0.16b       \n"
      "zip1        v18.16b, v5.16b, v1.16b       \n"
      "zip1        v20.16b, v6.16b, v2.16b       \n"
      "zip1        v22.16b, v7.16b, v3.16b       \n"
      "zip2        v17.16b, v4.16b, v0.16b       \n"
      "zip2        v19.16b, v5.16b, v1.16b       \n"
      "zip2        v21.16b, v6.16b, v2.16b       \n"
      "zip2        v23.16b, v7.16b, v3.16b       \n"
      "sri         v16.8h, v16.8h, #10           \n"
      "sri         v17.8h, v17.8h, #10           \n"
      "sri         v18.8h, v18.8h, #10           \n"
      "sri         v19.8h, v19.8h, #10           \n"
      "st1         {v16.8h-v19.8h}, [%1], #64    \n"
      "sri         v20.8h, v20.8h, #10           \n"
      "sri         v21.8h, v21.8h, #10           \n"
      "sri         v22.8h, v22.8h, #10           \n"
      "sri         v23.8h, v23.8h, #10           \n"
      "st1         {v20.8h-v23.8h}, [%1], #64    \n"
      "b.gt        1b                            \n"
      : "+r"(src),  // %0
        "+r"(dst),  // %1
        "+r"(size)  // %2
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16",
        "v17", "v18", "v19", "v20", "v21", "v22", "v23");
}

#if defined(LIBYUV_USE_ST2)
// Reads 16 U's and V's and writes out 16 pairs of UV.
void MergeUVRow_NEON(const uint8_t* src_u,
                     const uint8_t* src_v,
                     uint8_t* dst_uv,
                     int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v0.16b}, [%0], #16           \n"  // load U
      "ld1         {v1.16b}, [%1], #16           \n"  // load V
      "subs        %w3, %w3, #16                 \n"  // 16 processed per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "st2         {v0.16b,v1.16b}, [%2], #32    \n"  // store 16 pairs of UV
      "b.gt        1b                            \n"
      : "+r"(src_u),                // %0
        "+r"(src_v),                // %1
        "+r"(dst_uv),               // %2
        "+r"(width)                 // %3  // Output registers
      :                             // Input registers
      : "memory", "cc", "v0", "v1"  // Clobber List
  );
}

void MergeUVRow_16_NEON(const uint16_t* src_u,
                        const uint16_t* src_v,
                        uint16_t* dst_uv,
                        int depth,
                        int width) {
  int shift = 16 - depth;
  asm volatile(
      "dup         v2.8h, %w4                    \n"
      "1:          \n"
      "ld1         {v0.8h}, [%0], #16            \n"  // load 8 U
      "ld1         {v1.8h}, [%1], #16            \n"  // load 8 V
      "subs        %w3, %w3, #8                  \n"  // 8 src pixels per loop
      "ushl        v0.8h, v0.8h, v2.8h           \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "ushl        v1.8h, v1.8h, v2.8h           \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "st2         {v0.8h, v1.8h}, [%2], #32     \n"  // store 8 UV pixels
      "b.gt        1b                            \n"
      : "+r"(src_u),   // %0
        "+r"(src_v),   // %1
        "+r"(dst_uv),  // %2
        "+r"(width)    // %3
      : "r"(shift)     // %4
      : "memory", "cc", "v0", "v1", "v2");
}
#else
// Reads 16 U's and V's and writes out 16 pairs of UV.
void MergeUVRow_NEON(const uint8_t* src_u,
                     const uint8_t* src_v,
                     uint8_t* dst_uv,
                     int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v0.16b}, [%0], #16           \n"  // load U
      "ld1         {v1.16b}, [%1], #16           \n"  // load V
      "subs        %w3, %w3, #16                 \n"  // 16 processed per loop
      "zip1        v2.16b, v0.16b, v1.16b        \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "zip2        v3.16b, v0.16b, v1.16b        \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "st1         {v2.16b,v3.16b}, [%2], #32    \n"  // store 16 pairs of UV
      "b.gt        1b                            \n"
      : "+r"(src_u),                            // %0
        "+r"(src_v),                            // %1
        "+r"(dst_uv),                           // %2
        "+r"(width)                             // %3  // Output registers
      :                                         // Input registers
      : "memory", "cc", "v0", "v1", "v2", "v3"  // Clobber List
  );
}

void MergeUVRow_16_NEON(const uint16_t* src_u,
                        const uint16_t* src_v,
                        uint16_t* dst_uv,
                        int depth,
                        int width) {
  int shift = 16 - depth;
  asm volatile(
      "dup         v4.8h, %w4                    \n"
      "1:          \n"
      "ld1         {v0.8h}, [%0], #16            \n"  // load 8 U
      "ld1         {v1.8h}, [%1], #16            \n"  // load 8 V
      "subs        %w3, %w3, #8                  \n"  // 8 src pixels per loop
      "ushl        v0.8h, v0.8h, v4.8h           \n"
      "ushl        v1.8h, v1.8h, v4.8h           \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "zip1        v2.8h, v0.8h, v1.8h           \n"
      "zip2        v3.8h, v0.8h, v1.8h           \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "st1         {v2.8h, v3.8h}, [%2], #32     \n"  // store 8 UV pixels
      "b.gt        1b                            \n"
      : "+r"(src_u),   // %0
        "+r"(src_v),   // %1
        "+r"(dst_uv),  // %2
        "+r"(width)    // %3
      : "r"(shift)     // %4
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4");
}
#endif  // LIBYUV_USE_ST2

// Reads 16 packed RGB and write to planar dst_r, dst_g, dst_b.
void SplitRGBRow_NEON(const uint8_t* src_rgb,
                      uint8_t* dst_r,
                      uint8_t* dst_g,
                      uint8_t* dst_b,
                      int width) {
  asm volatile(
      "1:          \n"
      "ld3         {v0.16b,v1.16b,v2.16b}, [%0], #48 \n"  // load 16 RGB
      "subs        %w4, %w4, #16                 \n"  // 16 processed per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "st1         {v0.16b}, [%1], #16           \n"  // store R
      "st1         {v1.16b}, [%2], #16           \n"  // store G
      "st1         {v2.16b}, [%3], #16           \n"  // store B
      "b.gt        1b                            \n"
      : "+r"(src_rgb),                    // %0
        "+r"(dst_r),                      // %1
        "+r"(dst_g),                      // %2
        "+r"(dst_b),                      // %3
        "+r"(width)                       // %4
      :                                   // Input registers
      : "memory", "cc", "v0", "v1", "v2"  // Clobber List
  );
}

// Reads 16 planar R's, G's and B's and writes out 16 packed RGB at a time
void MergeRGBRow_NEON(const uint8_t* src_r,
                      const uint8_t* src_g,
                      const uint8_t* src_b,
                      uint8_t* dst_rgb,
                      int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v0.16b}, [%0], #16           \n"  // load R
      "ld1         {v1.16b}, [%1], #16           \n"  // load G
      "ld1         {v2.16b}, [%2], #16           \n"  // load B
      "subs        %w4, %w4, #16                 \n"  // 16 processed per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "prfm        pldl1keep, [%2, 448]          \n"
      "st3         {v0.16b,v1.16b,v2.16b}, [%3], #48 \n"  // store 16 RGB
      "b.gt        1b                            \n"
      : "+r"(src_r),                      // %0
        "+r"(src_g),                      // %1
        "+r"(src_b),                      // %2
        "+r"(dst_rgb),                    // %3
        "+r"(width)                       // %4
      :                                   // Input registers
      : "memory", "cc", "v0", "v1", "v2"  // Clobber List
  );
}

// Reads 16 packed ARGB and write to planar dst_r, dst_g, dst_b, dst_a.
void SplitARGBRow_NEON(const uint8_t* src_rgba,
                       uint8_t* dst_r,
                       uint8_t* dst_g,
                       uint8_t* dst_b,
                       uint8_t* dst_a,
                       int width) {
  asm volatile(
      "1:          \n"
      "ld4         {v0.16b,v1.16b,v2.16b,v3.16b}, [%0], #64 \n"  // load 16 ARGB
      "subs        %w5, %w5, #16                 \n"  // 16 processed per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "st1         {v0.16b}, [%3], #16           \n"  // store B
      "st1         {v1.16b}, [%2], #16           \n"  // store G
      "st1         {v2.16b}, [%1], #16           \n"  // store R
      "st1         {v3.16b}, [%4], #16           \n"  // store A
      "b.gt        1b                            \n"
      : "+r"(src_rgba),                         // %0
        "+r"(dst_r),                            // %1
        "+r"(dst_g),                            // %2
        "+r"(dst_b),                            // %3
        "+r"(dst_a),                            // %4
        "+r"(width)                             // %5
      :                                         // Input registers
      : "memory", "cc", "v0", "v1", "v2", "v3"  // Clobber List
  );
}

#if defined(LIBYUV_USE_ST4)
// Reads 16 planar R's, G's, B's and A's and writes out 16 packed ARGB at a time
void MergeARGBRow_NEON(const uint8_t* src_r,
                       const uint8_t* src_g,
                       const uint8_t* src_b,
                       const uint8_t* src_a,
                       uint8_t* dst_argb,
                       int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v0.16b}, [%2], #16           \n"  // load B
      "ld1         {v1.16b}, [%1], #16           \n"  // load G
      "ld1         {v2.16b}, [%0], #16           \n"  // load R
      "ld1         {v3.16b}, [%3], #16           \n"  // load A
      "subs        %w5, %w5, #16                 \n"  // 16 processed per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "prfm        pldl1keep, [%2, 448]          \n"
      "prfm        pldl1keep, [%3, 448]          \n"
      "st4         {v0.16b,v1.16b,v2.16b,v3.16b}, [%4], #64 \n"  // store 16ARGB
      "b.gt        1b                            \n"
      : "+r"(src_r),                            // %0
        "+r"(src_g),                            // %1
        "+r"(src_b),                            // %2
        "+r"(src_a),                            // %3
        "+r"(dst_argb),                         // %4
        "+r"(width)                             // %5
      :                                         // Input registers
      : "memory", "cc", "v0", "v1", "v2", "v3"  // Clobber List
  );
}
#else
// Reads 16 planar R's, G's, B's and A's and writes out 16 packed ARGB at a time
void MergeARGBRow_NEON(const uint8_t* src_r,
                       const uint8_t* src_g,
                       const uint8_t* src_b,
                       const uint8_t* src_a,
                       uint8_t* dst_argb,
                       int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v0.16b}, [%2], #16           \n"  // load B
      "ld1         {v1.16b}, [%1], #16           \n"  // load G
      "ld1         {v2.16b}, [%0], #16           \n"  // load R
      "ld1         {v3.16b}, [%3], #16           \n"  // load A
      "subs        %w5, %w5, #16                 \n"  // 16 processed per loop
      "prfm        pldl1keep, [%2, 448]          \n"
      "zip1        v4.16b, v0.16b, v1.16b        \n"  // BG
      "zip1        v5.16b, v2.16b, v3.16b        \n"  // RA
      "prfm        pldl1keep, [%1, 448]          \n"
      "zip2        v6.16b, v0.16b, v1.16b        \n"  // BG
      "zip2        v7.16b, v2.16b, v3.16b        \n"  // RA
      "prfm        pldl1keep, [%0, 448]          \n"
      "zip1        v0.8h, v4.8h, v5.8h           \n"  // BGRA
      "zip2        v1.8h, v4.8h, v5.8h           \n"
      "prfm        pldl1keep, [%3, 448]          \n"
      "zip1        v2.8h, v6.8h, v7.8h           \n"
      "zip2        v3.8h, v6.8h, v7.8h           \n"
      "st1         {v0.16b,v1.16b,v2.16b,v3.16b}, [%4], #64 \n"  // store 16ARGB
      "b.gt        1b                            \n"
      : "+r"(src_r),     // %0
        "+r"(src_g),     // %1
        "+r"(src_b),     // %2
        "+r"(src_a),     // %3
        "+r"(dst_argb),  // %4
        "+r"(width)      // %5
      :                  // Input registers
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6",
        "v7"  // Clobber List
  );
}
#endif  // LIBYUV_USE_ST4

// Reads 16 packed ARGB and write to planar dst_r, dst_g, dst_b.
void SplitXRGBRow_NEON(const uint8_t* src_rgba,
                       uint8_t* dst_r,
                       uint8_t* dst_g,
                       uint8_t* dst_b,
                       int width) {
  asm volatile(
      "1:          \n"
      "ld4         {v0.16b,v1.16b,v2.16b,v3.16b}, [%0], #64 \n"  // load 16 ARGB
      "subs        %w4, %w4, #16                 \n"  // 16 processed per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "st1         {v0.16b}, [%3], #16           \n"  // store B
      "st1         {v1.16b}, [%2], #16           \n"  // store G
      "st1         {v2.16b}, [%1], #16           \n"  // store R
      "b.gt        1b                            \n"
      : "+r"(src_rgba),                         // %0
        "+r"(dst_r),                            // %1
        "+r"(dst_g),                            // %2
        "+r"(dst_b),                            // %3
        "+r"(width)                             // %4
      :                                         // Input registers
      : "memory", "cc", "v0", "v1", "v2", "v3"  // Clobber List
  );
}

// Reads 16 planar R's, G's and B's and writes out 16 packed ARGB at a time
void MergeXRGBRow_NEON(const uint8_t* src_r,
                       const uint8_t* src_g,
                       const uint8_t* src_b,
                       uint8_t* dst_argb,
                       int width) {
  asm volatile(
      "movi        v3.16b, #255                  \n"  // load A(255)
      "1:          \n"
      "ld1         {v2.16b}, [%0], #16           \n"  // load R
      "ld1         {v1.16b}, [%1], #16           \n"  // load G
      "ld1         {v0.16b}, [%2], #16           \n"  // load B
      "subs        %w4, %w4, #16                 \n"  // 16 processed per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "prfm        pldl1keep, [%2, 448]          \n"
      "st4         {v0.16b,v1.16b,v2.16b,v3.16b}, [%3], #64 \n"  // store 16ARGB
      "b.gt        1b                            \n"
      : "+r"(src_r),                            // %0
        "+r"(src_g),                            // %1
        "+r"(src_b),                            // %2
        "+r"(dst_argb),                         // %3
        "+r"(width)                             // %4
      :                                         // Input registers
      : "memory", "cc", "v0", "v1", "v2", "v3"  // Clobber List
  );
}

void MergeXR30Row_NEON(const uint16_t* src_r,
                       const uint16_t* src_g,
                       const uint16_t* src_b,
                       uint8_t* dst_ar30,
                       int depth,
                       int width) {
  // Neon has no "shift left and accumulate/orr", so use a multiply-add to
  // perform the shift instead.
  int shift = 10 - depth;  // Negative for right shift.
  int limit = 1023;
  asm volatile(
      "dup         v31.8h, %w[shift]             \n"
      "dup         v5.8h, %w[limit]              \n"
      "movi        v6.8h, #16                    \n"  // 1 << 4
      "movi        v7.8h, #4, lsl #8             \n"  // 1 << 10
      "1:          \n"
      "ldr         q0, [%0], #16                 \n"  // R
      "ldr         q1, [%1], #16                 \n"  // G
      "ldr         q2, [%2], #16                 \n"  // B
      "subs        %w4, %w4, #8                  \n"
      "ushl        v0.8h, v0.8h, v31.8h          \n"
      "ushl        v1.8h, v1.8h, v31.8h          \n"
      "ushl        v2.8h, v2.8h, v31.8h          \n"
      "umin        v0.8h, v0.8h, v5.8h           \n"  // 000000Rrrrrrrrrr
      "umin        v1.8h, v1.8h, v5.8h           \n"  // 000000Gggggggggg
      "movi        v4.8h, #0xc0, lsl #8          \n"  // 1100000000000000
      "umin        v3.8h, v2.8h, v5.8h           \n"  // 000000Bbbbbbbbbb
      "mla         v4.8h, v0.8h, v6.8h           \n"  // 11Rrrrrrrrrr0000
      "mla         v3.8h, v1.8h, v7.8h           \n"  // ggggggBbbbbbbbbb
      "usra        v4.8h, v1.8h, #6              \n"  // 11RrrrrrrrrrGggg
      "st2         {v3.8h, v4.8h}, [%3], #32     \n"
      "b.gt        1b                            \n"
      : "+r"(src_r),     // %0
        "+r"(src_g),     // %1
        "+r"(src_b),     // %2
        "+r"(dst_ar30),  // %3
        "+r"(width)      // %4
      : [shift] "r"(shift), [limit] "r"(limit)
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v31");
}

void MergeXR30Row_10_NEON(const uint16_t* src_r,
                          const uint16_t* src_g,
                          const uint16_t* src_b,
                          uint8_t* dst_ar30,
                          int /* depth */,
                          int width) {
  // Neon has no "shift left and accumulate/orr", so use a multiply-add to
  // perform the shift instead.
  int limit = 1023;
  asm volatile(
      "dup         v5.8h, %w[limit]              \n"
      "movi        v6.8h, #16                    \n"  // 1 << 4
      "movi        v7.8h, #4, lsl #8             \n"  // 1 << 10
      "1:          \n"
      "ldr         q0, [%0], #16                 \n"  // xxxxxxRrrrrrrrrr
      "ldr         q1, [%1], #16                 \n"  // xxxxxxGggggggggg
      "ldr         q2, [%2], #16                 \n"  // xxxxxxBbbbbbbbbb
      "subs        %w4, %w4, #8                  \n"
      "umin        v0.8h, v0.8h, v5.8h           \n"  // 000000Rrrrrrrrrr
      "umin        v1.8h, v1.8h, v5.8h           \n"  // 000000Gggggggggg
      "movi        v4.8h, #0xc0, lsl #8          \n"  // 1100000000000000
      "umin        v3.8h, v2.8h, v5.8h           \n"  // 000000Bbbbbbbbbb
      "mla         v4.8h, v0.8h, v6.8h           \n"  // 11Rrrrrrrrrr0000
      "mla         v3.8h, v1.8h, v7.8h           \n"  // ggggggBbbbbbbbbb
      "usra        v4.8h, v1.8h, #6              \n"  // 11RrrrrrrrrrGggg
      "st2         {v3.8h, v4.8h}, [%3], #32     \n"
      "b.gt        1b                            \n"
      : "+r"(src_r),     // %0
        "+r"(src_g),     // %1
        "+r"(src_b),     // %2
        "+r"(dst_ar30),  // %3
        "+r"(width)      // %4
      : [limit] "r"(limit)
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}

void MergeAR64Row_NEON(const uint16_t* src_r,
                       const uint16_t* src_g,
                       const uint16_t* src_b,
                       const uint16_t* src_a,
                       uint16_t* dst_ar64,
                       int depth,
                       int width) {
  int shift = 16 - depth;
  int mask = (1 << depth) - 1;
  asm volatile(

      "dup         v30.8h, %w7                   \n"
      "dup         v31.8h, %w6                   \n"
      "1:          \n"
      "ldr         q2, [%0], #16                 \n"  // R
      "ldr         q1, [%1], #16                 \n"  // G
      "ldr         q0, [%2], #16                 \n"  // B
      "ldr         q3, [%3], #16                 \n"  // A
      "subs        %w5, %w5, #8                  \n"
      "umin        v2.8h, v2.8h, v30.8h          \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "umin        v1.8h, v1.8h, v30.8h          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "umin        v0.8h, v0.8h, v30.8h          \n"
      "prfm        pldl1keep, [%2, 448]          \n"
      "umin        v3.8h, v3.8h, v30.8h          \n"
      "prfm        pldl1keep, [%3, 448]          \n"
      "ushl        v2.8h, v2.8h, v31.8h          \n"
      "ushl        v1.8h, v1.8h, v31.8h          \n"
      "ushl        v0.8h, v0.8h, v31.8h          \n"
      "ushl        v3.8h, v3.8h, v31.8h          \n"
      "st4         {v0.8h, v1.8h, v2.8h, v3.8h}, [%4], #64 \n"
      "b.gt        1b                            \n"
      : "+r"(src_r),     // %0
        "+r"(src_g),     // %1
        "+r"(src_b),     // %2
        "+r"(src_a),     // %3
        "+r"(dst_ar64),  // %4
        "+r"(width)      // %5
      : "r"(shift),      // %6
        "r"(mask)        // %7
      : "memory", "cc", "v0", "v1", "v2", "v3", "v30", "v31");
}

void MergeXR64Row_NEON(const uint16_t* src_r,
                       const uint16_t* src_g,
                       const uint16_t* src_b,
                       uint16_t* dst_ar64,
                       int depth,
                       int width) {
  int shift = 16 - depth;
  int mask = (1 << depth) - 1;
  asm volatile(

      "movi        v3.16b, #0xff                 \n"  // A (0xffff)
      "dup         v30.8h, %w6                   \n"
      "dup         v31.8h, %w5                   \n"

      "1:          \n"
      "ldr         q2, [%0], #16                 \n"  // R
      "ldr         q1, [%1], #16                 \n"  // G
      "ldr         q0, [%2], #16                 \n"  // B
      "subs        %w4, %w4, #8                  \n"
      "umin        v2.8h, v2.8h, v30.8h          \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "umin        v1.8h, v1.8h, v30.8h          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "umin        v0.8h, v0.8h, v30.8h          \n"
      "prfm        pldl1keep, [%2, 448]          \n"
      "ushl        v2.8h, v2.8h, v31.8h          \n"
      "ushl        v1.8h, v1.8h, v31.8h          \n"
      "ushl        v0.8h, v0.8h, v31.8h          \n"
      "st4         {v0.8h, v1.8h, v2.8h, v3.8h}, [%3], #64 \n"
      "b.gt        1b                            \n"
      : "+r"(src_r),     // %0
        "+r"(src_g),     // %1
        "+r"(src_b),     // %2
        "+r"(dst_ar64),  // %3
        "+r"(width)      // %4
      : "r"(shift),      // %5
        "r"(mask)        // %6
      : "memory", "cc", "v0", "v1", "v2", "v3", "v30", "v31");
}

void MergeARGB16To8Row_NEON(const uint16_t* src_r,
                            const uint16_t* src_g,
                            const uint16_t* src_b,
                            const uint16_t* src_a,
                            uint8_t* dst_argb,
                            int depth,
                            int width) {
  // Shift is 8 - depth, +8 so the result is in the top half of each lane.
  int shift = 16 - depth;
  asm volatile(
      "dup         v31.8h, %w6                   \n"
      "1:          \n"
      "ldr         q0, [%0], #16                 \n"  // B
      "ldr         q1, [%1], #16                 \n"  // G
      "ldr         q2, [%2], #16                 \n"  // R
      "ldr         q3, [%3], #16                 \n"  // A
      "subs        %w5, %w5, #8                  \n"
      "uqshl       v0.8h, v0.8h, v31.8h          \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uqshl       v1.8h, v1.8h, v31.8h          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "uqshl       v2.8h, v2.8h, v31.8h          \n"
      "prfm        pldl1keep, [%2, 448]          \n"
      "uqshl       v3.8h, v3.8h, v31.8h          \n"
      "prfm        pldl1keep, [%3, 448]          \n"
      "trn2        v0.16b, v0.16b, v1.16b        \n"
      "trn2        v1.16b, v2.16b, v3.16b        \n"
      "st2         {v0.8h, v1.8h}, [%4], #32     \n"
      "b.gt        1b                            \n"
      : "+r"(src_b),     // %0
        "+r"(src_g),     // %1
        "+r"(src_r),     // %2
        "+r"(src_a),     // %3
        "+r"(dst_argb),  // %4
        "+r"(width)      // %5
      : "r"(shift)       // %6
      : "memory", "cc", "v0", "v1", "v2", "v3", "v31");
}

void MergeXRGB16To8Row_NEON(const uint16_t* src_r,
                            const uint16_t* src_g,
                            const uint16_t* src_b,
                            uint8_t* dst_argb,
                            int depth,
                            int width) {
  // Shift is 8 - depth, +8 so the result is in the top half of each lane.
  int shift = 16 - depth;
  asm volatile(
      "dup         v31.8h, %w5                   \n"
      "movi        v3.16b, #0xff                 \n"  // A (0xff)
      "1:          \n"
      "ldr         q0, [%0], #16                 \n"  // B
      "ldr         q1, [%1], #16                 \n"  // G
      "ldr         q2, [%2], #16                 \n"  // R
      "subs        %w4, %w4, #8                  \n"
      "uqshl       v0.8h, v0.8h, v31.8h          \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uqshl       v1.8h, v1.8h, v31.8h          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "uqshl       v2.8h, v2.8h, v31.8h          \n"
      "prfm        pldl1keep, [%2, 448]          \n"
      "trn2        v0.16b, v0.16b, v1.16b        \n"
      "trn2        v1.16b, v2.16b, v3.16b        \n"
      "st2         {v0.8h, v1.8h}, [%3], #32     \n"
      "b.gt        1b                            \n"
      : "+r"(src_b),     // %0
        "+r"(src_g),     // %1
        "+r"(src_r),     // %2
        "+r"(dst_argb),  // %3
        "+r"(width)      // %4
      : "r"(shift)       // %5
      : "memory", "cc", "v0", "v1", "v2", "v3", "v31");
}

// Copy multiple of 32.
void CopyRow_NEON(const uint8_t* src, uint8_t* dst, int width) {
  asm volatile(
      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "subs        %w2, %w2, #32                 \n"  // 32 processed per loop
      "stp         q0, q1, [%1], #32             \n"
      "b.gt        1b                            \n"
      : "+r"(src),                  // %0
        "+r"(dst),                  // %1
        "+r"(width)                 // %2  // Output registers
      :                             // Input registers
      : "cc", "memory", "v0", "v1"  // Clobber List
  );
}

// SetRow writes 'width' bytes using an 8 bit value repeated.
void SetRow_NEON(uint8_t* dst, uint8_t v8, int width) {
  asm volatile(
      "dup         v0.16b, %w2                   \n"  // duplicate 16 bytes
      "1:          \n"
      "subs        %w1, %w1, #16                 \n"  // 16 bytes per loop
      "st1         {v0.16b}, [%0], #16           \n"  // store
      "b.gt        1b                            \n"
      : "+r"(dst),   // %0
        "+r"(width)  // %1
      : "r"(v8)      // %2
      : "cc", "memory", "v0");
}

void ARGBSetRow_NEON(uint8_t* dst, uint32_t v32, int width) {
  asm volatile(
      "dup         v0.4s, %w2                    \n"  // duplicate 4 ints
      "1:          \n"
      "subs        %w1, %w1, #4                  \n"  // 4 ints per loop
      "st1         {v0.16b}, [%0], #16           \n"  // store
      "b.gt        1b                            \n"
      : "+r"(dst),   // %0
        "+r"(width)  // %1
      : "r"(v32)     // %2
      : "cc", "memory", "v0");
}

// Shuffle table for reversing the bytes.
static const uvec8 kShuffleMirror = {15u, 14u, 13u, 12u, 11u, 10u, 9u, 8u,
                                     7u,  6u,  5u,  4u,  3u,  2u,  1u, 0u};

void MirrorRow_NEON(const uint8_t* src, uint8_t* dst, int width) {
  asm volatile(
      // Start at end of source row.
      "ld1         {v3.16b}, [%3]                \n"  // shuffler
      "add         %0, %0, %w2, sxtw             \n"
      "sub         %0, %0, #32                   \n"
      "1:          \n"
      "ldp         q0, q1, [%0], #-32            \n"  // src -= 32
      "subs        %w2, %w2, #32                 \n"  // 32 pixels per loop.
      "tbl         v2.16b, {v1.16b}, v3.16b      \n"
      "tbl         v1.16b, {v0.16b}, v3.16b      \n"
      "stp         q2, q1, [%1], #32             \n"  // store 32 pixels
      "b.gt        1b                            \n"
      : "+r"(src),            // %0
        "+r"(dst),            // %1
        "+r"(width)           // %2
      : "r"(&kShuffleMirror)  // %3
      : "memory", "cc", "v0", "v1", "v2", "v3");
}

// Shuffle table for reversing the UV.
static const uvec8 kShuffleMirrorUV = {14u, 15u, 12u, 13u, 10u, 11u, 8u, 9u,
                                       6u,  7u,  4u,  5u,  2u,  3u,  0u, 1u};

void MirrorUVRow_NEON(const uint8_t* src_uv, uint8_t* dst_uv, int width) {
  asm volatile(
      // Start at end of source row.
      "ld1         {v4.16b}, [%3]                \n"  // shuffler
      "add         %0, %0, %w2, sxtw #1          \n"
      "sub         %0, %0, #32                   \n"
      "1:          \n"
      "ldp         q0, q1, [%0], #-32            \n"  // src -= 32
      "subs        %w2, %w2, #16                 \n"  // 16 pixels per loop.
      "tbl         v2.16b, {v1.16b}, v4.16b      \n"
      "tbl         v3.16b, {v0.16b}, v4.16b      \n"
      "stp         q2, q3, [%1], #32             \n"  // dst += 32
      "b.gt        1b                            \n"
      : "+r"(src_uv),           // %0
        "+r"(dst_uv),           // %1
        "+r"(width)             // %2
      : "r"(&kShuffleMirrorUV)  // %3
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4");
}

void MirrorSplitUVRow_NEON(const uint8_t* src_uv,
                           uint8_t* dst_u,
                           uint8_t* dst_v,
                           int width) {
  asm volatile(
      // Start at end of source row.
      "ld1         {v4.16b}, [%4]                \n"  // shuffler
      "add         %0, %0, %w3, sxtw #1          \n"
      "sub         %0, %0, #32                   \n"
      "1:          \n"
      "ldp         q0, q1, [%0], #-32            \n"  // src -= 32
      "subs        %w3, %w3, #16                 \n"  // 16 pixels per loop.
      "tbl         v2.16b, {v1.16b}, v4.16b      \n"
      "tbl         v3.16b, {v0.16b}, v4.16b      \n"
      "uzp1        v0.16b, v2.16b, v3.16b        \n"  // U
      "uzp2        v1.16b, v2.16b, v3.16b        \n"  // V
      "st1         {v0.16b}, [%1], #16           \n"  // dst += 16
      "st1         {v1.16b}, [%2], #16           \n"
      "b.gt        1b                            \n"
      : "+r"(src_uv),           // %0
        "+r"(dst_u),            // %1
        "+r"(dst_v),            // %2
        "+r"(width)             // %3
      : "r"(&kShuffleMirrorUV)  // %4
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4");
}

// Shuffle table for reversing the ARGB.
static const uvec8 kShuffleMirrorARGB = {12u, 13u, 14u, 15u, 8u, 9u, 10u, 11u,
                                         4u,  5u,  6u,  7u,  0u, 1u, 2u,  3u};

void ARGBMirrorRow_NEON(const uint8_t* src_argb, uint8_t* dst_argb, int width) {
  asm volatile(
      // Start at end of source row.
      "ld1         {v4.16b}, [%3]                \n"  // shuffler
      "add         %0, %0, %w2, sxtw #2          \n"
      "sub         %0, %0, #32                   \n"
      "1:          \n"
      "ldp         q0, q1, [%0], #-32            \n"  // src -= 32
      "subs        %w2, %w2, #8                  \n"  // 8 pixels per loop.
      "tbl         v2.16b, {v1.16b}, v4.16b      \n"
      "tbl         v3.16b, {v0.16b}, v4.16b      \n"
      "stp         q2, q3, [%1], #32             \n"  // dst += 32
      "b.gt        1b                            \n"
      : "+r"(src_argb),           // %0
        "+r"(dst_argb),           // %1
        "+r"(width)               // %2
      : "r"(&kShuffleMirrorARGB)  // %3
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4");
}

void RGB24MirrorRow_NEON(const uint8_t* src_rgb24,
                         uint8_t* dst_rgb24,
                         int width) {
  asm volatile(
      "ld1         {v3.16b}, [%4]                \n"  // shuffler
      "add         %0, %0, %w2, sxtw #1          \n"  // Start at end of row.
      "add         %0, %0, %w2, sxtw             \n"
      "sub         %0, %0, #48                   \n"

      "1:          \n"
      "ld3         {v0.16b, v1.16b, v2.16b}, [%0], %3 \n"  // src -= 48
      "subs        %w2, %w2, #16                 \n"  // 16 pixels per loop.
      "tbl         v0.16b, {v0.16b}, v3.16b      \n"
      "tbl         v1.16b, {v1.16b}, v3.16b      \n"
      "tbl         v2.16b, {v2.16b}, v3.16b      \n"
      "st3         {v0.16b, v1.16b, v2.16b}, [%1], #48 \n"  // dst += 48
      "b.gt        1b                            \n"
      : "+r"(src_rgb24),      // %0
        "+r"(dst_rgb24),      // %1
        "+r"(width)           // %2
      : "r"((ptrdiff_t)-48),  // %3
        "r"(&kShuffleMirror)  // %4
      : "cc", "memory", "v0", "v1", "v2", "v3");
}

void RGB24ToARGBRow_NEON(const uint8_t* src_rgb24,
                         uint8_t* dst_argb,
                         int width) {
  asm volatile(
      "movi        v4.8b, #255                   \n"  // Alpha
      "1:          \n"
      "ld3         {v1.8b,v2.8b,v3.8b}, [%0], #24 \n"  // load 8 pixels of
                                                       // RGB24.
      "subs        %w2, %w2, #8                  \n"   // 8 processed per loop.
      "prfm        pldl1keep, [%0, 448]          \n"
      "st4         {v1.8b,v2.8b,v3.8b,v4.8b}, [%1], #32 \n"  // store 8 ARGB
      "b.gt        1b                            \n"
      : "+r"(src_rgb24),  // %0
        "+r"(dst_argb),   // %1
        "+r"(width)       // %2
      :
      : "cc", "memory", "v1", "v2", "v3", "v4"  // Clobber List
  );
}

void RAWToARGBRow_NEON(const uint8_t* src_raw, uint8_t* dst_argb, int width) {
  asm volatile(
      "movi        v5.8b, #255                   \n"  // Alpha
      "1:          \n"
      "ld3         {v0.8b,v1.8b,v2.8b}, [%0], #24 \n"  // read r g b
      "subs        %w2, %w2, #8                  \n"   // 8 processed per loop.
      "mov         v3.8b, v1.8b                  \n"   // move g
      "prfm        pldl1keep, [%0, 448]          \n"
      "mov         v4.8b, v0.8b                  \n"         // move r
      "st4         {v2.8b,v3.8b,v4.8b,v5.8b}, [%1], #32 \n"  // store b g r a
      "b.gt        1b                            \n"
      : "+r"(src_raw),   // %0
        "+r"(dst_argb),  // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5"  // Clobber List
  );
}

void RAWToRGBARow_NEON(const uint8_t* src_raw, uint8_t* dst_rgba, int width) {
  asm volatile(
      "movi        v0.8b, #255                   \n"  // Alpha
      "1:          \n"
      "ld3         {v3.8b,v4.8b,v5.8b}, [%0], #24 \n"  // read r g b
      "subs        %w2, %w2, #8                  \n"   // 8 processed per loop.
      "mov         v2.8b, v4.8b                  \n"   // move g
      "prfm        pldl1keep, [%0, 448]          \n"
      "mov         v1.8b, v5.8b                  \n"         // move r
      "st4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%1], #32 \n"  // store a b g r
      "b.gt        1b                            \n"
      : "+r"(src_raw),   // %0
        "+r"(dst_rgba),  // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5"  // Clobber List
  );
}

void RAWToRGB24Row_NEON(const uint8_t* src_raw, uint8_t* dst_rgb24, int width) {
  asm volatile(
      "1:          \n"
      "ld3         {v0.16b,v1.16b,v2.16b}, [%0], #48 \n"  // read 16 r g b
      "subs        %w2, %w2, #16                 \n"      // 16 per loop.
      "mov         v3.16b, v1.16b                \n"      // move g
      "prfm        pldl1keep, [%0, 448]          \n"
      "mov         v4.16b, v0.16b                \n"      // move r
      "st3         {v2.16b,v3.16b,v4.16b}, [%1], #48 \n"  // store 16 b g r
      "b.gt        1b                            \n"
      : "+r"(src_raw),    // %0
        "+r"(dst_rgb24),  // %1
        "+r"(width)       // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4"  // Clobber List
  );
}

#define RGB565TOARGB                                                      \
  /* Input: v0/v4.8h: RRRRRGGGGGGBBBBB */                                 \
  "shrn       v1.8b, v0.8h, #3               \n" /* G GGGGGGxx */         \
  "shrn2      v1.16b, v4.8h, #3              \n" /* G GGGGGGxx */         \
  "uzp2       v2.16b, v0.16b, v4.16b         \n" /* R RRRRRxxx */         \
  "uzp1       v0.16b, v0.16b, v4.16b         \n" /* B xxxBBBBB */         \
  "sri        v1.16b, v1.16b, #6             \n" /* G GGGGGGGG, fill 2 */ \
  "shl        v0.16b, v0.16b, #3             \n" /* B BBBBB000 */         \
  "sri        v2.16b, v2.16b, #5             \n" /* R RRRRRRRR, fill 3 */ \
  "sri        v0.16b, v0.16b, #5             \n" /* R BBBBBBBB, fill 3 */

void RGB565ToARGBRow_NEON(const uint8_t* src_rgb565,
                          uint8_t* dst_argb,
                          int width) {
  asm volatile(
      "movi        v3.16b, #255                  \n"  // Alpha
      "1:          \n"
      "ldp         q0, q4, [%0], #32             \n"  // load 16 RGB565 pixels
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop
      "prfm        pldl1keep, [%0, 448]          \n" RGB565TOARGB
      "st4         {v0.16b,v1.16b,v2.16b,v3.16b}, [%1] \n"  // store 16 ARGB
      "add         %1, %1, #64                   \n"
      "b.gt        1b                            \n"
      : "+r"(src_rgb565),  // %0
        "+r"(dst_argb),    // %1
        "+r"(width)        // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v6"  // Clobber List
  );
}

#define ARGB1555TOARGB                                   \
  /* Input: ARRRRRGGGGGBBBBB */                          \
  "shrn       v2.8b, v0.8h, #7        \n" /* RRRRRxxx */ \
  "uzp1       v29.16b, v0.16b, v4.16b \n" /* xxxBBBBB */ \
  "shrn       v1.8b, v0.8h, #2        \n" /* GGGGGxxx */ \
  "uzp2       v3.16b, v0.16b, v4.16b  \n" /* Axxxxxxx */ \
  "shrn2      v2.16b, v4.8h, #7       \n" /* RRRRRxxx */ \
  "shl        v0.16b, v29.16b, #3     \n" /* BBBBB000 */ \
  "shrn2      v1.16b, v4.8h, #2       \n" /* GGGGGxxx */ \
  "sshr       v3.16b, v3.16b, #7      \n" /* AAAAAAAA */ \
  "sri        v2.16b, v2.16b, #5      \n" /* RRRRRRRR */ \
  "sri        v1.16b, v1.16b, #5      \n" /* GGGGGGGG */ \
  "sri        v0.16b, v0.16b, #5      \n" /* BBBBBBBB */

// RGB555TOARGB is same as ARGB1555TOARGB but ignores alpha.
#define RGB555TOARGB                                         \
  /* Input: xRRRRRGGGGGBBBBB */                              \
  "uzp1       v29.16b, v0.16b, v3.16b     \n" /* xxxBBBBB */ \
  "shrn       v2.8b, v0.8h, #7            \n" /* RRRRRxxx */ \
  "shrn       v1.8b, v0.8h, #2            \n" /* GGGGGxxx */ \
  "shl        v0.16b, v29.16b, #3         \n" /* BBBBB000 */ \
  "shrn2      v2.16b, v3.8h, #7           \n" /* RRRRRxxx */ \
  "shrn2      v1.16b, v3.8h, #2           \n" /* GGGGGxxx */ \
                                                             \
  "sri        v0.16b, v0.16b, #5          \n" /* BBBBBBBB */ \
  "sri        v2.16b, v2.16b, #5          \n" /* RRRRRRRR */ \
  "sri        v1.16b, v1.16b, #5          \n" /* GGGGGGGG */

void ARGB1555ToARGBRow_NEON(const uint8_t* src_argb1555,
                            uint8_t* dst_argb,
                            int width) {
  asm volatile(
      "1:          \n"
      "ldp         q0, q4, [%0], #32             \n"  // load 16 ARGB1555 pixels
      "prfm        pldl1keep, [%0, 448]          \n"
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop
      ARGB1555TOARGB
      "st4         {v0.16b,v1.16b,v2.16b,v3.16b}, [%1] \n"  // store 16 ARGB
      "add         %1, %1, #64                   \n"
      "b.gt        1b                            \n"
      : "+r"(src_argb1555),  // %0
        "+r"(dst_argb),      // %1
        "+r"(width)          // %2
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v29"  // Clobber List
  );
}

#define ARGB4444TOARGB                                        \
  /* Input: v1.8h = AAAARRRR_GGGGBBBB */                      \
  "shl        v0.16b, v1.16b, #4  \n" /* RRRR0000_BBBB0000 */ \
  "sri        v1.16b, v1.16b, #4  \n" /* AAAAAAAA_GGGGGGGG */ \
  "sri        v0.16b, v0.16b, #4  \n" /* RRRRRRRR_BBBBBBBB */

#define ARGB4444TORGB                                    \
  /* Input: v0.8h = xxxxRRRRGGGGBBBB */                  \
  "uzp1       v1.16b, v0.16b, v3.16b  \n" /* GGGGBBBB */ \
  "shrn       v2.8b, v0.8h, #4        \n" /* RRRRxxxx */ \
  "shl        v0.16b, v1.16b, #4      \n" /* BBBB0000 */ \
  "shrn2      v2.16b, v3.8h, #4       \n" /* RRRRxxxx */ \
  "sri        v1.16b, v1.16b, #4      \n" /* GGGGGGGG */ \
  "sri        v2.16b, v2.16b, #4      \n" /* RRRRRRRR */ \
  "sri        v0.16b, v0.16b, #4      \n" /* BBBBBBBB */

void ARGB4444ToARGBRow_NEON(const uint8_t* src_argb4444,
                            uint8_t* dst_argb,
                            int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v1.16b}, [%0], #16           \n"  // load 8 ARGB4444 pixels.
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "prfm        pldl1keep, [%0, 448]          \n" ARGB4444TOARGB
      "st2         {v0.16b, v1.16b}, [%1], #32   \n"  // store 8 ARGB.
      "b.gt        1b                            \n"
      : "+r"(src_argb4444),  // %0
        "+r"(dst_argb),      // %1
        "+r"(width)          // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4"  // Clobber List
  );
}

static const int16_t kAR30Row_BoxShifts[] = {0, -6, 0, -6, 0, -6, 0, -6};

static const uint8_t kABGRToAR30Row_BoxIndices[] = {
    2, 2, 1, 1, 6, 6, 5, 5, 10, 10, 9,  9,  14, 14, 13, 13,
    0, 0, 3, 3, 4, 4, 7, 7, 8,  8,  11, 11, 12, 12, 15, 15};
static const uint8_t kARGBToAR30Row_BoxIndices[] = {
    0, 0, 1, 1, 4, 4, 5, 5, 8,  8,  9,  9,  12, 12, 13, 13,
    2, 2, 3, 3, 6, 6, 7, 7, 10, 10, 11, 11, 14, 14, 15, 15};

// ARGB or ABGR as input, reordering based on TBL indices parameter.
static void ABCDToAR30Row_NEON(const uint8_t* src_abcd,
                               uint8_t* dst_ar30,
                               int width,
                               const uint8_t* indices) {
  asm volatile(
      "movi        v2.4s, #0xf, msl 16           \n"  // 0xfffff
      "ldr         q3, [%[kAR30Row_BoxShifts]]   \n"
      "ldp         q4, q5, [%[indices]]          \n"
      "1:          \n"
      "ldp         q0, q20, [%[src]], #32        \n"
      "subs        %w[width], %w[width], #8      \n"
      "tbl         v1.16b, {v0.16b}, v5.16b      \n"
      "tbl         v21.16b, {v20.16b}, v5.16b    \n"
      "tbl         v0.16b, {v0.16b}, v4.16b      \n"
      "tbl         v20.16b, {v20.16b}, v4.16b    \n"
      "ushl        v0.8h, v0.8h, v3.8h           \n"
      "ushl        v20.8h, v20.8h, v3.8h         \n"
      "ushl        v1.8h, v1.8h, v3.8h           \n"
      "ushl        v21.8h, v21.8h, v3.8h         \n"
      "ushr        v0.4s, v0.4s, #6              \n"
      "ushr        v20.4s, v20.4s, #6            \n"
      "shl         v1.4s, v1.4s, #14             \n"
      "shl         v21.4s, v21.4s, #14           \n"
      "bif         v0.16b, v1.16b, v2.16b        \n"
      "bif         v20.16b, v21.16b, v2.16b      \n"
      "stp         q0, q20, [%[dst]], #32        \n"
      "b.gt        1b                            \n"
      : [src] "+r"(src_abcd),                          // %[src]
        [dst] "+r"(dst_ar30),                          // %[dst]
        [width] "+r"(width)                            // %[width]
      : [kAR30Row_BoxShifts] "r"(kAR30Row_BoxShifts),  // %[kAR30Row_BoxShifts]
        [indices] "r"(indices)                         // %[indices]
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v20", "v21");
}

void ABGRToAR30Row_NEON(const uint8_t* src_abgr, uint8_t* dst_ar30, int width) {
  ABCDToAR30Row_NEON(src_abgr, dst_ar30, width, kABGRToAR30Row_BoxIndices);
}

void ARGBToAR30Row_NEON(const uint8_t* src_argb, uint8_t* dst_ar30, int width) {
  ABCDToAR30Row_NEON(src_argb, dst_ar30, width, kARGBToAR30Row_BoxIndices);
}

void ARGBToRGB24Row_NEON(const uint8_t* src_argb,
                         uint8_t* dst_rgb24,
                         int width) {
  asm volatile(
      "1:          \n"
      "ld4         {v0.16b,v1.16b,v2.16b,v3.16b}, [%0], #64 \n"  // load 16 ARGB
      "subs        %w2, %w2, #16                 \n"  // 16 pixels per loop.
      "prfm        pldl1keep, [%0, 448]          \n"
      "st3         {v0.16b,v1.16b,v2.16b}, [%1], #48 \n"  // store 8 RGB24
      "b.gt        1b                            \n"
      : "+r"(src_argb),   // %0
        "+r"(dst_rgb24),  // %1
        "+r"(width)       // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3"  // Clobber List
  );
}

void ARGBToRAWRow_NEON(const uint8_t* src_argb, uint8_t* dst_raw, int width) {
  asm volatile(
      "1:          \n"
      "ld4         {v1.8b,v2.8b,v3.8b,v4.8b}, [%0], #32 \n"  // load b g r a
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "mov         v4.8b, v2.8b                  \n"  // mov g
      "prfm        pldl1keep, [%0, 448]          \n"
      "mov         v5.8b, v1.8b                  \n"   // mov b
      "st3         {v3.8b,v4.8b,v5.8b}, [%1], #24 \n"  // store r g b
      "b.gt        1b                            \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_raw),   // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v1", "v2", "v3", "v4", "v5"  // Clobber List
  );
}

void YUY2ToYRow_NEON(const uint8_t* src_yuy2, uint8_t* dst_y, int width) {
  asm volatile(
      "1:          \n"
      "ld2         {v0.16b,v1.16b}, [%0], #32    \n"  // load 16 pixels of YUY2.
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop.
      "prfm        pldl1keep, [%0, 448]          \n"
      "st1         {v0.16b}, [%1], #16           \n"  // store 16 pixels of Y.
      "b.gt        1b                            \n"
      : "+r"(src_yuy2),  // %0
        "+r"(dst_y),     // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v0", "v1"  // Clobber List
  );
}

void UYVYToYRow_NEON(const uint8_t* src_uyvy, uint8_t* dst_y, int width) {
  asm volatile(
      "1:          \n"
      "ld2         {v0.16b,v1.16b}, [%0], #32    \n"  // load 16 pixels of UYVY.
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop.
      "prfm        pldl1keep, [%0, 448]          \n"
      "st1         {v1.16b}, [%1], #16           \n"  // store 16 pixels of Y.
      "b.gt        1b                            \n"
      : "+r"(src_uyvy),  // %0
        "+r"(dst_y),     // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v0", "v1"  // Clobber List
  );
}

void YUY2ToUV422Row_NEON(const uint8_t* src_yuy2,
                         uint8_t* dst_u,
                         uint8_t* dst_v,
                         int width) {
  asm volatile(
      "1:          \n"
      "ld4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0], #32 \n"  // load 16 YUY2
      "subs        %w3, %w3, #16                 \n"  // 16 pixels = 8 UVs.
      "prfm        pldl1keep, [%0, 448]          \n"
      "st1         {v1.8b}, [%1], #8             \n"  // store 8 U.
      "st1         {v3.8b}, [%2], #8             \n"  // store 8 V.
      "b.gt        1b                            \n"
      : "+r"(src_yuy2),  // %0
        "+r"(dst_u),     // %1
        "+r"(dst_v),     // %2
        "+r"(width)      // %3
      :
      : "cc", "memory", "v0", "v1", "v2", "v3"  // Clobber List
  );
}

void UYVYToUV422Row_NEON(const uint8_t* src_uyvy,
                         uint8_t* dst_u,
                         uint8_t* dst_v,
                         int width) {
  asm volatile(
      "1:          \n"
      "ld4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0], #32 \n"  // load 16 UYVY
      "subs        %w3, %w3, #16                 \n"  // 16 pixels = 8 UVs.
      "prfm        pldl1keep, [%0, 448]          \n"
      "st1         {v0.8b}, [%1], #8             \n"  // store 8 U.
      "st1         {v2.8b}, [%2], #8             \n"  // store 8 V.
      "b.gt        1b                            \n"
      : "+r"(src_uyvy),  // %0
        "+r"(dst_u),     // %1
        "+r"(dst_v),     // %2
        "+r"(width)      // %3
      :
      : "cc", "memory", "v0", "v1", "v2", "v3"  // Clobber List
  );
}

void YUY2ToUVRow_NEON(const uint8_t* src_yuy2,
                      int stride_yuy2,
                      uint8_t* dst_u,
                      uint8_t* dst_v,
                      int width) {
  const uint8_t* src_yuy2b = src_yuy2 + stride_yuy2;
  asm volatile(
      "1:          \n"
      "ld4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0], #32 \n"  // load 16 pixels
      "subs        %w4, %w4, #16                 \n"  // 16 pixels = 8 UVs.
      "ld4         {v4.8b,v5.8b,v6.8b,v7.8b}, [%1], #32 \n"  // load next row
      "urhadd      v1.8b, v1.8b, v5.8b           \n"  // average rows of U
      "prfm        pldl1keep, [%0, 448]          \n"
      "urhadd      v3.8b, v3.8b, v7.8b           \n"  // average rows of V
      "st1         {v1.8b}, [%2], #8             \n"  // store 8 U.
      "st1         {v3.8b}, [%3], #8             \n"  // store 8 V.
      "b.gt        1b                            \n"
      : "+r"(src_yuy2),   // %0
        "+r"(src_yuy2b),  // %1
        "+r"(dst_u),      // %2
        "+r"(dst_v),      // %3
        "+r"(width)       // %4
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6",
        "v7"  // Clobber List
  );
}

void UYVYToUVRow_NEON(const uint8_t* src_uyvy,
                      int stride_uyvy,
                      uint8_t* dst_u,
                      uint8_t* dst_v,
                      int width) {
  const uint8_t* src_uyvyb = src_uyvy + stride_uyvy;
  asm volatile(
      "1:          \n"
      "ld4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0], #32 \n"  // load 16 pixels
      "subs        %w4, %w4, #16                 \n"  // 16 pixels = 8 UVs.
      "ld4         {v4.8b,v5.8b,v6.8b,v7.8b}, [%1], #32 \n"  // load next row
      "urhadd      v0.8b, v0.8b, v4.8b           \n"  // average rows of U
      "prfm        pldl1keep, [%0, 448]          \n"
      "urhadd      v2.8b, v2.8b, v6.8b           \n"  // average rows of V
      "st1         {v0.8b}, [%2], #8             \n"  // store 8 U.
      "st1         {v2.8b}, [%3], #8             \n"  // store 8 V.
      "b.gt        1b                            \n"
      : "+r"(src_uyvy),   // %0
        "+r"(src_uyvyb),  // %1
        "+r"(dst_u),      // %2
        "+r"(dst_v),      // %3
        "+r"(width)       // %4
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6",
        "v7"  // Clobber List
  );
}

void YUY2ToNVUVRow_NEON(const uint8_t* src_yuy2,
                        int stride_yuy2,
                        uint8_t* dst_uv,
                        int width) {
  const uint8_t* src_yuy2b = src_yuy2 + stride_yuy2;
  asm volatile(
      "1:          \n"
      "ld2         {v0.16b,v1.16b}, [%0], #32    \n"  // load 16 pixels
      "subs        %w3, %w3, #16                 \n"  // 16 pixels = 8 UVs.
      "ld2         {v2.16b,v3.16b}, [%1], #32    \n"  // load next row
      "urhadd      v4.16b, v1.16b, v3.16b        \n"  // average rows of UV
      "prfm        pldl1keep, [%0, 448]          \n"
      "st1         {v4.16b}, [%2], #16           \n"  // store 8 UV.
      "b.gt        1b                            \n"
      : "+r"(src_yuy2),   // %0
        "+r"(src_yuy2b),  // %1
        "+r"(dst_uv),     // %2
        "+r"(width)       // %3
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4"  // Clobber List
  );
}

void AR64ShuffleRow_NEON(const uint8_t* src_ar64,
                         uint8_t* dst_ar64,
                         const uint8_t* shuffler,
                         int width) {
  asm volatile(
      "ld1         {v4.16b}, [%3]                \n"  // shuffler
      "subs        %w2, %w2, #4                  \n"
      "b.lt        2f                            \n"

      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 4 pixels.
      "subs        %w2, %w2, #4                  \n"  // 4 processed per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "tbl         v2.16b, {v0.16b}, v4.16b      \n"
      "tbl         v3.16b, {v1.16b}, v4.16b      \n"
      "stp         q2, q3, [%1], #32             \n"  // store 4.
      "b.ge        1b                            \n"

      "2:          \n"
      "adds        %w2, %w2, #4                  \n"
      "b.le        99f                           \n"
      "ldr         q0, [%0], #16                 \n"  // load 2 pixels.
      "tbl         v2.16b, {v0.16b}, v4.16b      \n"
      "str         q2, [%1], #16                 \n"  // store 2.

      "99:         \n"
      : "+r"(src_ar64),                               // %0
        "+r"(dst_ar64),                               // %1
        "+r"(width)                                   // %2
      : "r"(shuffler)                                 // %3
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4"  // Clobber List
  );
}

// For BGRAToARGB, ABGRToARGB, RGBAToARGB, and ARGBToRGBA.
void ARGBShuffleRow_NEON(const uint8_t* src_argb,
                         uint8_t* dst_argb,
                         const uint8_t* shuffler,
                         int width) {
  asm volatile(
      "ld1         {v4.16b}, [%3]                \n"  // shuffler
      "subs        %w2, %w2, #8                  \n"
      "b.lt        2f                            \n"

      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 8 pixels.
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "tbl         v2.16b, {v0.16b}, v4.16b      \n"
      "tbl         v3.16b, {v1.16b}, v4.16b      \n"
      "stp         q2, q3, [%1], #32             \n"  // store 8.
      "b.ge        1b                            \n"

      "2:          \n"
      "adds        %w2, %w2, #8                  \n"
      "b.le        99f                           \n"
      "ldr         q0, [%0], #16                 \n"  // load 4 pixels.
      "tbl         v2.16b, {v0.16b}, v4.16b      \n"
      "str         q2, [%1], #16                 \n"  // store 4.

      "99:         \n"
      : "+r"(src_argb),                               // %0
        "+r"(dst_argb),                               // %1
        "+r"(width)                                   // %2
      : "r"(shuffler)                                 // %3
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4"  // Clobber List
  );
}

void I422ToYUY2Row_NEON(const uint8_t* src_y,
                        const uint8_t* src_u,
                        const uint8_t* src_v,
                        uint8_t* dst_yuy2,
                        int width) {
  asm volatile(
      "1:          \n"
      "ld2         {v0.8b, v1.8b}, [%0], #16     \n"  // load 16 Ys
      "subs        %w4, %w4, #16                 \n"  // 16 pixels
      "mov         v2.8b, v1.8b                  \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "ld1         {v1.8b}, [%1], #8             \n"         // load 8 Us
      "ld1         {v3.8b}, [%2], #8             \n"         // load 8 Vs
      "st4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%3], #32 \n"  // Store 16 pixels.
      "b.gt        1b                            \n"
      : "+r"(src_y),     // %0
        "+r"(src_u),     // %1
        "+r"(src_v),     // %2
        "+r"(dst_yuy2),  // %3
        "+r"(width)      // %4
      :
      : "cc", "memory", "v0", "v1", "v2", "v3");
}

void I422ToUYVYRow_NEON(const uint8_t* src_y,
                        const uint8_t* src_u,
                        const uint8_t* src_v,
                        uint8_t* dst_uyvy,
                        int width) {
  asm volatile(
      "1:          \n"
      "ld2         {v1.8b,v2.8b}, [%0], #16      \n"  // load 16 Ys
      "subs        %w4, %w4, #16                 \n"  // 16 pixels
      "mov         v3.8b, v2.8b                  \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "ld1         {v0.8b}, [%1], #8             \n"         // load 8 Us
      "ld1         {v2.8b}, [%2], #8             \n"         // load 8 Vs
      "st4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%3], #32 \n"  // Store 16 pixels.
      "b.gt        1b                            \n"
      : "+r"(src_y),     // %0
        "+r"(src_u),     // %1
        "+r"(src_v),     // %2
        "+r"(dst_uyvy),  // %3
        "+r"(width)      // %4
      :
      : "cc", "memory", "v0", "v1", "v2", "v3");
}

void ARGBToRGB565Row_NEON(const uint8_t* src_argb,
                          uint8_t* dst_rgb565,
                          int width) {
  asm volatile(
      "1:          \n"
      "ld4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%0], #32 \n"  // load 8
                                                                 // pixels
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "prfm        pldl1keep, [%0, 448]          \n" ARGBTORGB565
      "st1         {v18.16b}, [%1], #16          \n"  // store 8 pixels RGB565.
      "b.gt        1b                            \n"
      : "+r"(src_argb),    // %0
        "+r"(dst_rgb565),  // %1
        "+r"(width)        // %2
      :
      : "cc", "memory", "v16", "v17", "v18", "v19");
}

void ARGBToRGB565DitherRow_NEON(const uint8_t* src_argb,
                                uint8_t* dst_rgb,
                                uint32_t dither4,
                                int width) {
  asm volatile(
      "dup         v1.4s, %w3                    \n"  // dither4
      "1:          \n"
      "ld4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%0], #32 \n"  // load 8 ARGB
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "uqadd       v16.8b, v16.8b, v1.8b         \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uqadd       v17.8b, v17.8b, v1.8b         \n"
      "uqadd       v18.8b, v18.8b, v1.8b         \n" ARGBTORGB565
      "st1         {v18.16b}, [%1], #16          \n"  // store 8 pixels RGB565.
      "b.gt        1b                            \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_rgb),   // %1
        "+r"(width)      // %2
      : "r"(dither4)     // %3
      : "cc", "memory", "v1", "v16", "v17", "v18", "v19");
}

void ARGBToARGB1555Row_NEON(const uint8_t* src_argb,
                            uint8_t* dst_argb1555,
                            int width) {
  asm volatile(
      "1:          \n"
      "ld2         {v16.8h,v17.8h}, [%0], #32    \n"  // load 8 pixels
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "prfm        pldl1keep, [%0, 448]          \n" ARGBTOARGB1555
      "st1         {v17.16b}, [%1], #16          \n"  // store 8 pixels
      "b.gt        1b                            \n"
      : "+r"(src_argb),      // %0
        "+r"(dst_argb1555),  // %1
        "+r"(width)          // %2
      :
      : "cc", "memory", "v1", "v2", "v16", "v17");
}

void ARGBToARGB4444Row_NEON(const uint8_t* src_argb,
                            uint8_t* dst_argb4444,
                            int width) {
  asm volatile(
      "1:          \n"
      "ld2         {v16.16b, v17.16b}, [%0], #32 \n"  // load 8 pixels
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "sri         v17.16b, v16.16b, #4          \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "st1         {v17.16b}, [%1], #16          \n"  // store 8 pixels
      "b.gt        1b                            \n"
      : "+r"(src_argb),      // %0
        "+r"(dst_argb4444),  // %1
        "+r"(width)          // %2
      :
      : "cc", "memory", "v16", "v17");
}

#if defined(LIBYUV_USE_ST2)
void ARGBToAR64Row_NEON(const uint8_t* src_argb,
                        uint16_t* dst_ar64,
                        int width) {
  asm volatile(
      "1:          \n"
      "ldp         q0, q2, [%0], #32             \n"  // load 8 pixels
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "mov         v1.16b, v0.16b                \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "mov         v3.16b, v2.16b                \n"
      "st2         {v0.16b, v1.16b}, [%1], #32   \n"  // store 4 pixels
      "st2         {v2.16b, v3.16b}, [%1], #32   \n"  // store 4 pixels
      "b.gt        1b                            \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_ar64),  // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3");
}

static const uvec8 kShuffleARGBToABGR = {2,  1, 0, 3,  6,  5,  4,  7,
                                         10, 9, 8, 11, 14, 13, 12, 15};

void ARGBToAB64Row_NEON(const uint8_t* src_argb,
                        uint16_t* dst_ab64,
                        int width) {
  asm volatile(
      "ldr         q4, [%3]                      \n"  // shuffler
      "1:          \n"
      "ldp         q0, q2, [%0], #32             \n"  // load 8 pixels
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "tbl         v0.16b, {v0.16b}, v4.16b      \n"
      "tbl         v2.16b, {v2.16b}, v4.16b      \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "mov         v1.16b, v0.16b                \n"
      "mov         v3.16b, v2.16b                \n"
      "st2         {v0.16b, v1.16b}, [%1], #32   \n"  // store 4 pixels
      "st2         {v2.16b, v3.16b}, [%1], #32   \n"  // store 4 pixels
      "b.gt        1b                            \n"
      : "+r"(src_argb),           // %0
        "+r"(dst_ab64),           // %1
        "+r"(width)               // %2
      : "r"(&kShuffleARGBToABGR)  // %3
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4");
}
#else
void ARGBToAR64Row_NEON(const uint8_t* src_argb,
                        uint16_t* dst_ar64,
                        int width) {
  asm volatile(
      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 8 ARGB pixels
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "zip1        v2.16b, v0.16b, v0.16b        \n"
      "zip2        v3.16b, v0.16b, v0.16b        \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "zip1        v4.16b, v1.16b, v1.16b        \n"
      "zip2        v5.16b, v1.16b, v1.16b        \n"
      "st1         {v2.8h, v3.8h, v4.8h, v5.8h}, [%1], #64 \n"  // 8 AR64
      "b.gt        1b                            \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_ar64),  // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5");
}

static const uvec8 kShuffleARGBToAB64[2] = {
    {2, 2, 1, 1, 0, 0, 3, 3, 6, 6, 5, 5, 4, 4, 7, 7},
    {10, 10, 9, 9, 8, 8, 11, 11, 14, 14, 13, 13, 12, 12, 15, 15}};

void ARGBToAB64Row_NEON(const uint8_t* src_argb,
                        uint16_t* dst_ab64,
                        int width) {
  asm volatile(
      "ldp         q6, q7, [%3]                  \n"  // 2 shufflers
      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 8 pixels
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "tbl         v2.16b, {v0.16b}, v6.16b      \n"  // ARGB to AB64
      "tbl         v3.16b, {v0.16b}, v7.16b      \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "tbl         v4.16b, {v1.16b}, v6.16b      \n"
      "tbl         v5.16b, {v1.16b}, v7.16b      \n"
      "st1         {v2.8h, v3.8h, v4.8h, v5.8h}, [%1], #64 \n"  // 8 AR64
      "b.gt        1b                            \n"
      : "+r"(src_argb),              // %0
        "+r"(dst_ab64),              // %1
        "+r"(width)                  // %2
      : "r"(&kShuffleARGBToAB64[0])  // %3
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}
#endif  // LIBYUV_USE_ST2

static const uvec8 kShuffleAR64ToARGB = {1,  3,  5,  7,  9,  11, 13, 15,
                                         17, 19, 21, 23, 25, 27, 29, 31};

void AR64ToARGBRow_NEON(const uint16_t* src_ar64,
                        uint8_t* dst_argb,
                        int width) {
  asm volatile(
      "ldr         q4, [%3]                      \n"  // shuffler
      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 4 pixels
      "ldp         q2, q3, [%0], #32             \n"  // load 4 pixels
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "tbl         v0.16b, {v0.16b, v1.16b}, v4.16b \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "tbl         v2.16b, {v2.16b, v3.16b}, v4.16b \n"
      "stp         q0, q2, [%1], #32             \n"  // store 8 pixels
      "b.gt        1b                            \n"
      : "+r"(src_ar64),           // %0
        "+r"(dst_argb),           // %1
        "+r"(width)               // %2
      : "r"(&kShuffleAR64ToARGB)  // %3
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4");
}

static const uvec8 kShuffleAB64ToARGB = {5,  3,  1,  7,  13, 11, 9,  15,
                                         21, 19, 17, 23, 29, 27, 25, 31};

void AB64ToARGBRow_NEON(const uint16_t* src_ab64,
                        uint8_t* dst_argb,
                        int width) {
  asm volatile(
      "ldr         q4, [%3]                      \n"  // shuffler
      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 4 pixels
      "ldp         q2, q3, [%0], #32             \n"  // load 4 pixels
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "tbl         v0.16b, {v0.16b, v1.16b}, v4.16b \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "tbl         v2.16b, {v2.16b, v3.16b}, v4.16b \n"
      "stp         q0, q2, [%1], #32             \n"  // store 8 pixels
      "b.gt        1b                            \n"
      : "+r"(src_ab64),           // %0
        "+r"(dst_argb),           // %1
        "+r"(width)               // %2
      : "r"(&kShuffleAB64ToARGB)  // %3
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4");
}

void ARGBExtractAlphaRow_NEON(const uint8_t* src_argb,
                              uint8_t* dst_a,
                              int width) {
  asm volatile(
      "1:          \n"
      "ldp         q0, q1, [%0]                  \n"  // load 8 ARGB pixels
      "ldp         q2, q3, [%0, #32]             \n"  // load next 8 ARGB pixels
      "add         %0, %0, #64                   \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uzp2        v0.8h, v0.8h, v1.8h           \n"
      "uzp2        v2.8h, v2.8h, v3.8h           \n"
      "uzp2        v0.16b, v0.16b, v2.16b        \n"
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop
      "str         q0, [%1], #16                 \n"  // store 16 A's.
      "b.gt        1b                            \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_a),     // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3"  // Clobber List
  );
}

void ARGBCopyYToAlphaRow_NEON(const uint8_t* src, uint8_t* dst, int width) {
  asm volatile(
      "1:          \n"
      "ldr         q4, [%0], #16                 \n"
      "ldp         q0, q1, [%1]                  \n"
      "ldp         q2, q3, [%1, #32]             \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "zip1        v6.16b, v4.16b, v4.16b        \n"
      "zip2        v7.16b, v4.16b, v4.16b        \n"
      "zip1        v4.8h, v6.8h, v6.8h           \n"
      "zip2        v5.8h, v6.8h, v6.8h           \n"
      "zip1        v6.8h, v7.8h, v7.8h           \n"
      "zip2        v7.8h, v7.8h, v7.8h           \n"
      "sli         v0.4s, v4.4s, #24             \n"
      "sli         v1.4s, v5.4s, #24             \n"
      "sli         v2.4s, v6.4s, #24             \n"
      "sli         v3.4s, v7.4s, #24             \n"
      "stp         q0, q1, [%1]                  \n"
      "stp         q2, q3, [%1, #32]             \n"
      "add         %1, %1, #64                   \n"
      "subs        %w2, %w2, #16                 \n"
      "b.gt        1b                            \n"
      : "+r"(src),   // %0
        "+r"(dst),   // %1
        "+r"(width)  // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}

// Coefficients expressed as negatives to allow 128
struct RgbUVConstants {
  int8_t kRGBToU[4];
  int8_t kRGBToV[4];
};

// 8x1 pixels.
void ARGBToUV444MatrixRow_NEON(const uint8_t* src_argb,
                               uint8_t* dst_u,
                               uint8_t* dst_v,
                               int width,
                               const struct ArgbConstants* c) {
  asm volatile(
      "ldr         q16, [%[c], #16]               \n"  // kRGBToU
      "ldr         q17, [%[c], #32]               \n"  // kRGBToV
      "ldr         s0, [%[c], #64]                \n"  // kAddUV
      "sxtl        v16.8h, v16.8b                 \n"  // sign extend U coeffs
                                                       // to 16-bit
      "sxtl        v17.8h, v17.8b                 \n"  // sign extend V coeffs
                                                       // to 16-bit
      "dup         v20.8h, v16.h[0]               \n"  // U0
      "dup         v21.8h, v16.h[1]               \n"  // U1
      "dup         v22.8h, v16.h[2]               \n"  // U2
      "dup         v23.8h, v16.h[3]               \n"  // U3
      "dup         v24.8h, v17.h[0]               \n"  // V0
      "dup         v26.8h, v17.h[1]               \n"  // V1
      "dup         v27.8h, v17.h[2]               \n"  // V2
      "dup         v28.8h, v17.h[3]               \n"  // V3
      "dup         v25.8h, v0.h[0]                \n"  // kAddUV
      "1:          \n"
      "ld4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0], #32 \n"  // load 8 ARGB
      "subs        %w3, %w3, #8                  \n"  // 8 processed per loop.

      "uxtl        v4.8h, v0.8b                  \n"
      "uxtl        v5.8h, v1.8b                  \n"
      "uxtl        v6.8h, v2.8b                  \n"
      "uxtl        v7.8h, v3.8b                  \n"

      // U = B*U0 + G*U1 + R*U2 + A*U3
      "mul         v18.8h, v4.8h, v20.8h         \n"
      "mla         v18.8h, v5.8h, v21.8h         \n"
      "mla         v18.8h, v6.8h, v22.8h         \n"
      "mla         v18.8h, v7.8h, v23.8h         \n"

      // V = B*V0 + G*V1 + R*V2 + A*V3
      "mul         v19.8h, v4.8h, v24.8h         \n"
      "mla         v19.8h, v5.8h, v26.8h         \n"
      "mla         v19.8h, v6.8h, v27.8h         \n"
      "mla         v19.8h, v7.8h, v28.8h         \n"

      "subhn       v0.8b, v25.8h, v18.8h         \n"
      "subhn       v1.8b, v25.8h, v19.8h         \n"

      "st1         {v0.8b}, [%1], #8             \n"
      "st1         {v1.8b}, [%2], #8             \n"
      "b.gt        1b                            \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_u),     // %1
        "+r"(dst_v),     // %2
        "+r"(width)      // %3
      : [c] "r"(c)       // %4
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16",
        "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26",
        "v27", "v28");
}

// 8x1 pixels.
void RGBToUV444MatrixRow_NEON(const uint8_t* src_rgb,
                              uint8_t* dst_u,
                              uint8_t* dst_v,
                              int width,
                              const struct ArgbConstants* c) {
  asm volatile(
      "ldr         q16, [%[c], #16]               \n"  // kRGBToU
      "ldr         q17, [%[c], #32]               \n"  // kRGBToV
      "ldr         s0, [%[c], #64]                \n"  // kAddUV
      "sxtl        v16.8h, v16.8b                 \n"  // sign extend U coeffs
                                                       // to 16-bit
      "sxtl        v17.8h, v17.8b                 \n"  // sign extend V coeffs
                                                       // to 16-bit
      "dup         v20.8h, v16.h[0]               \n"  // U0
      "dup         v21.8h, v16.h[1]               \n"  // U1
      "dup         v22.8h, v16.h[2]               \n"  // U2
      "dup         v24.8h, v17.h[0]               \n"  // V0
      "dup         v26.8h, v17.h[1]               \n"  // V1
      "dup         v27.8h, v17.h[2]               \n"  // V2
      "dup         v25.8h, v0.h[0]                \n"  // kAddUV
      "1:          \n"
      "ld3         {v0.8b,v1.8b,v2.8b}, [%0], #24 \n"  // load 8 RGB
      "subs        %w3, %w3, #8                  \n"   // 8 processed per loop.

      "uxtl        v4.8h, v0.8b                  \n"  // B
      "uxtl        v5.8h, v1.8b                  \n"  // G
      "uxtl        v6.8h, v2.8b                  \n"  // R

      // U = B*U0 + G*U1 + R*U2
      "mul         v18.8h, v4.8h, v20.8h         \n"
      "mla         v18.8h, v5.8h, v21.8h         \n"
      "mla         v18.8h, v6.8h, v22.8h         \n"

      // V = B*V0 + G*V1 + R*V2
      "mul         v19.8h, v4.8h, v24.8h         \n"
      "mla         v19.8h, v5.8h, v26.8h         \n"
      "mla         v19.8h, v6.8h, v27.8h         \n"

      "subhn       v0.8b, v25.8h, v18.8h         \n"
      "subhn       v1.8b, v25.8h, v19.8h         \n"

      "st1         {v0.8b}, [%1], #8             \n"
      "st1         {v1.8b}, [%2], #8             \n"
      "b.gt        1b                            \n"
      : "+r"(src_rgb),  // %0
        "+r"(dst_u),    // %1
        "+r"(dst_v),    // %2
        "+r"(width)     // %3
      : [c] "r"(c)      // %4
      : "cc", "memory", "v0", "v1", "v2", "v4", "v5", "v6", "v16", "v17", "v18",
        "v19", "v20", "v21", "v22", "v24", "v25", "v26", "v27");
}

void ARGBToUV444MatrixRow_NEON_I8MM(const uint8_t* src_argb,
                                    uint8_t* dst_u,
                                    uint8_t* dst_v,
                                    int width,
                                    const struct ArgbConstants* c) {
  asm volatile(
      "ldr         q16, [%[c], #16]              \n"  // kRGBToU
      "ldr         q17, [%[c], #32]              \n"  // kRGBToV
      "ldr         s0, [%[c], #64]               \n"  // kAddUV
      "dup         v29.8h, v0.h[0]               \n"  // 128.0
      "1:          \n"
      "ldp         q0, q1, [%[src]], #32         \n"
      "subs        %w[width], %w[width], #8      \n"  // 8 processed per loop.
      "movi        v2.4s, #0                     \n"
      "movi        v3.4s, #0                     \n"
      "movi        v4.4s, #0                     \n"
      "movi        v5.4s, #0                     \n"
      "usdot       v2.4s, v0.16b, v16.16b        \n"
      "usdot       v3.4s, v1.16b, v16.16b        \n"
      "usdot       v4.4s, v0.16b, v17.16b        \n"
      "usdot       v5.4s, v1.16b, v17.16b        \n"
      "prfm        pldl1keep, [%[src], 448]      \n"
      "uzp1        v0.8h, v2.8h, v3.8h           \n"
      "uzp1        v1.8h, v4.8h, v5.8h           \n"
      "subhn       v0.8b, v29.8h, v0.8h          \n"  // -signed -> unsigned
      "subhn       v1.8b, v29.8h, v1.8h          \n"
      "str         d0, [%[dst_u]], #8            \n"  // store 8 pixels U.
      "str         d1, [%[dst_v]], #8            \n"  // store 8 pixels V.
      "b.gt        1b                            \n"
      : [src] "+r"(src_argb),  // %[src]
        [dst_u] "+r"(dst_u),   // %[dst_u]
        [dst_v] "+r"(dst_v),   // %[dst_v]
        [width] "+r"(width)    // %[width]
      : [c] "r"(c)             // %[c]
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v16", "v17",
        "v29");
}

// RGB to BT601 coefficients
// UB   0.875 coefficient = 112
// UG -0.5781 coefficient = -74
// UR -0.2969 coefficient = -38
// VB -0.1406 coefficient = -18
// VG -0.7344 coefficient = -94
// VR   0.875 coefficient = 112
#define RGBTOUV_SETUP_REG                                                  \
  "movi       v20.8h, #112          \n" /* UB/VR coefficient  (0.875)   */ \
  "movi       v21.8h, #74           \n" /* UG coefficient    (-0.5781)  */ \
  "movi       v22.8h, #38           \n" /* UR coefficient    (-0.2969)  */ \
  "movi       v23.8h, #18           \n" /* VB coefficient    (-0.1406)  */ \
  "movi       v24.8h, #94           \n" /* VG coefficient    (-0.7344)  */ \
  "movi       v25.8h, #0x80, lsl #8 \n" /* 128.0 (0x8000 in 16-bit) */

// 16x2 pixels -> 8x1.  width is number of argb pixels. e.g. 16.
// clang-format off
#define RGBTOUV(QB, QG, QR)                                                 \
  "mul        v3.8h, " #QB ",v20.8h          \n" /* B                    */ \
  "mul        v4.8h, " #QR ",v20.8h          \n" /* R                    */ \
  "mls        v3.8h, " #QG ",v21.8h          \n" /* G                    */ \
  "mls        v4.8h, " #QG ",v24.8h          \n" /* G                    */ \
  "mls        v3.8h, " #QR ",v22.8h          \n" /* R                    */ \
  "mls        v4.8h, " #QB ",v23.8h          \n" /* B                    */ \
  "addhn      v0.8b, v3.8h, v25.8h           \n" /* +128 -> unsigned     */ \
  "addhn      v1.8b, v4.8h, v25.8h           \n" /* +128 -> unsigned     */
// clang-format on

// TODO(fbarchard): Consider vhadd vertical, then vpaddl horizontal, avoid shr.
// TODO(fbarchard): consider ptrdiff_t for all strides.

void ARGBToUVMatrixRow_NEON(const uint8_t* src_argb,
                            int src_stride_argb,
                            uint8_t* dst_u,
                            uint8_t* dst_v,
                            int width,
                            const struct ArgbConstants* c) {
  const uint8_t* src_argb_1 = src_argb + src_stride_argb;
  asm volatile(
      "ldr         q16, [%[c], #16]               \n"  // kRGBToU
      "ldr         q17, [%[c], #32]               \n"  // kRGBToV
      "ldr         h0, [%[c], #64]                \n"  // kAddUV
      "sxtl        v16.8h, v16.8b                 \n"  // sign extend U coeffs
                                                       // to 16-bit
      "sxtl        v17.8h, v17.8b                 \n"  // sign extend V coeffs
                                                       // to 16-bit
      "dup         v20.8h, v16.h[0]               \n"  // U0
      "dup         v21.8h, v16.h[1]               \n"  // U1
      "dup         v22.8h, v16.h[2]               \n"  // U2
      "dup         v23.8h, v16.h[3]               \n"  // U3
      "dup         v24.8h, v17.h[0]               \n"  // V0
      "dup         v26.8h, v17.h[1]               \n"  // V1
      "dup         v27.8h, v17.h[2]               \n"  // V2
      "dup         v28.8h, v17.h[3]               \n"  // V3
      "dup         v25.8h, v0.h[0]                \n"  // kAddUV

      "1:          \n"
      "ld4         {v0.16b,v1.16b,v2.16b,v3.16b}, [%0], #64 \n"  // load 16
                                                                 // pixels.
      "subs        %w4, %w4, #16                 \n"  // 16 processed per loop.
      "uaddlp      v0.8h, v0.16b                 \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%0, 448]          \n"
      "uaddlp      v1.8h, v1.16b                 \n"  // G 16 bytes -> 8 shorts.
      "uaddlp      v2.8h, v2.16b                 \n"  // R 16 bytes -> 8 shorts.
      "uaddlp      v18.8h, v3.16b                \n"  // A 16 bytes -> 8 shorts.

      "ld4         {v4.16b,v5.16b,v6.16b,v7.16b}, [%1], #64 \n"  // load 16
                                                                 // more.
      "uadalp      v0.8h, v4.16b                 \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%1, 448]          \n"
      "uadalp      v1.8h, v5.16b                 \n"  // G 16 bytes -> 8 shorts.
      "uadalp      v2.8h, v6.16b                 \n"  // R 16 bytes -> 8 shorts.
      "uadalp      v18.8h, v7.16b                \n"  // A 16 bytes -> 8 shorts.

      "urshr       v0.8h, v0.8h, #2              \n"  // average of 4
      "urshr       v1.8h, v1.8h, #2              \n"
      "urshr       v2.8h, v2.8h, #2              \n"
      "urshr       v18.8h, v18.8h, #2             \n"

      // U = B*U0 + G*U1 + R*U2 + A*U3
      "mul         v3.8h, v0.8h, v20.8h          \n"
      "mla         v3.8h, v1.8h, v21.8h          \n"
      "mla         v3.8h, v2.8h, v22.8h          \n"
      "mla         v3.8h, v18.8h, v23.8h         \n"

      // V = B*V0 + G*V1 + R*V2 + A*V3
      "mul         v4.8h, v0.8h, v24.8h          \n"
      "mla         v4.8h, v1.8h, v26.8h          \n"
      "mla         v4.8h, v2.8h, v27.8h          \n"
      "mla         v4.8h, v18.8h, v28.8h         \n"

      // U = (128.0 - U) >> 8, V = (128.0 - V) >> 8
      "subhn       v0.8b, v25.8h, v3.8h           \n"
      "subhn       v1.8b, v25.8h, v4.8h           \n"

      "st1         {v0.8b}, [%2], #8             \n"  // store 8 pixels U.
      "st1         {v1.8b}, [%3], #8             \n"  // store 8 pixels V.
      "b.gt        1b                            \n"
      : "+r"(src_argb),    // %0
        "+r"(src_argb_1),  // %1
        "+r"(dst_u),       // %2
        "+r"(dst_v),       // %3
        "+r"(width)        // %4
      : [c] "r"(c)         // %5
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16",
        "v17", "v18", "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27",
        "v28");
}

void RGBToUVMatrixRow_NEON(const uint8_t* src_rgb,
                           int src_stride_rgb,
                           uint8_t* dst_u,
                           uint8_t* dst_v,
                           int width,
                           const struct ArgbConstants* c) {
  const uint8_t* src_rgb_1 = src_rgb + src_stride_rgb;
  asm volatile(
      "ldr         q16, [%[c], #16]               \n"  // kRGBToU
      "ldr         q17, [%[c], #32]               \n"  // kRGBToV
      "ldr         h0, [%[c], #64]                \n"  // kAddUV
      "sxtl        v16.8h, v16.8b                 \n"  // sign extend U coeffs
      "sxtl        v17.8h, v17.8b                 \n"  // sign extend V coeffs
      "dup         v20.8h, v16.h[0]               \n"  // U0
      "dup         v21.8h, v16.h[1]               \n"  // U1
      "dup         v22.8h, v16.h[2]               \n"  // U2
      "dup         v24.8h, v17.h[0]               \n"  // V0
      "dup         v26.8h, v17.h[1]               \n"  // V1
      "dup         v27.8h, v17.h[2]               \n"  // V2
      "dup         v25.8h, v0.h[0]                \n"  // kAddUV

      "1:          \n"
      "ld3         {v0.16b,v1.16b,v2.16b}, [%0], #48 \n"  // load 16 pixels.
      "subs        %w4, %w4, #16                 \n"  // 16 processed per loop.
      "uaddlp      v0.8h, v0.16b                 \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%0, 448]          \n"
      "uaddlp      v1.8h, v1.16b                 \n"  // G 16 bytes -> 8 shorts.
      "uaddlp      v2.8h, v2.16b                 \n"  // R 16 bytes -> 8 shorts.

      "ld3         {v4.16b,v5.16b,v6.16b}, [%1], #48 \n"  // load 16 more.
      "uadalp      v0.8h, v4.16b                 \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%1, 448]          \n"
      "uadalp      v1.8h, v5.16b                 \n"  // G 16 bytes -> 8 shorts.
      "uadalp      v2.8h, v6.16b                 \n"  // R 16 bytes -> 8 shorts.

      "urshr       v0.8h, v0.8h, #2              \n"  // average of 4
      "urshr       v1.8h, v1.8h, #2              \n"
      "urshr       v2.8h, v2.8h, #2              \n"

      // U = B*U0 + G*U1 + R*U2
      "mul         v3.8h, v0.8h, v20.8h          \n"
      "mla         v3.8h, v1.8h, v21.8h          \n"
      "mla         v3.8h, v2.8h, v22.8h          \n"

      // V = B*V0 + G*V1 + R*V2
      "mul         v4.8h, v0.8h, v24.8h          \n"
      "mla         v4.8h, v1.8h, v26.8h          \n"
      "mla         v4.8h, v2.8h, v27.8h          \n"

      // U = (128.0 - U) >> 8, V = (128.0 - V) >> 8
      "subhn       v0.8b, v25.8h, v3.8h           \n"
      "subhn       v1.8b, v25.8h, v4.8h           \n"

      "st1         {v0.8b}, [%2], #8             \n"  // store 8 pixels U.
      "st1         {v1.8b}, [%3], #8             \n"  // store 8 pixels V.
      "b.gt        1b                            \n"
      : "+r"(src_rgb),    // %0
        "+r"(src_rgb_1),  // %1
        "+r"(dst_u),      // %2
        "+r"(dst_v),      // %3
        "+r"(width)       // %4
      : [c] "r"(c)        // %5
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16",
        "v17", "v20", "v21", "v22", "v24", "v25", "v26", "v27");
}

void RGB24ToUVRow_NEON(const uint8_t* src_rgb24,
                       int src_stride_rgb24,
                       uint8_t* dst_u,
                       uint8_t* dst_v,
                       int width) {
  const uint8_t* src_rgb24_1 = src_rgb24 + src_stride_rgb24;
  asm volatile (
    RGBTOUV_SETUP_REG
      "1:          \n"
      "ld3         {v0.16b,v1.16b,v2.16b}, [%0], #48 \n"  // load 16 pixels.
      "subs        %w4, %w4, #16                 \n"  // 16 processed per loop.
      "uaddlp      v0.8h, v0.16b                 \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%0, 448]          \n"
      "uaddlp      v1.8h, v1.16b                 \n"  // G 16 bytes -> 8 shorts.
      "uaddlp      v2.8h, v2.16b                 \n"  // R 16 bytes -> 8 shorts.
      "ld3         {v4.16b,v5.16b,v6.16b}, [%1], #48 \n"  // load 16 more.
      "uadalp      v0.8h, v4.16b                 \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%1, 448]          \n"
      "uadalp      v1.8h, v5.16b                 \n"  // G 16 bytes -> 8 shorts.
      "uadalp      v2.8h, v6.16b                 \n"  // R 16 bytes -> 8 shorts.

      "urshr       v0.8h, v0.8h, #2              \n"  // average of 4
      "urshr       v1.8h, v1.8h, #2              \n"
      "urshr       v2.8h, v2.8h, #2              \n"

    RGBTOUV(v0.8h, v1.8h, v2.8h)
      "st1         {v0.8b}, [%2], #8             \n"  // store 8 pixels U.
      "st1         {v1.8b}, [%3], #8             \n"  // store 8 pixels V.
      "b.gt        1b                            \n"
  : "+r"(src_rgb24),  // %0
    "+r"(src_rgb24_1),  // %1
    "+r"(dst_u),     // %2
    "+r"(dst_v),     // %3
    "+r"(width)        // %4
  :
  : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7",
    "v20", "v21", "v22", "v23", "v24", "v25"
  );
}

void RAWToUVRow_NEON(const uint8_t* src_raw,
                     int src_stride_raw,
                     uint8_t* dst_u,
                     uint8_t* dst_v,
                     int width) {
  const uint8_t* src_raw_1 = src_raw + src_stride_raw;
  asm volatile (
    RGBTOUV_SETUP_REG
      "1:          \n"
      "ld3         {v0.16b,v1.16b,v2.16b}, [%0], #48 \n"  // load 16 RAW pixels.
      "subs        %w4, %w4, #16                 \n"  // 16 processed per loop.
      "uaddlp      v2.8h, v2.16b                 \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%0, 448]          \n"
      "uaddlp      v1.8h, v1.16b                 \n"  // G 16 bytes -> 8 shorts.
      "uaddlp      v0.8h, v0.16b                 \n"  // R 16 bytes -> 8 shorts.
      "ld3         {v4.16b,v5.16b,v6.16b}, [%1], #48 \n"  // load 8 more RAW pixels
      "uadalp      v2.8h, v6.16b                 \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%1, 448]          \n"
      "uadalp      v1.8h, v5.16b                 \n"  // G 16 bytes -> 8 shorts.
      "uadalp      v0.8h, v4.16b                 \n"  // R 16 bytes -> 8 shorts.

      "urshr       v2.8h, v2.8h, #2              \n"  // average of 4
      "urshr       v1.8h, v1.8h, #2              \n"
      "urshr       v0.8h, v0.8h, #2              \n"

    RGBTOUV(v2.8h, v1.8h, v0.8h)
      "st1         {v0.8b}, [%2], #8             \n"  // store 8 pixels U.
      "st1         {v1.8b}, [%3], #8             \n"  // store 8 pixels V.
      "b.gt        1b                            \n"
  : "+r"(src_raw),  // %0
    "+r"(src_raw_1),  // %1
    "+r"(dst_u),     // %2
    "+r"(dst_v),     // %3
    "+r"(width)        // %4
  :
  : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7",
    "v20", "v21", "v22", "v23", "v24", "v25"
  );
}

// 16x2 pixels -> 8x1.  width is number of rgb pixels. e.g. 16.
void RGB565ToUVRow_NEON(const uint8_t* src_rgb565,
                        int src_stride_rgb565,
                        uint8_t* dst_u,
                        uint8_t* dst_v,
                        int width) {
  const uint8_t* src_rgb565_1 = src_rgb565 + src_stride_rgb565;
  asm volatile(
      RGBTOUV_SETUP_REG
      "1:          \n"
      "ldp         q0, q4, [%0], #32             \n"  // load 16 RGB565 pixels.
      "subs        %w4, %w4, #16                 \n"  // 16 processed per loop.
      RGB565TOARGB
      "uaddlp      v16.8h, v0.16b                \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%0, 448]          \n"
      "uaddlp      v17.8h, v1.16b                \n"  // G 16 bytes -> 8 shorts.
      "uaddlp      v18.8h, v2.16b                \n"  // R 16 bytes -> 8 shorts.

      "ldp         q0, q4, [%1], #32             \n"  // load 16 RGB565 pixels.
      RGB565TOARGB
      "uadalp      v16.8h, v0.16b                \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%1, 448]          \n"
      "uadalp      v17.8h, v1.16b                \n"  // G 16 bytes -> 8 shorts.
      "uadalp      v18.8h, v2.16b                \n"  // R 16 bytes -> 8 shorts.

      "urshr       v0.8h, v16.8h, #2             \n"  // average of 4
      "urshr       v1.8h, v17.8h, #2             \n"
      "urshr       v2.8h, v18.8h, #2             \n"

      RGBTOUV(v0.8h, v1.8h, v2.8h)
      "st1         {v0.8b}, [%2], #8             \n"  // store 8 pixels U.
      "st1         {v1.8b}, [%3], #8             \n"  // store 8 pixels V.
      "b.gt        1b                            \n"
      : "+r"(src_rgb565),    // %0
        "+r"(src_rgb565_1),  // %1
        "+r"(dst_u),           // %2
        "+r"(dst_v),           // %3
        "+r"(width)            // %4
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v16", "v17",
        "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27",
        "v28");
}

// 16x2 pixels -> 8x1.  width is number of argb pixels. e.g. 16.
void ARGB1555ToUVRow_NEON(const uint8_t* src_argb1555,
                          int src_stride_argb1555,
                          uint8_t* dst_u,
                          uint8_t* dst_v,
                          int width) {
  const uint8_t* src_argb1555_1 = src_argb1555 + src_stride_argb1555;
  asm volatile(
      RGBTOUV_SETUP_REG
      "1:          \n"
      "ldp         q0, q3, [%0], #32             \n"  // load 16 ARGB1555 pixels.
      "subs        %w4, %w4, #16                 \n"  // 16 processed per loop.
      RGB555TOARGB
      "uaddlp      v16.8h, v0.16b                \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%0, 448]          \n"
      "uaddlp      v17.8h, v1.16b                \n"  // G 16 bytes -> 8 shorts.
      "uaddlp      v18.8h, v2.16b                \n"  // R 16 bytes -> 8 shorts.

      "ldp         q0, q3, [%1], #32             \n"  // load 16 ARGB1555 pixels.
      RGB555TOARGB
      "uadalp      v16.8h, v0.16b                \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%1, 448]          \n"
      "uadalp      v17.8h, v1.16b                \n"  // G 16 bytes -> 8 shorts.
      "uadalp      v18.8h, v2.16b                \n"  // R 16 bytes -> 8 shorts.

      "urshr       v0.8h, v16.8h, #2             \n"  // average of 4
      "urshr       v1.8h, v17.8h, #2             \n"
      "urshr       v2.8h, v18.8h, #2             \n"

      RGBTOUV(v0.8h, v1.8h, v2.8h)
      "st1         {v0.8b}, [%2], #8             \n"  // store 8 pixels U.
      "st1         {v1.8b}, [%3], #8             \n"  // store 8 pixels V.
      "b.gt        1b                            \n"
      : "+r"(src_argb1555),    // %0
        "+r"(src_argb1555_1),  // %1
        "+r"(dst_u),           // %2
        "+r"(dst_v),           // %3
        "+r"(width)            // %4
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v16", "v17",
        "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27",
        "v28", "v29");
}

// 16x2 pixels -> 8x1.  width is number of argb pixels. e.g. 16.
void ARGB4444ToUVRow_NEON(const uint8_t* src_argb4444,
                          int src_stride_argb4444,
                          uint8_t* dst_u,
                          uint8_t* dst_v,
                          int width) {
  const uint8_t* src_argb4444_1 = src_argb4444 + src_stride_argb4444;
  asm volatile(
      RGBTOUV_SETUP_REG  // sets v20-v25
      "1:          \n"
      "ldp         q0, q3, [%0], #32             \n"  // load 16 ARGB4444 pixels.
      "subs        %w4, %w4, #16                 \n"  // 16 processed per loop.
      ARGB4444TORGB
      "uaddlp      v16.8h, v0.16b                \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%0, 448]          \n"
      "uaddlp      v17.8h, v1.16b                \n"  // G 16 bytes -> 8 shorts.
      "uaddlp      v18.8h, v2.16b                \n"  // R 16 bytes -> 8 shorts.

      "ldp         q0, q3, [%1], #32             \n"  // load 16 ARGB4444 pixels.
      ARGB4444TORGB
      "uadalp      v16.8h, v0.16b                \n"  // B 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%1, 448]          \n"
      "uadalp      v17.8h, v1.16b                \n"  // G 16 bytes -> 8 shorts.
      "uadalp      v18.8h, v2.16b                \n"  // R 16 bytes -> 8 shorts.

      "urshr       v0.8h, v16.8h, #2             \n"  // average of 4
      "urshr       v1.8h, v17.8h, #2             \n"
      "urshr       v2.8h, v18.8h, #2             \n"

      RGBTOUV(v0.8h, v1.8h, v2.8h)
      "st1         {v0.8b}, [%2], #8             \n"  // store 8 pixels U.
      "st1         {v1.8b}, [%3], #8             \n"  // store 8 pixels V.
      "b.gt        1b                            \n"
      : "+r"(src_argb4444),    // %0
        "+r"(src_argb4444_1),  // %1
        "+r"(dst_u),           // %2
        "+r"(dst_v),           // %3
        "+r"(width)            // %4
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v16", "v17",
        "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27",
        "v28"

  );
}

// Process any of ARGB, ABGR, BGRA, RGBA, by adjusting the ArgbConstants layout.
static void ARGBToUVMatrixRow_NEON_I8MM_Impl(const uint8_t* src,
                                             int src_stride,
                                             uint8_t* dst_u,
                                             uint8_t* dst_v,
                                             int width,
                                             const struct ArgbConstants* c) {
  const uint8_t* src1 = src + src_stride;
  asm volatile(
      "ldr         q24, [%[c], #16]                \n"  // kRGBToU
      "ldr         q25, [%[c], #32]                \n"  // kRGBToV
      "ldr         h0, [%[c], #64]                 \n"  // kAddUV
      "dup         v23.8h, v0.h[0]                 \n"  // kAddUV

      "1:          \n"
      "ld2         {v0.4s, v1.4s}, [%[src]], #32   \n"  // load 8 pixels
      "ld2         {v2.4s, v3.4s}, [%[src]], #32   \n"  // load 8 pixels
      "subs        %w[width], %w[width], #16       \n"  // 16 processed per loop
      "uaddl       v4.8h, v0.8b, v1.8b             \n"  // ABCDABCD
      "uaddl2      v5.8h, v0.16b, v1.16b           \n"  // ABCDABCD
      "uaddl       v6.8h, v2.8b, v3.8b             \n"  // ABCDABCD
      "uaddl2      v7.8h, v2.16b, v3.16b           \n"  // ABCDABCD

      "ld2         {v0.4s, v1.4s}, [%[src1]], #32  \n"  // load 8 pixels
      "ld2         {v2.4s, v3.4s}, [%[src1]], #32  \n"  // load 8 pixels
      "uaddw       v4.8h, v4.8h, v0.8b             \n"  // ABCDABCD
      "uaddw2      v5.8h, v5.8h, v0.16b            \n"  // ABCDABCD
      "uaddw       v6.8h, v6.8h, v2.8b             \n"  // ABCDABCD
      "uaddw2      v7.8h, v7.8h, v2.16b            \n"  // ABCDABCD
      "prfm        pldl1keep, [%[src], 448]        \n"
      "uaddw       v4.8h, v4.8h, v1.8b             \n"  // ABCDABCD
      "uaddw2      v5.8h, v5.8h, v1.16b            \n"  // ABCDABCD
      "uaddw       v6.8h, v6.8h, v3.8b             \n"  // ABCDABCD
      "uaddw2      v7.8h, v7.8h, v3.16b            \n"  // ABCDABCD
      "prfm        pldl1keep, [%[src1], 448]       \n"

      "rshrn       v4.8b, v4.8h, #2                \n"  // average of 4 pixels
      "rshrn       v6.8b, v6.8h, #2                \n"  // average of 4 pixels
      "rshrn2      v4.16b, v5.8h, #2               \n"  // average of 4 pixels
      "rshrn2      v6.16b, v7.8h, #2               \n"  // average of 4 pixels

      "movi        v0.4s, #0                       \n"  // U
      "movi        v1.4s, #0                       \n"  // U
      "usdot       v0.4s, v4.16b, v24.16b          \n"
      "usdot       v1.4s, v6.16b, v24.16b          \n"

      "movi        v2.4s, #0                       \n"  // V
      "movi        v3.4s, #0                       \n"  // V
      "usdot       v2.4s, v4.16b, v25.16b          \n"
      "usdot       v3.4s, v6.16b, v25.16b          \n"

      "uzp1        v0.8h, v0.8h, v1.8h             \n"  // U
      "uzp1        v1.8h, v2.8h, v3.8h             \n"  // V

      "subhn       v0.8b, v23.8h, v0.8h            \n"  // +128 -> unsigned
      "subhn       v1.8b, v23.8h, v1.8h            \n"  // +128 -> unsigned

      "str         d0, [%[dst_u]], #8              \n"  // store 8 pixels U
      "str         d1, [%[dst_v]], #8              \n"  // store 8 pixels V
      "b.gt        1b                              \n"
      : [src] "+r"(src),      // %[src]
        [src1] "+r"(src1),    // %[src1]
        [dst_u] "+r"(dst_u),  // %[dst_u]
        [dst_v] "+r"(dst_v),  // %[dst_v]
        [width] "+r"(width)   // %[width]
      : [c] "r"(c)            // %[c]
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v23",
        "v24", "v25");
}

void ARGBToUVMatrixRow_NEON_I8MM(const uint8_t* src_argb,
                                 int src_stride_argb,
                                 uint8_t* dst_u,
                                 uint8_t* dst_v,
                                 int width,
                                 const struct ArgbConstants* c) {
  ARGBToUVMatrixRow_NEON_I8MM_Impl(src_argb, src_stride_argb, dst_u, dst_v,
                                   width, c);
}

void RGB565ToYRow_NEON(const uint8_t* src_rgb565, uint8_t* dst_y, int width) {
  asm volatile(
      "movi        v24.16b, #25                  \n"  // B * 0.1016 coefficient
      "movi        v25.16b, #129                 \n"  // G * 0.5078 coefficient
      "movi        v26.16b, #66                  \n"  // R * 0.2578 coefficient
      "movi        v27.16b, #16                  \n"  // Add 16 constant
      "1:          \n"
      "ldp         q0, q4, [%0], #32             \n"  // load 16 RGB565 pixels.
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop.
      RGB565TOARGB
      "umull       v3.8h, v0.8b, v24.8b          \n"  // B
      "umull2      v4.8h, v0.16b, v24.16b        \n"  // B
      "prfm        pldl1keep, [%0, 448]          \n"
      "umlal       v3.8h, v1.8b, v25.8b          \n"  // G
      "umlal2      v4.8h, v1.16b, v25.16b        \n"  // G
      "umlal       v3.8h, v2.8b, v26.8b          \n"  // R
      "umlal2      v4.8h, v2.16b, v26.16b        \n"  // R
      "uqrshrn     v0.8b, v3.8h, #8              \n"  // 16 bit to 8 bit Y
      "uqrshrn     v1.8b, v4.8h, #8              \n"  // 16 bit to 8 bit Y
      "uqadd       v0.8b, v0.8b, v27.8b          \n"
      "uqadd       v1.8b, v1.8b, v27.8b          \n"
      "stp         d0, d1, [%1], #16             \n"  // store 8 pixels Y.
      "b.gt        1b                            \n"
      : "+r"(src_rgb565),  // %0
        "+r"(dst_y),       // %1
        "+r"(width)        // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v6", "v24", "v25", "v26",
        "v27");
}

void ARGB1555ToYRow_NEON(const uint8_t* src_argb1555,
                         uint8_t* dst_y,
                         int width) {
  asm volatile(
      "movi        v4.16b, #25                   \n"  // B * 0.1016 coefficient
      "movi        v5.16b, #129                  \n"  // G * 0.5078 coefficient
      "movi        v6.16b, #66                   \n"  // R * 0.2578 coefficient
      "movi        v7.16b, #16                   \n"  // Add 16 constant
      "1:          \n"
      "ldp         q0, q3, [%0], #32             \n"  // load 16 ARGB1555
                                                      // pixels.
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop.
      RGB555TOARGB
      "umull       v16.8h, v0.8b, v4.8b          \n"  // B
      "umull2      v17.8h, v0.16b, v4.16b        \n"  // B
      "prfm        pldl1keep, [%0, 448]          \n"
      "umlal       v16.8h, v1.8b, v5.8b          \n"  // G
      "umlal2      v17.8h, v1.16b, v5.16b        \n"  // G
      "umlal       v16.8h, v2.8b, v6.8b          \n"  // R
      "umlal2      v17.8h, v2.16b, v6.16b        \n"  // R
      "uqrshrn     v0.8b, v16.8h, #8             \n"  // 16 bit to 8 bit Y
      "uqrshrn2    v0.16b, v17.8h, #8            \n"  // 16 bit to 8 bit Y
      "uqadd       v0.16b, v0.16b, v7.16b        \n"
      "str         q0, [%1], #16                 \n"  // store  pixels Y.
      "b.gt        1b                            \n"
      : "+r"(src_argb1555),  // %0
        "+r"(dst_y),         // %1
        "+r"(width)          // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16",
        "v17", "v29");
}

void ARGB4444ToYRow_NEON(const uint8_t* src_argb4444,
                         uint8_t* dst_y,
                         int width) {
  asm volatile(
      "movi        v24.16b, #25                  \n"  // B * 0.1016 coefficient
      "movi        v25.16b, #129                 \n"  // G * 0.5078 coefficient
      "movi        v26.16b, #66                  \n"  // R * 0.2578 coefficient
      "movi        v27.16b, #16                  \n"  // Add 16 constant
      "1:          \n"
      "ldp         q0, q3, [%0], #32             \n"  // load 16 ARGB4444
                                                      // pixels.
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop.
      ARGB4444TORGB
      "umull       v16.8h, v0.8b, v24.8b         \n"  // B
      "umull2      v17.8h, v0.16b, v24.16b       \n"  // B
      "prfm        pldl1keep, [%0, 448]          \n"
      "umlal       v16.8h, v1.8b, v25.8b         \n"  // G
      "umlal2      v17.8h, v1.16b, v25.16b       \n"  // G
      "umlal       v16.8h, v2.8b, v26.8b         \n"  // R
      "umlal2      v17.8h, v2.16b, v26.16b       \n"  // R
      "uqrshrn     v0.8b, v16.8h, #8             \n"  // 16 bit to 8 bit Y
      "uqrshrn2    v0.16b, v17.8h, #8            \n"  // 16 bit to 8 bit Y
      "uqadd       v0.16b, v0.16b, v27.16b       \n"
      "str         q0, [%1], #16                 \n"  // store 8 pixels Y.
      "b.gt        1b                            \n"
      : "+r"(src_argb4444),  // %0
        "+r"(dst_y),         // %1
        "+r"(width)          // %2
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v16", "v17", "v24", "v25",
        "v26", "v27");
}

// ARGB expects first 3 values to contain RGB and 4th value is ignored.
void ARGBToYMatrixRow_NEON(const uint8_t* src_argb,
                           uint8_t* dst_y,
                           int width,
                           const struct ArgbConstants* c) {
  asm volatile(
      "ldr         s16, [%3]                     \n"  // load 4 coeffs
      "ldr         s17, [%3, #48]                \n"  // load kAddY[0]
      "dup         v18.16b, v16.b[0]             \n"  // B
      "dup         v19.16b, v16.b[1]             \n"  // G
      "dup         v20.16b, v16.b[2]             \n"  // R
      "dup         v21.16b, v16.b[3]             \n"  // A
      "dup         v22.8h,  v17.h[0]             \n"  // bias
      "1:          \n"
      "ld4         {v2.16b,v3.16b,v4.16b,v5.16b}, [%0], #64 \n"  // load 16
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop.
      "umull       v0.8h, v2.8b, v18.8b          \n"  // B
      "umull2      v1.8h, v2.16b, v18.16b        \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "umlal       v0.8h, v3.8b, v19.8b          \n"  // G
      "umlal2      v1.8h, v3.16b, v19.16b        \n"
      "umlal       v0.8h, v4.8b, v20.8b          \n"  // R
      "umlal2      v1.8h, v4.16b, v20.16b        \n"
      "umlal       v0.8h, v5.8b, v21.8b          \n"  // A
      "umlal2      v1.8h, v5.16b, v21.16b        \n"
      "addhn       v0.8b, v0.8h, v22.8h          \n"  // 16 bit to 8 bit Y
      "addhn       v1.8b, v1.8h, v22.8h          \n"
      "st1         {v0.8b, v1.8b}, [%1], #16     \n"  // store 16 pixels Y.
      "b.gt        1b                            \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_y),     // %1
        "+r"(width)      // %2
      : "r"(c)           // %3
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v16", "v17", "v18",
        "v19", "v20", "v21", "v22");
}

void ARGBToYMatrixRow_NEON_DotProd(const uint8_t* src_argb,
                                   uint8_t* dst_y,
                                   int width,
                                   const struct ArgbConstants* c) {
  asm volatile(
      "ldr         s16, [%3]                     \n"  // load 4 coeffs
      "ldr         s17, [%3, #48]                \n"  // load kAddY[0]
      "dup         v18.4s, v16.s[0]              \n"
      "dup         v19.8h, v17.h[0]              \n"
      "1:          \n"
      "ld1         {v4.16b, v5.16b, v6.16b, v7.16b}, [%0], #64 \n"  // load 16
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop.
      "movi        v0.16b, #0                    \n"
      "movi        v1.16b, #0                    \n"
      "movi        v2.16b, #0                    \n"
      "movi        v3.16b, #0                    \n"
      "udot        v0.4s, v4.16b, v18.16b        \n"
      "udot        v1.4s, v5.16b, v18.16b        \n"
      "udot        v2.4s, v6.16b, v18.16b        \n"
      "udot        v3.4s, v7.16b, v18.16b        \n"
      "uzp1        v0.8h, v0.8h, v1.8h           \n"
      "uzp1        v1.8h, v2.8h, v3.8h           \n"
      "addhn       v0.8b, v0.8h, v19.8h          \n"
      "addhn       v1.8b, v1.8h, v19.8h          \n"
      "st1         {v0.8b, v1.8b}, [%1], #16     \n"  // store 16 pixels Y.
      "b.gt        1b                            \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_y),     // %1
        "+r"(width)      // %2
      : "r"(c)           // %3
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16",
        "v17", "v18", "v19");
}

void RGBToYMatrixRow_NEON_DotProd(const uint8_t* src_rgb,
                                  uint8_t* dst_y,
                                  int width,
                                  const struct ArgbConstants* c) {
  asm volatile(
      "ldr         s16, [%3]                     \n"  // load 4 coeffs
      "ldr         s17, [%3, #48]                \n"  // load kAddY[0]
      "dup         v18.4s, v16.s[0]              \n"
      "dup         v19.8h, v17.h[0]              \n"
      "movi        v7.16b, #0                    \n"  // zero alpha
      "1:          \n"
      "ld3         {v4.16b, v5.16b, v6.16b}, [%0], #48 \n"  // load 16 pixels
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop.
      "zip1        v24.16b, v4.16b, v5.16b       \n"  // B0 G0 B1 G1 ...
      "zip1        v25.16b, v6.16b, v7.16b       \n"  // R0 0  R1 0  ...
      "zip2        v26.16b, v4.16b, v5.16b       \n"  // B8 G8 B9 G9 ...
      "zip2        v27.16b, v6.16b, v7.16b       \n"  // R8 0  R9 0  ...
      "zip1        v20.8h, v24.8h, v25.8h        \n"  // pixels 0..3
      "zip2        v21.8h, v24.8h, v25.8h        \n"  // pixels 4..7
      "zip1        v22.8h, v26.8h, v27.8h        \n"  // pixels 8..11
      "zip2        v23.8h, v26.8h, v27.8h        \n"  // pixels 12..15
      "movi        v0.16b, #0                    \n"
      "movi        v1.16b, #0                    \n"
      "movi        v2.16b, #0                    \n"
      "movi        v3.16b, #0                    \n"
      "udot        v0.4s, v20.16b, v18.16b       \n"
      "udot        v1.4s, v21.16b, v18.16b       \n"
      "udot        v2.4s, v22.16b, v18.16b       \n"
      "udot        v3.4s, v23.16b, v18.16b       \n"
      "uzp1        v0.8h, v0.8h, v1.8h           \n"
      "uzp1        v1.8h, v2.8h, v3.8h           \n"
      "addhn       v0.8b, v0.8h, v19.8h          \n"
      "addhn       v1.8b, v1.8h, v19.8h          \n"
      "st1         {v0.8b, v1.8b}, [%1], #16     \n"  // store 16 pixels Y.
      "b.gt        1b                            \n"
      : "+r"(src_rgb),  // %0
        "+r"(dst_y),    // %1
        "+r"(width)     // %2
      : "r"(c)          // %3
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16",
        "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26",
        "v27");
}

// RGBA expects first value to be A and ignored, then 3 values to contain RGB.
void RGBToYMatrixRow_NEON(const uint8_t* src_rgb,
                          uint8_t* dst_y,
                          int width,
                          const struct ArgbConstants* c) {
  asm volatile(
      "ldr         s16, [%3]                     \n"  // load 4 coeffs
      "ldr         s17, [%3, #48]                \n"  // load kAddY[0]
      "dup         v18.16b, v16.b[0]             \n"  // B
      "dup         v19.16b, v16.b[1]             \n"  // G
      "dup         v20.16b, v16.b[2]             \n"  // R
      "dup         v21.8h,  v17.h[0]             \n"  // bias
      "1:          \n"
      "ld3         {v2.16b,v3.16b,v4.16b}, [%0], #48 \n"  // load 16 pixels.
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop.
      "umull       v0.8h, v2.8b, v18.8b          \n"  // B
      "umull2      v1.8h, v2.16b, v18.16b        \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "umlal       v0.8h, v3.8b, v19.8b          \n"  // G
      "umlal2      v1.8h, v3.16b, v19.16b        \n"
      "umlal       v0.8h, v4.8b, v20.8b          \n"  // R
      "umlal2      v1.8h, v4.16b, v20.16b        \n"
      "addhn       v0.8b, v0.8h, v21.8h          \n"  // 16 bit to 8 bit Y
      "addhn       v1.8b, v1.8h, v21.8h          \n"
      "st1         {v0.8b, v1.8b}, [%1], #16     \n"  // store 16 pixels Y.
      "b.gt        1b                            \n"
      : "+r"(src_rgb),  // %0
        "+r"(dst_y),    // %1
        "+r"(width)     // %2
      : "r"(c)          // %3
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v16", "v17", "v18",
        "v19", "v20", "v21");
}

// Bilinear filter 16x2 -> 16x1
void InterpolateRow_NEON(uint8_t* dst_ptr,
                         const uint8_t* src_ptr,
                         ptrdiff_t src_stride,
                         int dst_width,
                         int source_y_fraction) {
  const int y1_fraction = source_y_fraction;
  const int y0_fraction = 256 - y1_fraction;
  const uint8_t* src_ptr1 = src_ptr + src_stride;
  asm volatile(
      "cmp         %w4, #0                       \n"
      "b.eq        100f                          \n"
      "cmp         %w4, #128                     \n"
      "b.eq        50f                           \n"

      "dup         v5.16b, %w4                   \n"
      "dup         v4.16b, %w5                   \n"
      // General purpose row blend.
      "1:          \n"
      "ld1         {v0.16b}, [%1], #16           \n"
      "ld1         {v1.16b}, [%2], #16           \n"
      "subs        %w3, %w3, #16                 \n"
      "umull       v2.8h, v0.8b,  v4.8b          \n"
      "umull2      v3.8h, v0.16b, v4.16b         \n"
      "umlal       v2.8h, v1.8b,  v5.8b          \n"
      "umlal2      v3.8h, v1.16b, v5.16b         \n"
      "rshrn       v0.8b,  v2.8h, #8             \n"
      "rshrn       v1.8b,  v3.8h, #8             \n"
      "stp         d0, d1, [%0], #16             \n"
      "b.gt        1b                            \n"
      "b           99f                           \n"

      // Blend 50 / 50.
      "50:         \n"
      "ld1         {v0.16b}, [%1], #16           \n"
      "ld1         {v1.16b}, [%2], #16           \n"
      "subs        %w3, %w3, #16                 \n"
      "urhadd      v0.16b, v0.16b, v1.16b        \n"
      "st1         {v0.16b}, [%0], #16           \n"
      "b.gt        50b                           \n"
      "b           99f                           \n"

      // Blend 100 / 0 - Copy row unchanged.
      "100:        \n"
      "ld1         {v0.16b}, [%1], #16           \n"
      "subs        %w3, %w3, #16                 \n"
      "st1         {v0.16b}, [%0], #16           \n"
      "b.gt        100b                          \n"

      "99:         \n"
      : "+r"(dst_ptr),     // %0
        "+r"(src_ptr),     // %1
        "+r"(src_ptr1),    // %2
        "+r"(dst_width)    // %3
      : "r"(y1_fraction),  // %4
        "r"(y0_fraction)   // %5
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5");
}

// Bilinear filter 8x2 -> 8x1
void InterpolateRow_16_NEON(uint16_t* dst_ptr,
                            const uint16_t* src_ptr,
                            ptrdiff_t src_stride,
                            int dst_width,
                            int source_y_fraction) {
  int y1_fraction = source_y_fraction;
  int y0_fraction = 256 - y1_fraction;
  const uint16_t* src_ptr1 = src_ptr + src_stride;

  asm volatile(
      "cmp         %w4, #0                       \n"
      "b.eq        100f                          \n"
      "cmp         %w4, #128                     \n"
      "b.eq        50f                           \n"

      "dup         v5.8h, %w4                    \n"
      "dup         v4.8h, %w5                    \n"
      "subs        %w3, %w3, #16                 \n"
      "b.lt        2f                            \n"

      // 16-element unrolled loop (32 bytes).
      "1:          \n"
      "ldp         q0, q1, [%1], #32             \n"
      "ldp         q6, q7, [%2], #32             \n"
      "subs        %w3, %w3, #16                 \n"
      "umull       v16.4s, v0.4h, v4.4h          \n"
      "umull2      v17.4s, v0.8h, v4.8h          \n"
      "umull       v18.4s, v1.4h, v4.4h          \n"
      "umull2      v19.4s, v1.8h, v4.8h          \n"
      "umlal       v16.4s, v6.4h, v5.4h          \n"
      "umlal2      v17.4s, v6.8h, v5.8h          \n"
      "umlal       v18.4s, v7.4h, v5.4h          \n"
      "umlal2      v19.4s, v7.8h, v5.8h          \n"
      "rshrn       v0.4h, v16.4s, #8             \n"
      "rshrn2      v0.8h, v17.4s, #8             \n"
      "rshrn       v1.4h, v18.4s, #8             \n"
      "rshrn2      v1.8h, v19.4s, #8             \n"
      "stp         q0, q1, [%0], #32             \n"
      "b.ge        1b                            \n"

      "2:          \n"
      "adds        %w3, %w3, #16                 \n"
      "b.eq        99f                           \n"

      // 8-element tail (16 bytes).
      "ld1         {v0.8h}, [%1]                 \n"
      "ld1         {v1.8h}, [%2]                 \n"
      "umull       v16.4s, v0.4h, v4.4h          \n"
      "umull2      v17.4s, v0.8h, v4.8h          \n"
      "umlal       v16.4s, v1.4h, v5.4h          \n"
      "umlal2      v17.4s, v1.8h, v5.8h          \n"
      "rshrn       v0.4h, v16.4s, #8             \n"
      "rshrn2      v0.8h, v17.4s, #8             \n"
      "str         q0, [%0]                      \n"
      "b           99f                           \n"

      // Blend 50 / 50.
      "50:         \n"
      "ld1         {v0.8h}, [%1], #16            \n"
      "ld1         {v1.8h}, [%2], #16            \n"
      "subs        %w3, %w3, #8                  \n"
      "urhadd      v0.8h, v0.8h, v1.8h           \n"
      "st1         {v0.8h}, [%0], #16            \n"
      "b.gt        50b                           \n"
      "b           99f                           \n"

      // Blend 100 / 0 - Copy row unchanged.
      "100:        \n"
      "ld1         {v0.8h}, [%1], #16            \n"
      "subs        %w3, %w3, #8                  \n"
      "st1         {v0.8h}, [%0], #16            \n"
      "b.gt        100b                          \n"

      "99:         \n"
      : "+r"(dst_ptr),     // %0
        "+r"(src_ptr),     // %1
        "+r"(src_ptr1),    // %2
        "+r"(dst_width)    // %3
      : "r"(y1_fraction),  // %4
        "r"(y0_fraction)   // %5
      : "memory", "cc", "v0", "v1", "v4", "v5", "v6", "v7", "v16", "v17",
        "v18", "v19");
}

// ((256 - sa) * db) >> 8 + sf = (((255 - sa) * db + db) >> 8) + sf
void ARGBBlendRow_NEON(const uint8_t* src_argb,
                       const uint8_t* src_argb1,
                       uint8_t* dst_argb,
                       int width) {
  asm volatile(
      "subs        %w3, %w3, #8                  \n"
      "b.lt        89f                           \n"
      // Blend 8 pixels.
      "8:          \n"
      "ld4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0], #32 \n"  // load 8 ARGB0
      "ld4         {v4.8b,v5.8b,v6.8b,v7.8b}, [%1], #32 \n"  // load 8 ARGB1
      "subs        %w3, %w3, #8                  \n"  // 8 processed per loop.
      "mvn         v3.8b, v3.8b                  \n"  // ~a = 255 - a
      "umull       v16.8h, v4.8b, v3.8b          \n"  // db * (255 - a)
      "prfm        pldl1keep, [%0, 448]          \n"
      "umull       v17.8h, v5.8b, v3.8b          \n"  // dg * (255 - a)
      "prfm        pldl1keep, [%1, 448]          \n"
      "umull       v18.8h, v6.8b, v3.8b          \n"         // dr * (255 - a)
      "uaddw       v16.8h, v16.8h, v4.8b         \n"         // db * (256 - a)
      "uaddw       v17.8h, v17.8h, v5.8b         \n"         // dg * (256 - a)
      "uaddw       v18.8h, v18.8h, v6.8b         \n"         // dr * (256 - a)
      "shrn        v4.8b, v16.8h, #8             \n"         // >>= 8
      "shrn        v5.8b, v17.8h, #8             \n"         // >>= 8
      "shrn        v6.8b, v18.8h, #8             \n"         // >>= 8
      "uqadd       v0.8b, v0.8b, v4.8b           \n"         // + sb
      "uqadd       v1.8b, v1.8b, v5.8b           \n"         // + sg
      "uqadd       v2.8b, v2.8b, v6.8b           \n"         // + sr
      "movi        v3.8b, #255                   \n"         // a = 255
      "st4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%2], #32 \n"  // store 8 ARGB
                                                             // pixels
      "b.ge        8b                            \n"

      "89:         \n"
      "adds        %w3, %w3, #8-1                \n"
      "b.lt        99f                           \n"

      // Blend 1 pixel.
      "movi        v5.8b, #255                   \n"  // a = 255
      "1:          \n"
      "ldr         s0, [%0], #4                  \n"  // load 1 pixel ARGB0.
      "ldr         s4, [%1], #4                  \n"  // load 1 pixel ARGB1.
      "subs        %w3, %w3, #1                  \n"  // 1 processed per loop.
      "dup         v3.8b, v0.b[3]                \n"  // broadcast sa
      "mvn         v3.8b, v3.8b                  \n"  // ~a = 255 - a
      "umull       v16.8h, v4.8b, v3.8b          \n"  // d * (255 - a)
      "uaddw       v16.8h, v16.8h, v4.8b         \n"  // d * (256 - a)
      "shrn        v4.8b, v16.8h, #8             \n"  // >>= 8
      "uqadd       v0.8b, v0.8b, v4.8b           \n"  // + s
      "ins         v0.b[3], v5.b[0]              \n"  // a = 255
      "str         s0, [%2], #4                  \n"  // store 1 pixel.
      "b.ge        1b                            \n"

      "99:         \n"

      : "+r"(src_argb),   // %0
        "+r"(src_argb1),  // %1
        "+r"(dst_argb),   // %2
        "+r"(width)       // %3
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16",
        "v17", "v18");
}

void ARGBOrRow_NEON(const uint8_t* src_argb,
                    uint8_t* dst_argb,
                    uint32_t value,
                    int width) {
  asm volatile(
      "dup         v2.4s, %w3                    \n"
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"
      "subs        %w2, %w2, #8                  \n"
      "orr         v0.16b, v0.16b, v2.16b        \n"
      "orr         v1.16b, v1.16b, v2.16b        \n"
      "stp         q0, q1, [%1], #32             \n"
      "b.gt        1b                            \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_argb),  // %1
        "+r"(width)      // %2
      : "r"(value)       // %3
      : "memory", "cc", "v0", "v1", "v2");
}

void ARGBAlphaBlendRow_NEON(const uint8_t* src_argb,
                            const uint8_t* src_argb1,
                            uint8_t* dst_argb,
                            int width) {
  asm volatile(
      "movi        v28.8b, #255                  \n"
      "movi        v29.8h, #1                    \n"
      "1:                                        \n"
      "ld4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0], #32 \n"
      "ld4         {v4.8b,v5.8b,v6.8b,v7.8b}, [%1], #32 \n"
      "subs        %w3, %w3, #8                  \n"
      "mov         v16.16b, v29.16b              \n"
      "umlal       v16.8h, v7.8b, v3.8b          \n"
      "usra        v16.8h, v16.8h, #8            \n"
      "shrn        v16.8b, v16.8h, #8            \n"
      "cmeq        v17.8b, v7.8b, #0             \n"
      "sub         v16.8b, v3.8b, v16.8b         \n"
      "add         v7.8b, v7.8b, v16.8b          \n"
      "orr         v18.8b, v3.8b, v17.8b         \n"
      "orr         v19.8b, v7.8b, v17.8b         \n"
      "umull       v16.8h, v18.8b, v28.8b        \n"
      "uxtl        v17.8h, v19.8b                \n"
      "uxtl        v20.4s, v16.4h                \n"
      "uxtl2       v21.4s, v16.8h                \n"
      "uxtl        v22.4s, v17.4h                \n"
      "uxtl2       v23.4s, v17.8h                \n"
      "ucvtf       v20.4s, v20.4s                \n"
      "ucvtf       v21.4s, v21.4s                \n"
      "ucvtf       v22.4s, v22.4s                \n"
      "ucvtf       v23.4s, v23.4s                \n"
      "fdiv        v20.4s, v20.4s, v22.4s        \n"
      "fdiv        v21.4s, v21.4s, v23.4s        \n"
      "fcvtzu      v20.4s, v20.4s                \n"
      "fcvtzu      v21.4s, v21.4s                \n"
      "xtn         v16.4h, v20.4s                \n"
      "xtn2        v16.8h, v21.4s                \n"
      "xtn         v16.8b, v16.8h                \n"
      "sub         v17.8b, v28.8b, v16.8b        \n"
      "mov         v20.16b, v29.16b              \n"
      "mov         v21.16b, v29.16b              \n"
      "mov         v22.16b, v29.16b              \n"
      "umlal       v20.8h, v4.8b, v17.8b         \n"
      "umlal       v21.8h, v5.8b, v17.8b         \n"
      "umlal       v22.8h, v6.8b, v17.8b         \n"
      "umlal       v20.8h, v0.8b, v16.8b         \n"
      "umlal       v21.8h, v1.8b, v16.8b         \n"
      "umlal       v22.8h, v2.8b, v16.8b         \n"
      "usra        v20.8h, v20.8h, #8            \n"
      "usra        v21.8h, v21.8h, #8            \n"
      "usra        v22.8h, v22.8h, #8            \n"
      "shrn        v0.8b, v20.8h, #8             \n"
      "shrn        v1.8b, v21.8h, #8             \n"
      "shrn        v2.8b, v22.8h, #8             \n"
      "mov         v3.8b, v7.8b                  \n"
      "st4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%2], #32 \n"
      "b.gt        1b                            \n"
      : "+r"(src_argb),   // %0
        "+r"(src_argb1),  // %1
        "+r"(dst_argb),   // %2
        "+r"(width)       // %3
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16",
        "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v28", "v29");
}

// Attenuate 8 pixels at a time.
void ARGBAttenuateRow_NEON(const uint8_t* src_argb,
                           uint8_t* dst_argb,
                           int width) {
  asm volatile(
      "movi        v7.8h, #0x00ff                \n"  // 255 for rounding up

      // Attenuate 8 pixels.
      "1:          \n"
      "ld4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0], #32 \n"  // load 8 ARGB
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "umull       v4.8h, v0.8b, v3.8b           \n"  // b * a
      "prfm        pldl1keep, [%0, 448]          \n"
      "umull       v5.8h, v1.8b, v3.8b           \n"         // g * a
      "umull       v6.8h, v2.8b, v3.8b           \n"         // r * a
      "addhn       v0.8b, v4.8h, v7.8h           \n"         // (b + 255) >> 8
      "addhn       v1.8b, v5.8h, v7.8h           \n"         // (g + 255) >> 8
      "addhn       v2.8b, v6.8h, v7.8h           \n"         // (r + 255) >> 8
      "st4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%1], #32 \n"  // store 8 ARGB
      "b.gt        1b                            \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_argb),  // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}

// Quantize 8 ARGB pixels (32 bytes).
// dst = (dst * scale >> 16) * interval_size + interval_offset;
void ARGBQuantizeRow_NEON(uint8_t* dst_argb,
                          int scale,
                          int interval_size,
                          int interval_offset,
                          int width) {
  asm volatile(
      "dup         v4.8h, %w2                    \n"
      "ushr        v4.8h, v4.8h, #1              \n"  // scale >>= 1
      "dup         v5.8h, %w3                    \n"  // interval multiply.
      "dup         v6.8h, %w4                    \n"  // interval add

      // 8 pixel loop.
      "1:          \n"
      "ld4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0] \n"  // load 8  ARGB.
      "subs        %w1, %w1, #8                  \n"    // 8 processed per loop.
      "uxtl        v0.8h, v0.8b                  \n"    // b (0 .. 255)
      "prfm        pldl1keep, [%0, 448]          \n"
      "uxtl        v1.8h, v1.8b                  \n"
      "uxtl        v2.8h, v2.8b                  \n"
      "sqdmulh     v0.8h, v0.8h, v4.8h           \n"  // b * scale
      "sqdmulh     v1.8h, v1.8h, v4.8h           \n"  // g
      "sqdmulh     v2.8h, v2.8h, v4.8h           \n"  // r
      "mul         v0.8h, v0.8h, v5.8h           \n"  // b * interval_size
      "mul         v1.8h, v1.8h, v5.8h           \n"  // g
      "mul         v2.8h, v2.8h, v5.8h           \n"  // r
      "add         v0.8h, v0.8h, v6.8h           \n"  // b + interval_offset
      "add         v1.8h, v1.8h, v6.8h           \n"  // g
      "add         v2.8h, v2.8h, v6.8h           \n"  // r
      "uqxtn       v0.8b, v0.8h                  \n"
      "uqxtn       v1.8b, v1.8h                  \n"
      "uqxtn       v2.8b, v2.8h                  \n"
      "st4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0], #32 \n"  // store 8 ARGB
      "b.gt        1b                            \n"
      : "+r"(dst_argb),       // %0
        "+r"(width)           // %1
      : "r"(scale),           // %2
        "r"(interval_size),   // %3
        "r"(interval_offset)  // %4
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6");
}

// Shade 8 pixels at a time by specified value.
// sqrdmulh is a rounding instruction, so +1 if high bit of low half of
// multiply result is set.
void ARGBShadeRow_NEON(const uint8_t* src_argb,
                       uint8_t* dst_argb,
                       int width,
                       uint32_t value) {
  asm volatile(
      "dup         v0.4s, %w3                    \n"  // duplicate scale value.
      "zip1        v0.16b, v0.16b, v0.16b        \n"  // v0.16b
                                                      // aarrggbbaarrggbb.
      "ushr        v0.8h, v0.8h, #1              \n"  // scale / 2.

      // 8 pixel loop.
      "1:          \n"
      "ld1         {v4.8b,v5.8b,v6.8b,v7.8b}, [%0], #32 \n"  // load 8 ARGB
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "uxtl        v4.8h, v4.8b                  \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uxtl        v5.8h, v5.8b                  \n"
      "uxtl        v6.8h, v6.8b                  \n"
      "uxtl        v7.8h, v7.8b                  \n"
      "sqrdmulh    v4.8h, v4.8h, v0.8h           \n"  // argb * scale * 2
      "sqrdmulh    v5.8h, v5.8h, v0.8h           \n"
      "sqrdmulh    v6.8h, v6.8h, v0.8h           \n"
      "sqrdmulh    v7.8h, v7.8h, v0.8h           \n"
      "uqxtn       v4.8b, v4.8h                  \n"
      "uqxtn       v5.8b, v5.8h                  \n"
      "uqxtn       v6.8b, v6.8h                  \n"
      "uqxtn       v7.8b, v7.8h                  \n"
      "st1         {v4.8b,v5.8b,v6.8b,v7.8b}, [%1], #32 \n"  // store 8 ARGB
      "b.gt        1b                            \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_argb),  // %1
        "+r"(width)      // %2
      : "r"(value)       // %3
      : "cc", "memory", "v0", "v4", "v5", "v6", "v7");
}

// Convert 8 ARGB pixels (64 bytes) to 8 Gray ARGB pixels
// Similar to ARGBToYJ but stores ARGB.
// C code is (29 * b + 150 * g + 77 * r + 128) >> 8;
void ARGBGrayRow_NEON(const uint8_t* src_argb, uint8_t* dst_argb, int width) {
  asm volatile(
      "movi        v24.8b, #29                   \n"  // B * 0.1140 coefficient
      "movi        v25.8b, #150                  \n"  // G * 0.5870 coefficient
      "movi        v26.8b, #77                   \n"  // R * 0.2990 coefficient
      "1:          \n"
      "ld4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0], #32 \n"  // load 8 ARGB
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "umull       v4.8h, v0.8b, v24.8b          \n"  // B
      "prfm        pldl1keep, [%0, 448]          \n"
      "umlal       v4.8h, v1.8b, v25.8b          \n"  // G
      "umlal       v4.8h, v2.8b, v26.8b          \n"  // R
      "uqrshrn     v0.8b, v4.8h, #8              \n"  // 16 bit to 8 bit B
      "mov         v1.8b, v0.8b                  \n"  // G
      "mov         v2.8b, v0.8b                  \n"  // R
      "st4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%1], #32 \n"  // store 8 pixels.
      "b.gt        1b                            \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_argb),  // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v24", "v25", "v26");
}

static const uvec8 kARGBGrayRowCoeffs = {29, 150, 77, 0};
static const uvec8 kARGBGrayRowIndices = {0, 0, 0, 19, 2, 2, 2, 23,
                                          4, 4, 4, 27, 6, 6, 6, 31};

void ARGBGrayRow_NEON_DotProd(const uint8_t* src_argb,
                              uint8_t* dst_argb,
                              int width) {
  asm volatile(
      "ld1r        {v24.4s}, [%[coeffs]]         \n"
      "ldr         q25, [%[indices]]             \n"
      "1:          \n"
      "ldp         q1, q3, [%[src]], #32         \n"  // load 8 ARGB
      "subs        %w[width], %w[width], #8      \n"  // 8 processed per loop
      "movi        v0.4s, #0                     \n"
      "movi        v2.4s, #0                     \n"
      "udot        v0.4s, v1.16b, v24.16b        \n"
      "udot        v2.4s, v3.16b, v24.16b        \n"
      "prfm        pldl1keep, [%[src], 448]      \n"
      "uqrshrn     v0.8b, v0.8h, #8              \n"
      "uqrshrn     v2.8b, v2.8h, #8              \n"
      "tbl         v0.16b, {v0.16b, v1.16b}, v25.16b \n"  // merge in alpha
      "tbl         v1.16b, {v2.16b, v3.16b}, v25.16b \n"
      "stp         q0, q1, [%[dst]], #32         \n"  // store 8 pixels
      "b.gt        1b                            \n"
      : [src] "+r"(src_argb),                // %[src]
        [dst] "+r"(dst_argb),                // %[dst]
        [width] "+r"(width)                  // %[width]
      : [coeffs] "r"(&kARGBGrayRowCoeffs),   // %[coeffs]
        [indices] "r"(&kARGBGrayRowIndices)  // %[indices]
      : "cc", "memory", "v0", "v1", "v2", "v3", "v24", "v25");
}

// Convert 8 ARGB pixels (32 bytes) to 8 Sepia ARGB pixels.
//    b = (r * 35 + g * 68 + b * 17) >> 7
//    g = (r * 45 + g * 88 + b * 22) >> 7
//    r = (r * 50 + g * 98 + b * 24) >> 7

void ARGBSepiaRow_NEON(uint8_t* dst_argb, int width) {
  asm volatile(
      "movi        v20.8b, #17                   \n"  // BB coefficient
      "movi        v21.8b, #68                   \n"  // BG coefficient
      "movi        v22.8b, #35                   \n"  // BR coefficient
      "movi        v24.8b, #22                   \n"  // GB coefficient
      "movi        v25.8b, #88                   \n"  // GG coefficient
      "movi        v26.8b, #45                   \n"  // GR coefficient
      "movi        v28.8b, #24                   \n"  // BB coefficient
      "movi        v29.8b, #98                   \n"  // BG coefficient
      "movi        v30.8b, #50                   \n"  // BR coefficient
      "1:          \n"
      "ld4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0] \n"  // load 8 ARGB pixels.
      "subs        %w1, %w1, #8                  \n"    // 8 processed per loop.
      "umull       v4.8h, v0.8b, v20.8b          \n"    // B to Sepia B
      "prfm        pldl1keep, [%0, 448]          \n"
      "umlal       v4.8h, v1.8b, v21.8b          \n"  // G
      "umlal       v4.8h, v2.8b, v22.8b          \n"  // R
      "umull       v5.8h, v0.8b, v24.8b          \n"  // B to Sepia G
      "umlal       v5.8h, v1.8b, v25.8b          \n"  // G
      "umlal       v5.8h, v2.8b, v26.8b          \n"  // R
      "umull       v6.8h, v0.8b, v28.8b          \n"  // B to Sepia R
      "umlal       v6.8h, v1.8b, v29.8b          \n"  // G
      "umlal       v6.8h, v2.8b, v30.8b          \n"  // R
      "uqshrn      v0.8b, v4.8h, #7              \n"  // 16 bit to 8 bit B
      "uqshrn      v1.8b, v5.8h, #7              \n"  // 16 bit to 8 bit G
      "uqshrn      v2.8b, v6.8h, #7              \n"  // 16 bit to 8 bit R
      "st4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0], #32 \n"  // store 8 pixels.
      "b.gt        1b                            \n"
      : "+r"(dst_argb),  // %0
        "+r"(width)      // %1
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v20",
        "v21", "v22", "v24", "v25", "v26", "v28", "v29", "v30");
}

static const uvec8 kARGBSepiaRowCoeffs = {17, 68, 35, 0,  22, 88,
                                          45, 0,  24, 98, 50, 0};
static const uvec8 kARGBSepiaRowAlphaIndices = {3, 7, 11, 15, 19, 23, 27, 31};

void ARGBSepiaRow_NEON_DotProd(uint8_t* dst_argb, int width) {
  asm volatile(
      "ld3r        {v20.4s, v21.4s, v22.4s}, [%[coeffs]] \n"
      "ldr         d23, [%[indices]]             \n"
      "1:          \n"
      "ldp         q0, q1, [%[dst]]              \n"
      "subs        %w1, %w1, #8                  \n"
      "movi        v2.4s, #0                     \n"
      "movi        v3.4s, #0                     \n"
      "movi        v4.4s, #0                     \n"
      "movi        v5.4s, #0                     \n"
      "movi        v6.4s, #0                     \n"
      "movi        v7.4s, #0                     \n"
      "udot        v2.4s, v0.16b, v20.16b        \n"
      "udot        v3.4s, v1.16b, v20.16b        \n"
      "udot        v4.4s, v0.16b, v21.16b        \n"
      "udot        v5.4s, v1.16b, v21.16b        \n"
      "udot        v6.4s, v0.16b, v22.16b        \n"
      "udot        v7.4s, v1.16b, v22.16b        \n"
      "prfm        pldl1keep, [%[dst], 448]      \n"
      "uzp1        v6.8h, v6.8h, v7.8h           \n"
      "uzp1        v5.8h, v4.8h, v5.8h           \n"
      "uzp1        v4.8h, v2.8h, v3.8h           \n"
      "tbl         v3.16b, {v0.16b, v1.16b}, v23.16b \n"
      "uqshrn      v0.8b, v4.8h, #7              \n"
      "uqshrn      v1.8b, v5.8h, #7              \n"
      "uqshrn      v2.8b, v6.8h, #7              \n"
      "st4         {v0.8b, v1.8b, v2.8b, v3.8b}, [%[dst]], #32 \n"
      "b.gt        1b                            \n"
      : [dst] "+r"(dst_argb),                      // %[dst]
        [width] "+r"(width)                        // %[width]
      : [coeffs] "r"(&kARGBSepiaRowCoeffs),        // %[coeffs]
        [indices] "r"(&kARGBSepiaRowAlphaIndices)  // %[indices]
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v20",
        "v21", "v22", "v23");
}

// Tranform 8 ARGB pixels (32 bytes) with color matrix.
// TODO(fbarchard): Was same as Sepia except matrix is provided.  This function
// needs to saturate.  Consider doing a non-saturating version.
void ARGBColorMatrixRow_NEON(const uint8_t* src_argb,
                             uint8_t* dst_argb,
                             const int8_t* matrix_argb,
                             int width) {
  asm volatile(
      "ld1         {v2.16b}, [%3]                \n"  // load 3 ARGB vectors.
      "sxtl        v0.8h, v2.8b                  \n"  // B,G coefficients s16.
      "sxtl2       v1.8h, v2.16b                 \n"  // R,A coefficients s16.

      "1:          \n"
      "ld4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%0], #32 \n"  // load 8 ARGB
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.
      "uxtl        v16.8h, v16.8b                \n"  // b (0 .. 255) 16 bit
      "prfm        pldl1keep, [%0, 448]          \n"
      "uxtl        v17.8h, v17.8b                \n"  // g
      "uxtl        v18.8h, v18.8b                \n"  // r
      "uxtl        v19.8h, v19.8b                \n"  // a
      "mul         v22.8h, v16.8h, v0.h[0]       \n"  // B = B * Matrix B
      "mul         v23.8h, v16.8h, v0.h[4]       \n"  // G = B * Matrix G
      "mul         v24.8h, v16.8h, v1.h[0]       \n"  // R = B * Matrix R
      "mul         v25.8h, v16.8h, v1.h[4]       \n"  // A = B * Matrix A
      "mul         v4.8h, v17.8h, v0.h[1]        \n"  // B += G * Matrix B
      "mul         v5.8h, v17.8h, v0.h[5]        \n"  // G += G * Matrix G
      "mul         v6.8h, v17.8h, v1.h[1]        \n"  // R += G * Matrix R
      "mul         v7.8h, v17.8h, v1.h[5]        \n"  // A += G * Matrix A
      "sqadd       v22.8h, v22.8h, v4.8h         \n"  // Accumulate B
      "sqadd       v23.8h, v23.8h, v5.8h         \n"  // Accumulate G
      "sqadd       v24.8h, v24.8h, v6.8h         \n"  // Accumulate R
      "sqadd       v25.8h, v25.8h, v7.8h         \n"  // Accumulate A
      "mul         v4.8h, v18.8h, v0.h[2]        \n"  // B += R * Matrix B
      "mul         v5.8h, v18.8h, v0.h[6]        \n"  // G += R * Matrix G
      "mul         v6.8h, v18.8h, v1.h[2]        \n"  // R += R * Matrix R
      "mul         v7.8h, v18.8h, v1.h[6]        \n"  // A += R * Matrix A
      "sqadd       v22.8h, v22.8h, v4.8h         \n"  // Accumulate B
      "sqadd       v23.8h, v23.8h, v5.8h         \n"  // Accumulate G
      "sqadd       v24.8h, v24.8h, v6.8h         \n"  // Accumulate R
      "sqadd       v25.8h, v25.8h, v7.8h         \n"  // Accumulate A
      "mul         v4.8h, v19.8h, v0.h[3]        \n"  // B += A * Matrix B
      "mul         v5.8h, v19.8h, v0.h[7]        \n"  // G += A * Matrix G
      "mul         v6.8h, v19.8h, v1.h[3]        \n"  // R += A * Matrix R
      "mul         v7.8h, v19.8h, v1.h[7]        \n"  // A += A * Matrix A
      "sqadd       v22.8h, v22.8h, v4.8h         \n"  // Accumulate B
      "sqadd       v23.8h, v23.8h, v5.8h         \n"  // Accumulate G
      "sqadd       v24.8h, v24.8h, v6.8h         \n"  // Accumulate R
      "sqadd       v25.8h, v25.8h, v7.8h         \n"  // Accumulate A
      "sqshrun     v16.8b, v22.8h, #6            \n"  // 16 bit to 8 bit B
      "sqshrun     v17.8b, v23.8h, #6            \n"  // 16 bit to 8 bit G
      "sqshrun     v18.8b, v24.8h, #6            \n"  // 16 bit to 8 bit R
      "sqshrun     v19.8b, v25.8h, #6            \n"  // 16 bit to 8 bit A
      "st4         {v16.8b,v17.8b,v18.8b,v19.8b}, [%1], #32 \n"  // store 8 ARGB
      "b.gt        1b                            \n"
      : "+r"(src_argb),   // %0
        "+r"(dst_argb),   // %1
        "+r"(width)       // %2
      : "r"(matrix_argb)  // %3
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16",
        "v17", "v18", "v19", "v22", "v23", "v24", "v25");
}

void ARGBColorMatrixRow_NEON_I8MM(const uint8_t* src_argb,
                                  uint8_t* dst_argb,
                                  const int8_t* matrix_argb,
                                  int width) {
  asm volatile(
      "ld1         {v31.16b}, [%[matrix_argb]]   \n"

      "1:          \n"
      "ld1         {v0.16b, v1.16b}, [%[src_argb]], #32 \n"
      "subs        %w2, %w2, #8                  \n"  // 8 processed per loop.

      "movi        v16.4s, #0                    \n"
      "movi        v17.4s, #0                    \n"
      "movi        v18.4s, #0                    \n"
      "movi        v19.4s, #0                    \n"
      "movi        v20.4s, #0                    \n"
      "movi        v21.4s, #0                    \n"
      "movi        v22.4s, #0                    \n"
      "movi        v23.4s, #0                    \n"

      "prfm        pldl1keep, [%[src_argb], 448] \n"

      "sudot       v16.4s, v31.16b, v0.4b[0]     \n"
      "sudot       v17.4s, v31.16b, v0.4b[1]     \n"
      "sudot       v18.4s, v31.16b, v0.4b[2]     \n"
      "sudot       v19.4s, v31.16b, v0.4b[3]     \n"
      "sudot       v20.4s, v31.16b, v1.4b[0]     \n"
      "sudot       v21.4s, v31.16b, v1.4b[1]     \n"
      "sudot       v22.4s, v31.16b, v1.4b[2]     \n"
      "sudot       v23.4s, v31.16b, v1.4b[3]     \n"

      "shrn        v16.4h, v16.4s, #6            \n"
      "shrn        v18.4h, v18.4s, #6            \n"
      "shrn        v20.4h, v20.4s, #6            \n"
      "shrn        v22.4h, v22.4s, #6            \n"
      "shrn2       v16.8h, v17.4s, #6            \n"
      "shrn2       v18.8h, v19.4s, #6            \n"
      "shrn2       v20.8h, v21.4s, #6            \n"
      "shrn2       v22.8h, v23.4s, #6            \n"

      "uqxtn       v16.8b, v16.8h                \n"
      "uqxtn       v18.8b, v18.8h                \n"
      "uqxtn       v20.8b, v20.8h                \n"
      "uqxtn       v22.8b, v22.8h                \n"

      "stp         d16, d18, [%[dst_argb]], #16  \n"
      "stp         d20, d22, [%[dst_argb]], #16  \n"
      "b.gt        1b                            \n"
      : [src_argb] "+r"(src_argb),      // %[src_argb]
        [dst_argb] "+r"(dst_argb),      // %[dst_argb]
        [width] "+r"(width)             // %[width]
      : [matrix_argb] "r"(matrix_argb)  // %[matrix_argb]
      : "cc", "memory", "v0", "v1", "v16", "v17", "v18", "v19", "v20", "v21",
        "v22", "v23", "v31");
}

// Multiply 2 rows of ARGB pixels together, 8 pixels at a time.
void ARGBMultiplyRow_NEON(const uint8_t* src_argb,
                          const uint8_t* src_argb1,
                          uint8_t* dst_argb,
                          int width) {
  asm volatile(
      // 8 pixel loop.
      "1:          \n"
      "ld1         {v0.8b,v1.8b,v2.8b,v3.8b}, [%0], #32 \n"  // load 8 ARGB
      "ld1         {v4.8b,v5.8b,v6.8b,v7.8b}, [%1], #32 \n"  // load 8 more
      "subs        %w3, %w3, #8                  \n"  // 8 processed per loop.
      "umull       v0.8h, v0.8b, v4.8b           \n"  // multiply B
      "prfm        pldl1keep, [%0, 448]          \n"
      "umull       v1.8h, v1.8b, v5.8b           \n"  // multiply G
      "prfm        pldl1keep, [%1, 448]          \n"
      "umull       v2.8h, v2.8b, v6.8b           \n"  // multiply R
      "umull       v3.8h, v3.8b, v7.8b           \n"  // multiply A
      "rshrn       v0.8b, v0.8h, #8              \n"  // 16 bit to 8 bit B
      "rshrn       v1.8b, v1.8h, #8              \n"  // 16 bit to 8 bit G
      "rshrn       v2.8b, v2.8h, #8              \n"  // 16 bit to 8 bit R
      "rshrn       v3.8b, v3.8h, #8              \n"  // 16 bit to 8 bit A
      "st1         {v0.8b,v1.8b,v2.8b,v3.8b}, [%2], #32 \n"  // store 8 ARGB
      "b.gt        1b                            \n"
      : "+r"(src_argb),   // %0
        "+r"(src_argb1),  // %1
        "+r"(dst_argb),   // %2
        "+r"(width)       // %3
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}

// Add 2 rows of ARGB pixels together, 8 pixels at a time.
void ARGBAddRow_NEON(const uint8_t* src_argb,
                     const uint8_t* src_argb1,
                     uint8_t* dst_argb,
                     int width) {
  asm volatile(
      // 8 pixel loop.
      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 8 ARGB
      "ldp         q4, q5, [%1], #32             \n"  // load 8 more
      "subs        %w3, %w3, #8                  \n"  // 8 processed per loop.
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "uqadd       v0.16b, v0.16b, v4.16b        \n"
      "uqadd       v1.16b, v1.16b, v5.16b        \n"
      "stp         q0, q1, [%2], #32             \n"  // store 8 ARGB
      "b.gt        1b                            \n"
      : "+r"(src_argb),   // %0
        "+r"(src_argb1),  // %1
        "+r"(dst_argb),   // %2
        "+r"(width)       // %3
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}

// Subtract 2 rows of ARGB pixels, 8 pixels at a time.
void ARGBSubtractRow_NEON(const uint8_t* src_argb,
                          const uint8_t* src_argb1,
                          uint8_t* dst_argb,
                          int width) {
  asm volatile(
      // 8 pixel loop.
      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 8 ARGB
      "ldp         q4, q5, [%1], #32             \n"  // load 8 more
      "subs        %w3, %w3, #8                  \n"  // 8 processed per loop.
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "uqsub       v0.16b, v0.16b, v4.16b        \n"
      "uqsub       v1.16b, v1.16b, v5.16b        \n"
      "stp         q0, q1, [%2], #32             \n"  // store 8 ARGB
      "b.gt        1b                            \n"
      : "+r"(src_argb),   // %0
        "+r"(src_argb1),  // %1
        "+r"(dst_argb),   // %2
        "+r"(width)       // %3
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}

// Blend 32 pixels at a time.
// dst = (((a) * src0) + ((255 - a) * src1) + 255) >> 8
void BlendPlaneRow_NEON(const uint8_t* src0,
                        const uint8_t* src1,
                        const uint8_t* alpha,
                        uint8_t* dst,
                        int width) {
  asm volatile(
      "movi        v15.8h, #255                  \n"
      "subs        %w4, %w4, #32                 \n"
      "blt         19f                           \n"
      "1:          \n"
      "ld1         {v0.16b, v1.16b}, [%0], #32   \n"  // load 32 src0
      "ld1         {v2.16b, v3.16b}, [%1], #32   \n"  // load 32 src1
      "ld1         {v4.16b, v5.16b}, [%2], #32   \n"  // load 32 alpha
      "subs        %w4, %w4, #32                 \n"  // 32 processed per loop
      "mvn         v6.16b, v4.16b                \n"  // 255 - alpha0
      "mvn         v7.16b, v5.16b                \n"  // 255 - alpha1
      "umull       v8.8h, v0.8b, v4.8b           \n"  // low src0 * alpha
      "prfm        pldl1keep, [%0, 448]          \n"
      "umull2      v9.8h, v0.16b, v4.16b         \n"  // high src0 * alpha
      "prfm        pldl1keep, [%1, 448]          \n"
      "umull       v10.8h, v1.8b, v5.8b          \n"
      "prfm        pldl1keep, [%2, 448]          \n"
      "umull2      v11.8h, v1.16b, v5.16b        \n"
      "umlal       v8.8h, v2.8b, v6.8b           \n"  // low + src1 * (255 -
                                                      // alpha)
      "umlal2      v9.8h, v2.16b, v6.16b         \n"  // high + src1 * (255 -
                                                      // alpha)
      "umlal       v10.8h, v3.8b, v7.8b          \n"
      "umlal2      v11.8h, v3.16b, v7.16b        \n"
      "addhn       v0.8b, v8.8h, v15.8h          \n"  // (low + 255) >> 8
      "addhn       v1.8b, v9.8h, v15.8h          \n"  // (high + 255) >> 8
      "addhn       v2.8b, v10.8h, v15.8h         \n"
      "addhn       v3.8b, v11.8h, v15.8h         \n"
      "st1         {v0.8b, v1.8b, v2.8b, v3.8b}, [%3], #32 \n"  // store 32 dst
      "b.ge        1b                            \n"
      "19:         \n"
      "adds        %w4, %w4, #32                 \n"
      "b.le        99f                           \n"

      // 16 pixel tail
      "ld1         {v0.16b}, [%0], #16           \n"  // load 16 src0
      "ld1         {v1.16b}, [%1], #16           \n"  // load 16 src1
      "ld1         {v2.16b}, [%2], #16           \n"  // load 16 alpha
      "mvn         v3.16b, v2.16b                \n"  // 255 - alpha
      "umull       v4.8h, v0.8b, v2.8b           \n"  // low src0 * alpha
      "umull2      v5.8h, v0.16b, v2.16b         \n"  // high src0 * alpha
      "umlal       v4.8h, v1.8b, v3.8b           \n"  // low + src1 * (255 -
                                                      // alpha)
      "umlal2      v5.8h, v1.16b, v3.16b         \n"  // high + src1 * (255 -
                                                      // alpha)
      "addhn       v0.8b, v4.8h, v15.8h          \n"  // (low + 255) >> 8
      "addhn       v1.8b, v5.8h, v15.8h          \n"  // (high + 255) >> 8
      "st1         {v0.8b, v1.8b}, [%3], #16     \n"  // store 16 dst
      "99:         \n"
      : "+r"(src0), "+r"(src1), "+r"(alpha), "+r"(dst), "+r"(width)
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8",
        "v9", "v10", "v11", "v15");
}

// Adds Sobel X and Sobel Y and stores Sobel into ARGB.
// A = 255
// R = Sobel
// G = Sobel
// B = Sobel
void SobelRow_NEON(const uint8_t* src_sobelx,
                   const uint8_t* src_sobely,
                   uint8_t* dst_argb,
                   int width) {
  asm volatile(
      "movi        v3.8b, #255                   \n"  // alpha
      // 8 pixel loop.
      "1:          \n"
      "ld1         {v0.8b}, [%0], #8             \n"  // load 8 sobelx.
      "ld1         {v1.8b}, [%1], #8             \n"  // load 8 sobely.
      "subs        %w3, %w3, #8                  \n"  // 8 processed per loop.
      "uqadd       v0.8b, v0.8b, v1.8b           \n"  // add
      "prfm        pldl1keep, [%0, 448]          \n"
      "mov         v1.8b, v0.8b                  \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "mov         v2.8b, v0.8b                  \n"
      "st4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%2], #32 \n"  // store 8 ARGB
      "b.gt        1b                            \n"
      : "+r"(src_sobelx),  // %0
        "+r"(src_sobely),  // %1
        "+r"(dst_argb),    // %2
        "+r"(width)        // %3
      :
      : "cc", "memory", "v0", "v1", "v2", "v3");
}

// Adds Sobel X and Sobel Y and stores Sobel into plane.
void SobelToPlaneRow_NEON(const uint8_t* src_sobelx,
                          const uint8_t* src_sobely,
                          uint8_t* dst_y,
                          int width) {
  asm volatile(
      // 16 pixel loop.
      "1:          \n"
      "ld1         {v0.16b}, [%0], #16           \n"  // load 16 sobelx.
      "ld1         {v1.16b}, [%1], #16           \n"  // load 16 sobely.
      "subs        %w3, %w3, #16                 \n"  // 16 processed per loop.
      "prfm        pldl1keep, [%0, 448]          \n"
      "uqadd       v0.16b, v0.16b, v1.16b        \n"  // add
      "prfm        pldl1keep, [%1, 448]          \n"
      "st1         {v0.16b}, [%2], #16           \n"  // store 16 pixels.
      "b.gt        1b                            \n"
      : "+r"(src_sobelx),  // %0
        "+r"(src_sobely),  // %1
        "+r"(dst_y),       // %2
        "+r"(width)        // %3
      :
      : "cc", "memory", "v0", "v1");
}

// Mixes Sobel X, Sobel Y and Sobel into ARGB.
// A = 255
// R = Sobel X
// G = Sobel
// B = Sobel Y
void SobelXYRow_NEON(const uint8_t* src_sobelx,
                     const uint8_t* src_sobely,
                     uint8_t* dst_argb,
                     int width) {
  asm volatile(
      "movi        v3.8b, #255                   \n"  // alpha
      // 8 pixel loop.
      "1:          \n"
      "ld1         {v2.8b}, [%0], #8             \n"  // load 8 sobelx.
      "ld1         {v0.8b}, [%1], #8             \n"  // load 8 sobely.
      "subs        %w3, %w3, #8                  \n"  // 8 processed per loop.
      "prfm        pldl1keep, [%0, 448]          \n"
      "uqadd       v1.8b, v0.8b, v2.8b           \n"  // add
      "prfm        pldl1keep, [%1, 448]          \n"
      "st4         {v0.8b,v1.8b,v2.8b,v3.8b}, [%2], #32 \n"  // store 8 ARGB
      "b.gt        1b                            \n"
      : "+r"(src_sobelx),  // %0
        "+r"(src_sobely),  // %1
        "+r"(dst_argb),    // %2
        "+r"(width)        // %3
      :
      : "cc", "memory", "v0", "v1", "v2", "v3");
}

#ifdef HAS_COMPUTECUMULATIVESUMROW_NEON
void ComputeCumulativeSumRow_NEON(const uint8_t* row,
                                  int32_t* cumsum,
                                  const int32_t* previous_cumsum,
                                  int width) {
  asm volatile(
      "movi        v0.4s, #0                     \n"
      "movi        v1.16b, #0                    \n"
      "subs        %w3, %w3, #4                  \n"
      "b.lt        49f                           \n"

      // 4 pixel loop.
      "40:         \n"
      "ldr         q2, [%0], #16                 \n"
      "ldp         q16, q17, [%2]                \n"
      "ldp         q18, q19, [%2, #32]           \n"
      "add         %2, %2, #64                   \n"
      "ext         v3.16b, v1.16b, v2.16b, #12   \n"
      "uaddl       v4.8h, v2.8b, v3.8b           \n"
      "uaddl2      v5.8h, v2.16b, v3.16b         \n"
      "add         v5.8h, v5.8h, v4.8h           \n"
      "uaddw       v16.4s, v16.4s, v4.4h         \n"
      "uaddw2      v17.4s, v17.4s, v4.8h         \n"
      "uaddw       v18.4s, v18.4s, v5.4h         \n"
      "uaddw2      v19.4s, v19.4s, v5.8h         \n"
      "add         v16.4s, v16.4s, v0.4s         \n"
      "add         v17.4s, v17.4s, v0.4s         \n"
      "add         v18.4s, v18.4s, v0.4s         \n"
      "add         v19.4s, v19.4s, v0.4s         \n"
      "uaddw2      v0.4s, v0.4s, v5.8h           \n"
      "stp         q16, q17, [%1]                \n"
      "stp         q18, q19, [%1, #32]           \n"
      "add         %1, %1, #64                   \n"
      "subs        %w3, %w3, #4                  \n"
      "b.ge        40b                           \n"

      "49:         \n"
      "adds        %w3, %w3, #3                  \n"
      "b.lt        19f                           \n"

      // 1 pixel loop.
      "10:         \n"
      "ldr         s2, [%0], #4                  \n"
      "ldr         q16, [%2], #16                \n"
      "ushll       v2.8h, v2.8b, #0              \n"
      "uaddw       v0.4s, v0.4s, v2.4h           \n"
      "add         v16.4s, v16.4s, v0.4s         \n"
      "str         q16, [%1], #16                \n"
      "subs        %w3, %w3, #1                  \n"
      "b.ge        10b                           \n"

      "19:         \n"
      : "+r"(row),              // %0
        "+r"(cumsum),           // %1
        "+r"(previous_cumsum),  // %2
        "+r"(width)             // %3
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v16", "v17", "v18",
        "v19");
}
#endif  // HAS_COMPUTECUMULATIVESUMROW_NEON

#ifdef HAS_CUMULATIVESUMTOAVERAGEROW_NEON
void CumulativeSumToAverageRow_NEON(const int32_t* topleft,
                                    const int32_t* botleft,
                                    int width,
                                    int area,
                                    uint8_t* dst,
                                    int count) {
  const int32_t* topright;
  const int32_t* botright;
  int scale;
  asm volatile(
      "ucvtf       s4, %w7                       \n"
      "fmov        s5, #1.0                      \n"
      "fdiv        s4, s5, s4                    \n"
      "subs        %w3, %w3, #4                  \n"
      "b.lt        49f                           \n"
      "add         %4, %0, %8                    \n"
      "add         %5, %1, %8                    \n"
      "sub         %w6, %w7, #2                  \n"
      "cmp         %w6, #126                     \n"
      "b.hi        40f                           \n"
      "mov         %w6, #32767                   \n"
      "add         %w6, %w6, %w7                 \n"
      "udiv        %w6, %w6, %w7                 \n"
      "dup         v6.8h, %w6                    \n"

      // 4 pixel small loop.
      "4:          \n"
      "ldp         q0, q1, [%0]                  \n"
      "ldp         q2, q3, [%0, #32]             \n"
      "add         %0, %0, #64                   \n"
      "ldp         q16, q17, [%4]                \n"
      "ldp         q18, q19, [%4, #32]           \n"
      "add         %4, %4, #64                   \n"
      "ldp         q20, q21, [%1]                \n"
      "ldp         q22, q23, [%1, #32]           \n"
      "add         %1, %1, #64                   \n"
      "ldp         q24, q25, [%5]                \n"
      "ldp         q26, q27, [%5, #32]           \n"
      "add         %5, %5, #64                   \n"
      "sub         v0.4s, v0.4s, v16.4s          \n"
      "sub         v1.4s, v1.4s, v17.4s          \n"
      "sub         v2.4s, v2.4s, v18.4s          \n"
      "sub         v3.4s, v3.4s, v19.4s          \n"
      "sub         v24.4s, v24.4s, v20.4s        \n"
      "sub         v25.4s, v25.4s, v21.4s        \n"
      "sub         v26.4s, v26.4s, v22.4s        \n"
      "sub         v27.4s, v27.4s, v23.4s        \n"
      "add         v0.4s, v0.4s, v24.4s          \n"
      "add         v1.4s, v1.4s, v25.4s          \n"
      "add         v2.4s, v2.4s, v26.4s          \n"
      "add         v3.4s, v3.4s, v27.4s          \n"
      "uzp1        v0.8h, v0.8h, v1.8h           \n"
      "uzp1        v2.8h, v2.8h, v3.8h           \n"
      "sqdmulh     v0.8h, v0.8h, v6.8h           \n"
      "sqdmulh     v2.8h, v2.8h, v6.8h           \n"
      "uzp1        v0.16b, v0.16b, v2.16b        \n"
      "str         q0, [%2], #16                 \n"
      "subs        %w3, %w3, #4                  \n"
      "b.ge        4b                            \n"
      "b           49f                           \n"

      // 4 pixel loop.
      "40:         \n"
      "ldp         q0, q1, [%0]                  \n"
      "ldp         q2, q3, [%0, #32]             \n"
      "add         %0, %0, #64                   \n"
      "ldp         q16, q17, [%4]                \n"
      "ldp         q18, q19, [%4, #32]           \n"
      "add         %4, %4, #64                   \n"
      "ldp         q20, q21, [%1]                \n"
      "ldp         q22, q23, [%1, #32]           \n"
      "add         %1, %1, #64                   \n"
      "ldp         q24, q25, [%5]                \n"
      "ldp         q26, q27, [%5, #32]           \n"
      "add         %5, %5, #64                   \n"
      "sub         v0.4s, v0.4s, v16.4s          \n"
      "sub         v1.4s, v1.4s, v17.4s          \n"
      "sub         v2.4s, v2.4s, v18.4s          \n"
      "sub         v3.4s, v3.4s, v19.4s          \n"
      "sub         v24.4s, v24.4s, v20.4s        \n"
      "sub         v25.4s, v25.4s, v21.4s        \n"
      "sub         v26.4s, v26.4s, v22.4s        \n"
      "sub         v27.4s, v27.4s, v23.4s        \n"
      "add         v0.4s, v0.4s, v24.4s          \n"
      "add         v1.4s, v1.4s, v25.4s          \n"
      "add         v2.4s, v2.4s, v26.4s          \n"
      "add         v3.4s, v3.4s, v27.4s          \n"
      "scvtf       v0.4s, v0.4s                  \n"
      "scvtf       v1.4s, v1.4s                  \n"
      "scvtf       v2.4s, v2.4s                  \n"
      "scvtf       v3.4s, v3.4s                  \n"
      "fmul        v0.4s, v0.4s, v4.s[0]         \n"
      "fmul        v1.4s, v1.4s, v4.s[0]         \n"
      "fmul        v2.4s, v2.4s, v4.s[0]         \n"
      "fmul        v3.4s, v3.4s, v4.s[0]         \n"
      "fcvtzs      v0.4s, v0.4s                  \n"
      "fcvtzs      v1.4s, v1.4s                  \n"
      "fcvtzs      v2.4s, v2.4s                  \n"
      "fcvtzs      v3.4s, v3.4s                  \n"
      "uqxtn       v0.4h, v0.4s                  \n"
      "uqxtn2      v0.8h, v1.4s                  \n"
      "uqxtn       v2.4h, v2.4s                  \n"
      "uqxtn2      v2.8h, v3.4s                  \n"
      "uqxtn       v0.8b, v0.8h                  \n"
      "uqxtn2      v0.16b, v2.8h                 \n"
      "str         q0, [%2], #16                 \n"
      "subs        %w3, %w3, #4                  \n"
      "b.ge        40b                           \n"

      "49:         \n"
      "adds        %w3, %w3, #3                  \n"
      "b.lt        19f                           \n"

      // 1 pixel loop.
      "10:         \n"
      "ldr         q1, [%0, %8]                  \n"
      "ldr         q0, [%0], #16                 \n"
      "ldr         q3, [%1, %8]                  \n"
      "ldr         q2, [%1], #16                 \n"
      "sub         v0.4s, v0.4s, v1.4s           \n"
      "sub         v3.4s, v3.4s, v2.4s           \n"
      "add         v0.4s, v0.4s, v3.4s           \n"
      "scvtf       v0.4s, v0.4s                  \n"
      "fmul        v0.4s, v0.4s, v4.s[0]         \n"
      "fcvtzs      v0.4s, v0.4s                  \n"
      "uqxtn       v0.4h, v0.4s                  \n"
      "uqxtn       v0.8b, v0.8h                  \n"
      "str         s0, [%2], #4                  \n"
      "subs        %w3, %w3, #1                  \n"
      "b.ge        10b                           \n"
      "19:         \n"
      : "+r"(topleft),             // %0
        "+r"(botleft),             // %1
        "+r"(dst),                 // %2
        "+r"(count),               // %3
        "=&r"(topright),           // %4
        "=&r"(botright),           // %5
        "=&r"(scale)               // %6
      : "r"(area),                 // %7
        "r"((ptrdiff_t)width * 4)  // %8
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v16", "v17",
        "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27");
}
#endif  // HAS_CUMULATIVESUMTOAVERAGEROW_NEON

// SobelX as a matrix is
// -1  0  1
// -2  0  2
// -1  0  1
void SobelXRow_NEON(const uint8_t* src_y0,
                    const uint8_t* src_y1,
                    const uint8_t* src_y2,
                    uint8_t* dst_sobelx,
                    int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v0.8b}, [%0],%5              \n"  // top
      "ld1         {v1.8b}, [%0],%6              \n"
      "subs        %w4, %w4, #8                  \n"  // 8 pixels
      "usubl       v0.8h, v0.8b, v1.8b           \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "ld1         {v2.8b}, [%1],%5              \n"  // center * 2
      "ld1         {v3.8b}, [%1],%6              \n"
      "usubl       v1.8h, v2.8b, v3.8b           \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "add         v0.8h, v0.8h, v1.8h           \n"
      "add         v0.8h, v0.8h, v1.8h           \n"
      "ld1         {v2.8b}, [%2],%5              \n"  // bottom
      "ld1         {v3.8b}, [%2],%6              \n"
      "prfm        pldl1keep, [%2, 448]          \n"
      "usubl       v1.8h, v2.8b, v3.8b           \n"
      "add         v0.8h, v0.8h, v1.8h           \n"
      "abs         v0.8h, v0.8h                  \n"
      "uqxtn       v0.8b, v0.8h                  \n"
      "st1         {v0.8b}, [%3], #8             \n"  // store 8 sobelx
      "b.gt        1b                            \n"
      : "+r"(src_y0),                           // %0
        "+r"(src_y1),                           // %1
        "+r"(src_y2),                           // %2
        "+r"(dst_sobelx),                       // %3
        "+r"(width)                             // %4
      : "r"(2LL),                               // %5
        "r"(6LL)                                // %6
      : "cc", "memory", "v0", "v1", "v2", "v3"  // Clobber List
  );
}

// SobelY as a matrix is
// -1 -2 -1
//  0  0  0
//  1  2  1
void SobelYRow_NEON(const uint8_t* src_y0,
                    const uint8_t* src_y1,
                    uint8_t* dst_sobely,
                    int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v0.8b}, [%0],%4              \n"  // left
      "ld1         {v1.8b}, [%1],%4              \n"
      "subs        %w3, %w3, #8                  \n"  // 8 pixels
      "usubl       v0.8h, v0.8b, v1.8b           \n"
      "ld1         {v2.8b}, [%0],%4              \n"  // center * 2
      "ld1         {v3.8b}, [%1],%4              \n"
      "usubl       v1.8h, v2.8b, v3.8b           \n"
      "add         v0.8h, v0.8h, v1.8h           \n"
      "add         v0.8h, v0.8h, v1.8h           \n"
      "ld1         {v2.8b}, [%0],%5              \n"  // right
      "ld1         {v3.8b}, [%1],%5              \n"
      "usubl       v1.8h, v2.8b, v3.8b           \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "add         v0.8h, v0.8h, v1.8h           \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "abs         v0.8h, v0.8h                  \n"
      "uqxtn       v0.8b, v0.8h                  \n"
      "st1         {v0.8b}, [%2], #8             \n"  // store 8 sobely
      "b.gt        1b                            \n"
      : "+r"(src_y0),                           // %0
        "+r"(src_y1),                           // %1
        "+r"(dst_sobely),                       // %2
        "+r"(width)                             // %3
      : "r"(1LL),                               // %4
        "r"(6LL)                                // %5
      : "cc", "memory", "v0", "v1", "v2", "v3"  // Clobber List
  );
}

void HalfFloatRow_NEON(const uint16_t* src,
                       uint16_t* dst,
                       float scale,
                       int width) {
  asm volatile(
      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 16 shorts
      "subs        %w2, %w2, #16                 \n"  // 16 pixels per loop
      "uxtl        v2.4s, v0.4h                  \n"
      "uxtl        v4.4s, v1.4h                  \n"
      "uxtl2       v3.4s, v0.8h                  \n"
      "uxtl2       v5.4s, v1.8h                  \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "scvtf       v2.4s, v2.4s                  \n"
      "scvtf       v4.4s, v4.4s                  \n"
      "scvtf       v3.4s, v3.4s                  \n"
      "scvtf       v5.4s, v5.4s                  \n"
      "fmul        v2.4s, v2.4s, %3.s[0]         \n"  // * scale
      "fmul        v4.4s, v4.4s, %3.s[0]         \n"
      "fmul        v3.4s, v3.4s, %3.s[0]         \n"
      "fmul        v5.4s, v5.4s, %3.s[0]         \n"
      "fmul        v2.4s, v2.4s, %4.s[0]         \n"  // adjust exponent
      "fmul        v4.4s, v4.4s, %4.s[0]         \n"
      "fmul        v3.4s, v3.4s, %4.s[0]         \n"
      "fmul        v5.4s, v5.4s, %4.s[0]         \n"
      "uqshrn      v0.4h, v2.4s, #13             \n"  // isolate halffloat
      "uqshrn      v1.4h, v4.4s, #13             \n"
      "uqshrn2     v0.8h, v3.4s, #13             \n"
      "uqshrn2     v1.8h, v5.4s, #13             \n"
      "stp         q0, q1, [%1], #32             \n"  // store 16 fp16
      "b.gt        1b                            \n"
      : "+r"(src),              // %0
        "+r"(dst),              // %1
        "+r"(width)             // %2
      : "w"(scale),             // %3
        "w"(1.9259299444e-34f)  // %4  2^-112, see HalfFloatRow_C
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5");
}

void ByteToFloatRow_NEON(const uint8_t* src,
                         float* dst,
                         float scale,
                         int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v1.8b}, [%0], #8             \n"  // load 8 bytes
      "subs        %w2, %w2, #8                  \n"  // 8 pixels per loop
      "uxtl        v1.8h, v1.8b                  \n"  // 8 shorts
      "prfm        pldl1keep, [%0, 448]          \n"
      "uxtl        v2.4s, v1.4h                  \n"  // 8 ints
      "uxtl2       v3.4s, v1.8h                  \n"
      "scvtf       v2.4s, v2.4s                  \n"  // 8 floats
      "scvtf       v3.4s, v3.4s                  \n"
      "fmul        v2.4s, v2.4s, %3.s[0]         \n"  // scale
      "fmul        v3.4s, v3.4s, %3.s[0]         \n"
      "st1         {v2.16b, v3.16b}, [%1], #32   \n"  // store 8 floats
      "b.gt        1b                            \n"
      : "+r"(src),   // %0
        "+r"(dst),   // %1
        "+r"(width)  // %2
      : "w"(scale)   // %3
      : "cc", "memory", "v1", "v2", "v3");
}

// Convert FP16 Half Floats to FP32 Floats
void ConvertFP16ToFP32Row_NEON(const uint16_t* src,  // fp16
                               float* dst,
                               int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v1.8h}, [%0], #16            \n"  // load 8 halffloats
      "subs        %w2, %w2, #8                  \n"  // 8 floats per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "fcvtl       v2.4s, v1.4h                  \n"  // 8 floats
      "fcvtl2      v3.4s, v1.8h                  \n"
      "stp         q2, q3, [%1], #32             \n"  // store 8 floats
      "b.gt        1b                            \n"
      : "+r"(src),   // %0
        "+r"(dst),   // %1
        "+r"(width)  // %2
      :
      : "cc", "memory", "v1", "v2", "v3");
}

// Convert FP16 Half Floats to FP32 Floats
// Read a column and write a row
void ConvertFP16ToFP32Column_NEON(const uint16_t* src,  // fp16
                                  int src_stride,       // stride in elements
                                  float* dst,
                                  int width) {
  asm volatile(
      "subs        %w2, %w2, #8                  \n"  // Is there 8 rows?
      "b.lt        2f                            \n"
      "1:          \n"
      "ld1         {v0.h}[0], [%0], %3           \n"  // load 8 halffloats
      "ld1         {v0.h}[1], [%0], %3           \n"
      "ld1         {v0.h}[2], [%0], %3           \n"
      "ld1         {v0.h}[3], [%0], %3           \n"
      "ld1         {v1.h}[0], [%0], %3           \n"
      "ld1         {v1.h}[1], [%0], %3           \n"
      "ld1         {v1.h}[2], [%0], %3           \n"
      "ld1         {v1.h}[3], [%0], %3           \n"
      "subs        %w2, %w2, #8                  \n"  // 8 rows per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "fcvtl       v2.4s, v0.4h                  \n"  // 4 floats
      "fcvtl       v3.4s, v1.4h                  \n"  // 4 more floats
      "stp         q2, q3, [%1], #32             \n"  // store 8 floats
      "b.ge        1b                            \n"
      "2:          \n"
      "adds        %w2, %w2, #8                  \n"  // Restore remainder.
      "b.eq        3f                            \n"
      "4:          \n"
      "ld1         {v1.h}[0], [%0], %3           \n"  // load 1 halffloats
      "subs        %w2, %w2, #1                  \n"  // 1 floats per loop
      "fcvtl       v2.4s, v1.4h                  \n"  // 1 floats
      "str         s2, [%1], #4                  \n"  // store 1 floats
      "b.gt        4b                            \n"
      "3:          \n"
      : "+r"(src),                      // %0
        "+r"(dst),                      // %1
        "+r"(width)                     // %2
      : "r"((ptrdiff_t)src_stride * 2)  // %3
      : "cc", "memory", "v0", "v1", "v2", "v3");
}

// Convert FP32 Floats to FP16 Half Floats
void ConvertFP32ToFP16Row_NEON(const float* src,
                               uint16_t* dst,  // fp16
                               int width) {
  asm volatile(
      "1:          \n"
      "ldp         q2, q3, [%0], #32             \n"  // load 8 floats
      "subs        %w2, %w2, #8                  \n"  // 8 floats per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "fcvtn       v1.4h, v2.4s                  \n"  // 8 fp16 halffloats
      "fcvtn2      v1.8h, v3.4s                  \n"
      "str         q1, [%1], #16                 \n"  // store 8 fp16 halffloats
      "b.gt        1b                            \n"
      : "+r"(src),   // %0
        "+r"(dst),   // %1
        "+r"(width)  // %2
      :
      : "cc", "memory", "v1", "v2", "v3");
}

// filter 5 rows with 1, 4, 6, 4, 1 coefficients to produce 1 row.
void GaussCol_NEON(const uint16_t* src0,
                   const uint16_t* src1,
                   const uint16_t* src2,
                   const uint16_t* src3,
                   const uint16_t* src4,
                   uint32_t* dst,
                   int width) {
  asm volatile(
      "movi        v6.8h, #4                     \n"  // constant 4
      "movi        v7.8h, #6                     \n"  // constant 6

      "1:          \n"
      "ld1         {v1.8h}, [%0], #16            \n"  // load 8 samples, 5 rows
      "ld1         {v2.8h}, [%4], #16            \n"
      "subs        %w6, %w6, #8                  \n"  // 8 processed per loop
      "uaddl       v0.4s, v1.4h, v2.4h           \n"  // * 1
      "prfm        pldl1keep, [%0, 448]          \n"
      "uaddl2      v1.4s, v1.8h, v2.8h           \n"  // * 1
      "ld1         {v2.8h}, [%1], #16            \n"
      "umlal       v0.4s, v2.4h, v6.4h           \n"  // * 4
      "prfm        pldl1keep, [%1, 448]          \n"
      "umlal2      v1.4s, v2.8h, v6.8h           \n"  // * 4
      "ld1         {v2.8h}, [%2], #16            \n"
      "umlal       v0.4s, v2.4h, v7.4h           \n"  // * 6
      "prfm        pldl1keep, [%2, 448]          \n"
      "umlal2      v1.4s, v2.8h, v7.8h           \n"  // * 6
      "ld1         {v2.8h}, [%3], #16            \n"
      "umlal       v0.4s, v2.4h, v6.4h           \n"  // * 4
      "prfm        pldl1keep, [%3, 448]          \n"
      "umlal2      v1.4s, v2.8h, v6.8h           \n"  // * 4
      "st1         {v0.4s,v1.4s}, [%5], #32      \n"  // store 8 samples
      "prfm        pldl1keep, [%4, 448]          \n"
      "b.gt        1b                            \n"
      : "+r"(src0),  // %0
        "+r"(src1),  // %1
        "+r"(src2),  // %2
        "+r"(src3),  // %3
        "+r"(src4),  // %4
        "+r"(dst),   // %5
        "+r"(width)  // %6
      :
      : "cc", "memory", "v0", "v1", "v2", "v6", "v7");
}

// filter 5 rows with 1, 4, 6, 4, 1 coefficients to produce 1 row.
void GaussRow_NEON(const uint32_t* src, uint16_t* dst, int width) {
  const uint32_t* src1 = src + 1;
  const uint32_t* src2 = src + 2;
  const uint32_t* src3 = src + 3;
  asm volatile(
      "movi        v6.4s, #4                     \n"  // constant 4
      "movi        v7.4s, #6                     \n"  // constant 6

      "1:          \n"
      "ld1         {v0.4s,v1.4s,v2.4s}, [%0], %6 \n"  // load 12 source samples
      "subs        %w5, %w5, #8                  \n"  // 8 processed per loop
      "add         v0.4s, v0.4s, v1.4s           \n"  // * 1
      "add         v1.4s, v1.4s, v2.4s           \n"  // * 1
      "ld1         {v2.4s,v3.4s}, [%2], #32      \n"
      "mla         v0.4s, v2.4s, v7.4s           \n"  // * 6
      "mla         v1.4s, v3.4s, v7.4s           \n"  // * 6
      "ld1         {v2.4s,v3.4s}, [%1], #32      \n"
      "ld1         {v4.4s,v5.4s}, [%3], #32      \n"
      "add         v2.4s, v2.4s, v4.4s           \n"  // add rows for * 4
      "add         v3.4s, v3.4s, v5.4s           \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "mla         v0.4s, v2.4s, v6.4s           \n"  // * 4
      "mla         v1.4s, v3.4s, v6.4s           \n"  // * 4
      "uqrshrn     v0.4h, v0.4s, #8              \n"  // round and pack
      "uqrshrn2    v0.8h, v1.4s, #8              \n"
      "st1         {v0.8h}, [%4], #16            \n"  // store 8 samples
      "b.gt        1b                            \n"
      : "+r"(src),   // %0
        "+r"(src1),  // %1
        "+r"(src2),  // %2
        "+r"(src3),  // %3
        "+r"(dst),   // %4
        "+r"(width)  // %5
      : "r"(32LL)    // %6
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}

static const vecf32 kGaussCoefficients = {4.0f, 6.0f, 1.0f / 256.0f, 0.0f};

// filter 5 rows with 1, 4, 6, 4, 1 coefficients to produce 1 row.
void GaussCol_F32_NEON(const float* src0,
                       const float* src1,
                       const float* src2,
                       const float* src3,
                       const float* src4,
                       float* dst,
                       int width) {
  asm volatile(
      "ld2r        {v6.4s, v7.4s}, [%7]          \n"  // constants 4 and 6

      "1:          \n"
      "ld1         {v0.4s, v1.4s}, [%0], #32     \n"  // load 8 samples, 5 rows
      "ld1         {v2.4s, v3.4s}, [%1], #32     \n"
      "subs        %w6, %w6, #8                  \n"  // 8 processed per loop
      "fmla        v0.4s, v2.4s, v6.4s           \n"  // * 4
      "ld1         {v4.4s, v5.4s}, [%2], #32     \n"
      "fmla        v1.4s, v3.4s, v6.4s           \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "fmla        v0.4s, v4.4s, v7.4s           \n"  // * 6
      "ld1         {v2.4s, v3.4s}, [%3], #32     \n"
      "fmla        v1.4s, v5.4s, v7.4s           \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "fmla        v0.4s, v2.4s, v6.4s           \n"  // * 4
      "ld1         {v4.4s, v5.4s}, [%4], #32     \n"
      "fmla        v1.4s, v3.4s, v6.4s           \n"
      "prfm        pldl1keep, [%2, 448]          \n"
      "fadd        v0.4s, v0.4s, v4.4s           \n"  // * 1
      "prfm        pldl1keep, [%3, 448]          \n"
      "fadd        v1.4s, v1.4s, v5.4s           \n"
      "prfm        pldl1keep, [%4, 448]          \n"
      "st1         {v0.4s, v1.4s}, [%5], #32     \n"  // store 8 samples
      "b.gt        1b                            \n"
      : "+r"(src0),               // %0
        "+r"(src1),               // %1
        "+r"(src2),               // %2
        "+r"(src3),               // %3
        "+r"(src4),               // %4
        "+r"(dst),                // %5
        "+r"(width)               // %6
      : "r"(&kGaussCoefficients)  // %7
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}

// filter 5 rows with 1, 4, 6, 4, 1 coefficients to produce 1 row.
void GaussRow_F32_NEON(const float* src, float* dst, int width) {
  asm volatile(
      "ld3r        {v6.4s, v7.4s, v8.4s}, [%3]   \n"  // constants 4, 6, 1/256

      "1:          \n"
      "ld1         {v0.4s, v1.4s, v2.4s}, [%0], %4 \n"  // load 12 samples, 5
                                                        // rows
      "subs        %w2, %w2, #8                  \n"    // 8 processed per loop
      "fadd        v0.4s, v0.4s, v1.4s           \n"    // * 1
      "ld1         {v4.4s, v5.4s}, [%0], %5      \n"
      "fadd        v1.4s, v1.4s, v2.4s           \n"
      "fmla        v0.4s, v4.4s, v7.4s           \n"  // * 6
      "ld1         {v2.4s, v3.4s}, [%0], %4      \n"
      "fmla        v1.4s, v5.4s, v7.4s           \n"
      "ld1         {v4.4s, v5.4s}, [%0], %6      \n"
      "fadd        v2.4s, v2.4s, v4.4s           \n"
      "fadd        v3.4s, v3.4s, v5.4s           \n"
      "fmla        v0.4s, v2.4s, v6.4s           \n"  // * 4
      "fmla        v1.4s, v3.4s, v6.4s           \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "fmul        v0.4s, v0.4s, v8.4s           \n"  // / 256
      "fmul        v1.4s, v1.4s, v8.4s           \n"
      "st1         {v0.4s, v1.4s}, [%1], #32     \n"  // store 8 samples
      "b.gt        1b                            \n"
      : "+r"(src),                 // %0
        "+r"(dst),                 // %1
        "+r"(width)                // %2
      : "r"(&kGaussCoefficients),  // %3
        "r"(8LL),                  // %4
        "r"(-4LL),                 // %5
        "r"(20LL)                  // %6
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8");
}

#if defined(LIBYUV_USE_ST3)
// Convert biplanar NV21 to packed YUV24
void NV21ToYUV24Row_NEON(const uint8_t* src_y,
                         const uint8_t* src_vu,
                         uint8_t* dst_yuv24,
                         int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v2.16b}, [%0], #16           \n"  // load 16 Y values
      "ld2         {v0.8b, v1.8b}, [%1], #16     \n"  // load 8 VU values
      "subs        %w3, %w3, #16                 \n"  // 16 pixels per loop
      "zip1        v0.16b, v0.16b, v0.16b        \n"  // replicate V values
      "prfm        pldl1keep, [%0, 448]          \n"
      "zip1        v1.16b, v1.16b, v1.16b        \n"  // replicate U values
      "prfm        pldl1keep, [%1, 448]          \n"
      "st3         {v0.16b,v1.16b,v2.16b}, [%2], #48 \n"  // store 16 YUV pixels
      "b.gt        1b                            \n"
      : "+r"(src_y),      // %0
        "+r"(src_vu),     // %1
        "+r"(dst_yuv24),  // %2
        "+r"(width)       // %3
      :
      : "cc", "memory", "v0", "v1", "v2");
}
#else
static const uvec8 kYUV24Shuffle[3] = {
    {16, 17, 0, 16, 17, 1, 18, 19, 2, 18, 19, 3, 20, 21, 4, 20},
    {21, 5, 22, 23, 6, 22, 23, 7, 24, 25, 8, 24, 25, 9, 26, 27},
    {10, 26, 27, 11, 28, 29, 12, 28, 29, 13, 30, 31, 14, 30, 31, 15}};

// Convert biplanar NV21 to packed YUV24
// NV21 has VU in memory for chroma.
// YUV24 is VUY in memory
void NV21ToYUV24Row_NEON(const uint8_t* src_y,
                         const uint8_t* src_vu,
                         uint8_t* dst_yuv24,
                         int width) {
  asm volatile(
      "ld1         {v5.16b,v6.16b,v7.16b}, [%4]  \n"  // 3 shuffler constants
      "1:          \n"
      "ld1         {v0.16b}, [%0], #16           \n"    // load 16 Y values
      "ld1         {v1.16b}, [%1], #16           \n"    // load 8 VU values
      "subs        %w3, %w3, #16                 \n"    // 16 pixels per loop
      "tbl         v2.16b, {v0.16b,v1.16b}, v5.16b \n"  // weave into YUV24
      "prfm        pldl1keep, [%0, 448]          \n"
      "tbl         v3.16b, {v0.16b,v1.16b}, v6.16b \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "tbl         v4.16b, {v0.16b,v1.16b}, v7.16b \n"
      "st1         {v2.16b,v3.16b,v4.16b}, [%2], #48 \n"  // store 16 YUV pixels
      "b.gt        1b                            \n"
      : "+r"(src_y),            // %0
        "+r"(src_vu),           // %1
        "+r"(dst_yuv24),        // %2
        "+r"(width)             // %3
      : "r"(&kYUV24Shuffle[0])  // %4
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}
#endif  // LIBYUV_USE_ST3

// Note ST2 8b version is faster than zip+ST1

// AYUV is VUYA in memory.  UV for NV12 is UV order in memory.
void AYUVToUVRow_NEON(const uint8_t* src_ayuv,
                      int src_stride_ayuv,
                      uint8_t* dst_uv,
                      int width) {
  const uint8_t* src_ayuv_1 = src_ayuv + src_stride_ayuv;
  asm volatile(

      "1:          \n"
      "ld4         {v0.16b,v1.16b,v2.16b,v3.16b}, [%0], #64 \n"  // load 16 ayuv
      "subs        %w3, %w3, #16                 \n"  // 16 processed per loop.
      "uaddlp      v0.8h, v0.16b                 \n"  // V 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%0, 448]          \n"
      "uaddlp      v1.8h, v1.16b                 \n"  // U 16 bytes -> 8 shorts.
      "ld4         {v4.16b,v5.16b,v6.16b,v7.16b}, [%1], #64 \n"  // load next 16
      "uadalp      v0.8h, v4.16b                 \n"  // V 16 bytes -> 8 shorts.
      "uadalp      v1.8h, v5.16b                 \n"  // U 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%1, 448]          \n"
      "uqrshrn     v3.8b, v0.8h, #2              \n"  // 2x2 average
      "uqrshrn     v2.8b, v1.8h, #2              \n"
      "st2         {v2.8b,v3.8b}, [%2], #16      \n"  // store 8 pixels UV.
      "b.gt        1b                            \n"
      : "+r"(src_ayuv),    // %0
        "+r"(src_ayuv_1),  // %1
        "+r"(dst_uv),      // %2
        "+r"(width)        // %3
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}

void AYUVToVURow_NEON(const uint8_t* src_ayuv,
                      int src_stride_ayuv,
                      uint8_t* dst_vu,
                      int width) {
  const uint8_t* src_ayuv_1 = src_ayuv + src_stride_ayuv;
  asm volatile(

      "1:          \n"
      "ld4         {v0.16b,v1.16b,v2.16b,v3.16b}, [%0], #64 \n"  // load 16 ayuv
      "subs        %w3, %w3, #16                 \n"  // 16 processed per loop.
      "uaddlp      v0.8h, v0.16b                 \n"  // V 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%0, 448]          \n"
      "uaddlp      v1.8h, v1.16b                 \n"  // U 16 bytes -> 8 shorts.
      "ld4         {v4.16b,v5.16b,v6.16b,v7.16b}, [%1], #64 \n"  // load next 16
      "uadalp      v0.8h, v4.16b                 \n"  // V 16 bytes -> 8 shorts.
      "uadalp      v1.8h, v5.16b                 \n"  // U 16 bytes -> 8 shorts.
      "prfm        pldl1keep, [%1, 448]          \n"
      "uqrshrn     v0.8b, v0.8h, #2              \n"  // 2x2 average
      "uqrshrn     v1.8b, v1.8h, #2              \n"
      "st2         {v0.8b,v1.8b}, [%2], #16      \n"  // store 8 pixels VU.
      "b.gt        1b                            \n"
      : "+r"(src_ayuv),    // %0
        "+r"(src_ayuv_1),  // %1
        "+r"(dst_vu),      // %2
        "+r"(width)        // %3
      :
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}

// Copy row of AYUV Y's into Y
void AYUVToYRow_NEON(const uint8_t* src_ayuv, uint8_t* dst_y, int width) {
  asm volatile(
      "1:          \n"
      "ld4         {v0.16b,v1.16b,v2.16b,v3.16b}, [%0], #64 \n"  // load 16
      "subs        %w2, %w2, #16                 \n"  // 16 pixels per loop
      "prfm        pldl1keep, [%0, 448]          \n"
      "st1         {v2.16b}, [%1], #16           \n"  // store 16 Y pixels
      "b.gt        1b                            \n"
      : "+r"(src_ayuv),  // %0
        "+r"(dst_y),     // %1
        "+r"(width)      // %2
      :
      : "cc", "memory", "v0", "v1", "v2", "v3");
}

// Convert UV plane of NV12 to VU of NV21.
void SwapUVRow_NEON(const uint8_t* src_uv, uint8_t* dst_vu, int width) {
  asm volatile(
      "1:          \n"
      "ld1         {v0.16b}, [%0], 16            \n"  // load 16 UV values
      "ld1         {v1.16b}, [%0], 16            \n"
      "subs        %w2, %w2, #16                 \n"  // 16 pixels per loop
      "rev16       v0.16b, v0.16b                \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "rev16       v1.16b, v1.16b                \n"
      "stp         q0, q1, [%1], 32              \n"  // store 16 VU pixels
      "b.gt        1b                            \n"
      : "+r"(src_uv),  // %0
        "+r"(dst_vu),  // %1
        "+r"(width)    // %2
      :
      : "cc", "memory", "v0", "v1");
}

void HalfMergeUVRow_NEON(const uint8_t* src_u,
                         int src_stride_u,
                         const uint8_t* src_v,
                         int src_stride_v,
                         uint8_t* dst_uv,
                         int width) {
  const uint8_t* src_u_1 = src_u + src_stride_u;
  const uint8_t* src_v_1 = src_v + src_stride_v;
  asm volatile(
      "1:          \n"
      "ld1         {v0.16b}, [%0], #16           \n"  // load 16 U values
      "ld1         {v1.16b}, [%2], #16           \n"  // load 16 V values
      "ld1         {v2.16b}, [%1], #16           \n"
      "ld1         {v3.16b}, [%3], #16           \n"
      "subs        %w5, %w5, #16                 \n"  // 16 src pixels per loop
      "uaddlp      v0.8h, v0.16b                 \n"  // half size
      "prfm        pldl1keep, [%0, 448]          \n"
      "uaddlp      v1.8h, v1.16b                 \n"
      "prfm        pldl1keep, [%2, 448]          \n"
      "uadalp      v0.8h, v2.16b                 \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "uadalp      v1.8h, v3.16b                 \n"
      "prfm        pldl1keep, [%3, 448]          \n"
      "uqrshrn     v0.8b, v0.8h, #2              \n"
      "uqrshrn     v1.8b, v1.8h, #2              \n"
      "st2         {v0.8b, v1.8b}, [%4], #16     \n"  // store 8 UV pixels
      "b.gt        1b                            \n"
      : "+r"(src_u),    // %0
        "+r"(src_u_1),  // %1
        "+r"(src_v),    // %2
        "+r"(src_v_1),  // %3
        "+r"(dst_uv),   // %4
        "+r"(width)     // %5
      :
      : "cc", "memory", "v0", "v1", "v2", "v3");
}

void HalfRow_NEON(const uint8_t* src_uv,
                  ptrdiff_t src_uv_stride,
                  uint8_t* dst_uv,
                  int width) {
  const uint8_t* src_uv1 = src_uv + src_uv_stride;
  asm volatile(
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"
      "ldp         q2, q3, [%1], #32             \n"
      "subs        %w3, %w3, #32                 \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "urhadd      v0.16b, v0.16b, v2.16b        \n"
      "urhadd      v1.16b, v1.16b, v3.16b        \n"
      "stp         q0, q1, [%2], #32             \n"
      "b.gt        1b                            \n"
      : "+r"(src_uv),   // %0
        "+r"(src_uv1),  // %1
        "+r"(dst_uv),   // %2
        "+r"(width)     // %3
      :
      : "memory", "cc", "v0", "v1", "v2", "v3");
}

void HalfRow_16_NEON(const uint16_t* src_uv,
                     ptrdiff_t src_uv_stride,
                     uint16_t* dst_uv,
                     int width) {
  const uint16_t* src_uv1 = src_uv + src_uv_stride;
  asm volatile(
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"
      "ldp         q2, q3, [%1], #32             \n"
      "subs        %w3, %w3, #16                 \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "urhadd      v0.8h, v0.8h, v2.8h           \n"
      "urhadd      v1.8h, v1.8h, v3.8h           \n"
      "stp         q0, q1, [%2], #32             \n"
      "b.gt        1b                            \n"
      : "+r"(src_uv),   // %0
        "+r"(src_uv1),  // %1
        "+r"(dst_uv),   // %2
        "+r"(width)     // %3
      :
      : "memory", "cc", "v0", "v1", "v2", "v3");
}

void HalfWidthRow_NEON(const uint8_t* src_ptr, uint8_t* dst_ptr, int width) {
  asm volatile(
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"
      "ldp         q2, q3, [%0], #32             \n"
      "subs        %w2, %w2, #32                 \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uzp1        v4.16b, v0.16b, v1.16b        \n"
      "uzp2        v0.16b, v0.16b, v1.16b        \n"
      "uzp1        v5.16b, v2.16b, v3.16b        \n"
      "uzp2        v2.16b, v2.16b, v3.16b        \n"
      "urhadd      v0.16b, v4.16b, v0.16b        \n"
      "urhadd      v1.16b, v5.16b, v2.16b        \n"
      "stp         q0, q1, [%1], #32             \n"
      "b.gt        1b                            \n"
      : "+r"(src_ptr),  // %0
        "+r"(dst_ptr),  // %1
        "+r"(width)     // %2
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5");
}

void HalfWidthRow_16_NEON(const uint16_t* src_ptr,
                          uint16_t* dst_ptr,
                          int width) {
  asm volatile(
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"
      "ldp         q2, q3, [%0], #32             \n"
      "subs        %w2, %w2, #16                 \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uzp1        v4.8h, v0.8h, v1.8h           \n"
      "uzp2        v0.8h, v0.8h, v1.8h           \n"
      "uzp1        v5.8h, v2.8h, v3.8h           \n"
      "uzp2        v2.8h, v2.8h, v3.8h           \n"
      "urhadd      v0.8h, v4.8h, v0.8h           \n"
      "urhadd      v1.8h, v5.8h, v2.8h           \n"
      "stp         q0, q1, [%1], #32             \n"
      "b.gt        1b                            \n"
      : "+r"(src_ptr),  // %0
        "+r"(dst_ptr),  // %1
        "+r"(width)     // %2
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5");
}

void HalfWidthUVRow_NEON(const uint8_t* src_uv, uint8_t* dst_uv, int width) {
  asm volatile(
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"
      "ldp         q2, q3, [%0], #32             \n"
      "subs        %w2, %w2, #16                 \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uzp1        v4.8h, v0.8h, v1.8h           \n"
      "uzp2        v0.8h, v0.8h, v1.8h           \n"
      "uzp1        v5.8h, v2.8h, v3.8h           \n"
      "uzp2        v2.8h, v2.8h, v3.8h           \n"
      "urhadd      v0.16b, v4.16b, v0.16b        \n"
      "urhadd      v1.16b, v5.16b, v2.16b        \n"
      "stp         q0, q1, [%1], #32             \n"
      "b.gt        1b                            \n"
      : "+r"(src_uv),  // %0
        "+r"(dst_uv),  // %1
        "+r"(width)    // %2
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5");
}

void HalfWidthUVRow_16_NEON(const uint16_t* src_uv,
                            uint16_t* dst_uv,
                            int width) {
  asm volatile(
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"
      "ldp         q2, q3, [%0], #32             \n"
      "subs        %w2, %w2, #8                  \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uzp1        v4.4s, v0.4s, v1.4s           \n"
      "uzp2        v0.4s, v0.4s, v1.4s           \n"
      "uzp1        v5.4s, v2.4s, v3.4s           \n"
      "uzp2        v2.4s, v2.4s, v3.4s           \n"
      "urhadd      v0.8h, v4.8h, v0.8h           \n"
      "urhadd      v1.8h, v5.8h, v2.8h           \n"
      "stp         q0, q1, [%1], #32             \n"
      "b.gt        1b                            \n"
      : "+r"(src_uv),  // %0
        "+r"(dst_uv),  // %1
        "+r"(width)    // %2
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5");
}

void HalfBoxRow_NEON(const uint8_t* src_ptr,
                     ptrdiff_t src_stride,
                     uint8_t* dst_ptr,
                     int width) {
  const uint8_t* src_ptr1 = src_ptr + src_stride;
  asm volatile(
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"
      "ldp         q2, q3, [%1], #32             \n"
      "subs        %w3, %w3, #16                 \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "uaddlp      v0.8h, v0.16b                 \n"
      "uaddlp      v1.8h, v1.16b                 \n"
      "uadalp      v0.8h, v2.16b                 \n"
      "uadalp      v1.8h, v3.16b                 \n"
      "rshrn       v0.8b, v0.8h, #2              \n"
      "rshrn       v1.8b, v1.8h, #2              \n"
      "stp         d0, d1, [%2], #16             \n"
      "b.gt        1b                            \n"
      : "+r"(src_ptr),   // %0
        "+r"(src_ptr1),  // %1
        "+r"(dst_ptr),   // %2
        "+r"(width)      // %3
      :
      : "memory", "cc", "v0", "v1", "v2", "v3");
}

void HalfBoxRow_16_NEON(const uint16_t* src_ptr,
                        ptrdiff_t src_stride,
                        uint16_t* dst_ptr,
                        int width) {
  const uint16_t* src_ptr1 = src_ptr + src_stride;
  asm volatile(
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"
      "ldp         q2, q3, [%1], #32             \n"
      "subs        %w3, %w3, #8                  \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "uaddlp      v0.4s, v0.8h                  \n"
      "uaddlp      v1.4s, v1.8h                  \n"
      "uadalp      v0.4s, v2.8h                  \n"
      "uadalp      v1.4s, v3.8h                  \n"
      "rshrn       v0.4h, v0.4s, #2              \n"
      "rshrn       v1.4h, v1.4s, #2              \n"
      "stp         d0, d1, [%2], #16             \n"
      "b.gt        1b                            \n"
      : "+r"(src_ptr),   // %0
        "+r"(src_ptr1),  // %1
        "+r"(dst_ptr),   // %2
        "+r"(width)      // %3
      :
      : "memory", "cc", "v0", "v1", "v2", "v3");
}

void HalfBoxUVRow_NEON(const uint8_t* src_uv,
                       ptrdiff_t src_stride_uv,
                       uint8_t* dst_uv,
                       int width) {
  const uint8_t* src_uv1 = src_uv + src_stride_uv;
  asm volatile(
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"
      "ldp         q2, q3, [%1], #32             \n"
      "subs        %w3, %w3, #8                  \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "uaddl       v4.8h, v0.8b, v2.8b           \n"
      "uaddl2      v5.8h, v0.16b, v2.16b         \n"
      "uaddl       v6.8h, v1.8b, v3.8b           \n"
      "uaddl2      v7.8h, v1.16b, v3.16b         \n"
      "addp        v4.4s, v4.4s, v5.4s           \n"
      "addp        v6.4s, v6.4s, v7.4s           \n"
      "rshrn       v0.8b, v4.8h, #2              \n"
      "rshrn       v1.8b, v6.8h, #2              \n"
      "stp         d0, d1, [%2], #16             \n"
      "b.gt        1b                            \n"
      : "+r"(src_uv),   // %0
        "+r"(src_uv1),  // %1
        "+r"(dst_uv),   // %2
        "+r"(width)     // %3
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}

void HalfBoxUVRow_16_NEON(const uint16_t* src_uv,
                          ptrdiff_t src_stride_uv,
                          uint16_t* dst_uv,
                          int width) {
  const uint16_t* src_uv1 = src_uv + src_stride_uv;
  asm volatile(
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"
      "ldp         q2, q3, [%1], #32             \n"
      "subs        %w3, %w3, #4                  \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "uaddl       v4.4s, v0.4h, v2.4h           \n"
      "uaddl2      v5.4s, v0.8h, v2.8h           \n"
      "uaddl       v6.4s, v1.4h, v3.4h           \n"
      "uaddl2      v7.4s, v1.8h, v3.8h           \n"
      "addp        v4.2d, v4.2d, v5.2d           \n"
      "addp        v6.2d, v6.2d, v7.2d           \n"
      "rshrn       v0.4h, v4.4s, #2              \n"
      "rshrn       v1.4h, v6.4s, #2              \n"
      "stp         d0, d1, [%2], #16             \n"
      "b.gt        1b                            \n"
      : "+r"(src_uv),   // %0
        "+r"(src_uv1),  // %1
        "+r"(dst_uv),   // %2
        "+r"(width)     // %3
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7");
}

void HalfUVRow_NEON(const uint8_t* src_u,
                    ptrdiff_t src_stride_u,
                    const uint8_t* src_v,
                    ptrdiff_t src_stride_v,
                    uint8_t* dst_uv,
                    int width) {
  const uint8_t* src_u_1 = src_u + src_stride_u;
  const uint8_t* src_v_1 = src_v + src_stride_v;
#if defined(LIBYUV_USE_ST2)
  asm volatile(
      "1:                                        \n"
      "ldr         q0, [%0], #16                 \n"  // load 16 U row 0
      "ldr         q2, [%1], #16                 \n"  // load 16 U row 1
      "ldr         q1, [%2], #16                 \n"  // load 16 V row 0
      "ldr         q3, [%3], #16                 \n"  // load 16 V row 1
      "subs        %w5, %w5, #16                 \n"  // 16 UV pixels per loop
      "urhadd      v0.16b, v0.16b, v2.16b        \n"
      "urhadd      v1.16b, v1.16b, v3.16b        \n"
      "st2         {v0.16b, v1.16b}, [%4], #32   \n"  // store 16 UV pixels
      "b.gt        1b                            \n"
      : "+r"(src_u),    // %0
        "+r"(src_u_1),  // %1
        "+r"(src_v),    // %2
        "+r"(src_v_1),  // %3
        "+r"(dst_uv),   // %4
        "+r"(width)     // %5
      :
      : "memory", "cc", "v0", "v1", "v2", "v3");
#else
  asm volatile(
      "1:                                        \n"
      "ldr         q0, [%0], #16                 \n"  // load 16 U row 0
      "ldr         q2, [%1], #16                 \n"  // load 16 U row 1
      "ldr         q1, [%2], #16                 \n"  // load 16 V row 0
      "ldr         q3, [%3], #16                 \n"  // load 16 V row 1
      "subs        %w5, %w5, #16                 \n"  // 16 UV pixels per loop
      "urhadd      v0.16b, v0.16b, v2.16b        \n"
      "urhadd      v1.16b, v1.16b, v3.16b        \n"
      "zip1        v2.16b, v0.16b, v1.16b        \n"
      "zip2        v3.16b, v0.16b, v1.16b        \n"
      "stp         q2, q3, [%4], #32             \n"  // store 16 UV pixels
      "b.gt        1b                            \n"
      : "+r"(src_u),    // %0
        "+r"(src_u_1),  // %1
        "+r"(src_v),    // %2
        "+r"(src_v_1),  // %3
        "+r"(dst_uv),   // %4
        "+r"(width)     // %5
      :
      : "memory", "cc", "v0", "v1", "v2", "v3");
#endif
}

void SplitUVRow_16_NEON(const uint16_t* src_uv,
                        uint16_t* dst_u,
                        uint16_t* dst_v,
                        int depth,
                        int width) {
  int shift = depth - 16;  // Negative for right shift.
  asm volatile(
      "dup         v2.8h, %w4                    \n"
      "1:          \n"
      "ld2         {v0.8h, v1.8h}, [%0], #32     \n"  // load 8 UV
      "subs        %w3, %w3, #8                  \n"  // 8 src pixels per loop
      "ushl        v0.8h, v0.8h, v2.8h           \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "ushl        v1.8h, v1.8h, v2.8h           \n"
      "st1         {v0.8h}, [%1], #16            \n"  // store 8 U pixels
      "st1         {v1.8h}, [%2], #16            \n"  // store 8 V pixels
      "b.gt        1b                            \n"
      : "+r"(src_uv),  // %0
        "+r"(dst_u),   // %1
        "+r"(dst_v),   // %2
        "+r"(width)    // %3
      : "r"(shift)     // %4
      : "memory", "cc", "v0", "v1", "v2");
}

void MultiplyRow_16_NEON(const uint16_t* src_y,
                         uint16_t* dst_y,
                         int scale,
                         int width) {
  asm volatile(
      "dup         v2.8h, %w3                    \n"
      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"
      "subs        %w2, %w2, #16                 \n"  // 16 src pixels per loop
      "mul         v0.8h, v0.8h, v2.8h           \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "mul         v1.8h, v1.8h, v2.8h           \n"
      "stp         q0, q1, [%1], #32             \n"  // store 16 pixels
      "b.gt        1b                            \n"
      : "+r"(src_y),  // %0
        "+r"(dst_y),  // %1
        "+r"(width)   // %2
      : "r"(scale)    // %3
      : "cc", "memory", "v0", "v1", "v2");
}

void DivideRow_16_NEON(const uint16_t* src_y,
                       uint16_t* dst_y,
                       int scale,
                       int width) {
  if (scale == 65536) {  // Divide by 1, so copy.
    if (src_y != dst_y) {
      CopyRow_16_C(src_y, dst_y, width);
    }
    return;
  }
  asm volatile(
      "dup         v4.8h, %w3                    \n"
      "1:          \n"
      "ldp         q2, q3, [%0], #32             \n"
      "subs        %w2, %w2, #16                 \n"  // 16 src pixels per loop
      "umull       v0.4s, v2.4h, v4.4h           \n"
      "umull2      v1.4s, v2.8h, v4.8h           \n"
      "umull       v2.4s, v3.4h, v4.4h           \n"
      "umull2      v3.4s, v3.8h, v4.8h           \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uzp2        v0.8h, v0.8h, v1.8h           \n"
      "uzp2        v1.8h, v2.8h, v3.8h           \n"
      "stp         q0, q1, [%1], #32             \n"  // store 16 pixels
      "b.gt        1b                            \n"
      : "+r"(src_y),  // %0
        "+r"(dst_y),  // %1
        "+r"(width)   // %2
      : "r"(scale)    // %3
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4");
}

// Use scale to convert lsb formats to msb, depending how many bits there are:
// 32768 = 9 bits = shr 1
// 16384 = 10 bits = shr 2
// 4096 = 12 bits = shr 4
// 256 = 16 bits = shr 8
void Convert16To8Row_NEON(const uint16_t* src_y,
                          uint8_t* dst_y,
                          int scale,
                          int width) {
  // 15 - clz(scale), + 8 to shift result into the high half of the lane to
  // saturate, then we can just use UZP2 to narrow rather than a pair of
  // saturating narrow instructions.
  const int shift = 23 - __builtin_clz((int32_t)scale);
  asm volatile(
      "dup         v2.8h, %w3                    \n"
      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"
      "subs        %w2, %w2, #16                 \n"  // 16 src pixels per loop
      "uqshl       v0.8h, v0.8h, v2.8h           \n"
      "uqshl       v1.8h, v1.8h, v2.8h           \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uzp2        v0.16b, v0.16b, v1.16b        \n"
      "str         q0, [%1], #16                 \n"  // store 16 pixels
      "b.gt        1b                            \n"
      : "+r"(src_y),  // %0
        "+r"(dst_y),  // %1
        "+r"(width)   // %2
      : "r"(shift)    // %3
      : "cc", "memory", "v0", "v1", "v2");
}

void HalfRow_16To8_NEON(const uint16_t* src_uv,
                        ptrdiff_t src_uv_stride,
                        uint8_t* dst_uv,
                        int scale,
                        int width) {
  const uint16_t* src_uv1 = src_uv + src_uv_stride;
  const int shift = 23 - __builtin_clz((int32_t)scale);
  asm volatile(
      "dup         v4.8h, %w4                    \n"
      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"
      "ldp         q2, q3, [%1], #32             \n"
      "subs        %w3, %w3, #16                 \n"
      "urhadd      v0.8h, v0.8h, v2.8h           \n"
      "urhadd      v1.8h, v1.8h, v3.8h           \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "uqshl       v0.8h, v0.8h, v4.8h           \n"
      "uqshl       v1.8h, v1.8h, v4.8h           \n"
      "uzp2        v0.16b, v0.16b, v1.16b        \n"
      "str         q0, [%2], #16                 \n"
      "b.gt        1b                            \n"
      : "+r"(src_uv),   // %0
        "+r"(src_uv1),  // %1
        "+r"(dst_uv),   // %2
        "+r"(width)     // %3
      : "r"(shift)      // %4
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4");
}

void HalfWidthRow_16To8_NEON(const uint16_t* src_uv,
                             ptrdiff_t src_uv_stride,
                             uint8_t* dst_uv,
                             int scale,
                             int width) {
  const uint16_t* src_uv1 = src_uv + src_uv_stride;
  const int shift = 23 - __builtin_clz((int32_t)scale);
  asm volatile(
      "dup         v4.8h, %w4                    \n"
      "1:          \n"
      "ldp         q0, q1, [%0], #32             \n"
      "ldp         q2, q3, [%1], #32             \n"
      "subs        %w3, %w3, #8                  \n"
      "uaddlp      v0.4s, v0.8h                  \n"
      "uaddlp      v1.4s, v1.8h                  \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uadalp      v0.4s, v2.8h                  \n"
      "uadalp      v1.4s, v3.8h                  \n"
      "prfm        pldl1keep, [%1, 448]          \n"
      "rshrn       v0.4h, v0.4s, #2              \n"
      "rshrn2      v0.8h, v1.4s, #2              \n"
      "uqshl       v0.8h, v0.8h, v4.8h           \n"
      "uzp2        v0.16b, v0.16b, v0.16b        \n"
      "str         d0, [%2], #8                  \n"
      "b.gt        1b                            \n"
      : "+r"(src_uv),   // %0
        "+r"(src_uv1),  // %1
        "+r"(dst_uv),   // %2
        "+r"(width)     // %3
      : "r"(shift)      // %4
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4");
}

// Use scale to convert J420 to I420
// scale parameter is 8.8 fixed point but limited to 0 to 255
// Function is based on DivideRow, but adds a bias
// Does not clamp
void Convert8To8Row_NEON(const uint8_t* src_y,
                         uint8_t* dst_y,
                         int scale,
                         int bias,
                         int width) {
  asm volatile(
      "dup         v4.16b, %w3                   \n"  // scale
      "dup         v5.16b, %w4                   \n"  // bias
      "1:          \n"
      "ldp         q2, q3, [%0], #32             \n"
      "subs        %w2, %w2, #32                 \n"  // 32 pixels per loop
      "umull       v0.8h, v2.8b, v4.8b           \n"
      "umull2      v1.8h, v2.16b, v4.16b         \n"
      "umull       v2.8h, v3.8b, v4.8b           \n"
      "umull2      v3.8h, v3.16b, v4.16b         \n"
      "prfm        pldl1keep, [%0, 448]          \n"
      "uzp2        v0.16b, v0.16b, v1.16b        \n"
      "uzp2        v1.16b, v2.16b, v3.16b        \n"
      "add         v0.16b, v0.16b, v5.16b        \n"  // add bias (16)
      "add         v1.16b, v1.16b, v5.16b        \n"
      "stp         q0, q1, [%1], #32             \n"  // store 32 pixels
      "b.gt        1b                            \n"
      : "+r"(src_y),  // %0
        "+r"(dst_y),  // %1
        "+r"(width)   // %2
      : "r"(scale),   // %3
        "r"(bias)     // %4
      : "cc", "memory", "v0", "v1", "v2", "v3", "v4", "v5");
}

// Use scale to convert lsb formats to msb, depending how many bits there are:
// 1024 = 10 bits
// 4096 = 12 bits
// 65536 = 16 bits
void Convert8To16Row_NEON(const uint8_t* src_y,
                          uint16_t* dst_y,
                          int bits,
                          int width) {
  // (src * 0x0101) >> (16 - bits).
  // Use negative shift for right shift with ushl.
  const int shift = bits - 16;
  asm volatile(
      "dup         v2.8h, %w[shift]                 \n"
      "1:          \n"
      "ldr         q0, [%[src]], #16                \n"
      "zip2        v1.16b, v0.16b, v0.16b           \n"
      "zip1        v0.16b, v0.16b, v0.16b           \n"
      "subs        %w[width], %w[width], #16        \n"
      "ushl        v1.8h, v1.8h, v2.8h              \n"
      "ushl        v0.8h, v0.8h, v2.8h              \n"
      "stp         q0, q1, [%[dst]], #32            \n"
      "b.ne        1b                               \n"
      : [src] "+r"(src_y),   // %[src]
        [dst] "+r"(dst_y),   // %[dst]
        [width] "+r"(width)  // %[width]
      : [shift] "r"(shift)   // %[shift]
      : "cc", "memory", "v0", "v1", "v2");
}

void CopyRow_16_NEON(const uint16_t* src, uint16_t* dst, int count) {
  asm volatile(
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"
      "subs        %w2, %w2, #16                 \n"  // 16 processed per loop
      "stp         q0, q1, [%1], #32             \n"
      "b.gt        1b                            \n"
      : "+r"(src),   // %0
        "+r"(dst),   // %1
        "+r"(count)  // %2
      :
      : "memory", "cc", "v0", "v1");
}

void MirrorRow_16_NEON(const uint16_t* src, uint16_t* dst, int width) {
  asm volatile(
      // Start at end of source row.
      "ld1         {v4.16b}, [%3]                \n"  // shuffler
      "add         %0, %0, %w2, sxtw #1          \n"
      "sub         %0, %0, #32                   \n"
      "1:                                        \n"
      "ldp         q0, q1, [%0], #-32            \n"  // src -= 32
      "subs        %w2, %w2, #16                 \n"  // 16 pixels per loop.
      "tbl         v2.16b, {v1.16b}, v4.16b      \n"
      "tbl         v3.16b, {v0.16b}, v4.16b      \n"
      "stp         q2, q3, [%1], #32             \n"  // dst += 32
      "b.gt        1b                            \n"
      : "+r"(src),              // %0
        "+r"(dst),              // %1
        "+r"(width)             // %2
      : "r"(&kShuffleMirrorUV)  // %3
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4");
}

void AR30ToARGBRow_NEON(const uint8_t* src_ar30, uint8_t* dst_argb, int width) {
  asm volatile(
      "movi        v16.4s, #0xff, lsl #8         \n"  // 0x0000ff00
      "movi        v17.4s, #0x0f, msl #16        \n"  // 0x000fffff
      "shl         v17.4s, v17.4s, #8            \n"  // 0x0fffff00
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 8 AR30 pixels
      "subs        %w2, %w2, #8                  \n"  // 8 pixels per loop
      "sri         v0.4s, v0.4s, #2              \n"
      "sri         v1.4s, v1.4s, #2              \n"
      "ushr        v2.4s, v0.4s, #2              \n"
      "ushr        v3.4s, v1.4s, #2              \n"
      "ushr        v4.4s, v0.4s, #4              \n"
      "ushr        v5.4s, v1.4s, #4              \n"
      "bit         v0.16b, v4.16b, v17.16b       \n"
      "bit         v1.16b, v5.16b, v17.16b       \n"
      "bit         v0.16b, v2.16b, v16.16b       \n"
      "bit         v1.16b, v3.16b, v16.16b       \n"
      "stp         q0, q1, [%1], #32             \n"  // store 8 ARGB pixels
      "b.gt        1b                            \n"
      : "+r"(src_ar30),  // %0
        "+r"(dst_argb),  // %1
        "+r"(width)      // %2
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v16", "v17");
}

void AR30ToABGRRow_NEON(const uint8_t* src_ar30, uint8_t* dst_abgr, int width) {
  asm volatile(
      "movi        v16.2d, #0x00ffff0000ffff00   \n"
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 8 AR30 pixels
      "subs        %w2, %w2, #8                  \n"  // 8 pixels per loop
      "sri         v0.4s, v0.4s, #2              \n"
      "sri         v1.4s, v1.4s, #2              \n"
      "ushr        v2.4s, v0.4s, #2              \n"
      "ushr        v3.4s, v1.4s, #2              \n"
      "sli         v2.4s, v0.4s, #16             \n"
      "sli         v3.4s, v1.4s, #16             \n"
      "sri         v0.4s, v0.4s, #4              \n"
      "sri         v1.4s, v1.4s, #4              \n"
      "sri         v0.4s, v0.4s, #16             \n"
      "sri         v1.4s, v1.4s, #16             \n"
      "bit         v0.16b, v2.16b, v16.16b       \n"
      "bit         v1.16b, v3.16b, v16.16b       \n"
      "stp         q0, q1, [%1], #32             \n"  // store 8 ABGR pixels
      "b.gt        1b                            \n"
      : "+r"(src_ar30),  // %0
        "+r"(dst_abgr),  // %1
        "+r"(width)      // %2
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v16");
}

void AR30ToAB30Row_NEON(const uint8_t* src_ar30, uint8_t* dst_ab30, int width) {
  asm volatile(
      "movi        v17.16b, #0xff                \n"
      "ushr        v17.4s, v17.4s, #22           \n"  // 0x000003ff
      "shl         v16.4s, v17.4s, #20           \n"  // 0x3ff00000
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 8 AR30 pixels
      "subs        %w2, %w2, #8                  \n"  // 8 pixels per loop
      "shl         v2.4s, v0.4s, #20             \n"
      "shl         v3.4s, v1.4s, #20             \n"
      "ushr        v4.4s, v0.4s, #20             \n"
      "ushr        v5.4s, v1.4s, #20             \n"
      "bit         v0.16b, v2.16b, v16.16b       \n"
      "bit         v1.16b, v3.16b, v16.16b       \n"
      "bit         v0.16b, v4.16b, v17.16b       \n"
      "bit         v1.16b, v5.16b, v17.16b       \n"
      "stp         q0, q1, [%1], #32             \n"  // store 8 AB30 pixels
      "b.gt        1b                            \n"
      : "+r"(src_ar30),  // %0
        "+r"(dst_ab30),  // %1
        "+r"(width)      // %2
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v16", "v17");
}

void ARGBCopyAlphaRow_NEON(const uint8_t* src, uint8_t* dst, int width) {
  asm volatile(
      "movi        v4.4s, #0xff, lsl #24         \n"  // 0xff000000
      "1:                                        \n"
      "ldp         q0, q1, [%0], #32             \n"  // load 8 src pixels
      "ldp         q2, q3, [%1]                  \n"  // load 8 dst pixels
      "subs        %w2, %w2, #8                  \n"  // 8 pixels per loop
      "bit         v2.16b, v0.16b, v4.16b        \n"
      "bit         v3.16b, v1.16b, v4.16b        \n"
      "stp         q2, q3, [%1], #32             \n"  // store 8 dst pixels
      "b.gt        1b                            \n"
      : "+r"(src),   // %0
        "+r"(dst),   // %1
        "+r"(width)  // %2
      :
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4");
}

void ARGBUnattenuateRow_NEON(const uint8_t* src_argb,
                             uint8_t* dst_argb,
                             int width) {
  uint64_t tmp;
  asm volatile(
      "movi        v16.4s, #0xff, lsl #24         \n"  // 0xff000000
      "subs        %w2, %w2, #4                  \n"
      "b.lt        2f                            \n"
      "1:                                        \n"
      "ldrb        %w3, [%0, #3]                 \n"
      "ldr         s4, [%4, %w3, uxtw #2]        \n"
      "ldrb        %w3, [%0, #7]                 \n"
      "ldr         s5, [%4, %w3, uxtw #2]        \n"
      "ldrb        %w3, [%0, #11]                \n"
      "ldr         s6, [%4, %w3, uxtw #2]        \n"
      "ldrb        %w3, [%0, #15]                \n"
      "ldr         s7, [%4, %w3, uxtw #2]        \n"
      "ldr         q0, [%0], #16                 \n"
      "subs        %w2, %w2, #4                  \n"
      "zip1        v1.16b, v0.16b, v0.16b        \n"
      "zip2        v2.16b, v0.16b, v0.16b        \n"
      "umull       v3.4s, v1.4h, v4.h[0]         \n"
      "umull2      v5.4s, v1.8h, v5.h[0]         \n"
      "umull       v6.4s, v2.4h, v6.h[0]         \n"
      "umull2      v7.4s, v2.8h, v7.h[0]         \n"
      "uzp2        v3.8h, v3.8h, v5.8h           \n"
      "uzp2        v6.8h, v6.8h, v7.8h           \n"
      "uqxtn       v1.8b, v3.8h                  \n"
      "uqxtn2      v1.16b, v6.8h                 \n"
      "bit         v1.16b, v0.16b, v16.16b       \n"
      "str         q1, [%1], #16                 \n"
      "b.ge        1b                            \n"
      "2:                                        \n"
      "adds        %w2, %w2, #4                  \n"
      "b.eq        99f                           \n"
      "3:                                        \n"
      "ldrb        %w3, [%0, #3]                 \n"
      "ldr         s4, [%4, %w3, uxtw #2]        \n"
      "ldr         s0, [%0], #4                  \n"
      "subs        %w2, %w2, #1                  \n"
      "zip1        v1.8b, v0.8b, v0.8b           \n"
      "umull       v3.4s, v1.4h, v4.h[0]         \n"
      "shrn        v3.4h, v3.4s, #16             \n"
      "uqxtn       v1.8b, v3.8h                  \n"
      "bit         v1.8b, v0.8b, v16.8b          \n"
      "str         s1, [%1], #4                  \n"
      "b.gt        3b                            \n"
      "99:                                       \n"
      : "+r"(src_argb),     // %0
        "+r"(dst_argb),     // %1
        "+r"(width),        // %2
        "=&r"(tmp)          // %3
      : "r"(fixed_invtbl8)  // %4
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16");
}

void ARGBPolynomialRow_NEON(const uint8_t* src_argb,
                            uint8_t* dst_argb,
                            const float* poly,
                            int width) {
  asm volatile(
      "ldp         q16, q17, [%3]                \n"  // c0, c1
      "ldp         q18, q19, [%3, #32]           \n"  // c2, c3
      "subs        %w2, %w2, #4                  \n"
      "b.lt        2f                            \n"
      "1:                                        \n"
      "ldr         q0, [%0], #16                 \n"  // load 4 pixels
      "subs        %w2, %w2, #4                  \n"
      "uxtl        v1.8h, v0.8b                  \n"
      "uxtl2       v3.8h, v0.16b                 \n"
      "uxtl        v0.4s, v1.4h                  \n"
      "uxtl2       v1.4s, v1.8h                  \n"
      "uxtl        v2.4s, v3.4h                  \n"
      "uxtl2       v3.4s, v3.8h                  \n"
      "ucvtf       v0.4s, v0.4s                  \n"  // x0
      "ucvtf       v1.4s, v1.4s                  \n"  // x1
      "ucvtf       v2.4s, v2.4s                  \n"  // x2
      "ucvtf       v3.4s, v3.4s                  \n"  // x3
      "fmul        v20.4s, v0.4s, v0.4s          \n"  // x0^2
      "fmul        v21.4s, v1.4s, v1.4s          \n"  // x1^2
      "fmul        v22.4s, v2.4s, v2.4s          \n"  // x2^2
      "fmul        v23.4s, v3.4s, v3.4s          \n"  // x3^2
      "fmul        v4.4s, v17.4s, v0.4s          \n"  // c1 * x0
      "fmul        v5.4s, v17.4s, v1.4s          \n"  // c1 * x1
      "fmul        v6.4s, v17.4s, v2.4s          \n"  // c1 * x2
      "fmul        v7.4s, v17.4s, v3.4s          \n"  // c1 * x3
      "fmul        v0.4s, v20.4s, v0.4s          \n"  // x0^3
      "fmul        v1.4s, v21.4s, v1.4s          \n"  // x1^3
      "fmul        v2.4s, v22.4s, v2.4s          \n"  // x2^3
      "fmul        v3.4s, v23.4s, v3.4s          \n"  // x3^3
      "fadd        v4.4s, v16.4s, v4.4s          \n"  // c0 + c1 * x0
      "fadd        v5.4s, v16.4s, v5.4s          \n"  // c0 + c1 * x1
      "fadd        v6.4s, v16.4s, v6.4s          \n"  // c0 + c1 * x2
      "fadd        v7.4s, v16.4s, v7.4s          \n"  // c0 + c1 * x3
      "fmla        v4.4s, v18.4s, v20.4s         \n"  // + c2 * x0^2
      "fmla        v5.4s, v18.4s, v21.4s         \n"  // + c2 * x1^2
      "fmla        v6.4s, v18.4s, v22.4s         \n"  // + c2 * x2^2
      "fmla        v7.4s, v18.4s, v23.4s         \n"  // + c2 * x3^2
      "fmla        v4.4s, v19.4s, v0.4s          \n"  // + c3 * x0^3
      "fmla        v5.4s, v19.4s, v1.4s          \n"  // + c3 * x1^3
      "fmla        v6.4s, v19.4s, v2.4s          \n"  // + c3 * x2^3
      "fmla        v7.4s, v19.4s, v3.4s          \n"  // + c3 * x3^3
      "fcvtzs      v4.4s, v4.4s                  \n"
      "fcvtzs      v5.4s, v5.4s                  \n"
      "fcvtzs      v6.4s, v6.4s                  \n"
      "fcvtzs      v7.4s, v7.4s                  \n"
      "sqxtn       v4.4h, v4.4s                  \n"
      "sqxtn2      v4.8h, v5.4s                  \n"
      "sqxtn       v6.4h, v6.4s                  \n"
      "sqxtn2      v6.8h, v7.4s                  \n"
      "sqxtun      v4.8b, v4.8h                  \n"
      "sqxtun2     v4.16b, v6.8h                 \n"
      "str         q4, [%1], #16                 \n"
      "b.ge        1b                            \n"
      "2:                                        \n"
      "adds        %w2, %w2, #4                  \n"
      "b.eq        3f                            \n"
      "ldr         d0, [%0], #8                  \n"  // load 2 pixels
      "uxtl        v0.8h, v0.8b                  \n"
      "uxtl        v1.4s, v0.4h                  \n"
      "uxtl2       v2.4s, v0.8h                  \n"
      "ucvtf       v1.4s, v1.4s                  \n"  // x0
      "ucvtf       v2.4s, v2.4s                  \n"  // x1
      "fmul        v5.4s, v1.4s, v1.4s           \n"  // x0^2
      "fmul        v6.4s, v2.4s, v2.4s           \n"  // x1^2
      "fmul        v3.4s, v17.4s, v1.4s          \n"  // c1 * x0
      "fmul        v4.4s, v17.4s, v2.4s          \n"  // c1 * x1
      "fmul        v1.4s, v5.4s, v1.4s           \n"  // x0^3
      "fmul        v2.4s, v6.4s, v2.4s           \n"  // x1^3
      "fadd        v3.4s, v16.4s, v3.4s          \n"  // c0 + c1 * x0
      "fadd        v4.4s, v16.4s, v4.4s          \n"  // c0 + c1 * x1
      "fmla        v3.4s, v18.4s, v5.4s          \n"  // + c2 * x0^2
      "fmla        v4.4s, v18.4s, v6.4s          \n"  // + c2 * x1^2
      "fmla        v3.4s, v19.4s, v1.4s          \n"  // + c3 * x0^3
      "fmla        v4.4s, v19.4s, v2.4s          \n"  // + c3 * x1^3
      "fcvtzs      v3.4s, v3.4s                  \n"
      "fcvtzs      v4.4s, v4.4s                  \n"
      "sqxtn       v3.4h, v3.4s                  \n"
      "sqxtn2      v3.8h, v4.4s                  \n"
      "sqxtun      v3.8b, v3.8h                  \n"
      "str         d3, [%1], #8                  \n"
      "3:                                        \n"
      : "+r"(src_argb),  // %0
        "+r"(dst_argb),  // %1
        "+r"(width)      // %2
      : "r"(poly)        // %3
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v16",
        "v17", "v18", "v19", "v20", "v21", "v22", "v23");
}

void ARGBColorTableRow_NEON(uint8_t* dst_argb,
                            const uint8_t* table_argb,
                            int width) {
  uint64_t b, g, r, a;
  asm volatile(
      "1:                                        \n"
      "ldr         %w5, [%0]                     \n"
      "and         %w2, %w5, #0xff               \n"
      "ubfx        %w3, %w5, #8, #8              \n"
      "ubfx        %w4, %w5, #16, #8             \n"
      "lsr         %w5, %w5, #24                 \n"
      "subs        %w1, %w1, #1                  \n"
      "ldr         %w2, [%6, %w2, uxtw #2]       \n"
      "ldr         %w3, [%6, %w3, uxtw #2]       \n"
      "ldr         %w4, [%6, %w4, uxtw #2]       \n"
      "ldr         %w5, [%6, %w5, uxtw #2]       \n"
      "bfi         %w3, %w2, #0, #8              \n"
      "lsr         %w4, %w4, #16                 \n"
      "bfi         %w5, %w4, #16, #8             \n"
      "bfi         %w5, %w3, #0, #16             \n"
      "str         %w5, [%0], #4                 \n"
      "b.gt        1b                            \n"
      : "+r"(dst_argb),  // %0
        "+r"(width),     // %1
        "=&r"(b),        // %2
        "=&r"(g),        // %3
        "=&r"(r),        // %4
        "=&r"(a)         // %5
      : "r"(table_argb)  // %6
      : "memory", "cc");
}

void RGBColorTableRow_NEON(uint8_t* dst_argb,
                           const uint8_t* table_argb,
                           int width) {
  uint64_t b, g, r, a;
  asm volatile(
      "1:                                        \n"
      "ldr         %w5, [%0]                     \n"
      "and         %w2, %w5, #0xff               \n"
      "ubfx        %w3, %w5, #8, #8              \n"
      "ubfx        %w4, %w5, #16, #8             \n"
      "subs        %w1, %w1, #1                  \n"
      "ldr         %w2, [%6, %w2, uxtw #2]       \n"
      "ldr         %w3, [%6, %w3, uxtw #2]       \n"
      "ldr         %w4, [%6, %w4, uxtw #2]       \n"
      "bfi         %w3, %w2, #0, #8              \n"
      "lsr         %w4, %w4, #16                 \n"
      "bfi         %w5, %w4, #16, #8             \n"
      "bfi         %w5, %w3, #0, #16             \n"
      "str         %w5, [%0], #4                 \n"
      "b.gt        1b                            \n"
      : "+r"(dst_argb),  // %0
        "+r"(width),     // %1
        "=&r"(b),        // %2
        "=&r"(g),        // %3
        "=&r"(r),        // %4
        "=&r"(a)         // %5
      : "r"(table_argb)  // %6
      : "memory", "cc");
}

static const uvec8 kLumaTblIdx = {1, 1, 1, 1, 3, 3, 3, 3,
                                  5, 5, 5, 5, 7, 7, 7, 7};

void ARGBLumaColorTableRow_NEON(const uint8_t* src_argb,
                                uint8_t* dst_argb,
                                int width,
                                const uint8_t* luma,
                                uint32_t lumacoeff) {
  uint64_t p0, p1, t0, t1;
  asm volatile(
      "dup         v4.4s, %w8                    \n"  // broadcast 4 byte coeffs
      "ldr         q5, [%9]                      \n"
      "movi        v6.4s, #0xff, lsl #24         \n"
      "1:                                        \n"
      "ldr         q0, [%0], #16                 \n"  // load 4 ARGB pixels
      "subs        %w2, %w2, #4                  \n"  // 4 pixels per loop
      "umull       v1.8h, v0.8b, v4.8b           \n"
      "umull2      v2.8h, v0.16b, v4.16b         \n"
      "addp        v1.8h, v1.8h, v2.8h           \n"
      "addp        v1.8h, v1.8h, v1.8h           \n"
      "bic         v1.8h, #0x80, lsl #8          \n"  // clear bit 15
      "tbl         v1.16b, {v1.16b}, v5.16b      \n"
      "zip2        v2.16b, v0.16b, v1.16b        \n"  // offsets pixels 2, 3
      "zip1        v1.16b, v0.16b, v1.16b        \n"  // offsets pixels 0, 1
      "umov        %3, v1.d[0]                   \n"
      "umov        %4, v1.d[1]                   \n"
      "add         %5, %7, %w3, uxth             \n"
      "ubfx        %6, %3, #16, #16              \n"
      "ldr         b3, [%5]                      \n"
      "add         %6, %7, %6                    \n"
      "ubfx        %5, %3, #32, #16              \n"
      "ld1         {v3.b}[1], [%6]               \n"
      "add         %5, %7, %5                    \n"
      "add         %6, %7, %w4, uxth             \n"
      "ld1         {v3.b}[2], [%5]               \n"
      "ld1         {v3.b}[4], [%6]               \n"
      "ubfx        %5, %4, #16, #16              \n"
      "ubfx        %6, %4, #32, #16              \n"
      "add         %5, %7, %5                    \n"
      "add         %6, %7, %6                    \n"
      "ld1         {v3.b}[5], [%5]               \n"
      "ld1         {v3.b}[6], [%6]               \n"
      "umov        %3, v2.d[0]                   \n"
      "umov        %4, v2.d[1]                   \n"
      "add         %5, %7, %w3, uxth             \n"
      "ubfx        %6, %3, #16, #16              \n"
      "ld1         {v3.b}[8], [%5]               \n"
      "add         %6, %7, %6                    \n"
      "ubfx        %5, %3, #32, #16              \n"
      "ld1         {v3.b}[9], [%6]               \n"
      "add         %5, %7, %5                    \n"
      "add         %6, %7, %w4, uxth             \n"
      "ld1         {v3.b}[10], [%5]              \n"
      "ld1         {v3.b}[12], [%6]              \n"
      "ubfx        %5, %4, #16, #16              \n"
      "ubfx        %6, %4, #32, #16              \n"
      "add         %5, %7, %5                    \n"
      "add         %6, %7, %6                    \n"
      "ld1         {v3.b}[13], [%5]              \n"
      "ld1         {v3.b}[14], [%6]              \n"
      "bit         v3.16b, v0.16b, v6.16b        \n"
      "str         q3, [%1], #16                 \n"
      "b.gt        1b                            \n"
      : "+r"(src_argb),    // %0
        "+r"(dst_argb),    // %1
        "+r"(width),       // %2
        "=&r"(p0),         // %3
        "=&r"(p1),         // %4
        "=&r"(t0),         // %5
        "=&r"(t1)          // %6
      : "r"(luma),         // %7
        "r"(lumacoeff),    // %8
        "r"(&kLumaTblIdx)  // %9
      : "memory", "cc", "v0", "v1", "v2", "v3", "v4", "v5", "v6");
}

#if defined(__clang__)
#pragma clang attribute pop
#elif defined(__GNUC__)
#pragma GCC pop_options
#endif

#endif  // !defined(LIBYUV_DISABLE_NEON) && defined(__aarch64__)

#ifdef __cplusplus
}  // extern "C"
}  // namespace libyuv
#endif
