/*
 *  Copyright 2015 The LibYuv Project Authors. All rights reserved.
 *
 *  Use of this source code is governed by a BSD-style license
 *  that can be found in the LICENSE file in the root of the source
 *  tree. An additional intellectual property rights grant can be found
 *  in the file PATENTS. All contributing project authors may
 *  be found in the AUTHORS file in the root of the source tree.
 */

#include "libyuv/rotate_row.h"
#include "libyuv/row.h"

#include <stddef.h>
#include <string.h>

#ifdef __cplusplus
namespace libyuv {
extern "C" {
#endif

// Note: every register written by an inline asm block (vector, general
// purpose, mask/predicate, "cc" for flags and "memory" for stores) must be
// listed in its clobber list, even when the ABI treats it as caller-saved.
// With LTO/LTCG the compiler may keep values live in any register across the
// asm statement, and other OS ABIs (e.g. Windows) differ in which registers
// are callee-saved. List "memory" first, then "cc", then registers.

// This module is for GCC and clang x86 and x64.
#if !defined(LIBYUV_DISABLE_X86) &&               \
    (defined(__x86_64__) || defined(__i386__)) && \
    !defined(LIBYUV_ENABLE_ROWWIN) &&             \
    (!defined(_MSC_VER) || defined(__clang__))

#if defined(HAS_TRANSPOSEWX8_SSE2) || defined(HAS_TRANSPOSEUVWX8_SSE2)
// Transpose 8x8 bytes using SSE2 (xmm0..xmm5). Outputs 4 rows to dst_a (even
// columns) and 4 rows to dst_b (odd columns). Width is a multiple of 8 bytes.
static void TransposeWx8_Byte_SSE2(const uint8_t* src,
                                   int src_stride,
                                   uint8_t* dst_a,
                                   int dst_stride_a,
                                   uint8_t* dst_b,
                                   int dst_stride_b,
                                   int byte_width) {
  const ptrdiff_t d_a = dst_stride_a;
  const ptrdiff_t d_b = dst_stride_b;
  uintptr_t temp;
  asm volatile(
      "1:                                          \n"
      "movq         (%[src]),%%xmm0                \n"
      "movq         (%[src],%[src_stride]),%%xmm1  \n"
      "lea          (%[src],%[src_stride],2),%[temp] \n"
      "lea          0x8(%[src]),%[src]             \n"
      "movq         (%[temp]),%%xmm2               \n"
      "movq         (%[temp],%[src_stride]),%%xmm3 \n"
      "lea          (%[temp],%[src_stride],2),%[temp] \n"

      "punpcklbw    %%xmm1,%%xmm0                  \n"
      "punpcklbw    %%xmm3,%%xmm2                  \n"
      "movdqa       %%xmm0,%%xmm1                  \n"
      "punpcklwd    %%xmm2,%%xmm0                  \n"
      "punpckhwd    %%xmm2,%%xmm1                  \n"

      "movq         (%[temp]),%%xmm2               \n"
      "movq         (%[temp],%[src_stride]),%%xmm3 \n"
      "lea          (%[temp],%[src_stride],2),%[temp] \n"
      "movq         (%[temp]),%%xmm4               \n"
      "movq         (%[temp],%[src_stride]),%%xmm5 \n"

      "punpcklbw    %%xmm3,%%xmm2                  \n"
      "punpcklbw    %%xmm5,%%xmm4                  \n"
      "movdqa       %%xmm2,%%xmm3                  \n"
      "punpcklwd    %%xmm4,%%xmm2                  \n"
      "punpckhwd    %%xmm4,%%xmm3                  \n"

      "movdqa       %%xmm0,%%xmm4                  \n"
      "punpckldq    %%xmm2,%%xmm0                  \n"
      "punpckhdq    %%xmm2,%%xmm4                  \n"
      "movdqa       %%xmm1,%%xmm5                  \n"
      "punpckldq    %%xmm3,%%xmm1                  \n"
      "punpckhdq    %%xmm3,%%xmm5                  \n"

      "movq         %%xmm0,(%[dst_a])              \n"
      "movhpd       %%xmm0,(%[dst_b])              \n"
      "add          %[dst_stride_a],%[dst_a]       \n"
      "add          %[dst_stride_b],%[dst_b]       \n"
      "movq         %%xmm4,(%[dst_a])              \n"
      "movhpd       %%xmm4,(%[dst_b])              \n"
      "add          %[dst_stride_a],%[dst_a]       \n"
      "add          %[dst_stride_b],%[dst_b]       \n"
      "movq         %%xmm1,(%[dst_a])              \n"
      "movhpd       %%xmm1,(%[dst_b])              \n"
      "add          %[dst_stride_a],%[dst_a]       \n"
      "add          %[dst_stride_b],%[dst_b]       \n"
      "movq         %%xmm5,(%[dst_a])              \n"
      "movhpd       %%xmm5,(%[dst_b])              \n"
      "add          %[dst_stride_a],%[dst_a]       \n"
      "add          %[dst_stride_b],%[dst_b]       \n"
      "subl         $0x8,%[width]                  \n"
      "jg           1b                             \n"
      : [src] "+r"(src), [dst_a] "+r"(dst_a), [dst_b] "+r"(dst_b),
#if defined(__i386__)
        [width] "+m"(byte_width),
#else
        [width] "+rm"(byte_width),
#endif
        [temp] "=&r"(temp)
      : [src_stride] "r"((ptrdiff_t)src_stride),
#if defined(__i386__)
        [dst_stride_a] "m"(d_a), [dst_stride_b] "m"(d_b)
#else
        [dst_stride_a] "rm"(d_a), [dst_stride_b] "rm"(d_b)
#endif
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5");
}
#endif  // defined(HAS_TRANSPOSEWX8_SSE2) || defined(HAS_TRANSPOSEUVWX8_SSE2)

#if defined(HAS_TRANSPOSEWX8_SSE2)
void TransposeWx8_SSE2(const uint8_t* src,
                       int src_stride,
                       uint8_t* dst,
                       int dst_stride,
                       int width) {
  TransposeWx8_Byte_SSE2(src, src_stride, dst, dst_stride * 2, dst + dst_stride,
                         dst_stride * 2, width);
}
#endif  // defined(HAS_TRANSPOSEWX8_SSE2)

#if defined(HAS_TRANSPOSEUVWX8_SSE2)
void TransposeUVWx8_SSE2(const uint8_t* src,
                         int src_stride,
                         uint8_t* dst_a,
                         int dst_stride_a,
                         uint8_t* dst_b,
                         int dst_stride_b,
                         int width) {
  TransposeWx8_Byte_SSE2(src, src_stride, dst_a, dst_stride_a, dst_b,
                         dst_stride_b, width * 2);
}
#endif  // defined(HAS_TRANSPOSEUVWX8_SSE2)

#if defined(HAS_TRANSPOSEWX8_AVX2) || defined(HAS_TRANSPOSEUVWX8_AVX2)
// Transpose 16x8 bytes using 2 lanes of AVX2. Source row r is in lane r / 4
// of ymm(r % 4). Byte and word unpacks produce 4-row column chunks in each
// lane; vperm2i128 + dword unpack join rows 0..3 and 4..7. Each 128-bit lane
// holds 8 bytes for dst_a (low 64 bits) and 8 bytes for dst_b (high 64 bits).
// Width is a multiple of 16 bytes.
static void TransposeWx8_Byte_AVX2(const uint8_t* src,
                                   int src_stride,
                                   uint8_t* dst_a,
                                   int dst_stride_a,
                                   uint8_t* dst_b,
                                   int dst_stride_b,
                                   int byte_width) {
  const ptrdiff_t d_a = dst_stride_a;
  const ptrdiff_t d_b = dst_stride_b;
  uintptr_t temp;
  asm volatile(
      "1:          \n"
      "vmovdqu     (%[src]),%%xmm0               \n"
      "vmovdqu     (%[src],%[src_stride]),%%xmm1 \n"
      "lea         (%[src],%[src_stride],2),%[temp] \n"
      "lea         0x10(%[src]),%[src]           \n"
      "vmovdqu     (%[temp]),%%xmm2              \n"
      "vmovdqu     (%[temp],%[src_stride]),%%xmm3 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vinserti128 $1,(%[temp]),%%ymm0,%%ymm0    \n"
      "vinserti128 $1,(%[temp],%[src_stride]),%%ymm1,%%ymm1 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vinserti128 $1,(%[temp]),%%ymm2,%%ymm2    \n"
      "vinserti128 $1,(%[temp],%[src_stride]),%%ymm3,%%ymm3 \n"

      "vpunpcklbw  %%ymm1,%%ymm0,%%ymm4          \n"
      "vpunpckhbw  %%ymm1,%%ymm0,%%ymm5          \n"
      "vpunpcklbw  %%ymm3,%%ymm2,%%ymm6          \n"
      "vpunpckhbw  %%ymm3,%%ymm2,%%ymm7          \n"

      "vpunpcklwd  %%ymm6,%%ymm4,%%ymm0          \n"
      "vpunpckhwd  %%ymm6,%%ymm4,%%ymm1          \n"
      "vpunpcklwd  %%ymm7,%%ymm5,%%ymm2          \n"
      "vpunpckhwd  %%ymm7,%%ymm5,%%ymm3          \n"

      "vperm2i128  $0x20,%%ymm1,%%ymm0,%%ymm4    \n"
      "vperm2i128  $0x31,%%ymm1,%%ymm0,%%ymm5    \n"
      "vperm2i128  $0x20,%%ymm3,%%ymm2,%%ymm6    \n"
      "vperm2i128  $0x31,%%ymm3,%%ymm2,%%ymm7    \n"

      "vpunpckldq  %%ymm5,%%ymm4,%%ymm0          \n"
      "vpunpckhdq  %%ymm5,%%ymm4,%%ymm1          \n"
      "vpunpckldq  %%ymm7,%%ymm6,%%ymm2          \n"
      "vpunpckhdq  %%ymm7,%%ymm6,%%ymm3          \n"

      "vmovq       %%xmm0,(%[dst_a])             \n"
      "vmovhpd     %%xmm0,(%[dst_b])             \n"
      "add         %[dst_stride_a],%[dst_a]      \n"
      "add         %[dst_stride_b],%[dst_b]      \n"
      "vmovq       %%xmm1,(%[dst_a])             \n"
      "vmovhpd     %%xmm1,(%[dst_b])             \n"
      "add         %[dst_stride_a],%[dst_a]      \n"
      "add         %[dst_stride_b],%[dst_b]      \n"
      "vextracti128 $1,%%ymm0,%%xmm4             \n"
      "vextracti128 $1,%%ymm1,%%xmm5             \n"
      "vmovq       %%xmm4,(%[dst_a])             \n"
      "vmovhpd     %%xmm4,(%[dst_b])             \n"
      "add         %[dst_stride_a],%[dst_a]      \n"
      "add         %[dst_stride_b],%[dst_b]      \n"
      "vmovq       %%xmm5,(%[dst_a])             \n"
      "vmovhpd     %%xmm5,(%[dst_b])             \n"
      "add         %[dst_stride_a],%[dst_a]      \n"
      "add         %[dst_stride_b],%[dst_b]      \n"
      "vmovq       %%xmm2,(%[dst_a])             \n"
      "vmovhpd     %%xmm2,(%[dst_b])             \n"
      "add         %[dst_stride_a],%[dst_a]      \n"
      "add         %[dst_stride_b],%[dst_b]      \n"
      "vmovq       %%xmm3,(%[dst_a])             \n"
      "vmovhpd     %%xmm3,(%[dst_b])             \n"
      "add         %[dst_stride_a],%[dst_a]      \n"
      "add         %[dst_stride_b],%[dst_b]      \n"
      "vextracti128 $1,%%ymm2,%%xmm6             \n"
      "vextracti128 $1,%%ymm3,%%xmm7             \n"
      "vmovq       %%xmm6,(%[dst_a])             \n"
      "vmovhpd     %%xmm6,(%[dst_b])             \n"
      "add         %[dst_stride_a],%[dst_a]      \n"
      "add         %[dst_stride_b],%[dst_b]      \n"
      "vmovq       %%xmm7,(%[dst_a])             \n"
      "vmovhpd     %%xmm7,(%[dst_b])             \n"
      "add         %[dst_stride_a],%[dst_a]      \n"
      "add         %[dst_stride_b],%[dst_b]      \n"
      "subl        $0x10,%[width]                \n"
      "jg          1b                            \n"
      "vzeroupper  \n"
      : [src] "+r"(src), [dst_a] "+r"(dst_a), [dst_b] "+r"(dst_b),
        [width] "+rm"(byte_width), [temp] "=&r"(temp)
      : [src_stride] "r"((ptrdiff_t)src_stride),
        [dst_stride_a] "rm"(d_a),
        [dst_stride_b] "rm"(d_b)
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6",
        "xmm7");
}
#endif  // defined(HAS_TRANSPOSEWX8_AVX2) || defined(HAS_TRANSPOSEUVWX8_AVX2)

#if defined(HAS_TRANSPOSEWX8_AVX2)
void TransposeWx8_AVX2(const uint8_t* src,
                       int src_stride,
                       uint8_t* dst,
                       int dst_stride,
                       int width) {
  TransposeWx8_Byte_AVX2(src, src_stride, dst, dst_stride * 2, dst + dst_stride,
                         dst_stride * 2, width);
}
#endif  // defined(HAS_TRANSPOSEWX8_AVX2)

#if defined(HAS_TRANSPOSEUVWX8_AVX2)
void TransposeUVWx8_AVX2(const uint8_t* src,
                         int src_stride,
                         uint8_t* dst_a,
                         int dst_stride_a,
                         uint8_t* dst_b,
                         int dst_stride_b,
                         int width) {
  TransposeWx8_Byte_AVX2(src, src_stride, dst_a, dst_stride_a, dst_b,
                         dst_stride_b, width * 2);
}
#endif  // defined(HAS_TRANSPOSEUVWX8_AVX2)

#if defined(HAS_TRANSPOSEWX16_AVX512BW) || defined(HAS_TRANSPOSEUVWX16_AVX512BW)
// Dword permutes to gather 16 rows of a column from 4 lanes.
static const uint32_t kPermdTranspose_AVX512BW[32] = {
    0, 4, 8, 12, 2, 6, 10, 14, 16, 20, 24, 28, 18, 22, 26, 30,
    1, 5, 9, 13, 3, 7, 11, 15, 17, 21, 25, 29, 19, 23, 27, 31};

// Transpose 16x16 bytes held in 4 lanes of 4 zmm registers.
// Source row r is in lane r / 4 of zmm(r % 4). Outputs zmm0..zmm3 are 16
// destination rows, lane n of zmm0/zmm2 for dst_a and lane n of zmm1/zmm3
// for dst_b.
#define TRANSPOSE16X16_AVX512BW                  \
  "vpunpcklbw  %%zmm1,%%zmm0,%%zmm4          \n" \
  "vpunpckhbw  %%zmm1,%%zmm0,%%zmm5          \n" \
  "vpunpcklbw  %%zmm3,%%zmm2,%%zmm0          \n" \
  "vpunpckhbw  %%zmm3,%%zmm2,%%zmm1          \n" \
  "vpunpcklwd  %%zmm0,%%zmm4,%%zmm2          \n" \
  "vpunpckhwd  %%zmm0,%%zmm4,%%zmm3          \n" \
  "vpunpcklwd  %%zmm1,%%zmm5,%%zmm4          \n" \
  "vpunpckhwd  %%zmm1,%%zmm5,%%zmm5          \n" \
  "vmovdqa64   %%zmm2,%%zmm0                 \n" \
  "vpermt2d    %%zmm4,%%zmm6,%%zmm0          \n" \
  "vmovdqa64   %%zmm2,%%zmm1                 \n" \
  "vpermt2d    %%zmm4,%%zmm7,%%zmm1          \n" \
  "vmovdqa64   %%zmm3,%%zmm2                 \n" \
  "vpermt2d    %%zmm5,%%zmm6,%%zmm2          \n" \
  "vpermt2d    %%zmm5,%%zmm7,%%zmm3          \n"

// Transpose 16x16 bytes using 4 lanes of AVX512BW with tail masking.
// Can be used for 8-bit planar transpose (dst_a = even rows, dst_b = odd rows)
// or 16-bit UV split transpose (dst_a = U plane, dst_b = V plane).
// TODO(fbarchard): Port to rotate_win.cc using intrinsics.
// TODO(fbarchard): Use for ARGB (32 bit) and 16 bit channel transposes.
// TODO(fbarchard): Consider removing in favor of TransposeWx16_Byte_AVX2,
// which is within 10% of AVX512BW on most CPUs.
LIBYUV_TARGET_AVX512BW
static void TransposeWx16_Byte_AVX512BW(const uint8_t* src,
                                        int src_stride,
                                        uint8_t* dst_a,
                                        int dst_stride_a,
                                        uint8_t* dst_b,
                                        int dst_stride_b,
                                        int byte_width) {
  uintptr_t temp;
  asm volatile(
      "vmovdqu32   (%[shuf]),%%zmm6              \n"
      "vmovdqu32   0x40(%[shuf]),%%zmm7          \n"
      "sub         $0x10,%[width]                \n"
      "jl          2f                            \n"

      // Main loop: 16 source rows x 16 bytes.
      LABELALIGN
      "1:          \n"
      "vmovdqu     (%[src]),%%xmm0 \n"
      "vmovdqu     (%[src],%[src_stride]),%%xmm1 \n"
      "lea         (%[src],%[src_stride],2),%[temp] \n"
      "lea         0x10(%[src]),%[src] \n"
      "vmovdqu     (%[temp]),%%xmm2 \n"
      "vmovdqu     (%[temp],%[src_stride]),%%xmm3 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vinserti32x4 $1,(%[temp]),%%zmm0,%%zmm0 \n"
      "vinserti32x4 $1,(%[temp],%[src_stride]),%%zmm1,%%zmm1 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vinserti32x4 $1,(%[temp]),%%zmm2,%%zmm2 \n"
      "vinserti32x4 $1,(%[temp],%[src_stride]),%%zmm3,%%zmm3 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vinserti32x4 $2,(%[temp]),%%zmm0,%%zmm0 \n"
      "vinserti32x4 $2,(%[temp],%[src_stride]),%%zmm1,%%zmm1 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vinserti32x4 $2,(%[temp]),%%zmm2,%%zmm2 \n"
      "vinserti32x4 $2,(%[temp],%[src_stride]),%%zmm3,%%zmm3 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vinserti32x4 $3,(%[temp]),%%zmm0,%%zmm0 \n"
      "vinserti32x4 $3,(%[temp],%[src_stride]),%%zmm1,%%zmm1 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vinserti32x4 $3,(%[temp]),%%zmm2,%%zmm2 \n"
      "vinserti32x4 $3,(%[temp],%[src_stride]),%%zmm3,%%zmm3 \n"

      TRANSPOSE16X16_AVX512BW

      "vmovdqu     %%xmm0,(%[dst_a])             \n"
      "vmovdqu     %%xmm1,(%[dst_b])             \n"
      "vextracti32x4 $1,%%zmm0,(%[dst_a],%[dst_stride_a]) \n"
      "vextracti32x4 $1,%%zmm1,(%[dst_b],%[dst_stride_b]) \n"
      "lea         (%[dst_a],%[dst_stride_a],2),%[dst_a] \n"
      "lea         (%[dst_b],%[dst_stride_b],2),%[dst_b] \n"
      "vmovdqu     %%xmm2,(%[dst_a])             \n"
      "vmovdqu     %%xmm3,(%[dst_b])             \n"
      "vextracti32x4 $1,%%zmm2,(%[dst_a],%[dst_stride_a]) \n"
      "vextracti32x4 $1,%%zmm3,(%[dst_b],%[dst_stride_b]) \n"
      "lea         (%[dst_a],%[dst_stride_a],2),%[dst_a] \n"
      "lea         (%[dst_b],%[dst_stride_b],2),%[dst_b] \n"
      "vextracti32x4 $2,%%zmm0,(%[dst_a])        \n"
      "vextracti32x4 $2,%%zmm1,(%[dst_b])        \n"
      "vextracti32x4 $3,%%zmm0,(%[dst_a],%[dst_stride_a]) \n"
      "vextracti32x4 $3,%%zmm1,(%[dst_b],%[dst_stride_b]) \n"
      "lea         (%[dst_a],%[dst_stride_a],2),%[dst_a] \n"
      "lea         (%[dst_b],%[dst_stride_b],2),%[dst_b] \n"
      "vextracti32x4 $2,%%zmm2,(%[dst_a])        \n"
      "vextracti32x4 $2,%%zmm3,(%[dst_b])        \n"
      "vextracti32x4 $3,%%zmm2,(%[dst_a],%[dst_stride_a]) \n"
      "vextracti32x4 $3,%%zmm3,(%[dst_b],%[dst_stride_b]) \n"
      "lea         (%[dst_a],%[dst_stride_a],2),%[dst_a] \n"
      "lea         (%[dst_b],%[dst_stride_b],2),%[dst_b] \n"
      "sub         $0x10,%[width]                \n"
      "jge         1b                            \n"

      // Remainder: 1 to 15 bytes, masked loads.
      "2:          \n"
      "add         $0x10,%[width]                \n"
      "je          99f                           \n"
      "mov         $-1,%k[temp]                  \n"
      "bzhi        %k[width],%k[temp],%k[temp]   \n"
      "kmovw       %k[temp],%%k1                 \n"
      "vmovdqu8    (%[src]),%%xmm0%{%%k1%}%{z%} \n"
      "vmovdqu8    (%[src],%[src_stride]),%%xmm1%{%%k1%}%{z%} \n"
      "lea         (%[src],%[src_stride],2),%[src] \n"
      "vmovdqu8    (%[src]),%%xmm2%{%%k1%}%{z%} \n"
      "vmovdqu8    (%[src],%[src_stride]),%%xmm3%{%%k1%}%{z%} \n"
      "lea         (%[src],%[src_stride],2),%[src] \n"
      "vmovdqu8    (%[src]),%%xmm4%{%%k1%}%{z%} \n"
      "vinserti32x4 $1,%%xmm4,%%zmm0,%%zmm0 \n"
      "vmovdqu8    (%[src],%[src_stride]),%%xmm4%{%%k1%}%{z%} \n"
      "vinserti32x4 $1,%%xmm4,%%zmm1,%%zmm1 \n"
      "lea         (%[src],%[src_stride],2),%[src] \n"
      "vmovdqu8    (%[src]),%%xmm4%{%%k1%}%{z%} \n"
      "vinserti32x4 $1,%%xmm4,%%zmm2,%%zmm2 \n"
      "vmovdqu8    (%[src],%[src_stride]),%%xmm4%{%%k1%}%{z%} \n"
      "vinserti32x4 $1,%%xmm4,%%zmm3,%%zmm3 \n"
      "lea         (%[src],%[src_stride],2),%[src] \n"
      "vmovdqu8    (%[src]),%%xmm4%{%%k1%}%{z%} \n"
      "vinserti32x4 $2,%%xmm4,%%zmm0,%%zmm0 \n"
      "vmovdqu8    (%[src],%[src_stride]),%%xmm4%{%%k1%}%{z%} \n"
      "vinserti32x4 $2,%%xmm4,%%zmm1,%%zmm1 \n"
      "lea         (%[src],%[src_stride],2),%[src] \n"
      "vmovdqu8    (%[src]),%%xmm4%{%%k1%}%{z%} \n"
      "vinserti32x4 $2,%%xmm4,%%zmm2,%%zmm2 \n"
      "vmovdqu8    (%[src],%[src_stride]),%%xmm4%{%%k1%}%{z%} \n"
      "vinserti32x4 $2,%%xmm4,%%zmm3,%%zmm3 \n"
      "lea         (%[src],%[src_stride],2),%[src] \n"
      "vmovdqu8    (%[src]),%%xmm4%{%%k1%}%{z%} \n"
      "vinserti32x4 $3,%%xmm4,%%zmm0,%%zmm0 \n"
      "vmovdqu8    (%[src],%[src_stride]),%%xmm4%{%%k1%}%{z%} \n"
      "vinserti32x4 $3,%%xmm4,%%zmm1,%%zmm1 \n"
      "lea         (%[src],%[src_stride],2),%[src] \n"
      "vmovdqu8    (%[src]),%%xmm4%{%%k1%}%{z%} \n"
      "vinserti32x4 $3,%%xmm4,%%zmm2,%%zmm2 \n"
      "vmovdqu8    (%[src],%[src_stride]),%%xmm4%{%%k1%}%{z%} \n"
      "vinserti32x4 $3,%%xmm4,%%zmm3,%%zmm3 \n"

      TRANSPOSE16X16_AVX512BW

      // Store 1 destination row per remaining byte.
      "vmovdqu     %%xmm0,(%[dst_a])             \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vmovdqu     %%xmm1,(%[dst_b])             \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vextracti32x4 $1,%%zmm0,(%[dst_a],%[dst_stride_a]) \n"
      "lea         (%[dst_a],%[dst_stride_a],2),%[dst_a] \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vextracti32x4 $1,%%zmm1,(%[dst_b],%[dst_stride_b]) \n"
      "lea         (%[dst_b],%[dst_stride_b],2),%[dst_b] \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vmovdqu     %%xmm2,(%[dst_a])             \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vmovdqu     %%xmm3,(%[dst_b])             \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vextracti32x4 $1,%%zmm2,(%[dst_a],%[dst_stride_a]) \n"
      "lea         (%[dst_a],%[dst_stride_a],2),%[dst_a] \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vextracti32x4 $1,%%zmm3,(%[dst_b],%[dst_stride_b]) \n"
      "lea         (%[dst_b],%[dst_stride_b],2),%[dst_b] \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vextracti32x4 $2,%%zmm0,(%[dst_a])        \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vextracti32x4 $2,%%zmm1,(%[dst_b])        \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vextracti32x4 $3,%%zmm0,(%[dst_a],%[dst_stride_a]) \n"
      "lea         (%[dst_a],%[dst_stride_a],2),%[dst_a] \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vextracti32x4 $3,%%zmm1,(%[dst_b],%[dst_stride_b]) \n"
      "lea         (%[dst_b],%[dst_stride_b],2),%[dst_b] \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vextracti32x4 $2,%%zmm2,(%[dst_a])        \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vextracti32x4 $2,%%zmm3,(%[dst_b])        \n"
      "sub         $0x1,%[width]                 \n"
      "je          99f                           \n"
      "vextracti32x4 $3,%%zmm2,(%[dst_a],%[dst_stride_a]) \n"

      "99:         \n"
      "vzeroupper  \n"
      : [src] "+r"(src), [dst_a] "+r"(dst_a), [dst_b] "+r"(dst_b),
        [width] "+r"(byte_width), [temp] "=&r"(temp)
      : [src_stride] "r"((ptrdiff_t)src_stride),
        [dst_stride_a] "r"((ptrdiff_t)dst_stride_a),
        [dst_stride_b] "r"((ptrdiff_t)dst_stride_b),
        [shuf] "r"(kPermdTranspose_AVX512BW)
      : "memory", "cc", "k1", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5",
        "xmm6", "xmm7");
}
#undef TRANSPOSE16X16_AVX512BW
#endif  // defined(HAS_TRANSPOSEWX16_AVX512BW) ||
        // defined(HAS_TRANSPOSEUVWX16_AVX512BW)

#if defined(HAS_TRANSPOSEWX16_AVX512BW)
void TransposeWx16_AVX512BW(const uint8_t* src,
                            int src_stride,
                            uint8_t* dst,
                            int dst_stride,
                            int width) {
  TransposeWx16_Byte_AVX512BW(src, src_stride, dst, dst_stride * 2,
                              dst + (width > 1 ? dst_stride : 0),
                              dst_stride * 2, width);
}
#endif  // defined(HAS_TRANSPOSEWX16_AVX512BW)

#if defined(HAS_TRANSPOSEUVWX16_AVX512BW)
void TransposeUVWx16_AVX512BW(const uint8_t* src,
                              int src_stride,
                              uint8_t* dst_a,
                              int dst_stride_a,
                              uint8_t* dst_b,
                              int dst_stride_b,
                              int width) {
  TransposeWx16_Byte_AVX512BW(src, src_stride, dst_a, dst_stride_a, dst_b,
                              dst_stride_b, width * 2);
}
#endif  // defined(HAS_TRANSPOSEUVWX16_AVX512BW)

#if defined(HAS_TRANSPOSEWXH_ACEV1) || defined(HAS_TRANSPOSEUVWXH_ACEV1) || \
    defined(HAS_TRANSPOSEWXH_16_ACEV1) || defined(HAS_TRANSPOSEWXH_32_ACEV1)
// Palette 2 tile configuration: 8 tiles of 16 rows x 64 bytes (16 dwords).
alignas(64) static const uint8_t kTileCfgPalette2[64] = {2};
#endif

#if defined(HAS_TRANSPOSEWXH_ACEV1)
LIBYUV_TARGET_ACEV1
void TransposeWxH_ACEV1(const uint8_t* src,
                        int src_stride,
                        uint8_t* dst,
                        int dst_stride,
                        int width,
                        int height) {
  if (width <= 0 || height <= 0) {
    return;
  }
  const uint8_t* tilecfg = kTileCfgPalette2;
  const uint8_t* src2;
  const uint8_t* src3;
  uint8_t* dst2;
  int w;
  int cnt;
  asm volatile(
      "ldtilecfg (%[tilecfg])                           \n"

      // Process up to 16 rows per iteration of the outer loop.
      "1:                                               \n"
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[height]                        \n"
      "cmovlel   %k[height], %k[cnt]                    \n"
      "movl      $-1, %%eax                             \n"
      "bzhil     %k[cnt], %%eax, %%eax                  \n"
      "kmovw     %%eax, %%k2                            \n"
      "movq      %[src], %[src2]                        \n"
      "movq      %[dst], %[dst2]                        \n"
      "movl      %[width], %k[w]                        \n"

      // Process up to 16 columns per iteration of the inner loop.
      "2:                                               \n"
      "movl      $16, %%eax                             \n"
      "cmpl      $16, %k[w]                             \n"
      "cmovlel   %k[w], %%eax                           \n"
      "movl      $-1, %k[cnt]                           \n"
      "bzhil     %%eax, %k[cnt], %k[cnt]                \n"
      "kmovw     %k[cnt], %%k1                          \n"
      "movq      %[src2], %[src3]                       \n"

      // Load H <= 16 rows into TMM0 columns.
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[height]                        \n"
      "cmovlel   %k[height], %k[cnt]                    \n"
      "xorl      %%eax, %%eax                           \n"
      "3:                                               \n"
      "vpmovzxbd (%[src3]), %%zmm0%{%%k1%}%{z%}         \n"
      // tilemovcol %eax, %zmm0, %tmm0
      ".byte     0x62, 0xf2, 0xfd, 0x48, 0x4b, 0xc0     \n"
      "addq      %[src_stride], %[src3]                 \n"
      "incl      %%eax                                  \n"
      "cmpl      %k[cnt], %%eax                         \n"
      "jne       3b                                     \n"

      // Store W <= 16 rows from TMM0 rows.
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[w]                             \n"
      "cmovlel   %k[w], %k[cnt]                         \n"
      "xorl      %%eax, %%eax                           \n"
      "4:                                               \n"
      // tilemovrow %eax, %tmm0, %zmm0
      ".byte     0x62, 0xf2, 0x7d, 0x48, 0x4a, 0xc0     \n"
      "vpmovdb   %%zmm0, (%[dst2])%{%%k2%}              \n"
      "addq      %[dst_stride], %[dst2]                 \n"
      "incl      %%eax                                  \n"
      "cmpl      %k[cnt], %%eax                         \n"
      "jne       4b                                     \n"

      "addq      $16, %[src2]                           \n"
      "subl      $16, %k[w]                             \n"
      "jg        2b                                     \n"

      "movq      %[src_stride], %%rax                   \n"
      "salq      $4, %%rax                              \n"
      "addq      %%rax, %[src]                          \n"
      "addq      $16, %[dst]                            \n"
      "subl      $16, %k[height]                        \n"
      "jg        1b                                     \n"

      "tilerelease                                      \n"
      "vzeroupper                                       \n"
      : [src] "+r"(src),                          // %[src]
        [dst] "+r"(dst),                          // %[dst]
        [height] "+r"(height),                    // %[height]
        [tilecfg] "+&a"(tilecfg),                 // %[tilecfg] (rax)
        [src2] "=&r"(src2),                       // %[src2]
        [src3] "=&r"(src3),                       // %[src3]
        [dst2] "=&r"(dst2),                       // %[dst2]
        [w] "=&r"(w),                             // %[w]
        [cnt] "=&r"(cnt)                          // %[cnt]
      : [src_stride] "r"((ptrdiff_t)src_stride),  // %[src_stride]
        [dst_stride] "r"((ptrdiff_t)dst_stride),  // %[dst_stride]
        [width] "rm"(width)                       // %[width]
      : "memory", "cc", "k1", "k2", "xmm0"
#if defined(__clang__)
        ,
        "tmm0"
#endif
  );
}
#endif  // defined(HAS_TRANSPOSEWXH_ACEV1)

#if defined(HAS_TRANSPOSEUVWXH_ACEV1)
LIBYUV_TARGET_ACEV1
void TransposeUVWxH_ACEV1(const uint8_t* src,
                          int src_stride,
                          uint8_t* dst_a,
                          int dst_stride_a,
                          uint8_t* dst_b,
                          int dst_stride_b,
                          int width,
                          int height) {
  if (width <= 0 || height <= 0) {
    return;
  }
  // Pack outer-loop state into one struct so ASan -O0 only uses one base
  // register instead of allocating a separate register per "m" operand.
  struct TransposeUVArgs {
    const uint8_t* src;
    uint8_t* dst_a;
    uint8_t* dst_b;
    int width;
    int height;
  } args = {src, dst_a, dst_b, width, height};
  static_assert(offsetof(TransposeUVArgs, src) == 0, "src offset");
  static_assert(offsetof(TransposeUVArgs, dst_a) == 8, "dst_a offset");
  static_assert(offsetof(TransposeUVArgs, dst_b) == 16, "dst_b offset");
  static_assert(offsetof(TransposeUVArgs, width) == 24, "width offset");
  static_assert(offsetof(TransposeUVArgs, height) == 28, "height offset");
  const uint8_t* tilecfg = kTileCfgPalette2;
  const uint8_t* src2;
  const uint8_t* src3;
  uint8_t* dst2_a;
  uint8_t* dst2_b;
  int w;
  int cnt;
  asm volatile(
      "ldtilecfg (%[tilecfg])                           \n"

      // Process up to 16 rows per iteration of the outer loop.
      "1:                                               \n"
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, 28(%[args])                       \n"
      "cmovlel   28(%[args]), %k[cnt]                   \n"
      "movl      $-1, %%eax                             \n"
      "bzhil     %k[cnt], %%eax, %%eax                  \n"
      "kmovw     %%eax, %%k2                            \n"
      "movq      0(%[args]), %[src2]                    \n"
      "movq      8(%[args]), %[dst2_a]                  \n"
      "movq      16(%[args]), %[dst2_b]                 \n"
      "movl      24(%[args]), %k[w]                     \n"

      // Process up to 16 UV pairs per iteration of the inner loop.
      "2:                                               \n"
      "movl      $16, %%eax                             \n"
      "cmpl      $16, %k[w]                             \n"
      "cmovlel   %k[w], %%eax                           \n"
      "movl      $-1, %k[cnt]                           \n"
      "bzhil     %%eax, %k[cnt], %k[cnt]                \n"
      "kmovw     %k[cnt], %%k1                          \n"
      "movq      %[src2], %[src3]                       \n"

      // Load H <= 16 rows of UV pairs into TMM0 columns.
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, 28(%[args])                       \n"
      "cmovlel   28(%[args]), %k[cnt]                   \n"
      "xorl      %%eax, %%eax                           \n"
      "3:                                               \n"
      "vpmovzxwd (%[src3]), %%zmm0%{%%k1%}%{z%}         \n"
      // tilemovcol %eax, %zmm0, %tmm0
      ".byte     0x62, 0xf2, 0xfd, 0x48, 0x4b, 0xc0     \n"
      "addq      %[src_stride], %[src3]                 \n"
      "incl      %%eax                                  \n"
      "cmpl      %k[cnt], %%eax                         \n"
      "jne       3b                                     \n"

      // Store W <= 16 U and V rows from TMM0 rows.
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[w]                             \n"
      "cmovlel   %k[w], %k[cnt]                         \n"
      "xorl      %%eax, %%eax                           \n"
      "4:                                               \n"
      // tilemovrow %eax, %tmm0, %zmm0
      ".byte     0x62, 0xf2, 0x7d, 0x48, 0x4a, 0xc0     \n"
      "vpmovdb   %%zmm0, (%[dst2_a])%{%%k2%}            \n"
      "vpsrld    $8, %%zmm0, %%zmm0                     \n"
      "vpmovdb   %%zmm0, (%[dst2_b])%{%%k2%}            \n"
      "addq      %[dst_stride_a], %[dst2_a]             \n"
      "addq      %[dst_stride_b], %[dst2_b]             \n"
      "incl      %%eax                                  \n"
      "cmpl      %k[cnt], %%eax                         \n"
      "jne       4b                                     \n"

      "addq      $32, %[src2]                           \n"
      "subl      $16, %k[w]                             \n"
      "jg        2b                                     \n"

      "movq      %[src_stride], %%rax                   \n"
      "salq      $4, %%rax                              \n"
      "addq      %%rax, 0(%[args])                      \n"
      "addq      $16, 8(%[args])                        \n"
      "addq      $16, 16(%[args])                       \n"
      "subl      $16, 28(%[args])                       \n"
      "jg        1b                                     \n"

      "tilerelease                                      \n"
      "vzeroupper                                       \n"
      : [tilecfg] "+&a"(tilecfg),                     // %[tilecfg] (rax)
        [src2] "=&r"(src2),                           // %[src2]
        [src3] "=&r"(src3),                           // %[src3]
        [dst2_a] "=&r"(dst2_a),                       // %[dst2_a]
        [dst2_b] "=&r"(dst2_b),                       // %[dst2_b]
        [w] "=&r"(w),                                 // %[w]
        [cnt] "=&r"(cnt)                              // %[cnt]
      : [src_stride] "r"((ptrdiff_t)src_stride),      // %[src_stride]
        [dst_stride_a] "r"((ptrdiff_t)dst_stride_a),  // %[dst_stride_a]
        [dst_stride_b] "r"((ptrdiff_t)dst_stride_b),  // %[dst_stride_b]
        [args] "r"(&args)                             // %[args]
      : "memory", "cc", "k1", "k2", "xmm0"
#if defined(__clang__)
        ,
        "tmm0"
#endif
  );
}
#endif  // defined(HAS_TRANSPOSEUVWXH_ACEV1)

#if defined(__x86_64__)
#if defined(HAS_TRANSPOSEWX16_AVX2) || defined(HAS_TRANSPOSEUVWX16_AVX2)
// Transpose 16x16 bytes using 2 lanes of AVX2. Source row r is in lane r / 8
// of ymm(r % 8). 3 unpack stages leave each lane with 2 columns x 8 rows, and
// vpermq joins the rows 0..7 and 8..15 halves. Lane 0 of each output is an
// even column for dst_a and lane 1 an odd column for dst_b.
// Width is a multiple of 16 bytes.
static void TransposeWx16_Byte_AVX2(const uint8_t* src,
                                    int src_stride,
                                    uint8_t* dst_a,
                                    int dst_stride_a,
                                    uint8_t* dst_b,
                                    int dst_stride_b,
                                    int byte_width) {
  uintptr_t temp;
  asm volatile(
      "1:          \n"
      "vmovdqu     (%[src]),%%xmm0               \n"
      "vmovdqu     (%[src],%[src_stride]),%%xmm1 \n"
      "lea         (%[src],%[src_stride],2),%[temp] \n"
      "lea         0x10(%[src]),%[src]           \n"
      "vmovdqu     (%[temp]),%%xmm2              \n"
      "vmovdqu     (%[temp],%[src_stride]),%%xmm3 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vmovdqu     (%[temp]),%%xmm4              \n"
      "vmovdqu     (%[temp],%[src_stride]),%%xmm5 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vmovdqu     (%[temp]),%%xmm6              \n"
      "vmovdqu     (%[temp],%[src_stride]),%%xmm7 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vinserti128 $1,(%[temp]),%%ymm0,%%ymm0    \n"
      "vinserti128 $1,(%[temp],%[src_stride]),%%ymm1,%%ymm1 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vinserti128 $1,(%[temp]),%%ymm2,%%ymm2    \n"
      "vinserti128 $1,(%[temp],%[src_stride]),%%ymm3,%%ymm3 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vinserti128 $1,(%[temp]),%%ymm4,%%ymm4    \n"
      "vinserti128 $1,(%[temp],%[src_stride]),%%ymm5,%%ymm5 \n"
      "lea         (%[temp],%[src_stride],2),%[temp] \n"
      "vinserti128 $1,(%[temp]),%%ymm6,%%ymm6    \n"
      "vinserti128 $1,(%[temp],%[src_stride]),%%ymm7,%%ymm7 \n"

      "vpunpcklbw  %%ymm1,%%ymm0,%%ymm8          \n"
      "vpunpckhbw  %%ymm1,%%ymm0,%%ymm9          \n"
      "vpunpcklbw  %%ymm3,%%ymm2,%%ymm10         \n"
      "vpunpckhbw  %%ymm3,%%ymm2,%%ymm11         \n"
      "vpunpcklbw  %%ymm5,%%ymm4,%%ymm12         \n"
      "vpunpckhbw  %%ymm5,%%ymm4,%%ymm13         \n"
      "vpunpcklbw  %%ymm7,%%ymm6,%%ymm14         \n"
      "vpunpckhbw  %%ymm7,%%ymm6,%%ymm15         \n"

      "vpunpcklwd  %%ymm10,%%ymm8,%%ymm0         \n"
      "vpunpckhwd  %%ymm10,%%ymm8,%%ymm1         \n"
      "vpunpcklwd  %%ymm11,%%ymm9,%%ymm2         \n"
      "vpunpckhwd  %%ymm11,%%ymm9,%%ymm3         \n"
      "vpunpcklwd  %%ymm14,%%ymm12,%%ymm4        \n"
      "vpunpckhwd  %%ymm14,%%ymm12,%%ymm5        \n"
      "vpunpcklwd  %%ymm15,%%ymm13,%%ymm6        \n"
      "vpunpckhwd  %%ymm15,%%ymm13,%%ymm7        \n"

      "vpunpckldq  %%ymm4,%%ymm0,%%ymm8          \n"
      "vpunpckhdq  %%ymm4,%%ymm0,%%ymm9          \n"
      "vpunpckldq  %%ymm5,%%ymm1,%%ymm10         \n"
      "vpunpckhdq  %%ymm5,%%ymm1,%%ymm11         \n"
      "vpunpckldq  %%ymm6,%%ymm2,%%ymm12         \n"
      "vpunpckhdq  %%ymm6,%%ymm2,%%ymm13         \n"
      "vpunpckldq  %%ymm7,%%ymm3,%%ymm14         \n"
      "vpunpckhdq  %%ymm7,%%ymm3,%%ymm15         \n"

      "vpermq      $0xd8,%%ymm8,%%ymm8           \n"
      "vpermq      $0xd8,%%ymm9,%%ymm9           \n"
      "vpermq      $0xd8,%%ymm10,%%ymm10         \n"
      "vpermq      $0xd8,%%ymm11,%%ymm11         \n"
      "vpermq      $0xd8,%%ymm12,%%ymm12         \n"
      "vpermq      $0xd8,%%ymm13,%%ymm13         \n"
      "vpermq      $0xd8,%%ymm14,%%ymm14         \n"
      "vpermq      $0xd8,%%ymm15,%%ymm15         \n"

      "vmovdqu     %%xmm8,(%[dst_a])             \n"
      "vextracti128 $1,%%ymm8,(%[dst_b])         \n"
      "vmovdqu     %%xmm9,(%[dst_a],%[dst_stride_a]) \n"
      "vextracti128 $1,%%ymm9,(%[dst_b],%[dst_stride_b]) \n"
      "lea         (%[dst_a],%[dst_stride_a],2),%[dst_a] \n"
      "lea         (%[dst_b],%[dst_stride_b],2),%[dst_b] \n"
      "vmovdqu     %%xmm10,(%[dst_a])            \n"
      "vextracti128 $1,%%ymm10,(%[dst_b])        \n"
      "vmovdqu     %%xmm11,(%[dst_a],%[dst_stride_a]) \n"
      "vextracti128 $1,%%ymm11,(%[dst_b],%[dst_stride_b]) \n"
      "lea         (%[dst_a],%[dst_stride_a],2),%[dst_a] \n"
      "lea         (%[dst_b],%[dst_stride_b],2),%[dst_b] \n"
      "vmovdqu     %%xmm12,(%[dst_a])            \n"
      "vextracti128 $1,%%ymm12,(%[dst_b])        \n"
      "vmovdqu     %%xmm13,(%[dst_a],%[dst_stride_a]) \n"
      "vextracti128 $1,%%ymm13,(%[dst_b],%[dst_stride_b]) \n"
      "lea         (%[dst_a],%[dst_stride_a],2),%[dst_a] \n"
      "lea         (%[dst_b],%[dst_stride_b],2),%[dst_b] \n"
      "vmovdqu     %%xmm14,(%[dst_a])            \n"
      "vextracti128 $1,%%ymm14,(%[dst_b])        \n"
      "vmovdqu     %%xmm15,(%[dst_a],%[dst_stride_a]) \n"
      "vextracti128 $1,%%ymm15,(%[dst_b],%[dst_stride_b]) \n"
      "lea         (%[dst_a],%[dst_stride_a],2),%[dst_a] \n"
      "lea         (%[dst_b],%[dst_stride_b],2),%[dst_b] \n"
      "sub         $0x10,%[width]                \n"
      "jg          1b                            \n"
      "vzeroupper  \n"
      : [src] "+r"(src), [dst_a] "+r"(dst_a), [dst_b] "+r"(dst_b),
        [width] "+r"(byte_width), [temp] "=&r"(temp)
      : [src_stride] "r"((ptrdiff_t)src_stride),
        [dst_stride_a] "r"((ptrdiff_t)dst_stride_a),
        [dst_stride_b] "r"((ptrdiff_t)dst_stride_b)
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6",
        "xmm7", "xmm8", "xmm9", "xmm10", "xmm11", "xmm12", "xmm13", "xmm14",
        "xmm15");
}
#endif  // defined(HAS_TRANSPOSEWX16_AVX2) || defined(HAS_TRANSPOSEUVWX16_AVX2)

#if defined(HAS_TRANSPOSEWX16_AVX2)
void TransposeWx16_AVX2(const uint8_t* src,
                        int src_stride,
                        uint8_t* dst,
                        int dst_stride,
                        int width) {
  TransposeWx16_Byte_AVX2(src, src_stride, dst, dst_stride * 2,
                          dst + dst_stride, dst_stride * 2, width);
}
#endif  // defined(HAS_TRANSPOSEWX16_AVX2)

#if defined(HAS_TRANSPOSEUVWX16_AVX2)
void TransposeUVWx16_AVX2(const uint8_t* src,
                          int src_stride,
                          uint8_t* dst_a,
                          int dst_stride_a,
                          uint8_t* dst_b,
                          int dst_stride_b,
                          int width) {
  TransposeWx16_Byte_AVX2(src, src_stride, dst_a, dst_stride_a, dst_b,
                          dst_stride_b, width * 2);
}
#endif  // defined(HAS_TRANSPOSEUVWX16_AVX2)
#else   // !defined(__x86_64__)
#if defined(HAS_TRANSPOSEWX16_AVX2)
void TransposeWx16_AVX2(const uint8_t* src,
                        int src_stride,
                        uint8_t* dst,
                        int dst_stride,
                        int width) {
  TransposeWx8_AVX2(src, src_stride, dst, dst_stride, width);
  TransposeWx8_AVX2(src + 8 * (ptrdiff_t)src_stride, src_stride, dst + 8,
                    dst_stride, width);
}
#endif  // defined(HAS_TRANSPOSEWX16_AVX2)

#if defined(HAS_TRANSPOSEUVWX16_AVX2)
void TransposeUVWx16_AVX2(const uint8_t* src,
                          int src_stride,
                          uint8_t* dst_a,
                          int dst_stride_a,
                          uint8_t* dst_b,
                          int dst_stride_b,
                          int width) {
  TransposeUVWx8_AVX2(src, src_stride, dst_a, dst_stride_a, dst_b, dst_stride_b,
                      width);
  TransposeUVWx8_AVX2(src + 8 * (ptrdiff_t)src_stride, src_stride, dst_a + 8,
                      dst_stride_a, dst_b + 8, dst_stride_b, width);
}
#endif  // defined(HAS_TRANSPOSEUVWX16_AVX2)
#endif  // defined(__x86_64__)

#if defined(HAS_TRANSPOSEWX16_16_AVX2)
#if defined(__x86_64__)
void TransposeWx16_16_AVX2(const uint16_t* src,
                           int src_stride,
                           uint16_t* dst,
                           int dst_stride,
                           int width) {
  const ptrdiff_t s = (ptrdiff_t)src_stride * 2;
  const ptrdiff_t d = (ptrdiff_t)dst_stride * 2;
  const uint8_t* src_b = (const uint8_t*)src;
  uint8_t* dst_b = (uint8_t*)dst;
  const uint8_t* temp;
  asm volatile(
      "1:                                          \n"
      "vmovdqu      (%[src]),%%xmm0                \n"
      "vmovdqu      (%[src],%[s]),%%xmm1           \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "vmovdqu      (%[temp]),%%xmm2               \n"
      "vmovdqu      (%[temp],%[s]),%%xmm3          \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vmovdqu      (%[temp]),%%xmm4               \n"
      "vmovdqu      (%[temp],%[s]),%%xmm5          \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vmovdqu      (%[temp]),%%xmm6               \n"
      "vmovdqu      (%[temp],%[s]),%%xmm7          \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"

      "vinserti128  $1,(%[temp]),%%ymm0,%%ymm0     \n"
      "vinserti128  $1,(%[temp],%[s]),%%ymm1,%%ymm1 \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vinserti128  $1,(%[temp]),%%ymm2,%%ymm2     \n"
      "vinserti128  $1,(%[temp],%[s]),%%ymm3,%%ymm3 \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vinserti128  $1,(%[temp]),%%ymm4,%%ymm4     \n"
      "vinserti128  $1,(%[temp],%[s]),%%ymm5,%%ymm5 \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vinserti128  $1,(%[temp]),%%ymm6,%%ymm6     \n"
      "vinserti128  $1,(%[temp],%[s]),%%ymm7,%%ymm7 \n"
      "add          $0x10,%[src]                   \n"

      // Stage 1: 16-bit unpack -> ymm8..ymm15
      "vpunpcklwd   %%ymm1,%%ymm0,%%ymm8           \n"
      "vpunpckhwd   %%ymm1,%%ymm0,%%ymm9           \n"
      "vpunpcklwd   %%ymm3,%%ymm2,%%ymm10          \n"
      "vpunpckhwd   %%ymm3,%%ymm2,%%ymm11          \n"
      "vpunpcklwd   %%ymm5,%%ymm4,%%ymm12          \n"
      "vpunpckhwd   %%ymm5,%%ymm4,%%ymm13          \n"
      "vpunpcklwd   %%ymm7,%%ymm6,%%ymm14          \n"
      "vpunpckhwd   %%ymm7,%%ymm6,%%ymm15          \n"

      // Stage 2: 32-bit unpack -> ymm0..ymm7
      "vpunpckldq   %%ymm10,%%ymm8,%%ymm0          \n"
      "vpunpckhdq   %%ymm10,%%ymm8,%%ymm1          \n"
      "vpunpckldq   %%ymm11,%%ymm9,%%ymm2          \n"
      "vpunpckhdq   %%ymm11,%%ymm9,%%ymm3          \n"
      "vpunpckldq   %%ymm14,%%ymm12,%%ymm4         \n"
      "vpunpckhdq   %%ymm14,%%ymm12,%%ymm5         \n"
      "vpunpckldq   %%ymm15,%%ymm13,%%ymm6         \n"
      "vpunpckhdq   %%ymm15,%%ymm13,%%ymm7         \n"

      // Stage 3: 64-bit unpack -> ymm8..ymm15
      "vpunpcklqdq  %%ymm4,%%ymm0,%%ymm8           \n"
      "vpunpckhqdq  %%ymm4,%%ymm0,%%ymm9           \n"
      "vpunpcklqdq  %%ymm5,%%ymm1,%%ymm10          \n"
      "vpunpckhqdq  %%ymm5,%%ymm1,%%ymm11          \n"
      "vpunpcklqdq  %%ymm6,%%ymm2,%%ymm12          \n"
      "vpunpckhqdq  %%ymm6,%%ymm2,%%ymm13          \n"
      "vpunpcklqdq  %%ymm7,%%ymm3,%%ymm14          \n"
      "vpunpckhqdq  %%ymm7,%%ymm3,%%ymm15          \n"

      "vmovdqu      %%ymm8,(%[dst])                \n"
      "vmovdqu      %%ymm9,(%[dst],%[d])           \n"
      "lea          (%[dst],%[d],2),%[dst]         \n"
      "vmovdqu      %%ymm10,(%[dst])               \n"
      "vmovdqu      %%ymm11,(%[dst],%[d])          \n"
      "lea          (%[dst],%[d],2),%[dst]         \n"
      "vmovdqu      %%ymm12,(%[dst])               \n"
      "vmovdqu      %%ymm13,(%[dst],%[d])          \n"
      "lea          (%[dst],%[d],2),%[dst]         \n"
      "vmovdqu      %%ymm14,(%[dst])               \n"
      "vmovdqu      %%ymm15,(%[dst],%[d])          \n"
      "lea          (%[dst],%[d],2),%[dst]         \n"
      "sub          $0x8,%[w]                      \n"
      "jg           1b                             \n"
      "vzeroupper                                  \n"
      : [src] "+r"(src_b),  // %[src]
        [dst] "+r"(dst_b),  // %[dst]
        [w] "+r"(width),    // %[w]
        [temp] "=&r"(temp)  // %[temp]
      : [s] "r"(s),         // %[s]
        [d] "r"(d)          // %[d]
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6",
        "xmm7", "xmm8", "xmm9", "xmm10", "xmm11", "xmm12", "xmm13", "xmm14",
        "xmm15");
}
#endif  // defined(__x86_64__)
#endif  // defined(HAS_TRANSPOSEWX16_16_AVX2)

#if defined(HAS_TRANSPOSEWX8_16_SSE2)
// Transpose 4x8 16-bit elements using SSE2 (xmm0..xmm5). Width is a multiple
// of 4 elements.
void TransposeWx8_16_SSE2(const uint16_t* src,
                          int src_stride,
                          uint16_t* dst,
                          int dst_stride,
                          int width) {
  const ptrdiff_t s = (ptrdiff_t)src_stride * 2;
  const ptrdiff_t d = (ptrdiff_t)dst_stride * 2;
  const uint8_t* src_b = (const uint8_t*)src;
  uint8_t* dst_b = (uint8_t*)dst;
  const uint8_t* temp;
  asm volatile(
      "1:                                          \n"
      "movq         (%[src]),%%xmm0                \n"
      "movq         (%[src],%[s]),%%xmm1           \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "add          $0x8,%[src]                    \n"
      "movq         (%[temp]),%%xmm2               \n"
      "movq         (%[temp],%[s]),%%xmm3          \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"

      "punpcklwd    %%xmm1,%%xmm0                  \n"
      "punpcklwd    %%xmm3,%%xmm2                  \n"
      "movdqa       %%xmm0,%%xmm1                  \n"
      "punpckldq    %%xmm2,%%xmm0                  \n"
      "punpckhdq    %%xmm2,%%xmm1                  \n"

      "movq         (%[temp]),%%xmm2               \n"
      "movq         (%[temp],%[s]),%%xmm3          \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "movq         (%[temp]),%%xmm4               \n"
      "movq         (%[temp],%[s]),%%xmm5          \n"

      "punpcklwd    %%xmm3,%%xmm2                  \n"
      "punpcklwd    %%xmm5,%%xmm4                  \n"
      "movdqa       %%xmm2,%%xmm3                  \n"
      "punpckldq    %%xmm4,%%xmm2                  \n"
      "punpckhdq    %%xmm4,%%xmm3                  \n"

      "movdqa       %%xmm0,%%xmm4                  \n"
      "punpcklqdq   %%xmm2,%%xmm0                  \n"
      "punpckhqdq   %%xmm2,%%xmm4                  \n"
      "movdqa       %%xmm1,%%xmm5                  \n"
      "punpcklqdq   %%xmm3,%%xmm1                  \n"
      "punpckhqdq   %%xmm3,%%xmm5                  \n"

      "movdqu       %%xmm0,(%[dst])                \n"
      "movdqu       %%xmm4,(%[dst],%[d])           \n"
      "lea          (%[dst],%[d],2),%[dst]         \n"
      "movdqu       %%xmm1,(%[dst])                \n"
      "movdqu       %%xmm5,(%[dst],%[d])           \n"
      "lea          (%[dst],%[d],2),%[dst]         \n"
      "subl         $0x4,%[w]                      \n"
      "jg           1b                             \n"
      : [src] "+r"(src_b), [dst] "+r"(dst_b),
#if defined(__i386__)
        [w] "+m"(width),
#else
        [w] "+rm"(width),
#endif
        [temp] "=&r"(temp)
      : [s] "r"(s), [d] "r"(d)
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5");
}
#endif  // defined(HAS_TRANSPOSEWX8_16_SSE2)

#if defined(HAS_TRANSPOSEWX8_16_AVX2)
void TransposeWx8_16_AVX2(const uint16_t* src,
                          int src_stride,
                          uint16_t* dst,
                          int dst_stride,
                          int width) {
  const ptrdiff_t s = (ptrdiff_t)src_stride * 2;
  const ptrdiff_t d = (ptrdiff_t)dst_stride * 2;
  const uint8_t* src_b = (const uint8_t*)src;
  uint8_t* dst_b = (uint8_t*)dst;
  const uint8_t* temp;
  asm volatile(
      "1:                                          \n"
      "vmovdqu      (%[src]),%%xmm0                \n"
      "vmovdqu      (%[src],%[s]),%%xmm1           \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "vmovdqu      (%[temp]),%%xmm2               \n"
      "vmovdqu      (%[temp],%[s]),%%xmm3          \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vinserti128  $1,(%[temp]),%%ymm0,%%ymm0     \n"
      "vinserti128  $1,(%[temp],%[s]),%%ymm1,%%ymm1 \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vinserti128  $1,(%[temp]),%%ymm2,%%ymm2     \n"
      "vinserti128  $1,(%[temp],%[s]),%%ymm3,%%ymm3 \n"
      "add          $0x10,%[src]                   \n"

      "vpunpcklwd   %%ymm1,%%ymm0,%%ymm4           \n"
      "vpunpckhwd   %%ymm1,%%ymm0,%%ymm5           \n"
      "vpunpcklwd   %%ymm3,%%ymm2,%%ymm6           \n"
      "vpunpckhwd   %%ymm3,%%ymm2,%%ymm7           \n"

      "vpunpckldq   %%ymm6,%%ymm4,%%ymm0           \n"
      "vpunpckhdq   %%ymm6,%%ymm4,%%ymm1           \n"
      "vpunpckldq   %%ymm7,%%ymm5,%%ymm2           \n"
      "vpunpckhdq   %%ymm7,%%ymm5,%%ymm3           \n"

      "vpermq       $0xd8,%%ymm0,%%ymm0            \n"
      "vpermq       $0xd8,%%ymm1,%%ymm1            \n"
      "vpermq       $0xd8,%%ymm2,%%ymm2            \n"
      "vpermq       $0xd8,%%ymm3,%%ymm3            \n"

      "vmovdqu      %%xmm0,(%[dst])                \n"
      "vextracti128 $1,%%ymm0,(%[dst],%[d])        \n"
      "lea          (%[dst],%[d],2),%[dst]         \n"
      "vmovdqu      %%xmm1,(%[dst])                \n"
      "vextracti128 $1,%%ymm1,(%[dst],%[d])        \n"
      "lea          (%[dst],%[d],2),%[dst]         \n"
      "vmovdqu      %%xmm2,(%[dst])                \n"
      "vextracti128 $1,%%ymm2,(%[dst],%[d])        \n"
      "lea          (%[dst],%[d],2),%[dst]         \n"
      "vmovdqu      %%xmm3,(%[dst])                \n"
      "vextracti128 $1,%%ymm3,(%[dst],%[d])        \n"
      "lea          (%[dst],%[d],2),%[dst]         \n"
      "subl         $0x8,%[w]                      \n"
      "jg           1b                             \n"
      "vzeroupper                                  \n"
      : [src] "+r"(src_b),
        [dst] "+r"(dst_b),
#if defined(__i386__)
        [w] "+m"(width),
#else
        [w] "+rm"(width),
#endif
        [temp] "=&r"(temp)
      : [s] "r"(s),
        [d] "r"(d)
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6",
        "xmm7");
}
#endif  // defined(HAS_TRANSPOSEWX8_16_AVX2)

#if defined(HAS_TRANSPOSEWX16_16_AVX2) && !defined(__x86_64__)
void TransposeWx16_16_AVX2(const uint16_t* src,
                           int src_stride,
                           uint16_t* dst,
                           int dst_stride,
                           int width) {
  TransposeWx8_16_AVX2(src, src_stride, dst, dst_stride, width);
  TransposeWx8_16_AVX2(src + 8 * (ptrdiff_t)src_stride, src_stride, dst + 8,
                       dst_stride, width);
}
#endif  // defined(HAS_TRANSPOSEWX16_16_AVX2) && !defined(__x86_64__)

#if defined(HAS_TRANSPOSEWX32_16_AVX512BW)
// Transpose 32 rows of 16 bit plane (arbitrary width) using 8x32 tiles in
// zmm0..zmm15 with k1-masked right tail.
LIBYUV_TARGET_AVX512BW
void TransposeWx32_16_AVX512BW(const uint16_t* src,
                               int src_stride,
                               uint16_t* dst,
                               int dst_stride,
                               int width) {
  const ptrdiff_t s = (ptrdiff_t)src_stride * 2;
  const ptrdiff_t d = (ptrdiff_t)dst_stride * 2;
  const uint8_t* src_b = (const uint8_t*)src;
  uint8_t* dst_b = (uint8_t*)dst;
  const int n = width & ~7;
  if (n > 0) {
    int cnt = n;
    const uint8_t* temp;
    asm volatile(
        "1:                                          \n"
        "vmovdqu      (%[src]),%%xmm0                \n"
        "vmovdqu      (%[src],%[s]),%%xmm1           \n"
        "lea          (%[src],%[s],2),%[temp]        \n"
        "vmovdqu      (%[temp]),%%xmm2               \n"
        "vmovdqu      (%[temp],%[s]),%%xmm3          \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"
        "vmovdqu      (%[temp]),%%xmm4               \n"
        "vmovdqu      (%[temp],%[s]),%%xmm5          \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"
        "vmovdqu      (%[temp]),%%xmm6               \n"
        "vmovdqu      (%[temp],%[s]),%%xmm7          \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"

        "vinserti32x4 $1,(%[temp]),%%zmm0,%%zmm0     \n"
        "vinserti32x4 $1,(%[temp],%[s]),%%zmm1,%%zmm1 \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"
        "vinserti32x4 $1,(%[temp]),%%zmm2,%%zmm2     \n"
        "vinserti32x4 $1,(%[temp],%[s]),%%zmm3,%%zmm3 \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"
        "vinserti32x4 $1,(%[temp]),%%zmm4,%%zmm4     \n"
        "vinserti32x4 $1,(%[temp],%[s]),%%zmm5,%%zmm5 \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"
        "vinserti32x4 $1,(%[temp]),%%zmm6,%%zmm6     \n"
        "vinserti32x4 $1,(%[temp],%[s]),%%zmm7,%%zmm7 \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"

        "vinserti32x4 $2,(%[temp]),%%zmm0,%%zmm0     \n"
        "vinserti32x4 $2,(%[temp],%[s]),%%zmm1,%%zmm1 \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"
        "vinserti32x4 $2,(%[temp]),%%zmm2,%%zmm2     \n"
        "vinserti32x4 $2,(%[temp],%[s]),%%zmm3,%%zmm3 \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"
        "vinserti32x4 $2,(%[temp]),%%zmm4,%%zmm4     \n"
        "vinserti32x4 $2,(%[temp],%[s]),%%zmm5,%%zmm5 \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"
        "vinserti32x4 $2,(%[temp]),%%zmm6,%%zmm6     \n"
        "vinserti32x4 $2,(%[temp],%[s]),%%zmm7,%%zmm7 \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"

        "vinserti32x4 $3,(%[temp]),%%zmm0,%%zmm0     \n"
        "vinserti32x4 $3,(%[temp],%[s]),%%zmm1,%%zmm1 \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"
        "vinserti32x4 $3,(%[temp]),%%zmm2,%%zmm2     \n"
        "vinserti32x4 $3,(%[temp],%[s]),%%zmm3,%%zmm3 \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"
        "vinserti32x4 $3,(%[temp]),%%zmm4,%%zmm4     \n"
        "vinserti32x4 $3,(%[temp],%[s]),%%zmm5,%%zmm5 \n"
        "lea          (%[temp],%[s],2),%[temp]       \n"
        "vinserti32x4 $3,(%[temp]),%%zmm6,%%zmm6     \n"
        "vinserti32x4 $3,(%[temp],%[s]),%%zmm7,%%zmm7 \n"
        "add          $0x10,%[src]                   \n"

        // Stage 1: 16-bit unpack -> zmm8..zmm15
        "vpunpcklwd   %%zmm1,%%zmm0,%%zmm8           \n"
        "vpunpckhwd   %%zmm1,%%zmm0,%%zmm9           \n"
        "vpunpcklwd   %%zmm3,%%zmm2,%%zmm10          \n"
        "vpunpckhwd   %%zmm3,%%zmm2,%%zmm11          \n"
        "vpunpcklwd   %%zmm5,%%zmm4,%%zmm12          \n"
        "vpunpckhwd   %%zmm5,%%zmm4,%%zmm13          \n"
        "vpunpcklwd   %%zmm7,%%zmm6,%%zmm14          \n"
        "vpunpckhwd   %%zmm7,%%zmm6,%%zmm15          \n"

        // Stage 2: 32-bit unpack -> zmm0..zmm7
        "vpunpckldq   %%zmm10,%%zmm8,%%zmm0          \n"
        "vpunpckhdq   %%zmm10,%%zmm8,%%zmm1          \n"
        "vpunpckldq   %%zmm11,%%zmm9,%%zmm2          \n"
        "vpunpckhdq   %%zmm11,%%zmm9,%%zmm3          \n"
        "vpunpckldq   %%zmm14,%%zmm12,%%zmm4         \n"
        "vpunpckhdq   %%zmm14,%%zmm12,%%zmm5         \n"
        "vpunpckldq   %%zmm15,%%zmm13,%%zmm6         \n"
        "vpunpckhdq   %%zmm15,%%zmm13,%%zmm7         \n"

        // Stage 3: 64-bit unpack -> zmm8..zmm15
        "vpunpcklqdq  %%zmm4,%%zmm0,%%zmm8           \n"
        "vpunpckhqdq  %%zmm4,%%zmm0,%%zmm9           \n"
        "vpunpcklqdq  %%zmm5,%%zmm1,%%zmm10          \n"
        "vpunpckhqdq  %%zmm5,%%zmm1,%%zmm11          \n"
        "vpunpcklqdq  %%zmm6,%%zmm2,%%zmm12          \n"
        "vpunpckhqdq  %%zmm6,%%zmm2,%%zmm13          \n"
        "vpunpcklqdq  %%zmm7,%%zmm3,%%zmm14          \n"
        "vpunpckhqdq  %%zmm7,%%zmm3,%%zmm15          \n"

        "vmovdqu16    %%zmm8,(%[dst])                \n"
        "vmovdqu16    %%zmm9,(%[dst],%[d])           \n"
        "lea          (%[dst],%[d],2),%[dst]         \n"
        "vmovdqu16    %%zmm10,(%[dst])               \n"
        "vmovdqu16    %%zmm11,(%[dst],%[d])          \n"
        "lea          (%[dst],%[d],2),%[dst]         \n"
        "vmovdqu16    %%zmm12,(%[dst])               \n"
        "vmovdqu16    %%zmm13,(%[dst],%[d])          \n"
        "lea          (%[dst],%[d],2),%[dst]         \n"
        "vmovdqu16    %%zmm14,(%[dst])               \n"
        "vmovdqu16    %%zmm15,(%[dst],%[d])          \n"
        "lea          (%[dst],%[d],2),%[dst]         \n"
        "sub          $0x8,%[cnt]                    \n"
        "jg           1b                             \n"
        "vzeroupper                                  \n"
        : [src] "+r"(src_b),  // %[src]
          [dst] "+r"(dst_b),  // %[dst]
          [cnt] "+r"(cnt),    // %[cnt]
          [temp] "=&r"(temp)  // %[temp]
        : [s] "r"(s),         // %[s]
          [d] "r"(d)          // %[d]
        : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5",
          "xmm6", "xmm7", "xmm8", "xmm9", "xmm10", "xmm11", "xmm12", "xmm13",
          "xmm14", "xmm15");
    width -= n;
  }
  if (width > 0) {
    const uint32_t col_mask = (1u << width) - 1;
    const uint8_t* temp;
    asm volatile(
        "kmovw        %[col_mask],%%k1                   \n"
        "vmovdqu16    (%[src]),%%xmm0%{%%k1%}%{z%}       \n"
        "vmovdqu16    (%[src],%[s]),%%xmm1%{%%k1%}%{z%}  \n"
        "lea          (%[src],%[s],2),%[temp]            \n"
        "vmovdqu16    (%[temp]),%%xmm2%{%%k1%}%{z%}      \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm3%{%%k1%}%{z%} \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu16    (%[temp]),%%xmm4%{%%k1%}%{z%}      \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm5%{%%k1%}%{z%} \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu16    (%[temp]),%%xmm6%{%%k1%}%{z%}      \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm7%{%%k1%}%{z%} \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"

        "vmovdqu16    (%[temp]),%%xmm16%{%%k1%}%{z%}     \n"
        "vinserti32x4 $1,%%xmm16,%%zmm0,%%zmm0           \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm16%{%%k1%}%{z%} \n"
        "vinserti32x4 $1,%%xmm16,%%zmm1,%%zmm1           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu16    (%[temp]),%%xmm16%{%%k1%}%{z%}     \n"
        "vinserti32x4 $1,%%xmm16,%%zmm2,%%zmm2           \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm16%{%%k1%}%{z%} \n"
        "vinserti32x4 $1,%%xmm16,%%zmm3,%%zmm3           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu16    (%[temp]),%%xmm16%{%%k1%}%{z%}     \n"
        "vinserti32x4 $1,%%xmm16,%%zmm4,%%zmm4           \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm16%{%%k1%}%{z%} \n"
        "vinserti32x4 $1,%%xmm16,%%zmm5,%%zmm5           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu16    (%[temp]),%%xmm16%{%%k1%}%{z%}     \n"
        "vinserti32x4 $1,%%xmm16,%%zmm6,%%zmm6           \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm16%{%%k1%}%{z%} \n"
        "vinserti32x4 $1,%%xmm16,%%zmm7,%%zmm7           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"

        "vmovdqu16    (%[temp]),%%xmm16%{%%k1%}%{z%}     \n"
        "vinserti32x4 $2,%%xmm16,%%zmm0,%%zmm0           \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm16%{%%k1%}%{z%} \n"
        "vinserti32x4 $2,%%xmm16,%%zmm1,%%zmm1           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu16    (%[temp]),%%xmm16%{%%k1%}%{z%}     \n"
        "vinserti32x4 $2,%%xmm16,%%zmm2,%%zmm2           \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm16%{%%k1%}%{z%} \n"
        "vinserti32x4 $2,%%xmm16,%%zmm3,%%zmm3           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu16    (%[temp]),%%xmm16%{%%k1%}%{z%}     \n"
        "vinserti32x4 $2,%%xmm16,%%zmm4,%%zmm4           \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm16%{%%k1%}%{z%} \n"
        "vinserti32x4 $2,%%xmm16,%%zmm5,%%zmm5           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu16    (%[temp]),%%xmm16%{%%k1%}%{z%}     \n"
        "vinserti32x4 $2,%%xmm16,%%zmm6,%%zmm6           \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm16%{%%k1%}%{z%} \n"
        "vinserti32x4 $2,%%xmm16,%%zmm7,%%zmm7           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"

        "vmovdqu16    (%[temp]),%%xmm16%{%%k1%}%{z%}     \n"
        "vinserti32x4 $3,%%xmm16,%%zmm0,%%zmm0           \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm16%{%%k1%}%{z%} \n"
        "vinserti32x4 $3,%%xmm16,%%zmm1,%%zmm1           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu16    (%[temp]),%%xmm16%{%%k1%}%{z%}     \n"
        "vinserti32x4 $3,%%xmm16,%%zmm2,%%zmm2           \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm16%{%%k1%}%{z%} \n"
        "vinserti32x4 $3,%%xmm16,%%zmm3,%%zmm3           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu16    (%[temp]),%%xmm16%{%%k1%}%{z%}     \n"
        "vinserti32x4 $3,%%xmm16,%%zmm4,%%zmm4           \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm16%{%%k1%}%{z%} \n"
        "vinserti32x4 $3,%%xmm16,%%zmm5,%%zmm5           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu16    (%[temp]),%%xmm16%{%%k1%}%{z%}     \n"
        "vinserti32x4 $3,%%xmm16,%%zmm6,%%zmm6           \n"
        "vmovdqu16    (%[temp],%[s]),%%xmm16%{%%k1%}%{z%} \n"
        "vinserti32x4 $3,%%xmm16,%%zmm7,%%zmm7           \n"

        // Stage 1: 16-bit unpack -> zmm8..zmm15
        "vpunpcklwd   %%zmm1,%%zmm0,%%zmm8               \n"
        "vpunpckhwd   %%zmm1,%%zmm0,%%zmm9               \n"
        "vpunpcklwd   %%zmm3,%%zmm2,%%zmm10              \n"
        "vpunpckhwd   %%zmm3,%%zmm2,%%zmm11              \n"
        "vpunpcklwd   %%zmm5,%%zmm4,%%zmm12              \n"
        "vpunpckhwd   %%zmm5,%%zmm4,%%zmm13              \n"
        "vpunpcklwd   %%zmm7,%%zmm6,%%zmm14              \n"
        "vpunpckhwd   %%zmm7,%%zmm6,%%zmm15              \n"

        // Stage 2: 32-bit unpack -> zmm0..zmm7
        "vpunpckldq   %%zmm10,%%zmm8,%%zmm0              \n"
        "vpunpckhdq   %%zmm10,%%zmm8,%%zmm1              \n"
        "vpunpckldq   %%zmm11,%%zmm9,%%zmm2              \n"
        "vpunpckhdq   %%zmm11,%%zmm9,%%zmm3              \n"
        "vpunpckldq   %%zmm14,%%zmm12,%%zmm4             \n"
        "vpunpckhdq   %%zmm14,%%zmm12,%%zmm5             \n"
        "vpunpckldq   %%zmm15,%%zmm13,%%zmm6             \n"
        "vpunpckhdq   %%zmm15,%%zmm13,%%zmm7             \n"

        // Stage 3: 64-bit unpack -> zmm8..zmm15
        "vpunpcklqdq  %%zmm4,%%zmm0,%%zmm8               \n"
        "vpunpckhqdq  %%zmm4,%%zmm0,%%zmm9               \n"
        "vpunpcklqdq  %%zmm5,%%zmm1,%%zmm10              \n"
        "vpunpckhqdq  %%zmm5,%%zmm1,%%zmm11              \n"
        "vpunpcklqdq  %%zmm6,%%zmm2,%%zmm12              \n"
        "vpunpckhqdq  %%zmm6,%%zmm2,%%zmm13              \n"
        "vpunpcklqdq  %%zmm7,%%zmm3,%%zmm14              \n"
        "vpunpckhqdq  %%zmm7,%%zmm3,%%zmm15              \n"

        "vmovdqu16    %%zmm8,(%[dst])                    \n"
        "cmp          $1,%[width]                        \n"
        "jle          2f                                 \n"
        "vmovdqu16    %%zmm9,(%[dst],%[d])               \n"
        "cmp          $2,%[width]                        \n"
        "jle          2f                                 \n"
        "lea          (%[dst],%[d],2),%[dst]             \n"
        "vmovdqu16    %%zmm10,(%[dst])                   \n"
        "cmp          $3,%[width]                        \n"
        "jle          2f                                 \n"
        "vmovdqu16    %%zmm11,(%[dst],%[d])              \n"
        "cmp          $4,%[width]                        \n"
        "jle          2f                                 \n"
        "lea          (%[dst],%[d],2),%[dst]             \n"
        "vmovdqu16    %%zmm12,(%[dst])                   \n"
        "cmp          $5,%[width]                        \n"
        "jle          2f                                 \n"
        "vmovdqu16    %%zmm13,(%[dst],%[d])              \n"
        "cmp          $6,%[width]                        \n"
        "jle          2f                                 \n"
        "lea          (%[dst],%[d],2),%[dst]             \n"
        "vmovdqu16    %%zmm14,(%[dst])                   \n"
        "2:                                              \n"
        "vzeroupper                                      \n"
        : [dst] "+r"(dst_b),         // %[dst]
          [temp] "=&r"(temp)         // %[temp]
        : [src] "r"(src_b),          // %[src]
          [s] "r"(s),                // %[s]
          [d] "r"(d),                // %[d]
          [col_mask] "r"(col_mask),  // %[col_mask]
          [width] "r"(width)         // %[width]
        : "memory", "cc", "k1", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5",
          "xmm6", "xmm7", "xmm8", "xmm9", "xmm10", "xmm11", "xmm12", "xmm13",
          "xmm14", "xmm15", "xmm16");
  }
}
#endif  // defined(HAS_TRANSPOSEWX32_16_AVX512BW)

#if defined(HAS_TRANSPOSEWXH_16_ACEV1)
LIBYUV_TARGET_ACEV1
void TransposeWxH_16_ACEV1(const uint16_t* src,
                           int src_stride,
                           uint16_t* dst,
                           int dst_stride,
                           int width,
                           int height) {
  if (width <= 0 || height <= 0) {
    return;
  }
  const uint8_t* tilecfg = kTileCfgPalette2;
  const uint16_t* src2;
  const uint16_t* src3;
  uint16_t* dst2;
  int w;
  int cnt;
  asm volatile(
      "ldtilecfg (%[tilecfg])                           \n"

      // Process up to 16 16-bit rows per iteration of the outer loop.
      "1:                                               \n"
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[height]                        \n"
      "cmovlel   %k[height], %k[cnt]                    \n"
      "movl      $-1, %%eax                             \n"
      "bzhil     %k[cnt], %%eax, %%eax                  \n"
      "kmovw     %%eax, %%k2                            \n"
      "movq      %[src], %[src2]                        \n"
      "movq      %[dst], %[dst2]                        \n"
      "movl      %[width], %k[w]                        \n"

      // Process up to 16 16-bit columns per iteration of the inner loop.
      "2:                                               \n"
      "movl      $16, %%eax                             \n"
      "cmpl      $16, %k[w]                             \n"
      "cmovlel   %k[w], %%eax                           \n"
      "movl      $-1, %k[cnt]                           \n"
      "bzhil     %%eax, %k[cnt], %k[cnt]                \n"
      "kmovw     %k[cnt], %%k1                          \n"
      "movq      %[src2], %[src3]                       \n"

      // Load H <= 16 rows into TMM0 columns.
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[height]                        \n"
      "cmovlel   %k[height], %k[cnt]                    \n"
      "xorl      %%eax, %%eax                           \n"
      "3:                                               \n"
      "vpmovzxwd (%[src3]), %%zmm0%{%%k1%}%{z%}         \n"
      // tilemovcol %eax, %zmm0, %tmm0
      ".byte     0x62, 0xf2, 0xfd, 0x48, 0x4b, 0xc0     \n"
      "addq      %[src_stride], %[src3]                 \n"
      "incl      %%eax                                  \n"
      "cmpl      %k[cnt], %%eax                         \n"
      "jne       3b                                     \n"

      // Store W <= 16 rows from TMM0 rows.
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[w]                             \n"
      "cmovlel   %k[w], %k[cnt]                         \n"
      "xorl      %%eax, %%eax                           \n"
      "4:                                               \n"
      // tilemovrow %eax, %tmm0, %zmm0
      ".byte     0x62, 0xf2, 0x7d, 0x48, 0x4a, 0xc0     \n"
      "vpmovdw   %%zmm0, (%[dst2])%{%%k2%}              \n"
      "addq      %[dst_stride], %[dst2]                 \n"
      "incl      %%eax                                  \n"
      "cmpl      %k[cnt], %%eax                         \n"
      "jne       4b                                     \n"

      "addq      $32, %[src2]                           \n"
      "subl      $16, %k[w]                             \n"
      "jg        2b                                     \n"

      "movq      %[src_stride], %%rax                   \n"
      "salq      $4, %%rax                              \n"
      "addq      %%rax, %[src]                          \n"
      "addq      $32, %[dst]                            \n"
      "subl      $16, %k[height]                        \n"
      "jg        1b                                     \n"

      "tilerelease                                      \n"
      "vzeroupper                                       \n"
      : [src] "+r"(src),                              // %[src]
        [dst] "+r"(dst),                              // %[dst]
        [height] "+r"(height),                        // %[height]
        [tilecfg] "+&a"(tilecfg),                     // %[tilecfg] (rax)
        [src2] "=&r"(src2),                           // %[src2]
        [src3] "=&r"(src3),                           // %[src3]
        [dst2] "=&r"(dst2),                           // %[dst2]
        [w] "=&r"(w),                                 // %[w]
        [cnt] "=&r"(cnt)                              // %[cnt]
      : [src_stride] "r"((ptrdiff_t)src_stride * 2),  // %[src_stride]
        [dst_stride] "r"((ptrdiff_t)dst_stride * 2),  // %[dst_stride]
        [width] "rm"(width)                           // %[width]
      : "memory", "cc", "k1", "k2", "xmm0"
#if defined(__clang__)
        ,
        "tmm0"
#endif
  );
}
#endif  // defined(HAS_TRANSPOSEWXH_16_ACEV1)

#if defined(HAS_TRANSPOSEWX4_32_SSE2)
// Transpose 32 bit values (ARGB) in 4x4 tiles using SSE2 (xmm0..xmm5). Width
// (source row count) is a multiple of 4.
void TransposeWx4_32_SSE2(const uint8_t* src,
                          int src_stride,
                          uint8_t* dst,
                          int dst_stride,
                          int width) {
  const ptrdiff_t s = src_stride;
  const ptrdiff_t d = dst_stride;
  uintptr_t temp;
  asm volatile(
      "1:                                          \n"
      "movdqu       (%[src]),%%xmm0                \n"
      "movdqu       (%[src],%[s]),%%xmm1           \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "movdqu       (%[temp]),%%xmm2               \n"
      "movdqu       (%[temp],%[s]),%%xmm3          \n"
      "lea          (%[temp],%[s],2),%[src]        \n"

      "movdqa       %%xmm0,%%xmm4                  \n"
      "punpckldq    %%xmm1,%%xmm0                  \n"
      "punpckhdq    %%xmm1,%%xmm4                  \n"
      "movdqa       %%xmm2,%%xmm5                  \n"
      "punpckldq    %%xmm3,%%xmm2                  \n"
      "punpckhdq    %%xmm3,%%xmm5                  \n"

      "movdqa       %%xmm0,%%xmm1                  \n"
      "punpcklqdq   %%xmm2,%%xmm0                  \n"
      "punpckhqdq   %%xmm2,%%xmm1                  \n"
      "movdqa       %%xmm4,%%xmm3                  \n"
      "punpcklqdq   %%xmm5,%%xmm4                  \n"
      "punpckhqdq   %%xmm5,%%xmm3                  \n"

      "movdqu       %%xmm0,(%[dst])                \n"
      "movdqu       %%xmm1,(%[dst],%[d])           \n"
      "lea          (%[dst],%[d],2),%[temp]        \n"
      "movdqu       %%xmm4,(%[temp])               \n"
      "movdqu       %%xmm3,(%[temp],%[d])          \n"
      "add          $0x10,%[dst]                   \n"
      "subl         $0x4,%[width]                  \n"
      "jg           1b                             \n"
      : [src] "+r"(src), [dst] "+r"(dst),
#if defined(__i386__)
        [width] "+m"(width),
#else
        [width] "+rm"(width),
#endif
        [temp] "=&r"(temp)
      : [s] "r"(s), [d] "r"(d)
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5");
}
#endif  // defined(HAS_TRANSPOSEWX4_32_SSE2)

#if defined(HAS_TRANSPOSEWX4_32_AVX2)
// Transpose 32 bit values (ARGB). Read a column of 4 pixels across 8 rows per
// AVX2 iteration (with a 4-row VEX 128-bit tail) and write 4 destination rows.
void TransposeWx4_32_AVX2(const uint8_t* src,
                          int src_stride,
                          uint8_t* dst,
                          int dst_stride,
                          int width) {
  const ptrdiff_t s = src_stride;
  const ptrdiff_t d = dst_stride;
  uintptr_t temp;
  asm volatile(
      "subl         $0x8,%[width]                  \n"
      "jl           2f                             \n"

      // Main loop: 8 source rows of 4 pixels -> 4 dst rows of 8 pixels (32 B).
      "1:                                          \n"
      "vmovdqu      (%[src]),%%xmm0                \n"
      "vmovdqu      (%[src],%[s]),%%xmm1           \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "vmovdqu      (%[temp]),%%xmm2               \n"
      "vmovdqu      (%[temp],%[s]),%%xmm3          \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vinserti128  $1,(%[temp]),%%ymm0,%%ymm0     \n"
      "vinserti128  $1,(%[temp],%[s]),%%ymm1,%%ymm1 \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vinserti128  $1,(%[temp]),%%ymm2,%%ymm2     \n"
      "vinserti128  $1,(%[temp],%[s]),%%ymm3,%%ymm3 \n"
      "lea          (%[temp],%[s],2),%[src]        \n"

      "vpunpckldq   %%ymm1,%%ymm0,%%ymm4           \n"
      "vpunpckldq   %%ymm3,%%ymm2,%%ymm5           \n"
      "vpunpckhdq   %%ymm1,%%ymm0,%%ymm6           \n"
      "vpunpckhdq   %%ymm3,%%ymm2,%%ymm7           \n"

      "vpunpcklqdq  %%ymm5,%%ymm4,%%ymm0           \n"
      "vpunpckhqdq  %%ymm5,%%ymm4,%%ymm1           \n"
      "vpunpcklqdq  %%ymm7,%%ymm6,%%ymm2           \n"
      "vpunpckhqdq  %%ymm7,%%ymm6,%%ymm3           \n"

      "vmovdqu      %%ymm0,(%[dst])                \n"
      "vmovdqu      %%ymm1,(%[dst],%[d])           \n"
      "lea          (%[dst],%[d],2),%[temp]        \n"
      "vmovdqu      %%ymm2,(%[temp])               \n"
      "vmovdqu      %%ymm3,(%[temp],%[d])          \n"
      "add          $0x20,%[dst]                   \n"
      "subl         $0x8,%[width]                  \n"
      "jge          1b                             \n"

      // Tail: 4 source rows of 4 pixels -> 4 dst rows of 4 pixels (16 B).
      "2:                                          \n"
      "addl         $0x8,%[width]                  \n"
      "je           99f                            \n"
      "vmovdqu      (%[src]),%%xmm0                \n"
      "vmovdqu      (%[src],%[s]),%%xmm1           \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "vmovdqu      (%[temp]),%%xmm2               \n"
      "vmovdqu      (%[temp],%[s]),%%xmm3          \n"

      "vpunpckldq   %%xmm1,%%xmm0,%%xmm4           \n"
      "vpunpckldq   %%xmm3,%%xmm2,%%xmm5           \n"
      "vpunpckhdq   %%xmm1,%%xmm0,%%xmm6           \n"
      "vpunpckhdq   %%xmm3,%%xmm2,%%xmm7           \n"

      "vpunpcklqdq  %%xmm5,%%xmm4,%%xmm0           \n"
      "vpunpckhqdq  %%xmm5,%%xmm4,%%xmm1           \n"
      "vpunpcklqdq  %%xmm7,%%xmm6,%%xmm2           \n"
      "vpunpckhqdq  %%xmm7,%%xmm6,%%xmm3           \n"

      "vmovdqu      %%xmm0,(%[dst])                \n"
      "vmovdqu      %%xmm1,(%[dst],%[d])           \n"
      "lea          (%[dst],%[d],2),%[temp]        \n"
      "vmovdqu      %%xmm2,(%[temp])               \n"
      "vmovdqu      %%xmm3,(%[temp],%[d])          \n"

      "99:                                         \n"
      "vzeroupper                                  \n"
      : [src] "+r"(src),       // %[src]
        [dst] "+r"(dst),       // %[dst]
        [width] "+rm"(width),  // %[width]
        [temp] "=&r"(temp)     // %[temp]
      : [s] "r"(s),            // %[s]
        [d] "r"(d)             // %[d]
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6",
        "xmm7");
}
#endif  // defined(HAS_TRANSPOSEWX4_32_AVX2)

#if defined(HAS_TRANSPOSEWX8_32_AVX2)
// Transpose 8 rows of 32 bit plane (width multiple of 4) using 4x8 YMM vertical
// tiles in ymm0..ymm7.
void TransposeWx8_32_AVX2(const uint8_t* src,
                          int src_stride,
                          uint8_t* dst,
                          int dst_stride,
                          int width) {
  const ptrdiff_t s = src_stride;
  const ptrdiff_t d = dst_stride;
  const uint8_t* temp;
  asm volatile(
      "1:                                          \n"
      "vmovdqu      (%[src]),%%xmm0                \n"
      "vmovdqu      (%[src],%[s]),%%xmm1           \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "vmovdqu      (%[temp]),%%xmm2               \n"
      "vmovdqu      (%[temp],%[s]),%%xmm3          \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"

      "vinserti128  $1,(%[temp]),%%ymm0,%%ymm0     \n"
      "vinserti128  $1,(%[temp],%[s]),%%ymm1,%%ymm1 \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vinserti128  $1,(%[temp]),%%ymm2,%%ymm2     \n"
      "vinserti128  $1,(%[temp],%[s]),%%ymm3,%%ymm3 \n"
      "add          $0x10,%[src]                   \n"

      // Stage 1: 32-bit unpack across both 128-bit lanes
      "vpunpckldq   %%ymm1,%%ymm0,%%ymm4           \n"
      "vpunpckldq   %%ymm3,%%ymm2,%%ymm5           \n"
      "vpunpckhdq   %%ymm1,%%ymm0,%%ymm6           \n"
      "vpunpckhdq   %%ymm3,%%ymm2,%%ymm7           \n"

      // Stage 2: 64-bit unpack across both 128-bit lanes
      "vpunpcklqdq  %%ymm5,%%ymm4,%%ymm0           \n"
      "vpunpckhqdq  %%ymm5,%%ymm4,%%ymm1           \n"
      "vpunpcklqdq  %%ymm7,%%ymm6,%%ymm2           \n"
      "vpunpckhqdq  %%ymm7,%%ymm6,%%ymm3           \n"

      // Store 4 full 256-bit (32 B) rows = 8 32-bit pixels each
      "vmovdqu      %%ymm0,(%[dst])                \n"
      "vmovdqu      %%ymm1,(%[dst],%[d])           \n"
      "lea          (%[dst],%[d],2),%[dst]         \n"
      "vmovdqu      %%ymm2,(%[dst])                \n"
      "vmovdqu      %%ymm3,(%[dst],%[d])           \n"
      "lea          (%[dst],%[d],2),%[dst]         \n"
      "subl         $0x4,%[width]                  \n"
      "jg           1b                             \n"
      "vzeroupper                                  \n"
      : [src] "+r"(src),       // %[src]
        [dst] "+r"(dst),       // %[dst]
        [width] "+rm"(width),  // %[width]
        [temp] "=&r"(temp)     // %[temp]
      : [s] "r"(s),            // %[s]
        [d] "r"(d)             // %[d]
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6",
        "xmm7");
}
#endif  // defined(HAS_TRANSPOSEWX8_32_AVX2)

#if defined(HAS_TRANSPOSEWXH_32_AVX2)
// Transpose rem_w (1..3) columns x 8 rows of 32-bit pixels using AVX2.
static void TransposeRemWx8_32_AVX2(const uint8_t* src,
                                    ptrdiff_t s,
                                    uint8_t* dst,
                                    ptrdiff_t d,
                                    int rem_w) {
  const uint8_t* temp;
  asm volatile(
      "cmpl         $2,%[rem_w]                    \n"
      "jl           1f                             \n"
      "je           2f                             \n"

      // rem_w == 3: load 12 bytes per row from 8 rows.
      "vmovq        (%[src]),%%xmm0                \n"
      "vpinsrd      $2,8(%[src]),%%xmm0,%%xmm0     \n"
      "vmovq        (%[src],%[s]),%%xmm1           \n"
      "vpinsrd      $2,8(%[src],%[s]),%%xmm1,%%xmm1 \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "vmovq        (%[temp]),%%xmm2               \n"
      "vpinsrd      $2,8(%[temp]),%%xmm2,%%xmm2    \n"
      "vmovq        (%[temp],%[s]),%%xmm3          \n"
      "vpinsrd      $2,8(%[temp],%[s]),%%xmm3,%%xmm3 \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vmovq        (%[temp]),%%xmm4               \n"
      "vpinsrd      $2,8(%[temp]),%%xmm4,%%xmm4    \n"
      "vinserti128  $1,%%xmm4,%%ymm0,%%ymm0        \n"
      "vmovq        (%[temp],%[s]),%%xmm5          \n"
      "vpinsrd      $2,8(%[temp],%[s]),%%xmm5,%%xmm5 \n"
      "vinserti128  $1,%%xmm5,%%ymm1,%%ymm1        \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vmovq        (%[temp]),%%xmm4               \n"
      "vpinsrd      $2,8(%[temp]),%%xmm4,%%xmm4    \n"
      "vinserti128  $1,%%xmm4,%%ymm2,%%ymm2        \n"
      "vmovq        (%[temp],%[s]),%%xmm5          \n"
      "vpinsrd      $2,8(%[temp],%[s]),%%xmm5,%%xmm5 \n"
      "vinserti128  $1,%%xmm5,%%ymm3,%%ymm3        \n"
      "jmp          3f                             \n"

      // rem_w == 2: load 8 bytes per row from 8 rows.
      "2:                                          \n"
      "vmovq        (%[src]),%%xmm0                \n"
      "vmovq        (%[src],%[s]),%%xmm1           \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "vmovq        (%[temp]),%%xmm2               \n"
      "vmovq        (%[temp],%[s]),%%xmm3          \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vmovq        (%[temp]),%%xmm4               \n"
      "vinserti128  $1,%%xmm4,%%ymm0,%%ymm0        \n"
      "vmovq        (%[temp],%[s]),%%xmm5          \n"
      "vinserti128  $1,%%xmm5,%%ymm1,%%ymm1        \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vmovq        (%[temp]),%%xmm4               \n"
      "vinserti128  $1,%%xmm4,%%ymm2,%%ymm2        \n"
      "vmovq        (%[temp],%[s]),%%xmm5          \n"
      "vinserti128  $1,%%xmm5,%%ymm3,%%ymm3        \n"
      "jmp          3f                             \n"

      // rem_w == 1: load 4 bytes per row from 8 rows.
      "1:                                          \n"
      "vmovd        (%[src]),%%xmm0                \n"
      "vmovd        (%[src],%[s]),%%xmm1           \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "vmovd        (%[temp]),%%xmm2               \n"
      "vmovd        (%[temp],%[s]),%%xmm3          \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vmovd        (%[temp]),%%xmm4               \n"
      "vinserti128  $1,%%xmm4,%%ymm0,%%ymm0        \n"
      "vmovd        (%[temp],%[s]),%%xmm5          \n"
      "vinserti128  $1,%%xmm5,%%ymm1,%%ymm1        \n"
      "lea          (%[temp],%[s],2),%[temp]       \n"
      "vmovd        (%[temp]),%%xmm4               \n"
      "vinserti128  $1,%%xmm4,%%ymm2,%%ymm2        \n"
      "vmovd        (%[temp],%[s]),%%xmm5          \n"
      "vinserti128  $1,%%xmm5,%%ymm3,%%ymm3        \n"

      "3:                                          \n"
      "vpunpckldq   %%ymm1,%%ymm0,%%ymm4           \n"
      "vpunpckldq   %%ymm3,%%ymm2,%%ymm5           \n"
      "vpunpcklqdq  %%ymm5,%%ymm4,%%ymm6           \n"
      "vmovdqu      %%ymm6,(%[dst])                \n"
      "cmpl         $1,%[rem_w]                    \n"
      "jle          4f                             \n"
      "vpunpckhqdq  %%ymm5,%%ymm4,%%ymm7           \n"
      "vmovdqu      %%ymm7,(%[dst],%[d])           \n"
      "cmpl         $2,%[rem_w]                    \n"
      "jle          4f                             \n"
      "vpunpckhdq   %%ymm1,%%ymm0,%%ymm4           \n"
      "vpunpckhdq   %%ymm3,%%ymm2,%%ymm5           \n"
      "vpunpcklqdq  %%ymm5,%%ymm4,%%ymm6           \n"
      "vmovdqu      %%ymm6,(%[dst],%[d],2)         \n"
      "4:                                          \n"
      "vzeroupper                                  \n"
      : [temp] "=&r"(temp)
      : [src] "r"(src),
        [s] "r"(s),
        [dst] "r"(dst),
        [d] "r"(d),
        [rem_w] "rm"(rem_w)
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6",
        "xmm7");
}

// Transpose rem_w (1..3) columns x 4 rows of 32-bit pixels using VEX 128-bit.
static void TransposeRemWx4_32_AVX2(const uint8_t* src,
                                    ptrdiff_t s,
                                    uint8_t* dst,
                                    ptrdiff_t d,
                                    int rem_w) {
  const uint8_t* temp;
  asm volatile(
      "cmpl         $2,%[rem_w]                    \n"
      "jl           1f                             \n"
      "je           2f                             \n"

      // rem_w == 3: load 12 bytes per row from 4 rows.
      "vmovq        (%[src]),%%xmm0                \n"
      "vpinsrd      $2,8(%[src]),%%xmm0,%%xmm0     \n"
      "vmovq        (%[src],%[s]),%%xmm1           \n"
      "vpinsrd      $2,8(%[src],%[s]),%%xmm1,%%xmm1 \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "vmovq        (%[temp]),%%xmm2               \n"
      "vpinsrd      $2,8(%[temp]),%%xmm2,%%xmm2    \n"
      "vmovq        (%[temp],%[s]),%%xmm3          \n"
      "vpinsrd      $2,8(%[temp],%[s]),%%xmm3,%%xmm3 \n"
      "jmp          3f                             \n"

      // rem_w == 2: load 8 bytes per row from 4 rows.
      "2:                                          \n"
      "vmovq        (%[src]),%%xmm0                \n"
      "vmovq        (%[src],%[s]),%%xmm1           \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "vmovq        (%[temp]),%%xmm2               \n"
      "vmovq        (%[temp],%[s]),%%xmm3          \n"
      "jmp          3f                             \n"

      // rem_w == 1: load 4 bytes per row from 4 rows.
      "1:                                          \n"
      "vmovd        (%[src]),%%xmm0                \n"
      "vmovd        (%[src],%[s]),%%xmm1           \n"
      "lea          (%[src],%[s],2),%[temp]        \n"
      "vmovd        (%[temp]),%%xmm2               \n"
      "vmovd        (%[temp],%[s]),%%xmm3          \n"

      "3:                                          \n"
      "vpunpckldq   %%xmm1,%%xmm0,%%xmm4           \n"
      "vpunpckldq   %%xmm3,%%xmm2,%%xmm5           \n"
      "vpunpcklqdq  %%xmm5,%%xmm4,%%xmm6           \n"
      "vmovdqu      %%xmm6,(%[dst])                \n"
      "cmpl         $1,%[rem_w]                    \n"
      "jle          4f                             \n"
      "vpunpckhqdq  %%xmm5,%%xmm4,%%xmm7           \n"
      "vmovdqu      %%xmm7,(%[dst],%[d])           \n"
      "cmpl         $2,%[rem_w]                    \n"
      "jle          4f                             \n"
      "vpunpckhdq   %%xmm1,%%xmm0,%%xmm4           \n"
      "vpunpckhdq   %%xmm3,%%xmm2,%%xmm5           \n"
      "vpunpcklqdq  %%xmm5,%%xmm4,%%xmm6           \n"
      "vmovdqu      %%xmm6,(%[dst],%[d],2)         \n"
      "4:                                          \n"
      : [temp] "=&r"(temp)
      : [src] "r"(src),
        [s] "r"(s),
        [dst] "r"(dst),
        [d] "r"(d),
        [rem_w] "rm"(rem_w)
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6",
        "xmm7");
}

// Transpose arbitrary WxH 32-bit plane using AVX2 (4x8, 8x4, 4x4, and 4x{1..3}
// tiles plus exact remainder handling).
void TransposeWxH_32_AVX2(const uint8_t* src,
                          int src_stride,
                          uint8_t* dst,
                          int dst_stride,
                          int width,
                          int height) {
  const ptrdiff_t s = src_stride;
  const ptrdiff_t d = dst_stride;
  const int w4 = width & ~3;
  const int rem_w = width & 3;

  // Tier 1: 8-row strips using 4x8 YMM tiles + rem_w x 8 YMM tail.
  while (height >= 8) {
    if (w4 > 0) {
      TransposeWx8_32_AVX2(src, src_stride, dst, dst_stride, w4);
    }
    if (rem_w > 0) {
      TransposeRemWx8_32_AVX2(src + (ptrdiff_t)w4 * 4, s,
                              dst + (ptrdiff_t)w4 * d, d, rem_w);
    }
    src += 8 * s;
    dst += 32;
    height -= 8;
  }

  // Tier 2: 4-row strip using 8x4 YMM tiles + 4x4 XMM block + rem_w x 4 tail.
  if (height >= 4) {
    const int w8 = width & ~7;
    if (w8 > 0) {
      const uint8_t* src_p = src;
      uint8_t* dst_p = dst;
      int cnt = w8;
      const uint8_t* temp;
      asm volatile(
          "1:                                          \n"
          "vmovdqu      (%[src]),%%ymm0                \n"
          "vmovdqu      (%[src],%[s]),%%ymm1           \n"
          "lea          (%[src],%[s],2),%[temp]        \n"
          "vmovdqu      (%[temp]),%%ymm2               \n"
          "vmovdqu      (%[temp],%[s]),%%ymm3          \n"
          "add          $0x20,%[src]                   \n"

          "vpunpckldq   %%ymm1,%%ymm0,%%ymm4           \n"
          "vpunpckldq   %%ymm3,%%ymm2,%%ymm5           \n"
          "vpunpckhdq   %%ymm1,%%ymm0,%%ymm6           \n"
          "vpunpckhdq   %%ymm3,%%ymm2,%%ymm7           \n"

          "vpunpcklqdq  %%ymm5,%%ymm4,%%ymm0           \n"
          "vpunpckhqdq  %%ymm5,%%ymm4,%%ymm1           \n"
          "vpunpcklqdq  %%ymm7,%%ymm6,%%ymm2           \n"
          "vpunpckhqdq  %%ymm7,%%ymm6,%%ymm3           \n"

          "vmovdqu      %%xmm0,(%[dst])                \n"
          "vmovdqu      %%xmm1,(%[dst],%[d])           \n"
          "lea          (%[dst],%[d],2),%[dst]         \n"
          "vmovdqu      %%xmm2,(%[dst])                \n"
          "vmovdqu      %%xmm3,(%[dst],%[d])           \n"
          "lea          (%[dst],%[d],2),%[dst]         \n"
          "vextracti128 $1,%%ymm0,(%[dst])             \n"
          "vextracti128 $1,%%ymm1,(%[dst],%[d])        \n"
          "lea          (%[dst],%[d],2),%[dst]         \n"
          "vextracti128 $1,%%ymm2,(%[dst])             \n"
          "vextracti128 $1,%%ymm3,(%[dst],%[d])        \n"
          "lea          (%[dst],%[d],2),%[dst]         \n"
          "subl         $0x8,%[cnt]                    \n"
          "jg           1b                             \n"
          "vzeroupper                                  \n"
          : [src] "+r"(src_p),
            [dst] "+r"(dst_p),
            [cnt] "+rm"(cnt),
            [temp] "=&r"(temp)
          : [s] "r"(s),
            [d] "r"(d)
          : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5",
            "xmm6", "xmm7");
    }
    if (width & 4) {
      const uint8_t* src_p = src + (ptrdiff_t)w8 * 4;
      uint8_t* dst_p = dst + (ptrdiff_t)w8 * d;
      uintptr_t temp;
      asm volatile(
          "vmovdqu      (%[src]),%%xmm0                \n"
          "vmovdqu      (%[src],%[s]),%%xmm1           \n"
          "lea          (%[src],%[s],2),%[temp]        \n"
          "vmovdqu      (%[temp]),%%xmm2               \n"
          "vmovdqu      (%[temp],%[s]),%%xmm3          \n"

          "vpunpckldq   %%xmm1,%%xmm0,%%xmm4           \n"
          "vpunpckldq   %%xmm3,%%xmm2,%%xmm5           \n"
          "vpunpckhdq   %%xmm1,%%xmm0,%%xmm6           \n"
          "vpunpckhdq   %%xmm3,%%xmm2,%%xmm7           \n"

          "vpunpcklqdq  %%xmm5,%%xmm4,%%xmm0           \n"
          "vpunpckhqdq  %%xmm5,%%xmm4,%%xmm1           \n"
          "vpunpcklqdq  %%xmm7,%%xmm6,%%xmm2           \n"
          "vpunpckhqdq  %%xmm7,%%xmm6,%%xmm3           \n"

          "vmovdqu      %%xmm0,(%[dst])                \n"
          "vmovdqu      %%xmm1,(%[dst],%[d])           \n"
          "lea          (%[dst],%[d],2),%[temp]        \n"
          "vmovdqu      %%xmm2,(%[temp])               \n"
          "vmovdqu      %%xmm3,(%[temp],%[d])          \n"
          : [temp] "=&r"(temp)
          : [src] "r"(src_p),
            [dst] "r"(dst_p),
            [s] "r"(s),
            [d] "r"(d)
          : "memory", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6",
            "xmm7");
    }
    if (rem_w > 0) {
      TransposeRemWx4_32_AVX2(src + (ptrdiff_t)w4 * 4, s,
                              dst + (ptrdiff_t)w4 * d, d, rem_w);
    }
    src += 4 * s;
    dst += 16;
    height -= 4;
  }

  // Tier 3: 1..3 remaining source rows using 4 x height XMM tiles + corner.
  if (height > 0) {
    if (w4 > 0) {
      const uint8_t* src_p = src;
      uint8_t* dst_p = dst;
      int cnt = w4;
      if (height == 1) {
        asm volatile(
            "1:                                          \n"
            "vmovdqu      (%[src]),%%xmm0                \n"
            "add          $0x10,%[src]                   \n"
            "vmovd        %%xmm0,(%[dst])                \n"
            "vpextrd      $1,%%xmm0,(%[dst],%[d])        \n"
            "lea          (%[dst],%[d],2),%[dst]         \n"
            "vpextrd      $2,%%xmm0,(%[dst])             \n"
            "vpextrd      $3,%%xmm0,(%[dst],%[d])        \n"
            "lea          (%[dst],%[d],2),%[dst]         \n"
            "sub          $0x4,%[cnt]                    \n"
            "jg           1b                             \n"
            : [src] "+r"(src_p),
              [dst] "+r"(dst_p),
              [cnt] "+r"(cnt)
            : [d] "r"(d)
            : "memory", "cc", "xmm0");
      } else if (height == 2) {
        asm volatile(
            "1:                                          \n"
            "vmovdqu      (%[src]),%%xmm0                \n"
            "vmovdqu      (%[src],%[s]),%%xmm1           \n"
            "add          $0x10,%[src]                   \n"
            "vpunpckldq   %%xmm1,%%xmm0,%%xmm2           \n"
            "vpunpckhdq   %%xmm1,%%xmm0,%%xmm3           \n"
            "vmovq        %%xmm2,(%[dst])                \n"
            "vmovhpd      %%xmm2,(%[dst],%[d])           \n"
            "lea          (%[dst],%[d],2),%[dst]         \n"
            "vmovq        %%xmm3,(%[dst])                \n"
            "vmovhpd      %%xmm3,(%[dst],%[d])           \n"
            "lea          (%[dst],%[d],2),%[dst]         \n"
            "sub          $0x4,%[cnt]                    \n"
            "jg           1b                             \n"
            : [src] "+r"(src_p),
              [dst] "+r"(dst_p),
              [cnt] "+r"(cnt)
            : [s] "r"(s),
              [d] "r"(d)
            : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3");
      } else {
        asm volatile(
            "vpxor        %%xmm3,%%xmm3,%%xmm3           \n"
            "1:                                          \n"
            "vmovdqu      (%[src]),%%xmm0                \n"
            "vmovdqu      (%[src],%[s]),%%xmm1           \n"
            "vmovdqu      (%[src],%[s],2),%%xmm2         \n"
            "add          $0x10,%[src]                   \n"
            "vpunpckldq   %%xmm1,%%xmm0,%%xmm4           \n"
            "vpunpckldq   %%xmm3,%%xmm2,%%xmm5           \n"
            "vpunpckhdq   %%xmm1,%%xmm0,%%xmm6           \n"
            "vpunpckhdq   %%xmm3,%%xmm2,%%xmm7           \n"
            "vpunpcklqdq  %%xmm5,%%xmm4,%%xmm0           \n"
            "vpunpckhqdq  %%xmm5,%%xmm4,%%xmm1           \n"
            "vpunpcklqdq  %%xmm7,%%xmm6,%%xmm2           \n"
            "vmovq        %%xmm0,(%[dst])                \n"
            "vpextrd      $2,%%xmm0,8(%[dst])            \n"
            "vmovq        %%xmm1,(%[dst],%[d])           \n"
            "vpextrd      $2,%%xmm1,8(%[dst],%[d])       \n"
            "lea          (%[dst],%[d],2),%[dst]         \n"
            "vmovq        %%xmm2,(%[dst])                \n"
            "vpextrd      $2,%%xmm2,8(%[dst])            \n"
            "vpunpckhqdq  %%xmm7,%%xmm6,%%xmm4           \n"
            "vmovq        %%xmm4,(%[dst],%[d])           \n"
            "vpextrd      $2,%%xmm4,8(%[dst],%[d])       \n"
            "lea          (%[dst],%[d],2),%[dst]         \n"
            "sub          $0x4,%[cnt]                    \n"
            "jg           1b                             \n"
            : [src] "+r"(src_p),
              [dst] "+r"(dst_p),
              [cnt] "+r"(cnt)
            : [s] "r"(s),
              [d] "r"(d)
            : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5",
              "xmm6", "xmm7");
      }
    }
    for (int x = w4; x < width; ++x) {
      uint8_t* dst_row = dst + (ptrdiff_t)x * d;
      for (int y = 0; y < height; ++y) {
        memcpy(dst_row + y * 4, src + (ptrdiff_t)y * s + x * 4, 4);
      }
    }
  }
}
#endif  // defined(HAS_TRANSPOSEWXH_32_AVX2)

#if defined(HAS_TRANSPOSEWX16_32_AVX512BW)
// Transpose 16 rows of 32 bit plane (arbitrary width) using 4x16 ZMM vertical
// tiles in zmm0..zmm7 with k1-masked right tail.
LIBYUV_TARGET_AVX512BW
void TransposeWx16_32_AVX512BW(const uint8_t* src,
                               int src_stride,
                               uint8_t* dst,
                               int dst_stride,
                               int width) {
  const ptrdiff_t s = src_stride;
  const ptrdiff_t d = dst_stride;
  const int n = width & ~3;
  if (n > 0) {
    int cnt = n;
    const uint8_t* temp;
    asm volatile(
        "1:                                           \n"
        "vmovdqu      (%[src]),%%xmm0                 \n"
        "vmovdqu      (%[src],%[s]),%%xmm1            \n"
        "lea          (%[src],%[s],2),%[temp]         \n"
        "vmovdqu      (%[temp]),%%xmm2                \n"
        "vmovdqu      (%[temp],%[s]),%%xmm3           \n"
        "lea          (%[temp],%[s],2),%[temp]        \n"

        "vinserti32x4 $1,(%[temp]),%%zmm0,%%zmm0      \n"
        "vinserti32x4 $1,(%[temp],%[s]),%%zmm1,%%zmm1 \n"
        "lea          (%[temp],%[s],2),%[temp]        \n"
        "vinserti32x4 $1,(%[temp]),%%zmm2,%%zmm2      \n"
        "vinserti32x4 $1,(%[temp],%[s]),%%zmm3,%%zmm3 \n"
        "lea          (%[temp],%[s],2),%[temp]        \n"

        "vinserti32x4 $2,(%[temp]),%%zmm0,%%zmm0      \n"
        "vinserti32x4 $2,(%[temp],%[s]),%%zmm1,%%zmm1 \n"
        "lea          (%[temp],%[s],2),%[temp]        \n"
        "vinserti32x4 $2,(%[temp]),%%zmm2,%%zmm2      \n"
        "vinserti32x4 $2,(%[temp],%[s]),%%zmm3,%%zmm3 \n"
        "lea          (%[temp],%[s],2),%[temp]        \n"

        "vinserti32x4 $3,(%[temp]),%%zmm0,%%zmm0      \n"
        "vinserti32x4 $3,(%[temp],%[s]),%%zmm1,%%zmm1 \n"
        "lea          (%[temp],%[s],2),%[temp]        \n"
        "vinserti32x4 $3,(%[temp]),%%zmm2,%%zmm2      \n"
        "vinserti32x4 $3,(%[temp],%[s]),%%zmm3,%%zmm3 \n"
        "add          $0x10,%[src]                    \n"

        // Stage 1: 32-bit unpack across all 4 128-bit lanes
        "vpunpckldq   %%zmm1,%%zmm0,%%zmm16            \n"
        "vpunpckldq   %%zmm3,%%zmm2,%%zmm17            \n"
        "vpunpckhdq   %%zmm1,%%zmm0,%%zmm18            \n"
        "vpunpckhdq   %%zmm3,%%zmm2,%%zmm19            \n"

        // Stage 2: 64-bit unpack across all 4 128-bit lanes
        "vpunpcklqdq  %%zmm17,%%zmm16,%%zmm0           \n"
        "vpunpckhqdq  %%zmm17,%%zmm16,%%zmm1           \n"
        "vpunpcklqdq  %%zmm19,%%zmm18,%%zmm2           \n"
        "vpunpckhqdq  %%zmm19,%%zmm18,%%zmm3           \n"

        // Store 4 full 512-bit (64 B) rows = 16 32-bit pixels each
        "vmovdqu32    %%zmm0,(%[dst])                 \n"
        "vmovdqu32    %%zmm1,(%[dst],%[d])            \n"
        "lea          (%[dst],%[d],2),%[dst]          \n"
        "vmovdqu32    %%zmm2,(%[dst])                 \n"
        "vmovdqu32    %%zmm3,(%[dst],%[d])            \n"
        "lea          (%[dst],%[d],2),%[dst]          \n"
        "sub          $0x4,%[cnt]                     \n"
        "jg           1b                              \n"
        "vzeroupper                                   \n"
        : [src] "+r"(src),    // %[src]
          [dst] "+r"(dst),    // %[dst]
          [cnt] "+r"(cnt),    // %[cnt]
          [temp] "=&r"(temp)  // %[temp]
        : [s] "r"(s),         // %[s]
          [d] "r"(d)          // %[d]
        : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm16", "xmm17",
          "xmm18", "xmm19");
    width -= n;
  }
  if (width > 0) {
    const uint32_t col_mask = (1u << width) - 1;
    const uint8_t* temp;
    asm volatile(
        "kmovw        %[col_mask],%%k1                   \n"
        "vmovdqu32    (%[src]),%%xmm0%{%%k1%}%{z%}       \n"
        "vmovdqu32    (%[src],%[s]),%%xmm1%{%%k1%}%{z%}  \n"
        "lea          (%[src],%[s],2),%[temp]            \n"
        "vmovdqu32    (%[temp]),%%xmm2%{%%k1%}%{z%}      \n"
        "vmovdqu32    (%[temp],%[s]),%%xmm3%{%%k1%}%{z%} \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"

        "vmovdqu32    (%[temp]),%%xmm20%{%%k1%}%{z%}     \n"
        "vinserti32x4 $1,%%xmm20,%%zmm0,%%zmm0           \n"
        "vmovdqu32    (%[temp],%[s]),%%xmm20%{%%k1%}%{z%} \n"
        "vinserti32x4 $1,%%xmm20,%%zmm1,%%zmm1           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu32    (%[temp]),%%xmm20%{%%k1%}%{z%}     \n"
        "vinserti32x4 $1,%%xmm20,%%zmm2,%%zmm2           \n"
        "vmovdqu32    (%[temp],%[s]),%%xmm20%{%%k1%}%{z%} \n"
        "vinserti32x4 $1,%%xmm20,%%zmm3,%%zmm3           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"

        "vmovdqu32    (%[temp]),%%xmm20%{%%k1%}%{z%}     \n"
        "vinserti32x4 $2,%%xmm20,%%zmm0,%%zmm0           \n"
        "vmovdqu32    (%[temp],%[s]),%%xmm20%{%%k1%}%{z%} \n"
        "vinserti32x4 $2,%%xmm20,%%zmm1,%%zmm1           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu32    (%[temp]),%%xmm20%{%%k1%}%{z%}     \n"
        "vinserti32x4 $2,%%xmm20,%%zmm2,%%zmm2           \n"
        "vmovdqu32    (%[temp],%[s]),%%xmm20%{%%k1%}%{z%} \n"
        "vinserti32x4 $2,%%xmm20,%%zmm3,%%zmm3           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"

        "vmovdqu32    (%[temp]),%%xmm20%{%%k1%}%{z%}     \n"
        "vinserti32x4 $3,%%xmm20,%%zmm0,%%zmm0           \n"
        "vmovdqu32    (%[temp],%[s]),%%xmm20%{%%k1%}%{z%} \n"
        "vinserti32x4 $3,%%xmm20,%%zmm1,%%zmm1           \n"
        "lea          (%[temp],%[s],2),%[temp]           \n"
        "vmovdqu32    (%[temp]),%%xmm20%{%%k1%}%{z%}     \n"
        "vinserti32x4 $3,%%xmm20,%%zmm2,%%zmm2           \n"
        "vmovdqu32    (%[temp],%[s]),%%xmm20%{%%k1%}%{z%} \n"
        "vinserti32x4 $3,%%xmm20,%%zmm3,%%zmm3           \n"

        "vpunpckldq   %%zmm1,%%zmm0,%%zmm16              \n"
        "vpunpckldq   %%zmm3,%%zmm2,%%zmm17              \n"
        "vpunpckhdq   %%zmm1,%%zmm0,%%zmm18              \n"
        "vpunpckhdq   %%zmm3,%%zmm2,%%zmm19              \n"

        "vpunpcklqdq  %%zmm17,%%zmm16,%%zmm0             \n"
        "vpunpckhqdq  %%zmm17,%%zmm16,%%zmm1             \n"
        "vpunpcklqdq  %%zmm19,%%zmm18,%%zmm2             \n"
        "vpunpckhqdq  %%zmm19,%%zmm18,%%zmm3             \n"

        "vmovdqu32    %%zmm0,(%[dst])                    \n"
        "cmp          $1,%[width]                        \n"
        "jle          2f                                 \n"
        "vmovdqu32    %%zmm1,(%[dst],%[d])               \n"
        "cmp          $2,%[width]                        \n"
        "jle          2f                                 \n"
        "lea          (%[dst],%[d],2),%[dst]             \n"
        "vmovdqu32    %%zmm2,(%[dst])                    \n"
        "2:                                              \n"
        "vzeroupper                                      \n"
        : [dst] "+r"(dst),           // %[dst]
          [temp] "=&r"(temp)         // %[temp]
        : [src] "r"(src),            // %[src]
          [s] "r"(s),                // %[s]
          [d] "r"(d),                // %[d]
          [col_mask] "r"(col_mask),  // %[col_mask]
          [width] "r"(width)         // %[width]
        : "memory", "cc", "k1", "xmm0", "xmm1", "xmm2", "xmm3", "xmm16",
          "xmm17", "xmm18", "xmm19", "xmm20");
  }
}
#endif  // defined(HAS_TRANSPOSEWX16_32_AVX512BW)

#if defined(HAS_TRANSPOSEWXH_32_ACEV1)
LIBYUV_TARGET_ACEV1
void TransposeWxH_32_ACEV1(const uint8_t* src,
                           int src_stride,
                           uint8_t* dst,
                           int dst_stride,
                           int width,
                           int height) {
  if (width <= 0 || height <= 0) {
    return;
  }
  const uint8_t* tilecfg = kTileCfgPalette2;
  const uint8_t* src2;
  const uint8_t* src3;
  uint8_t* dst2;
  int w;
  int cnt;
  asm volatile(
      "ldtilecfg (%[tilecfg])                           \n"

      // Process up to 16 32-bit rows per iteration of the outer loop.
      "1:                                               \n"
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[height]                        \n"
      "cmovlel   %k[height], %k[cnt]                    \n"
      "movl      $-1, %%eax                             \n"
      "bzhil     %k[cnt], %%eax, %%eax                  \n"
      "kmovw     %%eax, %%k2                            \n"
      "movq      %[src], %[src2]                        \n"
      "movq      %[dst], %[dst2]                        \n"
      "movl      %[width], %k[w]                        \n"

      // Process up to 16 32-bit columns per iteration of the inner loop.
      "2:                                               \n"
      "movl      $16, %%eax                             \n"
      "cmpl      $16, %k[w]                             \n"
      "cmovlel   %k[w], %%eax                           \n"
      "movl      $-1, %k[cnt]                           \n"
      "bzhil     %%eax, %k[cnt], %k[cnt]                \n"
      "kmovw     %k[cnt], %%k1                          \n"
      "movq      %[src2], %[src3]                       \n"

      // Load H <= 16 rows into TMM0 columns.
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[height]                        \n"
      "cmovlel   %k[height], %k[cnt]                    \n"
      "xorl      %%eax, %%eax                           \n"
      "3:                                               \n"
      "vmovdqu32 (%[src3]), %%zmm0%{%%k1%}%{z%}         \n"
      // tilemovcol %eax, %zmm0, %tmm0
      ".byte     0x62, 0xf2, 0xfd, 0x48, 0x4b, 0xc0     \n"
      "addq      %[src_stride], %[src3]                 \n"
      "incl      %%eax                                  \n"
      "cmpl      %k[cnt], %%eax                         \n"
      "jne       3b                                     \n"

      // Store W <= 16 rows from TMM0 rows.
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[w]                             \n"
      "cmovlel   %k[w], %k[cnt]                         \n"
      "xorl      %%eax, %%eax                           \n"
      "4:                                               \n"
      // tilemovrow %eax, %tmm0, %zmm0
      ".byte     0x62, 0xf2, 0x7d, 0x48, 0x4a, 0xc0     \n"
      "vmovdqu32 %%zmm0, (%[dst2])%{%%k2%}              \n"
      "addq      %[dst_stride], %[dst2]                 \n"
      "incl      %%eax                                  \n"
      "cmpl      %k[cnt], %%eax                         \n"
      "jne       4b                                     \n"

      "addq      $64, %[src2]                           \n"
      "subl      $16, %k[w]                             \n"
      "jg        2b                                     \n"

      "movq      %[src_stride], %%rax                   \n"
      "salq      $4, %%rax                              \n"
      "addq      %%rax, %[src]                          \n"
      "addq      $64, %[dst]                            \n"
      "subl      $16, %k[height]                        \n"
      "jg        1b                                     \n"

      "tilerelease                                      \n"
      "vzeroupper                                       \n"
      : [src] "+r"(src),                          // %[src]
        [dst] "+r"(dst),                          // %[dst]
        [height] "+r"(height),                    // %[height]
        [tilecfg] "+&a"(tilecfg),                 // %[tilecfg] (rax)
        [src2] "=&r"(src2),                       // %[src2]
        [src3] "=&r"(src3),                       // %[src3]
        [dst2] "=&r"(dst2),                       // %[dst2]
        [w] "=&r"(w),                             // %[w]
        [cnt] "=&r"(cnt)                          // %[cnt]
      : [src_stride] "r"((ptrdiff_t)src_stride),  // %[src_stride]
        [dst_stride] "r"((ptrdiff_t)dst_stride),  // %[dst_stride]
        [width] "rm"(width)                       // %[width]
      : "memory", "cc", "k1", "k2", "xmm0"
#if defined(__clang__)
        ,
        "tmm0"
#endif
  );
}
#endif  // defined(HAS_TRANSPOSEWXH_32_ACEV1)

#if defined(HAS_TRANSPOSERGBWX4_SSSE3) || defined(HAS_TRANSPOSERGBWX8_AVX2)
// Lane-local shuffle masks: expand 4 RGB24 pixels (12 B) -> 4 RGBX (16 B) and
// pack 4 RGBX (16 B) -> 4 RGB24 (12 B) with trailing bytes zeroed (0x80).
alignas(32) static const uint8_t kShufRGBExpand4[32] = {
    0, 1, 2, 0x80, 3, 4, 5, 0x80, 6, 7, 8, 0x80, 9, 10, 11, 0x80,
    0, 1, 2, 0x80, 3, 4, 5, 0x80, 6, 7, 8, 0x80, 9, 10, 11, 0x80,
};
alignas(32) static const uint8_t kShufRGBPack4[32] = {
    0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14, 0x80, 0x80, 0x80, 0x80,
    0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14, 0x80, 0x80, 0x80, 0x80,
};
#endif

#if defined(HAS_TRANSPOSERGBWX4_SSSE3)
// Transpose 4 rows of 24-bit RGB across width (multiple of 4, with >= 4 bytes
// readable past width * 3; enforced by TransposeRGBWxH_Any_SSSE3). Stores
// exact 12 bytes (8 + 4) per destination row.
void TransposeRGBWx4_SSSE3(const uint8_t* src,
                           int src_stride,
                           uint8_t* dst,
                           int dst_stride,
                           int width) {
  const ptrdiff_t s = src_stride;
  const ptrdiff_t d = dst_stride;
  const uint8_t* temp;
  asm volatile(
      "movdqa       %[shuf_exp],%%xmm6                 \n"
      "movdqa       %[shuf_pack],%%xmm7                \n"
      "1:                                              \n"
      "movdqu       (%[src]),%%xmm0                    \n"
      "movdqu       (%[src],%[s]),%%xmm1               \n"
      "lea          (%[src],%[s],2),%[temp]            \n"
      "movdqu       (%[temp]),%%xmm2                   \n"
      "movdqu       (%[temp],%[s]),%%xmm3              \n"
      "add          $0xc,%[src]                        \n"

      "pshufb       %%xmm6,%%xmm0                      \n"
      "pshufb       %%xmm6,%%xmm1                      \n"
      "pshufb       %%xmm6,%%xmm2                      \n"
      "pshufb       %%xmm6,%%xmm3                      \n"

      "movdqa       %%xmm0,%%xmm4                      \n"
      "punpckldq    %%xmm1,%%xmm0                      \n"
      "punpckhdq    %%xmm1,%%xmm4                      \n"
      "movdqa       %%xmm2,%%xmm5                      \n"
      "punpckldq    %%xmm3,%%xmm2                      \n"
      "punpckhdq    %%xmm3,%%xmm5                      \n"

      "movdqa       %%xmm0,%%xmm1                      \n"
      "punpcklqdq   %%xmm2,%%xmm0                      \n"
      "punpckhqdq   %%xmm2,%%xmm1                      \n"
      "movdqa       %%xmm4,%%xmm3                      \n"
      "punpcklqdq   %%xmm5,%%xmm4                      \n"
      "punpckhqdq   %%xmm5,%%xmm3                      \n"

      "pshufb       %%xmm7,%%xmm0                      \n"
      "pshufb       %%xmm7,%%xmm1                      \n"
      "pshufb       %%xmm7,%%xmm4                      \n"
      "pshufb       %%xmm7,%%xmm3                      \n"

      "movq         %%xmm0,(%[dst])                    \n"
      "psrldq       $8,%%xmm0                          \n"
      "movd         %%xmm0,0x8(%[dst])                 \n"
      "add          %[d],%[dst]                        \n"

      "movq         %%xmm1,(%[dst])                    \n"
      "psrldq       $8,%%xmm1                          \n"
      "movd         %%xmm1,0x8(%[dst])                 \n"
      "add          %[d],%[dst]                        \n"

      "movq         %%xmm4,(%[dst])                    \n"
      "psrldq       $8,%%xmm4                          \n"
      "movd         %%xmm4,0x8(%[dst])                 \n"
      "add          %[d],%[dst]                        \n"

      "movq         %%xmm3,(%[dst])                    \n"
      "psrldq       $8,%%xmm3                          \n"
      "movd         %%xmm3,0x8(%[dst])                 \n"
      "add          %[d],%[dst]                        \n"

      "subl         $0x4,%[width]                      \n"
      "jg           1b                                 \n"
      : [src] "+r"(src),  // %[src]
        [dst] "+r"(dst),  // %[dst]
#if defined(__i386__)
        [width] "+m"(width),  // %[width]
#else
        [width] "+r"(width),  // %[width]
#endif
        [temp] "=&r"(temp)  // %[temp]
      : [s] "r"(s),         // %[s]
#if defined(__i386__)
        [d] "m"(d),  // %[d]
#else
        [d] "r"(d),  // %[d]
#endif
        [shuf_exp] "m"(kShufRGBExpand4),  // %[shuf_exp]
        [shuf_pack] "m"(kShufRGBPack4)    // %[shuf_pack]
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6",
        "xmm7");
}
#endif  // defined(HAS_TRANSPOSERGBWX4_SSSE3)

#if defined(HAS_TRANSPOSERGBWX8_AVX2)
// Transpose 8 rows of 24-bit RGB across width (multiple of 4, with >= 4 bytes
// readable past width * 3; enforced by TransposeRGBWxH_Any_AVX2). Stores exact
// 24 bytes (16 + 8) per destination row.
void TransposeRGBWx8_AVX2(const uint8_t* src,
                          int src_stride,
                          uint8_t* dst,
                          int dst_stride,
                          int width) {
  const ptrdiff_t s = src_stride;
  const ptrdiff_t d = dst_stride;
  const uint8_t* temp;
  asm volatile(
      "1:                                              \n"
      "vmovdqu      (%[src]),%%xmm0                    \n"
      "vmovdqu      (%[src],%[s]),%%xmm1               \n"
      "lea          (%[src],%[s],2),%[temp]            \n"
      "vmovdqu      (%[temp]),%%xmm2                   \n"
      "vmovdqu      (%[temp],%[s]),%%xmm3              \n"
      "lea          (%[temp],%[s],2),%[temp]           \n"
      "vinserti128  $1,(%[temp]),%%ymm0,%%ymm0         \n"
      "vinserti128  $1,(%[temp],%[s]),%%ymm1,%%ymm1    \n"
      "lea          (%[temp],%[s],2),%[temp]           \n"
      "vinserti128  $1,(%[temp]),%%ymm2,%%ymm2         \n"
      "vinserti128  $1,(%[temp],%[s]),%%ymm3,%%ymm3    \n"
      "add          $0xc,%[src]                        \n"

      "vmovdqa      %[shuf_exp],%%ymm4                 \n"
      "vpshufb      %%ymm4,%%ymm0,%%ymm0               \n"
      "vpshufb      %%ymm4,%%ymm1,%%ymm1               \n"
      "vpshufb      %%ymm4,%%ymm2,%%ymm2               \n"
      "vpshufb      %%ymm4,%%ymm3,%%ymm3               \n"

      "vpunpckldq   %%ymm1,%%ymm0,%%ymm4               \n"
      "vpunpckldq   %%ymm3,%%ymm2,%%ymm5               \n"
      "vpunpckhdq   %%ymm1,%%ymm0,%%ymm6               \n"
      "vpunpckhdq   %%ymm3,%%ymm2,%%ymm7               \n"

      "vpunpcklqdq  %%ymm5,%%ymm4,%%ymm0               \n"
      "vpunpckhqdq  %%ymm5,%%ymm4,%%ymm1               \n"
      "vpunpcklqdq  %%ymm7,%%ymm6,%%ymm2               \n"
      "vpunpckhqdq  %%ymm7,%%ymm6,%%ymm3               \n"

      "vmovdqa      %[shuf_pack],%%ymm4                \n"
      "vpshufb      %%ymm4,%%ymm0,%%ymm0               \n"
      "vpshufb      %%ymm4,%%ymm1,%%ymm1               \n"
      "vpshufb      %%ymm4,%%ymm2,%%ymm2               \n"
      "vpshufb      %%ymm4,%%ymm3,%%ymm3               \n"

      // Stitch lo[0..11] + hi[0..11] into exact 16 + 8 byte writes.
      "vextracti128 $1,%%ymm0,%%xmm4                   \n"
      "vpslldq      $12,%%xmm4,%%xmm5                  \n"
      "vpor         %%xmm5,%%xmm0,%%xmm0               \n"
      "vpsrldq      $4,%%xmm4,%%xmm4                   \n"
      "vmovdqu      %%xmm0,(%[dst])                    \n"
      "vmovq        %%xmm4,0x10(%[dst])                \n"
      "add          %[d],%[dst]                        \n"

      "vextracti128 $1,%%ymm1,%%xmm4                   \n"
      "vpslldq      $12,%%xmm4,%%xmm5                  \n"
      "vpor         %%xmm5,%%xmm1,%%xmm1               \n"
      "vpsrldq      $4,%%xmm4,%%xmm4                   \n"
      "vmovdqu      %%xmm1,(%[dst])                    \n"
      "vmovq        %%xmm4,0x10(%[dst])                \n"
      "add          %[d],%[dst]                        \n"

      "vextracti128 $1,%%ymm2,%%xmm4                   \n"
      "vpslldq      $12,%%xmm4,%%xmm5                  \n"
      "vpor         %%xmm5,%%xmm2,%%xmm2               \n"
      "vpsrldq      $4,%%xmm4,%%xmm4                   \n"
      "vmovdqu      %%xmm2,(%[dst])                    \n"
      "vmovq        %%xmm4,0x10(%[dst])                \n"
      "add          %[d],%[dst]                        \n"

      "vextracti128 $1,%%ymm3,%%xmm4                   \n"
      "vpslldq      $12,%%xmm4,%%xmm5                  \n"
      "vpor         %%xmm5,%%xmm3,%%xmm3               \n"
      "vpsrldq      $4,%%xmm4,%%xmm4                   \n"
      "vmovdqu      %%xmm3,(%[dst])                    \n"
      "vmovq        %%xmm4,0x10(%[dst])                \n"
      "add          %[d],%[dst]                        \n"

      "subl         $0x4,%[width]                      \n"
      "jg           1b                                 \n"
      "vzeroupper                                      \n"
      : [src] "+r"(src),  // %[src]
        [dst] "+r"(dst),  // %[dst]
#if defined(__i386__)
        [width] "+m"(width),  // %[width]
#else
        [width] "+r"(width),  // %[width]
#endif
        [temp] "=&r"(temp)  // %[temp]
      : [s] "r"(s),         // %[s]
#if defined(__i386__)
        [d] "m"(d),  // %[d]
#else
        [d] "r"(d),  // %[d]
#endif
        [shuf_exp] "m"(kShufRGBExpand4),  // %[shuf_exp]
        [shuf_pack] "m"(kShufRGBPack4)    // %[shuf_pack]
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6",
        "xmm7");
}
#endif  // defined(HAS_TRANSPOSERGBWX8_AVX2)

#if defined(HAS_TRANSPOSERGBWX16_AVX512VBMI)
// Fused vpermt2b tables for 16x16 24-bit RGB transpose:
// Stage 1 combines row pair (src1=r0 [0..47], src2=r1 [64..111]) directly into
// padded 32-bit pairs [c(r0), c(r1)] for cols 0..7 (lo) and cols 8..15 (hi).
alignas(64) static const uint8_t kPermRGBS1Lo[64] = {
    0,  1,  2,  0, 64, 65, 66, 64, 3,  4,  5,  0, 67, 68, 69, 64,
    6,  7,  8,  0, 70, 71, 72, 64, 9,  10, 11, 0, 73, 74, 75, 64,
    12, 13, 14, 0, 76, 77, 78, 64, 15, 16, 17, 0, 79, 80, 81, 64,
    18, 19, 20, 0, 82, 83, 84, 64, 21, 22, 23, 0, 85, 86, 87, 64,
};
alignas(64) static const uint8_t kPermRGBS1Hi[64] = {
    24, 25, 26, 0, 88,  89,  90,  64, 27, 28, 29, 0, 91,  92,  93,  64,
    30, 31, 32, 0, 94,  95,  96,  64, 33, 34, 35, 0, 97,  98,  99,  64,
    36, 37, 38, 0, 100, 101, 102, 64, 39, 40, 41, 0, 103, 104, 105, 64,
    42, 43, 44, 0, 106, 107, 108, 64, 45, 46, 47, 0, 109, 110, 111, 64,
};
// Stage 4 combines t_top [colA[0..3], colB[0..3], colA[4..7], colB[4..7]] and
// t_bot [colA[8..11], colB[8..11], colA[12..15], colB[12..15]], stripping byte
// 3 of each padded dword into contiguous 48-byte RGB24 rows [0..47].
alignas(64) static const uint8_t kPermRGBS4Even[64] = {
    0,  1,  2,  4,  5,  6,  8,  9,   10,  12,  13,  14,  32,  33,  34,  36,
    37, 38, 40, 41, 42, 44, 45, 46,  64,  65,  66,  68,  69,  70,  72,  73,
    74, 76, 77, 78, 96, 97, 98, 100, 101, 102, 104, 105, 106, 108, 109, 110,
    0,  0,  0,  0,  0,  0,  0,  0,   0,   0,   0,   0,   0,   0,   0,   0,
};
alignas(64) static const uint8_t kPermRGBS4Odd[64] = {
    16, 17, 18, 20, 21,  22,  24,  25,  26,  28,  29,  30,  48,  49,  50,  52,
    53, 54, 56, 57, 58,  60,  61,  62,  80,  81,  82,  84,  85,  86,  88,  89,
    90, 92, 93, 94, 112, 113, 114, 116, 117, 118, 120, 121, 122, 124, 125, 126,
    0,  0,  0,  0,  0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,
};

// Transpose width (multiple of 16) x 16 RGB24 pixels using fused vpermt2b
// (exact 48B loads and stores = 32B ymm + 16B xmm, zero overread/overwrite).
LIBYUV_TARGET_AVX512VBMI
void TransposeRGBWx16_AVX512VBMI(const uint8_t* src,
                                 int src_stride,
                                 uint8_t* dst,
                                 int dst_stride,
                                 int width) {
  const uint8_t* temp;
  uint8_t* dp;
  asm volatile(
      "vmovdqa64    %[s1_lo],%%zmm28                \n"
      "vmovdqa64    %[s1_hi],%%zmm29                \n"
      "vmovdqa64    %[s4_e],%%zmm30                 \n"
      "vmovdqa64    %[s4_o],%%zmm31                 \n"
      "1:                                           \n"
      "movq         %[src],%[temp]                  \n"
      // Load 8 row pairs (48 bytes = 32 + 16 exact) and run fused Stage 1.
      "vmovdqu32    (%[temp]),%%ymm16               \n"
      "vinserti32x4 $2,0x20(%[temp]),%%zmm16,%%zmm16\n"
      "vmovdqu32    (%[temp],%[s]),%%ymm17          \n"
      "vinserti32x4 $2,0x20(%[temp],%[s]),%%zmm17,%%zmm17 \n"
      "lea          (%[temp],%[s],2),%[temp]        \n"
      "vmovdqa64    %%zmm16,%%zmm0                  \n"
      "vmovdqa64    %%zmm16,%%zmm8                  \n"
      "vpermt2b     %%zmm17,%%zmm28,%%zmm0          \n"
      "vpermt2b     %%zmm17,%%zmm29,%%zmm8          \n"

      "vmovdqu32    (%[temp]),%%ymm16               \n"
      "vinserti32x4 $2,0x20(%[temp]),%%zmm16,%%zmm16\n"
      "vmovdqu32    (%[temp],%[s]),%%ymm17          \n"
      "vinserti32x4 $2,0x20(%[temp],%[s]),%%zmm17,%%zmm17 \n"
      "lea          (%[temp],%[s],2),%[temp]        \n"
      "vmovdqa64    %%zmm16,%%zmm1                  \n"
      "vmovdqa64    %%zmm16,%%zmm9                  \n"
      "vpermt2b     %%zmm17,%%zmm28,%%zmm1          \n"
      "vpermt2b     %%zmm17,%%zmm29,%%zmm9          \n"

      "vmovdqu32    (%[temp]),%%ymm16               \n"
      "vinserti32x4 $2,0x20(%[temp]),%%zmm16,%%zmm16\n"
      "vmovdqu32    (%[temp],%[s]),%%ymm17          \n"
      "vinserti32x4 $2,0x20(%[temp],%[s]),%%zmm17,%%zmm17 \n"
      "lea          (%[temp],%[s],2),%[temp]        \n"
      "vmovdqa64    %%zmm16,%%zmm2                  \n"
      "vmovdqa64    %%zmm16,%%zmm10                 \n"
      "vpermt2b     %%zmm17,%%zmm28,%%zmm2          \n"
      "vpermt2b     %%zmm17,%%zmm29,%%zmm10         \n"

      "vmovdqu32    (%[temp]),%%ymm16               \n"
      "vinserti32x4 $2,0x20(%[temp]),%%zmm16,%%zmm16\n"
      "vmovdqu32    (%[temp],%[s]),%%ymm17          \n"
      "vinserti32x4 $2,0x20(%[temp],%[s]),%%zmm17,%%zmm17 \n"
      "lea          (%[temp],%[s],2),%[temp]        \n"
      "vmovdqa64    %%zmm16,%%zmm3                  \n"
      "vmovdqa64    %%zmm16,%%zmm11                 \n"
      "vpermt2b     %%zmm17,%%zmm28,%%zmm3          \n"
      "vpermt2b     %%zmm17,%%zmm29,%%zmm11         \n"

      "vmovdqu32    (%[temp]),%%ymm16               \n"
      "vinserti32x4 $2,0x20(%[temp]),%%zmm16,%%zmm16\n"
      "vmovdqu32    (%[temp],%[s]),%%ymm17          \n"
      "vinserti32x4 $2,0x20(%[temp],%[s]),%%zmm17,%%zmm17 \n"
      "lea          (%[temp],%[s],2),%[temp]        \n"
      "vmovdqa64    %%zmm16,%%zmm4                  \n"
      "vmovdqa64    %%zmm16,%%zmm12                 \n"
      "vpermt2b     %%zmm17,%%zmm28,%%zmm4          \n"
      "vpermt2b     %%zmm17,%%zmm29,%%zmm12         \n"

      "vmovdqu32    (%[temp]),%%ymm16               \n"
      "vinserti32x4 $2,0x20(%[temp]),%%zmm16,%%zmm16\n"
      "vmovdqu32    (%[temp],%[s]),%%ymm17          \n"
      "vinserti32x4 $2,0x20(%[temp],%[s]),%%zmm17,%%zmm17 \n"
      "lea          (%[temp],%[s],2),%[temp]        \n"
      "vmovdqa64    %%zmm16,%%zmm5                  \n"
      "vmovdqa64    %%zmm16,%%zmm13                 \n"
      "vpermt2b     %%zmm17,%%zmm28,%%zmm5          \n"
      "vpermt2b     %%zmm17,%%zmm29,%%zmm13         \n"

      "vmovdqu32    (%[temp]),%%ymm16               \n"
      "vinserti32x4 $2,0x20(%[temp]),%%zmm16,%%zmm16\n"
      "vmovdqu32    (%[temp],%[s]),%%ymm17          \n"
      "vinserti32x4 $2,0x20(%[temp],%[s]),%%zmm17,%%zmm17 \n"
      "lea          (%[temp],%[s],2),%[temp]        \n"
      "vmovdqa64    %%zmm16,%%zmm6                  \n"
      "vmovdqa64    %%zmm16,%%zmm14                 \n"
      "vpermt2b     %%zmm17,%%zmm28,%%zmm6          \n"
      "vpermt2b     %%zmm17,%%zmm29,%%zmm14         \n"

      "vmovdqu32    (%[temp]),%%ymm16               \n"
      "vinserti32x4 $2,0x20(%[temp]),%%zmm16,%%zmm16\n"
      "vmovdqu32    (%[temp],%[s]),%%ymm17          \n"
      "vinserti32x4 $2,0x20(%[temp],%[s]),%%zmm17,%%zmm17 \n"
      "addq         $0x30,%[src]                    \n"
      "vmovdqa64    %%zmm16,%%zmm7                  \n"
      "vmovdqa64    %%zmm16,%%zmm15                 \n"
      "vpermt2b     %%zmm17,%%zmm28,%%zmm7          \n"
      "vpermt2b     %%zmm17,%%zmm29,%%zmm15         \n"

      // Half 0 (cols 0..7): Stage 2 (64-bit) -> Stage 3 (128-bit) -> Stage 4.
      "vpunpcklqdq  %%zmm1,%%zmm0,%%zmm16           \n"
      "vpunpckhqdq  %%zmm1,%%zmm0,%%zmm20           \n"
      "vpunpcklqdq  %%zmm3,%%zmm2,%%zmm17           \n"
      "vpunpckhqdq  %%zmm3,%%zmm2,%%zmm21           \n"
      "vpunpcklqdq  %%zmm5,%%zmm4,%%zmm18           \n"
      "vpunpckhqdq  %%zmm5,%%zmm4,%%zmm22           \n"
      "vpunpcklqdq  %%zmm7,%%zmm6,%%zmm19           \n"
      "vpunpckhqdq  %%zmm7,%%zmm6,%%zmm23           \n"

      "vshufi32x4   $0x44,%%zmm17,%%zmm16,%%zmm0    \n"
      "vshufi32x4   $0x44,%%zmm19,%%zmm18,%%zmm1    \n"
      "vshufi32x4   $0xee,%%zmm17,%%zmm16,%%zmm2    \n"
      "vshufi32x4   $0xee,%%zmm19,%%zmm18,%%zmm3    \n"
      "vshufi32x4   $0x44,%%zmm21,%%zmm20,%%zmm4    \n"
      "vshufi32x4   $0x44,%%zmm23,%%zmm22,%%zmm5    \n"
      "vshufi32x4   $0xee,%%zmm21,%%zmm20,%%zmm6    \n"
      "vshufi32x4   $0xee,%%zmm23,%%zmm22,%%zmm7    \n"

      "vmovdqa64    %%zmm0,%%zmm16                  \n"
      "vmovdqa64    %%zmm4,%%zmm17                  \n"
      "vmovdqa64    %%zmm2,%%zmm18                  \n"
      "vmovdqa64    %%zmm6,%%zmm19                  \n"
      "vpermt2b     %%zmm1,%%zmm30,%%zmm16          \n"  // col 0
      "vpermt2b     %%zmm5,%%zmm30,%%zmm17          \n"  // col 1
      "vpermt2b     %%zmm1,%%zmm31,%%zmm0           \n"  // col 2
      "vpermt2b     %%zmm5,%%zmm31,%%zmm4           \n"  // col 3
      "vpermt2b     %%zmm3,%%zmm30,%%zmm18          \n"  // col 4
      "vpermt2b     %%zmm7,%%zmm30,%%zmm19          \n"  // col 5
      "vpermt2b     %%zmm3,%%zmm31,%%zmm2           \n"  // col 6
      "vpermt2b     %%zmm7,%%zmm31,%%zmm6           \n"  // col 7

      "movq         %[dst],%[dp]                    \n"
      "vmovdqu32    %%ymm16,(%[dp])                 \n"
      "vextracti32x4 $2,%%zmm16,0x20(%[dp])         \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm17,(%[dp])                 \n"
      "vextracti32x4 $2,%%zmm17,0x20(%[dp])         \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm0,(%[dp])                  \n"
      "vextracti32x4 $2,%%zmm0,0x20(%[dp])          \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm4,(%[dp])                  \n"
      "vextracti32x4 $2,%%zmm4,0x20(%[dp])          \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm18,(%[dp])                 \n"
      "vextracti32x4 $2,%%zmm18,0x20(%[dp])         \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm19,(%[dp])                 \n"
      "vextracti32x4 $2,%%zmm19,0x20(%[dp])         \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm2,(%[dp])                  \n"
      "vextracti32x4 $2,%%zmm2,0x20(%[dp])          \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm6,(%[dp])                  \n"
      "vextracti32x4 $2,%%zmm6,0x20(%[dp])          \n"
      "addq         %[d],%[dp]                      \n"

      // Half 1 (cols 8..15).
      "vpunpcklqdq  %%zmm9,%%zmm8,%%zmm16           \n"
      "vpunpckhqdq  %%zmm9,%%zmm8,%%zmm20           \n"
      "vpunpcklqdq  %%zmm11,%%zmm10,%%zmm17         \n"
      "vpunpckhqdq  %%zmm11,%%zmm10,%%zmm21         \n"
      "vpunpcklqdq  %%zmm13,%%zmm12,%%zmm18         \n"
      "vpunpckhqdq  %%zmm13,%%zmm12,%%zmm22         \n"
      "vpunpcklqdq  %%zmm15,%%zmm14,%%zmm19         \n"
      "vpunpckhqdq  %%zmm15,%%zmm14,%%zmm23         \n"

      "vshufi32x4   $0x44,%%zmm17,%%zmm16,%%zmm0    \n"
      "vshufi32x4   $0x44,%%zmm19,%%zmm18,%%zmm1    \n"
      "vshufi32x4   $0xee,%%zmm17,%%zmm16,%%zmm2    \n"
      "vshufi32x4   $0xee,%%zmm19,%%zmm18,%%zmm3    \n"
      "vshufi32x4   $0x44,%%zmm21,%%zmm20,%%zmm4    \n"
      "vshufi32x4   $0x44,%%zmm23,%%zmm22,%%zmm5    \n"
      "vshufi32x4   $0xee,%%zmm21,%%zmm20,%%zmm6    \n"
      "vshufi32x4   $0xee,%%zmm23,%%zmm22,%%zmm7    \n"

      "vmovdqa64    %%zmm0,%%zmm16                  \n"
      "vmovdqa64    %%zmm4,%%zmm17                  \n"
      "vmovdqa64    %%zmm2,%%zmm18                  \n"
      "vmovdqa64    %%zmm6,%%zmm19                  \n"
      "vpermt2b     %%zmm1,%%zmm30,%%zmm16          \n"  // col 8
      "vpermt2b     %%zmm5,%%zmm30,%%zmm17          \n"  // col 9
      "vpermt2b     %%zmm1,%%zmm31,%%zmm0           \n"  // col 10
      "vpermt2b     %%zmm5,%%zmm31,%%zmm4           \n"  // col 11
      "vpermt2b     %%zmm3,%%zmm30,%%zmm18          \n"  // col 12
      "vpermt2b     %%zmm7,%%zmm30,%%zmm19          \n"  // col 13
      "vpermt2b     %%zmm3,%%zmm31,%%zmm2           \n"  // col 14
      "vpermt2b     %%zmm7,%%zmm31,%%zmm6           \n"  // col 15

      "vmovdqu32    %%ymm16,(%[dp])                 \n"
      "vextracti32x4 $2,%%zmm16,0x20(%[dp])         \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm17,(%[dp])                 \n"
      "vextracti32x4 $2,%%zmm17,0x20(%[dp])         \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm0,(%[dp])                  \n"
      "vextracti32x4 $2,%%zmm0,0x20(%[dp])          \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm4,(%[dp])                  \n"
      "vextracti32x4 $2,%%zmm4,0x20(%[dp])          \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm18,(%[dp])                 \n"
      "vextracti32x4 $2,%%zmm18,0x20(%[dp])         \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm19,(%[dp])                 \n"
      "vextracti32x4 $2,%%zmm19,0x20(%[dp])         \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm2,(%[dp])                  \n"
      "vextracti32x4 $2,%%zmm2,0x20(%[dp])          \n"
      "addq         %[d],%[dp]                      \n"
      "vmovdqu32    %%ymm6,(%[dp])                  \n"
      "vextracti32x4 $2,%%zmm6,0x20(%[dp])          \n"
      "addq         %[d],%[dp]                      \n"
      "movq         %[dp],%[dst]                    \n"

      "subl         $16,%[width]                    \n"
      "jg           1b                              \n"
      "vzeroupper                                   \n"
      : [src] "+r"(src),                 // %[src]
        [dst] "+r"(dst),                 // %[dst]
        [width] "+r"(width),             // %[width]
        [temp] "=&r"(temp),              // %[temp]
        [dp] "=&r"(dp)                   // %[dp]
      : [s] "r"((ptrdiff_t)src_stride),  // %[s]
        [d] "r"((ptrdiff_t)dst_stride),  // %[d]
        [s1_lo] "m"(kPermRGBS1Lo),       // %[s1_lo]
        [s1_hi] "m"(kPermRGBS1Hi),       // %[s1_hi]
        [s4_e] "m"(kPermRGBS4Even),      // %[s4_e]
        [s4_o] "m"(kPermRGBS4Odd)        // %[s4_o]
      : "memory", "cc", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6",
        "xmm7", "xmm8", "xmm9", "xmm10", "xmm11", "xmm12", "xmm13", "xmm14",
        "xmm15", "xmm16", "xmm17", "xmm18", "xmm19", "xmm20", "xmm21", "xmm22",
        "xmm23", "xmm28", "xmm29", "xmm30", "xmm31");
}
#endif  // defined(HAS_TRANSPOSERGBWX16_AVX512VBMI)

#if defined(HAS_TRANSPOSERGBWXH_ACEV1)
// 12-dword AMX tile transpose output permutes: each group of 3 transposed TMM0
// rows (z0, z1, z2) holds 4 output RGB24 columns (12 bytes per input row r):
//   z0[4r..4r+3] = [R0, G0, B0, R1]
//   z1[4r..4r+3] = [G1, B1, R2, G2]
//   z2[4r..4r+3] = [B2, R3, G3, B3]
// Keep tilecfg and all 4 permute tables in one contiguous 64-byte-aligned
// array so -mcmodel=medium -mlarge-data-threshold=0 / -mcmodel=large with
// -fPIC do not allocate separate GOT-relative address registers per global.
alignas(64) static const uint8_t kRGBTileCfgAndPerm[5][64] = {
    // Palette 2 tile configuration: 8 tiles of 16 rows x 64 bytes (16 dwords).
    {2},
    // Col 0: vpermb(z0, Col0) -> [R0, G0, B0] for r = 0..15.
    {
        0,  1,  2,  4,  5,  6,  8,  9,  10, 12, 13, 14, 16, 17, 18, 20,
        21, 22, 24, 25, 26, 28, 29, 30, 32, 33, 34, 36, 37, 38, 40, 41,
        42, 44, 45, 46, 48, 49, 50, 52, 53, 54, 56, 57, 58, 60, 61, 62,
        0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,
    },
    // Col 1: vpermt2b(src1=z0, src2=z1, Col1) -> [R1, G1, B1] for r = 0..15.
    {
        3,  64,  65,  7,   68,  69,  11,  72,  73,  15,  76, 77,  19,
        80, 81,  23,  84,  85,  27,  88,  89,  31,  92,  93, 35,  96,
        97, 39,  100, 101, 43,  104, 105, 47,  108, 109, 51, 112, 113,
        55, 116, 117, 59,  120, 121, 63,  124, 125, 0,   0,  0,   0,
        0,  0,   0,   0,   0,   0,   0,   0,   0,   0,   0,  0,
    },
    // Col 2: vpermt2b(src1=z1, src2=z2, Col2) -> [R2, G2, B2] for r = 0..15.
    {
        2,   3,  64, 6,   7,  68, 10,  11, 72, 14,  15, 76, 18,  19,  80, 22,
        23,  84, 26, 27,  88, 30, 31,  92, 34, 35,  96, 38, 39,  100, 42, 43,
        104, 46, 47, 108, 50, 51, 112, 54, 55, 116, 58, 59, 120, 62,  63, 124,
        0,   0,  0,  0,   0,  0,  0,   0,  0,  0,   0,  0,  0,   0,   0,  0,
    },
    // Col 3: vpermb(z2, Col3) -> [R3, G3, B3] for r = 0..15.
    {
        1,  2,  3,  5,  6,  7,  9,  10, 11, 13, 14, 15, 17, 18, 19, 21,
        22, 23, 25, 26, 27, 29, 30, 31, 33, 34, 35, 37, 38, 39, 41, 42,
        43, 45, 46, 47, 49, 50, 51, 53, 54, 55, 57, 58, 59, 61, 62, 63,
        0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,
    },
};

LIBYUV_TARGET_ACEV1
void TransposeRGBWxH_ACEV1(const uint8_t* src,
                           int src_stride,
                           uint8_t* dst,
                           int dst_stride,
                           int width,
                           int height) {
  if (width <= 0 || height <= 0) {
    return;
  }
  const uint8_t* tables = kRGBTileCfgAndPerm[0];
  const uint8_t* src2;
  const uint8_t* src3;
  uint8_t* dst2;
  int w;
  int cnt;
  asm volatile(
      "ldtilecfg 0(%[tables])                           \n"
      "vmovdqa64 64(%[tables]), %%zmm4                  \n"
      "vmovdqa64 128(%[tables]), %%zmm5                 \n"
      "vmovdqa64 192(%[tables]), %%zmm6                 \n"
      "vmovdqa64 256(%[tables]), %%zmm7                 \n"

      // Process up to 16 rows per iteration of the outer loop.
      "1:                                               \n"
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[height]                        \n"
      "cmovlel   %k[height], %k[cnt]                    \n"
      "leal      (%q[cnt],%q[cnt],2), %k[cnt]           \n"  // bh * 3 (<= 48)
      "movq      $-1, %%rax                             \n"
      "bzhiq     %q[cnt], %%rax, %%rax                  \n"
      "kmovq     %%rax, %%k2                            \n"
      "movq      %[src], %[src2]                        \n"
      "movq      %[dst], %[dst2]                        \n"
      "movl      %[width], %k[w]                        \n"

      // Process up to 16 RGB24 columns (48 B = 12 dwords) per inner tile.
      "2:                                               \n"
      "movl      $16, %%eax                             \n"
      "cmpl      $16, %k[w]                             \n"
      "cmovlel   %k[w], %%eax                           \n"
      "leal      (%%rax,%%rax,2), %%eax                 \n"  // bw * 3 (<= 48)
      "movq      $-1, %q[cnt]                           \n"
      "bzhiq     %%rax, %q[cnt], %q[cnt]                \n"
      "kmovq     %q[cnt], %%k1                          \n"
      "movq      %[src2], %[src3]                       \n"

      // Load H <= 16 packed RGB24 rows (<= 48 B = 12 dwords) directly into
      // TMM0 columns with no input permute.
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[height]                        \n"
      "cmovlel   %k[height], %k[cnt]                    \n"
      "xorl      %%eax, %%eax                           \n"
      "3:                                               \n"
      "vmovdqu8  (%[src3]), %%zmm0%{%%k1%}%{z%}         \n"
      // tilemovcol %eax, %zmm0, %tmm0
      ".byte     0x62, 0xf2, 0xfd, 0x48, 0x4b, 0xc0     \n"
      "addq      %[src_stride], %[src3]                 \n"
      "incl      %%eax                                  \n"
      "cmpl      %k[cnt], %%eax                         \n"
      "jne       3b                                     \n"

      // Read 3 TMM0 rows per 4 output RGB24 columns (<= 12 tilemovrow/tile).
      "movl      $16, %k[cnt]                           \n"
      "cmpl      $16, %k[w]                             \n"
      "cmovlel   %k[w], %k[cnt]                         \n"
      "xorl      %%eax, %%eax                           \n"
      "cmpl      $4, %k[cnt]                            \n"
      "jl        5f                                     \n"

      // Fast loop: 4 output columns from 3 TMM0 rows.
      "4:                                               \n"
      // tilemovrow %eax, %tmm0, %zmm0
      ".byte     0x62, 0xf2, 0x7d, 0x48, 0x4a, 0xc0     \n"
      "incl      %%eax                                  \n"
      // tilemovrow %eax, %tmm0, %zmm1
      ".byte     0x62, 0xf2, 0x7d, 0x48, 0x4a, 0xc8     \n"
      "incl      %%eax                                  \n"
      // tilemovrow %eax, %tmm0, %zmm2
      ".byte     0x62, 0xf2, 0x7d, 0x48, 0x4a, 0xd0     \n"
      "incl      %%eax                                  \n"

      "vpermb    %%zmm0, %%zmm4, %%zmm3                 \n"
      "vmovdqu8  %%zmm3, (%[dst2])%{%%k2%}              \n"
      "addq      %[dst_stride], %[dst2]                 \n"

      "vpermt2b  %%zmm1, %%zmm5, %%zmm0                 \n"
      "vmovdqu8  %%zmm0, (%[dst2])%{%%k2%}              \n"
      "addq      %[dst_stride], %[dst2]                 \n"

      "vpermt2b  %%zmm2, %%zmm6, %%zmm1                 \n"
      "vmovdqu8  %%zmm1, (%[dst2])%{%%k2%}              \n"
      "addq      %[dst_stride], %[dst2]                 \n"

      "vpermb    %%zmm2, %%zmm7, %%zmm2                 \n"
      "vmovdqu8  %%zmm2, (%[dst2])%{%%k2%}              \n"
      "addq      %[dst_stride], %[dst2]                 \n"

      "subl      $4, %k[cnt]                            \n"
      "cmpl      $4, %k[cnt]                            \n"
      "jge       4b                                     \n"

      // Tail: 0..3 remaining output columns.
      "5:                                               \n"
      "testl     %k[cnt], %k[cnt]                       \n"
      "jz        6f                                     \n"
      // tilemovrow %eax, %tmm0, %zmm0
      ".byte     0x62, 0xf2, 0x7d, 0x48, 0x4a, 0xc0     \n"
      "vpermb    %%zmm0, %%zmm4, %%zmm3                 \n"
      "vmovdqu8  %%zmm3, (%[dst2])%{%%k2%}              \n"
      "addq      %[dst_stride], %[dst2]                 \n"
      "decl      %k[cnt]                                \n"
      "jz        6f                                     \n"

      "incl      %%eax                                  \n"
      // tilemovrow %eax, %tmm0, %zmm1
      ".byte     0x62, 0xf2, 0x7d, 0x48, 0x4a, 0xc8     \n"
      "vpermt2b  %%zmm1, %%zmm5, %%zmm0                 \n"
      "vmovdqu8  %%zmm0, (%[dst2])%{%%k2%}              \n"
      "addq      %[dst_stride], %[dst2]                 \n"
      "decl      %k[cnt]                                \n"
      "jz        6f                                     \n"

      "incl      %%eax                                  \n"
      // tilemovrow %eax, %tmm0, %zmm2
      ".byte     0x62, 0xf2, 0x7d, 0x48, 0x4a, 0xd0     \n"
      "vpermt2b  %%zmm2, %%zmm6, %%zmm1                 \n"
      "vmovdqu8  %%zmm1, (%[dst2])%{%%k2%}              \n"
      "addq      %[dst_stride], %[dst2]                 \n"

      "6:                                               \n"
      "addq      $48, %[src2]                           \n"
      "subl      $16, %k[w]                             \n"
      "jg        2b                                     \n"

      "movq      %[src_stride], %%rax                   \n"
      "salq      $4, %%rax                              \n"
      "addq      %%rax, %[src]                          \n"
      "addq      $48, %[dst]                            \n"
      "subl      $16, %k[height]                        \n"
      "jg        1b                                     \n"

      "tilerelease                                      \n"
      "vzeroupper                                       \n"
      : [src] "+r"(src),                          // %[src]
        [dst] "+r"(dst),                          // %[dst]
        [height] "+r"(height),                    // %[height]
        [tables] "+&a"(tables),                   // %[tables] (rax)
        [src2] "=&r"(src2),                       // %[src2]
        [src3] "=&r"(src3),                       // %[src3]
        [dst2] "=&r"(dst2),                       // %[dst2]
        [w] "=&r"(w),                             // %[w]
        [cnt] "=&r"(cnt)                          // %[cnt]
      : [src_stride] "r"((ptrdiff_t)src_stride),  // %[src_stride]
        [dst_stride] "r"((ptrdiff_t)dst_stride),  // %[dst_stride]
        [width] "rm"(width)                       // %[width]
      : "memory", "cc", "k1", "k2", "xmm0", "xmm1", "xmm2", "xmm3", "xmm4",
        "xmm5", "xmm6", "xmm7"
#if defined(__clang__)
        ,
        "tmm0"
#endif
  );
}
#endif  // defined(HAS_TRANSPOSERGBWXH_ACEV1)

#endif  // !defined(LIBYUV_DISABLE_X86) && (defined(__x86_64__) ||
        // defined(__i386__)) && !defined(LIBYUV_ENABLE_ROWWIN)

#ifdef __cplusplus
}  // extern "C"
}  // namespace libyuv
#endif
