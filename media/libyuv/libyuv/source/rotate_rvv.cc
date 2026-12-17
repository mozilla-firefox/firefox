/*
 *  Copyright 2026 The LibYuv Project Authors. All rights reserved.
 *
 *  Use of this source code is governed by a BSD-style license
 *  that can be found in the LICENSE file in the root of the source
 *  tree. An additional intellectual property rights grant can be found
 *  in the file PATENTS. All contributing project authors may
 *  be found in the AUTHORS file in the root of the source tree.
 */

#include "libyuv/rotate_row.h"
#include "libyuv/row.h"

// This module is for RVV (RISC-V Vector extension)
#if !defined(LIBYUV_DISABLE_RVV) && defined(__riscv_vector)
#ifdef __cplusplus
namespace libyuv {
extern "C" {
#endif

#ifndef RVV_VL_CLOBBER
#ifdef __clang__
#define RVV_VL_CLOBBER
#else
#define RVV_VL_CLOBBER "vl",
#endif
#endif

#if defined(HAS_TRANSPOSEWXH_RVV) || defined(HAS_TRANSPOSEUVWXH_RVV)
// Transpose byte_width x height bytes using an L1-resident aligned tile:
// unit-stride vle8.v loads into stack tile, bank-conflict-free vlse32.v reads
// 4 columns at a time (e32, m4), vnsrl.wi narrows 32->16->8 into 4 separate
// byte columns (e8, m1), and unit-stride vse8.v writes even columns to dst_a
// and odd columns to dst_b.
static void TransposeWxH_Byte_RVV(const uint8_t* src,
                                  int src_stride,
                                  uint8_t* dst_a,
                                  ptrdiff_t dst_stride_a,
                                  uint8_t* dst_b,
                                  ptrdiff_t dst_stride_b,
                                  int byte_width,
                                  int height) {
  int tile_w;
  int tile_h;
  asm volatile(
      "vsetvli %[tw], %[cw], e8, m1, ta, ma  \n"
      "vsetvli %[th], %[ch], e32, m4, ta, ma \n"
      : [tw] "=&r"(tile_w), [th] "=r"(tile_h)
      : [cw] "r"(64), [ch] "r"(128)
      : RVV_VL_CLOBBER "vtype");
  const ptrdiff_t s_stride = src_stride;
  // Pad row stride by 4 bytes (not power of 2) to reduce L1 bank conflicts.
  const ptrdiff_t t_stride = (ptrdiff_t)tile_w + 4;
  uint32_t tile[128 * 17] __attribute__((aligned(64)));

  if (byte_width <= 0 || height <= 0) {
    return;
  }

  for (int y = 0; y < height; y += tile_h) {
    const int bh = (height - y) < tile_h ? (height - y) : tile_h;
    const uint8_t* s_strip = src + (ptrdiff_t)y * s_stride;
    uint8_t* da_strip = dst_a + (ptrdiff_t)y;
    uint8_t* db_strip = dst_b + (ptrdiff_t)y;
    for (int x = 0; x < byte_width; x += tile_w) {
      const int bw = (byte_width - x) < tile_w ? (byte_width - x) : tile_w;
      const uint8_t* sp = s_strip + (ptrdiff_t)x;
      uint8_t* da = da_strip + (ptrdiff_t)(x >> 1) * dst_stride_a;
      uint8_t* db = db_strip + (ptrdiff_t)(x >> 1) * dst_stride_b;
      uint8_t* tp;
      int cnt;
      asm volatile(
          // Phase 1: unit-stride copy of bh x bw bytes into aligned L1 tile.
          "vsetvli  zero, %[bw], e8, m1, ta, ma         \n"
          "mv       %[tp], %[tbase]                     \n"
          "mv       %[cnt], %[bh]                       \n"
          "addi     %[cnt], %[cnt], -4                  \n"
          "bltz     %[cnt], 2f                          \n"
          "1:                                           \n"
          "vle8.v   v0, (%[sp])                         \n"
          "add      %[sp], %[sp], %[ss]                 \n"
          "vle8.v   v1, (%[sp])                         \n"
          "add      %[sp], %[sp], %[ss]                 \n"
          "vle8.v   v2, (%[sp])                         \n"
          "add      %[sp], %[sp], %[ss]                 \n"
          "vle8.v   v3, (%[sp])                         \n"
          "add      %[sp], %[sp], %[ss]                 \n"
          "vse8.v   v0, (%[tp])                         \n"
          "add      %[tp], %[tp], %[ts]                 \n"
          "vse8.v   v1, (%[tp])                         \n"
          "add      %[tp], %[tp], %[ts]                 \n"
          "vse8.v   v2, (%[tp])                         \n"
          "add      %[tp], %[tp], %[ts]                 \n"
          "vse8.v   v3, (%[tp])                         \n"
          "add      %[tp], %[tp], %[ts]                 \n"
          "addi     %[cnt], %[cnt], -4                  \n"
          "bgez     %[cnt], 1b                          \n"
          "2:                                           \n"
          "addi     %[cnt], %[cnt], 4                   \n"
          "beqz     %[cnt], 3f                          \n"
          "22:                                          \n"
          "vle8.v   v0, (%[sp])                         \n"
          "add      %[sp], %[sp], %[ss]                 \n"
          "vse8.v   v0, (%[tp])                         \n"
          "add      %[tp], %[tp], %[ts]                 \n"
          "addi     %[cnt], %[cnt], -1                  \n"
          "bnez     %[cnt], 22b                         \n"

          // Phase 2: read 8 columns at a time via 2x vlse32.v (e32, m4),
          // unpack with vnsrl.wi (e16, m2 -> e8, m1), unit-stride store.
          "3:                                           \n"
          "mv       %[tp], %[tbase]                     \n"
          "mv       %[cnt], %[bw]                       \n"
          "addi     %[cnt], %[cnt], -8                  \n"
          "bltz     %[cnt], 40f                         \n"
          "31:                                          \n"
          "vsetvli  zero, %[bh], e32, m4, ta, ma        \n"
          "vlse32.v v0, (%[tp]), %[ts]                  \n"
          "addi     %[tp], %[tp], 4                     \n"
          "vlse32.v v16, (%[tp]), %[ts]                 \n"
          "addi     %[tp], %[tp], 4                     \n"
          "vsetvli  zero, %[bh], e16, m2, ta, ma        \n"
          "vnsrl.wi v4, v0, 0                           \n"
          "vnsrl.wi v6, v0, 16                          \n"
          "vnsrl.wi v20, v16, 0                         \n"
          "vnsrl.wi v22, v16, 16                        \n"
          "vsetvli  zero, %[bh], e8, m1, ta, ma         \n"
          "vnsrl.wi v8, v4, 0                           \n"
          "vnsrl.wi v9, v4, 8                           \n"
          "vnsrl.wi v10, v6, 0                          \n"
          "vnsrl.wi v11, v6, 8                          \n"
          "vnsrl.wi v24, v20, 0                         \n"
          "vnsrl.wi v25, v20, 8                         \n"
          "vnsrl.wi v26, v22, 0                         \n"
          "vnsrl.wi v27, v22, 8                         \n"
          "vse8.v   v8, (%[da])                         \n"
          "add      %[da], %[da], %[dsa]                \n"
          "vse8.v   v9, (%[db])                         \n"
          "add      %[db], %[db], %[dsb]                \n"
          "vse8.v   v10, (%[da])                        \n"
          "add      %[da], %[da], %[dsa]                \n"
          "vse8.v   v11, (%[db])                        \n"
          "add      %[db], %[db], %[dsb]                \n"
          "vse8.v   v24, (%[da])                        \n"
          "add      %[da], %[da], %[dsa]                \n"
          "vse8.v   v25, (%[db])                        \n"
          "add      %[db], %[db], %[dsb]                \n"
          "vse8.v   v26, (%[da])                        \n"
          "add      %[da], %[da], %[dsa]                \n"
          "vse8.v   v27, (%[db])                        \n"
          "add      %[db], %[db], %[dsb]                \n"
          "addi     %[cnt], %[cnt], -8                  \n"
          "bgez     %[cnt], 31b                         \n"

          // 4-column remainder.
          "40:                                          \n"
          "addi     %[cnt], %[cnt], 4                   \n"
          "bltz     %[cnt], 5f                          \n"
          "vsetvli  zero, %[bh], e32, m4, ta, ma        \n"
          "vlse32.v v0, (%[tp]), %[ts]                  \n"
          "addi     %[tp], %[tp], 4                     \n"
          "vsetvli  zero, %[bh], e16, m2, ta, ma        \n"
          "vnsrl.wi v4, v0, 0                           \n"
          "vnsrl.wi v6, v0, 16                          \n"
          "vsetvli  zero, %[bh], e8, m1, ta, ma         \n"
          "vnsrl.wi v8, v4, 0                           \n"
          "vnsrl.wi v9, v4, 8                           \n"
          "vnsrl.wi v10, v6, 0                          \n"
          "vnsrl.wi v11, v6, 8                          \n"
          "vse8.v   v8, (%[da])                         \n"
          "add      %[da], %[da], %[dsa]                \n"
          "vse8.v   v9, (%[db])                         \n"
          "add      %[db], %[db], %[dsb]                \n"
          "vse8.v   v10, (%[da])                        \n"
          "add      %[da], %[da], %[dsa]                \n"
          "vse8.v   v11, (%[db])                        \n"
          "add      %[db], %[db], %[dsb]                \n"
          "addi     %[cnt], %[cnt], -4                  \n"

          // Tail: 1..3 remaining byte columns.
          "5:                                           \n"
          "addi     %[cnt], %[cnt], 4                   \n"
          "beqz     %[cnt], 6f                          \n"
          "vsetvli  zero, %[bh], e32, m4, ta, ma        \n"
          "vlse32.v v0, (%[tp]), %[ts]                  \n"
          "vsetvli  zero, %[bh], e16, m2, ta, ma        \n"
          "vnsrl.wi v4, v0, 0                           \n"
          "vnsrl.wi v6, v0, 16                          \n"
          "vsetvli  zero, %[bh], e8, m1, ta, ma         \n"
          "vnsrl.wi v8, v4, 0                           \n"
          "vse8.v   v8, (%[da])                         \n"
          "addi     %[cnt], %[cnt], -1                  \n"
          "beqz     %[cnt], 6f                          \n"
          "add      %[da], %[da], %[dsa]                \n"
          "vnsrl.wi v9, v4, 8                           \n"
          "vse8.v   v9, (%[db])                         \n"
          "addi     %[cnt], %[cnt], -1                  \n"
          "beqz     %[cnt], 6f                          \n"
          "vnsrl.wi v10, v6, 0                          \n"
          "vse8.v   v10, (%[da])                        \n"
          "6:                                           \n"
          : [sp] "+r"(sp),            // %[sp]
            [da] "+r"(da),            // %[da]
            [db] "+r"(db),            // %[db]
            [tp] "=&r"(tp),           // %[tp]
            [cnt] "=&r"(cnt)          // %[cnt]
          : [tbase] "r"(tile),        // %[tbase]
            [bw] "r"(bw),             // %[bw]
            [bh] "r"(bh),             // %[bh]
            [ss] "r"(s_stride),       // %[ss]
            [ts] "r"(t_stride),       // %[ts]
            [dsa] "r"(dst_stride_a),  // %[dsa]
            [dsb] "r"(dst_stride_b)   // %[dsb]
          : RVV_VL_CLOBBER "vtype", "memory", "v0", "v1", "v2", "v3", "v4",
            "v5", "v6", "v7", "v8", "v9", "v10", "v11", "v16", "v17", "v18",
            "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27");
    }
  }
}
#endif  // defined(HAS_TRANSPOSEWXH_RVV) || defined(HAS_TRANSPOSEUVWXH_RVV)

#ifdef HAS_TRANSPOSEWXH_RVV
void TransposeWxH_RVV(const uint8_t* src,
                      int src_stride,
                      uint8_t* dst,
                      int dst_stride,
                      int width,
                      int height) {
  const ptrdiff_t d = dst_stride;
  TransposeWxH_Byte_RVV(src, src_stride, dst, d * 2, dst + (width > 1 ? d : 0),
                        d * 2, width, height);
}
#endif  // HAS_TRANSPOSEWXH_RVV

#ifdef HAS_TRANSPOSEUVWXH_RVV
void TransposeUVWxH_RVV(const uint8_t* src,
                        int src_stride,
                        uint8_t* dst_a,
                        int dst_stride_a,
                        uint8_t* dst_b,
                        int dst_stride_b,
                        int width,
                        int height) {
  TransposeWxH_Byte_RVV(src, src_stride, dst_a, dst_stride_a, dst_b,
                        dst_stride_b, width * 2, height);
}
#endif  // HAS_TRANSPOSEUVWXH_RVV

#ifdef HAS_TRANSPOSEWX4_32_RVV
// Transpose 32 bit values (ARGB) in Wx4 tiles, moving down W rows of source
// (VL at a time) and across W columns of destination (4 rows).
// Tuned for 512-bit VL (SiFive X280).
void TransposeWx4_32_RVV(const uint8_t* src,
                         int src_stride,
                         uint8_t* dst,
                         int dst_stride,
                         int width) {
  int vl;
  ptrdiff_t src_step;
  ptrdiff_t dst_step;
  uint8_t* dst1 = dst + (ptrdiff_t)dst_stride;
  uint8_t* dst2 = dst1 + (ptrdiff_t)dst_stride;
  uint8_t* dst3 = dst2 + (ptrdiff_t)dst_stride;
  asm volatile(
      "vsetvli      %[vl], %[w], e32, m2, ta, ma       \n"
      "slli         %[dst_step], %[vl], 2              \n"
      "mul          %[src_step], %[vl], %[src_stride]  \n"
      "sub          %[w], %[w], %[vl]                  \n"
      "bltz         %[w], 2f                           \n"
      "1:                                              \n"
      "vsetvli      zero, %[vl], e32, m2, ta, ma       \n"
      "vlsseg4e32.v v8, (%[src]), %[src_stride]        \n"
      "add          %[src], %[src], %[src_step]        \n"
      "vsetvli      zero, %[dst_step], e8, m2, ta, ma  \n"
      "vse8.v       v8, (%[dst0])                      \n"
      "vse8.v       v10, (%[dst1])                     \n"
      "vse8.v       v12, (%[dst2])                     \n"
      "vse8.v       v14, (%[dst3])                     \n"
      "add          %[dst0], %[dst0], %[dst_step]      \n"
      "add          %[dst1], %[dst1], %[dst_step]      \n"
      "add          %[dst2], %[dst2], %[dst_step]      \n"
      "add          %[dst3], %[dst3], %[dst_step]      \n"
      "sub          %[w], %[w], %[vl]                  \n"
      "bgez         %[w], 1b                           \n"
      "2:                                              \n"
      "add          %[w], %[w], %[vl]                  \n"
      "beqz         %[w], 3f                           \n"
      "vsetvli      %[vl], %[w], e32, m2, ta, ma       \n"
      "vlsseg4e32.v v8, (%[src]), %[src_stride]        \n"
      "slli         %[dst_step], %[vl], 2              \n"
      "vsetvli      zero, %[dst_step], e8, m2, ta, ma  \n"
      "vse8.v       v8, (%[dst0])                      \n"
      "vse8.v       v10, (%[dst1])                     \n"
      "vse8.v       v12, (%[dst2])                     \n"
      "vse8.v       v14, (%[dst3])                     \n"
      "3:                                              \n"
      : [w] "+r"(width),                         // %[w]
        [src] "+r"(src),                         // %[src]
        [dst0] "+r"(dst),                        // %[dst0]
        [dst1] "+r"(dst1),                       // %[dst1]
        [dst2] "+r"(dst2),                       // %[dst2]
        [dst3] "+r"(dst3),                       // %[dst3]
        [vl] "=&r"(vl),                          // %[vl]
        [src_step] "=&r"(src_step),              // %[src_step]
        [dst_step] "=&r"(dst_step)               // %[dst_step]
      : [src_stride] "r"((ptrdiff_t)src_stride)  // %[src_stride]
      : RVV_VL_CLOBBER "vtype", "memory", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
}
#endif  // HAS_TRANSPOSEWX4_32_RVV

#ifdef HAS_TRANSPOSEWXH_32_RVV
// Transpose 32 bit plane of any width x height using RVV without scalar
// fallback.
void TransposeWxH_32_RVV(const uint8_t* src,
                         int src_stride,
                         uint8_t* dst,
                         int dst_stride,
                         int width,
                         int height) {
  // The 32 bit strided loads need 4 byte aligned source rows. Destination
  // rows are stored with e8 so any dst_stride is supported.
  if (((uintptr_t)src | (uintptr_t)src_stride) & 3) {
    TransposeWxH_32_C(src, src_stride, dst, dst_stride, width, height);
    return;
  }
  while (width >= 4) {
    TransposeWx4_32_RVV(src, src_stride, dst, dst_stride, height);
    src += 16;
    dst += 4 * (ptrdiff_t)dst_stride;
    width -= 4;
  }
  while (width > 0) {
    const uint8_t* s_col = src;
    uint8_t* d_row = dst;
    int h = height;
    int vl;
    ptrdiff_t src_step;
    ptrdiff_t dst_step;
    asm volatile(
        "vsetvli  %[vl], %[h], e32, m8, ta, ma       \n"
        "slli     %[d_step], %[vl], 2                \n"
        "mul      %[s_step], %[vl], %[src_stride]    \n"
        "sub      %[h], %[h], %[vl]                  \n"
        "bltz     %[h], 2f                           \n"
        "1:                                          \n"
        "vsetvli  zero, %[vl], e32, m8, ta, ma       \n"
        "vlse32.v v8, (%[s]), %[src_stride]          \n"
        "add      %[s], %[s], %[s_step]              \n"
        "vsetvli  zero, %[d_step], e8, m8, ta, ma    \n"
        "vse8.v   v8, (%[d])                         \n"
        "add      %[d], %[d], %[d_step]              \n"
        "sub      %[h], %[h], %[vl]                  \n"
        "bgez     %[h], 1b                           \n"
        "2:                                          \n"
        "add      %[h], %[h], %[vl]                  \n"
        "beqz     %[h], 3f                           \n"
        "vsetvli  %[vl], %[h], e32, m8, ta, ma       \n"
        "vlse32.v v8, (%[s]), %[src_stride]          \n"
        "slli     %[d_step], %[vl], 2                \n"
        "vsetvli  zero, %[d_step], e8, m8, ta, ma    \n"
        "vse8.v   v8, (%[d])                         \n"
        "3:                                          \n"
        : [h] "+r"(h),                             // %[h]
          [s] "+r"(s_col),                         // %[s]
          [d] "+r"(d_row),                         // %[d]
          [vl] "=&r"(vl),                          // %[vl]
          [s_step] "=&r"(src_step),                // %[s_step]
          [d_step] "=&r"(dst_step)                 // %[d_step]
        : [src_stride] "r"((ptrdiff_t)src_stride)  // %[src_stride]
        : RVV_VL_CLOBBER "vtype", "memory", "v8", "v9", "v10", "v11", "v12",
          "v13", "v14", "v15");
    src += 4;
    dst += (ptrdiff_t)dst_stride;
    width -= 1;
  }
}
#endif  // HAS_TRANSPOSEWXH_32_RVV

#ifdef HAS_TRANSPOSEWXH_16_RVV
// Transpose width x height uint16 values using an L1-resident aligned tile:
// unit-stride vle16.v row loads into a padded stack tile, bank-conflict-free
// vlse32.v reads 2 columns at a time (e32, m4), vnsrl.wi splits each 32-bit
// element into 2 uint16 columns (e16, m2), and unit-stride vse16.v writes each
// column as a dst row.  Avoids strided gathers directly from the frame, which
// are 4x slower than C on SiFive X280 for Rotate270.
void TransposeWxH_16_RVV(const uint16_t* src,
                         int src_stride,
                         uint16_t* dst,
                         int dst_stride,
                         int width,
                         int height) {
  int tile_w;
  int tile_h;
  asm volatile(
      "vsetvli %[tw], %[cw], e16, m2, ta, ma \n"
      "vsetvli %[th], %[ch], e32, m4, ta, ma \n"
      : [tw] "=&r"(tile_w), [th] "=r"(tile_h)
      : [cw] "r"(32), [ch] "r"(128)
      : RVV_VL_CLOBBER "vtype");
  const ptrdiff_t s_stride = (ptrdiff_t)src_stride * 2;
  const ptrdiff_t d_stride = (ptrdiff_t)dst_stride * 2;
  // Pad row stride by 4 bytes (not power of 2) to reduce L1 bank conflicts.
  // Keeps every tile row 4 byte aligned for vlse32.v.
  const ptrdiff_t t_stride = (ptrdiff_t)tile_w * 2 + 4;
  uint32_t tile[128 * 17] __attribute__((aligned(64)));

  if (width <= 0 || height <= 0) {
    return;
  }

  for (int y = 0; y < height; y += tile_h) {
    const int bh = (height - y) < tile_h ? (height - y) : tile_h;
    const uint8_t* s_strip = (const uint8_t*)src + (ptrdiff_t)y * s_stride;
    uint8_t* d_strip = (uint8_t*)(dst + y);
    for (int x = 0; x < width; x += tile_w) {
      const int bw = (width - x) < tile_w ? (width - x) : tile_w;
      const uint8_t* sp = s_strip + (ptrdiff_t)x * 2;
      uint8_t* dp = d_strip + (ptrdiff_t)x * d_stride;
      uint8_t* tp;
      int cnt;
      asm volatile(
          // Phase 1: unit-stride copy of bh rows x bw uint16 into the tile.
          "vsetvli  zero, %[bw], e16, m2, ta, ma        \n"
          "mv       %[tp], %[tbase]                     \n"
          "addi     %[cnt], %[bh], -4                   \n"
          "bltz     %[cnt], 2f                          \n"
          "1:                                           \n"
          "vle16.v  v0, (%[sp])                         \n"
          "add      %[sp], %[sp], %[ss]                 \n"
          "vle16.v  v2, (%[sp])                         \n"
          "add      %[sp], %[sp], %[ss]                 \n"
          "vle16.v  v4, (%[sp])                         \n"
          "add      %[sp], %[sp], %[ss]                 \n"
          "vle16.v  v6, (%[sp])                         \n"
          "add      %[sp], %[sp], %[ss]                 \n"
          "vse16.v  v0, (%[tp])                         \n"
          "add      %[tp], %[tp], %[ts]                 \n"
          "vse16.v  v2, (%[tp])                         \n"
          "add      %[tp], %[tp], %[ts]                 \n"
          "vse16.v  v4, (%[tp])                         \n"
          "add      %[tp], %[tp], %[ts]                 \n"
          "vse16.v  v6, (%[tp])                         \n"
          "add      %[tp], %[tp], %[ts]                 \n"
          "addi     %[cnt], %[cnt], -4                  \n"
          "bgez     %[cnt], 1b                          \n"
          "2:                                           \n"
          "addi     %[cnt], %[cnt], 4                   \n"
          "beqz     %[cnt], 3f                          \n"
          "22:                                          \n"
          "vle16.v  v0, (%[sp])                         \n"
          "add      %[sp], %[sp], %[ss]                 \n"
          "vse16.v  v0, (%[tp])                         \n"
          "add      %[tp], %[tp], %[ts]                 \n"
          "addi     %[cnt], %[cnt], -1                  \n"
          "bnez     %[cnt], 22b                         \n"

          // Phase 2: read 4 columns at a time via 2x vlse32.v (e32, m4),
          // split with vnsrl.wi (e32 -> e16, m2), unit-stride store.
          "3:                                           \n"
          "mv       %[tp], %[tbase]                     \n"
          "addi     %[cnt], %[bw], -4                   \n"
          "bltz     %[cnt], 40f                         \n"
          "31:                                          \n"
          "vsetvli  zero, %[bh], e32, m4, ta, ma        \n"
          "vlse32.v v8, (%[tp]), %[ts]                  \n"
          "addi     %[tp], %[tp], 4                     \n"
          "vlse32.v v12, (%[tp]), %[ts]                 \n"
          "addi     %[tp], %[tp], 4                     \n"
          "vsetvli  zero, %[bh], e16, m2, ta, ma        \n"
          "vnsrl.wi v16, v8, 0                          \n"
          "vnsrl.wi v18, v8, 16                         \n"
          "vnsrl.wi v20, v12, 0                         \n"
          "vnsrl.wi v22, v12, 16                        \n"
          "vse16.v  v16, (%[dp])                        \n"
          "add      %[dp], %[dp], %[ds]                 \n"
          "vse16.v  v18, (%[dp])                        \n"
          "add      %[dp], %[dp], %[ds]                 \n"
          "vse16.v  v20, (%[dp])                        \n"
          "add      %[dp], %[dp], %[ds]                 \n"
          "vse16.v  v22, (%[dp])                        \n"
          "add      %[dp], %[dp], %[ds]                 \n"
          "addi     %[cnt], %[cnt], -4                  \n"
          "bgez     %[cnt], 31b                         \n"

          // Tail: 1..3 remaining columns.
          "40:                                          \n"
          "addi     %[cnt], %[cnt], 4                   \n"
          "beqz     %[cnt], 6f                          \n"
          "vsetvli  zero, %[bh], e32, m4, ta, ma        \n"
          "vlse32.v v8, (%[tp]), %[ts]                  \n"
          "addi     %[tp], %[tp], 4                     \n"
          "vsetvli  zero, %[bh], e16, m2, ta, ma        \n"
          "vnsrl.wi v16, v8, 0                          \n"
          "vse16.v  v16, (%[dp])                        \n"
          "addi     %[cnt], %[cnt], -1                  \n"
          "beqz     %[cnt], 6f                          \n"
          "add      %[dp], %[dp], %[ds]                 \n"
          "vnsrl.wi v18, v8, 16                         \n"
          "vse16.v  v18, (%[dp])                        \n"
          "addi     %[cnt], %[cnt], -1                  \n"
          "beqz     %[cnt], 6f                          \n"
          "add      %[dp], %[dp], %[ds]                 \n"
          "vsetvli  zero, %[bh], e32, m4, ta, ma        \n"
          "vlse32.v v8, (%[tp]), %[ts]                  \n"
          "vsetvli  zero, %[bh], e16, m2, ta, ma        \n"
          "vnsrl.wi v16, v8, 0                          \n"
          "vse16.v  v16, (%[dp])                        \n"
          "6:                                           \n"
          : [sp] "+r"(sp),       // %[sp]
            [dp] "+r"(dp),       // %[dp]
            [tp] "=&r"(tp),      // %[tp]
            [cnt] "=&r"(cnt)     // %[cnt]
          : [tbase] "r"(tile),   // %[tbase]
            [bw] "r"(bw),        // %[bw]
            [bh] "r"(bh),        // %[bh]
            [ss] "r"(s_stride),  // %[ss]
            [ts] "r"(t_stride),  // %[ts]
            [ds] "r"(d_stride)   // %[ds]
          : RVV_VL_CLOBBER "vtype", "memory", "v0", "v1", "v2", "v3", "v4",
            "v5", "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
            "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23");
    }
  }
}
#endif  // HAS_TRANSPOSEWXH_16_RVV

#ifdef HAS_TRANSPOSERGBWXH_RVV
#ifndef LIBYUV_USE_VLSEG
// Expand 3-byte RGB24 pixels -> 4-byte RGBX lanes via vrgather.vv (up to 32
// pixels = 128 bytes for VLEN up to 1024 bits; prefix-valid for any smaller
// VLEN = 128/256/512 bits). Padding byte uses index 0 (valid inside loaded
// slice of bw * 3 bytes).
static const uint8_t kRvvRGBExpand[128] __attribute__((aligned(64))) = {
    0,  1,  2,  0,  3,  4,  5,  0,  6,  7,  8,  0,  9,  10, 11, 0,  12, 13, 14,
    0,  15, 16, 17, 0,  18, 19, 20, 0,  21, 22, 23, 0,  24, 25, 26, 0,  27, 28,
    29, 0,  30, 31, 32, 0,  33, 34, 35, 0,  36, 37, 38, 0,  39, 40, 41, 0,  42,
    43, 44, 0,  45, 46, 47, 0,  48, 49, 50, 0,  51, 52, 53, 0,  54, 55, 56, 0,
    57, 58, 59, 0,  60, 61, 62, 0,  63, 64, 65, 0,  66, 67, 68, 0,  69, 70, 71,
    0,  72, 73, 74, 0,  75, 76, 77, 0,  78, 79, 80, 0,  81, 82, 83, 0,  84, 85,
    86, 0,  87, 88, 89, 0,  90, 91, 92, 0,  93, 94, 95, 0,
};
// Pack 4-byte RGBX lanes -> 3-byte RGB24 pixels via vrgather.vv (up to 32 px).
static const uint8_t kRvvRGBPack[96] __attribute__((aligned(64))) = {
    0,   1,   2,   4,   5,   6,   8,   9,   10,  12,  13,  14,  16,  17,
    18,  20,  21,  22,  24,  25,  26,  28,  29,  30,  32,  33,  34,  36,
    37,  38,  40,  41,  42,  44,  45,  46,  48,  49,  50,  52,  53,  54,
    56,  57,  58,  60,  61,  62,  64,  65,  66,  68,  69,  70,  72,  73,
    74,  76,  77,  78,  80,  81,  82,  84,  85,  86,  88,  89,  90,  92,
    93,  94,  96,  97,  98,  100, 101, 102, 104, 105, 106, 108, 109, 110,
    112, 113, 114, 116, 117, 118, 120, 121, 122, 124, 125, 126,
};
#endif  // !LIBYUV_USE_VLSEG

// Transpose 24-bit RGB plane of any width x height using unit-stride RVV byte
// loads/stores and vrgather.vv (expand 3->4 B into an aligned L1-resident tile,
// then read columns via aligned vlse32.v and pack 4->3 B). Avoids slow
// vlsseg3/vsseg3 and slow strided byte accesses on SiFive X280/X390. Define
// LIBYUV_USE_VLSEG to switch to segment load/store for benchmarking.
void TransposeRGBWxH_RVV(const uint8_t* src,
                         int src_stride,
                         uint8_t* dst,
                         int dst_stride,
                         int width,
                         int height) {
  const ptrdiff_t s_stride = src_stride;
  const ptrdiff_t d_stride = dst_stride;
#ifdef LIBYUV_USE_VLSEG
  while (width > 0) {
    const uint8_t* s_col = src;
    uint8_t* d_row = dst;
    int h = height;
    int vl;
    ptrdiff_t s_step;
    ptrdiff_t d_step;
    asm volatile(
        "vsetvli     %[vl], %[h], e8, m2, ta, ma       \n"
        "slli        %[d_step], %[vl], 1               \n"
        "add         %[d_step], %[d_step], %[vl]       \n"
        "mul         %[s_step], %[vl], %[s_stride]     \n"
        "sub         %[h], %[h], %[vl]                 \n"
        "bltz        %[h], 2f                          \n"
        "1:                                            \n"
        "vlsseg3e8.v v8, (%[s]), %[s_stride]           \n"
        "add         %[s], %[s], %[s_step]             \n"
        "vsseg3e8.v  v8, (%[d])                        \n"
        "add         %[d], %[d], %[d_step]             \n"
        "sub         %[h], %[h], %[vl]                 \n"
        "bgez        %[h], 1b                          \n"
        "2:                                            \n"
        "add         %[h], %[h], %[vl]                 \n"
        "beqz        %[h], 3f                          \n"
        "vsetvli     %[vl], %[h], e8, m2, ta, ma       \n"
        "vlsseg3e8.v v8, (%[s]), %[s_stride]           \n"
        "vsseg3e8.v  v8, (%[d])                        \n"
        "3:                                            \n"
        : [h] "+r"(h),              // %[h]
          [s] "+r"(s_col),          // %[s]
          [d] "+r"(d_row),          // %[d]
          [vl] "=&r"(vl),           // %[vl]
          [s_step] "=&r"(s_step),   // %[s_step]
          [d_step] "=&r"(d_step)    // %[d_step]
        : [s_stride] "r"(s_stride)  // %[s_stride]
        : RVV_VL_CLOBBER "vtype", "memory", "v8", "v9", "v10", "v11", "v12",
          "v13");
    src += 3;
    dst += d_stride;
    width -= 1;
  }
#else
  int tile_px;
  asm volatile("vsetvli %[vl], %[cap], e32, m1, ta, ma"
               : [vl] "=r"(tile_px)
               : [cap] "r"(32)
               : RVV_VL_CLOBBER "vtype");
  // Align row stride to (tile_px + 1) words to reduce L1 cache bank conflicts.
  const ptrdiff_t t_stride = (ptrdiff_t)(tile_px + 1) * 4;
  const int tile_b4 = tile_px * 4;
  const int tile_b3 = tile_px * 3;
  uint32_t tile[32 * 33] __attribute__((aligned(64)));

  if (width <= 0 || height <= 0) {
    return;
  }

  for (int y = 0; y < height; y += tile_px) {
    const int bh = (height - y) < tile_px ? (height - y) : tile_px;
    const int bh3 = bh * 3;
    const uint8_t* s_strip = src + (ptrdiff_t)y * s_stride;
    uint8_t* d_strip = dst + (ptrdiff_t)y * 3;
    for (int x = 0; x < width; x += tile_px) {
      const int bw = (width - x) < tile_px ? (width - x) : tile_px;
      const int bw3 = bw * 3;
      const int bw4 = bw * 4;
      const uint8_t* sp = s_strip + (ptrdiff_t)x * 3;
      uint8_t* dp = d_strip + (ptrdiff_t)x * d_stride;
      uint8_t* tp;
      int cnt;
      asm volatile(
          "vsetvli     zero, %[tb4], e8, m1, ta, ma      \n"
          "vle8.v      v28, (%[kexp])                    \n"
          "vsetvli     zero, %[tb3], e8, m1, ta, ma      \n"
          "vle8.v      v29, (%[kpack])                   \n"

          // Load bh rows (bw * 3 bytes unit-stride), expand 3->4 B into tile.
          "mv          %[tp], %[tbase]                   \n"
          "mv          %[cnt], %[bh]                     \n"
          "addi        %[cnt], %[cnt], -4                \n"
          "bltz        %[cnt], 2f                        \n"
          "1:                                            \n"
          "vsetvli     zero, %[bw3], e8, m1, ta, ma      \n"
          "vle8.v      v0, (%[sp])                       \n"
          "add         %[sp], %[sp], %[ss]               \n"
          "vle8.v      v1, (%[sp])                       \n"
          "add         %[sp], %[sp], %[ss]               \n"
          "vle8.v      v2, (%[sp])                       \n"
          "add         %[sp], %[sp], %[ss]               \n"
          "vle8.v      v3, (%[sp])                       \n"
          "add         %[sp], %[sp], %[ss]               \n"
          "vsetvli     zero, %[bw4], e8, m1, ta, ma      \n"
          "vrgather.vv v4, v0, v28                       \n"
          "vrgather.vv v5, v1, v28                       \n"
          "vrgather.vv v6, v2, v28                       \n"
          "vrgather.vv v7, v3, v28                       \n"
          "vse8.v      v4, (%[tp])                       \n"
          "add         %[tp], %[tp], %[ts]               \n"
          "vse8.v      v5, (%[tp])                       \n"
          "add         %[tp], %[tp], %[ts]               \n"
          "vse8.v      v6, (%[tp])                       \n"
          "add         %[tp], %[tp], %[ts]               \n"
          "vse8.v      v7, (%[tp])                       \n"
          "add         %[tp], %[tp], %[ts]               \n"
          "addi        %[cnt], %[cnt], -4                \n"
          "bgez        %[cnt], 1b                        \n"
          "2:                                            \n"
          "addi        %[cnt], %[cnt], 4                 \n"
          "beqz        %[cnt], 3f                        \n"
          "22:                                           \n"
          "vsetvli     zero, %[bw3], e8, m1, ta, ma      \n"
          "vle8.v      v0, (%[sp])                       \n"
          "add         %[sp], %[sp], %[ss]               \n"
          "vsetvli     zero, %[bw4], e8, m1, ta, ma      \n"
          "vrgather.vv v4, v0, v28                       \n"
          "vse8.v      v4, (%[tp])                       \n"
          "add         %[tp], %[tp], %[ts]               \n"
          "addi        %[cnt], %[cnt], -1                \n"
          "bnez        %[cnt], 22b                       \n"

          // Read bw aligned columns from tile, pack 4->3 B, unit-stride store.
          "3:                                            \n"
          "mv          %[tp], %[tbase]                   \n"
          "mv          %[cnt], %[bw]                     \n"
          "addi        %[cnt], %[cnt], -4                \n"
          "bltz        %[cnt], 5f                        \n"
          "4:                                            \n"
          "vsetvli     zero, %[bh], e32, m1, ta, ma      \n"
          "vlse32.v    v0, (%[tp]), %[ts]                \n"
          "addi        %[tp], %[tp], 4                   \n"
          "vlse32.v    v1, (%[tp]), %[ts]                \n"
          "addi        %[tp], %[tp], 4                   \n"
          "vlse32.v    v2, (%[tp]), %[ts]                \n"
          "addi        %[tp], %[tp], 4                   \n"
          "vlse32.v    v3, (%[tp]), %[ts]                \n"
          "addi        %[tp], %[tp], 4                   \n"
          "vsetvli     zero, %[bh3], e8, m1, ta, ma      \n"
          "vrgather.vv v4, v0, v29                       \n"
          "vrgather.vv v5, v1, v29                       \n"
          "vrgather.vv v6, v2, v29                       \n"
          "vrgather.vv v7, v3, v29                       \n"
          "vse8.v      v4, (%[dp])                       \n"
          "add         %[dp], %[dp], %[ds]               \n"
          "vse8.v      v5, (%[dp])                       \n"
          "add         %[dp], %[dp], %[ds]               \n"
          "vse8.v      v6, (%[dp])                       \n"
          "add         %[dp], %[dp], %[ds]               \n"
          "vse8.v      v7, (%[dp])                       \n"
          "add         %[dp], %[dp], %[ds]               \n"
          "addi        %[cnt], %[cnt], -4                \n"
          "bgez        %[cnt], 4b                        \n"
          "5:                                            \n"
          "addi        %[cnt], %[cnt], 4                 \n"
          "beqz        %[cnt], 6f                        \n"
          "55:                                           \n"
          "vsetvli     zero, %[bh], e32, m1, ta, ma      \n"
          "vlse32.v    v0, (%[tp]), %[ts]                \n"
          "addi        %[tp], %[tp], 4                   \n"
          "vsetvli     zero, %[bh3], e8, m1, ta, ma      \n"
          "vrgather.vv v4, v0, v29                       \n"
          "vse8.v      v4, (%[dp])                       \n"
          "add         %[dp], %[dp], %[ds]               \n"
          "addi        %[cnt], %[cnt], -1                \n"
          "bnez        %[cnt], 55b                       \n"
          "6:                                            \n"
          : [sp] "+r"(sp),              // %[sp]
            [dp] "+r"(dp),              // %[dp]
            [tp] "=&r"(tp),             // %[tp]
            [cnt] "=&r"(cnt)            // %[cnt]
          : [tbase] "r"(tile),          // %[tbase]
            [ss] "r"(s_stride),         // %[ss]
            [ds] "r"(d_stride),         // %[ds]
            [ts] "r"(t_stride),         // %[ts]
            [kexp] "r"(kRvvRGBExpand),  // %[kexp]
            [kpack] "r"(kRvvRGBPack),   // %[kpack]
            [bh] "r"(bh),               // %[bh]
            [bh3] "r"(bh3),             // %[bh3]
            [bw] "r"(bw),               // %[bw]
            [bw3] "r"(bw3),             // %[bw3]
            [bw4] "r"(bw4),             // %[bw4]
            [tb3] "r"(tile_b3),         // %[tb3]
            [tb4] "r"(tile_b4)          // %[tb4]
          : RVV_VL_CLOBBER "vtype", "memory", "v0", "v1", "v2", "v3", "v4",
            "v5", "v6", "v7", "v28", "v29");
    }
  }
#endif  // LIBYUV_USE_VLSEG
}
#endif  // HAS_TRANSPOSERGBWXH_RVV

#ifdef __cplusplus
}  // extern "C"
}  // namespace libyuv
#endif

#endif  // !defined(LIBYUV_DISABLE_RVV) && defined(__riscv_vector)
