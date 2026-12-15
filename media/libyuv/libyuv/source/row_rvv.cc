/*
 *  Copyright 2023 The LibYuv Project Authors. All rights reserved.
 *
 *  Use of this source code is governed by a BSD-style license
 *  that can be found in the LICENSE file in the root of the source
 *  tree. An additional intellectual property rights grant can be found
 *  in the file PATENTS. All contributing project authors may
 *  be found in the AUTHORS file in the root of the source tree.
 */

/*
 * Copyright (c) 2023 SiFive, Inc. All rights reserved.
 *
 * Contributed by Darren Hsieh <darren.hsieh@sifive.com>
 * Contributed by Bruce Lai <bruce.lai@sifive.com>
 */

#include "libyuv/compare_row.h"
#include "libyuv/row.h"
#include "libyuv/video_common.h"

// Note: every register written by an inline asm block (vector, general
// purpose, mask/predicate, "cc" for flags and "memory" for stores) must be
// listed in its clobber list, even when the ABI treats it as caller-saved.
// With LTO/LTCG the compiler may keep values live in any register across the
// asm statement, and other OS ABIs (e.g. Windows) differ in which registers
// are callee-saved. List "memory" first, then "cc", then registers.

// Enable LIBYUV_USE_VLSEG for CPUs that prefer vlseg/vsseg over unit-stride
// loads/stores.
// SiFive X280 is slow with vlseg and vsseg instructions (about one byte per
// cycle), and with vrgather.vv (one element per cycle) unless LMUL is 1/2 or
// less. Reductions and vector to scalar moves are slow, so keep them out of
// loops.

// This module is for RVV (RISC-V Vector extension)
#if !defined(LIBYUV_DISABLE_RVV) && defined(__riscv_vector)
#include <assert.h>

// vsetvli/vsetivli write the vl and vtype CSRs. Only "vl" is declared, and
// only for GCC; clang historically rejected it. The "vtype" register is
// intentionally not declared, and whether it should be is unresolved.
// TODO(fbarchard): consider adding "vtype" (and "vl" for clang) to the
// clobber list once confirmed with compiler maintainers.
#ifndef RVV_VL_CLOBBER
#ifdef __clang__
#define RVV_VL_CLOBBER
#else
#define RVV_VL_CLOBBER "vl",
#endif
#endif

#ifdef __cplusplus
namespace libyuv {
extern "C" {
#endif

// Fill YUV -> RGB conversion constants into registers
// NOTE: To match behavior on other platforms, vxrm (fixed-point rounding mode
// register) is set to round-to-nearest-up mode(0).
#define YUVTORGB_SETUP                   \
  "csrwi       vxrm, 0               \n" \
  "lbu         %[ub], 0(%[yuvconst]) \n" \
  "lbu         %[vr], 1(%[yuvconst]) \n" \
  "lbu         %[ug], 2(%[yuvconst]) \n" \
  "lbu         %[vg], 3(%[yuvconst]) \n" \
  "lhu         %[yg], 16(%[yuvconst])\n" \
  "lh          %[bb], 18(%[yuvconst])\n" \
  "lh          %[bg], 20(%[yuvconst])\n" \
  "lh          %[br], 22(%[yuvconst])\n" \
  "addi        %[bb], %[bb], 32      \n" \
  "addi        %[bg], %[bg], -32     \n" \
  "addi        %[br], %[br], 32      \n" \
  "li          %[k0101], 0x0101      \n"

// Fill YUV -> AR30 conversion constants into registers
#define YUVTORGB_SETUP_AR30              \
  "csrwi       vxrm, 0               \n" \
  "lbu         %[ub], 0(%[yuvconst]) \n" \
  "lbu         %[vr], 1(%[yuvconst]) \n" \
  "lbu         %[ug], 2(%[yuvconst]) \n" \
  "lbu         %[vg], 3(%[yuvconst]) \n" \
  "lhu         %[yg], 16(%[yuvconst])\n" \
  "lh          %[bb], 18(%[yuvconst])\n" \
  "lh          %[bg], 20(%[yuvconst])\n" \
  "lh          %[br], 22(%[yuvconst])\n" \
  "addi        %[bb], %[bb], 24      \n" \
  "addi        %[bg], %[bg], -24     \n" \
  "addi        %[br], %[br], 24      \n" \
  "li          %[k0101], 0x0101      \n"

// Fill 10, 12 and 16 bit YUV -> RGB conversion constants into registers
#define YUVTORGB_SETUP_16                \
  "lbu         %[ub], 0(%[yuvconst]) \n" \
  "lbu         %[vr], 1(%[yuvconst]) \n" \
  "lbu         %[ug], 2(%[yuvconst]) \n" \
  "lbu         %[vg], 3(%[yuvconst]) \n" \
  "lhu         %[yg], 16(%[yuvconst])\n" \
  "lh          %[bb], 18(%[yuvconst])\n" \
  "lh          %[bg], 20(%[yuvconst])\n" \
  "lh          %[br], 22(%[yuvconst])\n"

// Read [2*VLEN/8] Y, [VLEN/8] U and [VLEN/8] V from 422
// Every strip but the last must hold whole chroma pairs, so the luma count is
// taken from the chroma count instead of from a second vsetvli: when
// AVL < 2 * VLMAX, vsetvli may return any vl >= ceil(AVL / 2), which can be
// odd, and two vsetvli calls need not agree.
#define READYUV422                               \
  "addi        %[vl], %[w], 1                \n" \
  "srli        %[vl], %[vl], 1               \n" \
  "vsetvli     %[vl], %[vl], e8, m1, ta, ma  \n" \
  "vle8.v      v0, (%[src_u])                \n" \
  "vle8.v      v1, (%[src_v])                \n" \
  "vwcvtu.x.x.v v2, v0                       \n" \
  "vwcvtu.x.x.v v4, v1                       \n" \
  "vsetvli     zero, zero, e16, m2, ta, ma   \n" \
  "vmul.vx     v2, v2, %[k0101]              \n" \
  "vmul.vx     v4, v4, %[k0101]              \n" \
  "slli        %[vl], %[vl], 1               \n" \
  "bltu        %[vl], %[w], 3f               \n" \
  "mv          %[vl], %[w]                   \n" \
  "3:                                        \n" \
  "vsetvli     zero, %[vl], e8, m2, ta, ma   \n" \
  "vle8.v      v0, (%[src_y])                \n" \
  "vwcvtu.x.x.v v8, v0                       \n"

// Read [2*VLEN/8] Y, [2*VLEN/8] U, and [2*VLEN/8] V from 444
#define READYUV444                               \
  "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n" \
  "vle8.v      v0, (%[src_y])                \n" \
  "vle8.v      v2, (%[src_u])                \n" \
  "vle8.v      v4, (%[src_v])                \n" \
  "vwcvtu.x.x.v v8, v0                       \n"

// Read [2*VLEN/8] Y from src_y; Read [VLEN/8] U and [VLEN/8] V from src_uv
#define READNV12                                 \
  "addi        %[vl], %[w], 1                \n" \
  "srli        %[vl], %[vl], 1               \n" \
  "vsetvli     %[vl], %[vl], e8, m1, ta, ma  \n" \
  "vlseg2e8.v  v0, (%[src_uv])               \n" \
  "vwcvtu.x.x.v v2, v0                       \n" \
  "vwcvtu.x.x.v v4, v1                       \n" \
  "vsetvli     zero, zero, e16, m2, ta, ma   \n" \
  "vmul.vx     v2, v2, %[k0101]              \n" \
  "vmul.vx     v4, v4, %[k0101]              \n" \
  "slli        %[vl], %[vl], 1               \n" \
  "bltu        %[vl], %[w], 3f               \n" \
  "mv          %[vl], %[w]                   \n" \
  "3:                                        \n" \
  "vsetvli     zero, %[vl], e8, m2, ta, ma   \n" \
  "vle8.v      v0, (%[src_y])                \n" \
  "vwcvtu.x.x.v v8, v0                       \n"

// Read 2*[VLEN/8] Y from src_y; Read [VLEN/8] U and [VLEN/8] V from src_vu
#define READNV21                                 \
  "addi        %[vl], %[w], 1                \n" \
  "srli        %[vl], %[vl], 1               \n" \
  "vsetvli     %[vl], %[vl], e8, m1, ta, ma  \n" \
  "vlseg2e8.v  v0, (%[src_vu])               \n" \
  "vwcvtu.x.x.v v4, v0                       \n" \
  "vwcvtu.x.x.v v2, v1                       \n" \
  "vsetvli     zero, zero, e16, m2, ta, ma   \n" \
  "vmul.vx     v2, v2, %[k0101]              \n" \
  "vmul.vx     v4, v4, %[k0101]              \n" \
  "slli        %[vl], %[vl], 1               \n" \
  "bltu        %[vl], %[w], 3f               \n" \
  "mv          %[vl], %[w]                   \n" \
  "3:                                        \n" \
  "vsetvli     zero, %[vl], e8, m2, ta, ma   \n" \
  "vle8.v      v0, (%[src_y])                \n" \
  "vwcvtu.x.x.v v8, v0                       \n"

// Read [2*VLEN/8] Y, [VLEN/8] U and [VLEN/8] V of 10 or 12 bits from 422.
// The shifts are immediate operands: for 10 bit, 6, 4 and 2; for 12 bit, 4, 8
// and 4.
//   y16 = (y << yshl) | (y >> yshr)
//   u8 = clamp255(u >> uvshr)
// Replicate U and V to 2 pixels each: u | u << 8 is (u + u) + u * 255.
// %[kff] must hold -1.
#define READYUV16_422                            \
  "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n" \
  "bgeu        %[vl], %[w], 3f               \n" \
  "andi        %[vl], %[vl], -2              \n" \
  "vsetvli     zero, %[vl], e16, m4, ta, ma  \n" \
  "3:                                        \n" \
  "vle16.v     v12, (%[src_y])               \n" \
  "vsll.vi     v8, v12, %[yshl]              \n" \
  "vsrl.vi     v12, v12, %[yshr]             \n" \
  "vor.vv      v8, v8, v12                   \n" \
  "addi        %[t], %[vl], 1                \n" \
  "srli        %[t], %[t], 1                 \n" \
  "vsetvli     zero, %[t], e16, m2, ta, ma   \n" \
  "vle16.v     v12, (%[src_u])               \n" \
  "vle16.v     v14, (%[src_v])               \n" \
  "vsetvli     zero, zero, e8, m1, ta, ma    \n" \
  "vnclipu.wi  v0, v12, %[uvshr]             \n" \
  "vnclipu.wi  v1, v14, %[uvshr]             \n" \
  "vwaddu.vv   v2, v0, v0                    \n" \
  "vwmaccu.vx  v2, %[kff], v0                \n" \
  "vwaddu.vv   v4, v1, v1                    \n" \
  "vwmaccu.vx  v4, %[kff], v1                \n" \
  "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"

// Read [2*VLEN/8] Y, [2*VLEN/8] U and [2*VLEN/8] V of 10 bits from 444
#define READYUV16_444                            \
  "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n" \
  "vle16.v     v12, (%[src_y])               \n" \
  "vsll.vi     v8, v12, %[yshl]              \n" \
  "vsrl.vi     v12, v12, %[yshr]             \n" \
  "vor.vv      v8, v8, v12                   \n" \
  "vle16.v     v12, (%[src_u])               \n" \
  "vle16.v     v16, (%[src_v])               \n" \
  "vsetvli     zero, zero, e8, m2, ta, ma    \n" \
  "vnclipu.wi  v2, v12, %[uvshr]             \n" \
  "vnclipu.wi  v4, v16, %[uvshr]             \n"

// Read [2*VLEN/8] Y from src_y; Read [VLEN/8] U and [VLEN/8] V from src_uv.
// P210 has 16 bit samples with the valid bits in the upper bits, so use the
// upper byte of each.  SiFive X280 is slow with vlseg2e16, so narrow UV to
// bytes, then split U and V with 2 more narrowing shifts.
#define READP210                                 \
  "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n" \
  "bgeu        %[vl], %[w], 3f               \n" \
  "andi        %[vl], %[vl], -2              \n" \
  "vsetvli     zero, %[vl], e16, m4, ta, ma  \n" \
  "3:                                        \n" \
  "vle16.v     v8, (%[src_y])                \n" \
  "addi        %[t], %[vl], 1                \n" \
  "andi        %[t], %[t], -2                \n" \
  "vsetvli     zero, %[t], e16, m4, ta, ma   \n" \
  "vle16.v     v12, (%[src_uv])              \n" \
  "vsetvli     zero, zero, e8, m2, ta, ma    \n" \
  "vnsrl.wi    v16, v12, 8                   \n" \
  "srli        %[t], %[t], 1                 \n" \
  "vsetvli     zero, %[t], e8, m1, ta, ma    \n" \
  "vnsrl.wi    v0, v16, 0                    \n" \
  "vnsrl.wi    v1, v16, 8                    \n" \
  "vwaddu.vv   v2, v0, v0                    \n" \
  "vwmaccu.vx  v2, %[kff], v0                \n" \
  "vwaddu.vv   v4, v1, v1                    \n" \
  "vwmaccu.vx  v4, %[kff], v1                \n" \
  "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"

// Read [2*VLEN/8] Y from src_y; Read [2*VLEN/8] U and V from src_uv
#define READP410                                 \
  "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n" \
  "vle16.v     v8, (%[src_y])                \n" \
  "slli        %[t], %[vl], 1                \n" \
  "vsetvli     zero, %[t], e16, m8, ta, ma   \n" \
  "vle16.v     v24, (%[src_uv])              \n" \
  "vsetvli     zero, zero, e8, m4, ta, ma    \n" \
  "vnsrl.wi    v16, v24, 8                   \n" \
  "vsetvli     zero, %[vl], e8, m2, ta, ma   \n" \
  "vnsrl.wi    v2, v16, 0                    \n" \
  "vnsrl.wi    v4, v16, 8                    \n"

// Convert from YUV to fixed point RGB.
// YUVTORGB takes 8 bit Y and YUVTORGB16 takes 16 bit Y, both in v8 (e16).
#define YUVTORGB_UV                              \
  "vwmulu.vx   v12, v2, %[ug]                \n" \
  "vwmaccu.vx  v12, %[vg], v4                \n" \
  "vwmulu.vx   v0, v2, %[ub]                 \n" \
  "vsetvli     zero, zero, e16, m4, ta, ma   \n"

#define YUVTORGB_Y8 "vmul.vx     v8, v8, %[k0101]              \n"

#define YUVTORGB_Y16                             \
  "vmulhu.vx   v8, v8, %[yg]                 \n" \
  "vadd.vx     v16, v8, %[bg]                \n" \
  "vadd.vv     v0, v8, v0                    \n" \
  "vsetvli     zero, zero, e8, m2, ta, ma    \n" \
  "vwmaccu.vx  v8, %[vr], v4                 \n" \
  "vsetvli     zero, zero, e16, m4, ta, ma   \n" \
  "vssubu.vv   v12, v16, v12                 \n" \
  "vssubu.vx   v0, v0, %[bb]                 \n" \
  "vssubu.vx   v8, v8, %[br]                 \n"

#define YUVTORGB YUVTORGB_UV YUVTORGB_Y8 YUVTORGB_Y16
#define YUVTORGB16 YUVTORGB_UV YUVTORGB_Y16

// Convert from fixed point RGB To 8 bit RGB
#define RGBTORGB8                                \
  "vsetvli     zero, zero, e8, m2, ta, ma    \n" \
  "vnclipu.wi  v26, v12, 6                   \n" \
  "vnclipu.wi  v24, v0, 6                    \n" \
  "vnclipu.wi  v28, v8, 6                    \n"

#define YUVTORGB_REGS                                                         \
  "v0", "v1", "v2", "v3", "v4", "v5", "v8", "v9", "v10", "v11", "v12", "v13", \
      "v14", "v15", "v16", "v17", "v18", "v19", "v24", "v25", "v26", "v27",   \
      "v28", "v29"

// Store B, G, R, A in v24, v26, v28, v30 (LMUL m2) as ARGB.
// SiFive X280 runs vsseg4e8 at about one byte per cycle, so interleave with
// widening arithmetic into v8 (e32, m8) and store that with vse8:
// lo | hi << 8 is (lo + hi) + hi * 255, at 8 bits then at 16 bits.
// %[kff] must hold -1.
#if defined(LIBYUV_USE_VLSEG)
#define STOREARGB "vsseg4e8.v  v24, (%[dst_argb])            \n"
#else
#define ZIPARGB                                  \
  "vwaddu.vv   v0, v24, v26                  \n" \
  "vwmaccu.vx  v0, %[kff], v26               \n" \
  "vwaddu.vv   v4, v28, v30                  \n" \
  "vwmaccu.vx  v4, %[kff], v30               \n" \
  "vsetvli     zero, zero, e16, m4, ta, ma   \n" \
  "vwaddu.vv   v8, v0, v4                    \n" \
  "vwmaccu.vx  v8, %[kff], v4                \n"
#define STOREARGB                                \
  ZIPARGB                                        \
  "slli        %[vl], %[vl], 2               \n" \
  "vsetvli     zero, %[vl], e8, m8, ta, ma   \n" \
  "vse8.v      v8, (%[dst_argb])             \n" \
  "srli        %[vl], %[vl], 2               \n"
#endif

// Convert from fixed point RGB to ARGB.
#define RGBTOARGB8 RGBTORGB8 STOREARGB

#define ZIPARGB_REGS                                                        \
  "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8", "v9", "v10", "v11", \
      "v12", "v13", "v14", "v15"

// Store B, G, R in v0, v12, v8 (16 bit fixed point, LMUL m4) as AR30:
//   b | g << 10 | r << 20 | 0xc0000000 with b, g and r clamped to 10 bits.
// min(x, 0x3fff) >> 4 clamps to 10 bits.  For R a saturating add of 0xc000
// clamps and sets the 2 alpha bits, leaving the upper 16 bits of the pixel
// once the low 4 bits are cleared.  The pixel is (b + hi) + hi * 0xffff +
// g * 1024, which is all widening arithmetic into v24 (e32, m8) and is stored
// with vse8 as dst_ar30 may be unaligned.
// %[kff] must hold -1, %[k3fff] 0x3fff, %[kc000] 0xc000 and %[k1024] 1024.
#define STOREAR30                                \
  "vminu.vx    v0, v0, %[k3fff]              \n" \
  "vminu.vx    v12, v12, %[k3fff]            \n" \
  "vsaddu.vx   v8, v8, %[kc000]              \n" \
  "vsrl.vi     v0, v0, 4                     \n" \
  "vsrl.vi     v12, v12, 4                   \n" \
  "vand.vi     v8, v8, -16                   \n" \
  "vwaddu.vv   v24, v0, v8                   \n" \
  "vwmaccu.vx  v24, %[kff], v8               \n" \
  "vwmaccu.vx  v24, %[k1024], v12            \n" \
  "slli        %[t], %[vl], 2                \n" \
  "vsetvli     zero, %[t], e8, m8, ta, ma    \n" \
  "vse8.v      v24, (%[dst_ar30])            \n" \
  "add         %[dst_ar30], %[dst_ar30], %[t]\n"

#define YUVTOAR30_REGS                                                        \
  "v0", "v1", "v2", "v3", "v4", "v5", "v8", "v9", "v10", "v11", "v12", "v13", \
      "v14", "v15", "v16", "v17", "v18", "v19", "v24", "v25", "v26", "v27",   \
      "v28", "v29", "v30", "v31"

#if !defined(LIBYUV_USE_VLSEG)
// Convert between 3 and 4 byte pixels, shuffling the bytes of each pixel:
//   dst[j] = src[(shuffler >> (j * 8)) & 255] | ((alpha >> (j * 8)) & 255)
// for byte j of each pixel. alpha must be 0 unless dst_bpp is 4.
// SiFive X280 runs vrgather.vv in a single cycle when LMUL is 1/2 or less, so
// gather VLEN / 16 bytes at a time, 4 gathers per loop so they overlap.
static void ShuffleRow_RVV(const uint8_t* src,
                           uint8_t* dst,
                           int width,
                           size_t src_bpp,
                           size_t dst_bpp,
                           uint32_t shuffler,
                           uint32_t alpha) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width;
  size_t t, n, n4, src_n, dst_n;
  asm volatile(
      // v1 = index of each dst byte in src, v2 = alpha.
      "vsetvli     %[t], zero, e32, m1, ta, ma   \n"
      "vmv.v.x     v3, %[shuffler]               \n"
      "vmv.v.x     v2, %[alpha]                  \n"
      "vsetvli     %[t], zero, e8, mf2, ta, ma   \n"
      "vid.v       v4                            \n"
      "vmulhu.vx   v5, v4, %[recip]              \n"
      "vsrl.vi     v5, v5, 1                     \n"  // v5 = pixel
      "vnmsac.vx   v4, %[dst_bpp], v5            \n"  // v4 = byte of pixel
      "vrgather.vv v1, v3, v4                    \n"
      "vmacc.vx    v1, %[src_bpp], v5            \n"
      // n = pixels per gather. 8 bit indices limit a gather to 256 bytes.
      "li          %[n], 192                     \n"
      "bgeu        %[n], %[t], 1f                \n"
      "mv          %[t], %[n]                    \n"
      "1:                                        \n"
      "divu        %[n], %[t], %[max_bpp]        \n"
      "mul         %[src_n], %[n], %[src_bpp]    \n"
      "mul         %[dst_n], %[n], %[dst_bpp]    \n"
      "slli        %[n4], %[n], 2                \n"
      "bltu        %[w], %[n4], 3f               \n"

      "2:                                        \n"
      "vsetvli     zero, %[src_n], e8, mf2, ta, ma\n"
      "vle8.v      v8, (%[src])                  \n"
      "add         %[src], %[src], %[src_n]      \n"
      "vle8.v      v9, (%[src])                  \n"
      "add         %[src], %[src], %[src_n]      \n"
      "vle8.v      v10, (%[src])                 \n"
      "add         %[src], %[src], %[src_n]      \n"
      "vle8.v      v11, (%[src])                 \n"
      "add         %[src], %[src], %[src_n]      \n"
      "vsetvli     zero, %[dst_n], e8, mf2, ta, ma\n"
      "vrgather.vv v12, v8, v1                   \n"
      "vrgather.vv v13, v9, v1                   \n"
      "vrgather.vv v14, v10, v1                  \n"
      "vrgather.vv v15, v11, v1                  \n"
      "vor.vv      v12, v12, v2                  \n"
      "vor.vv      v13, v13, v2                  \n"
      "vor.vv      v14, v14, v2                  \n"
      "vor.vv      v15, v15, v2                  \n"
      "vse8.v      v12, (%[dst])                 \n"
      "add         %[dst], %[dst], %[dst_n]      \n"
      "vse8.v      v13, (%[dst])                 \n"
      "add         %[dst], %[dst], %[dst_n]      \n"
      "vse8.v      v14, (%[dst])                 \n"
      "add         %[dst], %[dst], %[dst_n]      \n"
      "vse8.v      v15, (%[dst])                 \n"
      "add         %[dst], %[dst], %[dst_n]      \n"
      "sub         %[w], %[w], %[n4]             \n"
      "bgeu        %[w], %[n4], 2b               \n"

      "3:                                        \n"
      "beqz        %[w], 6f                      \n"
      "4:                                        \n"
      "bgeu        %[w], %[n], 5f                \n"
      "mv          %[n], %[w]                    \n"
      "mul         %[src_n], %[n], %[src_bpp]    \n"
      "mul         %[dst_n], %[n], %[dst_bpp]    \n"
      "5:                                        \n"
      "vsetvli     zero, %[src_n], e8, mf2, ta, ma\n"
      "vle8.v      v8, (%[src])                  \n"
      "add         %[src], %[src], %[src_n]      \n"
      "vsetvli     zero, %[dst_n], e8, mf2, ta, ma\n"
      "vrgather.vv v12, v8, v1                   \n"
      "vor.vv      v12, v12, v2                  \n"
      "vse8.v      v12, (%[dst])                 \n"
      "add         %[dst], %[dst], %[dst_n]      \n"
      "sub         %[w], %[w], %[n]              \n"
      "bnez        %[w], 4b                      \n"
      "6:                                        \n"
      : [src] "+r"(src),                                       // %[src]
        [dst] "+r"(dst),                                       // %[dst]
        [w] "+r"(w),                                           // %[w]
        [t] "=&r"(t),                                          // %[t]
        [n] "=&r"(n),                                          // %[n]
        [n4] "=&r"(n4),                                        // %[n4]
        [src_n] "=&r"(src_n),                                  // %[src_n]
        [dst_n] "=&r"(dst_n)                                   // %[dst_n]
      : [src_bpp] "r"(src_bpp),                                // %[src_bpp]
        [dst_bpp] "r"(dst_bpp),                                // %[dst_bpp]
        [max_bpp] "r"(src_bpp > dst_bpp ? src_bpp : dst_bpp),  // %[max_bpp]
        [recip] "r"(dst_bpp == 3 ? 171 : 128),                 // %[recip]
        [shuffler] "r"(shuffler),                              // %[shuffler]
        [alpha] "r"(alpha)                                     // %[alpha]
      : "memory", RVV_VL_CLOBBER "vtype", "v1", "v2", "v3", "v4", "v5", "v8",
        "v9", "v10", "v11", "v12", "v13", "v14", "v15");
}

// Convert YUV to RGB24 a 1 KiB L1-resident tile (256 px) at a time: SiFive
// X280 is slow with vsseg3e8 and m1 vslidedown, so convert to ARGB at e8,m2
// into a 1 KiB tile, then pack to RGB24 with 4x-unrolled e8,mf2 ShuffleRow_RVV.
#define RVV_MAXTWIDTH 256
#endif  // !defined(LIBYUV_USE_VLSEG)

#ifdef HAS_ARGBTOAR64ROW_RVV
void ARGBToAR64Row_RVV(const uint8_t* src_argb, uint16_t* dst_ar64, int width) {
  int vl;
  asm volatile(
      "slli        %[w], %[w], 2                 \n"

      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vle8.v      v16, (%[src_argb])            \n"
      "vwcvtu.x.x.v v8, v16                      \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vmul.vx     v8, v8, %[k0101]              \n"
      "vse16.v     v8, (%[dst_ar64])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_argb], %[src_argb], %[vl]\n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_ar64], %[dst_ar64], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_ar64] "+r"(dst_ar64),  // %[dst_ar64]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl)              // %[vl]
      : [k0101] "r"(0x0101)
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v16", "v17");
}
#endif

#ifdef HAS_ARGBTOAB64ROW_RVV
void ARGBToAB64Row_RVV(const uint8_t* src_argb, uint16_t* dst_ab64, int width) {
  int vl;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m1, ta, ma   \n"
      "vlseg4e8.v  v4, (%[src_argb])             \n"
      "vwcvtu.x.x.v v12, v4                      \n"
      "vwcvtu.x.x.v v10, v5                      \n"
      "vwcvtu.x.x.v v8, v6                       \n"
      "vwcvtu.x.x.v v14, v7                      \n"
      "vsetvli     zero, zero, e16, m2, ta, ma   \n"
      "vmul.vx     v8, v8, %[k0101]              \n"
      "vmul.vx     v10, v10, %[k0101]            \n"
      "vmul.vx     v12, v12, %[k0101]            \n"
      "vmul.vx     v14, v14, %[k0101]            \n"
      "vsseg4e16.v v8, (%[dst_ab64])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[src_argb], %[src_argb], %[vl]\n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_ab64], %[dst_ab64], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_ab64] "+r"(dst_ab64),  // %[dst_ab64]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl)              // %[vl]
      : [k0101] "r"(0x0101)
      : RVV_VL_CLOBBER "memory", "v4", "v5", "v6", "v7", "v8", "v9", "v10",
        "v11", "v12", "v13", "v14", "v15");
}
#endif

#ifdef HAS_AR64TOARGBROW_RVV
void AR64ToARGBRow_RVV(const uint16_t* src_ar64, uint8_t* dst_argb, int width) {
  int vl;
  asm volatile(
      "slli        %[w], %[w], 2                 \n"

      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vle16.v     v8, (%[src_ar64])             \n"
      "vnsrl.wi    v16, v8, 8                    \n"
      "vse8.v      v16, (%[dst_argb])            \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_ar64], %[src_ar64], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_ar64] "+r"(src_ar64),  // %[src_ar64]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl)              // %[vl]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v16", "v17");
}
#endif

#ifdef HAS_AB64TOARGBROW_RVV
void AB64ToARGBRow_RVV(const uint16_t* src_ab64, uint8_t* dst_argb, int width) {
  if (width <= 0) {
    return;
  }
#if defined(LIBYUV_USE_VLSEG)
  size_t vl;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m1, ta, ma   \n"
      "vlseg4e16.v v8, (%[src_ab64])             \n"
      "vnsrl.wi    v4, v12, 8                    \n"
      "vnsrl.wi    v5, v10, 8                    \n"
      "vnsrl.wi    v6, v8, 8                     \n"
      "vnsrl.wi    v7, v14, 8                    \n"
      "vsseg4e8.v  v4, (%[dst_argb])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_ab64], %[src_ab64], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_ab64] "+r"(src_ab64),  // %[src_ab64]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl)              // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "v4", "v5", "v6", "v7", "v8", "v9", "v10",
        "v11", "v12", "v13", "v14", "v15");
#else
  size_t w = (size_t)width * 4;  // output bytes
  size_t n, n2, vl;
  asm volatile(
      // Build e8,mf2 R/B swap index: [2, 1, 0, 3, 6, 5, 4, 7, ...].
      "vsetvli     %[n], zero, e8, mf2, ta, ma   \n"
      "li          %[vl], 256                    \n"
      "bgeu        %[vl], %[n], 0f               \n"
      "mv          %[n], %[vl]                   \n"
      "0:                                        \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "vid.v       v1                            \n"
      "vand.vi     v2, v1, 1                     \n"
      "vadd.vi     v2, v2, -1                    \n"
      "vand.vi     v2, v2, 2                     \n"
      "vxor.vv     v1, v1, v2                    \n"
      "slli        %[n2], %[n], 1                \n"
      "bltu        %[w], %[n2], 2f               \n"
      "1:                                        \n"
      "vle16.v     v8, (%[src_ab64])             \n"
      "add         %[src_ab64], %[src_ab64], %[n2]\n"
      "vle16.v     v10, (%[src_ab64])            \n"
      "add         %[src_ab64], %[src_ab64], %[n2]\n"
      "vnsrl.wi    v4, v8, 8                     \n"
      "vnsrl.wi    v5, v10, 8                    \n"
      "vrgather.vv v6, v4, v1                    \n"
      "vrgather.vv v7, v5, v1                    \n"
      "vse8.v      v6, (%[dst_argb])             \n"
      "add         %[dst_argb], %[dst_argb], %[n]\n"
      "vse8.v      v7, (%[dst_argb])             \n"
      "add         %[dst_argb], %[dst_argb], %[n]\n"
      "sub         %[w], %[w], %[n2]             \n"
      "bgeu        %[w], %[n2], 1b               \n"
      "2:                                        \n"
      "beqz        %[w], 4f                      \n"
      "3:                                        \n"
      "mv          %[vl], %[w]                   \n"  // min(w, n): whole pixels,
      "bleu        %[vl], %[n], 5f               \n"  // within the index table
      "mv          %[vl], %[n]                   \n"
      "5:                                        \n"
      "vsetvli     zero, %[vl], e8, mf2, ta, ma  \n"
      "vle16.v     v8, (%[src_ab64])             \n"
      "vnsrl.wi    v4, v8, 8                     \n"
      "vrgather.vv v6, v4, v1                    \n"
      "vse8.v      v6, (%[dst_argb])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_ab64], %[src_ab64], %[vl]\n"
      "bnez        %[w], 3b                      \n"
      "4:                                        \n"
      : [src_ab64] "+r"(src_ab64),  // %[src_ab64]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(w),                // %[w]
        [n] "=&r"(n),               // %[n]
        [n2] "=&r"(n2),             // %[n2]
        [vl] "=&r"(vl)              // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "v1", "v2", "v4", "v5", "v6", "v7", "v8",
        "v10");
#endif
}
#endif

#ifdef HAS_RAWTOARGBROW_RVV
void RAWToARGBRow_RVV(const uint8_t* src_raw, uint8_t* dst_argb, int width) {
#if defined(LIBYUV_USE_VLSEG)
  size_t vl, tmp;
  asm volatile(
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vmv.v.i     v14, -1                       \n"

      "1:          \n"
      "vlseg3e8.v  v16, (%[src_raw])             \n"
      "vmv2r.v     v8, v20                       \n"
      "vmv2r.v     v10, v18                      \n"
      "vmv2r.v     v12, v16                      \n"
      "vsseg4e8.v  v8, (%[dst_argb])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[tmp], %[vl], 1              \n"
      "add         %[src_raw], %[src_raw], %[vl] \n"
      "add         %[src_raw], %[src_raw], %[tmp]\n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "bgtz        %[w], 1b                      \n"
      : [src_raw] "+r"(src_raw),    // %[src_raw]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [tmp] "=&r"(tmp)            // %[tmp]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21");
#else
  ShuffleRow_RVV(src_raw, dst_argb, width, 3, 4, 0x00000102, 0xff000000);
#endif
}
#endif

#ifdef HAS_RAWTORGBAROW_RVV
void RAWToRGBARow_RVV(const uint8_t* src_raw, uint8_t* dst_rgba, int width) {
#if defined(LIBYUV_USE_VLSEG)
  size_t vl, tmp;
  asm volatile(
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vmv.v.i     v8, -1                        \n"

      "1:          \n"
      "vlseg3e8.v  v16, (%[src_raw])             \n"
      "vmv2r.v     v10, v20                      \n"
      "vmv2r.v     v12, v18                      \n"
      "vmv2r.v     v14, v16                      \n"
      "vsseg4e8.v  v8, (%[dst_rgba])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[tmp], %[vl], 1              \n"
      "add         %[src_raw], %[src_raw], %[vl] \n"
      "add         %[src_raw], %[src_raw], %[tmp]\n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_rgba], %[dst_rgba], %[vl]\n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "bgtz        %[w], 1b                      \n"
      : [src_raw] "+r"(src_raw),    // %[src_raw]
        [dst_rgba] "+r"(dst_rgba),  // %[dst_rgba]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [tmp] "=&r"(tmp)            // %[tmp]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21");
#else
  ShuffleRow_RVV(src_raw, dst_rgba, width, 3, 4, 0x00010200, 0x000000ff);
#endif
}
#endif

#ifdef HAS_RAWTORGB24ROW_RVV
void RAWToRGB24Row_RVV(const uint8_t* src_raw, uint8_t* dst_rgb24, int width) {
#if defined(LIBYUV_USE_VLSEG)
  size_t vl, tmp;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg3e8.v  v16, (%[src_raw])             \n"
      "vmv2r.v     v8, v20                       \n"
      "vmv2r.v     v10, v18                      \n"
      "vmv2r.v     v12, v16                      \n"
      "vsseg3e8.v  v8, (%[dst_rgb24])            \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[tmp], %[vl], 1              \n"
      "add         %[tmp], %[tmp], %[vl]         \n"
      "add         %[src_raw], %[src_raw], %[tmp]\n"
      "add         %[dst_rgb24], %[dst_rgb24], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_raw] "+r"(src_raw),      // %[src_raw]
        [dst_rgb24] "+r"(dst_rgb24),  // %[dst_rgb24]
        [w] "+r"(width),              // %[w]
        [vl] "=&r"(vl),               // %[vl]
        [tmp] "=&r"(tmp)              // %[tmp]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v16",
        "v17", "v18", "v19", "v20", "v21");
#else
  ShuffleRow_RVV(src_raw, dst_rgb24, width, 3, 3, 0x00000102, 0);
#endif
}
#endif

#ifdef HAS_ARGBTORAWROW_RVV
void ARGBToRAWRow_RVV(const uint8_t* src_argb, uint8_t* dst_raw, int width) {
#if defined(LIBYUV_USE_VLSEG)
  size_t vl, tmp;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v8, (%[src_argb])             \n"
      "vmv2r.v     v16, v12                      \n"
      "vmv2r.v     v18, v10                      \n"
      "vmv2r.v     v20, v8                       \n"
      "vsseg3e8.v  v16, (%[dst_raw])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[tmp], %[vl], 2              \n"
      "add         %[src_argb], %[src_argb], %[tmp]\n"
      "slli        %[tmp], %[vl], 1              \n"
      "add         %[dst_raw], %[dst_raw], %[vl] \n"
      "add         %[dst_raw], %[dst_raw], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_raw] "+r"(dst_raw),    // %[dst_raw]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [tmp] "=&r"(tmp)            // %[tmp]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21");
#else
  ShuffleRow_RVV(src_argb, dst_raw, width, 4, 3, 0x00000102, 0);
#endif
}
#endif

#ifdef HAS_ARGBTORGB24ROW_RVV
void ARGBToRGB24Row_RVV(const uint8_t* src_argb,
                        uint8_t* dst_rgb24,
                        int width) {
#if defined(LIBYUV_USE_VLSEG)
  size_t vl, tmp;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v8, (%[src_argb])             \n"
      "vsseg3e8.v  v8, (%[dst_rgb24])            \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[tmp], %[vl], 2              \n"
      "add         %[src_argb], %[src_argb], %[tmp]\n"
      "slli        %[tmp], %[vl], 1              \n"
      "add         %[dst_rgb24], %[dst_rgb24], %[vl]\n"
      "add         %[dst_rgb24], %[dst_rgb24], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),    // %[src_argb]
        [dst_rgb24] "+r"(dst_rgb24),  // %[dst_rgb24]
        [w] "+r"(width),              // %[w]
        [vl] "=&r"(vl),               // %[vl]
        [tmp] "=&r"(tmp)              // %[tmp]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
#else
  ShuffleRow_RVV(src_argb, dst_rgb24, width, 4, 3, 0x00020100, 0);
#endif
}
#endif

#ifdef HAS_RGB24TOARGBROW_RVV
void RGB24ToARGBRow_RVV(const uint8_t* src_rgb24,
                        uint8_t* dst_argb,
                        int width) {
#if defined(LIBYUV_USE_VLSEG)
  size_t vl, tmp;
  asm volatile(
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vmv.v.i     v14, -1                       \n"

      "1:          \n"
      "vlseg3e8.v  v8, (%[src_rgb24])            \n"
      "vsseg4e8.v  v8, (%[dst_argb])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[tmp], %[vl], 1              \n"
      "add         %[src_rgb24], %[src_rgb24], %[vl]\n"
      "add         %[src_rgb24], %[src_rgb24], %[tmp]\n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "bgtz        %[w], 1b                      \n"
      : [src_rgb24] "+r"(src_rgb24),  // %[src_rgb24]
        [dst_argb] "+r"(dst_argb),    // %[dst_argb]
        [w] "+r"(width),              // %[w]
        [vl] "=&r"(vl),               // %[vl]
        [tmp] "=&r"(tmp)              // %[tmp]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
#else
  ShuffleRow_RVV(src_rgb24, dst_argb, width, 3, 4, 0x00020100, 0xff000000);
#endif
}
#endif

#ifdef HAS_I444TOARGBROW_RVV
void I444ToARGBRow_RVV(const uint8_t* src_y,
                       const uint8_t* src_u,
                       const uint8_t* src_v,
                       uint8_t* dst_argb,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //
      "vsetvli     zero, %[w], e8, m2, ta, ma    \n"
      "vmv.v.i     v30, -1                       \n"

      "1:          \n"                                //
      READYUV444                                      //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB                                        //
      RGBTOARGB8                                      //
      "add         %[src_y], %[src_y], %[vl]     \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : RVV_VL_CLOBBER "memory", YUVTORGB_REGS, "v6", "v7", "v30", "v31");
}
#endif

#ifdef HAS_I444ALPHATOARGBROW_RVV
void I444AlphaToARGBRow_RVV(const uint8_t* src_y,
                            const uint8_t* src_u,
                            const uint8_t* src_v,
                            const uint8_t* src_a,
                            uint8_t* dst_argb,
                            const struct YuvConstants* yuvconstants,
                            int width) {
  size_t vl;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //

      "1:          \n"                                //
      READYUV444                                      //
      "vle8.v      v30, (%[src_a])               \n"  //
      YUVTORGB                                        //
      RGBTOARGB8                                      //
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_y], %[src_y], %[vl]     \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "add         %[src_a], %[src_a], %[vl]     \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [src_a] "+r"(src_a),           // %[src_a]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : RVV_VL_CLOBBER "memory", YUVTORGB_REGS, "v6", "v7", "v30", "v31");
}
#endif

#ifdef HAS_I444TORGB24ROW_RVV
void I444ToRGB24Row_RVV(const uint8_t* src_y,
                        const uint8_t* src_u,
                        const uint8_t* src_v,
                        uint8_t* dst_rgb24,
                        const struct YuvConstants* yuvconstants,
                        int width) {
#if defined(LIBYUV_USE_VLSEG)
  size_t vl;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //

      "1:          \n"                                //
      READYUV444                                      //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB                                        //
      RGBTORGB8                                       //
      "vsseg3e8.v  v24, (%[dst_rgb24])           \n"
      "add         %[src_y], %[src_y], %[vl]     \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "add         %[dst_rgb24], %[dst_rgb24], %[vl]\n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_rgb24], %[dst_rgb24], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),          // %[src_y]
        [src_u] "+r"(src_u),          // %[src_u]
        [src_v] "+r"(src_v),          // %[src_v]
        [dst_rgb24] "+r"(dst_rgb24),  // %[dst_rgb24]
        [w] "+r"(width),              // %[w]
        [vl] "=&r"(vl),               // %[vl]
        [ub] "=&r"(ub),               // %[ub]
        [vr] "=&r"(vr),               // %[vr]
        [ug] "=&r"(ug),               // %[ug]
        [vg] "=&r"(vg),               // %[vg]
        [yg] "=&r"(yg),               // %[yg]
        [bb] "=&r"(bb),               // %[bb]
        [bg] "=&r"(bg),               // %[bg]
        [br] "=&r"(br),               // %[br]
        [k0101] "=&r"(k0101)          // %[k0101]
      : [yuvconst] "r"(yuvconstants)  // %[yuvconst]
      : RVV_VL_CLOBBER "memory", YUVTORGB_REGS);
#else
  SIMD_ALIGNED(uint8_t row[RVV_MAXTWIDTH * 4]);
  while (width > 0) {
    int twidth = width > RVV_MAXTWIDTH ? RVV_MAXTWIDTH : width;
    I444ToARGBRow_RVV(src_y, src_u, src_v, row, yuvconstants, twidth);
    ARGBToRGB24Row_RVV(row, dst_rgb24, twidth);
    src_y += twidth;
    src_u += twidth;
    src_v += twidth;
    dst_rgb24 += twidth * 3;
    width -= twidth;
  }
#endif
}
#endif

#ifdef HAS_I422TOARGBROW_RVV
void I422ToARGBRow_RVV(const uint8_t* src_y,
                       const uint8_t* src_u,
                       const uint8_t* src_v,
                       uint8_t* dst_argb,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //
      "vsetvli     %[vl], zero, e8, m2, ta, ma   \n"  // alpha for VLMAX
      "vmv.v.i     v30, -1                       \n"

      "1:          \n"                                //
      READYUV422                                      //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB                                        //
      RGBTOARGB8                                      //
      "add         %[src_y], %[src_y], %[vl]     \n"
      "srli        %[k0101], %[vl], 1            \n"
      "add         %[src_u], %[src_u], %[k0101]  \n"
      "add         %[src_v], %[src_v], %[k0101]  \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "li          %[k0101], 0x0101              \n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : RVV_VL_CLOBBER "memory", YUVTORGB_REGS, "v6", "v7", "v30", "v31");
}
#endif

#ifdef HAS_I422ALPHATOARGBROW_RVV
void I422AlphaToARGBRow_RVV(const uint8_t* src_y,
                            const uint8_t* src_u,
                            const uint8_t* src_v,
                            const uint8_t* src_a,
                            uint8_t* dst_argb,
                            const struct YuvConstants* yuvconstants,
                            int width) {
  size_t vl;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //

      "1:          \n"                                //
      READYUV422                                      //
      "vle8.v      v30, (%[src_a])               \n"  //
      YUVTORGB                                        //
      RGBTOARGB8                                      //
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_y], %[src_y], %[vl]     \n"
      "add         %[src_a], %[src_a], %[vl]     \n"
      "srli        %[k0101], %[vl], 1            \n"
      "add         %[src_u], %[src_u], %[k0101]  \n"
      "add         %[src_v], %[src_v], %[k0101]  \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "li          %[k0101], 0x0101              \n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [src_a] "+r"(src_a),           // %[src_a]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : RVV_VL_CLOBBER "memory", YUVTORGB_REGS, "v6", "v7", "v30", "v31");
}
#endif

#ifdef HAS_I422TORGBAROW_RVV
void I422ToRGBARow_RVV(const uint8_t* src_y,
                       const uint8_t* src_u,
                       const uint8_t* src_v,
                       uint8_t* dst_rgba,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //

      "1:          \n"                                //
      READYUV422                                      //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB                                        //
      RGBTORGB8                                       //
#if defined(LIBYUV_USE_VLSEG)
      "vmv.v.i     v22, -1                       \n"
      "vsseg4e8.v  v22, (%[dst_rgba])            \n"
#else
      // RGBA is ARGB rotated left by 8 bits.
      "vmv.v.i     v30, -1                       \n"  //
      ZIPARGB                                         //
      "vsetvli     zero, zero, e32, m8, ta, ma   \n"
      "vsrl.vi     v16, v8, 24                   \n"
      "vsll.vi     v8, v8, 8                     \n"
      "vor.vv      v8, v8, v16                   \n"
#endif
      "add         %[src_y], %[src_y], %[vl]     \n"
      "srli        %[k0101], %[vl], 1            \n"
      "add         %[src_u], %[src_u], %[k0101]  \n"
      "add         %[src_v], %[src_v], %[k0101]  \n"
      "slli        %[vl], %[vl], 2               \n"
#if !defined(LIBYUV_USE_VLSEG)
      "vsetvli     zero, %[vl], e8, m8, ta, ma   \n"
      "vse8.v      v8, (%[dst_rgba])             \n"
#endif
      "add         %[dst_rgba], %[dst_rgba], %[vl]\n"
      "li          %[k0101], 0x0101              \n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [dst_rgba] "+r"(dst_rgba),     // %[dst_rgba]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : RVV_VL_CLOBBER "memory", YUVTORGB_REGS, "v6", "v7", "v20", "v21", "v22",
        "v23", "v30", "v31");
}
#endif

#ifdef HAS_I422TORGB24ROW_RVV
void I422ToRGB24Row_RVV(const uint8_t* src_y,
                        const uint8_t* src_u,
                        const uint8_t* src_v,
                        uint8_t* dst_rgb24,
                        const struct YuvConstants* yuvconstants,
                        int width) {
#if defined(LIBYUV_USE_VLSEG)
  size_t vl;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //

      "1:          \n"                                //
      READYUV422                                      //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB                                        //
      RGBTORGB8                                       //
      "vsseg3e8.v  v24, (%[dst_rgb24])           \n"
      "add         %[src_y], %[src_y], %[vl]     \n"
      "srli        %[k0101], %[vl], 1            \n"
      "add         %[src_u], %[src_u], %[k0101]  \n"
      "add         %[src_v], %[src_v], %[k0101]  \n"
      "add         %[dst_rgb24], %[dst_rgb24], %[vl]\n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_rgb24], %[dst_rgb24], %[vl]\n"
      "li          %[k0101], 0x0101              \n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),          // %[src_y]
        [src_u] "+r"(src_u),          // %[src_u]
        [src_v] "+r"(src_v),          // %[src_v]
        [dst_rgb24] "+r"(dst_rgb24),  // %[dst_rgb24]
        [w] "+r"(width),              // %[w]
        [vl] "=&r"(vl),               // %[vl]
        [ub] "=&r"(ub),               // %[ub]
        [vr] "=&r"(vr),               // %[vr]
        [ug] "=&r"(ug),               // %[ug]
        [vg] "=&r"(vg),               // %[vg]
        [yg] "=&r"(yg),               // %[yg]
        [bb] "=&r"(bb),               // %[bb]
        [bg] "=&r"(bg),               // %[bg]
        [br] "=&r"(br),               // %[br]
        [k0101] "=&r"(k0101)          // %[k0101]
      : [yuvconst] "r"(yuvconstants)  // %[yuvconst]
      : RVV_VL_CLOBBER "memory", YUVTORGB_REGS);
#else
  SIMD_ALIGNED(uint8_t row[RVV_MAXTWIDTH * 4]);
  while (width > 0) {
    int twidth = width > RVV_MAXTWIDTH ? RVV_MAXTWIDTH : width;
    I422ToARGBRow_RVV(src_y, src_u, src_v, row, yuvconstants, twidth);
    ARGBToRGB24Row_RVV(row, dst_rgb24, twidth);
    src_y += twidth;
    src_u += twidth / 2;
    src_v += twidth / 2;
    dst_rgb24 += twidth * 3;
    width -= twidth;
  }
#endif
}
#endif

#ifdef HAS_I422TOAR30ROW_RVV
void I422ToAR30Row_RVV(const uint8_t* src_y,
                       const uint8_t* src_u,
                       const uint8_t* src_v,
                       uint8_t* dst_ar30,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl, t;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(            //
      YUVTORGB_SETUP_AR30  //

      "1:          \n"                                //
      READYUV422                                      //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB                                        //
      STOREAR30                                       //
      "add         %[src_y], %[src_y], %[vl]     \n"
      "srli        %[t], %[vl], 1                \n"
      "add         %[src_u], %[src_u], %[t]      \n"
      "add         %[src_v], %[src_v], %[t]      \n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [dst_ar30] "+r"(dst_ar30),     // %[dst_ar30]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L),                // %[kff]
        [k3fff] "r"(0x3fffL),          // %[k3fff]
        [kc000] "r"(0xc000L),          // %[kc000]
        [k1024] "r"(1024L)             // %[k1024]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTOAR30_REGS);
}
#endif

// 10 bit YUV to AR30.  Also used for I010.
#ifdef HAS_I210TOAR30ROW_RVV
void I210ToAR30Row_RVV(const uint16_t* src_y,
                       const uint16_t* src_u,
                       const uint16_t* src_v,
                       uint8_t* dst_ar30,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl, t, vxrm;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  asm volatile(
      "csrr        %[vxrm], vxrm                 \n"
      "csrwi       vxrm, 2                       \n"  //
      YUVTORGB_SETUP_16                               //

      "1:          \n"                                //
      READYUV16_422                                   //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB16                                      //
      STOREAR30                                       //
      "slli        %[t], %[vl], 1                \n"
      "add         %[src_y], %[src_y], %[t]      \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "bgtz        %[w], 1b                      \n"
      "csrw        vxrm, %[vxrm]                 \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [dst_ar30] "+r"(dst_ar30),     // %[dst_ar30]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [vxrm] "=&r"(vxrm),            // %[vxrm]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br)                 // %[br]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L),                // %[kff]
        [k3fff] "r"(0x3fffL),          // %[k3fff]
        [kc000] "r"(0xc000L),          // %[kc000]
        [k1024] "r"(1024L),            // %[k1024]
        [yshl] "i"(6),                 // %[yshl]
        [yshr] "i"(4),                 // %[yshr]
        [uvshr] "i"(2)                 // %[uvshr]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTOAR30_REGS);
}
#endif

// 12 bit YUV to AR30.  Also used for I012.
#ifdef HAS_I212TOAR30ROW_RVV
void I212ToAR30Row_RVV(const uint16_t* src_y,
                       const uint16_t* src_u,
                       const uint16_t* src_v,
                       uint8_t* dst_ar30,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl, t, vxrm;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  asm volatile(
      "csrr        %[vxrm], vxrm                 \n"
      "csrwi       vxrm, 2                       \n"  //
      YUVTORGB_SETUP_16                               //

      "1:          \n"                                //
      READYUV16_422                                   //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB16                                      //
      STOREAR30                                       //
      "slli        %[t], %[vl], 1                \n"
      "add         %[src_y], %[src_y], %[t]      \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "bgtz        %[w], 1b                      \n"
      "csrw        vxrm, %[vxrm]                 \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [dst_ar30] "+r"(dst_ar30),     // %[dst_ar30]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [vxrm] "=&r"(vxrm),            // %[vxrm]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br)                 // %[br]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L),                // %[kff]
        [k3fff] "r"(0x3fffL),          // %[k3fff]
        [kc000] "r"(0xc000L),          // %[kc000]
        [k1024] "r"(1024L),            // %[k1024]
        [yshl] "i"(4),                 // %[yshl]
        [yshr] "i"(8),                 // %[yshr]
        [uvshr] "i"(4)                 // %[uvshr]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTOAR30_REGS);
}
#endif

#ifdef HAS_I410TOAR30ROW_RVV
void I410ToAR30Row_RVV(const uint16_t* src_y,
                       const uint16_t* src_u,
                       const uint16_t* src_v,
                       uint8_t* dst_ar30,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl, t, vxrm;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  asm volatile(
      "csrr        %[vxrm], vxrm                 \n"
      "csrwi       vxrm, 2                       \n"  //
      YUVTORGB_SETUP_16                               //

      "1:          \n"                                //
      READYUV16_444                                   //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB16                                      //
      STOREAR30                                       //
      "slli        %[t], %[vl], 1                \n"
      "add         %[src_y], %[src_y], %[t]      \n"
      "add         %[src_u], %[src_u], %[t]      \n"
      "add         %[src_v], %[src_v], %[t]      \n"
      "bgtz        %[w], 1b                      \n"
      "csrw        vxrm, %[vxrm]                 \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [dst_ar30] "+r"(dst_ar30),     // %[dst_ar30]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [vxrm] "=&r"(vxrm),            // %[vxrm]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br)                 // %[br]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L),                // %[kff]
        [k3fff] "r"(0x3fffL),          // %[k3fff]
        [kc000] "r"(0xc000L),          // %[kc000]
        [k1024] "r"(1024L),            // %[k1024]
        [yshl] "i"(6),                 // %[yshl]
        [yshr] "i"(4),                 // %[yshr]
        [uvshr] "i"(2)                 // %[uvshr]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTOAR30_REGS);
}
#endif

// 16 bit biplanar YUV to AR30.  Also used for P010, P012 and P016.
#ifdef HAS_P210TOAR30ROW_RVV
void P210ToAR30Row_RVV(const uint16_t* src_y,
                       const uint16_t* src_uv,
                       uint8_t* dst_ar30,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl, t;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  asm volatile(          //
      YUVTORGB_SETUP_16  //

      "1:          \n"                                //
      READP210                                        //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB16                                      //
      STOREAR30                                       //
      "slli        %[t], %[vl], 1                \n"
      "add         %[src_y], %[src_y], %[t]      \n"
      "add         %[src_uv], %[src_uv], %[t]    \n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_uv] "+r"(src_uv),         // %[src_uv]
        [dst_ar30] "+r"(dst_ar30),     // %[dst_ar30]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br)                 // %[br]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L),                // %[kff]
        [k3fff] "r"(0x3fffL),          // %[k3fff]
        [kc000] "r"(0xc000L),          // %[kc000]
        [k1024] "r"(1024L)             // %[k1024]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTOAR30_REGS);
}
#endif

#ifdef HAS_P410TOAR30ROW_RVV
void P410ToAR30Row_RVV(const uint16_t* src_y,
                       const uint16_t* src_uv,
                       uint8_t* dst_ar30,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl, t;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  asm volatile(          //
      YUVTORGB_SETUP_16  //

      "1:          \n"                                //
      READP410                                        //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB16                                      //
      STOREAR30                                       //
      "slli        %[t], %[vl], 1                \n"
      "add         %[src_y], %[src_y], %[t]      \n"
      "slli        %[t], %[vl], 2                \n"
      "add         %[src_uv], %[src_uv], %[t]    \n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_uv] "+r"(src_uv),         // %[src_uv]
        [dst_ar30] "+r"(dst_ar30),     // %[dst_ar30]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br)                 // %[br]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L),                // %[kff]
        [k3fff] "r"(0x3fffL),          // %[k3fff]
        [kc000] "r"(0xc000L),          // %[kc000]
        [k1024] "r"(1024L)             // %[k1024]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTOAR30_REGS);
}
#endif

// 10 bit YUV to ARGB.  Also used for I010.
#ifdef HAS_I210TOARGBROW_RVV
void I210ToARGBRow_RVV(const uint16_t* src_y,
                       const uint16_t* src_u,
                       const uint16_t* src_v,
                       uint8_t* dst_argb,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl, t, vxrm;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  asm volatile(
      "csrr        %[vxrm], vxrm                 \n"
      "csrwi       vxrm, 2                       \n"  //
      YUVTORGB_SETUP_16                               //
      "vsetvli     %[vl], zero, e8, m2, ta, ma   \n"  // alpha for VLMAX
      "vmv.v.i     v30, -1                       \n"

      "1:          \n"                                //
      READYUV16_422                                   //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB16                                      //
      RGBTOARGB8                                      //
      "slli        %[t], %[vl], 1                \n"
      "add         %[src_y], %[src_y], %[t]      \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "slli        %[t], %[vl], 2                \n"
      "add         %[dst_argb], %[dst_argb], %[t]\n"
      "bgtz        %[w], 1b                      \n"
      "csrw        vxrm, %[vxrm]                 \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [vxrm] "=&r"(vxrm),            // %[vxrm]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br)                 // %[br]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L),                // %[kff]
        [yshl] "i"(6),                 // %[yshl]
        [yshr] "i"(4),                 // %[yshr]
        [uvshr] "i"(2)                 // %[uvshr]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTORGB_REGS, "v6", "v7", "v30",
        "v31");
}
#endif

// 12 bit YUV to ARGB.  Also used for I012.
#ifdef HAS_I212TOARGBROW_RVV
void I212ToARGBRow_RVV(const uint16_t* src_y,
                       const uint16_t* src_u,
                       const uint16_t* src_v,
                       uint8_t* dst_argb,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl, t, vxrm;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  asm volatile(
      "csrr        %[vxrm], vxrm                 \n"
      "csrwi       vxrm, 2                       \n"  //
      YUVTORGB_SETUP_16                               //
      "vsetvli     %[vl], zero, e8, m2, ta, ma   \n"  // alpha for VLMAX
      "vmv.v.i     v30, -1                       \n"

      "1:          \n"                                //
      READYUV16_422                                   //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB16                                      //
      RGBTOARGB8                                      //
      "slli        %[t], %[vl], 1                \n"
      "add         %[src_y], %[src_y], %[t]      \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "slli        %[t], %[vl], 2                \n"
      "add         %[dst_argb], %[dst_argb], %[t]\n"
      "bgtz        %[w], 1b                      \n"
      "csrw        vxrm, %[vxrm]                 \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [vxrm] "=&r"(vxrm),            // %[vxrm]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br)                 // %[br]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L),                // %[kff]
        [yshl] "i"(4),                 // %[yshl]
        [yshr] "i"(8),                 // %[yshr]
        [uvshr] "i"(4)                 // %[uvshr]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTORGB_REGS, "v6", "v7", "v30",
        "v31");
}
#endif

#ifdef HAS_I410TOARGBROW_RVV
void I410ToARGBRow_RVV(const uint16_t* src_y,
                       const uint16_t* src_u,
                       const uint16_t* src_v,
                       uint8_t* dst_argb,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl, t, vxrm;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  asm volatile(
      "csrr        %[vxrm], vxrm                 \n"
      "csrwi       vxrm, 2                       \n"  //
      YUVTORGB_SETUP_16                               //
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vmv.v.i     v30, -1                       \n"

      "1:          \n"                                //
      READYUV16_444                                   //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB16                                      //
      RGBTOARGB8                                      //
      "slli        %[t], %[vl], 1                \n"
      "add         %[src_y], %[src_y], %[t]      \n"
      "add         %[src_u], %[src_u], %[t]      \n"
      "add         %[src_v], %[src_v], %[t]      \n"
      "slli        %[t], %[vl], 2                \n"
      "add         %[dst_argb], %[dst_argb], %[t]\n"
      "bgtz        %[w], 1b                      \n"
      "csrw        vxrm, %[vxrm]                 \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [vxrm] "=&r"(vxrm),            // %[vxrm]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br)                 // %[br]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L),                // %[kff]
        [yshl] "i"(6),                 // %[yshl]
        [yshr] "i"(4),                 // %[yshr]
        [uvshr] "i"(2)                 // %[uvshr]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTORGB_REGS, "v6", "v7", "v30",
        "v31");
}
#endif

#ifdef HAS_I210ALPHATOARGBROW_RVV
void I210AlphaToARGBRow_RVV(const uint16_t* src_y,
                            const uint16_t* src_u,
                            const uint16_t* src_v,
                            const uint16_t* src_a,
                            uint8_t* dst_argb,
                            const struct YuvConstants* yuvconstants,
                            int width) {
  size_t vl, t, vxrm;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  asm volatile(
      "csrr        %[vxrm], vxrm                 \n"
      "csrwi       vxrm, 2                       \n"  //
      YUVTORGB_SETUP_16                               //

      "1:          \n"                                //
      READYUV16_422                                   //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB16                                      //
      "vle16.v     v20, (%[src_a])               \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnclipu.wi  v30, v20, 2                   \n"  //
      RGBTOARGB8                                      //
      "slli        %[t], %[vl], 1                \n"
      "add         %[src_y], %[src_y], %[t]      \n"
      "add         %[src_a], %[src_a], %[t]      \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "slli        %[t], %[vl], 2                \n"
      "add         %[dst_argb], %[dst_argb], %[t]\n"
      "bgtz        %[w], 1b                      \n"
      "csrw        vxrm, %[vxrm]                 \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [src_a] "+r"(src_a),           // %[src_a]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [vxrm] "=&r"(vxrm),            // %[vxrm]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br)                 // %[br]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L),                // %[kff]
        [yshl] "i"(6),                 // %[yshl]
        [yshr] "i"(4),                 // %[yshr]
        [uvshr] "i"(2)                 // %[uvshr]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTORGB_REGS, "v6", "v7", "v20",
        "v21", "v22", "v23", "v30", "v31");
}
#endif

#ifdef HAS_I410ALPHATOARGBROW_RVV
void I410AlphaToARGBRow_RVV(const uint16_t* src_y,
                            const uint16_t* src_u,
                            const uint16_t* src_v,
                            const uint16_t* src_a,
                            uint8_t* dst_argb,
                            const struct YuvConstants* yuvconstants,
                            int width) {
  size_t vl, t, vxrm;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  asm volatile(
      "csrr        %[vxrm], vxrm                 \n"
      "csrwi       vxrm, 2                       \n"  //
      YUVTORGB_SETUP_16                               //

      "1:          \n"                                //
      READYUV16_444                                   //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB16                                      //
      "vle16.v     v20, (%[src_a])               \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnclipu.wi  v30, v20, 2                   \n"  //
      RGBTOARGB8                                      //
      "slli        %[t], %[vl], 1                \n"
      "add         %[src_y], %[src_y], %[t]      \n"
      "add         %[src_u], %[src_u], %[t]      \n"
      "add         %[src_v], %[src_v], %[t]      \n"
      "add         %[src_a], %[src_a], %[t]      \n"
      "slli        %[t], %[vl], 2                \n"
      "add         %[dst_argb], %[dst_argb], %[t]\n"
      "bgtz        %[w], 1b                      \n"
      "csrw        vxrm, %[vxrm]                 \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [src_a] "+r"(src_a),           // %[src_a]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [vxrm] "=&r"(vxrm),            // %[vxrm]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br)                 // %[br]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L),                // %[kff]
        [yshl] "i"(6),                 // %[yshl]
        [yshr] "i"(4),                 // %[yshr]
        [uvshr] "i"(2)                 // %[uvshr]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTORGB_REGS, "v6", "v7", "v20",
        "v21", "v22", "v23", "v30", "v31");
}
#endif

// 16 bit biplanar YUV to ARGB.  Also used for P010, P012 and P016.
#ifdef HAS_P210TOARGBROW_RVV
void P210ToARGBRow_RVV(const uint16_t* src_y,
                       const uint16_t* src_uv,
                       uint8_t* dst_argb,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl, t, vxrm;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  asm volatile(
      "csrr        %[vxrm], vxrm                 \n"
      "csrwi       vxrm, 2                       \n"  //
      YUVTORGB_SETUP_16                               //
      "vsetvli     %[vl], zero, e8, m2, ta, ma   \n"  // alpha for VLMAX
      "vmv.v.i     v30, -1                       \n"

      "1:          \n"                                //
      READP210                                        //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB16                                      //
      RGBTOARGB8                                      //
      "slli        %[t], %[vl], 1                \n"
      "add         %[src_y], %[src_y], %[t]      \n"
      "add         %[src_uv], %[src_uv], %[t]    \n"
      "slli        %[t], %[vl], 2                \n"
      "add         %[dst_argb], %[dst_argb], %[t]\n"
      "bgtz        %[w], 1b                      \n"
      "csrw        vxrm, %[vxrm]                 \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_uv] "+r"(src_uv),         // %[src_uv]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [vxrm] "=&r"(vxrm),            // %[vxrm]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br)                 // %[br]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTORGB_REGS, "v6", "v7", "v30",
        "v31");
}
#endif

#ifdef HAS_P410TOARGBROW_RVV
void P410ToARGBRow_RVV(const uint16_t* src_y,
                       const uint16_t* src_uv,
                       uint8_t* dst_argb,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl, t, vxrm;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  asm volatile(
      "csrr        %[vxrm], vxrm                 \n"
      "csrwi       vxrm, 2                       \n"  //
      YUVTORGB_SETUP_16                               //
      "1:          \n"                                //
      READP410                                        //
      "vmv.v.i     v30, -1                       \n"
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB16                                      //
      RGBTOARGB8                                      //
      "slli        %[t], %[vl], 1                \n"
      "add         %[src_y], %[src_y], %[t]      \n"
      "slli        %[t], %[vl], 2                \n"
      "add         %[src_uv], %[src_uv], %[t]    \n"
      "add         %[dst_argb], %[dst_argb], %[t]\n"
      "bgtz        %[w], 1b                      \n"
      "csrw        vxrm, %[vxrm]                 \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_uv] "+r"(src_uv),         // %[src_uv]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [vxrm] "=&r"(vxrm),            // %[vxrm]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br)                 // %[br]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : "memory", RVV_VL_CLOBBER "vtype", YUVTORGB_REGS, "v6", "v7", "v30",
        "v31");
}
#endif

#ifdef HAS_I400TOARGBROW_RVV
void I400ToARGBRow_RVV(const uint8_t* src_y,
                       uint8_t* dst_argb,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl;
  const bool is_yb_positive = (yuvconstants->kRGBCoeffBias[4] >= 0);
  uint16_t yg = yuvconstants->kRGBCoeffBias[0];
  uint16_t yb = is_yb_positive
                    ? (uint16_t)(yuvconstants->kRGBCoeffBias[4] - 32)
                    : (uint16_t)(-yuvconstants->kRGBCoeffBias[4] + 32);
  size_t k0101;
  if (is_yb_positive) {
    asm volatile(
        "csrwi       vxrm, 0                       \n"
        "li          %[k0101], 0x0101              \n"
        "vsetvli     zero, %[w], e16, m4, ta, ma   \n"
        "vmv.v.x     v20, %[yg]                    \n"
        "vsetvli     zero, %[w], e8, m2, ta, ma    \n"
        "vmv.v.i     v30, -1                       \n"

        "1:          \n"
        "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
        "vle8.v      v0, (%[src_y])                \n"
        "vwcvtu.x.x.v v16, v0                      \n"
        "vsetvli     zero, zero, e16, m4, ta, ma   \n"
        "vmul.vx     v16, v16, %[k0101]            \n"
        "vmulhu.vv   v16, v16, v20                 \n"
        "vsaddu.vx   v16, v16, %[yb]               \n"
        "vsetvli     zero, zero, e8, m2, ta, ma    \n"
        "vnclipu.wi  v24, v16, 6                   \n"
        "vmv2r.v     v26, v24                      \n"
        "vmv2r.v     v28, v24                      \n"  //
        STOREARGB                                       //
        "sub         %[w], %[w], %[vl]             \n"
        "add         %[src_y], %[src_y], %[vl]     \n"
        "slli        %[vl], %[vl], 2               \n"
        "add         %[dst_argb], %[dst_argb], %[vl]\n"
        "bgtz        %[w], 1b                      \n"
        : [src_y] "+r"(src_y),        // %[src_y]
          [dst_argb] "+r"(dst_argb),  // %[dst_argb]
          [w] "+r"(width),            // %[w]
          [vl] "=&r"(vl),             // %[vl]
          [k0101] "=&r"(k0101)        // %[k0101]
        : [yg] "r"(yg),               // %[yg]
          [yb] "r"(yb),               // %[yb]
          [kff] "r"(-1L)              // %[kff]
        : RVV_VL_CLOBBER "memory", ZIPARGB_REGS, "v16", "v17", "v18", "v19",
          "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27", "v28", "v29",
          "v30", "v31");
  } else {
    asm volatile(
        "csrwi       vxrm, 0                       \n"
        "li          %[k0101], 0x0101              \n"
        "vsetvli     zero, %[w], e16, m4, ta, ma   \n"
        "vmv.v.x     v20, %[yg]                    \n"
        "vsetvli     zero, %[w], e8, m2, ta, ma    \n"
        "vmv.v.i     v30, -1                       \n"

        "1:          \n"
        "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
        "vle8.v      v0, (%[src_y])                \n"
        "vwcvtu.x.x.v v16, v0                      \n"
        "vsetvli     zero, zero, e16, m4, ta, ma   \n"
        "vmul.vx     v16, v16, %[k0101]            \n"
        "vmulhu.vv   v16, v16, v20                 \n"
        "vssubu.vx   v16, v16, %[yb]               \n"
        "vsetvli     zero, zero, e8, m2, ta, ma    \n"
        "vnclipu.wi  v24, v16, 6                   \n"
        "vmv2r.v     v26, v24                      \n"
        "vmv2r.v     v28, v24                      \n"  //
        STOREARGB                                       //
        "sub         %[w], %[w], %[vl]             \n"
        "add         %[src_y], %[src_y], %[vl]     \n"
        "slli        %[vl], %[vl], 2               \n"
        "add         %[dst_argb], %[dst_argb], %[vl]\n"
        "bgtz        %[w], 1b                      \n"
        : [src_y] "+r"(src_y),        // %[src_y]
          [dst_argb] "+r"(dst_argb),  // %[dst_argb]
          [w] "+r"(width),            // %[w]
          [vl] "=&r"(vl),             // %[vl]
          [k0101] "=&r"(k0101)        // %[k0101]
        : [yg] "r"(yg),               // %[yg]
          [yb] "r"(yb),               // %[yb]
          [kff] "r"(-1L)              // %[kff]
        : RVV_VL_CLOBBER "memory", ZIPARGB_REGS, "v16", "v17", "v18", "v19",
          "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27", "v28", "v29",
          "v30", "v31");
  }
}
#endif

#ifdef HAS_J400TOARGBROW_RVV
void J400ToARGBRow_RVV(const uint8_t* src_y, uint8_t* dst_argb, int width) {
  size_t vl;
  asm volatile(
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vmv.v.i     v30, -1                       \n"

      "1:          \n"
      "vle8.v      v24, (%[src_y])               \n"
      "vmv2r.v     v26, v24                      \n"
      "vmv2r.v     v28, v24                      \n"  //
      STOREARGB                                       //
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_y], %[src_y], %[vl]     \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),        // %[src_y]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl)              // %[vl]
      : [kff] "r"(-1L)              // %[kff]
      : RVV_VL_CLOBBER "memory", ZIPARGB_REGS, "v24", "v25", "v26", "v27",
        "v28", "v29", "v30", "v31");
}
#endif

#ifdef HAS_COPYROW_RVV
void CopyRow_RVV(const uint8_t* src, uint8_t* dst, int width) {
  size_t vl;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "vle8.v      v8, (%[src])                  \n"
      "vse8.v      v8, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl]         \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src),  // %[src]
        [dst] "+r"(dst),  // %[dst]
        [w] "+r"(width),  // %[w]
        [vl] "=&r"(vl)    // %[vl]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11");
}
#endif

#ifdef HAS_NV12TOARGBROW_RVV
void NV12ToARGBRow_RVV(const uint8_t* src_y,
                       const uint8_t* src_uv,
                       uint8_t* dst_argb,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //
      "vsetvli     %[vl], zero, e8, m2, ta, ma   \n"  // alpha for VLMAX
      "vmv.v.i     v30, -1                       \n"

      "1:          \n"                                //
      READNV12                                        //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB                                        //
      RGBTOARGB8                                      //
      "add         %[src_y], %[src_y], %[vl]     \n"
      "add         %[src_uv], %[src_uv], %[vl]   \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_uv] "+r"(src_uv),         // %[src_uv]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : RVV_VL_CLOBBER "memory", YUVTORGB_REGS, "v6", "v7", "v30", "v31");
}
#endif

#ifdef HAS_NV12TORGB24ROW_RVV
void NV12ToRGB24Row_RVV(const uint8_t* src_y,
                        const uint8_t* src_uv,
                        uint8_t* dst_rgb24,
                        const struct YuvConstants* yuvconstants,
                        int width) {
#if defined(LIBYUV_USE_VLSEG)
  size_t vl;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //

      "1:          \n"                                //
      READNV12                                        //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB                                        //
      RGBTORGB8                                       //
      "vsseg3e8.v  v24, (%[dst_rgb24])           \n"
      "add         %[src_y], %[src_y], %[vl]     \n"
      "add         %[src_uv], %[src_uv], %[vl]   \n"
      "add         %[dst_rgb24], %[dst_rgb24], %[vl]\n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_rgb24], %[dst_rgb24], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),          // %[src_y]
        [src_uv] "+r"(src_uv),        // %[src_uv]
        [dst_rgb24] "+r"(dst_rgb24),  // %[dst_rgb24]
        [w] "+r"(width),              // %[w]
        [vl] "=&r"(vl),               // %[vl]
        [ub] "=&r"(ub),               // %[ub]
        [vr] "=&r"(vr),               // %[vr]
        [ug] "=&r"(ug),               // %[ug]
        [vg] "=&r"(vg),               // %[vg]
        [yg] "=&r"(yg),               // %[yg]
        [bb] "=&r"(bb),               // %[bb]
        [bg] "=&r"(bg),               // %[bg]
        [br] "=&r"(br),               // %[br]
        [k0101] "=&r"(k0101)          // %[k0101]
      : [yuvconst] "r"(yuvconstants)  // %[yuvconst]
      : RVV_VL_CLOBBER "memory", YUVTORGB_REGS);
#else
  SIMD_ALIGNED(uint8_t row[RVV_MAXTWIDTH * 4]);
  while (width > 0) {
    int twidth = width > RVV_MAXTWIDTH ? RVV_MAXTWIDTH : width;
    NV12ToARGBRow_RVV(src_y, src_uv, row, yuvconstants, twidth);
    ARGBToRGB24Row_RVV(row, dst_rgb24, twidth);
    src_y += twidth;
    src_uv += twidth;
    dst_rgb24 += twidth * 3;
    width -= twidth;
  }
#endif
}
#endif

#ifdef HAS_NV21TOARGBROW_RVV
void NV21ToARGBRow_RVV(const uint8_t* src_y,
                       const uint8_t* src_vu,
                       uint8_t* dst_argb,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  size_t vl;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //
      "vsetvli     %[vl], zero, e8, m2, ta, ma   \n"  // alpha for VLMAX
      "vmv.v.i     v30, -1                       \n"

      "1:          \n"                                //
      READNV21                                        //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB                                        //
      RGBTOARGB8                                      //
      "add         %[src_y], %[src_y], %[vl]     \n"
      "add         %[src_vu], %[src_vu], %[vl]   \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),           // %[src_y]
        [src_vu] "+r"(src_vu),         // %[src_vu]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : RVV_VL_CLOBBER "memory", YUVTORGB_REGS, "v6", "v7", "v30", "v31");
}
#endif

#ifdef HAS_NV21TORGB24ROW_RVV
void NV21ToRGB24Row_RVV(const uint8_t* src_y,
                        const uint8_t* src_vu,
                        uint8_t* dst_rgb24,
                        const struct YuvConstants* yuvconstants,
                        int width) {
#if defined(LIBYUV_USE_VLSEG)
  size_t vl;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //

      "1:          \n"                                //
      READNV21                                        //
      "sub         %[w], %[w], %[vl]             \n"  //
      YUVTORGB                                        //
      RGBTORGB8                                       //
      "vsseg3e8.v  v24, (%[dst_rgb24])           \n"
      "add         %[src_y], %[src_y], %[vl]     \n"
      "add         %[src_vu], %[src_vu], %[vl]   \n"
      "add         %[dst_rgb24], %[dst_rgb24], %[vl]\n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_rgb24], %[dst_rgb24], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),          // %[src_y]
        [src_vu] "+r"(src_vu),        // %[src_vu]
        [dst_rgb24] "+r"(dst_rgb24),  // %[dst_rgb24]
        [w] "+r"(width),              // %[w]
        [vl] "=&r"(vl),               // %[vl]
        [ub] "=&r"(ub),               // %[ub]
        [vr] "=&r"(vr),               // %[vr]
        [ug] "=&r"(ug),               // %[ug]
        [vg] "=&r"(vg),               // %[vg]
        [yg] "=&r"(yg),               // %[yg]
        [bb] "=&r"(bb),               // %[bb]
        [bg] "=&r"(bg),               // %[bg]
        [br] "=&r"(br),               // %[br]
        [k0101] "=&r"(k0101)          // %[k0101]
      : [yuvconst] "r"(yuvconstants)  // %[yuvconst]
      : RVV_VL_CLOBBER "memory", YUVTORGB_REGS);
#else
  SIMD_ALIGNED(uint8_t row[RVV_MAXTWIDTH * 4]);
  while (width > 0) {
    int twidth = width > RVV_MAXTWIDTH ? RVV_MAXTWIDTH : width;
    NV21ToARGBRow_RVV(src_y, src_vu, row, yuvconstants, twidth);
    ARGBToRGB24Row_RVV(row, dst_rgb24, twidth);
    src_y += twidth;
    src_vu += twidth;
    dst_rgb24 += twidth * 3;
    width -= twidth;
  }
#endif
}
#endif

// Bilinear filter [VLEN/8]x2 -> [VLEN/8]x1
#ifdef HAS_INTERPOLATEROW_RVV
void InterpolateRow_RVV(uint8_t* dst_ptr,
                        const uint8_t* src_ptr,
                        ptrdiff_t src_stride,
                        int dst_width,
                        int source_y_fraction) {
  int y1_fraction = source_y_fraction;
  int y0_fraction = 256 - y1_fraction;
  const uint8_t* src_ptr1 = src_ptr + src_stride;
  size_t dst_w = (size_t)dst_width;
  size_t vl;
  assert(source_y_fraction >= 0);
  assert(source_y_fraction < 256);
  // Blend 100 / 0 - Copy row unchanged.
  if (y1_fraction == 0) {
    asm volatile(
        "1:          \n"
        "vsetvli     %[vl], %[dst_w], e8, m4, ta, ma\n"
        "vle8.v      v8, (%[src_ptr])              \n"
        "vse8.v      v8, (%[dst_ptr])              \n"
        "sub         %[dst_w], %[dst_w], %[vl]     \n"
        "add         %[src_ptr], %[src_ptr], %[vl] \n"
        "add         %[dst_ptr], %[dst_ptr], %[vl] \n"
        "bgtz        %[dst_w], 1b                  \n"
        : [dst_ptr] "+r"(dst_ptr),  // %[dst_ptr]
          [src_ptr] "+r"(src_ptr),  // %[src_ptr]
          [dst_w] "+r"(dst_w),      // %[dst_w]
          [vl] "=&r"(vl)            // %[vl]
        :
        : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11");
    return;
  }
  // Blend 50 / 50.
  if (y1_fraction == 128) {
    asm volatile(
        "csrwi       vxrm, 0                       \n"

        "1:          \n"
        "vsetvli     %[vl], %[dst_w], e8, m4, ta, ma\n"
        "vle8.v      v8, (%[src_ptr])              \n"
        "vle8.v      v12, (%[src_ptr1])            \n"
        "vaaddu.vv   v8, v8, v12                   \n"
        "vse8.v      v8, (%[dst_ptr])              \n"
        "sub         %[dst_w], %[dst_w], %[vl]     \n"
        "add         %[src_ptr], %[src_ptr], %[vl] \n"
        "add         %[src_ptr1], %[src_ptr1], %[vl]\n"
        "add         %[dst_ptr], %[dst_ptr], %[vl] \n"
        "bgtz        %[dst_w], 1b                  \n"
        : [dst_ptr] "+r"(dst_ptr),    // %[dst_ptr]
          [src_ptr] "+r"(src_ptr),    // %[src_ptr]
          [src_ptr1] "+r"(src_ptr1),  // %[src_ptr1]
          [dst_w] "+r"(dst_w),        // %[dst_w]
          [vl] "=&r"(vl)              // %[vl]
        :
        : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13",
          "v14", "v15");
    return;
  }
  // General purpose row blend.
  asm volatile(
      "vsetvli     zero, %[dst_w], e16, m4, ta, ma\n"
      "vmv.v.x     v12, %[c128]                  \n"

      "1:          \n"
      "vsetvli     %[vl], %[dst_w], e8, m2, ta, ma\n"
      "vle8.v      v16, (%[src_ptr])             \n"
      "vmv4r.v     v8, v12                       \n"
      "vwmaccu.vx  v8, %[y0_fraction], v16       \n"
      "vle8.v      v16, (%[src_ptr1])            \n"
      "vwmaccu.vx  v8, %[y1_fraction], v16       \n"
      "vnsrl.wi    v16, v8, 8                    \n"
      "vse8.v      v16, (%[dst_ptr])             \n"
      "sub         %[dst_w], %[dst_w], %[vl]     \n"
      "add         %[src_ptr], %[src_ptr], %[vl] \n"
      "add         %[src_ptr1], %[src_ptr1], %[vl]\n"
      "add         %[dst_ptr], %[dst_ptr], %[vl] \n"
      "bgtz        %[dst_w], 1b                  \n"
      : [dst_ptr] "+r"(dst_ptr),         // %[dst_ptr]
        [src_ptr] "+r"(src_ptr),         // %[src_ptr]
        [src_ptr1] "+r"(src_ptr1),       // %[src_ptr1]
        [dst_w] "+r"(dst_w),             // %[dst_w]
        [vl] "=&r"(vl)                   // %[vl]
      : [y0_fraction] "r"(y0_fraction),  // %[y0_fraction]
        [y1_fraction] "r"(y1_fraction),  // %[y1_fraction]
        [c128] "r"(128)                  // %[c128]
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17");
}
#endif

#ifdef HAS_SPLITRGBROW_RVV
void SplitRGBRow_RVV(const uint8_t* src_rgb,
                     uint8_t* dst_r,
                     uint8_t* dst_g,
                     uint8_t* dst_b,
                     int width) {
  size_t vl, tmp;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg3e8.v  v8, (%[src_rgb])              \n"
      "vse8.v      v8, (%[dst_r])                \n"
      "vse8.v      v10, (%[dst_g])               \n"
      "vse8.v      v12, (%[dst_b])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_r], %[dst_r], %[vl]     \n"
      "add         %[dst_g], %[dst_g], %[vl]     \n"
      "add         %[dst_b], %[dst_b], %[vl]     \n"
      "slli        %[tmp], %[vl], 1              \n"
      "add         %[src_rgb], %[src_rgb], %[vl] \n"
      "add         %[src_rgb], %[src_rgb], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_rgb] "+r"(src_rgb),  // %[src_rgb]
        [dst_r] "+r"(dst_r),      // %[dst_r]
        [dst_g] "+r"(dst_g),      // %[dst_g]
        [dst_b] "+r"(dst_b),      // %[dst_b]
        [w] "+r"(width),          // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [tmp] "=&r"(tmp)          // %[tmp]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13");
}
#endif

#ifdef HAS_MERGERGBROW_RVV
void MergeRGBRow_RVV(const uint8_t* src_r,
                     const uint8_t* src_g,
                     const uint8_t* src_b,
                     uint8_t* dst_rgb,
                     int width) {
  size_t vl, tmp;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vle8.v      v8, (%[src_r])                \n"
      "vle8.v      v10, (%[src_g])               \n"
      "vle8.v      v12, (%[src_b])               \n"
      "vsseg3e8.v  v8, (%[dst_rgb])              \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_r], %[src_r], %[vl]     \n"
      "add         %[src_g], %[src_g], %[vl]     \n"
      "add         %[src_b], %[src_b], %[vl]     \n"
      "slli        %[tmp], %[vl], 1              \n"
      "add         %[dst_rgb], %[dst_rgb], %[vl] \n"
      "add         %[dst_rgb], %[dst_rgb], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_r] "+r"(src_r),      // %[src_r]
        [src_g] "+r"(src_g),      // %[src_g]
        [src_b] "+r"(src_b),      // %[src_b]
        [dst_rgb] "+r"(dst_rgb),  // %[dst_rgb]
        [w] "+r"(width),          // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [tmp] "=&r"(tmp)          // %[tmp]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13");
}
#endif

#ifdef HAS_SPLITARGBROW_RVV
void SplitARGBRow_RVV(const uint8_t* src_argb,
                      uint8_t* dst_r,
                      uint8_t* dst_g,
                      uint8_t* dst_b,
                      uint8_t* dst_a,
                      int width) {
  size_t vl;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v8, (%[src_argb])             \n"
      "vse8.v      v14, (%[dst_a])               \n"
      "vse8.v      v12, (%[dst_r])               \n"
      "vse8.v      v10, (%[dst_g])               \n"
      "vse8.v      v8, (%[dst_b])                \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_a], %[dst_a], %[vl]     \n"
      "add         %[dst_r], %[dst_r], %[vl]     \n"
      "add         %[dst_g], %[dst_g], %[vl]     \n"
      "add         %[dst_b], %[dst_b], %[vl]     \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[src_argb], %[src_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_r] "+r"(dst_r),        // %[dst_r]
        [dst_g] "+r"(dst_g),        // %[dst_g]
        [dst_b] "+r"(dst_b),        // %[dst_b]
        [dst_a] "+r"(dst_a),        // %[dst_a]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl)              // %[vl]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
}
#endif

#ifdef HAS_MERGEARGBROW_RVV
void MergeARGBRow_RVV(const uint8_t* src_r,
                      const uint8_t* src_g,
                      const uint8_t* src_b,
                      const uint8_t* src_a,
                      uint8_t* dst_argb,
                      int width) {
  size_t vl;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vle8.v      v28, (%[src_r])               \n"
      "vle8.v      v26, (%[src_g])               \n"
      "vle8.v      v24, (%[src_b])               \n"
      "vle8.v      v30, (%[src_a])               \n"  //
      STOREARGB                                       //
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_r], %[src_r], %[vl]     \n"
      "add         %[src_g], %[src_g], %[vl]     \n"
      "add         %[src_b], %[src_b], %[vl]     \n"
      "add         %[src_a], %[src_a], %[vl]     \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_r] "+r"(src_r),        // %[src_r]
        [src_g] "+r"(src_g),        // %[src_g]
        [src_b] "+r"(src_b),        // %[src_b]
        [src_a] "+r"(src_a),        // %[src_a]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl)              // %[vl]
      : [kff] "r"(-1L)              // %[kff]
      : RVV_VL_CLOBBER "memory", ZIPARGB_REGS, "v24", "v25", "v26", "v27",
        "v28", "v29", "v30", "v31");
}
#endif

#ifdef HAS_SPLITXRGBROW_RVV
void SplitXRGBRow_RVV(const uint8_t* src_argb,
                      uint8_t* dst_r,
                      uint8_t* dst_g,
                      uint8_t* dst_b,
                      int width) {
  size_t vl;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v8, (%[src_argb])             \n"
      "vse8.v      v12, (%[dst_r])               \n"
      "vse8.v      v10, (%[dst_g])               \n"
      "vse8.v      v8, (%[dst_b])                \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_r], %[dst_r], %[vl]     \n"
      "add         %[dst_g], %[dst_g], %[vl]     \n"
      "add         %[dst_b], %[dst_b], %[vl]     \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[src_argb], %[src_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_r] "+r"(dst_r),        // %[dst_r]
        [dst_g] "+r"(dst_g),        // %[dst_g]
        [dst_b] "+r"(dst_b),        // %[dst_b]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl)              // %[vl]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
}
#endif

#ifdef HAS_MERGEXRGBROW_RVV
void MergeXRGBRow_RVV(const uint8_t* src_r,
                      const uint8_t* src_g,
                      const uint8_t* src_b,
                      uint8_t* dst_argb,
                      int width) {
  size_t vl;
  asm volatile(
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vmv.v.i     v30, -1                       \n"

      "1:          \n"
      "vle8.v      v28, (%[src_r])               \n"
      "vle8.v      v26, (%[src_g])               \n"
      "vle8.v      v24, (%[src_b])               \n"  //
      STOREARGB                                       //
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_r], %[src_r], %[vl]     \n"
      "add         %[src_g], %[src_g], %[vl]     \n"
      "add         %[src_b], %[src_b], %[vl]     \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "bgtz        %[w], 1b                      \n"
      : [src_r] "+r"(src_r),        // %[src_r]
        [src_g] "+r"(src_g),        // %[src_g]
        [src_b] "+r"(src_b),        // %[src_b]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl)              // %[vl]
      : [kff] "r"(-1L)              // %[kff]
      : RVV_VL_CLOBBER "memory", ZIPARGB_REGS, "v24", "v25", "v26", "v27",
        "v28", "v29", "v30", "v31");
}
#endif

#ifdef HAS_SPLITUVROW_RVV
void SplitUVRow_RVV(const uint8_t* src_uv,
                    uint8_t* dst_u,
                    uint8_t* dst_v,
                    int width) {
  size_t vl;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "vlseg2e8.v  v8, (%[src_uv])               \n"
      "vse8.v      v8, (%[dst_u])                \n"
      "vse8.v      v12, (%[dst_v])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_u], %[dst_u], %[vl]     \n"
      "add         %[dst_v], %[dst_v], %[vl]     \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_uv], %[src_uv], %[vl]   \n"
      "bgtz        %[w], 1b                      \n"
      : [src_uv] "+r"(src_uv),  // %[src_uv]
        [dst_u] "+r"(dst_u),    // %[dst_u]
        [dst_v] "+r"(dst_v),    // %[dst_v]
        [w] "+r"(width),        // %[w]
        [vl] "=&r"(vl)          // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
#else
  size_t vl2;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "slli        %[vl2], %[vl], 1              \n"
      "vsetvli     zero, %[vl2], e8, m8, ta, ma  \n"
      "vle8.v      v8, (%[src_uv])               \n"
      "vsetvli     zero, %[vl], e8, m4, ta, ma   \n"
      "vnsrl.wi    v0, v8, 0                     \n"
      "vnsrl.wi    v4, v8, 8                     \n"
      "vse8.v      v0, (%[dst_u])                \n"
      "vse8.v      v4, (%[dst_v])                \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_u], %[dst_u], %[vl]     \n"
      "add         %[dst_v], %[dst_v], %[vl]     \n"
      "add         %[src_uv], %[src_uv], %[vl2]  \n"
      "bgtz        %[w], 1b                      \n"
      : [src_uv] "+r"(src_uv),  // %[src_uv]
        [dst_u] "+r"(dst_u),    // %[dst_u]
        [dst_v] "+r"(dst_v),    // %[dst_v]
        [w] "+r"(width),        // %[w]
        [vl] "=&r"(vl),         // %[vl]
        [vl2] "=&r"(vl2)        // %[vl2]
      :
      : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7",
        "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15");
#endif
}
#endif

#ifdef HAS_SPLITUVROW_16_RVV
void SplitUVRow_16_RVV(const uint16_t* src_uv,
                       uint16_t* dst_u,
                       uint16_t* dst_v,
                       int depth,
                       int width) {
  size_t w = (size_t)width;
  size_t vl;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "vlseg2e16.v v8, (%[src_uv])               \n"
      "vsrl.vx     v8, v8, %[shift]              \n"
      "vsrl.vx     v12, v12, %[shift]            \n"
      "vse16.v     v8, (%[dst_u])                \n"
      "vse16.v     v12, (%[dst_v])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_u], %[dst_u], %[vl]     \n"
      "add         %[dst_v], %[dst_v], %[vl]     \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_uv], %[src_uv], %[vl]   \n"
      "bgtz        %[w], 1b                      \n"
      : [src_uv] "+r"(src_uv),   // %[src_uv]
        [dst_u] "+r"(dst_u),     // %[dst_u]
        [dst_v] "+r"(dst_v),     // %[dst_v]
        [w] "+r"(w),             // %[w]
        [vl] "=&r"(vl)           // %[vl]
      : [shift] "r"(16 - depth)  // %[shift]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
}
#endif

#ifdef HAS_MERGEUVROW_RVV
void MergeUVRow_RVV(const uint8_t* src_u,
                    const uint8_t* src_v,
                    uint8_t* dst_uv,
                    int width) {
  size_t vl;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "vle8.v      v8, (%[src_u])                \n"
      "vle8.v      v12, (%[src_v])               \n"
      "vsseg2e8.v  v8, (%[dst_uv])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_uv], %[dst_uv], %[vl]   \n"
      "bgtz        %[w], 1b                      \n"
      : [src_u] "+r"(src_u),    // %[src_u]
        [src_v] "+r"(src_v),    // %[src_v]
        [dst_uv] "+r"(dst_uv),  // %[dst_uv]
        [w] "+r"(width),        // %[w]
        [vl] "=&r"(vl)          // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
#else
  size_t vl2;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "vle8.v      v0, (%[src_u])                \n"
      "vle8.v      v4, (%[src_v])                \n"
      "vwaddu.vv   v8, v0, v4                    \n"
      "vwmaccu.vx  v8, %[c255], v4               \n"
      "slli        %[vl2], %[vl], 1              \n"
      "vsetvli     zero, %[vl2], e8, m8, ta, ma  \n"
      "vse8.v      v8, (%[dst_uv])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "add         %[dst_uv], %[dst_uv], %[vl2]  \n"
      "bgtz        %[w], 1b                      \n"
      : [src_u] "+r"(src_u),    // %[src_u]
        [src_v] "+r"(src_v),    // %[src_v]
        [dst_uv] "+r"(dst_uv),  // %[dst_uv]
        [w] "+r"(width),        // %[w]
        [vl] "=&r"(vl),         // %[vl]
        [vl2] "=&r"(vl2)        // %[vl2]
      : [c255] "r"(255)         // %[c255]
      : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7",
        "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15");
#endif
}
#endif

#ifdef HAS_MERGEUVROW_16_RVV
void MergeUVRow_16_RVV(const uint16_t* src_u,
                       const uint16_t* src_v,
                       uint16_t* dst_uv,
                       int depth,
                       int width) {
  size_t w = (size_t)width;
  size_t vl;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "vle16.v     v8, (%[src_u])                \n"
      "vle16.v     v12, (%[src_v])               \n"
      "vsll.vx     v8, v8, %[shift]              \n"
      "vsll.vx     v12, v12, %[shift]            \n"
      "vsseg2e16.v v8, (%[dst_uv])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_uv], %[dst_uv], %[vl]   \n"
      "bgtz        %[w], 1b                      \n"
      : [src_u] "+r"(src_u),     // %[src_u]
        [src_v] "+r"(src_v),     // %[src_v]
        [dst_uv] "+r"(dst_uv),   // %[dst_uv]
        [w] "+r"(w),             // %[w]
        [vl] "=&r"(vl)           // %[vl]
      : [shift] "r"(16 - depth)  // %[shift]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
#else
  size_t vl2;
  // Interleave by widening: u + v * 65536 = (u + v) + v * 0xffff.
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "vle16.v     v0, (%[src_u])                \n"
      "vle16.v     v4, (%[src_v])                \n"
      "vsll.vx     v0, v0, %[shift]              \n"
      "vsll.vx     v4, v4, %[shift]              \n"
      "vwaddu.vv   v8, v0, v4                    \n"
      "vwmaccu.vx  v8, %[cffff], v4              \n"
      "slli        %[vl2], %[vl], 1              \n"
      "vsetvli     zero, %[vl2], e16, m8, ta, ma \n"
      "vse16.v     v8, (%[dst_uv])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_u], %[src_u], %[vl2]    \n"
      "add         %[src_v], %[src_v], %[vl2]    \n"
      "slli        %[vl2], %[vl2], 1             \n"
      "add         %[dst_uv], %[dst_uv], %[vl2]  \n"
      "bgtz        %[w], 1b                      \n"
      : [src_u] "+r"(src_u),      // %[src_u]
        [src_v] "+r"(src_v),      // %[src_v]
        [dst_uv] "+r"(dst_uv),    // %[dst_uv]
        [w] "+r"(w),              // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [vl2] "=&r"(vl2)          // %[vl2]
      : [shift] "r"(16 - depth),  // %[shift]
        [cffff] "r"(0xffff)       // %[cffff]
      : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7",
        "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15");
#endif
}
#endif

#ifdef HAS_MERGEXR30ROW_RVV
void MergeXR30Row_RVV(const uint16_t* src_r,
                      const uint16_t* src_g,
                      const uint16_t* src_b,
                      uint8_t* dst_ar30,
                      int depth,
                      int width) {
  size_t w = (size_t)width;
  size_t vl;
  // AR30 is built as two 16 bit halves:
  //   low  = b | g << 10
  //   high = g >> 6 | r << 4 | 0xc000
#if defined(LIBYUV_USE_VLSEG)
  if ((uintptr_t)dst_ar30 & 1) {
    MergeXR30Row_C(src_r, src_g, src_b, dst_ar30, depth, width);
    return;
  }
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "vle16.v     v8, (%[src_b])                \n"
      "vle16.v     v12, (%[src_g])               \n"
      "vle16.v     v16, (%[src_r])               \n"
      "vsrl.vx     v8, v8, %[shift]              \n"
      "vsrl.vx     v12, v12, %[shift]            \n"
      "vsrl.vx     v16, v16, %[shift]            \n"
      "vminu.vx    v8, v8, %[c1023]              \n"
      "vminu.vx    v12, v12, %[c1023]            \n"
      "vminu.vx    v16, v16, %[c1023]            \n"
      "vsll.vi     v20, v12, 10                  \n"
      "vsrl.vi     v12, v12, 6                   \n"
      "vsll.vi     v16, v16, 4                   \n"
      "vor.vv      v8, v8, v20                   \n"
      "vor.vv      v12, v12, v16                 \n"
      "vor.vx      v12, v12, %[cc000]            \n"
      "vsseg2e16.v v8, (%[dst_ar30])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_r], %[src_r], %[vl]     \n"
      "add         %[src_g], %[src_g], %[vl]     \n"
      "add         %[src_b], %[src_b], %[vl]     \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_ar30], %[dst_ar30], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_r] "+r"(src_r),        // %[src_r]
        [src_g] "+r"(src_g),        // %[src_g]
        [src_b] "+r"(src_b),        // %[src_b]
        [dst_ar30] "+r"(dst_ar30),  // %[dst_ar30]
        [w] "+r"(w),                // %[w]
        [vl] "=&r"(vl)              // %[vl]
      : [shift] "r"(depth - 10),    // %[shift]
        [c1023] "r"(1023),          // %[c1023]
        [cc000] "r"(0xc000)         // %[cc000]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23");
#else
  size_t vl2;
  // Interleave by widening: low + high * 65536 = (low + high) + high * 0xffff.
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "vle16.v     v8, (%[src_b])                \n"
      "vle16.v     v12, (%[src_g])               \n"
      "vle16.v     v16, (%[src_r])               \n"
      "vsrl.vx     v8, v8, %[shift]              \n"
      "vsrl.vx     v12, v12, %[shift]            \n"
      "vsrl.vx     v16, v16, %[shift]            \n"
      "vminu.vx    v8, v8, %[c1023]              \n"
      "vminu.vx    v12, v12, %[c1023]            \n"
      "vminu.vx    v16, v16, %[c1023]            \n"
      "vsll.vi     v20, v12, 10                  \n"
      "vsrl.vi     v12, v12, 6                   \n"
      "vsll.vi     v16, v16, 4                   \n"
      "vor.vv      v8, v8, v20                   \n"
      "vor.vv      v12, v12, v16                 \n"
      "vor.vx      v12, v12, %[cc000]            \n"
      "vwaddu.vv   v24, v8, v12                  \n"
      "vwmaccu.vx  v24, %[cffff], v12            \n"
      "slli        %[vl2], %[vl], 2              \n"
      "vsetvli     zero, %[vl2], e8, m8, ta, ma  \n"
      "vse8.v      v24, (%[dst_ar30])            \n"
      "add         %[dst_ar30], %[dst_ar30], %[vl2]\n"
      "srli        %[vl2], %[vl2], 1             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_r], %[src_r], %[vl2]    \n"
      "add         %[src_g], %[src_g], %[vl2]    \n"
      "add         %[src_b], %[src_b], %[vl2]    \n"
      "bgtz        %[w], 1b                      \n"
      : [src_r] "+r"(src_r),        // %[src_r]
        [src_g] "+r"(src_g),        // %[src_g]
        [src_b] "+r"(src_b),        // %[src_b]
        [dst_ar30] "+r"(dst_ar30),  // %[dst_ar30]
        [w] "+r"(w),                // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [vl2] "=&r"(vl2)            // %[vl2]
      : [shift] "r"(depth - 10),    // %[shift]
        [c1023] "r"(1023),          // %[c1023]
        [cc000] "r"(0xc000),        // %[cc000]
        [cffff] "r"(0xffff)         // %[cffff]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24",
        "v25", "v26", "v27", "v28", "v29", "v30", "v31");
#endif
}
#endif

#ifdef HAS_MERGEAR64ROW_RVV
void MergeAR64Row_RVV(const uint16_t* src_r,
                      const uint16_t* src_g,
                      const uint16_t* src_b,
                      const uint16_t* src_a,
                      uint16_t* dst_ar64,
                      int depth,
                      int width) {
  size_t w = (size_t)width;
  size_t vl;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e16, m2, ta, ma  \n"
      "vle16.v     v8, (%[src_b])                \n"
      "vle16.v     v10, (%[src_g])               \n"
      "vle16.v     v12, (%[src_r])               \n"
      "vle16.v     v14, (%[src_a])               \n"
      "vminu.vx    v8, v8, %[max]                \n"
      "vminu.vx    v10, v10, %[max]              \n"
      "vminu.vx    v12, v12, %[max]              \n"
      "vminu.vx    v14, v14, %[max]              \n"
      "vsll.vx     v8, v8, %[shift]              \n"
      "vsll.vx     v10, v10, %[shift]            \n"
      "vsll.vx     v12, v12, %[shift]            \n"
      "vsll.vx     v14, v14, %[shift]            \n"
      "vsseg4e16.v v8, (%[dst_ar64])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_r], %[src_r], %[vl]     \n"
      "add         %[src_g], %[src_g], %[vl]     \n"
      "add         %[src_b], %[src_b], %[vl]     \n"
      "add         %[src_a], %[src_a], %[vl]     \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_ar64], %[dst_ar64], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_r] "+r"(src_r),         // %[src_r]
        [src_g] "+r"(src_g),         // %[src_g]
        [src_b] "+r"(src_b),         // %[src_b]
        [src_a] "+r"(src_a),         // %[src_a]
        [dst_ar64] "+r"(dst_ar64),   // %[dst_ar64]
        [w] "+r"(w),                 // %[w]
        [vl] "=&r"(vl)               // %[vl]
      : [shift] "r"(16 - depth),     // %[shift]
        [max] "r"((1 << depth) - 1)  // %[max]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
}
#endif

#ifdef HAS_MERGEXR64ROW_RVV
void MergeXR64Row_RVV(const uint16_t* src_r,
                      const uint16_t* src_g,
                      const uint16_t* src_b,
                      uint16_t* dst_ar64,
                      int depth,
                      int width) {
  size_t w = (size_t)width;
  size_t vl;
  asm volatile(
      "vsetvli     %[vl], %[w], e16, m2, ta, ma  \n"
      "vmv.v.i     v14, -1                       \n"

      "1:                                        \n"
      "vle16.v     v8, (%[src_b])                \n"
      "vle16.v     v10, (%[src_g])               \n"
      "vle16.v     v12, (%[src_r])               \n"
      "vminu.vx    v8, v8, %[max]                \n"
      "vminu.vx    v10, v10, %[max]              \n"
      "vminu.vx    v12, v12, %[max]              \n"
      "vsll.vx     v8, v8, %[shift]              \n"
      "vsll.vx     v10, v10, %[shift]            \n"
      "vsll.vx     v12, v12, %[shift]            \n"
      "vsseg4e16.v v8, (%[dst_ar64])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_r], %[src_r], %[vl]     \n"
      "add         %[src_g], %[src_g], %[vl]     \n"
      "add         %[src_b], %[src_b], %[vl]     \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst_ar64], %[dst_ar64], %[vl]\n"
      "vsetvli     %[vl], %[w], e16, m2, ta, ma  \n"
      "bgtz        %[w], 1b                      \n"
      : [src_r] "+r"(src_r),         // %[src_r]
        [src_g] "+r"(src_g),         // %[src_g]
        [src_b] "+r"(src_b),         // %[src_b]
        [dst_ar64] "+r"(dst_ar64),   // %[dst_ar64]
        [w] "+r"(w),                 // %[w]
        [vl] "=&r"(vl)               // %[vl]
      : [shift] "r"(16 - depth),     // %[shift]
        [max] "r"((1 << depth) - 1)  // %[max]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
}
#endif

#ifdef HAS_MERGEARGB16TO8ROW_RVV
// vnclipu shifts right and saturates to 8 bits. vxrm is set to round-down
// (truncate) to match the C version and restored on exit.
void MergeARGB16To8Row_RVV(const uint16_t* src_r,
                           const uint16_t* src_g,
                           const uint16_t* src_b,
                           const uint16_t* src_a,
                           uint8_t* dst_argb,
                           int depth,
                           int width) {
  size_t w = (size_t)width;
  size_t vl, vxrm;
  asm volatile(
      "csrr        %[vxrm], vxrm                 \n"
      "csrwi       vxrm, 2                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vle16.v     v0, (%[src_b])                \n"
      "vle16.v     v4, (%[src_g])                \n"
      "vle16.v     v8, (%[src_r])                \n"
      "vle16.v     v12, (%[src_a])               \n"
      "vnclipu.wx  v24, v0, %[shift]             \n"
      "vnclipu.wx  v26, v4, %[shift]             \n"
      "vnclipu.wx  v28, v8, %[shift]             \n"
      "vnclipu.wx  v30, v12, %[shift]            \n"  //
      STOREARGB                                       //
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_r], %[src_r], %[vl]     \n"
      "add         %[src_g], %[src_g], %[vl]     \n"
      "add         %[src_b], %[src_b], %[vl]     \n"
      "add         %[src_a], %[src_a], %[vl]     \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      "csrw        vxrm, %[vxrm]                 \n"
      : [src_r] "+r"(src_r),        // %[src_r]
        [src_g] "+r"(src_g),        // %[src_g]
        [src_b] "+r"(src_b),        // %[src_b]
        [src_a] "+r"(src_a),        // %[src_a]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(w),                // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [vxrm] "=&r"(vxrm)          // %[vxrm]
      : [shift] "r"(depth - 8),     // %[shift]
        [kff] "r"(-1L)              // %[kff]
      : "memory", RVV_VL_CLOBBER ZIPARGB_REGS, "v24", "v25", "v26", "v27",
        "v28", "v29", "v30", "v31");
}
#endif

#ifdef HAS_MERGEXRGB16TO8ROW_RVV
void MergeXRGB16To8Row_RVV(const uint16_t* src_r,
                           const uint16_t* src_g,
                           const uint16_t* src_b,
                           uint8_t* dst_argb,
                           int depth,
                           int width) {
  size_t w = (size_t)width;
  size_t vl, vxrm;
  asm volatile(
      "csrr        %[vxrm], vxrm                 \n"
      "csrwi       vxrm, 2                       \n"
      "vsetvli     zero, %[w], e8, m2, ta, ma    \n"
      "vmv.v.i     v30, -1                       \n"

      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vle16.v     v0, (%[src_b])                \n"
      "vle16.v     v4, (%[src_g])                \n"
      "vle16.v     v8, (%[src_r])                \n"
      "vnclipu.wx  v24, v0, %[shift]             \n"
      "vnclipu.wx  v26, v4, %[shift]             \n"
      "vnclipu.wx  v28, v8, %[shift]             \n"  //
      STOREARGB                                       //
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_r], %[src_r], %[vl]     \n"
      "add         %[src_g], %[src_g], %[vl]     \n"
      "add         %[src_b], %[src_b], %[vl]     \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      "csrw        vxrm, %[vxrm]                 \n"
      : [src_r] "+r"(src_r),        // %[src_r]
        [src_g] "+r"(src_g),        // %[src_g]
        [src_b] "+r"(src_b),        // %[src_b]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(w),                // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [vxrm] "=&r"(vxrm)          // %[vxrm]
      : [shift] "r"(depth - 8),     // %[shift]
        [kff] "r"(-1L)              // %[kff]
      : "memory", RVV_VL_CLOBBER ZIPARGB_REGS, "v24", "v25", "v26", "v27",
        "v28", "v29", "v30", "v31");
}
#endif

#ifdef HAS_HALFROW_RVV
void HalfRow_RVV(const uint8_t* src_uv,
                 ptrdiff_t src_uv_stride,
                 uint8_t* dst_uv,
                 int width) {
  const uint8_t* src_uv1 = src_uv + src_uv_stride;
  size_t w = (size_t)width;
  size_t vl;
  asm volatile(
      "csrwi       vxrm, 0                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "vle8.v      v8, (%[src_uv])               \n"
      "vle8.v      v12, (%[src_uv1])             \n"
      "vaaddu.vv   v8, v8, v12                   \n"
      "vse8.v      v8, (%[dst_uv])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_uv], %[src_uv], %[vl]   \n"
      "add         %[src_uv1], %[src_uv1], %[vl] \n"
      "add         %[dst_uv], %[dst_uv], %[vl]   \n"
      "bgtz        %[w], 1b                      \n"
      : [src_uv] "+r"(src_uv),    // %[src_uv]
        [src_uv1] "+r"(src_uv1),  // %[src_uv1]
        [dst_uv] "+r"(dst_uv),    // %[dst_uv]
        [w] "+r"(w),              // %[w]
        [vl] "=&r"(vl)            // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
}
#endif

#ifdef HAS_HALFROW_16_RVV
void HalfRow_16_RVV(const uint16_t* src_uv,
                    ptrdiff_t src_uv_stride,
                    uint16_t* dst_uv,
                    int width) {
  const uint16_t* src_uv1 = src_uv + src_uv_stride;
  int vl;
  asm volatile(
      "csrwi       vxrm, 0                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "vle16.v     v8, (%[src_uv])               \n"
      "vle16.v     v12, (%[src_uv1])             \n"
      "vaaddu.vv   v8, v8, v12                   \n"
      "vse16.v     v8, (%[dst_uv])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_uv], %[src_uv], %[vl]   \n"
      "add         %[src_uv1], %[src_uv1], %[vl] \n"
      "add         %[dst_uv], %[dst_uv], %[vl]   \n"
      "bgtz        %[w], 1b                      \n"
      : [src_uv] "+r"(src_uv),    // %[src_uv]
        [src_uv1] "+r"(src_uv1),  // %[src_uv1]
        [dst_uv] "+r"(dst_uv),    // %[dst_uv]
        [w] "+r"(width),          // %[w]
        [vl] "=&r"(vl)            // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
}
#endif

#ifdef HAS_HALFWIDTHROW_RVV
void HalfWidthRow_RVV(const uint8_t* src_ptr, uint8_t* dst_ptr, int width) {
  int vl;
  // Load bytes, then view them as 16 bit pairs.  A 16 bit load would need an
  // aligned src_ptr.
  asm volatile(
      "csrwi       vxrm, 0                        \n"
      "1:                                         \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma    \n"
      "sub         %[w], %[w], %[vl]              \n"
      "slli        %[vl], %[vl], 1                \n"
      "vsetvli     zero, %[vl], e8, m4, ta, ma    \n"
      "vle8.v      v8, (%[src_ptr])               \n"
      "add         %[src_ptr], %[src_ptr], %[vl]  \n"
      "srli        %[vl], %[vl], 1                \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma    \n"
      "vnsrl.wi    v16, v8, 0                     \n"
      "vnsrl.wi    v18, v8, 8                     \n"
      "vaaddu.vv   v16, v16, v18                  \n"
      "vse8.v      v16, (%[dst_ptr])              \n"
      "add         %[dst_ptr], %[dst_ptr], %[vl]  \n"
      "bgtz        %[w], 1b                       \n"
      : [w] "+r"(width),          // %[w]
        [src_ptr] "+r"(src_ptr),  // %[src_ptr]
        [dst_ptr] "+r"(dst_ptr),  // %[dst_ptr]
        [vl] "=&r"(vl)            // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v16",
        "v17", "v18", "v19");
}

void HalfWidthRow_Odd_RVV(const uint8_t* src_ptr, uint8_t* dst_ptr, int width) {
  width -= 1;
  if (width > 0) {
    HalfWidthRow_RVV(src_ptr, dst_ptr, width);
    src_ptr += (ptrdiff_t)width * 2;
    dst_ptr += width;
  }
  dst_ptr[0] = src_ptr[0];
}
#endif

#ifdef HAS_HALFWIDTHROW_16_RVV
void HalfWidthRow_16_RVV(const uint16_t* src_ptr,
                         uint16_t* dst_ptr,
                         int width) {
  int vl;
  asm volatile(
      "csrwi       vxrm, 0                        \n"
      "1:                                         \n"
      "vsetvli     %[vl], %[w], e16, m2, ta, ma   \n"
      "sub         %[w], %[w], %[vl]              \n"
      "slli        %[vl], %[vl], 1                \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma   \n"
      "vle16.v     v8, (%[src_ptr])               \n"
      "slli        %[vl], %[vl], 1                \n"
      "add         %[src_ptr], %[src_ptr], %[vl]  \n"
      "srli        %[vl], %[vl], 2                \n"
      "vsetvli     zero, %[vl], e16, m2, ta, ma   \n"
      "vnsrl.wi    v16, v8, 0                     \n"
      "vnsrl.wi    v18, v8, 16                    \n"
      "vaaddu.vv   v16, v16, v18                  \n"
      "vse16.v     v16, (%[dst_ptr])              \n"
      "slli        %[vl], %[vl], 1                \n"
      "add         %[dst_ptr], %[dst_ptr], %[vl]  \n"
      "bgtz        %[w], 1b                       \n"
      : [w] "+r"(width),          // %[w]
        [src_ptr] "+r"(src_ptr),  // %[src_ptr]
        [dst_ptr] "+r"(dst_ptr),  // %[dst_ptr]
        [vl] "=&r"(vl)            // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v16",
        "v17", "v18", "v19");
}

void HalfWidthRow_16_Odd_RVV(const uint16_t* src_ptr,
                             uint16_t* dst_ptr,
                             int width) {
  width -= 1;
  if (width > 0) {
    HalfWidthRow_16_RVV(src_ptr, dst_ptr, width);
    src_ptr += (ptrdiff_t)width * 2;
    dst_ptr += width;
  }
  dst_ptr[0] = src_ptr[0];
}
#endif

#ifdef HAS_HALFWIDTHUVROW_RVV
void HalfWidthUVRow_RVV(const uint8_t* src_uv, uint8_t* dst_uv, int width) {
  int vl;
  asm volatile(
      "csrwi       vxrm, 0                        \n"
      "1:                                         \n"
      "vsetvli     %[vl], %[w], e16, m2, ta, ma   \n"
      "sub         %[w], %[w], %[vl]              \n"
      "slli        %[vl], %[vl], 2                \n"
      "vsetvli     zero, %[vl], e8, m4, ta, ma    \n"
      "vle8.v      v8, (%[src_uv])                \n"
      "add         %[src_uv], %[src_uv], %[vl]    \n"
      "srli        %[vl], %[vl], 2                \n"
      "vsetvli     zero, %[vl], e16, m2, ta, ma   \n"
      "vnsrl.wi    v16, v8, 0                     \n"
      "vnsrl.wi    v18, v8, 16                    \n"
      "slli        %[vl], %[vl], 1                \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma    \n"
      "vaaddu.vv   v16, v16, v18                  \n"
      "vse8.v      v16, (%[dst_uv])               \n"
      "add         %[dst_uv], %[dst_uv], %[vl]    \n"
      "bgtz        %[w], 1b                       \n"
      : [w] "+r"(width),        // %[w]
        [src_uv] "+r"(src_uv),  // %[src_uv]
        [dst_uv] "+r"(dst_uv),  // %[dst_uv]
        [vl] "=&r"(vl)          // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v16",
        "v17", "v18", "v19");
}

void HalfWidthUVRow_Odd_RVV(const uint8_t* src_uv, uint8_t* dst_uv, int width) {
  width -= 1;
  if (width > 0) {
    HalfWidthUVRow_RVV(src_uv, dst_uv, width);
    src_uv += (ptrdiff_t)width * 4;
    dst_uv += (ptrdiff_t)width * 2;
  }
  dst_uv[0] = src_uv[0];
  dst_uv[1] = src_uv[1];
}
#endif

#ifdef HAS_HALFWIDTHUVROW_16_RVV
void HalfWidthUVRow_16_RVV(const uint16_t* src_uv,
                           uint16_t* dst_uv,
                           int width) {
  int vl;
#ifdef __riscv_zve64x
  asm volatile(
      "csrwi       vxrm, 0                        \n"
      "1:                                         \n"
      "vsetvli     %[vl], %[w], e32, m4, ta, ma   \n"
      "sub         %[w], %[w], %[vl]              \n"
      "slli        %[vl], %[vl], 2                \n"
      "vsetvli     zero, %[vl], e16, m8, ta, ma   \n"
      "vle16.v     v8, (%[src_uv])                \n"
      "slli        %[vl], %[vl], 1                \n"
      "add         %[src_uv], %[src_uv], %[vl]    \n"
      "srli        %[vl], %[vl], 3                \n"
      "vsetvli     zero, %[vl], e32, m4, ta, ma   \n"
      "vnsrl.wi    v16, v8, 0                     \n"
      "vnsrl.wx    v20, v8, %[c32]                \n"
      "slli        %[vl], %[vl], 1                \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma   \n"
      "vaaddu.vv   v16, v16, v20                  \n"
      "vse16.v     v16, (%[dst_uv])               \n"
      "slli        %[vl], %[vl], 1                \n"
      "add         %[dst_uv], %[dst_uv], %[vl]    \n"
      "bgtz        %[w], 1b                       \n"
      : [w] "+r"(width),        // %[w]
        [src_uv] "+r"(src_uv),  // %[src_uv]
        [dst_uv] "+r"(dst_uv),  // %[dst_uv]
        [vl] "=&r"(vl)          // %[vl]
      : [c32] "r"(32)           // %[c32]
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22",
        "v23");
#else
  asm volatile(
      "csrwi       vxrm, 0                        \n"
      "1:                                         \n"
      "vsetvli     %[vl], %[w], e16, m2, ta, ma   \n"
      "vlseg4e16.v v8, (%[src_uv])                \n"
      "sub         %[w], %[w], %[vl]              \n"
      "vaaddu.vv   v8, v8, v12                    \n"
      "vaaddu.vv   v10, v10, v14                  \n"
      "vsseg2e16.v v8, (%[dst_uv])                \n"
      "slli        %[vl], %[vl], 2                \n"
      "add         %[dst_uv], %[dst_uv], %[vl]    \n"
      "slli        %[vl], %[vl], 1                \n"
      "add         %[src_uv], %[src_uv], %[vl]    \n"
      "bgtz        %[w], 1b                       \n"
      : [w] "+r"(width),        // %[w]
        [src_uv] "+r"(src_uv),  // %[src_uv]
        [dst_uv] "+r"(dst_uv),  // %[dst_uv]
        [vl] "=&r"(vl)          // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
#endif
}

void HalfWidthUVRow_16_Odd_RVV(const uint16_t* src_uv,
                               uint16_t* dst_uv,
                               int width) {
  width -= 1;
  if (width > 0) {
    HalfWidthUVRow_16_RVV(src_uv, dst_uv, width);
    src_uv += (ptrdiff_t)width * 4;
    dst_uv += (ptrdiff_t)width * 2;
  }
  dst_uv[0] = src_uv[0];
  dst_uv[1] = src_uv[1];
}
#endif

#ifdef HAS_HALFBOXROW_RVV
void HalfBoxRow_RVV(const uint8_t* src_ptr,
                    ptrdiff_t src_stride,
                    uint8_t* dst_ptr,
                    int width) {
  const uint8_t* t = src_ptr + src_stride;
  int vl;
  asm volatile(
      "1:                                         \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma    \n"
      "sub         %[w], %[w], %[vl]              \n"
      "slli        %[vl], %[vl], 1                \n"
      "vsetvli     zero, %[vl], e8, m4, ta, ma    \n"
      "vle8.v      v8, (%[s])                     \n"
      "vle8.v      v12, (%[t])                    \n"
      "add         %[s], %[s], %[vl]              \n"
      "add         %[t], %[t], %[vl]              \n"
      "srli        %[vl], %[vl], 1                \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma    \n"
      "vnsrl.wi    v16, v8, 0                     \n"
      "vnsrl.wi    v18, v8, 8                     \n"
      "vnsrl.wi    v20, v12, 0                    \n"
      "vnsrl.wi    v22, v12, 8                    \n"
      "vwaddu.vx   v8, v16, %[c2]                 \n"
      "vwaddu.wv   v8, v8, v18                    \n"
      "vwaddu.wv   v8, v8, v20                    \n"
      "vwaddu.wv   v8, v8, v22                    \n"
      "vnsrl.wi    v16, v8, 2                     \n"
      "vse8.v      v16, (%[dst])                  \n"
      "add         %[dst], %[dst], %[vl]          \n"
      "bgtz        %[w], 1b                       \n"
      : [w] "+r"(width),      // %[w]
        [s] "+r"(src_ptr),    // %[s]
        [t] "+r"(t),          // %[t]
        [dst] "+r"(dst_ptr),  // %[dst]
        [vl] "=&r"(vl)        // %[vl]
      : [c2] "r"(2)           // %[c2]
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22",
        "v23");
}

void HalfBoxRow_Odd_RVV(const uint8_t* src_ptr,
                        ptrdiff_t src_stride,
                        uint8_t* dst_ptr,
                        int width) {
  width -= 1;
  if (width > 0) {
    HalfBoxRow_RVV(src_ptr, src_stride, dst_ptr, width);
    src_ptr += (ptrdiff_t)width * 2;
    dst_ptr += width;
  }
  const uint8_t* t = src_ptr + src_stride;
  dst_ptr[0] = (uint8_t)((src_ptr[0] + t[0] + 1) >> 1);
}
#endif

#ifdef HAS_HALFBOXROW_16_RVV
void HalfBoxRow_16_RVV(const uint16_t* src_ptr,
                       ptrdiff_t src_stride,
                       uint16_t* dst_ptr,
                       int width) {
  const uint16_t* t = src_ptr + src_stride;
  int vl;
  asm volatile(
      "1:                                         \n"
      "vsetvli     %[vl], %[w], e16, m2, ta, ma   \n"
      "sub         %[w], %[w], %[vl]              \n"
      "slli        %[vl], %[vl], 1                \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma   \n"
      "vle16.v     v8, (%[s])                     \n"
      "vle16.v     v12, (%[t])                    \n"
      "slli        %[vl], %[vl], 1                \n"
      "add         %[s], %[s], %[vl]              \n"
      "add         %[t], %[t], %[vl]              \n"
      "srli        %[vl], %[vl], 2                \n"
      "vsetvli     zero, %[vl], e16, m2, ta, ma   \n"
      "vnsrl.wi    v16, v8, 0                     \n"
      "vnsrl.wi    v18, v8, 16                    \n"
      "vnsrl.wi    v20, v12, 0                    \n"
      "vnsrl.wi    v22, v12, 16                   \n"
      "vwaddu.vx   v8, v16, %[c2]                 \n"
      "vwaddu.wv   v8, v8, v18                    \n"
      "vwaddu.wv   v8, v8, v20                    \n"
      "vwaddu.wv   v8, v8, v22                    \n"
      "vnsrl.wi    v16, v8, 2                     \n"
      "vse16.v     v16, (%[dst])                  \n"
      "slli        %[vl], %[vl], 1                \n"
      "add         %[dst], %[dst], %[vl]          \n"
      "bgtz        %[w], 1b                       \n"
      : [w] "+r"(width),      // %[w]
        [s] "+r"(src_ptr),    // %[s]
        [t] "+r"(t),          // %[t]
        [dst] "+r"(dst_ptr),  // %[dst]
        [vl] "=&r"(vl)        // %[vl]
      : [c2] "r"(2)           // %[c2]
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22",
        "v23");
}

void HalfBoxRow_16_Odd_RVV(const uint16_t* src_ptr,
                           ptrdiff_t src_stride,
                           uint16_t* dst_ptr,
                           int width) {
  width -= 1;
  if (width > 0) {
    HalfBoxRow_16_RVV(src_ptr, src_stride, dst_ptr, width);
    src_ptr += (ptrdiff_t)width * 2;
    dst_ptr += width;
  }
  const uint16_t* t = src_ptr + src_stride;
  dst_ptr[0] = (uint16_t)(((uint32_t)src_ptr[0] + (uint32_t)t[0] + 1u) >> 1);
}
#endif

#ifdef HAS_HALFBOXUVROW_RVV
void HalfBoxUVRow_RVV(const uint8_t* src_uv,
                      ptrdiff_t src_stride_uv,
                      uint8_t* dst_uv,
                      int width) {
  const uint8_t* t_uv = src_uv + src_stride_uv;
  int vl;
  asm volatile(
      "1:                                         \n"
      "vsetvli     %[vl], %[w], e16, m2, ta, ma   \n"
      "sub         %[w], %[w], %[vl]              \n"
      "slli        %[vl], %[vl], 2                \n"
      "vsetvli     zero, %[vl], e8, m4, ta, ma    \n"
      "vle8.v      v8, (%[s])                     \n"
      "vle8.v      v12, (%[t])                    \n"
      "add         %[s], %[s], %[vl]              \n"
      "add         %[t], %[t], %[vl]              \n"
      "srli        %[vl], %[vl], 2                \n"
      "vsetvli     zero, %[vl], e16, m2, ta, ma   \n"
      "vnsrl.wi    v16, v8, 0                     \n"
      "vnsrl.wi    v18, v8, 16                    \n"
      "vnsrl.wi    v20, v12, 0                    \n"
      "vnsrl.wi    v22, v12, 16                   \n"
      "slli        %[vl], %[vl], 1                \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma    \n"
      "vwaddu.vx   v8, v16, %[c2]                 \n"
      "vwaddu.wv   v8, v8, v18                    \n"
      "vwaddu.wv   v8, v8, v20                    \n"
      "vwaddu.wv   v8, v8, v22                    \n"
      "vnsrl.wi    v16, v8, 2                     \n"
      "vse8.v      v16, (%[dst_uv])               \n"
      "add         %[dst_uv], %[dst_uv], %[vl]    \n"
      "bgtz        %[w], 1b                       \n"
      : [w] "+r"(width),        // %[w]
        [s] "+r"(src_uv),       // %[s]
        [t] "+r"(t_uv),         // %[t]
        [dst_uv] "+r"(dst_uv),  // %[dst_uv]
        [vl] "=&r"(vl)          // %[vl]
      : [c2] "r"(2)             // %[c2]
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22",
        "v23");
}

void HalfBoxUVRow_Odd_RVV(const uint8_t* src_uv,
                          ptrdiff_t src_stride_uv,
                          uint8_t* dst_uv,
                          int width) {
  width -= 1;
  if (width > 0) {
    HalfBoxUVRow_RVV(src_uv, src_stride_uv, dst_uv, width);
    src_uv += (ptrdiff_t)width * 4;
    dst_uv += (ptrdiff_t)width * 2;
  }
  const uint8_t* t_uv = src_uv + src_stride_uv;
  dst_uv[0] = (uint8_t)((src_uv[0] + t_uv[0] + 1) >> 1);
  dst_uv[1] = (uint8_t)((src_uv[1] + t_uv[1] + 1) >> 1);
}
#endif

#ifdef HAS_HALFBOXUVROW_16_RVV
void HalfBoxUVRow_16_RVV(const uint16_t* src_uv,
                         ptrdiff_t src_stride_uv,
                         uint16_t* dst_uv,
                         int width) {
  const uint16_t* t_uv = src_uv + src_stride_uv;
  int vl;
#ifdef __riscv_zve64x
  asm volatile(
      "1:                                         \n"
      "vsetvli     %[vl], %[w], e32, m2, ta, ma   \n"
      "sub         %[w], %[w], %[vl]              \n"
      "slli        %[vl], %[vl], 2                \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma   \n"
      "vle16.v     v8, (%[s])                     \n"
      "vle16.v     v12, (%[t])                    \n"
      "slli        %[vl], %[vl], 1                \n"
      "add         %[s], %[s], %[vl]              \n"
      "add         %[t], %[t], %[vl]              \n"
      "srli        %[vl], %[vl], 3                \n"
      "vsetvli     zero, %[vl], e32, m2, ta, ma   \n"
      "vnsrl.wi    v16, v8, 0                     \n"
      "vnsrl.wx    v18, v8, %[c32]                \n"
      "vnsrl.wi    v20, v12, 0                    \n"
      "vnsrl.wx    v22, v12, %[c32]               \n"
      "slli        %[vl], %[vl], 1                \n"
      "vsetvli     zero, %[vl], e16, m2, ta, ma   \n"
      "vwaddu.vx   v8, v16, %[c2]                 \n"
      "vwaddu.wv   v8, v8, v18                    \n"
      "vwaddu.wv   v8, v8, v20                    \n"
      "vwaddu.wv   v8, v8, v22                    \n"
      "vnsrl.wi    v16, v8, 2                     \n"
      "vse16.v     v16, (%[dst_uv])               \n"
      "slli        %[vl], %[vl], 1                \n"
      "add         %[dst_uv], %[dst_uv], %[vl]    \n"
      "bgtz        %[w], 1b                       \n"
      : [w] "+r"(width),        // %[w]
        [s] "+r"(src_uv),       // %[s]
        [t] "+r"(t_uv),         // %[t]
        [dst_uv] "+r"(dst_uv),  // %[dst_uv]
        [vl] "=&r"(vl)          // %[vl]
      : [c2] "r"(2),            // %[c2]
        [c32] "r"(32)           // %[c32]
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22",
        "v23");
#else
  asm volatile(
      "1:                                         \n"
      "vsetvli     %[vl], %[w], e16, m1, ta, ma   \n"
      "vlseg4e16.v v16, (%[s])                    \n"
      "vlseg4e16.v v20, (%[t])                    \n"
      "sub         %[w], %[w], %[vl]              \n"
      "vwaddu.vx   v8, v16, %[c2]                 \n"
      "vwaddu.vx   v10, v17, %[c2]                \n"
      "vwaddu.wv   v8, v8, v18                    \n"
      "vwaddu.wv   v10, v10, v19                  \n"
      "vwaddu.wv   v8, v8, v20                    \n"
      "vwaddu.wv   v10, v10, v21                  \n"
      "vwaddu.wv   v8, v8, v22                    \n"
      "vwaddu.wv   v10, v10, v23                  \n"
      "vnsrl.wi    v16, v8, 2                     \n"
      "vnsrl.wi    v17, v10, 2                    \n"
      "vsseg2e16.v v16, (%[dst_uv])               \n"
      "slli        %[vl], %[vl], 2                \n"
      "add         %[dst_uv], %[dst_uv], %[vl]    \n"
      "slli        %[vl], %[vl], 1                \n"
      "add         %[s], %[s], %[vl]              \n"
      "add         %[t], %[t], %[vl]              \n"
      "bgtz        %[w], 1b                       \n"
      : [w] "+r"(width),        // %[w]
        [s] "+r"(src_uv),       // %[s]
        [t] "+r"(t_uv),         // %[t]
        [dst_uv] "+r"(dst_uv),  // %[dst_uv]
        [vl] "=&r"(vl)          // %[vl]
      : [c2] "r"(2)             // %[c2]
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v16",
        "v17", "v18", "v19", "v20", "v21", "v22", "v23");
#endif
}

void HalfBoxUVRow_16_Odd_RVV(const uint16_t* src_uv,
                             ptrdiff_t src_stride_uv,
                             uint16_t* dst_uv,
                             int width) {
  width -= 1;
  if (width > 0) {
    HalfBoxUVRow_16_RVV(src_uv, src_stride_uv, dst_uv, width);
    src_uv += (ptrdiff_t)width * 4;
    dst_uv += (ptrdiff_t)width * 2;
  }
  const uint16_t* t_uv = src_uv + src_stride_uv;
  dst_uv[0] = (uint16_t)(((uint32_t)src_uv[0] + (uint32_t)t_uv[0] + 1u) >> 1);
  dst_uv[1] = (uint16_t)(((uint32_t)src_uv[1] + (uint32_t)t_uv[1] + 1u) >> 1);
}
#endif

#ifdef HAS_HALFUVROW_RVV
void HalfUVRow_RVV(const uint8_t* src_u,
                   ptrdiff_t src_stride_u,
                   const uint8_t* src_v,
                   ptrdiff_t src_stride_v,
                   uint8_t* dst_uv,
                   int width) {
  const uint8_t* src_u1 = src_u + src_stride_u;
  const uint8_t* src_v1 = src_v + src_stride_v;
  size_t vl;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "csrwi       vxrm, 0                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "vle8.v      v8, (%[src_u])                \n"
      "vle8.v      v16, (%[src_u1])              \n"
      "vaaddu.vv   v8, v8, v16                   \n"
      "vle8.v      v12, (%[src_v])               \n"
      "vle8.v      v20, (%[src_v1])              \n"
      "vaaddu.vv   v12, v12, v20                 \n"
      "vsseg2e8.v  v8, (%[dst_uv])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_u1], %[src_u1], %[vl]   \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "add         %[src_v1], %[src_v1], %[vl]   \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_uv], %[dst_uv], %[vl]   \n"
      "bgtz        %[w], 1b                      \n"
      : [src_u] "+r"(src_u),    // %[src_u]
        [src_u1] "+r"(src_u1),  // %[src_u1]
        [src_v] "+r"(src_v),    // %[src_v]
        [src_v1] "+r"(src_v1),  // %[src_v1]
        [dst_uv] "+r"(dst_uv),  // %[dst_uv]
        [w] "+r"(width),        // %[w]
        [vl] "=&r"(vl)          // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23");
#else
  size_t vl2;
  asm volatile(
      "csrwi       vxrm, 0                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "vle8.v      v8, (%[src_u])                \n"
      "vle8.v      v16, (%[src_u1])              \n"
      "vaaddu.vv   v8, v8, v16                   \n"
      "vle8.v      v12, (%[src_v])               \n"
      "vle8.v      v20, (%[src_v1])              \n"
      "vaaddu.vv   v12, v12, v20                 \n"
      "vwaddu.vv   v16, v8, v12                  \n"
      "vwmaccu.vx  v16, %[c255], v12             \n"
      "slli        %[vl2], %[vl], 1              \n"
      "vsetvli     zero, %[vl2], e8, m8, ta, ma  \n"
      "vse8.v      v16, (%[dst_uv])              \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_u], %[src_u], %[vl]     \n"
      "add         %[src_u1], %[src_u1], %[vl]   \n"
      "add         %[src_v], %[src_v], %[vl]     \n"
      "add         %[src_v1], %[src_v1], %[vl]   \n"
      "add         %[dst_uv], %[dst_uv], %[vl2]  \n"
      "bgtz        %[w], 1b                      \n"
      : [src_u] "+r"(src_u),    // %[src_u]
        [src_u1] "+r"(src_u1),  // %[src_u1]
        [src_v] "+r"(src_v),    // %[src_v]
        [src_v1] "+r"(src_v1),  // %[src_v1]
        [dst_uv] "+r"(dst_uv),  // %[dst_uv]
        [w] "+r"(width),        // %[w]
        [vl] "=&r"(vl),         // %[vl]
        [vl2] "=&r"(vl2)        // %[vl2]
      : [c255] "r"(255)         // %[c255]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23");
#endif
}
#endif

#ifdef HAS_SWAPUVROW_RVV
void SwapUVRow_RVV(const uint8_t* src_uv, uint8_t* dst_vu, int width) {
  assert(width != 0);
  size_t vl, n;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "slli        %[n], %[vl], 1                \n"
      "vsetvli     zero, %[n], e8, m4, ta, ma    \n"
      "vle8.v      v8, (%[src_uv])               \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma  \n"
      "vsrl.vi     v12, v8, 8                    \n"
      "vsll.vi     v8, v8, 8                     \n"
      "vor.vv      v8, v8, v12                   \n"
      "vsetvli     zero, %[n], e8, m4, ta, ma    \n"
      "vse8.v      v8, (%[dst_vu])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_uv], %[src_uv], %[n]    \n"
      "add         %[dst_vu], %[dst_vu], %[n]    \n"
      "bgtz        %[w], 1b                      \n"
      : [src_uv] "+r"(src_uv),  // %[src_uv]
        [dst_vu] "+r"(dst_vu),  // %[dst_vu]
        [w] "+r"(width),        // %[w]
        [vl] "=&r"(vl),         // %[vl]
        [n] "=&r"(n)            // %[n]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
}
#endif

// ARGB expects first 3 values to contain RGB and 4th value is ignored
#ifdef HAS_ARGBTOYMATRIXROW_RVV
void ARGBToYMatrixRow_RVV(const uint8_t* src_argb,
                          uint8_t* dst_y,
                          int width,
                          const struct ArgbConstants* c) {
  assert(width != 0);
  uint16_t add_y;
  __builtin_memcpy(&add_y, &c->kAddY, sizeof(add_y));
  size_t vl, tmp;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "vsetvli     zero, %[w], e16, m4, ta, ma   \n"
      "vmv.v.x     v8, %[add_y]                  \n"
      "lbu         %[vl], 0(%[c])                \n"
      "lbu         %[tmp], 1(%[c])               \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vmv.v.x     v12, %[vl]                    \n"
      "vmv.v.x     v14, %[tmp]                   \n"
      "lbu         %[vl], 2(%[c])                \n"
      "lbu         %[tmp], 3(%[c])               \n"
      "vmv.v.x     v16, %[vl]                    \n"
      "vmv.v.x     v18, %[tmp]                   \n"

      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v24, (%[src_argb])            \n"
      "vwmulu.vv   v20, v24, v12                 \n"
      "vwmaccu.vv  v20, v14, v26                 \n"
      "vwmaccu.vv  v20, v16, v28                 \n"
      "vwmaccu.vv  v20, v18, v30                 \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vadd.vv     v20, v20, v8                  \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v24, v20, 8                   \n"
      "vse8.v      v24, (%[dst_y])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_y], %[dst_y], %[vl]     \n"
      "slli        %[tmp], %[vl], 2              \n"
      "add         %[src_argb], %[src_argb], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_y] "+r"(dst_y),        // %[dst_y]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [tmp] "=&r"(tmp)            // %[tmp]
      : [c] "r"(c),                 // %[c]
        [add_y] "r"(add_y)          // %[add_y]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24",
        "v25", "v26", "v27", "v28", "v29", "v30", "v31");
#else
  asm volatile(
      "vsetvli     zero, %[w], e16, m4, ta, ma   \n"
      "vmv.v.x     v0, %[add_y]                  \n"
      "lbu         %[vl], 0(%[c])                \n"
      "lbu         %[tmp], 1(%[c])               \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vmv.v.x     v4, %[vl]                     \n"
      "vmv.v.x     v6, %[tmp]                    \n"
      "lbu         %[vl], 2(%[c])                \n"
      "lbu         %[tmp], 3(%[c])               \n"
      "vmv.v.x     v8, %[vl]                     \n"
      "vmv.v.x     v10, %[tmp]                   \n"

      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "slli        %[tmp], %[vl], 2              \n"
      "vsetvli     zero, %[tmp], e8, m8, ta, ma  \n"
      "vle8.v      v16, (%[src_argb])            \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma  \n"
      "vnsrl.wi    v24, v16, 0                   \n"
      "vnsrl.wi    v28, v16, 16                  \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"
      "vnsrl.wi    v12, v24, 0                   \n"
      "vnsrl.wi    v14, v24, 8                   \n"
      "vnsrl.wi    v16, v28, 0                   \n"
      "vnsrl.wi    v18, v28, 8                   \n"
      "vwmulu.vv   v20, v12, v4                  \n"
      "vwmaccu.vv  v20, v6, v14                  \n"
      "vwmaccu.vv  v20, v8, v16                  \n"
      "vwmaccu.vv  v20, v10, v18                 \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma  \n"
      "vadd.vv     v20, v20, v0                  \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"
      "vnsrl.wi    v24, v20, 8                   \n"
      "vse8.v      v24, (%[dst_y])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_y], %[dst_y], %[vl]     \n"
      "add         %[src_argb], %[src_argb], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_y] "+r"(dst_y),        // %[dst_y]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [tmp] "=&r"(tmp)            // %[tmp]
      : [c] "r"(c),                 // %[c]
        [add_y] "r"(add_y)          // %[add_y]
      : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7",
        "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17",
        "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27",
        "v28", "v29", "v30", "v31");
#endif
}
#endif

#ifdef HAS_ARGBGRAYROW_RVV
void ARGBGrayRow_RVV(const uint8_t* src_argb, uint8_t* dst_argb, int width) {
  if (width <= 0) {
    return;
  }
  size_t vl, tmp;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
#if defined(LIBYUV_USE_VLSEG)
      "vlseg4e8.v  v24, (%[src_argb])            \n"
      "vwmulu.vx   v20, v24, %[k29]              \n"
      "vwmaccu.vx  v20, %[k150], v26             \n"
      "vwmaccu.vx  v20, %[k77], v28              \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vadd.vx     v20, v20, %[k128]             \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v24, v20, 8                   \n"
      "vmv.v.v     v26, v24                      \n"
      "vmv.v.v     v28, v24                      \n"
      "vsseg4e8.v  v24, (%[dst_argb])            \n"
      "slli        %[tmp], %[vl], 2              \n"
#else
      "slli        %[tmp], %[vl], 2              \n"
      "vsetvli     zero, %[tmp], e8, m8, ta, ma  \n"
      "vle8.v      v16, (%[src_argb])            \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma  \n"
      "vnsrl.wi    v24, v16, 0                   \n"
      "vnsrl.wi    v28, v16, 16                  \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"
      "vnsrl.wi    v12, v24, 0                   \n"
      "vnsrl.wi    v14, v24, 8                   \n"
      "vnsrl.wi    v16, v28, 0                   \n"
      "vwmulu.vx   v20, v12, %[k29]              \n"
      "vwmaccu.vx  v20, %[k150], v14             \n"
      "vwmaccu.vx  v20, %[k77], v16              \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vadd.vx     v20, v20, %[k128]             \n"
      "vsrl.vi     v20, v20, 8                   \n"
      "vmul.vx     v0, v20, %[k0101]             \n"
      "vand.vx     v28, v28, %[kff00]            \n"
      "vor.vv      v4, v28, v20                  \n"
      "vwaddu.vv   v8, v0, v4                    \n"
      "vwmaccu.vx  v8, %[kff], v4                \n"
      "vsetvli     zero, %[tmp], e8, m8, ta, ma  \n"
      "vse8.v      v8, (%[dst_argb])             \n"
#endif
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_argb], %[src_argb], %[tmp]\n"
      "add         %[dst_argb], %[dst_argb], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [tmp] "=&r"(tmp)            // %[tmp]
      : [k29] "r"(29L),             // %[k29]
        [k150] "r"(150L),           // %[k150]
        [k77] "r"(77L),             // %[k77]
        [k128] "r"(128L),           // %[k128]
        [k0101] "r"(0x0101L),       // %[k0101]
        [kff00] "r"(0xff00L),       // %[kff00]
        [kff] "r"(-1L)              // %[kff]
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
        "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16",
        "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26",
        "v27", "v28", "v29", "v30", "v31");
}
#endif  // HAS_ARGBGRAYROW_RVV

#ifdef HAS_ARGBSEPIAROW_RVV
void ARGBSepiaRow_RVV(uint8_t* dst_argb, int width) {
  if (width <= 0) {
    return;
  }
  size_t vl, tmp;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
#if defined(LIBYUV_USE_VLSEG)
      "vlseg4e8.v  v12, (%[dst_argb])            \n"
      "vmv.v.v     v30, v18                      \n"
      // sb = (17 * b + 68 * g + 35 * r) >> 7 (max 239, no clamp needed)
      "vwmulu.vx   v20, v12, %[k17]              \n"
      "vwmaccu.vx  v20, %[k68], v14              \n"
      "vwmaccu.vx  v20, %[k35], v16              \n"
      "vnsrl.wi    v24, v20, 7                   \n"
      // sg = clamp255((22 * b + 88 * g + 45 * r) >> 7)
      "vwmulu.vx   v20, v12, %[k22]              \n"
      "vwmaccu.vx  v20, %[k88], v14              \n"
      "vwmaccu.vx  v20, %[k45], v16              \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vsrl.vi     v20, v20, 7                   \n"
      "vminu.vx    v20, v20, %[k255]             \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v26, v20, 0                   \n"
      // sr = clamp255((24 * b + 98 * g + 50 * r) >> 7)
      "vwmulu.vx   v20, v12, %[k24]              \n"
      "vwmaccu.vx  v20, %[k98], v14              \n"
      "vwmaccu.vx  v20, %[k50], v16              \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vsrl.vi     v20, v20, 7                   \n"
      "vminu.vx    v20, v20, %[k255]             \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v28, v20, 0                   \n"
      "vsseg4e8.v  v24, (%[dst_argb])            \n"
      "slli        %[tmp], %[vl], 2              \n"
#else
      "slli        %[tmp], %[vl], 2              \n"
      "vsetvli     zero, %[tmp], e8, m8, ta, ma  \n"
      "vle8.v      v16, (%[dst_argb])            \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma  \n"
      "vnsrl.wi    v24, v16, 0                   \n"
      "vnsrl.wi    v28, v16, 16                  \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v12, v24, 0                   \n"
      "vnsrl.wi    v14, v24, 8                   \n"
      "vnsrl.wi    v16, v28, 0                   \n"
      // Compute sb, sg, sr in e16,m4 (v0, v4, v20) and pack directly without
      // narrowing to e8,m2, reusing the upper alpha byte already in v28.
      "vwmulu.vx   v0, v12, %[k17]               \n"
      "vwmaccu.vx  v0, %[k68], v14               \n"
      "vwmaccu.vx  v0, %[k35], v16               \n"
      "vwmulu.vx   v4, v12, %[k22]               \n"
      "vwmaccu.vx  v4, %[k88], v14               \n"
      "vwmaccu.vx  v4, %[k45], v16               \n"
      "vwmulu.vx   v20, v12, %[k24]              \n"
      "vwmaccu.vx  v20, %[k98], v14              \n"
      "vwmaccu.vx  v20, %[k50], v16              \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vsrl.vi     v0, v0, 7                     \n"
      "vsrl.vi     v4, v4, 7                     \n"
      "vminu.vx    v4, v4, %[k255]               \n"
      "vsll.vi     v4, v4, 8                     \n"
      "vor.vv      v0, v0, v4                    \n"
      "vsrl.vi     v20, v20, 7                   \n"
      "vminu.vx    v20, v20, %[k255]             \n"
      "vand.vx     v28, v28, %[kff00]            \n"
      "vor.vv      v4, v28, v20                  \n"
      "vwaddu.vv   v8, v0, v4                    \n"
      "vwmaccu.vx  v8, %[kff], v4                \n"
      "vsetvli     zero, %[tmp], e8, m8, ta, ma  \n"
      "vse8.v      v8, (%[dst_argb])             \n"
#endif
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_argb], %[dst_argb], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [tmp] "=&r"(tmp)            // %[tmp]
      : [k17] "r"(17L),             // %[k17]
        [k68] "r"(68L),             // %[k68]
        [k35] "r"(35L),             // %[k35]
        [k22] "r"(22L),             // %[k22]
        [k88] "r"(88L),             // %[k88]
        [k45] "r"(45L),             // %[k45]
        [k24] "r"(24L),             // %[k24]
        [k98] "r"(98L),             // %[k98]
        [k50] "r"(50L),             // %[k50]
        [k255] "r"(255L),           // %[k255]
        [kff00] "r"(0xff00L),       // %[kff00]
        [kff] "r"(-1L)              // %[kff]
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
        "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16",
        "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26",
        "v27", "v28", "v29", "v30", "v31");
}
#endif  // HAS_ARGBSEPIAROW_RVV

#ifdef HAS_RGBTOYMATRIXROW_RVV
void RGBToYMatrixRow_RVV(const uint8_t* src_rgb,
                         uint8_t* dst_y,
                         int width,
                         const struct ArgbConstants* c) {
  assert(width != 0);
  uint16_t add_y;
  __builtin_memcpy(&add_y, &c->kAddY, sizeof(add_y));
  size_t vl, tmp;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "vsetvli     zero, %[w], e16, m4, ta, ma   \n"
      "vmv.v.x     v8, %[add_y]                  \n"
      "lbu         %[vl], 0(%[c])                \n"
      "lbu         %[tmp], 1(%[c])               \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vmv.v.x     v12, %[vl]                    \n"
      "vmv.v.x     v14, %[tmp]                   \n"
      "lbu         %[vl], 2(%[c])                \n"
      "vmv.v.x     v16, %[vl]                    \n"

      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg3e8.v  v24, (%[src_rgb])             \n"
      "vwmulu.vv   v20, v28, v16                 \n"
      "vwmaccu.vv  v20, v14, v26                 \n"
      "vwmaccu.vv  v20, v12, v24                 \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vadd.vv     v20, v20, v8                  \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v18, v20, 8                   \n"
      "vse8.v      v18, (%[dst_y])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_y], %[dst_y], %[vl]     \n"
      "slli        %[tmp], %[vl], 1              \n"
      "add         %[src_rgb], %[src_rgb], %[vl] \n"
      "add         %[src_rgb], %[src_rgb], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_rgb] "+r"(src_rgb),  // %[src_rgb]
        [dst_y] "+r"(dst_y),      // %[dst_y]
        [w] "+r"(width),          // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [tmp] "=&r"(tmp)          // %[tmp]
      : [c] "r"(c),               // %[c]
        [add_y] "r"(add_y)        // %[add_y]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24",
        "v25", "v26", "v27", "v28", "v29");
#else
  size_t w = (size_t)width;
  size_t n, n2, n3;
  asm volatile(
      "vsetvli     %[n], zero, e8, mf2, ta, ma   \n"
      "li          %[tmp], 192                   \n"
      "bgeu        %[tmp], %[n], 0f              \n"
      "mv          %[n], %[tmp]                  \n"
      "0:                                        \n"
      "divu        %[n], %[n], %[c3]             \n"
      "slli        %[n2], %[n], 1                \n"
      "add         %[n3], %[n2], %[n]            \n"
      "vsetvli     zero, %[n], e16, m1, ta, ma   \n"
      "vmv.v.x     v8, %[add_y]                  \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "vid.v       v2                            \n"
      "vmul.vx     v2, v2, %[c3]                 \n"
      "vadd.vi     v3, v2, 1                     \n"
      "vadd.vi     v4, v2, 2                     \n"
      "lbu         %[vl], 0(%[c])                \n"
      "lbu         %[tmp], 1(%[c])               \n"
      "vmv.v.x     v12, %[vl]                    \n"
      "vmv.v.x     v13, %[tmp]                   \n"
      "lbu         %[vl], 2(%[c])                \n"
      "vmv.v.x     v14, %[vl]                    \n"
      "bltu        %[w], %[n2], 2f               \n"

      "1:                                        \n"
      "vsetvli     zero, %[n3], e8, mf2, ta, ma  \n"
      "vle8.v      v16, (%[src_rgb])             \n"
      "add         %[src_rgb], %[src_rgb], %[n3] \n"
      "vle8.v      v17, (%[src_rgb])             \n"
      "add         %[src_rgb], %[src_rgb], %[n3] \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "vrgather.vv v18, v16, v2                  \n"
      "vrgather.vv v19, v17, v2                  \n"
      "vrgather.vv v20, v16, v3                  \n"
      "vrgather.vv v21, v17, v3                  \n"
      "vrgather.vv v22, v16, v4                  \n"
      "vrgather.vv v23, v17, v4                  \n"
      "vwmulu.vv   v24, v22, v14                 \n"
      "vwmulu.vv   v25, v23, v14                 \n"
      "vwmaccu.vv  v24, v13, v20                 \n"
      "vwmaccu.vv  v25, v13, v21                 \n"
      "vwmaccu.vv  v24, v12, v18                 \n"
      "vwmaccu.vv  v25, v12, v19                 \n"
      "vsetvli     zero, %[n], e16, m1, ta, ma   \n"
      "vadd.vv     v24, v24, v8                  \n"
      "vadd.vv     v25, v25, v8                  \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "vnsrl.wi    v18, v24, 8                   \n"
      "vnsrl.wi    v19, v25, 8                   \n"
      "vse8.v      v18, (%[dst_y])               \n"
      "add         %[dst_y], %[dst_y], %[n]      \n"
      "vse8.v      v19, (%[dst_y])               \n"
      "add         %[dst_y], %[dst_y], %[n]      \n"
      "sub         %[w], %[w], %[n2]             \n"
      "bgeu        %[w], %[n2], 1b               \n"

      "2:                                        \n"
      "beqz        %[w], 5f                      \n"
      "3:                                        \n"
      "mv          %[vl], %[w]                   \n"
      "bltu        %[w], %[n], 4f                \n"
      "mv          %[vl], %[n]                   \n"
      "4:                                        \n"
      "slli        %[tmp], %[vl], 1              \n"
      "add         %[tmp], %[tmp], %[vl]         \n"
      "vsetvli     zero, %[tmp], e8, mf2, ta, ma \n"
      "vle8.v      v16, (%[src_rgb])             \n"
      "vsetvli     zero, %[vl], e8, mf2, ta, ma  \n"
      "vrgather.vv v18, v16, v2                  \n"
      "vrgather.vv v20, v16, v3                  \n"
      "vrgather.vv v22, v16, v4                  \n"
      "vwmulu.vv   v24, v22, v14                 \n"
      "vwmaccu.vv  v24, v13, v20                 \n"
      "vwmaccu.vv  v24, v12, v18                 \n"
      "vsetvli     zero, %[vl], e16, m1, ta, ma  \n"
      "vadd.vv     v24, v24, v8                  \n"
      "vsetvli     zero, %[vl], e8, mf2, ta, ma  \n"
      "vnsrl.wi    v18, v24, 8                   \n"
      "vse8.v      v18, (%[dst_y])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_y], %[dst_y], %[vl]     \n"
      "add         %[src_rgb], %[src_rgb], %[tmp]\n"
      "bnez        %[w], 3b                      \n"
      "5:                                        \n"
      : [src_rgb] "+r"(src_rgb),  // %[src_rgb]
        [dst_y] "+r"(dst_y),      // %[dst_y]
        [w] "+r"(w),              // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [tmp] "=&r"(tmp),         // %[tmp]
        [n] "=&r"(n),             // %[n]
        [n2] "=&r"(n2),           // %[n2]
        [n3] "=&r"(n3)            // %[n3]
      : [c] "r"(c),               // %[c]
        [add_y] "r"(add_y),       // %[add_y]
        [c3] "r"(3)               // %[c3]
      : "memory", RVV_VL_CLOBBER "v2", "v3", "v4", "v8", "v12", "v13", "v14",
        "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25");
#endif
}
#endif

#ifdef HAS_ARGBTOUV444MATRIXROW_RVV
void ARGBToUV444MatrixRow_RVV(const uint8_t* src_argb,
                              uint8_t* dst_u,
                              uint8_t* dst_v,
                              int width,
                              const struct ArgbConstants* c) {
  assert(width != 0);
  uint16_t add_uv;
  __builtin_memcpy(&add_uv, &c->kAddUV, sizeof(add_uv));
  size_t vl, tmp;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "vsetvli     zero, %[w], e16, m4, ta, ma   \n"
      "vmv.v.x     v16, %[add_uv]                \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "lb          %[vl], 16(%[c])               \n"
      "lb          %[tmp], 17(%[c])              \n"
      "vmv.v.x     v0, %[vl]                     \n"
      "vmv.v.x     v2, %[tmp]                    \n"
      "lb          %[vl], 18(%[c])               \n"
      "lb          %[tmp], 19(%[c])              \n"
      "vmv.v.x     v4, %[vl]                     \n"
      "vmv.v.x     v6, %[tmp]                    \n"
      "lb          %[vl], 32(%[c])               \n"
      "lb          %[tmp], 33(%[c])              \n"
      "vmv.v.x     v8, %[vl]                     \n"
      "vmv.v.x     v10, %[tmp]                   \n"
      "lb          %[vl], 34(%[c])               \n"
      "lb          %[tmp], 35(%[c])              \n"
      "vmv.v.x     v12, %[vl]                    \n"
      "vmv.v.x     v14, %[tmp]                   \n"

      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v24, (%[src_argb])            \n"
      "vwmulsu.vv  v20, v0, v24                  \n"
      "vwmaccsu.vv v20, v2, v26                  \n"
      "vwmaccsu.vv v20, v4, v28                  \n"
      "vwmaccsu.vv v20, v6, v30                  \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vsub.vv     v20, v16, v20                 \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v20, v20, 8                   \n"
      "vse8.v      v20, (%[dst_u])               \n"
      "vwmulsu.vv  v20, v8, v24                  \n"
      "vwmaccsu.vv v20, v10, v26                 \n"
      "vwmaccsu.vv v20, v12, v28                 \n"
      "vwmaccsu.vv v20, v14, v30                 \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vsub.vv     v20, v16, v20                 \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v20, v20, 8                   \n"
      "vse8.v      v20, (%[dst_v])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_u], %[dst_u], %[vl]     \n"
      "add         %[dst_v], %[dst_v], %[vl]     \n"
      "slli        %[tmp], %[vl], 2              \n"
      "add         %[src_argb], %[src_argb], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_u] "+r"(dst_u),        // %[dst_u]
        [dst_v] "+r"(dst_v),        // %[dst_v]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [tmp] "=&r"(tmp)            // %[tmp]
      : [c] "r"(c),                 // %[c]
        [add_uv] "r"(add_uv)        // %[add_uv]
      : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7",
        "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17",
        "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27",
        "v28", "v29", "v30", "v31");
#else
  asm volatile(
      "vsetvli     zero, %[w], e16, m2, ta, ma   \n"
      "vmv.v.x     v8, %[add_uv]                 \n"
      "vsetvli     zero, zero, e8, m1, ta, ma    \n"
      "lb          %[vl], 16(%[c])               \n"
      "lb          %[tmp], 17(%[c])              \n"
      "vmv.v.x     v10, %[vl]                    \n"
      "vmv.v.x     v11, %[tmp]                   \n"
      "lb          %[vl], 18(%[c])               \n"
      "lb          %[tmp], 19(%[c])              \n"
      "vmv.v.x     v12, %[vl]                    \n"
      "vmv.v.x     v13, %[tmp]                   \n"
      "lb          %[vl], 32(%[c])               \n"
      "lb          %[tmp], 33(%[c])              \n"
      "vmv.v.x     v14, %[vl]                    \n"
      "vmv.v.x     v15, %[tmp]                   \n"
      "lb          %[vl], 34(%[c])               \n"
      "lb          %[tmp], 35(%[c])              \n"
      "vmv.v.x     v16, %[vl]                    \n"
      "vmv.v.x     v17, %[tmp]                   \n"

      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m1, ta, ma   \n"
      "slli        %[tmp], %[vl], 2              \n"
      "vsetvli     zero, %[tmp], e8, m4, ta, ma  \n"
      "vle8.v      v0, (%[src_argb])             \n"
      "vsetvli     zero, %[vl], e16, m2, ta, ma  \n"
      "vnsrl.wi    v4, v0, 0                     \n"
      "vnsrl.wi    v6, v0, 16                    \n"
      "vsetvli     zero, %[vl], e8, m1, ta, ma   \n"
      "vnsrl.wi    v20, v4, 0                    \n"
      "vnsrl.wi    v21, v4, 8                    \n"
      "vnsrl.wi    v22, v6, 0                    \n"
      "vnsrl.wi    v23, v6, 8                    \n"
      "vwmulsu.vv  v24, v10, v20                 \n"
      "vwmaccsu.vv v24, v11, v21                 \n"
      "vwmaccsu.vv v24, v12, v22                 \n"
      "vwmaccsu.vv v24, v13, v23                 \n"
      "vwmulsu.vv  v26, v14, v20                 \n"
      "vwmaccsu.vv v26, v15, v21                 \n"
      "vwmaccsu.vv v26, v16, v22                 \n"
      "vwmaccsu.vv v26, v17, v23                 \n"
      "vsetvli     zero, %[vl], e16, m2, ta, ma  \n"
      "vsub.vv     v24, v8, v24                  \n"
      "vsub.vv     v26, v8, v26                  \n"
      "vsetvli     zero, %[vl], e8, m1, ta, ma   \n"
      "vnsrl.wi    v20, v24, 8                   \n"
      "vnsrl.wi    v21, v26, 8                   \n"
      "vse8.v      v20, (%[dst_u])               \n"
      "vse8.v      v21, (%[dst_v])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_u], %[dst_u], %[vl]     \n"
      "add         %[dst_v], %[dst_v], %[vl]     \n"
      "add         %[src_argb], %[src_argb], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_u] "+r"(dst_u),        // %[dst_u]
        [dst_v] "+r"(dst_v),        // %[dst_v]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [tmp] "=&r"(tmp)            // %[tmp]
      : [c] "r"(c),                 // %[c]
        [add_uv] "r"(add_uv)        // %[add_uv]
      : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7",
        "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17",
        "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27");
#endif
}
#endif

#ifdef HAS_ARGBTOUVMATRIXROW_RVV
void ARGBToUVMatrixRow_RVV(const uint8_t* src_argb,
                           int src_stride_argb,
                           uint8_t* dst_u,
                           uint8_t* dst_v,
                           int width,
                           const struct ArgbConstants* c) {
  assert(width != 0);
  const uint8_t* src_argb_0 = src_argb;
  const uint8_t* src_argb_1 = src_argb + src_stride_argb;
  uint16_t add_uv;
  __builtin_memcpy(&add_uv, &c->kAddUV, sizeof(add_uv));
  int w = width >> 1;
  if (w > 0) {
    size_t w_len = (size_t)w;
    size_t vl, tmp;
#if !defined(LIBYUV_USE_VLSEG) && defined(__riscv_zve64x)
    asm volatile(
        "csrwi       vxrm, 0                       \n"
        "vsetvli     zero, %[w_len], e16, m1, ta, ma\n"
        "vmv.v.x     v8, %[add_uv]                 \n"
        "vsetvli     zero, %[w_len], e8, mf2, ta, ma\n"
        "lb          %[vl], 16(%[c])               \n"
        "lb          %[tmp], 17(%[c])              \n"
        "vmv.v.x     v9, %[vl]                     \n"
        "vmv.v.x     v10, %[tmp]                   \n"
        "lb          %[vl], 18(%[c])               \n"
        "lb          %[tmp], 19(%[c])              \n"
        "vmv.v.x     v11, %[vl]                    \n"
        "vmv.v.x     v12, %[tmp]                   \n"
        "lb          %[vl], 32(%[c])               \n"
        "lb          %[tmp], 33(%[c])              \n"
        "vmv.v.x     v13, %[vl]                    \n"
        "vmv.v.x     v14, %[tmp]                   \n"
        "lb          %[vl], 34(%[c])               \n"
        "lb          %[tmp], 35(%[c])              \n"
        "vmv.v.x     v15, %[vl]                    \n"
        "vmv.v.x     v16, %[tmp]                   \n"

        "1:          \n"
        "vsetvli     %[vl], %[w_len], e64, m4, ta, ma\n"
        "slli        %[tmp], %[vl], 3              \n"
        "vsetvli     zero, %[tmp], e8, m4, ta, ma  \n"
        "vle8.v      v0, (%[src_argb_0])           \n"
        "vle8.v      v4, (%[src_argb_1])           \n"
        "vsetvli     zero, %[vl], e32, m2, ta, ma  \n"
        "vnsrl.wi    v20, v0, 0                    \n"
        "vnsrl.wx    v22, v0, %[c32]               \n"
        "vnsrl.wi    v24, v4, 0                    \n"
        "vnsrl.wx    v26, v4, %[c32]               \n"
        "slli        %[tmp], %[vl], 2              \n"
        "vsetvli     zero, %[tmp], e8, m2, ta, ma  \n"
        "vwaddu.vv   v0, v20, v22                  \n"
        "vwaddu.wv   v0, v0, v24                   \n"
        "vwaddu.wv   v0, v0, v26                   \n"
        "vnclipu.wi  v20, v0, 2                    \n"
        "vsetvli     zero, %[vl], e16, m1, ta, ma  \n"
        "vnsrl.wi    v0, v20, 0                    \n"
        "vnsrl.wi    v1, v20, 16                   \n"
        "vsetvli     zero, %[vl], e8, mf2, ta, ma  \n"
        "vnsrl.wi    v20, v0, 0                    \n"
        "vnsrl.wi    v21, v0, 8                    \n"
        "vnsrl.wi    v22, v1, 0                    \n"
        "vnsrl.wi    v23, v1, 8                    \n"
        "vwmulsu.vv  v0, v9, v20                   \n"
        "vwmaccsu.vv v0, v10, v21                  \n"
        "vwmaccsu.vv v0, v11, v22                  \n"
        "vwmaccsu.vv v0, v12, v23                  \n"
        "vwmulsu.vv  v2, v13, v20                  \n"
        "vwmaccsu.vv v2, v14, v21                  \n"
        "vwmaccsu.vv v2, v15, v22                  \n"
        "vwmaccsu.vv v2, v16, v23                  \n"
        "vsetvli     zero, %[vl], e16, m1, ta, ma  \n"
        "vsub.vv     v0, v8, v0                    \n"
        "vsub.vv     v2, v8, v2                    \n"
        "vsetvli     zero, %[vl], e8, mf2, ta, ma  \n"
        "vnsrl.wi    v20, v0, 8                    \n"
        "vnsrl.wi    v21, v2, 8                    \n"
        "vse8.v      v20, (%[dst_u])               \n"
        "vse8.v      v21, (%[dst_v])               \n"
        "sub         %[w_len], %[w_len], %[vl]     \n"
        "add         %[dst_u], %[dst_u], %[vl]     \n"
        "add         %[dst_v], %[dst_v], %[vl]     \n"
        "slli        %[tmp], %[vl], 3              \n"
        "add         %[src_argb_0], %[src_argb_0], %[tmp]\n"
        "add         %[src_argb_1], %[src_argb_1], %[tmp]\n"
        "bgtz        %[w_len], 1b                  \n"
        : [src_argb_0] "+r"(src_argb_0),  // %[src_argb_0]
          [src_argb_1] "+r"(src_argb_1),  // %[src_argb_1]
          [dst_u] "+r"(dst_u),            // %[dst_u]
          [dst_v] "+r"(dst_v),            // %[dst_v]
          [w_len] "+r"(w_len),            // %[w_len]
          [vl] "=&r"(vl),                 // %[vl]
          [tmp] "=&r"(tmp)                // %[tmp]
        : [c] "r"(c),                     // %[c]
          [add_uv] "r"(add_uv),           // %[add_uv]
          [c32] "r"(32)                   // %[c32]
        : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v6",
          "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16",
          "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27");
#else
    asm volatile(
        "csrwi       vxrm, 0                       \n"
        "vsetvli     zero, %[w_len], e16, m2, ta, ma\n"
        "vmv.v.x     v8, %[add_uv]                 \n"
        "vsetvli     zero, zero, e8, m1, ta, ma    \n"
        "lb          %[vl], 16(%[c])               \n"
        "lb          %[tmp], 17(%[c])              \n"
        "vmv.v.x     v10, %[vl]                    \n"
        "vmv.v.x     v11, %[tmp]                   \n"
        "lb          %[vl], 18(%[c])               \n"
        "lb          %[tmp], 19(%[c])              \n"
        "vmv.v.x     v12, %[vl]                    \n"
        "vmv.v.x     v13, %[tmp]                   \n"
        "lb          %[vl], 32(%[c])               \n"
        "lb          %[tmp], 33(%[c])              \n"
        "vmv.v.x     v14, %[vl]                    \n"
        "vmv.v.x     v15, %[tmp]                   \n"
        "lb          %[vl], 34(%[c])               \n"
        "lb          %[tmp], 35(%[c])              \n"
        "vmv.v.x     v16, %[vl]                    \n"
        "vmv.v.x     v17, %[tmp]                   \n"

        "1:          \n"
        "vsetvli     %[vl], %[w_len], e8, m1, ta, ma\n"
        "vlseg8e8.v  v20, (%[src_argb_0])          \n"
        "vlseg8e8.v  v0, (%[src_argb_1])           \n"
        "vwaddu.vv   v18, v20, v24                 \n"
        "vwaddu.wv   v18, v18, v0                  \n"
        "vwaddu.wv   v18, v18, v4                  \n"
        "vnclipu.wi  v20, v18, 2                   \n"
        "vwaddu.vv   v18, v21, v25                 \n"
        "vwaddu.wv   v18, v18, v1                  \n"
        "vwaddu.wv   v18, v18, v5                  \n"
        "vnclipu.wi  v21, v18, 2                   \n"
        "vwaddu.vv   v18, v22, v26                 \n"
        "vwaddu.wv   v18, v18, v2                  \n"
        "vwaddu.wv   v18, v18, v6                  \n"
        "vnclipu.wi  v22, v18, 2                   \n"
        "vwaddu.vv   v18, v23, v27                 \n"
        "vwaddu.wv   v18, v18, v3                  \n"
        "vwaddu.wv   v18, v18, v7                  \n"
        "vnclipu.wi  v23, v18, 2                   \n"
        "vwmulsu.vv  v18, v10, v20                 \n"
        "vwmaccsu.vv v18, v11, v21                 \n"
        "vwmaccsu.vv v18, v12, v22                 \n"
        "vwmaccsu.vv v18, v13, v23                 \n"
        "vwmulsu.vv  v24, v14, v20                 \n"
        "vwmaccsu.vv v24, v15, v21                 \n"
        "vwmaccsu.vv v24, v16, v22                 \n"
        "vwmaccsu.vv v24, v17, v23                 \n"
        "vsetvli     zero, zero, e16, m2, ta, ma   \n"
        "vsub.vv     v18, v8, v18                  \n"
        "vsub.vv     v24, v8, v24                  \n"
        "vsetvli     zero, zero, e8, m1, ta, ma    \n"
        "vnsrl.wi    v20, v18, 8                   \n"
        "vnsrl.wi    v21, v24, 8                   \n"
        "vse8.v      v20, (%[dst_u])               \n"
        "vse8.v      v21, (%[dst_v])               \n"
        "sub         %[w_len], %[w_len], %[vl]     \n"
        "add         %[dst_u], %[dst_u], %[vl]     \n"
        "add         %[dst_v], %[dst_v], %[vl]     \n"
        "slli        %[tmp], %[vl], 3              \n"
        "add         %[src_argb_0], %[src_argb_0], %[tmp]\n"
        "add         %[src_argb_1], %[src_argb_1], %[tmp]\n"
        "bgtz        %[w_len], 1b                  \n"
        : [src_argb_0] "+r"(src_argb_0),  // %[src_argb_0]
          [src_argb_1] "+r"(src_argb_1),  // %[src_argb_1]
          [dst_u] "+r"(dst_u),            // %[dst_u]
          [dst_v] "+r"(dst_v),            // %[dst_v]
          [w_len] "+r"(w_len),            // %[w_len]
          [vl] "=&r"(vl),                 // %[vl]
          [tmp] "=&r"(tmp)                // %[tmp]
        : [c] "r"(c),                     // %[c]
          [add_uv] "r"(add_uv)            // %[add_uv]
        : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v6",
          "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16",
          "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26",
          "v27");
#endif
  }
  if (width & 1) {
    const int8_t* ku = (const int8_t*)&c->kRGBToU;
    const int8_t* kv = (const int8_t*)&c->kRGBToV;
    uint8_t b = (src_argb_0[0] + src_argb_1[0] + 1) >> 1;
    uint8_t g = (src_argb_0[1] + src_argb_1[1] + 1) >> 1;
    uint8_t r = (src_argb_0[2] + src_argb_1[2] + 1) >> 1;
    uint8_t a = (src_argb_0[3] + src_argb_1[3] + 1) >> 1;
    dst_u[0] = (add_uv - (ku[0] * b + ku[1] * g + ku[2] * r + ku[3] * a)) >> 8;
    dst_v[0] = (add_uv - (kv[0] * b + kv[1] * g + kv[2] * r + kv[3] * a)) >> 8;
  }
}
#endif

#ifdef HAS_RGBTOUV444MATRIXROW_RVV
void RGBToUV444MatrixRow_RVV(const uint8_t* src_rgb,
                             uint8_t* dst_u,
                             uint8_t* dst_v,
                             int width,
                             const struct ArgbConstants* c) {
  assert(width != 0);
  uint16_t add_uv;
  __builtin_memcpy(&add_uv, &c->kAddUV, sizeof(add_uv));
  size_t vl, tmp;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "vsetvli     zero, %[w], e16, m4, ta, ma   \n"
      "vmv.v.x     v16, %[add_uv]                \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "lb          %[vl], 16(%[c])               \n"
      "lb          %[tmp], 17(%[c])              \n"
      "vmv.v.x     v0, %[vl]                     \n"
      "vmv.v.x     v2, %[tmp]                    \n"
      "lb          %[vl], 18(%[c])               \n"
      "vmv.v.x     v4, %[vl]                     \n"
      "lb          %[vl], 32(%[c])               \n"
      "lb          %[tmp], 33(%[c])              \n"
      "vmv.v.x     v8, %[vl]                     \n"
      "vmv.v.x     v10, %[tmp]                   \n"
      "lb          %[vl], 34(%[c])               \n"
      "vmv.v.x     v12, %[vl]                    \n"

      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg3e8.v  v24, (%[src_rgb])             \n"
      "vwmulsu.vv  v20, v4, v28                  \n"
      "vwmaccsu.vv v20, v2, v26                  \n"
      "vwmaccsu.vv v20, v0, v24                  \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vsub.vv     v20, v16, v20                 \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v20, v20, 8                   \n"
      "vse8.v      v20, (%[dst_u])               \n"
      "vwmulsu.vv  v20, v12, v28                 \n"
      "vwmaccsu.vv v20, v10, v26                 \n"
      "vwmaccsu.vv v20, v8, v24                  \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vsub.vv     v20, v16, v20                 \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v20, v20, 8                   \n"
      "vse8.v      v20, (%[dst_v])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_u], %[dst_u], %[vl]     \n"
      "add         %[dst_v], %[dst_v], %[vl]     \n"
      "slli        %[tmp], %[vl], 1              \n"
      "add         %[src_rgb], %[src_rgb], %[vl] \n"
      "add         %[src_rgb], %[src_rgb], %[tmp]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_rgb] "+r"(src_rgb),  // %[src_rgb]
        [dst_u] "+r"(dst_u),      // %[dst_u]
        [dst_v] "+r"(dst_v),      // %[dst_v]
        [w] "+r"(width),          // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [tmp] "=&r"(tmp)          // %[tmp]
      : [c] "r"(c),               // %[c]
        [add_uv] "r"(add_uv)      // %[add_uv]
      : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v8", "v9",
        "v10", "v11", "v12", "v13", "v16", "v17", "v18", "v19", "v20", "v21",
        "v22", "v23", "v24", "v25", "v26", "v27", "v28", "v29");
#else
  size_t w = (size_t)width;
  size_t n, n2, n3;
  asm volatile(
      "vsetvli     %[n], zero, e8, mf2, ta, ma   \n"
      "li          %[tmp], 192                   \n"
      "bgeu        %[tmp], %[n], 0f              \n"
      "mv          %[n], %[tmp]                  \n"
      "0:                                        \n"
      "divu        %[n], %[n], %[c3]             \n"
      "slli        %[n2], %[n], 1                \n"
      "add         %[n3], %[n2], %[n]            \n"
      "vsetvli     zero, %[n], e16, m1, ta, ma   \n"
      "vmv.v.x     v8, %[add_uv]                 \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "vid.v       v2                            \n"
      "vmul.vx     v2, v2, %[c3]                 \n"
      "vadd.vi     v3, v2, 1                     \n"
      "vadd.vi     v4, v2, 2                     \n"
      "lb          %[vl], 16(%[c])               \n"
      "lb          %[tmp], 17(%[c])              \n"
      "vmv.v.x     v5, %[vl]                     \n"
      "vmv.v.x     v6, %[tmp]                    \n"
      "lb          %[vl], 18(%[c])               \n"
      "vmv.v.x     v7, %[vl]                     \n"
      "lb          %[vl], 32(%[c])               \n"
      "lb          %[tmp], 33(%[c])              \n"
      "vmv.v.x     v12, %[vl]                    \n"
      "vmv.v.x     v13, %[tmp]                   \n"
      "lb          %[vl], 34(%[c])               \n"
      "vmv.v.x     v14, %[vl]                    \n"
      "bltu        %[w], %[n2], 2f               \n"

      "1:                                        \n"
      "vsetvli     zero, %[n3], e8, mf2, ta, ma  \n"
      "vle8.v      v16, (%[src_rgb])             \n"
      "add         %[src_rgb], %[src_rgb], %[n3] \n"
      "vle8.v      v17, (%[src_rgb])             \n"
      "add         %[src_rgb], %[src_rgb], %[n3] \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "vrgather.vv v18, v16, v2                  \n"
      "vrgather.vv v19, v17, v2                  \n"
      "vrgather.vv v20, v16, v3                  \n"
      "vrgather.vv v21, v17, v3                  \n"
      "vrgather.vv v22, v16, v4                  \n"
      "vrgather.vv v23, v17, v4                  \n"
      "vwmulsu.vv  v24, v7, v22                  \n"
      "vwmulsu.vv  v25, v7, v23                  \n"
      "vwmaccsu.vv v24, v6, v20                  \n"
      "vwmaccsu.vv v25, v6, v21                  \n"
      "vwmaccsu.vv v24, v5, v18                  \n"
      "vwmaccsu.vv v25, v5, v19                  \n"
      "vwmulsu.vv  v26, v14, v22                 \n"
      "vwmulsu.vv  v27, v14, v23                 \n"
      "vwmaccsu.vv v26, v13, v20                 \n"
      "vwmaccsu.vv v27, v13, v21                 \n"
      "vwmaccsu.vv v26, v12, v18                 \n"
      "vwmaccsu.vv v27, v12, v19                 \n"
      "vsetvli     zero, %[n], e16, m1, ta, ma   \n"
      "vsub.vv     v24, v8, v24                  \n"
      "vsub.vv     v25, v8, v25                  \n"
      "vsub.vv     v26, v8, v26                  \n"
      "vsub.vv     v27, v8, v27                  \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "vnsrl.wi    v18, v24, 8                   \n"
      "vnsrl.wi    v19, v25, 8                   \n"
      "vnsrl.wi    v20, v26, 8                   \n"
      "vnsrl.wi    v21, v27, 8                   \n"
      "vse8.v      v18, (%[dst_u])               \n"
      "add         %[dst_u], %[dst_u], %[n]      \n"
      "vse8.v      v19, (%[dst_u])               \n"
      "add         %[dst_u], %[dst_u], %[n]      \n"
      "vse8.v      v20, (%[dst_v])               \n"
      "add         %[dst_v], %[dst_v], %[n]      \n"
      "vse8.v      v21, (%[dst_v])               \n"
      "add         %[dst_v], %[dst_v], %[n]      \n"
      "sub         %[w], %[w], %[n2]             \n"
      "bgeu        %[w], %[n2], 1b               \n"

      "2:                                        \n"
      "beqz        %[w], 5f                      \n"
      "3:                                        \n"
      "mv          %[vl], %[w]                   \n"
      "bltu        %[w], %[n], 4f                \n"
      "mv          %[vl], %[n]                   \n"
      "4:                                        \n"
      "slli        %[tmp], %[vl], 1              \n"
      "add         %[tmp], %[tmp], %[vl]         \n"
      "vsetvli     zero, %[tmp], e8, mf2, ta, ma \n"
      "vle8.v      v16, (%[src_rgb])             \n"
      "vsetvli     zero, %[vl], e8, mf2, ta, ma  \n"
      "vrgather.vv v18, v16, v2                  \n"
      "vrgather.vv v20, v16, v3                  \n"
      "vrgather.vv v22, v16, v4                  \n"
      "vwmulsu.vv  v24, v7, v22                  \n"
      "vwmaccsu.vv v24, v6, v20                  \n"
      "vwmaccsu.vv v24, v5, v18                  \n"
      "vwmulsu.vv  v26, v14, v22                 \n"
      "vwmaccsu.vv v26, v13, v20                 \n"
      "vwmaccsu.vv v26, v12, v18                 \n"
      "vsetvli     zero, %[vl], e16, m1, ta, ma  \n"
      "vsub.vv     v24, v8, v24                  \n"
      "vsub.vv     v26, v8, v26                  \n"
      "vsetvli     zero, %[vl], e8, mf2, ta, ma  \n"
      "vnsrl.wi    v18, v24, 8                   \n"
      "vnsrl.wi    v20, v26, 8                   \n"
      "vse8.v      v18, (%[dst_u])               \n"
      "vse8.v      v20, (%[dst_v])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_u], %[dst_u], %[vl]     \n"
      "add         %[dst_v], %[dst_v], %[vl]     \n"
      "add         %[src_rgb], %[src_rgb], %[tmp]\n"
      "bnez        %[w], 3b                      \n"
      "5:                                        \n"
      : [src_rgb] "+r"(src_rgb),  // %[src_rgb]
        [dst_u] "+r"(dst_u),      // %[dst_u]
        [dst_v] "+r"(dst_v),      // %[dst_v]
        [w] "+r"(w),              // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [tmp] "=&r"(tmp),         // %[tmp]
        [n] "=&r"(n),             // %[n]
        [n2] "=&r"(n2),           // %[n2]
        [n3] "=&r"(n3)            // %[n3]
      : [c] "r"(c),               // %[c]
        [add_uv] "r"(add_uv),     // %[add_uv]
        [c3] "r"(3)               // %[c3]
      : "memory", RVV_VL_CLOBBER "v2", "v3", "v4", "v5", "v6", "v7", "v8",
        "v12", "v13", "v14", "v16", "v17", "v18", "v19", "v20", "v21", "v22",
        "v23", "v24", "v25", "v26", "v27");
#endif
}
#endif

#ifdef HAS_RGBTOUVMATRIXROW_RVV
void RGBToUVMatrixRow_RVV(const uint8_t* src_rgb,
                          int src_stride_rgb,
                          uint8_t* dst_u,
                          uint8_t* dst_v,
                          int width,
                          const struct ArgbConstants* c) {
  assert(width != 0);
  const uint8_t* src_rgb_0 = src_rgb;
  const uint8_t* src_rgb_1 = src_rgb + src_stride_rgb;
  uint16_t add_uv;
  __builtin_memcpy(&add_uv, &c->kAddUV, sizeof(add_uv));
  int w = width >> 1;
  if (w > 0) {
    size_t w_len = (size_t)w;
    size_t vl, tmp;
#if defined(LIBYUV_USE_VLSEG)
    asm volatile(
        "csrwi       vxrm, 0                       \n"
        "vsetvli     zero, %[w_len], e16, m2, ta, ma\n"
        "vmv.v.x     v8, %[add_uv]                 \n"
        "vsetvli     zero, zero, e8, m1, ta, ma    \n"
        "lb          %[vl], 16(%[c])               \n"
        "lb          %[tmp], 17(%[c])              \n"
        "vmv.v.x     v10, %[vl]                    \n"
        "vmv.v.x     v11, %[tmp]                   \n"
        "lb          %[vl], 18(%[c])               \n"
        "vmv.v.x     v12, %[vl]                    \n"
        "lb          %[vl], 32(%[c])               \n"
        "lb          %[tmp], 33(%[c])              \n"
        "vmv.v.x     v14, %[vl]                    \n"
        "vmv.v.x     v15, %[tmp]                   \n"
        "lb          %[vl], 34(%[c])               \n"
        "vmv.v.x     v16, %[vl]                    \n"

        "1:          \n"
        "vsetvli     %[vl], %[w_len], e8, m1, ta, ma\n"
        "vlseg6e8.v  v20, (%[src_rgb_0])           \n"
        "vlseg6e8.v  v0, (%[src_rgb_1])            \n"
        "vwaddu.vv   v18, v20, v23                 \n"
        "vwaddu.wv   v18, v18, v0                  \n"
        "vwaddu.wv   v18, v18, v3                  \n"
        "vnclipu.wi  v20, v18, 2                   \n"
        "vwaddu.vv   v18, v21, v24                 \n"
        "vwaddu.wv   v18, v18, v1                  \n"
        "vwaddu.wv   v18, v18, v4                  \n"
        "vnclipu.wi  v21, v18, 2                   \n"
        "vwaddu.vv   v18, v22, v25                 \n"
        "vwaddu.wv   v18, v18, v2                  \n"
        "vwaddu.wv   v18, v18, v5                  \n"
        "vnclipu.wi  v22, v18, 2                   \n"
        "vwmulsu.vv  v18, v12, v22                 \n"
        "vwmaccsu.vv v18, v11, v21                 \n"
        "vwmaccsu.vv v18, v10, v20                 \n"
        "vwmulsu.vv  v24, v16, v22                 \n"
        "vwmaccsu.vv v24, v15, v21                 \n"
        "vwmaccsu.vv v24, v14, v20                 \n"
        "vsetvli     zero, zero, e16, m2, ta, ma   \n"
        "vsub.vv     v18, v8, v18                  \n"
        "vsub.vv     v24, v8, v24                  \n"
        "vsetvli     zero, zero, e8, m1, ta, ma    \n"
        "vnsrl.wi    v20, v18, 8                   \n"
        "vnsrl.wi    v21, v24, 8                   \n"
        "vse8.v      v20, (%[dst_u])               \n"
        "vse8.v      v21, (%[dst_v])               \n"
        "sub         %[w_len], %[w_len], %[vl]     \n"
        "add         %[dst_u], %[dst_u], %[vl]     \n"
        "add         %[dst_v], %[dst_v], %[vl]     \n"
        "slli        %[tmp], %[vl], 1              \n"
        "add         %[tmp], %[tmp], %[vl]         \n"
        "slli        %[tmp], %[tmp], 1              \n"
        "add         %[src_rgb_0], %[src_rgb_0], %[tmp]\n"
        "add         %[src_rgb_1], %[src_rgb_1], %[tmp]\n"
        "bgtz        %[w_len], 1b                  \n"
        : [src_rgb_0] "+r"(src_rgb_0),  // %[src_rgb_0]
          [src_rgb_1] "+r"(src_rgb_1),  // %[src_rgb_1]
          [dst_u] "+r"(dst_u),          // %[dst_u]
          [dst_v] "+r"(dst_v),          // %[dst_v]
          [w_len] "+r"(w_len),          // %[w_len]
          [vl] "=&r"(vl),               // %[vl]
          [tmp] "=&r"(tmp)              // %[tmp]
        : [c] "r"(c),                   // %[c]
          [add_uv] "r"(add_uv)          // %[add_uv]
        : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v8",
          "v9", "v10", "v11", "v12", "v14", "v15", "v16", "v18", "v19", "v20",
          "v21", "v22", "v23", "v24", "v25");
#else
    size_t max_vl, max_vl2, n6, vxrm;
    asm volatile(
        "csrr        %[vxrm], vxrm                 \n"
        "csrwi       vxrm, 0                       \n"
        "vsetvli     %[max_vl], zero, e8, mf2, ta, ma\n"
        "li          %[tmp], 192                   \n"
        "bgeu        %[tmp], %[max_vl], 0f         \n"
        "mv          %[max_vl], %[tmp]             \n"
        "0:                                        \n"
        "divu        %[max_vl], %[max_vl], %[c6]   \n"
        "slli        %[max_vl2], %[max_vl], 1      \n"
        "mul         %[n6], %[max_vl], %[c6]       \n"
        "vsetvli     zero, %[max_vl], e16, m1, ta, ma\n"
        "vmv.v.x     v8, %[add_uv]                 \n"
        "vsetvli     zero, %[max_vl], e8, mf2, ta, ma\n"
        "vid.v       v20                           \n"
        "vmul.vx     v20, v20, %[c6]               \n"
        "vadd.vi     v21, v20, 1                   \n"
        "vadd.vi     v22, v20, 2                   \n"
        "vadd.vi     v23, v20, 3                   \n"
        "vadd.vi     v24, v20, 4                   \n"
        "vadd.vi     v25, v20, 5                   \n"
        "lb          %[vl], 16(%[c])               \n"
        "lb          %[tmp], 17(%[c])              \n"
        "vmv.v.x     v10, %[vl]                    \n"
        "vmv.v.x     v11, %[tmp]                   \n"
        "lb          %[vl], 18(%[c])               \n"
        "vmv.v.x     v12, %[vl]                    \n"
        "lb          %[vl], 32(%[c])               \n"
        "lb          %[tmp], 33(%[c])              \n"
        "vmv.v.x     v14, %[vl]                    \n"
        "vmv.v.x     v15, %[tmp]                   \n"
        "lb          %[vl], 34(%[c])               \n"
        "vmv.v.x     v16, %[vl]                    \n"
        "bltu        %[w_len], %[max_vl2], 3f      \n"

        // 2x unrolled main loop: no mul, overlapped e8,mf2 gathers.
        "1:                                        \n"
        "vsetvli     zero, %[n6], e8, mf2, ta, ma  \n"
        "vle8.v      v0, (%[src_rgb_0])            \n"
        "add         %[src_rgb_0], %[src_rgb_0], %[n6]\n"
        "vle8.v      v1, (%[src_rgb_1])            \n"
        "add         %[src_rgb_1], %[src_rgb_1], %[n6]\n"
        "vle8.v      v18, (%[src_rgb_0])           \n"
        "add         %[src_rgb_0], %[src_rgb_0], %[n6]\n"
        "vle8.v      v19, (%[src_rgb_1])           \n"
        "add         %[src_rgb_1], %[src_rgb_1], %[n6]\n"
        "vsetvli     zero, %[max_vl], e8, mf2, ta, ma\n"
        // B
        "vrgather.vv v2, v0, v20                   \n"
        "vrgather.vv v3, v0, v23                   \n"
        "vrgather.vv v4, v1, v20                   \n"
        "vrgather.vv v5, v1, v23                   \n"
        "vwaddu.vv   v6, v2, v3                    \n"
        "vwaddu.wv   v6, v6, v4                    \n"
        "vwaddu.wv   v6, v6, v5                    \n"
        "vrgather.vv v2, v18, v20                  \n"
        "vrgather.vv v3, v18, v23                  \n"
        "vrgather.vv v4, v19, v20                  \n"
        "vrgather.vv v5, v19, v23                  \n"
        "vwaddu.vv   v7, v2, v3                    \n"
        "vwaddu.wv   v7, v7, v4                    \n"
        "vwaddu.wv   v7, v7, v5                    \n"
        "vnclipu.wi  v26, v6, 2                    \n"
        "vnclipu.wi  v29, v7, 2                    \n"
        // G
        "vrgather.vv v2, v0, v21                   \n"
        "vrgather.vv v3, v0, v24                   \n"
        "vrgather.vv v4, v1, v21                   \n"
        "vrgather.vv v5, v1, v24                   \n"
        "vwaddu.vv   v6, v2, v3                    \n"
        "vwaddu.wv   v6, v6, v4                    \n"
        "vwaddu.wv   v6, v6, v5                    \n"
        "vrgather.vv v2, v18, v21                  \n"
        "vrgather.vv v3, v18, v24                  \n"
        "vrgather.vv v4, v19, v21                  \n"
        "vrgather.vv v5, v19, v24                  \n"
        "vwaddu.vv   v7, v2, v3                    \n"
        "vwaddu.wv   v7, v7, v4                    \n"
        "vwaddu.wv   v7, v7, v5                    \n"
        "vnclipu.wi  v27, v6, 2                    \n"
        "vnclipu.wi  v30, v7, 2                    \n"
        // R
        "vrgather.vv v2, v0, v22                   \n"
        "vrgather.vv v3, v0, v25                   \n"
        "vrgather.vv v4, v1, v22                   \n"
        "vrgather.vv v5, v1, v25                   \n"
        "vwaddu.vv   v6, v2, v3                    \n"
        "vwaddu.wv   v6, v6, v4                    \n"
        "vwaddu.wv   v6, v6, v5                    \n"
        "vrgather.vv v2, v18, v22                  \n"
        "vrgather.vv v3, v18, v25                  \n"
        "vrgather.vv v4, v19, v22                  \n"
        "vrgather.vv v5, v19, v25                  \n"
        "vwaddu.vv   v7, v2, v3                    \n"
        "vwaddu.wv   v7, v7, v4                    \n"
        "vwaddu.wv   v7, v7, v5                    \n"
        "vnclipu.wi  v28, v6, 2                    \n"
        "vnclipu.wi  v31, v7, 2                    \n"
        // U and V for chunk 0 (v6, v7) and chunk 1 (v18, v19)
        "vwmulsu.vv  v6, v12, v28                  \n"
        "vwmulsu.vv  v18, v12, v31                 \n"
        "vwmaccsu.vv v6, v11, v27                  \n"
        "vwmaccsu.vv v18, v11, v30                 \n"
        "vwmaccsu.vv v6, v10, v26                  \n"
        "vwmaccsu.vv v18, v10, v29                 \n"
        "vwmulsu.vv  v7, v16, v28                  \n"
        "vwmulsu.vv  v19, v16, v31                 \n"
        "vwmaccsu.vv v7, v15, v27                  \n"
        "vwmaccsu.vv v19, v15, v30                 \n"
        "vwmaccsu.vv v7, v14, v26                  \n"
        "vwmaccsu.vv v19, v14, v29                 \n"
        "vsetvli     zero, %[max_vl], e16, m1, ta, ma\n"
        "vsub.vv     v6, v8, v6                    \n"
        "vsub.vv     v18, v8, v18                  \n"
        "vsub.vv     v7, v8, v7                    \n"
        "vsub.vv     v19, v8, v19                  \n"
        "vsetvli     zero, %[max_vl], e8, mf2, ta, ma\n"
        "vnsrl.wi    v2, v6, 8                     \n"
        "vnsrl.wi    v3, v18, 8                    \n"
        "vnsrl.wi    v4, v7, 8                     \n"
        "vnsrl.wi    v5, v19, 8                    \n"
        "vse8.v      v2, (%[dst_u])                \n"
        "add         %[dst_u], %[dst_u], %[max_vl] \n"
        "vse8.v      v3, (%[dst_u])                \n"
        "add         %[dst_u], %[dst_u], %[max_vl] \n"
        "vse8.v      v4, (%[dst_v])                \n"
        "add         %[dst_v], %[dst_v], %[max_vl] \n"
        "vse8.v      v5, (%[dst_v])                \n"
        "add         %[dst_v], %[dst_v], %[max_vl] \n"
        "sub         %[w_len], %[w_len], %[max_vl2]\n"
        "bgeu        %[w_len], %[max_vl2], 1b      \n"

        "3:                                        \n"
        "beqz        %[w_len], 5f                  \n"
        "4:                                        \n"
        "mv          %[vl], %[w_len]               \n"
        "bltu        %[w_len], %[max_vl], 2f       \n"
        "mv          %[vl], %[max_vl]              \n"
        "2:                                        \n"
        "mul         %[tmp], %[vl], %[c6]          \n"
        "vsetvli     zero, %[tmp], e8, mf2, ta, ma \n"
        "vle8.v      v0, (%[src_rgb_0])            \n"
        "vle8.v      v1, (%[src_rgb_1])            \n"
        "vsetvli     zero, %[vl], e8, mf2, ta, ma  \n"
        "vrgather.vv v2, v0, v20                   \n"
        "vrgather.vv v3, v0, v23                   \n"
        "vrgather.vv v4, v1, v20                   \n"
        "vrgather.vv v5, v1, v23                   \n"
        "vwaddu.vv   v6, v2, v3                    \n"
        "vwaddu.wv   v6, v6, v4                    \n"
        "vwaddu.wv   v6, v6, v5                    \n"
        "vnclipu.wi  v26, v6, 2                    \n"
        "vrgather.vv v2, v0, v21                   \n"
        "vrgather.vv v3, v0, v24                   \n"
        "vrgather.vv v4, v1, v21                   \n"
        "vrgather.vv v5, v1, v24                   \n"
        "vwaddu.vv   v6, v2, v3                    \n"
        "vwaddu.wv   v6, v6, v4                    \n"
        "vwaddu.wv   v6, v6, v5                    \n"
        "vnclipu.wi  v27, v6, 2                    \n"
        "vrgather.vv v2, v0, v22                   \n"
        "vrgather.vv v3, v0, v25                   \n"
        "vrgather.vv v4, v1, v22                   \n"
        "vrgather.vv v5, v1, v25                   \n"
        "vwaddu.vv   v6, v2, v3                    \n"
        "vwaddu.wv   v6, v6, v4                    \n"
        "vwaddu.wv   v6, v6, v5                    \n"
        "vnclipu.wi  v28, v6, 2                    \n"
        "vwmulsu.vv  v6, v12, v28                  \n"
        "vwmaccsu.vv v6, v11, v27                  \n"
        "vwmaccsu.vv v6, v10, v26                  \n"
        "vwmulsu.vv  v7, v16, v28                  \n"
        "vwmaccsu.vv v7, v15, v27                  \n"
        "vwmaccsu.vv v7, v14, v26                  \n"
        "vsetvli     zero, %[vl], e16, m1, ta, ma  \n"
        "vsub.vv     v6, v8, v6                    \n"
        "vsub.vv     v7, v8, v7                    \n"
        "vsetvli     zero, %[vl], e8, mf2, ta, ma  \n"
        "vnsrl.wi    v2, v6, 8                     \n"
        "vnsrl.wi    v3, v7, 8                     \n"
        "vse8.v      v2, (%[dst_u])                \n"
        "vse8.v      v3, (%[dst_v])                \n"
        "sub         %[w_len], %[w_len], %[vl]     \n"
        "add         %[dst_u], %[dst_u], %[vl]     \n"
        "add         %[dst_v], %[dst_v], %[vl]     \n"
        "add         %[src_rgb_0], %[src_rgb_0], %[tmp]\n"
        "add         %[src_rgb_1], %[src_rgb_1], %[tmp]\n"
        "bgtz        %[w_len], 4b                  \n"
        "5:                                        \n"
        "csrw        vxrm, %[vxrm]                 \n"
        : [src_rgb_0] "+r"(src_rgb_0),  // %[src_rgb_0]
          [src_rgb_1] "+r"(src_rgb_1),  // %[src_rgb_1]
          [dst_u] "+r"(dst_u),          // %[dst_u]
          [dst_v] "+r"(dst_v),          // %[dst_v]
          [w_len] "+r"(w_len),          // %[w_len]
          [vl] "=&r"(vl),               // %[vl]
          [tmp] "=&r"(tmp),             // %[tmp]
          [max_vl] "=&r"(max_vl),       // %[max_vl]
          [max_vl2] "=&r"(max_vl2),     // %[max_vl2]
          [n6] "=&r"(n6),               // %[n6]
          [vxrm] "=&r"(vxrm)            // %[vxrm]
        : [c] "r"(c),                   // %[c]
          [add_uv] "r"(add_uv),         // %[add_uv]
          [c6] "r"(6)                   // %[c6]
        : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v6",
          "v7", "v8", "v10", "v11", "v12", "v14", "v15", "v16", "v18", "v19",
          "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27", "v28", "v29",
          "v30", "v31");
#endif
  }
  if (width & 1) {
    const int8_t* ku = (const int8_t*)&c->kRGBToU;
    const int8_t* kv = (const int8_t*)&c->kRGBToV;
    uint8_t b = (src_rgb_0[0] + src_rgb_1[0] + 1) >> 1;
    uint8_t g = (src_rgb_0[1] + src_rgb_1[1] + 1) >> 1;
    uint8_t r = (src_rgb_0[2] + src_rgb_1[2] + 1) >> 1;
    dst_u[0] = (add_uv - (ku[0] * b + ku[1] * g + ku[2] * r)) >> 8;
    dst_v[0] = (add_uv - (kv[0] * b + kv[1] * g + kv[2] * r)) >> 8;
  }
}
#endif

// Blend src_argb over src_argb1 and store to dst_argb.
// dst_argb may be src_argb or src_argb1.
// src_argb: RGB values have already been pre-multiplied by the a.
#ifdef HAS_ARGBBLENDROW_RVV
void ARGBBlendRow_RVV(const uint8_t* src_argb,
                      const uint8_t* src_argb1,
                      uint8_t* dst_argb,
                      int width) {
  if (width <= 0) {
    return;
  }
#if defined(LIBYUV_USE_VLSEG)
  size_t vl;
  asm volatile(
      "vsetvli     %[vl], zero, e8, m2, ta, ma   \n"
      "vmv.v.i     v14, -1                       \n"

      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v16, (%[src_argb])            \n"
      "vlseg4e8.v  v24, (%[src_argb1])           \n"
      "vnot.v      v22, v22                      \n"
      "vwmulu.vv   v0, v24, v22                  \n"
      "vwaddu.wv   v0, v0, v24                   \n"
      "vnsrl.wi    v8, v0, 8                     \n"
      "vwmulu.vv   v0, v26, v22                  \n"
      "vwaddu.wv   v0, v0, v26                   \n"
      "vnsrl.wi    v10, v0, 8                    \n"
      "vwmulu.vv   v0, v28, v22                  \n"
      "vwaddu.wv   v0, v0, v28                   \n"
      "vnsrl.wi    v12, v0, 8                    \n"
      "vsaddu.vv   v8, v8, v16                   \n"
      "vsaddu.vv   v10, v10, v18                 \n"
      "vsaddu.vv   v12, v12, v20                 \n"
      "vsseg4e8.v  v8, (%[dst_argb])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[src_argb], %[src_argb], %[vl]\n"
      "add         %[src_argb1], %[src_argb1], %[vl]\n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),    // %[src_argb]
        [src_argb1] "+r"(src_argb1),  // %[src_argb1]
        [dst_argb] "+r"(dst_argb),    // %[dst_argb]
        [w] "+r"(width),              // %[w]
        [vl] "=&r"(vl)                // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v8", "v9", "v10",
        "v11", "v12", "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20",
        "v21", "v22", "v23", "v24", "v25", "v26", "v27", "v28", "v29", "v30",
        "v31");
#else
  size_t w = (size_t)width;
  size_t vl, vl_b;
  uint32_t k01010101 = 0x01010101u;
  uint32_t kff000000 = 0xff000000u;
  asm volatile(
      "1:                                           \n"
      "vsetvli     %[vl], %[w], e32, m4, ta, ma     \n"
      "slli        %[vl_b], %[vl], 2                \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma    \n"
      "vle8.v      v8, (%[src_argb])                \n"
      "vle8.v      v12, (%[src_argb1])              \n"
      "vsetvli     zero, %[vl], e32, m4, ta, ma     \n"
      "vnot.v      v16, v8                          \n"
      "vsrl.vi     v16, v16, 24                     \n"
      "vmul.vx     v16, v16, %[k01010101]           \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma    \n"
      "vwmulu.vv   v24, v12, v16                    \n"
      "vwaddu.wv   v24, v24, v12                    \n"
      "vnsrl.wi    v12, v24, 8                      \n"
      "vsaddu.vv   v12, v12, v8                     \n"
      "vsetvli     zero, %[vl], e32, m4, ta, ma     \n"
      "vor.vx      v12, v12, %[kff000000]           \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma    \n"
      "vse8.v      v12, (%[dst_argb])               \n"
      "sub         %[w], %[w], %[vl]                \n"
      "add         %[src_argb], %[src_argb], %[vl_b]\n"
      "add         %[src_argb1], %[src_argb1], %[vl_b]\n"
      "add         %[dst_argb], %[dst_argb], %[vl_b]\n"
      "bgtz        %[w], 1b                         \n"
      : [src_argb] "+r"(src_argb),    // %[src_argb]
        [src_argb1] "+r"(src_argb1),  // %[src_argb1]
        [dst_argb] "+r"(dst_argb),    // %[dst_argb]
        [w] "+r"(w),                  // %[w]
        [vl] "=&r"(vl),               // %[vl]
        [vl_b] "=&r"(vl_b)            // %[vl_b]
      : [k01010101] "r"(k01010101),   // %[k01010101]
        [kff000000] "r"(kff000000)    // %[kff000000]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v24", "v25", "v26", "v27", "v28",
        "v29", "v30", "v31");
#endif
}
#endif

#ifdef HAS_ARGBADDROW_RVV
void ARGBAddRow_RVV(const uint8_t* src_argb,
                    const uint8_t* src_argb1,
                    uint8_t* dst_argb,
                    int width) {
  size_t vl;
  int w = width * 4;
  asm volatile(
      "1:                                           \n"
      "vsetvli     %[vl], %[w], e8, m8, ta, ma      \n"
      "vle8.v      v8, (%[src0])                    \n"
      "vle8.v      v16, (%[src1])                   \n"
      "vsaddu.vv   v8, v8, v16                      \n"
      "vse8.v      v8, (%[dst])                     \n"
      "sub         %[w], %[w], %[vl]                \n"
      "add         %[src0], %[src0], %[vl]          \n"
      "add         %[src1], %[src1], %[vl]          \n"
      "add         %[dst], %[dst], %[vl]            \n"
      "bgtz        %[w], 1b                         \n"
      : [src0] "+r"(src_argb),   // %[src0]
        [src1] "+r"(src_argb1),  // %[src1]
        [dst] "+r"(dst_argb),    // %[dst]
        [w] "+r"(w),             // %[w]
        [vl] "=&r"(vl)           // %[vl]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23");
}
#endif

#ifdef HAS_ARGBSUBTRACTROW_RVV
void ARGBSubtractRow_RVV(const uint8_t* src_argb,
                         const uint8_t* src_argb1,
                         uint8_t* dst_argb,
                         int width) {
  size_t vl;
  int w = width * 4;
  asm volatile(
      "1:                                           \n"
      "vsetvli     %[vl], %[w], e8, m8, ta, ma      \n"
      "vle8.v      v8, (%[src0])                    \n"
      "vle8.v      v16, (%[src1])                   \n"
      "vssubu.vv   v8, v8, v16                      \n"
      "vse8.v      v8, (%[dst])                     \n"
      "sub         %[w], %[w], %[vl]                \n"
      "add         %[src0], %[src0], %[vl]          \n"
      "add         %[src1], %[src1], %[vl]          \n"
      "add         %[dst], %[dst], %[vl]            \n"
      "bgtz        %[w], 1b                         \n"
      : [src0] "+r"(src_argb),   // %[src0]
        [src1] "+r"(src_argb1),  // %[src1]
        [dst] "+r"(dst_argb),    // %[dst]
        [w] "+r"(w),             // %[w]
        [vl] "=&r"(vl)           // %[vl]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23");
}
#endif

#ifdef HAS_ARGBUNATTENUATEROW_RVV
void ARGBUnattenuateRow_RVV(const uint8_t* src_argb,
                            uint8_t* dst_argb,
                            int width) {
  if (width <= 0) {
    return;
  }
#if defined(LIBYUV_USE_VLSEG)
  size_t vl;
  asm volatile(
      "1:                                           \n"
      "vsetvli     %[vl], %[w], e8, m1, ta, ma      \n"
      "vlseg4e8.v  v8, (%[src_argb])                \n"
      "vwaddu.vv   v12, v11, v11                    \n"
      "vsetvli     zero, zero, e16, m2, ta, ma      \n"
      "vluxei16.v  v14, (%[tbl]), v12               \n"
      "vzext.vf2   v16, v8                          \n"
      "vzext.vf2   v18, v9                          \n"
      "vzext.vf2   v20, v10                         \n"
      "vmul.vx     v16, v16, %[k0101]               \n"
      "vmul.vx     v18, v18, %[k0101]               \n"
      "vmul.vx     v20, v20, %[k0101]               \n"
      "vmulhu.vv   v16, v16, v14                    \n"
      "vmulhu.vv   v18, v18, v14                    \n"
      "vmulhu.vv   v20, v20, v14                    \n"
      "vminu.vx    v16, v16, %[k255]                \n"
      "vminu.vx    v18, v18, %[k255]                \n"
      "vminu.vx    v20, v20, %[k255]                \n"
      "vsetvli     zero, zero, e8, m1, ta, ma       \n"
      "vnsrl.wi    v8, v16, 0                       \n"
      "vnsrl.wi    v9, v18, 0                       \n"
      "vnsrl.wi    v10, v20, 0                      \n"
      "vsseg4e8.v  v8, (%[dst_argb])                \n"
      "sub         %[w], %[w], %[vl]                \n"
      "slli        %[vl], %[vl], 2                  \n"
      "add         %[src_argb], %[src_argb], %[vl]  \n"
      "add         %[dst_argb], %[dst_argb], %[vl]  \n"
      "bgtz        %[w], 1b                         \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl)              // %[vl]
      : [tbl] "r"(fixed_invtbl16),  // %[tbl]
        [k0101] "r"(0x0101),        // %[k0101]
        [k255] "r"(255)             // %[k255]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21");
#else
  size_t w = (size_t)width;
  size_t vl, vl_b;
  asm volatile(
      "1:                                           \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma      \n"
      "slli        %[vl_b], %[vl], 2                \n"
      "vsetvli     zero, %[vl_b], e8, m8, ta, ma    \n"
      "vle8.v      v16, (%[src_argb])               \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma     \n"
      "vnsrl.wi    v0, v16, 0                       \n"
      "vnsrl.wi    v4, v16, 16                      \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma      \n"
      "vnsrl.wi    v24, v0, 0                       \n"
      "vnsrl.wi    v26, v0, 8                       \n"
      "vnsrl.wi    v28, v4, 0                       \n"
      "vnsrl.wi    v30, v4, 8                       \n"
      "vwaddu.vv   v0, v30, v30                     \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma     \n"
      "vluxei16.v  v4, (%[tbl]), v0                 \n"
      "vzext.vf2   v8, v24                          \n"
      "vzext.vf2   v12, v26                         \n"
      "vzext.vf2   v16, v28                         \n"
      "vmul.vx     v8, v8, %[k0101]                 \n"
      "vmul.vx     v12, v12, %[k0101]               \n"
      "vmul.vx     v16, v16, %[k0101]               \n"
      "vmulhu.vv   v8, v8, v4                       \n"
      "vmulhu.vv   v12, v12, v4                     \n"
      "vmulhu.vv   v16, v16, v4                     \n"
      "vminu.vx    v8, v8, %[k255]                  \n"
      "vminu.vx    v12, v12, %[k255]                \n"
      "vminu.vx    v16, v16, %[k255]                \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma      \n"
      "vnsrl.wi    v24, v8, 0                       \n"
      "vnsrl.wi    v26, v12, 0                      \n"
      "vnsrl.wi    v28, v16, 0                      \n"  //
      STOREARGB                                          //
      "sub         %[w], %[w], %[vl]                \n"
      "add         %[src_argb], %[src_argb], %[vl_b]\n"
      "add         %[dst_argb], %[dst_argb], %[vl_b]\n"
      "bgtz        %[w], 1b                         \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(w),                // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [vl_b] "=&r"(vl_b)          // %[vl_b]
      : [tbl] "r"(fixed_invtbl16),  // %[tbl]
        [k0101] "r"(0x0101),        // %[k0101]
        [k255] "r"(255),            // %[k255]
        [kff] "r"(-1L)              // %[kff]
      : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7",
        "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17",
        "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27",
        "v28", "v29", "v30", "v31");
#endif
}
#endif

#ifdef HAS_ARGBORROW_RVV
void ARGBOrRow_RVV(const uint8_t* src_argb,
                   uint8_t* dst_argb,
                   uint32_t value,
                   int width) {
  size_t vl;
  int w = width * 4;
  asm volatile(
      "vsetvli     %[vl], zero, e32, m8, ta, ma     \n"
      "vmv.v.x     v16, %[val]                      \n"
      "1:                                           \n"
      "vsetvli     %[vl], %[w], e8, m8, ta, ma      \n"
      "andi        %[vl], %[vl], -4                 \n"  // whole pixels
      "vsetvli     zero, %[vl], e8, m8, ta, ma      \n"
      "vle8.v      v8, (%[src])                     \n"
      "vor.vv      v8, v8, v16                      \n"
      "vse8.v      v8, (%[dst])                     \n"
      "sub         %[w], %[w], %[vl]                \n"
      "add         %[src], %[src], %[vl]            \n"
      "add         %[dst], %[dst], %[vl]            \n"
      "bgtz        %[w], 1b                         \n"
      : [src] "+r"(src_argb),  // %[src]
        [dst] "+r"(dst_argb),  // %[dst]
        [w] "+r"(w),           // %[w]
        [vl] "=&r"(vl)         // %[vl]
      : [val] "r"(value)       // %[val]
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23");
}
#endif

#ifdef HAS_ARGBALPHABLENDROW_RVV
void ARGBAlphaBlendRow_RVV(const uint8_t* src_argb,
                           const uint8_t* src_argb1,
                           uint8_t* dst_argb,
                           int width) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width;
  size_t vl;
#if !defined(LIBYUV_USE_VLSEG)
  size_t vl_b;
#endif
  asm volatile(
      "1:                                           \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma      \n"
#if defined(LIBYUV_USE_VLSEG)
      "vlseg4e8.v  v16, (%[src_argb])               \n"
      "vlseg4e8.v  v24, (%[src_argb1])              \n"
#else
      "slli        %[vl_b], %[vl], 2                \n"
      "vsetvli     zero, %[vl_b], e8, m8, ta, ma    \n"
      "vle8.v      v8, (%[src_argb])                \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma     \n"
      "vnsrl.wi    v0, v8, 0                        \n"
      "vnsrl.wi    v4, v8, 16                       \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma      \n"
      "vnsrl.wi    v16, v0, 0                       \n"
      "vnsrl.wi    v18, v0, 8                       \n"
      "vnsrl.wi    v20, v4, 0                       \n"
      "vnsrl.wi    v22, v4, 8                       \n"
      "vsetvli     zero, %[vl_b], e8, m8, ta, ma    \n"
      "vle8.v      v8, (%[src_argb1])               \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma     \n"
      "vnsrl.wi    v0, v8, 0                        \n"
      "vnsrl.wi    v4, v8, 16                       \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma      \n"
      "vnsrl.wi    v24, v0, 0                       \n"
      "vnsrl.wi    v26, v0, 8                       \n"
      "vnsrl.wi    v28, v4, 0                       \n"
      "vnsrl.wi    v30, v4, 8                       \n"
#endif
      "vwmulu.vv   v4, v30, v22                     \n"
      "vwmulu.vx   v8, v22, %[k255]                 \n"
      "vsetvli     zero, zero, e16, m4, ta, ma      \n"
      "vadd.vi     v4, v4, 1                        \n"
      "vmulhu.vx   v4, v4, %[k0101]                 \n"
      "vsetvli     zero, zero, e8, m2, ta, ma       \n"
      "vnsrl.wi    v0, v4, 0                        \n"
      "vsub.vv     v0, v22, v0                      \n"
      "vadd.vv     v30, v30, v0                     \n"
      "vsetvli     zero, zero, e16, m4, ta, ma      \n"
      "vzext.vf2   v12, v30                         \n"
      "vdivu.vv    v8, v8, v12                      \n"
      "vsetvli     zero, zero, e8, m2, ta, ma       \n"
      "vnsrl.wi    v0, v8, 0                        \n"
      "vrsub.vx    v2, v0, %[k255]                  \n"
      "vwmulu.vv   v4, v24, v2                      \n"
      "vwmulu.vv   v8, v26, v2                      \n"
      "vwmulu.vv   v12, v28, v2                     \n"
      "vwmaccu.vv  v4, v0, v16                      \n"
      "vwmaccu.vv  v8, v0, v18                      \n"
      "vwmaccu.vv  v12, v0, v20                     \n"
      "vsetvli     zero, zero, e16, m4, ta, ma      \n"
      "vadd.vi     v4, v4, 1                        \n"
      "vadd.vi     v8, v8, 1                        \n"
      "vadd.vi     v12, v12, 1                      \n"
      "vmulhu.vx   v4, v4, %[k0101]                 \n"
      "vmulhu.vx   v8, v8, %[k0101]                 \n"
      "vmulhu.vx   v12, v12, %[k0101]               \n"
      "vsetvli     zero, zero, e8, m2, ta, ma       \n"
      "vnsrl.wi    v24, v4, 0                       \n"
      "vnsrl.wi    v26, v8, 0                       \n"
      "vnsrl.wi    v28, v12, 0                      \n"  //
      STOREARGB                                          //
      "sub         %[w], %[w], %[vl]                \n"
      "slli        %[vl], %[vl], 2                  \n"
      "add         %[src_argb], %[src_argb], %[vl]  \n"
      "add         %[src_argb1], %[src_argb1], %[vl]\n"
      "add         %[dst_argb], %[dst_argb], %[vl]  \n"
      "bgtz        %[w], 1b                         \n"
      : [src_argb] "+r"(src_argb),    // %[src_argb]
        [src_argb1] "+r"(src_argb1),  // %[src_argb1]
        [dst_argb] "+r"(dst_argb),    // %[dst_argb]
        [w] "+r"(w),                  // %[w]
#if !defined(LIBYUV_USE_VLSEG)
        [vl_b] "=&r"(vl_b),           // %[vl_b]
#endif
        [vl] "=&r"(vl)                // %[vl]
      : [k0101] "r"(0x0101),          // %[k0101]
        [k255] "r"(255),              // %[k255]
        [kff] "r"(-1L)                // %[kff]
      : "memory", RVV_VL_CLOBBER "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7",
        "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17",
        "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26", "v27",
        "v28", "v29", "v30", "v31");
}
#endif

#ifdef HAS_BLENDPLANEROW_RVV
void BlendPlaneRow_RVV(const uint8_t* src0,
                       const uint8_t* src1,
                       const uint8_t* alpha,
                       uint8_t* dst,
                       int width) {
  int vl;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vle8.v      v16, (%[src0])                \n"
      "vle8.v      v18, (%[src1])                \n"
      "vle8.v      v20, (%[alpha])               \n"
      "vrsub.vx    v22, v20, %[k255]             \n"
      "vwmulu.vv   v8, v20, v16                  \n"
      "vwmaccu.vv  v8, v22, v18                  \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vadd.vx     v8, v8, %[k255]               \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v16, v8, 8                    \n"
      "vse8.v      v16, (%[dst])                 \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src0], %[src0], %[vl]       \n"
      "add         %[src1], %[src1], %[vl]       \n"
      "add         %[alpha], %[alpha], %[vl]     \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src0] "+r"(src0),    // %[src0]
        [src1] "+r"(src1),    // %[src1]
        [alpha] "+r"(alpha),  // %[alpha]
        [dst] "+r"(dst),      // %[dst]
        [w] "+r"(width),      // %[w]
        [vl] "=&r"(vl)        // %[vl]
      : [k255] "r"(255)
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v16", "v17", "v18",
        "v19", "v20", "v21", "v22", "v23");
}
#endif

// Attenuate: (f * a + 255) >> 8
#ifdef HAS_ARGBATTENUATEROW_RVV
void ARGBAttenuateRow_RVV(const uint8_t* src_argb,
                          uint8_t* dst_argb,
                          int width) {
  if (width <= 0) {
    return;
  }
#if defined(LIBYUV_USE_VLSEG)
  int vl;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v8, (%[src_argb])             \n"
      "vwmulu.vv   v16, v8, v14                  \n"
      "vwmulu.vv   v20, v10, v14                 \n"
      "vwmulu.vv   v24, v12, v14                 \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vadd.vx     v16, v16, %[k255]             \n"
      "vadd.vx     v20, v20, %[k255]             \n"
      "vadd.vx     v24, v24, %[k255]             \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v8, v16, 8                    \n"
      "vnsrl.wi    v10, v20, 8                   \n"
      "vnsrl.wi    v12, v24, 8                   \n"
      "vsseg4e8.v  v8, (%[dst_argb])             \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[src_argb], %[src_argb], %[vl]\n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_argb] "+r"(dst_argb),  // %[dst_argb]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl)              // %[vl]
      : [k255] "r"(255)
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24",
        "v25", "v26", "v27");
#else
  size_t w = (size_t)width;
  size_t vl, vl_b;
  uint32_t k01010101 = 0x01010101u;
  uint32_t kff000000 = 0xff000000u;
  uint32_t k00ffffff = 0x00ffffffu;
  asm volatile(
      "1:                                           \n"
      "vsetvli     %[vl], %[w], e32, m4, ta, ma     \n"
      "slli        %[vl_b], %[vl], 2                \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma    \n"
      "vle8.v      v8, (%[src_argb])                \n"
      "vsetvli     zero, %[vl], e32, m4, ta, ma     \n"
      "vand.vx     v12, v8, %[kff000000]            \n"
      "vsrl.vi     v16, v8, 24                      \n"
      "vmul.vx     v16, v16, %[k01010101]           \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma    \n"
      "vwmulu.vv   v24, v8, v16                     \n"
      "vsetvli     zero, %[vl_b], e16, m8, ta, ma   \n"
      "vadd.vx     v24, v24, %[k255]                \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma    \n"
      "vnsrl.wi    v8, v24, 8                       \n"
      "vsetvli     zero, %[vl], e32, m4, ta, ma     \n"
      "vand.vx     v8, v8, %[k00ffffff]             \n"
      "vor.vv      v8, v8, v12                      \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma    \n"
      "vse8.v      v8, (%[dst_argb])                \n"
      "sub         %[w], %[w], %[vl]                \n"
      "add         %[src_argb], %[src_argb], %[vl_b]\n"
      "add         %[dst_argb], %[dst_argb], %[vl_b]\n"
      "bgtz        %[w], 1b                         \n"
      : [src_argb] "+r"(src_argb),   // %[src_argb]
        [dst_argb] "+r"(dst_argb),   // %[dst_argb]
        [w] "+r"(w),                 // %[w]
        [vl] "=&r"(vl),              // %[vl]
        [vl_b] "=&r"(vl_b)           // %[vl_b]
      : [k255] "r"(255),             // %[k255]
        [k01010101] "r"(k01010101),  // %[k01010101]
        [kff000000] "r"(kff000000),  // %[kff000000]
        [k00ffffff] "r"(k00ffffff)   // %[k00ffffff]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v24", "v25", "v26", "v27", "v28",
        "v29", "v30", "v31");
#endif
}
#endif

#ifdef HAS_ARGBMULTIPLYROW_RVV
void ARGBMultiplyRow_RVV(const uint8_t* src_argb,
                         const uint8_t* src_argb1,
                         uint8_t* dst_argb,
                         int width) {
  assert(width != 0);
  size_t w = (size_t)width * 4;
  size_t vl;
  asm volatile(
      "1:                                         \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma    \n"
      "vle8.v      v8, (%[src0])                  \n"
      "vle8.v      v10, (%[src1])                 \n"
      "vwmulu.vv   v12, v8, v10                   \n"
      "vwaddu.wx   v12, v12, %[k128]              \n"
      "vnsrl.wi    v8, v12, 8                     \n"
      "vse8.v      v8, (%[dst])                   \n"
      "sub         %[w], %[w], %[vl]              \n"
      "add         %[src0], %[src0], %[vl]        \n"
      "add         %[src1], %[src1], %[vl]        \n"
      "add         %[dst], %[dst], %[vl]          \n"
      "bgtz        %[w], 1b                       \n"
      : [src0] "+r"(src_argb),   // %[src0]
        [src1] "+r"(src_argb1),  // %[src1]
        [dst] "+r"(dst_argb),    // %[dst]
        [w] "+r"(w),             // %[w]
        [vl] "=&r"(vl)           // %[vl]
      : [k128] "r"(128)          // %[k128]
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
}
#endif

#ifdef HAS_ARGBEXTRACTALPHAROW_RVV
void ARGBExtractAlphaRow_RVV(const uint8_t* src_argb,
                             uint8_t* dst_a,
                             int width) {
  int vl;
  size_t n;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "slli        %[n], %[vl], 2                \n"
      "vsetvli     zero, %[n], e8, m8, ta, ma    \n"
      "vle8.v      v8, (%[src_argb])             \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma  \n"
      "vnsrl.wi    v16, v8, 16                   \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnsrl.wi    v8, v16, 8                    \n"
      "vse8.v      v8, (%[dst_a])                \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_a], %[dst_a], %[vl]     \n"
      "add         %[src_argb], %[src_argb], %[n]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_argb] "+r"(src_argb),  // %[src_argb]
        [dst_a] "+r"(dst_a),        // %[dst_a]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [n] "=&r"(n)                // %[n]
      :
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19");
}
#endif

#ifdef HAS_ARGBCOPYYTOALPHAROW_RVV
void ARGBCopyYToAlphaRow_RVV(const uint8_t* src, uint8_t* dst, int width) {
  int vl;
  size_t n;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e32, m8, ta, ma  \n"
      "slli        %[n], %[vl], 2                \n"
      "vle8.v      v16, (%[src])                 \n"
      "vsetvli     zero, %[n], e8, m8, ta, ma    \n"
      "vle8.v      v8, (%[dst])                  \n"
      "vsetvli     zero, %[vl], e32, m8, ta, ma  \n"
      "vzext.vf4   v24, v16                      \n"
      "vand.vx     v8, v8, %[mask]               \n"
      "vsll.vi     v24, v24, 24                  \n"
      "vor.vv      v8, v8, v24                   \n"
      "vsetvli     zero, %[n], e8, m8, ta, ma    \n"
      "vse8.v      v8, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl]         \n"
      "add         %[dst], %[dst], %[n]          \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src),         // %[src]
        [dst] "+r"(dst),         // %[dst]
        [w] "+r"(width),         // %[w]
        [vl] "=&r"(vl),          // %[vl]
        [n] "=&r"(n)             // %[n]
      : [mask] "r"(0x00ffffffu)  // %[mask]
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v24", "v25", "v26", "v27", "v28", "v29", "v30",
        "v31");
}
#endif

#ifdef HAS_CONVERT16TO8ROW_RVV
void Convert16To8Row_RVV(const uint16_t* src_y,
                         uint8_t* dst_y,
                         int scale,
                         int width) {
  int vl;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "vle16.v     v8, (%[src_y])                \n"
      "vmulhu.vx   v8, v8, %[scale]              \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnclipu.wi  v16, v8, 0                    \n"
      "vse8.v      v16, (%[dst_y])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_y], %[dst_y], %[vl]     \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_y], %[src_y], %[vl]     \n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),  // %[src_y]
        [dst_y] "+r"(dst_y),  // %[dst_y]
        [w] "+r"(width),      // %[w]
        [vl] "=&r"(vl)        // %[vl]
      : [scale] "r"(scale)    // %[scale]
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v16", "v17");
}
#endif

#ifdef HAS_CONVERT8TO16ROW_RVV
// Use scale to convert lsb formats to msb, depending how many bits there are:
// 512 = 9 bits
// 1024 = 10 bits
// 4096 = 12 bits
// 65536 = 16 bits
void Convert8To16Row_RVV(const uint8_t* src_y,
                         uint16_t* dst_y,
                         int bits,
                         int width) {
  int vl;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vle8.v      v16, (%[src_y])               \n"
      "vwcvtu.x.x.v v8, v16                      \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vmul.vx     v8, v8, %[k0101]              \n"
      "vsrl.vx     v8, v8, %[shift]              \n"
      "vse16.v     v8, (%[dst_y])                \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_y], %[src_y], %[vl]     \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_y], %[dst_y], %[vl]     \n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),  // %[src_y]
        [dst_y] "+r"(dst_y),  // %[dst_y]
        [w] "+r"(width),      // %[w]
        [vl] "=&r"(vl)        // %[vl]
      : [shift] "r"(16 - bits), [k0101] "r"(0x0101)
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v16", "v17");
}
#endif

#ifdef HAS_MULTIPLYROW_16_RVV
void MultiplyRow_16_RVV(const uint16_t* src_y,
                        uint16_t* dst_y,
                        int scale,
                        int width) {
  int vl;
  asm volatile(
      "1:          \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "vle16.v     v8, (%[src_y])                \n"
      "vmul.vx     v8, v8, %[scale]              \n"
      "vse16.v     v8, (%[dst_y])                \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_y], %[src_y], %[vl]     \n"
      "add         %[dst_y], %[dst_y], %[vl]     \n"
      "bgtz        %[w], 1b                      \n"
      : [src_y] "+r"(src_y),  // %[src_y]
        [dst_y] "+r"(dst_y),  // %[dst_y]
        [w] "+r"(width),      // %[w]
        [vl] "=&r"(vl)        // %[vl]
      : [scale] "r"(scale)    // %[scale]
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11");
}
#endif

#ifdef HAS_HALFROW_16TO8_RVV
void HalfRow_16To8_RVV(const uint16_t* src_uv,
                       ptrdiff_t src_uv_stride,
                       uint8_t* dst_uv,
                       int scale,
                       int width) {
  int vl;
  asm volatile(
      "slli        %[src_uv1], %[src_uv1], 1     \n"
      "add         %[src_uv1], %[src_uv], %[src_uv1]\n"
      "csrwi       vxrm, 0                       \n"

      "1:          \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "vle16.v     v8, (%[src_uv])               \n"
      "vle16.v     v12, (%[src_uv1])             \n"
      "vaaddu.vv   v8, v8, v12                   \n"
      "vmulhu.vx   v8, v8, %[scale]              \n"
      "vsetvli     zero, zero, e8, m2, ta, ma    \n"
      "vnclipu.wi  v16, v8, 0                    \n"
      "vse8.v      v16, (%[dst_uv])              \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_uv], %[dst_uv], %[vl]   \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_uv], %[src_uv], %[vl]   \n"
      "add         %[src_uv1], %[src_uv1], %[vl] \n"
      "bgtz        %[w], 1b                      \n"
      : [src_uv] "+r"(src_uv),         // %[src_uv]
        [src_uv1] "+r"(src_uv_stride), // %[src_uv1]
        [dst_uv] "+r"(dst_uv),         // %[dst_uv]
        [w] "+r"(width),               // %[w]
        [vl] "=&r"(vl)                 // %[vl]
      : [scale] "r"(scale)             // %[scale]
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17");
}
#endif

#ifdef HAS_HALFWIDTHROW_16TO8_RVV
void HalfWidthRow_16To8_RVV(const uint16_t* src_uv,
                            ptrdiff_t src_uv_stride,
                            uint8_t* dst_uv,
                            int scale,
                            int width) {
  int vl;
  asm volatile(
      "slli        %[t], %[t], 1                 \n"
      "add         %[t], %[s], %[t]              \n"

      "1:          \n"
      "vsetvli     %[vl], %[w], e16, m2, ta, ma  \n"
      "vlseg2e16.v v16, (%[s])                   \n"
      "vlseg2e16.v v20, (%[t])                   \n"
      "vwaddu.vx   v8, v16, %[c2]                \n"
      "vwaddu.wv   v8, v8, v18                   \n"
      "vwaddu.wv   v8, v8, v20                   \n"
      "vwaddu.wv   v8, v8, v22                   \n"
      "vnsrl.wi    v16, v8, 2                    \n"
      "vmulhu.vx   v16, v16, %[scale]            \n"
      "vsetvli     zero, zero, e8, m1, ta, ma    \n"
      "vnclipu.wi  v8, v16, 0                    \n"
      "vse8.v      v8, (%[dst_uv])               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst_uv], %[dst_uv], %[vl]   \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[s], %[s], %[vl]             \n"
      "add         %[t], %[t], %[vl]             \n"
      "bgtz        %[w], 1b                      \n"
      : [s] "+r"(src_uv),         // %[s]
        [t] "+r"(src_uv_stride),  // %[t]
        [dst_uv] "+r"(dst_uv),    // %[dst_uv]
        [w] "+r"(width),          // %[w]
        [vl] "=&r"(vl)            // %[vl]
      : [scale] "r"(scale),       // %[scale]
        [c2] "r"(2)               // %[c2]
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v16", "v17", "v18",
        "v19", "v20", "v21", "v22", "v23");
}

// Odd width: the last output pixel is a 1x2 average.
void HalfWidthRow_16To8_Odd_RVV(const uint16_t* src_uv,
                                ptrdiff_t src_uv_stride,
                                uint8_t* dst_uv,
                                int scale,
                                int width) {
  int n = width - 1;
  if (n > 0) {
    HalfWidthRow_16To8_RVV(src_uv, src_uv_stride, dst_uv, scale, n);
    src_uv += (ptrdiff_t)n * 2;
    dst_uv += n;
  }
  HalfWidthRow_16To8_Odd_C(src_uv, src_uv_stride, dst_uv, scale, 1);
}
#endif

#ifdef HAS_ARGBMIRRORROW_RVV
void ARGBMirrorRow_RVV(const uint8_t* src, uint8_t* dst, int width) {
  if (width <= 0) {
    return;
  }
  src += (ptrdiff_t)width * 4;
#if defined(LIBYUV_USE_VLSEG)
  int vl;
  ptrdiff_t byte_vl;
  asm volatile(
      "vsetvli     %[vl], %[w], e32, m8, ta, ma  \n"
      "slli        %[byte_vl], %[vl], 2          \n"
      "vid.v       v16                           \n"
      "addi        %[vl], %[vl], -1              \n"
      "vrsub.vx    v16, v16, %[vl]               \n"
      "addi        %[vl], %[vl], 1               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "bltz        %[w], 2f                      \n"
      "sub         %[src], %[src], %[byte_vl]    \n"
      "1:                                        \n"
      "vsetvli     zero, %[byte_vl], e8, m8, ta, ma\n"
      "vle8.v      v8, (%[src])                  \n"
      "sub         %[src], %[src], %[byte_vl]    \n"
      "sub         %[w], %[w], %[vl]             \n"
      "vsetvli     zero, %[vl], e32, m8, ta, ma  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vsetvli     zero, %[byte_vl], e8, m8, ta, ma\n"
      "vse8.v      v0, (%[dst])                  \n"
      "add         %[dst], %[dst], %[byte_vl]    \n"
      "bgez        %[w], 1b                      \n"
      "add         %[src], %[src], %[byte_vl]    \n"
      "2:                                        \n"
      "add         %[w], %[w], %[vl]             \n"
      "beqz        %[w], 3f                      \n"
      "vsetvli     %[vl], %[w], e32, m8, ta, ma  \n"
      "slli        %[byte_vl], %[vl], 2          \n"
      "vid.v       v16                           \n"
      "addi        %[vl], %[vl], -1              \n"
      "vrsub.vx    v16, v16, %[vl]               \n"
      "sub         %[src], %[src], %[byte_vl]    \n"
      "vsetvli     zero, %[byte_vl], e8, m8, ta, ma\n"
      "vle8.v      v8, (%[src])                  \n"
      "srli        %[vl], %[byte_vl], 2          \n"
      "vsetvli     zero, %[vl], e32, m8, ta, ma  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vsetvli     zero, %[byte_vl], e8, m8, ta, ma\n"
      "vse8.v      v0, (%[dst])                  \n"
      "3:                                        \n"
      : [src] "+r"(src),          // %[src]
        [dst] "+r"(dst),          // %[dst]
        [w] "+r"(width),          // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [byte_vl] "=&r"(byte_vl)  // %[byte_vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
        "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16",
        "v17", "v18", "v19", "v20", "v21", "v22", "v23");
#else
  // Gather VLEN / 16 bytes (LMUL = mf2) at a time so vrgather.vv runs in 1
  // cycle on SiFive X280/X390 with zero vsetvli inside the 2x main loop.
  size_t bw = (size_t)width * 4;
  size_t n, n2, t;
  asm volatile(
      "vsetvli     %[n], zero, e8, mf2, ta, ma   \n"
      "li          %[t], 256                     \n"
      "bgeu        %[t], %[n], 0f                \n"
      "mv          %[n], %[t]                    \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "0:                                        \n"
      "vid.v       v16                           \n"
      "vxor.vi     v16, v16, 3                   \n"
      "addi        %[t], %[n], -1                \n"
      "vrsub.vx    v16, v16, %[t]                \n"
      "slli        %[n2], %[n], 1                \n"
      "bltu        %[bw], %[n2], 2f              \n"
      "1:                                        \n"
      "sub         %[src], %[src], %[n]          \n"
      "vle8.v      v8, (%[src])                  \n"
      "sub         %[src], %[src], %[n]          \n"
      "vle8.v      v9, (%[src])                  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vrgather.vv v1, v9, v16                   \n"
      "vse8.v      v0, (%[dst])                  \n"
      "add         %[dst], %[dst], %[n]          \n"
      "vse8.v      v1, (%[dst])                  \n"
      "add         %[dst], %[dst], %[n]          \n"
      "sub         %[bw], %[bw], %[n2]           \n"
      "bgeu        %[bw], %[n2], 1b              \n"
      "2:                                        \n"
      "bltu        %[bw], %[n], 3f               \n"
      "sub         %[src], %[src], %[n]          \n"
      "vle8.v      v8, (%[src])                  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vse8.v      v0, (%[dst])                  \n"
      "add         %[dst], %[dst], %[n]          \n"
      "sub         %[bw], %[bw], %[n]            \n"
      "3:                                        \n"
      "beqz        %[bw], 4f                     \n"
      "vsetvli     zero, %[bw], e8, mf2, ta, ma  \n"
      "vid.v       v16                           \n"
      "vxor.vi     v16, v16, 3                   \n"
      "addi        %[t], %[bw], -1               \n"
      "vrsub.vx    v16, v16, %[t]                \n"
      "sub         %[src], %[src], %[bw]         \n"
      "vle8.v      v8, (%[src])                  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vse8.v      v0, (%[dst])                  \n"
      "4:                                        \n"
      : [src] "+r"(src),  // %[src]
        [dst] "+r"(dst),  // %[dst]
        [bw] "+r"(bw),    // %[bw]
        [n] "=&r"(n),     // %[n]
        [n2] "=&r"(n2),   // %[n2]
        [t] "=&r"(t)      // %[t]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v8", "v9", "v16");
#endif
}
#endif  // HAS_ARGBMIRRORROW_RVV

#ifdef HAS_ARGBSETROW_RVV
void ARGBSetRow_RVV(uint8_t* dst_argb, uint32_t v32, int width) {
  size_t vl, n;
  // Store with e8 so dst_argb does not need 4 byte alignment.
  asm volatile(
      "vsetvli     %[vl], zero, e32, m8, ta, ma  \n"
      "vmv.v.x     v8, %[v32]                    \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e32, m8, ta, ma  \n"
      "slli        %[n], %[vl], 2                \n"
      "vsetvli     zero, %[n], e8, m8, ta, ma    \n"
      "vse8.v      v8, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst], %[dst], %[n]          \n"
      "bnez        %[w], 1b                      \n"
      : [dst] "+r"(dst_argb),  // %[dst]
        [w] "+r"(width),       // %[w]
        [vl] "=&r"(vl),        // %[vl]
        [n] "=&r"(n)           // %[n]
      : [v32] "r"(v32)         // %[v32]
      : RVV_VL_CLOBBER "memory", "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15");
}
#endif  // HAS_ARGBSETROW_RVV

#ifdef HAS_ARGBSHUFFLEROW_RVV
// Shuffle the 4 bytes of each ARGB pixel with a 16 byte shuffler table (only
// the first 4 entries are used, the pattern repeats every pixel), e.g.
// {0, 1, 2, 3} is a copy and {2, 1, 0, 3} swaps R and B.
// With LIBYUV_USE_VLSEG the byte index vector is index[i] = (i & ~3) +
// shuffler[i & 3], gathered with a 16 bit index so any VLEN works (e8 indices
// would be limited to 256 bytes).
void ARGBShuffleRow_RVV(const uint8_t* src_argb,
                        uint8_t* dst_argb,
                        const uint8_t* shuffler,
                        int width) {
  if (width <= 0) {
    return;
  }
#if defined(LIBYUV_USE_VLSEG)
  size_t vl;
  size_t w = (size_t)width * 4;  // bytes
  // The 4 shuffler bytes packed little endian so a 32 bit broadcast lays them
  // out as s0 s1 s2 s3 s0 s1 s2 s3 ... in memory order.
  uint32_t pattern = (uint32_t)shuffler[0] | ((uint32_t)shuffler[1] << 8) |
                     ((uint32_t)shuffler[2] << 16) |
                     ((uint32_t)shuffler[3] << 24);
  asm volatile(
      // v16..v23 (e16, m8): index = (i & ~3) + shuffler[i & 3].
      "vsetvli     %[vl], zero, e16, m8, ta, ma  \n"
      "vid.v       v16                           \n"
      "vand.vi     v16, v16, -4                  \n"
      "srli        %[vl], %[vl], 2               \n"
      "vsetvli     zero, %[vl], e32, m4, ta, ma  \n"
      "vmv.v.x     v8, %[pattern]                \n"  // s0 s1 s2 s3 ...
      "vsetvli     %[vl], zero, e16, m8, ta, ma  \n"
      "vzext.vf2   v24, v8                       \n"  // bytes -> e16
      "vadd.vv     v16, v16, v24                 \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "andi        %[vl], %[vl], -4              \n"  // whole pixels
      "vsetvli     zero, %[vl], e8, m4, ta, ma   \n"
      "vle8.v      v8, (%[src])                  \n"
      "vrgatherei16.vv v0, v8, v16               \n"
      "vse8.v      v0, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl]         \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bnez        %[w], 1b                      \n"
      : [src] "+r"(src_argb),   // %[src]
        [dst] "+r"(dst_argb),   // %[dst]
        [w] "+r"(w),            // %[w]
        [vl] "=&r"(vl)          // %[vl]
      : [pattern] "r"(pattern)  // %[pattern]
      : RVV_VL_CLOBBER "memory", "v0", "v1", "v2", "v3", "v8", "v9", "v10",
        "v11", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24",
        "v25", "v26", "v27", "v28", "v29", "v30", "v31");
#else
  uint32_t pattern;
  __builtin_memcpy(&pattern, shuffler, sizeof(pattern));
  ShuffleRow_RVV(src_argb, dst_argb, width, 4, 4, pattern, 0);
#endif
}
#endif  // HAS_ARGBSHUFFLEROW_RVV

#ifdef HAS_AR64SHUFFLEROW_RVV
// Shuffle the 8 bytes of each AR64 pixel using the first 8 entries of shuffler.
// Uses e8,mf2 vrgather.vv for single-cycle gathers on SiFive X280/X390.
void AR64ShuffleRow_RVV(const uint8_t* src_ar64,
                        uint8_t* dst_ar64,
                        const uint8_t* shuffler,
                        int width) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width * 8;  // bytes
  size_t n, n2, vl;
  asm volatile(
      "vsetivli    zero, 8, e8, mf2, ta, ma      \n"
      "vle8.v      v0, (%[shuf])                 \n"
      "vsetvli     %[n], zero, e8, mf2, ta, ma   \n"
      "li          %[vl], 256                    \n"
      "bgeu        %[vl], %[n], 0f               \n"
      "mv          %[n], %[vl]                   \n"
      "0:                                        \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "vid.v       v4                            \n"
      "vand.vi     v5, v4, 7                     \n"
      "vand.vi     v4, v4, -8                    \n"
      "vrgather.vv v1, v0, v5                    \n"
      "vadd.vv     v1, v1, v4                    \n"
      "slli        %[n2], %[n], 1                \n"
      "bltu        %[w], %[n2], 2f               \n"
      "1:                                        \n"
      "vle8.v      v8, (%[src])                  \n"
      "add         %[src], %[src], %[n]          \n"
      "vle8.v      v9, (%[src])                  \n"
      "add         %[src], %[src], %[n]          \n"
      "vrgather.vv v12, v8, v1                   \n"
      "vrgather.vv v13, v9, v1                   \n"
      "vse8.v      v12, (%[dst])                 \n"
      "add         %[dst], %[dst], %[n]          \n"
      "vse8.v      v13, (%[dst])                 \n"
      "add         %[dst], %[dst], %[n]          \n"
      "sub         %[w], %[w], %[n2]             \n"
      "bgeu        %[w], %[n2], 1b               \n"
      "2:                                        \n"
      "beqz        %[w], 4f                      \n"
      "3:                                        \n"
      "mv          %[vl], %[w]                   \n"  // min(w, n): whole pixels,
      "bleu        %[vl], %[n], 5f               \n"  // within the index table
      "mv          %[vl], %[n]                   \n"
      "5:                                        \n"
      "vsetvli     zero, %[vl], e8, mf2, ta, ma  \n"
      "vle8.v      v8, (%[src])                  \n"
      "vrgather.vv v12, v8, v1                   \n"
      "vse8.v      v12, (%[dst])                 \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl]         \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bnez        %[w], 3b                      \n"
      "4:                                        \n"
      : [src] "+r"(src_ar64),  // %[src]
        [dst] "+r"(dst_ar64),  // %[dst]
        [w] "+r"(w),           // %[w]
        [n] "=&r"(n),          // %[n]
        [n2] "=&r"(n2),        // %[n2]
        [vl] "=&r"(vl)         // %[vl]
      : [shuf] "r"(shuffler)   // %[shuf]
      : "memory", RVV_VL_CLOBBER "v0", "v1", "v4", "v5", "v8", "v9", "v12",
        "v13");
}
#endif  // HAS_AR64SHUFFLEROW_RVV

#ifdef HAS_MIRRORUVROW_RVV
void MirrorUVRow_RVV(const uint8_t* src_uv, uint8_t* dst_uv, int width) {
  if (width <= 0) {
    return;
  }
  src_uv += (ptrdiff_t)width * 2;
#if defined(LIBYUV_USE_VLSEG)
  int vl;
  ptrdiff_t byte_vl;
  asm volatile(
      "vsetvli     %[vl], %[w], e16, m8, ta, ma  \n"
      "slli        %[byte_vl], %[vl], 1          \n"
      "vid.v       v16                           \n"
      "addi        %[vl], %[vl], -1              \n"
      "vrsub.vx    v16, v16, %[vl]               \n"
      "addi        %[vl], %[vl], 1               \n"
      "sub         %[w], %[w], %[vl]             \n"
      "bltz        %[w], 2f                      \n"
      "sub         %[src], %[src], %[byte_vl]    \n"
      "1:                                        \n"
      "vsetvli     zero, %[byte_vl], e8, m8, ta, ma\n"
      "vle8.v      v8, (%[src])                  \n"
      "sub         %[src], %[src], %[byte_vl]    \n"
      "sub         %[w], %[w], %[vl]             \n"
      "vsetvli     zero, %[vl], e16, m8, ta, ma  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vsetvli     zero, %[byte_vl], e8, m8, ta, ma\n"
      "vse8.v      v0, (%[dst])                  \n"
      "add         %[dst], %[dst], %[byte_vl]    \n"
      "bgez        %[w], 1b                      \n"
      "add         %[src], %[src], %[byte_vl]    \n"
      "2:                                        \n"
      "add         %[w], %[w], %[vl]             \n"
      "beqz        %[w], 3f                      \n"
      "vsetvli     %[vl], %[w], e16, m8, ta, ma  \n"
      "slli        %[byte_vl], %[vl], 1          \n"
      "vid.v       v16                           \n"
      "addi        %[vl], %[vl], -1              \n"
      "vrsub.vx    v16, v16, %[vl]               \n"
      "sub         %[src], %[src], %[byte_vl]    \n"
      "vsetvli     zero, %[byte_vl], e8, m8, ta, ma\n"
      "vle8.v      v8, (%[src])                  \n"
      "srli        %[vl], %[byte_vl], 1          \n"
      "vsetvli     zero, %[vl], e16, m8, ta, ma  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vsetvli     zero, %[byte_vl], e8, m8, ta, ma\n"
      "vse8.v      v0, (%[dst])                  \n"
      "3:                                        \n"
      : [src] "+r"(src_uv),       // %[src]
        [dst] "+r"(dst_uv),       // %[dst]
        [w] "+r"(width),          // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [byte_vl] "=&r"(byte_vl)  // %[byte_vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
        "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16",
        "v17", "v18", "v19", "v20", "v21", "v22", "v23");
#else
  size_t bw = (size_t)width * 2;
  size_t n, n2, t;
  asm volatile(
      "vsetvli     %[n], zero, e8, mf2, ta, ma   \n"
      "li          %[t], 256                     \n"
      "bgeu        %[t], %[n], 0f                \n"
      "mv          %[n], %[t]                    \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "0:                                        \n"
      "vid.v       v16                           \n"
      "vxor.vi     v16, v16, 1                   \n"
      "addi        %[t], %[n], -1                \n"
      "vrsub.vx    v16, v16, %[t]                \n"
      "slli        %[n2], %[n], 1                \n"
      "bltu        %[bw], %[n2], 2f              \n"
      "1:                                        \n"
      "sub         %[src], %[src], %[n]          \n"
      "vle8.v      v8, (%[src])                  \n"
      "sub         %[src], %[src], %[n]          \n"
      "vle8.v      v9, (%[src])                  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vrgather.vv v1, v9, v16                   \n"
      "vse8.v      v0, (%[dst])                  \n"
      "add         %[dst], %[dst], %[n]          \n"
      "vse8.v      v1, (%[dst])                  \n"
      "add         %[dst], %[dst], %[n]          \n"
      "sub         %[bw], %[bw], %[n2]           \n"
      "bgeu        %[bw], %[n2], 1b              \n"
      "2:                                        \n"
      "bltu        %[bw], %[n], 3f               \n"
      "sub         %[src], %[src], %[n]          \n"
      "vle8.v      v8, (%[src])                  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vse8.v      v0, (%[dst])                  \n"
      "add         %[dst], %[dst], %[n]          \n"
      "sub         %[bw], %[bw], %[n]            \n"
      "3:                                        \n"
      "beqz        %[bw], 4f                     \n"
      "vsetvli     zero, %[bw], e8, mf2, ta, ma  \n"
      "vid.v       v16                           \n"
      "vxor.vi     v16, v16, 1                   \n"
      "addi        %[t], %[bw], -1               \n"
      "vrsub.vx    v16, v16, %[t]                \n"
      "sub         %[src], %[src], %[bw]         \n"
      "vle8.v      v8, (%[src])                  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vse8.v      v0, (%[dst])                  \n"
      "4:                                        \n"
      : [src] "+r"(src_uv),  // %[src]
        [dst] "+r"(dst_uv),  // %[dst]
        [bw] "+r"(bw),       // %[bw]
        [n] "=&r"(n),        // %[n]
        [n2] "=&r"(n2),      // %[n2]
        [t] "=&r"(t)         // %[t]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v8", "v9", "v16");
#endif
}
#endif  // HAS_MIRRORUVROW_RVV

#ifdef HAS_MIRRORROW_RVV
void MirrorRow_RVV(const uint8_t* src, uint8_t* dst, int width) {
  if (width <= 0) {
    return;
  }
  src += width;
#if defined(LIBYUV_USE_VLSEG)
  int vl;
  asm volatile(
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "vsetvli     zero, %[vl], e16, m8, ta, ma  \n"
      "vid.v       v16                           \n"
      "addi        %[vl], %[vl], -1              \n"
      "vrsub.vx    v16, v16, %[vl]               \n"
      "addi        %[vl], %[vl], 1               \n"
      "vsetvli     zero, %[vl], e8, m4, ta, ma   \n"
      "sub         %[w], %[w], %[vl]             \n"
      "bltz        %[w], 2f                      \n"
      "sub         %[src], %[src], %[vl]         \n"
      "1:                                        \n"
      "vle8.v      v8, (%[src])                  \n"
      "sub         %[src], %[src], %[vl]         \n"
      "sub         %[w], %[w], %[vl]             \n"
      "vrgatherei16.vv v0, v8, v16               \n"
      "vse8.v      v0, (%[dst])                  \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgez        %[w], 1b                      \n"
      "add         %[src], %[src], %[vl]         \n"
      "2:                                        \n"
      "add         %[w], %[w], %[vl]             \n"
      "beqz        %[w], 3f                      \n"
      "vsetvli     %[vl], %[w], e16, m8, ta, ma  \n"
      "vid.v       v16                           \n"
      "addi        %[vl], %[vl], -1              \n"
      "vrsub.vx    v16, v16, %[vl]               \n"
      "addi        %[vl], %[vl], 1               \n"
      "vsetvli     zero, %[vl], e8, m4, ta, ma   \n"
      "sub         %[src], %[src], %[vl]         \n"
      "vle8.v      v8, (%[src])                  \n"
      "vrgatherei16.vv v0, v8, v16               \n"
      "vse8.v      v0, (%[dst])                  \n"
      "3:                                        \n"
      : [src] "+r"(src),  // %[src]
        [dst] "+r"(dst),  // %[dst]
        [w] "+r"(width),  // %[w]
        [vl] "=&r"(vl)    // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
        "v10", "v11", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23");
#else
  size_t bw = (size_t)width;
  size_t n, n2, t;
  asm volatile(
      "vsetvli     %[n], zero, e8, mf2, ta, ma   \n"
      "li          %[t], 256                     \n"
      "bgeu        %[t], %[n], 0f                \n"
      "mv          %[n], %[t]                    \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "0:                                        \n"
      "vid.v       v16                           \n"
      "addi        %[t], %[n], -1                \n"
      "vrsub.vx    v16, v16, %[t]                \n"
      "slli        %[n2], %[n], 1                \n"
      "bltu        %[bw], %[n2], 2f              \n"
      "1:                                        \n"
      "sub         %[src], %[src], %[n]          \n"
      "vle8.v      v8, (%[src])                  \n"
      "sub         %[src], %[src], %[n]          \n"
      "vle8.v      v9, (%[src])                  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vrgather.vv v1, v9, v16                   \n"
      "vse8.v      v0, (%[dst])                  \n"
      "add         %[dst], %[dst], %[n]          \n"
      "vse8.v      v1, (%[dst])                  \n"
      "add         %[dst], %[dst], %[n]          \n"
      "sub         %[bw], %[bw], %[n2]           \n"
      "bgeu        %[bw], %[n2], 1b              \n"
      "2:                                        \n"
      "bltu        %[bw], %[n], 3f               \n"
      "sub         %[src], %[src], %[n]          \n"
      "vle8.v      v8, (%[src])                  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vse8.v      v0, (%[dst])                  \n"
      "add         %[dst], %[dst], %[n]          \n"
      "sub         %[bw], %[bw], %[n]            \n"
      "3:                                        \n"
      "beqz        %[bw], 4f                     \n"
      "vsetvli     zero, %[bw], e8, mf2, ta, ma  \n"
      "vid.v       v16                           \n"
      "addi        %[t], %[bw], -1               \n"
      "vrsub.vx    v16, v16, %[t]                \n"
      "sub         %[src], %[src], %[bw]         \n"
      "vle8.v      v8, (%[src])                  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vse8.v      v0, (%[dst])                  \n"
      "4:                                        \n"
      : [src] "+r"(src),  // %[src]
        [dst] "+r"(dst),  // %[dst]
        [bw] "+r"(bw),    // %[bw]
        [n] "=&r"(n),     // %[n]
        [n2] "=&r"(n2),   // %[n2]
        [t] "=&r"(t)      // %[t]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v8", "v9", "v16");
#endif
}
#endif  // HAS_MIRRORROW_RVV

#ifdef HAS_MIRRORSPLITUVROW_RVV
void MirrorSplitUVRow_RVV(const uint8_t* src_uv,
                          uint8_t* dst_u,
                          uint8_t* dst_v,
                          int width) {
  if (width <= 0) {
    return;
  }
  src_uv += (ptrdiff_t)width * 2;
#if defined(LIBYUV_USE_VLSEG)
  int vl;
  ptrdiff_t byte_vl;
  asm volatile(
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "vsetvli     zero, %[vl], e16, m8, ta, ma  \n"
      "vid.v       v16                           \n"
      "addi        %[vl], %[vl], -1              \n"
      "vrsub.vx    v16, v16, %[vl]               \n"
      "addi        %[vl], %[vl], 1               \n"
      "vsetvli     zero, %[vl], e8, m4, ta, ma   \n"
      "slli        %[byte_vl], %[vl], 1          \n"
      "sub         %[w], %[w], %[vl]             \n"
      "bltz        %[w], 2f                      \n"
      "sub         %[src], %[src], %[byte_vl]    \n"
      "1:                                        \n"
      "vlseg2e8.v  v8, (%[src])                  \n"
      "sub         %[src], %[src], %[byte_vl]    \n"
      "sub         %[w], %[w], %[vl]             \n"
      "vrgatherei16.vv v0, v8, v16               \n"
      "vrgatherei16.vv v4, v12, v16              \n"
      "vse8.v      v0, (%[dst_u])                \n"
      "vse8.v      v4, (%[dst_v])                \n"
      "add         %[dst_u], %[dst_u], %[vl]     \n"
      "add         %[dst_v], %[dst_v], %[vl]     \n"
      "bgez        %[w], 1b                      \n"
      "add         %[src], %[src], %[byte_vl]    \n"
      "2:                                        \n"
      "add         %[w], %[w], %[vl]             \n"
      "beqz        %[w], 3f                      \n"
      "vsetvli     %[vl], %[w], e16, m8, ta, ma  \n"
      "vid.v       v16                           \n"
      "addi        %[vl], %[vl], -1              \n"
      "vrsub.vx    v16, v16, %[vl]               \n"
      "addi        %[vl], %[vl], 1               \n"
      "vsetvli     zero, %[vl], e8, m4, ta, ma   \n"
      "slli        %[byte_vl], %[vl], 1          \n"
      "sub         %[src], %[src], %[byte_vl]    \n"
      "vlseg2e8.v  v8, (%[src])                  \n"
      "vrgatherei16.vv v0, v8, v16               \n"
      "vrgatherei16.vv v4, v12, v16              \n"
      "vse8.v      v0, (%[dst_u])                \n"
      "vse8.v      v4, (%[dst_v])                \n"
      "3:                                        \n"
      : [src] "+r"(src_uv),       // %[src]
        [dst_u] "+r"(dst_u),      // %[dst_u]
        [dst_v] "+r"(dst_v),      // %[dst_v]
        [w] "+r"(width),          // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [byte_vl] "=&r"(byte_vl)  // %[byte_vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
        "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16",
        "v17", "v18", "v19", "v20", "v21", "v22", "v23");
#else
  size_t w = (size_t)width;
  size_t n, n2, bn, t;
  asm volatile(
      "vsetvli     %[n], zero, e8, mf2, ta, ma   \n"
      "li          %[t], 256                     \n"
      "bgeu        %[t], %[n], 0f                \n"
      "mv          %[n], %[t]                    \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "0:                                        \n"
      "vid.v       v16                           \n"
      "addi        %[t], %[n], -1                \n"
      "vrsub.vx    v16, v16, %[t]                \n"
      "slli        %[n2], %[n], 1                \n"
      "mv          %[bn], %[n2]                  \n"
      "bltu        %[w], %[n2], 2f               \n"
      "1:                                        \n"
      "vsetvli     zero, %[bn], e8, m1, ta, ma   \n"
      "sub         %[src], %[src], %[bn]         \n"
      "vle8.v      v8, (%[src])                  \n"
      "sub         %[src], %[src], %[bn]         \n"
      "vle8.v      v9, (%[src])                  \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "vnsrl.wi    v4, v8, 0                     \n"
      "vnsrl.wi    v5, v8, 8                     \n"
      "vnsrl.wi    v6, v9, 0                     \n"
      "vnsrl.wi    v7, v9, 8                     \n"
      "vrgather.vv v0, v4, v16                   \n"
      "vrgather.vv v1, v5, v16                   \n"
      "vrgather.vv v2, v6, v16                   \n"
      "vrgather.vv v3, v7, v16                   \n"
      "vse8.v      v0, (%[dst_u])                \n"
      "add         %[dst_u], %[dst_u], %[n]      \n"
      "vse8.v      v2, (%[dst_u])                \n"
      "add         %[dst_u], %[dst_u], %[n]      \n"
      "vse8.v      v1, (%[dst_v])                \n"
      "add         %[dst_v], %[dst_v], %[n]      \n"
      "vse8.v      v3, (%[dst_v])                \n"
      "add         %[dst_v], %[dst_v], %[n]      \n"
      "sub         %[w], %[w], %[n2]             \n"
      "bgeu        %[w], %[n2], 1b               \n"
      "2:                                        \n"
      "bltu        %[w], %[n], 3f                \n"
      "vsetvli     zero, %[bn], e8, m1, ta, ma   \n"
      "sub         %[src], %[src], %[bn]         \n"
      "vle8.v      v8, (%[src])                  \n"
      "vsetvli     zero, %[n], e8, mf2, ta, ma   \n"
      "vnsrl.wi    v4, v8, 0                     \n"
      "vnsrl.wi    v5, v8, 8                     \n"
      "vrgather.vv v0, v4, v16                   \n"
      "vrgather.vv v1, v5, v16                   \n"
      "vse8.v      v0, (%[dst_u])                \n"
      "add         %[dst_u], %[dst_u], %[n]      \n"
      "vse8.v      v1, (%[dst_v])                \n"
      "add         %[dst_v], %[dst_v], %[n]      \n"
      "sub         %[w], %[w], %[n]              \n"
      "3:                                        \n"
      "beqz        %[w], 4f                      \n"
      "slli        %[bn], %[w], 1                \n"
      "vsetvli     zero, %[bn], e8, m1, ta, ma   \n"
      "sub         %[src], %[src], %[bn]         \n"
      "vle8.v      v8, (%[src])                  \n"
      "vsetvli     zero, %[w], e8, mf2, ta, ma   \n"
      "vid.v       v16                           \n"
      "addi        %[t], %[w], -1                \n"
      "vrsub.vx    v16, v16, %[t]                \n"
      "vnsrl.wi    v4, v8, 0                     \n"
      "vnsrl.wi    v5, v8, 8                     \n"
      "vrgather.vv v0, v4, v16                   \n"
      "vrgather.vv v1, v5, v16                   \n"
      "vse8.v      v0, (%[dst_u])                \n"
      "vse8.v      v1, (%[dst_v])                \n"
      "4:                                        \n"
      : [src] "+r"(src_uv),   // %[src]
        [dst_u] "+r"(dst_u),  // %[dst_u]
        [dst_v] "+r"(dst_v),  // %[dst_v]
        [w] "+r"(w),          // %[w]
        [n] "=&r"(n),         // %[n]
        [n2] "=&r"(n2),       // %[n2]
        [bn] "=&r"(bn),       // %[bn]
        [t] "=&r"(t)          // %[t]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
        "v6", "v7", "v8", "v9", "v16");
#endif
}
#endif  // HAS_MIRRORSPLITUVROW_RVV

#ifdef HAS_RGB24MIRRORROW_RVV
void RGB24MirrorRow_RVV(const uint8_t* src_rgb24,
                        uint8_t* dst_rgb24,
                        int width) {
  if (width <= 0) {
    return;
  }
  src_rgb24 += (ptrdiff_t)width * 3;
#if defined(LIBYUV_USE_VLSEG)
  int vl;
  ptrdiff_t byte_vl;
  asm volatile(
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma  \n"
      "vid.v       v16                           \n"
      "addi        %[vl], %[vl], -1              \n"
      "vrsub.vx    v16, v16, %[vl]               \n"
      "addi        %[vl], %[vl], 1               \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"
      "slli        %[byte_vl], %[vl], 1          \n"
      "add         %[byte_vl], %[byte_vl], %[vl] \n"
      "sub         %[w], %[w], %[vl]             \n"
      "bltz        %[w], 2f                      \n"
      "sub         %[src], %[src], %[byte_vl]    \n"
      "1:                                        \n"
      "vlseg3e8.v  v8, (%[src])                  \n"
      "sub         %[src], %[src], %[byte_vl]    \n"
      "sub         %[w], %[w], %[vl]             \n"
      "vrgatherei16.vv v0, v8, v16               \n"
      "vrgatherei16.vv v2, v10, v16              \n"
      "vrgatherei16.vv v4, v12, v16              \n"
      "vsseg3e8.v  v0, (%[dst])                  \n"
      "add         %[dst], %[dst], %[byte_vl]    \n"
      "bgez        %[w], 1b                      \n"
      "add         %[src], %[src], %[byte_vl]    \n"
      "2:                                        \n"
      "add         %[w], %[w], %[vl]             \n"
      "beqz        %[w], 3f                      \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "vid.v       v16                           \n"
      "addi        %[vl], %[vl], -1              \n"
      "vrsub.vx    v16, v16, %[vl]               \n"
      "addi        %[vl], %[vl], 1               \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"
      "slli        %[byte_vl], %[vl], 1          \n"
      "add         %[byte_vl], %[byte_vl], %[vl] \n"
      "sub         %[src], %[src], %[byte_vl]    \n"
      "vlseg3e8.v  v8, (%[src])                  \n"
      "vrgatherei16.vv v0, v8, v16               \n"
      "vrgatherei16.vv v2, v10, v16              \n"
      "vrgatherei16.vv v4, v12, v16              \n"
      "vsseg3e8.v  v0, (%[dst])                  \n"
      "3:                                        \n"
      : [src] "+r"(src_rgb24),    // %[src]
        [dst] "+r"(dst_rgb24),    // %[dst]
        [w] "+r"(width),          // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [byte_vl] "=&r"(byte_vl)  // %[byte_vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
        "v8", "v9", "v10", "v11", "v12", "v13", "v16", "v17", "v18", "v19");
#else
  // Mirror floor((VLEN / 16) / 3) 3-byte pixels per e8,mf2 vrgather.vv so
  // vlseg3/vsseg3 are avoided and vrgather runs in 1 cycle on X280/X390.
  size_t w = (size_t)width;
  size_t n, n2, bn, t;
  asm volatile(
      "vsetvli     %[t], zero, e8, mf2, ta, ma   \n"
      "li          %[n], 192                     \n"
      "bgeu        %[n], %[t], 0f                \n"
      "mv          %[t], %[n]                    \n"
      "0:                                        \n"
      "divu        %[n], %[t], %[k3]             \n"
      "slli        %[bn], %[n], 1                \n"
      "add         %[bn], %[bn], %[n]            \n"  // bn = 3 * n
      "vsetvli     zero, %[bn], e8, mf2, ta, ma  \n"
      "vid.v       v16                           \n"
      "vmulhu.vx   v4, v16, %[k171]              \n"
      "vsrl.vi     v4, v4, 1                     \n"  // p = j / 3
      "addi        %[t], %[bn], -3               \n"
      "vadd.vx     v16, v16, %[t]                \n"
      "vnmsac.vx   v16, %[k6], v4                \n"  // (bn - 3) + j - 6 * p
      "slli        %[n2], %[n], 1                \n"
      "bltu        %[w], %[n2], 2f               \n"
      "1:                                        \n"
      "sub         %[src], %[src], %[bn]         \n"
      "vle8.v      v8, (%[src])                  \n"
      "sub         %[src], %[src], %[bn]         \n"
      "vle8.v      v9, (%[src])                  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vrgather.vv v1, v9, v16                   \n"
      "vse8.v      v0, (%[dst])                  \n"
      "add         %[dst], %[dst], %[bn]         \n"
      "vse8.v      v1, (%[dst])                  \n"
      "add         %[dst], %[dst], %[bn]         \n"
      "sub         %[w], %[w], %[n2]             \n"
      "bgeu        %[w], %[n2], 1b               \n"
      "2:                                        \n"
      "bltu        %[w], %[n], 3f                \n"
      "sub         %[src], %[src], %[bn]         \n"
      "vle8.v      v8, (%[src])                  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vse8.v      v0, (%[dst])                  \n"
      "add         %[dst], %[dst], %[bn]         \n"
      "sub         %[w], %[w], %[n]              \n"
      "3:                                        \n"
      "beqz        %[w], 4f                      \n"
      "slli        %[bn], %[w], 1                \n"
      "add         %[bn], %[bn], %[w]            \n"
      "vsetvli     zero, %[bn], e8, mf2, ta, ma  \n"
      "vid.v       v16                           \n"
      "vmulhu.vx   v4, v16, %[k171]              \n"
      "vsrl.vi     v4, v4, 1                     \n"
      "addi        %[t], %[bn], -3               \n"
      "vadd.vx     v16, v16, %[t]                \n"
      "vnmsac.vx   v16, %[k6], v4                \n"
      "sub         %[src], %[src], %[bn]         \n"
      "vle8.v      v8, (%[src])                  \n"
      "vrgather.vv v0, v8, v16                   \n"
      "vse8.v      v0, (%[dst])                  \n"
      "4:                                        \n"
      : [src] "+r"(src_rgb24),  // %[src]
        [dst] "+r"(dst_rgb24),  // %[dst]
        [w] "+r"(w),            // %[w]
        [n] "=&r"(n),           // %[n]
        [n2] "=&r"(n2),         // %[n2]
        [bn] "=&r"(bn),         // %[bn]
        [t] "=&r"(t)            // %[t]
      : [k3] "r"(3L),           // %[k3]
        [k6] "r"(6L),           // %[k6]
        [k171] "r"(171L)        // %[k171]
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v4", "v8", "v9", "v16");
#endif
}
#endif  // HAS_RGB24MIRRORROW_RVV

#ifdef HAS_SSIM4X4ROW_RVV
#define SSIM4X4_LOAD_RVV(ptr_a, ptr_b)          \
  "vlseg4e8.v  v0, (" #ptr_a                    \
  ")             \n"                            \
  "vlseg4e8.v  v4, (" #ptr_b                    \
  ")             \n"                            \
  "vwaddu.vv   v10, v0, v1                  \n" \
  "vwaddu.vv   v11, v2, v3                  \n" \
  "vwaddu.vv   v12, v4, v5                  \n" \
  "vwaddu.vv   v13, v6, v7                  \n" \
  "vwmulu.vv   v14, v0, v4                  \n" \
  "vwmulu.vv   v15, v1, v5                  \n" \
  "vwmulu.vv   v24, v2, v6                  \n" \
  "vwmulu.vv   v25, v3, v7                  \n" \
  "vwmulu.vv   v26, v0, v0                  \n" \
  "vwmulu.vv   v27, v1, v1                  \n" \
  "vwmulu.vv   v28, v2, v2                  \n" \
  "vwmulu.vv   v29, v3, v3                  \n" \
  "vwmulu.vv   v0, v4, v4                   \n" \
  "vwmulu.vv   v1, v5, v5                   \n" \
  "vwmulu.vv   v2, v6, v6                   \n" \
  "vwmulu.vv   v3, v7, v7                   \n"

#define SSIM4X4_ACCUM_RVV(ptr_a, ptr_b) \
  "vsetvli     zero, zero, e8, mf2, ta, ma  \n" \
  SSIM4X4_LOAD_RVV(ptr_a, ptr_b)                \
  "vsetvli     zero, zero, e16, m1, ta, ma  \n" \
  "vadd.vv     v10, v10, v11                \n" \
  "vadd.vv     v12, v12, v13                \n" \
  "vadd.vv     v8, v8, v10                  \n" \
  "vadd.vv     v9, v9, v12                  \n" \
  "vwaddu.wv   v22, v22, v14                \n" \
  "vwaddu.wv   v22, v22, v15                \n" \
  "vwaddu.wv   v22, v22, v24                \n" \
  "vwaddu.wv   v22, v22, v25                \n" \
  "vwaddu.wv   v20, v20, v26                \n" \
  "vwaddu.wv   v20, v20, v27                \n" \
  "vwaddu.wv   v20, v20, v28                \n" \
  "vwaddu.wv   v20, v20, v29                \n" \
  "vwaddu.wv   v20, v20, v0                 \n" \
  "vwaddu.wv   v20, v20, v1                 \n" \
  "vwaddu.wv   v20, v20, v2                 \n" \
  "vwaddu.wv   v20, v20, v3                 \n"

void Ssim4x4Row_RVV(const uint8_t* src_a,
                    int stride_a,
                    const uint8_t* src_b,
                    int stride_b,
                    uint32_t* dst,
                    int width) {
  size_t vl;
  size_t byte_vl;
  const uint8_t* tmp_a;
  const uint8_t* tmp_b;
  width >>= 2;
  asm volatile(
      "1:                                       \n"
      "vsetvli     %[vl], %[w], e8, mf2, ta, ma \n"
      "add         %[tmp_a], %[src_a], %[stride_a]\n"
      "add         %[tmp_b], %[src_b], %[stride_b]\n"
      SSIM4X4_LOAD_RVV(%[src_a], %[src_b])
      "vsetvli     zero, zero, e16, m1, ta, ma  \n"
      "vadd.vv     v8, v10, v11                 \n"
      "vadd.vv     v9, v12, v13                 \n"
      "vwaddu.vv   v22, v14, v15                \n"
      "vwaddu.wv   v22, v22, v24                \n"
      "vwaddu.wv   v22, v22, v25                \n"
      "vwaddu.vv   v20, v26, v27                \n"
      "vwaddu.wv   v20, v20, v28                \n"
      "vwaddu.wv   v20, v20, v29                \n"
      "vwaddu.wv   v20, v20, v0                 \n"
      "vwaddu.wv   v20, v20, v1                 \n"
      "vwaddu.wv   v20, v20, v2                 \n"
      "vwaddu.wv   v20, v20, v3                 \n"
      SSIM4X4_ACCUM_RVV(%[tmp_a], %[tmp_b])
      "add         %[tmp_a], %[tmp_a], %[stride_a]\n"
      "add         %[tmp_b], %[tmp_b], %[stride_b]\n"
      SSIM4X4_ACCUM_RVV(%[tmp_a], %[tmp_b])
      "add         %[tmp_a], %[tmp_a], %[stride_a]\n"
      "add         %[tmp_b], %[tmp_b], %[stride_b]\n"
      SSIM4X4_ACCUM_RVV(%[tmp_a], %[tmp_b])
      "vwcvtu.x.x.v v16, v8                     \n"
      "vwcvtu.x.x.v v18, v9                     \n"
      "vsetvli     zero, zero, e32, m2, ta, ma  \n"
      "vsseg4e32.v v16, (%[dst])                \n"
      "sub         %[w], %[w], %[vl]            \n"
      "slli        %[byte_vl], %[vl], 2         \n"
      "add         %[src_a], %[src_a], %[byte_vl]\n"
      "add         %[src_b], %[src_b], %[byte_vl]\n"
      "slli        %[byte_vl], %[vl], 4         \n"
      "add         %[dst], %[dst], %[byte_vl]   \n"
      "bgtz        %[w], 1b                     \n"
      : [src_a] "+r"(src_a),                  // %[src_a]
        [src_b] "+r"(src_b),                  // %[src_b]
        [dst] "+r"(dst),                      // %[dst]
        [w] "+r"(width),                      // %[w]
        [vl] "=&r"(vl),                       // %[vl]
        [byte_vl] "=&r"(byte_vl),             // %[byte_vl]
        [tmp_a] "=&r"(tmp_a),                 // %[tmp_a]
        [tmp_b] "=&r"(tmp_b)                  // %[tmp_b]
      : [stride_a] "r"((ptrdiff_t)stride_a),  // %[stride_a]
        [stride_b] "r"((ptrdiff_t)stride_b)   // %[stride_b]
      : RVV_VL_CLOBBER "vtype", "memory", "v0", "v1", "v2", "v3", "v4", "v5",
        "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16",
        "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25", "v26",
        "v27", "v28", "v29");
}
#undef SSIM4X4_LOAD_RVV
#undef SSIM4X4_ACCUM_RVV
#endif  // HAS_SSIM4X4ROW_RVV

#ifdef HAS_SSIMWINDOWROW_RVV
float SsimWindowRow_RVV(const uint32_t* row0,
                        const uint32_t* row1,
                        int num_windows) {
  size_t vl;
  size_t byte_vl;
  const uint32_t* row0_next = row0 + 4;
  const uint32_t* row1_next = row1 + 4;
  float total;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "vsetvli     %[vl], zero, e32, m2, ta, ma  \n"
      "vmv.v.i     v0, 0                         \n"
      "vmv.s.x     v4, zero                      \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e32, m2, tu, ma  \n"
      "vlseg4e32.v v8, (%[row0])                 \n"
      "vlseg4e32.v v16, (%[row0_next])           \n"
      "vadd.vv     v8, v8, v16                   \n"
      "vadd.vv     v10, v10, v18                 \n"
      "vadd.vv     v12, v12, v20                 \n"
      "vadd.vv     v14, v14, v22                 \n"
      "vlseg4e32.v v16, (%[row1])                \n"
      "vlseg4e32.v v24, (%[row1_next])           \n"
      "vadd.vv     v16, v16, v24                 \n"
      "vadd.vv     v18, v18, v26                 \n"
      "vadd.vv     v20, v20, v28                 \n"
      "vadd.vv     v22, v22, v30                 \n"
      "vadd.vv     v8, v8, v16                   \n"
      "vadd.vv     v10, v10, v18                 \n"
      "vadd.vv     v12, v12, v20                 \n"
      "vadd.vv     v14, v14, v22                 \n"
      "vmul.vv     v16, v8, v10                  \n"
      "vsll.vi     v16, v16, 1                   \n"
      "vmul.vv     v18, v8, v8                   \n"
      "vmacc.vv    v18, v10, v10                 \n"
      "vsll.vi     v14, v14, 7                   \n"
      "vsub.vv     v14, v14, v16                 \n"
      "vadd.vx     v16, v16, %[c1]               \n"
      "vadd.vx     v14, v14, %[c2]               \n"
      "vsll.vi     v12, v12, 6                   \n"
      "vsub.vv     v12, v12, v18                 \n"
      "vadd.vx     v18, v18, %[c1]               \n"
      "vadd.vx     v12, v12, %[c2]               \n"
      "vfcvt.f.x.v v16, v16                      \n"
      "vfcvt.f.x.v v14, v14                      \n"
      "vfcvt.f.x.v v18, v18                      \n"
      "vfcvt.f.x.v v12, v12                      \n"
      "vfmul.vv    v16, v16, v14                 \n"
      "vfmul.vv    v18, v18, v12                 \n"
      "vfdiv.vv    v8, v16, v18                  \n"
      "vfadd.vv    v0, v0, v8                    \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[byte_vl], %[vl], 4          \n"
      "add         %[row0], %[row0], %[byte_vl]  \n"
      "add         %[row0_next], %[row0_next], %[byte_vl]\n"
      "add         %[row1], %[row1], %[byte_vl]  \n"
      "add         %[row1_next], %[row1_next], %[byte_vl]\n"
      "bgtz        %[w], 1b                      \n"
      "vsetvli     %[vl], zero, e32, m2, ta, ma  \n"
      "vfredusum.vs v4, v0, v4                   \n"
      "vfmv.f.s    %[total], v4                  \n"
      : [row0] "+r"(row0),            // %[row0]
        [row0_next] "+r"(row0_next),  // %[row0_next]
        [row1] "+r"(row1),            // %[row1]
        [row1_next] "+r"(row1_next),  // %[row1_next]
        [w] "+r"(num_windows),        // %[w]
        [vl] "=&r"(vl),               // %[vl]
        [byte_vl] "=&r"(byte_vl),     // %[byte_vl]
        [total] "=f"(total)           // %[total]
      : [c1] "r"(26634),              // %[c1]
        [c2] "r"(239708)              // %[c2]
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v4", "v8", "v9", "v10",
        "v11", "v12", "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20",
        "v21", "v22", "v23", "v24", "v25", "v26", "v27", "v28", "v29", "v30",
        "v31");
#else
  size_t max_w;
  asm volatile(
      "vsetvli     %[max_w], zero, e32, m1, ta, ma\n"
      "vmv.v.i     v0, 0                         \n"
      "vmv.s.x     v4, zero                      \n"
      "vid.v       v24                           \n"
      "vsll.vi     v24, v24, 2                   \n"
      "vadd.vi     v25, v24, 1                   \n"
      "vadd.vi     v26, v24, 2                   \n"
      "vadd.vi     v27, v24, 3                   \n"
      "srli        %[max_w], %[max_w], 2         \n"

      "1:                                        \n"
      "mv          %[vl], %[w]                   \n"
      "bltu        %[w], %[max_w], 2f            \n"
      "mv          %[vl], %[max_w]               \n"
      "2:                                        \n"
      "slli        %[byte_vl], %[vl], 2          \n"
      "vsetvli     zero, %[byte_vl], e32, m1, ta, ma\n"
      "vle32.v     v8, (%[row0])                 \n"
      "vle32.v     v9, (%[row0_next])            \n"
      "vadd.vv     v8, v8, v9                    \n"
      "vle32.v     v9, (%[row1])                 \n"
      "vadd.vv     v8, v8, v9                    \n"
      "vle32.v     v9, (%[row1_next])            \n"
      "vadd.vv     v8, v8, v9                    \n"
      "vsetvli     zero, %[vl], e32, m1, tu, ma  \n"
      "vrgather.vv v10, v8, v24                  \n"
      "vrgather.vv v11, v8, v25                  \n"
      "vrgather.vv v12, v8, v26                  \n"
      "vrgather.vv v14, v8, v27                  \n"
      "vmul.vv     v16, v10, v11                 \n"
      "vsll.vi     v16, v16, 1                   \n"
      "vmul.vv     v18, v10, v10                 \n"
      "vmacc.vv    v18, v11, v11                 \n"
      "vsll.vi     v14, v14, 7                   \n"
      "vsub.vv     v14, v14, v16                 \n"
      "vadd.vx     v16, v16, %[c1]               \n"
      "vadd.vx     v14, v14, %[c2]               \n"
      "vsll.vi     v12, v12, 6                   \n"
      "vsub.vv     v12, v12, v18                 \n"
      "vadd.vx     v18, v18, %[c1]               \n"
      "vadd.vx     v12, v12, %[c2]               \n"
      "vfcvt.f.x.v v16, v16                      \n"
      "vfcvt.f.x.v v14, v14                      \n"
      "vfcvt.f.x.v v18, v18                      \n"
      "vfcvt.f.x.v v12, v12                      \n"
      "vfmul.vv    v16, v16, v14                 \n"
      "vfmul.vv    v18, v18, v12                 \n"
      "vfdiv.vv    v8, v16, v18                  \n"
      "vfadd.vv    v0, v0, v8                    \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[byte_vl], %[vl], 4          \n"
      "add         %[row0], %[row0], %[byte_vl]  \n"
      "add         %[row0_next], %[row0_next], %[byte_vl]\n"
      "add         %[row1], %[row1], %[byte_vl]  \n"
      "add         %[row1_next], %[row1_next], %[byte_vl]\n"
      "bgtz        %[w], 1b                      \n"
      "vsetvli     zero, %[max_w], e32, m1, ta, ma\n"
      "vfredusum.vs v4, v0, v4                   \n"
      "vfmv.f.s    %[total], v4                  \n"
      : [row0] "+r"(row0),            // %[row0]
        [row0_next] "+r"(row0_next),  // %[row0_next]
        [row1] "+r"(row1),            // %[row1]
        [row1_next] "+r"(row1_next),  // %[row1_next]
        [w] "+r"(num_windows),        // %[w]
        [vl] "=&r"(vl),               // %[vl]
        [byte_vl] "=&r"(byte_vl),     // %[byte_vl]
        [max_w] "=&r"(max_w),         // %[max_w]
        [total] "=f"(total)           // %[total]
      : [c1] "r"(26634),              // %[c1]
        [c2] "r"(239708)              // %[c2]
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v4", "v8", "v9", "v10", "v11",
        "v12", "v14", "v16", "v18", "v24", "v25", "v26", "v27");
#endif
  return total;
}
#endif  // HAS_SSIMWINDOWROW_RVV

#ifdef HAS_ARGBDETECTROW_RVV
uint32_t ARGBDetectRow_RVV(const uint8_t* argb, int width) {
  size_t vl;
  size_t byte_vl;
  long idx = -1;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e32, m8, ta, ma  \n"
      "slli        %[byte_vl], %[vl], 2          \n"
      "vsetvli     zero, %[byte_vl], e8, m8, ta, ma \n"
      "vle8.v      v8, (%[argb])                 \n"
      "vsetvli     zero, %[vl], e32, m8, ta, ma  \n"
      "vor.vx      v8, v8, %[mask_rgb]           \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[argb], %[argb], %[byte_vl]  \n"
      "vsetvli     zero, %[byte_vl], e8, m8, ta, ma \n"
      "vmsne.vi    v0, v8, -1                    \n"
      "vfirst.m    %[idx], v0                    \n"
      "bgez        %[idx], 2f                    \n"
      "bgtz        %[w], 1b                      \n"
      "2:                                        \n"
      : [argb] "+r"(argb), [w] "+r"(width), [vl] "=&r"(vl),
        [byte_vl] "=&r"(byte_vl), [idx] "+r"(idx)
      : [mask_rgb] "r"(0x00ffff00u)
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
  if (idx >= 0) {
    return (idx & 3) == 0 ? FOURCC_BGRA : FOURCC_ARGB;
  }
  return 0;
}
#endif  // HAS_ARGBDETECTROW_RVV

#ifdef HAS_SUMSQUAREERROR_RVV
uint32_t SumSquareError_RVV(const uint8_t* src_a,
                            const uint8_t* src_b,
                            int count) {
  size_t vl;
  uint32_t sse;
  asm volatile(
      "vsetvli     %[vl], zero, e32, m8, ta, ma  \n"
      "vmv.v.i     v24, 0                        \n"
      "vmv.s.x     v0, zero                      \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[count], e8, m2, tu, ma \n"
      "vle8.v      v8, (%[src_a])                \n"
      "vle8.v      v10, (%[src_b])               \n"
      "vwsubu.vv   v12, v8, v10                  \n"
      "sub         %[count], %[count], %[vl]     \n"
      "add         %[src_a], %[src_a], %[vl]     \n"
      "add         %[src_b], %[src_b], %[vl]     \n"
      "vsetvli     zero, %[vl], e16, m4, tu, ma  \n"
      "vwmacc.vv   v24, v12, v12                 \n"
      "bgtz        %[count], 1b                  \n"
      "vsetvli     %[vl], zero, e32, m8, ta, ma  \n"
      "vredsum.vs  v0, v24, v0                   \n"
      "vmv.x.s     %[sse], v0                    \n"
      : [src_a] "+r"(src_a), [src_b] "+r"(src_b), [count] "+r"(count),
        [vl] "=&r"(vl), [sse] "=r"(sse)
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15", "v24", "v25", "v26", "v27", "v28", "v29", "v30",
        "v31");
  return sse;
}
#endif  // HAS_SUMSQUAREERROR_RVV

#ifdef HAS_HAMMINGDISTANCE_RVV
// Count the bits of each byte with shifts and masks, then sum the 4 bytes of
// each 32 bit element with a multiply. SiFive X280 is slow with vrgather.vv
// table lookups and with a reduction per loop.
uint32_t HammingDistance_RVV(const uint8_t* src_a,
                             const uint8_t* src_b,
                             int count) {
  if (count <= 0) {
    return 0;
  }
  size_t w = (size_t)count >> 2;  // 32 bit elements
  size_t vl, n, diff;
  asm volatile(
      "vsetvli     %[vl], zero, e32, m8, ta, ma  \n"
      "vmv.v.i     v24, 0                        \n"
      "beqz        %[w], 2f                      \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e32, m8, tu, ma  \n"
      "slli        %[n], %[vl], 2                \n"
      "vsetvli     zero, %[n], e8, m8, ta, ma    \n"
      "vle8.v      v8, (%[src_a])                \n"
      "vle8.v      v16, (%[src_b])               \n"
      "vxor.vv     v8, v8, v16                   \n"
      "vsrl.vi     v16, v8, 1                    \n"
      "vand.vx     v16, v16, %[k55]              \n"
      "vsub.vv     v8, v8, v16                   \n"
      "vsrl.vi     v16, v8, 2                    \n"
      "vand.vx     v16, v16, %[k33]              \n"
      "vand.vx     v8, v8, %[k33]                \n"
      "vadd.vv     v8, v8, v16                   \n"
      "vsrl.vi     v16, v8, 4                    \n"
      "vadd.vv     v8, v8, v16                   \n"
      "vand.vi     v8, v8, 15                    \n"
      "vsetvli     zero, %[vl], e32, m8, tu, ma  \n"
      "vmul.vx     v8, v8, %[k01]                \n"
      "vsrl.vi     v8, v8, 24                    \n"
      "vadd.vv     v24, v24, v8                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_a], %[src_a], %[n]      \n"
      "add         %[src_b], %[src_b], %[n]      \n"
      "bnez        %[w], 1b                      \n"
      "2:                                        \n"
      "vsetvli     %[vl], zero, e32, m8, ta, ma  \n"
      "vmv.s.x     v8, zero                      \n"
      "vredsum.vs  v8, v24, v8                   \n"
      "vmv.x.s     %[diff], v8                   \n"
      : [src_a] "+r"(src_a),    // %[src_a]
        [src_b] "+r"(src_b),    // %[src_b]
        [w] "+r"(w),            // %[w]
        [vl] "=&r"(vl),         // %[vl]
        [n] "=&r"(n),           // %[n]
        [diff] "=&r"(diff)      // %[diff]
      : [k55] "r"(0x55),        // %[k55]
        [k33] "r"(0x33),        // %[k33]
        [k01] "r"(0x01010101u)  // %[k01]
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22",
        "v23", "v24", "v25", "v26", "v27", "v28", "v29", "v30", "v31");
  return (uint32_t)diff + HammingDistance_C(src_a, src_b, count & 3);
}
#endif  // HAS_HAMMINGDISTANCE_RVV

#ifdef HAS_HASHDJB2_RVV
static const uint32_t kDjb2Muls_RVV[17] = {
    0x92d9e201,  // 33 ^ 16
    0x0c3525e1, 0xa3476dc1, 0x3b4039a1, 0x4f5f0981, 0x30f35d61, 0x855cb541,
    0x040a9121, 0x747c7101, 0xec41d4e1, 0x4cfa3cc1, 0x025528a1, 0x00121881,
    0x00008c61, 0x00000441, 0x00000021, 0x00000001,
};

uint32_t HashDjb2_RVV(const uint8_t* src, int count, uint32_t seed) {
  uint32_t hash = seed;
  uint32_t tmp;
  const uint32_t c16 = 0x92d9e201u;
  const int rem = count & 15;
  const uint32_t* tail_muls = &kDjb2Muls_RVV[17 - rem];
  const uint32_t pow_n = kDjb2Muls_RVV[16 - rem];
  asm volatile(
      "vsetivli    zero, 16, e32, m4, ta, ma     \n"
      "vmv.s.x     v4, zero                      \n"
      "addi        %[count], %[count], -16       \n"
      "bltz        %[count], 2f                  \n"
      // v20 = 16 hashes of every 16th byte. SiFive X280 is slow with a
      // reduction and a vector to scalar move per loop, so sum them after.
      "vmv.v.i     v20, 0                        \n"
      "1:                                        \n"
      "vle8.v      v8, (%[src])                  \n"
      "vzext.vf4   v12, v8                       \n"
      "vmadd.vx    v20, %[c16], v12              \n"
      "mul         %[hash], %[hash], %[c16]      \n"
      "addi        %[src], %[src], 16            \n"
      "addi        %[count], %[count], -16       \n"
      "bgez        %[count], 1b                  \n"
      "vle32.v     v16, (%[muls16])              \n"
      "vmul.vv     v20, v20, v16                 \n"
      "vredsum.vs  v0, v20, v4                   \n"
      "vmv.x.s     %[tmp], v0                    \n"
      "add         %[hash], %[hash], %[tmp]      \n"
      "2:                                        \n"
      "addi        %[count], %[count], 16        \n"
      "beqz        %[count], 3f                  \n"
      "vsetvli     zero, %[count], e32, m4, ta, ma \n"
      "vle32.v     v16, (%[tail_muls])           \n"
      "vle8.v      v8, (%[src])                  \n"
      "vzext.vf4   v12, v8                       \n"
      "vmul.vv     v12, v12, v16                 \n"
      "vredsum.vs  v0, v12, v4                   \n"
      "vmv.x.s     %[tmp], v0                    \n"
      "mul         %[hash], %[hash], %[pow_n]    \n"
      "add         %[hash], %[hash], %[tmp]      \n"
      "3:                                        \n"
      :
      [src] "+r"(src), [count] "+r"(count), [hash] "+r"(hash), [tmp] "=&r"(tmp)
      : [muls16] "r"(kDjb2Muls_RVV + 1), [c16] "r"(c16),
        [tail_muls] "r"(tail_muls), [pow_n] "r"(pow_n)
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v4", "v8", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23");
  return hash;
}
#endif  // HAS_HASHDJB2_RVV

#ifdef HAS_COPYROW_16_RVV
void CopyRow_16_RVV(const uint16_t* src, uint16_t* dst, int count) {
  size_t vl;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e16, m8, ta, ma  \n"
      "vle16.v     v8, (%[src])                  \n"
      "vse16.v     v8, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src], %[src], %[vl]         \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src),  // %[src]
        [dst] "+r"(dst),  // %[dst]
        [w] "+r"(count),  // %[w]
        [vl] "=&r"(vl)    // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
}
#endif  // HAS_COPYROW_16_RVV

#ifdef HAS_SETROW_RVV
void SetRow_RVV(uint8_t* dst, uint8_t v8, int width) {
  size_t vl;
  asm volatile(
      "vsetvli     %[vl], %[w], e8, m8, ta, ma   \n"
      "vmv.v.x     v8, %[v8]                     \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m8, ta, ma   \n"
      "vse8.v      v8, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [dst] "+r"(dst),  // %[dst]
        [w] "+r"(width),  // %[w]
        [vl] "=&r"(vl)    // %[vl]
      : [v8] "r"(v8)      // %[v8]
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
}
#endif  // HAS_SETROW_RVV

#ifdef HAS_ARGBCOPYALPHAROW_RVV
void ARGBCopyAlphaRow_RVV(const uint8_t* src, uint8_t* dst, int width) {
  size_t vl, n;
  // Load and store with e8 so ARGB pointers do not need 4 byte alignment.
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e32, m8, ta, ma  \n"
      "slli        %[n], %[vl], 2                \n"
      "vsetvli     zero, %[n], e8, m8, ta, ma    \n"
      "vle8.v      v8, (%[src])                  \n"
      "vle8.v      v16, (%[dst])                 \n"
      "vsetvli     zero, %[vl], e32, m8, ta, ma  \n"
      "vand.vx     v8, v8, %[amask]              \n"
      "vand.vx     v16, v16, %[rgbmask]          \n"
      "vor.vv      v8, v8, v16                   \n"
      "vsetvli     zero, %[n], e8, m8, ta, ma    \n"
      "vse8.v      v8, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[n]          \n"
      "add         %[dst], %[dst], %[n]          \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src),            // %[src]
        [dst] "+r"(dst),            // %[dst]
        [w] "+r"(width),            // %[w]
        [vl] "=&r"(vl),             // %[vl]
        [n] "=&r"(n)                // %[n]
      : [amask] "r"(0xff000000u),   // %[amask]
        [rgbmask] "r"(0x00ffffffu)  // %[rgbmask]
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22",
        "v23");
}
#endif  // HAS_ARGBCOPYALPHAROW_RVV

#ifdef HAS_DIVIDEROW_16_RVV
void DivideRow_16_RVV(const uint16_t* src_y,
                      uint16_t* dst_y,
                      int scale,
                      int width) {
  if (scale == 65536) {  // Divide by 1, so do copy.
    if (src_y != dst_y) {
      CopyRow_16_RVV(src_y, dst_y, width);
    }
    return;
  }
  size_t vl;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e16, m8, ta, ma  \n"
      "vle16.v     v8, (%[src])                  \n"
      "vmulhu.vx   v8, v8, %[scale]              \n"
      "vse16.v     v8, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src], %[src], %[vl]         \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_y),  // %[src]
        [dst] "+r"(dst_y),  // %[dst]
        [w] "+r"(width),    // %[w]
        [vl] "=&r"(vl)      // %[vl]
      : [scale] "r"(scale)  // %[scale]
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
}
#endif  // HAS_DIVIDEROW_16_RVV

#ifdef HAS_CONVERT8TO8ROW_RVV
void Convert8To8Row_RVV(const uint8_t* src_y,
                        uint8_t* dst_y,
                        int scale,
                        int bias,
                        int width) {
  size_t vl;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m8, ta, ma   \n"
      "vle8.v      v8, (%[src])                  \n"
      "vmulhu.vx   v8, v8, %[scale]              \n"
      "vadd.vx     v8, v8, %[bias]               \n"
      "vse8.v      v8, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl]         \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_y),   // %[src]
        [dst] "+r"(dst_y),   // %[dst]
        [w] "+r"(width),     // %[w]
        [vl] "=&r"(vl)       // %[vl]
      : [scale] "r"(scale),  // %[scale]
        [bias] "r"(bias)     // %[bias]
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
}
#endif  // HAS_CONVERT8TO8ROW_RVV

#ifdef HAS_HALFMERGEUVROW_RVV
void HalfMergeUVRow_RVV(const uint8_t* src_u,
                        int src_stride_u,
                        const uint8_t* src_v,
                        int src_stride_v,
                        uint8_t* dst_uv,
                        int width) {
  const uint8_t* src_u1 = src_u + src_stride_u;
  const uint8_t* src_v1 = src_v + src_stride_v;
  int pairs = width >> 1;
  if (pairs > 0) {
    size_t vl;
    size_t vl2;
    asm volatile(
        "1:                                        \n"
        "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
        "slli        %[vl2], %[vl], 1              \n"
        "vsetvli     zero, %[vl2], e8, m8, ta, ma  \n"
        "vle8.v      v8, (%[su])                   \n"
        "vle8.v      v16, (%[su1])                 \n"
        "vsetvli     zero, %[vl], e8, m4, ta, ma   \n"
        "vnsrl.wi    v0, v8, 0                     \n"
        "vnsrl.wi    v4, v8, 8                     \n"
        "vwaddu.vx   v8, v0, %[c2]                 \n"
        "vwaddu.wv   v8, v8, v4                    \n"
        "vnsrl.wi    v0, v16, 0                    \n"
        "vnsrl.wi    v4, v16, 8                    \n"
        "vwaddu.wv   v8, v8, v0                    \n"
        "vwaddu.wv   v8, v8, v4                    \n"
        "vnsrl.wi    v24, v8, 2                    \n"
        "vsetvli     zero, %[vl2], e8, m8, ta, ma  \n"
        "vle8.v      v8, (%[sv])                   \n"
        "vle8.v      v16, (%[sv1])                 \n"
        "vsetvli     zero, %[vl], e8, m4, ta, ma   \n"
        "vnsrl.wi    v0, v8, 0                     \n"
        "vnsrl.wi    v4, v8, 8                     \n"
        "vwaddu.vx   v8, v0, %[c2]                 \n"
        "vwaddu.wv   v8, v8, v4                    \n"
        "vnsrl.wi    v0, v16, 0                    \n"
        "vnsrl.wi    v4, v16, 8                    \n"
        "vwaddu.wv   v8, v8, v0                    \n"
        "vwaddu.wv   v8, v8, v4                    \n"
        "vnsrl.wi    v28, v8, 2                    \n"
#if defined(LIBYUV_USE_VLSEG)
        "vsseg2e8.v  v24, (%[dst])                 \n"
#else
        "vwaddu.vv   v8, v24, v28                  \n"
        "vwmaccu.vx  v8, %[c255], v28              \n"
        "vsetvli     zero, %[vl2], e8, m8, ta, ma  \n"
        "vse8.v      v8, (%[dst])                  \n"
#endif
        "sub         %[w], %[w], %[vl]             \n"
        "add         %[su], %[su], %[vl2]          \n"
        "add         %[su1], %[su1], %[vl2]        \n"
        "add         %[sv], %[sv], %[vl2]          \n"
        "add         %[sv1], %[sv1], %[vl2]        \n"
        "add         %[dst], %[dst], %[vl2]        \n"
        "bgtz        %[w], 1b                      \n"
        : [su] "+r"(src_u),    // %[su]
          [su1] "+r"(src_u1),  // %[su1]
          [sv] "+r"(src_v),    // %[sv]
          [sv1] "+r"(src_v1),  // %[sv1]
          [dst] "+r"(dst_uv),  // %[dst]
          [w] "+r"(pairs),     // %[w]
          [vl] "=&r"(vl),      // %[vl]
          [vl2] "=&r"(vl2)     // %[vl2]
        : [c2] "r"(2)          // %[c2]
#if !defined(LIBYUV_USE_VLSEG)
          ,
          [c255] "r"(255)  // %[c255]
#endif
        : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
          "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15",
          "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25",
          "v26", "v27", "v28", "v29", "v30", "v31");
  }
  if (width & 1) {
    dst_uv[0] = (uint8_t)((src_u[0] + src_u1[0] + 1) >> 1);
    dst_uv[1] = (uint8_t)((src_v[0] + src_v1[0] + 1) >> 1);
  }
}
#endif  // HAS_HALFMERGEUVROW_RVV

#ifdef HAS_YUY2TOYROW_RVV
void YUY2ToYRow_RVV(const uint8_t* src_yuy2, uint8_t* dst_y, int width) {
  size_t vl;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "vlseg2e8.v  v8, (%[src])                  \n"
      "vse8.v      v8, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src], %[src], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_yuy2),  // %[src]
        [dst] "+r"(dst_y),     // %[dst]
        [w] "+r"(width),       // %[w]
        [vl] "=&r"(vl)         // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
#else
  size_t vl2;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "slli        %[vl2], %[vl], 1              \n"
      "vsetvli     zero, %[vl2], e8, m8, ta, ma  \n"
      "vle8.v      v8, (%[src])                  \n"
      "vsetvli     zero, %[vl], e8, m4, ta, ma   \n"
      "vnsrl.wi    v0, v8, 0                     \n"
      "vse8.v      v0, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl2]        \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_yuy2),  // %[src]
        [dst] "+r"(dst_y),     // %[dst]
        [w] "+r"(width),       // %[w]
        [vl] "=&r"(vl),        // %[vl]
        [vl2] "=&r"(vl2)       // %[vl2]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
        "v10", "v11", "v12", "v13", "v14", "v15");
#endif
}
#endif  // HAS_YUY2TOYROW_RVV

#ifdef HAS_UYVYTOYROW_RVV
void UYVYToYRow_RVV(const uint8_t* src_uyvy, uint8_t* dst_y, int width) {
  size_t vl;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "vlseg2e8.v  v8, (%[src])                  \n"
      "vse8.v      v12, (%[dst])                 \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src], %[src], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_uyvy),  // %[src]
        [dst] "+r"(dst_y),     // %[dst]
        [w] "+r"(width),       // %[w]
        [vl] "=&r"(vl)         // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
#else
  size_t vl2;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "slli        %[vl2], %[vl], 1              \n"
      "vsetvli     zero, %[vl2], e8, m8, ta, ma  \n"
      "vle8.v      v8, (%[src])                  \n"
      "vsetvli     zero, %[vl], e8, m4, ta, ma   \n"
      "vnsrl.wi    v0, v8, 8                     \n"
      "vse8.v      v0, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl2]        \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_uyvy),  // %[src]
        [dst] "+r"(dst_y),     // %[dst]
        [w] "+r"(width),       // %[w]
        [vl] "=&r"(vl),        // %[vl]
        [vl2] "=&r"(vl2)       // %[vl2]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
        "v10", "v11", "v12", "v13", "v14", "v15");
#endif
}
#endif  // HAS_UYVYTOYROW_RVV

#ifdef HAS_YUY2TONVUVROW_RVV
void YUY2ToNVUVRow_RVV(const uint8_t* src_yuy2,
                       int src_stride_yuy2,
                       uint8_t* dst_uv,
                       int width) {
  const uint8_t* src_yuy2_1 = src_yuy2 + src_stride_yuy2;
  int uv_bytes = ((width + 1) >> 1) * 2;
  size_t vl;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "csrwi       vxrm, 0                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "vlseg2e8.v  v8, (%[src0])                 \n"
      "vlseg2e8.v  v16, (%[src1])                \n"
      "vaaddu.vv   v12, v12, v20                 \n"
      "vse8.v      v12, (%[dst])                 \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src0], %[src0], %[vl]       \n"
      "add         %[src1], %[src1], %[vl]       \n"
      "bgtz        %[w], 1b                      \n"
      : [src0] "+r"(src_yuy2),    // %[src0]
        [src1] "+r"(src_yuy2_1),  // %[src1]
        [dst] "+r"(dst_uv),       // %[dst]
        [w] "+r"(uv_bytes),       // %[w]
        [vl] "=&r"(vl)            // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22",
        "v23");
#else
  size_t vl2;
  asm volatile(
      "csrwi       vxrm, 0                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m4, ta, ma   \n"
      "slli        %[vl2], %[vl], 1              \n"
      "vsetvli     zero, %[vl2], e8, m8, ta, ma  \n"
      "vle8.v      v8, (%[src0])                 \n"
      "vle8.v      v16, (%[src1])                \n"
      "vaaddu.vv   v8, v8, v16                   \n"
      "vsetvli     zero, %[vl], e8, m4, ta, ma   \n"
      "vnsrl.wi    v0, v8, 8                     \n"
      "vse8.v      v0, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src0], %[src0], %[vl2]      \n"
      "add         %[src1], %[src1], %[vl2]      \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src0] "+r"(src_yuy2),    // %[src0]
        [src1] "+r"(src_yuy2_1),  // %[src1]
        [dst] "+r"(dst_uv),       // %[dst]
        [w] "+r"(uv_bytes),       // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [vl2] "=&r"(vl2)          // %[vl2]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
        "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17", "v18", "v19",
        "v20", "v21", "v22", "v23");
#endif
}
#endif  // HAS_YUY2TONVUVROW_RVV

#ifdef HAS_YUY2TOUV422ROW_RVV
void YUY2ToUV422Row_RVV(const uint8_t* src_yuy2,
                        uint8_t* dst_u,
                        uint8_t* dst_v,
                        int width) {
  int uv_width = (width + 1) >> 1;
  size_t vl;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v8, (%[src])                  \n"
      "vse8.v      v10, (%[du])                  \n"
      "vse8.v      v14, (%[dv])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[du], %[du], %[vl]           \n"
      "add         %[dv], %[dv], %[vl]           \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[src], %[src], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_yuy2),  // %[src]
        [du] "+r"(dst_u),      // %[du]
        [dv] "+r"(dst_v),      // %[dv]
        [w] "+r"(uv_width),    // %[w]
        [vl] "=&r"(vl)         // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
#else
  size_t vl2;
  size_t vl4;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "slli        %[vl4], %[vl], 2              \n"
      "vsetvli     zero, %[vl4], e8, m8, ta, ma  \n"
      "vle8.v      v8, (%[src])                  \n"
      "slli        %[vl2], %[vl], 1              \n"
      "vsetvli     zero, %[vl2], e8, m4, ta, ma  \n"
      "vnsrl.wi    v0, v8, 8                     \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"
      "vnsrl.wi    v16, v0, 0                    \n"
      "vnsrl.wi    v18, v0, 8                    \n"
      "vse8.v      v16, (%[du])                  \n"
      "vse8.v      v18, (%[dv])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl4]        \n"
      "add         %[du], %[du], %[vl]           \n"
      "add         %[dv], %[dv], %[vl]           \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_yuy2),  // %[src]
        [du] "+r"(dst_u),      // %[du]
        [dv] "+r"(dst_v),      // %[dv]
        [w] "+r"(uv_width),    // %[w]
        [vl] "=&r"(vl),        // %[vl]
        [vl2] "=&r"(vl2),      // %[vl2]
        [vl4] "=&r"(vl4)       // %[vl4]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
        "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17", "v18", "v19");
#endif
}
#endif  // HAS_YUY2TOUV422ROW_RVV

#ifdef HAS_UYVYTOUV422ROW_RVV
void UYVYToUV422Row_RVV(const uint8_t* src_uyvy,
                        uint8_t* dst_u,
                        uint8_t* dst_v,
                        int width) {
  int uv_width = (width + 1) >> 1;
  size_t vl;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v8, (%[src])                  \n"
      "vse8.v      v8, (%[du])                   \n"
      "vse8.v      v12, (%[dv])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[du], %[du], %[vl]           \n"
      "add         %[dv], %[dv], %[vl]           \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[src], %[src], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_uyvy),  // %[src]
        [du] "+r"(dst_u),      // %[du]
        [dv] "+r"(dst_v),      // %[dv]
        [w] "+r"(uv_width),    // %[w]
        [vl] "=&r"(vl)         // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
#else
  size_t vl2;
  size_t vl4;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "slli        %[vl4], %[vl], 2              \n"
      "vsetvli     zero, %[vl4], e8, m8, ta, ma  \n"
      "vle8.v      v8, (%[src])                  \n"
      "slli        %[vl2], %[vl], 1              \n"
      "vsetvli     zero, %[vl2], e8, m4, ta, ma  \n"
      "vnsrl.wi    v0, v8, 0                     \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"
      "vnsrl.wi    v16, v0, 0                    \n"
      "vnsrl.wi    v18, v0, 8                    \n"
      "vse8.v      v16, (%[du])                  \n"
      "vse8.v      v18, (%[dv])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl4]        \n"
      "add         %[du], %[du], %[vl]           \n"
      "add         %[dv], %[dv], %[vl]           \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_uyvy),  // %[src]
        [du] "+r"(dst_u),      // %[du]
        [dv] "+r"(dst_v),      // %[dv]
        [w] "+r"(uv_width),    // %[w]
        [vl] "=&r"(vl),        // %[vl]
        [vl2] "=&r"(vl2),      // %[vl2]
        [vl4] "=&r"(vl4)       // %[vl4]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
        "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17", "v18", "v19");
#endif
}
#endif  // HAS_UYVYTOUV422ROW_RVV

#ifdef HAS_YUY2TOUVROW_RVV
void YUY2ToUVRow_RVV(const uint8_t* src_yuy2,
                     int src_stride_yuy2,
                     uint8_t* dst_u,
                     uint8_t* dst_v,
                     int width) {
  const uint8_t* src_yuy2_1 = src_yuy2 + src_stride_yuy2;
  int uv_width = (width + 1) >> 1;
  size_t vl;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "csrwi       vxrm, 0                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v8, (%[src0])                 \n"
      "vlseg4e8.v  v16, (%[src1])                \n"
      "vaaddu.vv   v10, v10, v18                 \n"
      "vaaddu.vv   v14, v14, v22                 \n"
      "vse8.v      v10, (%[du])                  \n"
      "vse8.v      v14, (%[dv])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[du], %[du], %[vl]           \n"
      "add         %[dv], %[dv], %[vl]           \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[src0], %[src0], %[vl]       \n"
      "add         %[src1], %[src1], %[vl]       \n"
      "bgtz        %[w], 1b                      \n"
      : [src0] "+r"(src_yuy2),    // %[src0]
        [src1] "+r"(src_yuy2_1),  // %[src1]
        [du] "+r"(dst_u),         // %[du]
        [dv] "+r"(dst_v),         // %[dv]
        [w] "+r"(uv_width),       // %[w]
        [vl] "=&r"(vl)            // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22",
        "v23");
#else
  size_t vl2;
  size_t vl4;
  asm volatile(
      "csrwi       vxrm, 0                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "slli        %[vl4], %[vl], 2              \n"
      "vsetvli     zero, %[vl4], e8, m8, ta, ma  \n"
      "vle8.v      v8, (%[src0])                 \n"
      "vle8.v      v16, (%[src1])                \n"
      "vaaddu.vv   v8, v8, v16                   \n"
      "slli        %[vl2], %[vl], 1              \n"
      "vsetvli     zero, %[vl2], e8, m4, ta, ma  \n"
      "vnsrl.wi    v0, v8, 8                     \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"
      "vnsrl.wi    v16, v0, 0                    \n"
      "vnsrl.wi    v18, v0, 8                    \n"
      "vse8.v      v16, (%[du])                  \n"
      "vse8.v      v18, (%[dv])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src0], %[src0], %[vl4]      \n"
      "add         %[src1], %[src1], %[vl4]      \n"
      "add         %[du], %[du], %[vl]           \n"
      "add         %[dv], %[dv], %[vl]           \n"
      "bgtz        %[w], 1b                      \n"
      : [src0] "+r"(src_yuy2),    // %[src0]
        [src1] "+r"(src_yuy2_1),  // %[src1]
        [du] "+r"(dst_u),         // %[du]
        [dv] "+r"(dst_v),         // %[dv]
        [w] "+r"(uv_width),       // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [vl2] "=&r"(vl2),         // %[vl2]
        [vl4] "=&r"(vl4)          // %[vl4]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
        "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17", "v18", "v19",
        "v20", "v21", "v22", "v23");
#endif
}
#endif  // HAS_YUY2TOUVROW_RVV

#ifdef HAS_UYVYTOUVROW_RVV
void UYVYToUVRow_RVV(const uint8_t* src_uyvy,
                     int src_stride_uyvy,
                     uint8_t* dst_u,
                     uint8_t* dst_v,
                     int width) {
  const uint8_t* src_uyvy_1 = src_uyvy + src_stride_uyvy;
  int uv_width = (width + 1) >> 1;
  size_t vl;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "csrwi       vxrm, 0                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v8, (%[src0])                 \n"
      "vlseg4e8.v  v16, (%[src1])                \n"
      "vaaddu.vv   v8, v8, v16                   \n"
      "vaaddu.vv   v12, v12, v20                 \n"
      "vse8.v      v8, (%[du])                   \n"
      "vse8.v      v12, (%[dv])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[du], %[du], %[vl]           \n"
      "add         %[dv], %[dv], %[vl]           \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[src0], %[src0], %[vl]       \n"
      "add         %[src1], %[src1], %[vl]       \n"
      "bgtz        %[w], 1b                      \n"
      : [src0] "+r"(src_uyvy),    // %[src0]
        [src1] "+r"(src_uyvy_1),  // %[src1]
        [du] "+r"(dst_u),         // %[du]
        [dv] "+r"(dst_v),         // %[dv]
        [w] "+r"(uv_width),       // %[w]
        [vl] "=&r"(vl)            // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22",
        "v23");
#else
  size_t vl2;
  size_t vl4;
  asm volatile(
      "csrwi       vxrm, 0                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "slli        %[vl4], %[vl], 2              \n"
      "vsetvli     zero, %[vl4], e8, m8, ta, ma  \n"
      "vle8.v      v8, (%[src0])                 \n"
      "vle8.v      v16, (%[src1])                \n"
      "vaaddu.vv   v8, v8, v16                   \n"
      "slli        %[vl2], %[vl], 1              \n"
      "vsetvli     zero, %[vl2], e8, m4, ta, ma  \n"
      "vnsrl.wi    v0, v8, 0                     \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"
      "vnsrl.wi    v16, v0, 0                    \n"
      "vnsrl.wi    v18, v0, 8                    \n"
      "vse8.v      v16, (%[du])                  \n"
      "vse8.v      v18, (%[dv])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src0], %[src0], %[vl4]      \n"
      "add         %[src1], %[src1], %[vl4]      \n"
      "add         %[du], %[du], %[vl]           \n"
      "add         %[dv], %[dv], %[vl]           \n"
      "bgtz        %[w], 1b                      \n"
      : [src0] "+r"(src_uyvy),    // %[src0]
        [src1] "+r"(src_uyvy_1),  // %[src1]
        [du] "+r"(dst_u),         // %[du]
        [dv] "+r"(dst_v),         // %[dv]
        [w] "+r"(uv_width),       // %[w]
        [vl] "=&r"(vl),           // %[vl]
        [vl2] "=&r"(vl2),         // %[vl2]
        [vl4] "=&r"(vl4)          // %[vl4]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
        "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17", "v18", "v19",
        "v20", "v21", "v22", "v23");
#endif
}
#endif  // HAS_UYVYTOUVROW_RVV

#ifdef HAS_AYUVTOYROW_RVV
void AYUVToYRow_RVV(const uint8_t* src_ayuv, uint8_t* dst_y, int width) {
  size_t vl;
#if defined(LIBYUV_USE_VLSEG)
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "vlseg4e8.v  v8, (%[src])                  \n"
      "vse8.v      v12, (%[dst])                 \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[src], %[src], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_ayuv),  // %[src]
        [dst] "+r"(dst_y),     // %[dst]
        [w] "+r"(width),       // %[w]
        [vl] "=&r"(vl)         // %[vl]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v8", "v9", "v10", "v11", "v12",
        "v13", "v14", "v15");
#else
  size_t vl2;
  size_t vl4;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "slli        %[vl4], %[vl], 2              \n"
      "vsetvli     zero, %[vl4], e8, m8, ta, ma  \n"
      "vle8.v      v8, (%[src])                  \n"
      "slli        %[vl2], %[vl], 1              \n"
      "vsetvli     zero, %[vl2], e8, m4, ta, ma  \n"
      "vnsrl.wi    v0, v8, 0                     \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"
      "vnsrl.wi    v16, v0, 8                    \n"
      "vse8.v      v16, (%[dst])                 \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl4]        \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_ayuv),  // %[src]
        [dst] "+r"(dst_y),     // %[dst]
        [w] "+r"(width),       // %[w]
        [vl] "=&r"(vl),        // %[vl]
        [vl2] "=&r"(vl2),      // %[vl2]
        [vl4] "=&r"(vl4)       // %[vl4]
      :
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
        "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17");
#endif
}
#endif  // HAS_AYUVTOYROW_RVV

#ifdef HAS_AYUVTOUVROW_RVV
void AYUVToUVRow_RVV(const uint8_t* src_ayuv,
                     int src_stride_ayuv,
                     uint8_t* dst_uv,
                     int width) {
  const uint8_t* src_ayuv1 = src_ayuv + src_stride_ayuv;
  int pairs = width >> 1;
  if (pairs > 0) {
    size_t vl;
    size_t vl2;
    size_t vl8;
    asm volatile(
        "1:                                        \n"
        "vsetvli     %[vl], %[w], e8, m1, ta, ma   \n"
        "slli        %[vl8], %[vl], 3              \n"
        "vsetvli     zero, %[vl8], e8, m8, ta, ma  \n"
        "vle8.v      v8, (%[s0])                   \n"
        "vle8.v      v16, (%[s1])                  \n"
        "slli        %[vl2], %[vl], 1              \n"
        "vsetvli     zero, %[vl2], e16, m4, ta, ma \n"
        "vnsrl.wi    v0, v8, 0                     \n"
        "vnsrl.wi    v4, v16, 0                    \n"
        "vsetvli     zero, %[vl], e16, m2, ta, ma  \n"
        "vnsrl.wi    v24, v0, 0                    \n"
        "vnsrl.wi    v26, v0, 16                   \n"
        "vnsrl.wi    v28, v4, 0                    \n"
        "vnsrl.wi    v30, v4, 16                   \n"
        "vsetvli     zero, %[vl2], e8, m2, ta, ma  \n"
        "vwaddu.vx   v8, v24, %[c2]                \n"
        "vwaddu.wv   v8, v8, v26                   \n"
        "vwaddu.wv   v8, v8, v28                   \n"
        "vwaddu.wv   v8, v8, v30                   \n"
        "vnsrl.wi    v0, v8, 2                     \n"
        "vsetvli     zero, %[vl], e16, m2, ta, ma  \n"
        "vsrl.vi     v2, v0, 8                     \n"
        "vsll.vi     v0, v0, 8                     \n"
        "vor.vv      v0, v0, v2                    \n"
        "vsetvli     zero, %[vl2], e8, m2, ta, ma  \n"
        "vse8.v      v0, (%[dst])                  \n"
        "sub         %[w], %[w], %[vl]             \n"
        "add         %[s0], %[s0], %[vl8]          \n"
        "add         %[s1], %[s1], %[vl8]          \n"
        "add         %[dst], %[dst], %[vl2]        \n"
        "bgtz        %[w], 1b                      \n"
        : [s0] "+r"(src_ayuv),   // %[s0]
          [s1] "+r"(src_ayuv1),  // %[s1]
          [dst] "+r"(dst_uv),    // %[dst]
          [w] "+r"(pairs),       // %[w]
          [vl] "=&r"(vl),        // %[vl]
          [vl2] "=&r"(vl2),      // %[vl2]
          [vl8] "=&r"(vl8)       // %[vl8]
        : [c2] "r"(2)            // %[c2]
        : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
          "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15",
          "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25",
          "v26", "v27", "v28", "v29", "v30", "v31");
  }
  if (width & 1) {
    dst_uv[0] = (uint8_t)((src_ayuv[1] + src_ayuv1[1] + 1) >> 1);
    dst_uv[1] = (uint8_t)((src_ayuv[0] + src_ayuv1[0] + 1) >> 1);
  }
}
#endif  // HAS_AYUVTOUVROW_RVV

#ifdef HAS_AYUVTOVUROW_RVV
void AYUVToVURow_RVV(const uint8_t* src_ayuv,
                     int src_stride_ayuv,
                     uint8_t* dst_vu,
                     int width) {
  const uint8_t* src_ayuv1 = src_ayuv + src_stride_ayuv;
  int pairs = width >> 1;
  if (pairs > 0) {
    size_t vl;
    size_t vl2;
    size_t vl8;
    asm volatile(
        "1:                                        \n"
        "vsetvli     %[vl], %[w], e8, m1, ta, ma   \n"
        "slli        %[vl8], %[vl], 3              \n"
        "vsetvli     zero, %[vl8], e8, m8, ta, ma  \n"
        "vle8.v      v8, (%[s0])                   \n"
        "vle8.v      v16, (%[s1])                  \n"
        "slli        %[vl2], %[vl], 1              \n"
        "vsetvli     zero, %[vl2], e16, m4, ta, ma \n"
        "vnsrl.wi    v0, v8, 0                     \n"
        "vnsrl.wi    v4, v16, 0                    \n"
        "vsetvli     zero, %[vl], e16, m2, ta, ma  \n"
        "vnsrl.wi    v24, v0, 0                    \n"
        "vnsrl.wi    v26, v0, 16                   \n"
        "vnsrl.wi    v28, v4, 0                    \n"
        "vnsrl.wi    v30, v4, 16                   \n"
        "vsetvli     zero, %[vl2], e8, m2, ta, ma  \n"
        "vwaddu.vx   v8, v24, %[c2]                \n"
        "vwaddu.wv   v8, v8, v26                   \n"
        "vwaddu.wv   v8, v8, v28                   \n"
        "vwaddu.wv   v8, v8, v30                   \n"
        "vnsrl.wi    v0, v8, 2                     \n"
        "vse8.v      v0, (%[dst])                  \n"
        "sub         %[w], %[w], %[vl]             \n"
        "add         %[s0], %[s0], %[vl8]          \n"
        "add         %[s1], %[s1], %[vl8]          \n"
        "add         %[dst], %[dst], %[vl2]        \n"
        "bgtz        %[w], 1b                      \n"
        : [s0] "+r"(src_ayuv),   // %[s0]
          [s1] "+r"(src_ayuv1),  // %[s1]
          [dst] "+r"(dst_vu),    // %[dst]
          [w] "+r"(pairs),       // %[w]
          [vl] "=&r"(vl),        // %[vl]
          [vl2] "=&r"(vl2),      // %[vl2]
          [vl8] "=&r"(vl8)       // %[vl8]
        : [c2] "r"(2)            // %[c2]
        : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
          "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15",
          "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23", "v24", "v25",
          "v26", "v27", "v28", "v29", "v30", "v31");
  }
  if (width & 1) {
    dst_vu[0] = (uint8_t)((src_ayuv[0] + src_ayuv1[0] + 1) >> 1);
    dst_vu[1] = (uint8_t)((src_ayuv[1] + src_ayuv1[1] + 1) >> 1);
  }
}
#endif  // HAS_AYUVTOVUROW_RVV

#ifdef HAS_I422TOYUY2ROW_RVV
void I422ToYUY2Row_RVV(const uint8_t* src_y,
                       const uint8_t* src_u,
                       const uint8_t* src_v,
                       uint8_t* dst_frame,
                       int width) {
  int pairs = width >> 1;
  if (pairs > 0) {
    size_t vl;
    size_t vl2;
    size_t vl4;
#if defined(LIBYUV_USE_VLSEG)
    asm volatile(
        "1:                                        \n"
        "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
        "vlseg2e8.v  v0, (%[sy])                   \n"
        "vmv2r.v     v8, v0                        \n"
        "vle8.v      v10, (%[su])                  \n"
        "vmv2r.v     v12, v2                       \n"
        "vle8.v      v14, (%[sv])                  \n"
        "vsseg4e8.v  v8, (%[dst])                  \n"
        "sub         %[w], %[w], %[vl]             \n"
        "slli        %[vl2], %[vl], 1              \n"
        "slli        %[vl4], %[vl], 2              \n"
        "add         %[sy], %[sy], %[vl2]          \n"
        "add         %[su], %[su], %[vl]           \n"
        "add         %[sv], %[sv], %[vl]           \n"
        "add         %[dst], %[dst], %[vl4]        \n"
        "bgtz        %[w], 1b                      \n"
        : [sy] "+r"(src_y),       // %[sy]
          [su] "+r"(src_u),       // %[su]
          [sv] "+r"(src_v),       // %[sv]
          [dst] "+r"(dst_frame),  // %[dst]
          [w] "+r"(pairs),        // %[w]
          [vl] "=&r"(vl),         // %[vl]
          [vl2] "=&r"(vl2),       // %[vl2]
          [vl4] "=&r"(vl4)        // %[vl4]
        :
        : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
          "v10", "v11", "v12", "v13", "v14", "v15");
#else
    asm volatile(
        "1:                                        \n"
        "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
        "vle8.v      v0, (%[su])                   \n"
        "vle8.v      v2, (%[sv])                   \n"
        "vwaddu.vv   v4, v0, v2                    \n"
        "vwmaccu.vx  v4, %[c255], v2               \n"
        "slli        %[vl2], %[vl], 1              \n"
        "vsetvli     zero, %[vl2], e8, m4, ta, ma  \n"
        "vle8.v      v16, (%[sy])                  \n"
        "vwaddu.vv   v8, v16, v4                   \n"
        "vwmaccu.vx  v8, %[c255], v4               \n"
        "slli        %[vl4], %[vl], 2              \n"
        "vsetvli     zero, %[vl4], e8, m8, ta, ma  \n"
        "vse8.v      v8, (%[dst])                  \n"
        "sub         %[w], %[w], %[vl]             \n"
        "add         %[sy], %[sy], %[vl2]          \n"
        "add         %[su], %[su], %[vl]           \n"
        "add         %[sv], %[sv], %[vl]           \n"
        "add         %[dst], %[dst], %[vl4]        \n"
        "bgtz        %[w], 1b                      \n"
        : [sy] "+r"(src_y),       // %[sy]
          [su] "+r"(src_u),       // %[su]
          [sv] "+r"(src_v),       // %[sv]
          [dst] "+r"(dst_frame),  // %[dst]
          [w] "+r"(pairs),        // %[w]
          [vl] "=&r"(vl),         // %[vl]
          [vl2] "=&r"(vl2),       // %[vl2]
          [vl4] "=&r"(vl4)        // %[vl4]
        : [c255] "r"(255)         // %[c255]
        : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
          "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15",
          "v16", "v17", "v18", "v19");
#endif
  }
  if (width & 1) {
    dst_frame[0] = src_y[0];
    dst_frame[1] = src_u[0];
    dst_frame[2] = 0;
    dst_frame[3] = src_v[0];
  }
}
#endif  // HAS_I422TOYUY2ROW_RVV

#ifdef HAS_I422TOUYVYROW_RVV
void I422ToUYVYRow_RVV(const uint8_t* src_y,
                       const uint8_t* src_u,
                       const uint8_t* src_v,
                       uint8_t* dst_frame,
                       int width) {
  int pairs = width >> 1;
  if (pairs > 0) {
    size_t vl;
    size_t vl2;
    size_t vl4;
#if defined(LIBYUV_USE_VLSEG)
    asm volatile(
        "1:                                        \n"
        "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
        "vlseg2e8.v  v0, (%[sy])                   \n"
        "vle8.v      v8, (%[su])                   \n"
        "vmv2r.v     v10, v0                       \n"
        "vle8.v      v12, (%[sv])                  \n"
        "vmv2r.v     v14, v2                       \n"
        "vsseg4e8.v  v8, (%[dst])                  \n"
        "sub         %[w], %[w], %[vl]             \n"
        "slli        %[vl2], %[vl], 1              \n"
        "slli        %[vl4], %[vl], 2              \n"
        "add         %[sy], %[sy], %[vl2]          \n"
        "add         %[su], %[su], %[vl]           \n"
        "add         %[sv], %[sv], %[vl]           \n"
        "add         %[dst], %[dst], %[vl4]        \n"
        "bgtz        %[w], 1b                      \n"
        : [sy] "+r"(src_y),       // %[sy]
          [su] "+r"(src_u),       // %[su]
          [sv] "+r"(src_v),       // %[sv]
          [dst] "+r"(dst_frame),  // %[dst]
          [w] "+r"(pairs),        // %[w]
          [vl] "=&r"(vl),         // %[vl]
          [vl2] "=&r"(vl2),       // %[vl2]
          [vl4] "=&r"(vl4)        // %[vl4]
        :
        : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
          "v10", "v11", "v12", "v13", "v14", "v15");
#else
    asm volatile(
        "1:                                        \n"
        "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
        "vle8.v      v0, (%[su])                   \n"
        "vle8.v      v2, (%[sv])                   \n"
        "vwaddu.vv   v4, v0, v2                    \n"
        "vwmaccu.vx  v4, %[c255], v2               \n"
        "slli        %[vl2], %[vl], 1              \n"
        "vsetvli     zero, %[vl2], e8, m4, ta, ma  \n"
        "vle8.v      v16, (%[sy])                  \n"
        "vwaddu.vv   v8, v4, v16                   \n"
        "vwmaccu.vx  v8, %[c255], v16              \n"
        "slli        %[vl4], %[vl], 2              \n"
        "vsetvli     zero, %[vl4], e8, m8, ta, ma  \n"
        "vse8.v      v8, (%[dst])                  \n"
        "sub         %[w], %[w], %[vl]             \n"
        "add         %[sy], %[sy], %[vl2]          \n"
        "add         %[su], %[su], %[vl]           \n"
        "add         %[sv], %[sv], %[vl]           \n"
        "add         %[dst], %[dst], %[vl4]        \n"
        "bgtz        %[w], 1b                      \n"
        : [sy] "+r"(src_y),       // %[sy]
          [su] "+r"(src_u),       // %[su]
          [sv] "+r"(src_v),       // %[sv]
          [dst] "+r"(dst_frame),  // %[dst]
          [w] "+r"(pairs),        // %[w]
          [vl] "=&r"(vl),         // %[vl]
          [vl2] "=&r"(vl2),       // %[vl2]
          [vl4] "=&r"(vl4)        // %[vl4]
        : [c255] "r"(255)         // %[c255]
        : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
          "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15",
          "v16", "v17", "v18", "v19");
#endif
  }
  if (width & 1) {
    dst_frame[0] = src_u[0];
    dst_frame[1] = src_y[0];
    dst_frame[2] = src_v[0];
    dst_frame[3] = 0;
  }
}
#endif  // HAS_I422TOUYVYROW_RVV

#ifdef HAS_INTERPOLATEROW_16_RVV
void InterpolateRow_16_RVV(uint16_t* dst_ptr,
                           const uint16_t* src_ptr,
                           ptrdiff_t src_stride,
                           int width,
                           int source_y_fraction) {
  int y1_fraction = source_y_fraction;
  int y0_fraction = 256 - y1_fraction;
  const uint16_t* src_ptr1 = src_ptr + src_stride;
  assert(source_y_fraction >= 0);
  assert(source_y_fraction < 256);
  if (y1_fraction == 0) {
    CopyRow_16_RVV(src_ptr, dst_ptr, width);
    return;
  }
  if (y1_fraction == 128) {
    HalfRow_16_RVV(src_ptr, src_stride, dst_ptr, width);
    return;
  }
  size_t vl;
  asm volatile(
      "vsetvli     zero, %[w], e32, m8, ta, ma   \n"
      "vmv.v.x     v16, %[c128]                  \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "vle16.v     v0, (%[src0])                 \n"
      "vmv8r.v     v8, v16                       \n"
      "vwmaccu.vx  v8, %[y0], v0                 \n"
      "vle16.v     v0, (%[src1])                 \n"
      "vwmaccu.vx  v8, %[y1], v0                 \n"
      "vnsrl.wi    v0, v8, 8                     \n"
      "vse16.v     v0, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src0], %[src0], %[vl]       \n"
      "add         %[src1], %[src1], %[vl]       \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [dst] "+r"(dst_ptr),    // %[dst]
        [src0] "+r"(src_ptr),   // %[src0]
        [src1] "+r"(src_ptr1),  // %[src1]
        [w] "+r"(width),        // %[w]
        [vl] "=&r"(vl)          // %[vl]
      : [y0] "r"(y0_fraction),  // %[y0]
        [y1] "r"(y1_fraction),  // %[y1]
        [c128] "r"(128)         // %[c128]
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
        "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17", "v18", "v19",
        "v20", "v21", "v22", "v23");
}
#endif  // HAS_INTERPOLATEROW_16_RVV

#ifdef HAS_HALFFLOATROW_RVV
void HalfFloatRow_RVV(const uint16_t* src,
                      uint16_t* dst,
                      float scale,
                      int width) {
  const float kScaleBias = 1.9259299444e-34f;  // 2^-112, see HalfFloatRow_C
  size_t vl;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e16, m4, ta, ma  \n"
      "vle16.v     v0, (%[src])                  \n"
      "vfwcvt.f.xu.v v8, v0                      \n"
      "vsetvli     zero, zero, e32, m8, ta, ma   \n"
      "vfmul.vf    v8, v8, %[scale]              \n"
      "vfmul.vf    v8, v8, %[bias]               \n"
      "vsetvli     zero, zero, e16, m4, ta, ma   \n"
      "vnsrl.wi    v0, v8, 13                    \n"
      "vse16.v     v0, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src], %[src], %[vl]         \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src),        // %[src]
        [dst] "+r"(dst),        // %[dst]
        [w] "+r"(width),        // %[w]
        [vl] "=&r"(vl)          // %[vl]
      : [scale] "f"(scale),     // %[scale]
        [bias] "f"(kScaleBias)  // %[bias]
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v8", "v9",
        "v10", "v11", "v12", "v13", "v14", "v15");
}
#endif  // HAS_HALFFLOATROW_RVV

#ifdef HAS_BYTETOFLOATROW_RVV
void ByteToFloatRow_RVV(const uint8_t* src,
                        float* dst,
                        float scale,
                        int width) {
  size_t vl;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e32, m8, ta, ma  \n"
      "vle8.v      v0, (%[src])                  \n"
      "vzext.vf4   v8, v0                        \n"
      "vfcvt.f.xu.v v8, v8                       \n"
      "vfmul.vf    v8, v8, %[scale]              \n"
      "vse32.v     v8, (%[dst])                  \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl]         \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src),    // %[src]
        [dst] "+r"(dst),    // %[dst]
        [w] "+r"(width),    // %[w]
        [vl] "=&r"(vl)      // %[vl]
      : [scale] "f"(scale)  // %[scale]
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v8", "v9", "v10", "v11",
        "v12", "v13", "v14", "v15");
}
#endif  // HAS_BYTETOFLOATROW_RVV

#ifdef HAS_COMPUTECUMULATIVESUMROW_RVV
void ComputeCumulativeSumRow_RVV(const uint8_t* row,
                                 int32_t* cumsum,
                                 const int32_t* previous_cumsum,
                                 int width) {
  int rem = width;
  asm volatile(
      "vsetivli    zero, 16, e32, m4, ta, ma     \n"
      "vmv.v.i     v0, 0                         \n"  // running sum [S x4]
      "li          t0, 4                         \n"
      "blt         %[w], t0, 2f                  \n"

      // 4 pixel loop (16 int32 elements per step, works for VLEN >= 128).
      "1:                                        \n"
      "vle8.v      v4, (%[row])                  \n"
      "addi        %[row], %[row], 16            \n"
      "vzext.vf4   v8, v4                        \n"  // [p0, p1, p2, p3]
      "vmv.v.i     v12, 0                        \n"
      "vslideup.vi v12, v8, 4                    \n"
      "vadd.vv     v8, v8, v12                   \n"  // [p0, p01, p12, p23]
      "vmv.v.i     v12, 0                        \n"
      "vslideup.vi v12, v8, 8                    \n"
      "vadd.vv     v8, v8, v12                   \n"  // [p0, p01, p012, p0123]
      "vadd.vv     v16, v8, v0                   \n"
      "vle32.v     v12, (%[prev])                \n"
      "addi        %[prev], %[prev], 64          \n"
      "vadd.vv     v16, v16, v12                 \n"
      "vse32.v     v16, (%[cumsum])              \n"
      "addi        %[cumsum], %[cumsum], 64      \n"
      "vslidedown.vi v12, v8, 12                 \n"  // [p0123, ...]
      "vmv.v.v     v16, v12                      \n"
      "vslideup.vi v12, v16, 4                   \n"  // [p0123, p0123, ...]
      "vmv.v.v     v16, v12                      \n"
      "vslideup.vi v12, v16, 8                   \n"  // [p0123 x4]
      "vadd.vv     v0, v0, v12                   \n"
      "addi        %[w], %[w], -4                \n"
      "bge         %[w], t0, 1b                  \n"

      // 1 pixel tail loop (v0[0..3] holds current 4-channel running sum).
      "2:                                        \n"
      "blez        %[w], 3f                      \n"
      "vsetivli    zero, 4, e32, m1, ta, ma      \n"

      "20:                                       \n"
      "vle8.v      v4, (%[row])                  \n"
      "addi        %[row], %[row], 4             \n"
      "vzext.vf4   v8, v4                        \n"
      "vadd.vv     v0, v0, v8                    \n"
      "vle32.v     v12, (%[prev])                \n"
      "addi        %[prev], %[prev], 16          \n"
      "vadd.vv     v12, v0, v12                  \n"
      "vse32.v     v12, (%[cumsum])              \n"
      "addi        %[cumsum], %[cumsum], 16      \n"
      "addi        %[w], %[w], -1                \n"
      "bgtz        %[w], 20b                     \n"

      "3:                                        \n"
      : [row] "+r"(row), [cumsum] "+r"(cumsum), [prev] "+r"(previous_cumsum),
        [w] "+r"(rem)
      :
      : "memory", "t0", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4",
        "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15", "v16", "v17",
        "v18", "v19");
}
#endif  // HAS_COMPUTECUMULATIVESUMROW_RVV

#ifdef HAS_CUMULATIVESUMTOAVERAGEROW_RVV
void CumulativeSumToAverageRow_RVV(const int32_t* topleft,
                                   const int32_t* botleft,
                                   int width,
                                   int area,
                                   uint8_t* dst,
                                   int count) {
  if (count <= 0) {
    return;
  }
  const int32_t* topright = topleft + width;
  const int32_t* botright = botleft + width;
  float ooa = 1.0f / static_cast<float>(area);
  size_t n = static_cast<size_t>(count) * 4;
  size_t vl;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[n], e32, m4, ta, ma  \n"
      "vle32.v     v0, (%[tl])                   \n"
      "vle32.v     v4, (%[tr])                   \n"
      "vsub.vv     v0, v0, v4                    \n"
      "vle32.v     v4, (%[bl])                   \n"
      "vsub.vv     v0, v0, v4                    \n"
      "vle32.v     v4, (%[br])                   \n"
      "vadd.vv     v0, v0, v4                    \n"
      "vfcvt.f.xu.v v0, v0                       \n"
      "vfmul.vf    v0, v0, %[ooa]                \n"
      "vfcvt.rtz.xu.f.v v0, v0                   \n"
      "vsetvli     zero, %[vl], e16, m2, ta, ma  \n"
      "vnclipu.wi  v4, v0, 0                     \n"
      "vsetvli     zero, %[vl], e8, m1, ta, ma   \n"
      "vnclipu.wi  v8, v4, 0                     \n"
      "vse8.v      v8, (%[dst])                  \n"
      "sub         %[n], %[n], %[vl]             \n"
      "add         %[dst], %[dst], %[vl]         \n"
      "slli        %[vl], %[vl], 2               \n"
      "add         %[tl], %[tl], %[vl]           \n"
      "add         %[tr], %[tr], %[vl]           \n"
      "add         %[bl], %[bl], %[vl]           \n"
      "add         %[br], %[br], %[vl]           \n"
      "bgtz        %[n], 1b                      \n"
      : [tl] "+r"(topleft), [tr] "+r"(topright), [bl] "+r"(botleft),
        [br] "+r"(botright), [dst] "+r"(dst), [n] "+r"(n), [vl] "=&r"(vl)
      : [ooa] "f"(ooa)
      : "memory", RVV_VL_CLOBBER "vtype", "v0", "v1", "v2", "v3", "v4", "v5",
        "v6", "v7", "v8");
}
#endif  // HAS_CUMULATIVESUMTOAVERAGEROW_RVV

#ifdef HAS_MIRRORROW_16_RVV
void MirrorRow_16_RVV(const uint16_t* src, uint16_t* dst, int width) {
  MirrorUVRow_RVV((const uint8_t*)src, (uint8_t*)dst, width);
}
#endif  // HAS_MIRRORROW_16_RVV

#ifdef HAS_ARGBTOAR30ROW_RVV
void ARGBToAR30Row_RVV(const uint8_t* src_argb, uint8_t* dst_ar30, int width) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width;
  size_t vl, vl_b;
  uint32_t kff = 0xffu;
  uint32_t kff00 = 0xff00u;
  uint32_t k0c00 = 0x0c00u;
  uint32_t kff0000 = 0xff0000u;
  uint32_t k300000 = 0x300000u;
  uint32_t kc0000000 = 0xc0000000u;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e32, m4, ta, ma  \n"
      "slli        %[vl_b], %[vl], 2             \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma \n"
      "vle8.v      v8, (%[src])                  \n"
      "vsetvli     zero, %[vl], e32, m4, ta, ma  \n"
      // b10 = ((b << 2) | (b >> 6))
      "vand.vx     v12, v8, %[kff]               \n"
      "vsll.vi     v16, v12, 2                   \n"
      "vsrl.vi     v12, v12, 6                   \n"
      "vor.vv      v16, v16, v12                 \n"
      // g10 << 10 = (((src & 0xff00) << 4) | (((src & 0xff00) >> 4) & 0x0c00))
      "vand.vx     v12, v8, %[kff00]             \n"
      "vsll.vi     v20, v12, 4                   \n"
      "vsrl.vi     v12, v12, 4                   \n"
      "vand.vx     v12, v12, %[k0c00]            \n"
      "vor.vv      v16, v16, v20                 \n"
      "vor.vv      v16, v16, v12                 \n"
      // r10 << 20 = (((src & 0xff0000) << 6) | (((src & 0xff0000) >> 2) &
      // 0x300000))
      "vand.vx     v12, v8, %[kff0000]           \n"
      "vsll.vi     v20, v12, 6                   \n"
      "vsrl.vi     v12, v12, 2                   \n"
      "vand.vx     v12, v12, %[k300000]          \n"
      "vor.vv      v16, v16, v20                 \n"
      "vor.vv      v16, v16, v12                 \n"
      // a2 << 30 = src & 0xc0000000
      "vand.vx     v12, v8, %[kc0000000]         \n"
      "vor.vv      v16, v16, v12                 \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma \n"
      "vse8.v      v16, (%[dst])                 \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl_b]       \n"
      "add         %[dst], %[dst], %[vl_b]       \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_argb),        // %[src]
        [dst] "+r"(dst_ar30),        // %[dst]
        [w] "+r"(w),                 // %[w]
        [vl] "=&r"(vl),              // %[vl]
        [vl_b] "=&r"(vl_b)           // %[vl_b]
      : [kff] "r"(kff),              // %[kff]
        [kff00] "r"(kff00),          // %[kff00]
        [k0c00] "r"(k0c00),          // %[k0c00]
        [kff0000] "r"(kff0000),      // %[kff0000]
        [k300000] "r"(k300000),      // %[k300000]
        [kc0000000] "r"(kc0000000)   // %[kc0000000]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23");
}
#endif  // HAS_ARGBTOAR30ROW_RVV

#ifdef HAS_ABGRTOAR30ROW_RVV
void ABGRToAR30Row_RVV(const uint8_t* src_abgr, uint8_t* dst_ar30, int width) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width;
  size_t vl, vl_b;
  uint32_t kff = 0xffu;
  uint32_t kff00 = 0xff00u;
  uint32_t k0c00 = 0x0c00u;
  uint32_t k300000 = 0x300000u;
  uint32_t kc0000000 = 0xc0000000u;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e32, m4, ta, ma  \n"
      "slli        %[vl_b], %[vl], 2             \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma \n"
      "vle8.v      v8, (%[src])                  \n"
      "vsetvli     zero, %[vl], e32, m4, ta, ma  \n"
      // b is in bits 16..23 -> b10 = (b << 2) | (b >> 6)
      "vsrl.vi     v12, v8, 16                   \n"
      "vand.vx     v12, v12, %[kff]              \n"
      "vsll.vi     v16, v12, 2                   \n"
      "vsrl.vi     v12, v12, 6                   \n"
      "vor.vv      v16, v16, v12                 \n"
      // g10 << 10
      "vand.vx     v12, v8, %[kff00]             \n"
      "vsll.vi     v20, v12, 4                   \n"
      "vsrl.vi     v12, v12, 4                   \n"
      "vand.vx     v12, v12, %[k0c00]            \n"
      "vor.vv      v16, v16, v20                 \n"
      "vor.vv      v16, v16, v12                 \n"
      // r is in bits 0..7 -> r10 << 20 = (r << 22) | ((r << 14) & 0x300000)
      "vand.vx     v12, v8, %[kff]               \n"
      "vsll.vi     v20, v12, 22                  \n"
      "vsll.vi     v12, v12, 14                  \n"
      "vand.vx     v12, v12, %[k300000]          \n"
      "vor.vv      v16, v16, v20                 \n"
      "vor.vv      v16, v16, v12                 \n"
      // a2 << 30
      "vand.vx     v12, v8, %[kc0000000]         \n"
      "vor.vv      v16, v16, v12                 \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma \n"
      "vse8.v      v16, (%[dst])                 \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl_b]       \n"
      "add         %[dst], %[dst], %[vl_b]       \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_abgr),        // %[src]
        [dst] "+r"(dst_ar30),        // %[dst]
        [w] "+r"(w),                 // %[w]
        [vl] "=&r"(vl),              // %[vl]
        [vl_b] "=&r"(vl_b)           // %[vl_b]
      : [kff] "r"(kff),              // %[kff]
        [kff00] "r"(kff00),          // %[kff00]
        [k0c00] "r"(k0c00),          // %[k0c00]
        [k300000] "r"(k300000),      // %[k300000]
        [kc0000000] "r"(kc0000000)   // %[kc0000000]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23");
}
#endif  // HAS_ABGRTOAR30ROW_RVV

#ifdef HAS_AR30TOARGBROW_RVV
void AR30ToARGBRow_RVV(const uint8_t* src_ar30, uint8_t* dst_argb, int width) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width;
  size_t vl, vl_b;
  uint32_t kff = 0xffu;
  uint32_t kff00 = 0xff00u;
  uint32_t kff0000 = 0xff0000u;
  uint32_t k55000000 = 0x55000000u;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e32, m4, ta, ma  \n"
      "slli        %[vl_b], %[vl], 2             \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma \n"
      "vle8.v      v8, (%[src])                  \n"
      "vsetvli     zero, %[vl], e32, m4, ta, ma  \n"
      // b = (ar30 >> 2) & 0xff
      "vsrl.vi     v16, v8, 2                    \n"
      "vand.vx     v16, v16, %[kff]              \n"
      // g << 8 = (ar30 >> 4) & 0xff00
      "vsrl.vi     v12, v8, 4                    \n"
      "vand.vx     v12, v12, %[kff00]            \n"
      "vor.vv      v16, v16, v12                 \n"
      // r << 16 = (ar30 >> 6) & 0xff0000
      "vsrl.vi     v12, v8, 6                    \n"
      "vand.vx     v12, v12, %[kff0000]          \n"
      "vor.vv      v16, v16, v12                 \n"
      // a << 24 = (ar30 >> 30) * 0x55000000
      "vsrl.vi     v12, v8, 30                   \n"
      "vmul.vx     v12, v12, %[k55000000]        \n"
      "vor.vv      v16, v16, v12                 \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma \n"
      "vse8.v      v16, (%[dst])                 \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl_b]       \n"
      "add         %[dst], %[dst], %[vl_b]       \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_ar30),        // %[src]
        [dst] "+r"(dst_argb),        // %[dst]
        [w] "+r"(w),                 // %[w]
        [vl] "=&r"(vl),              // %[vl]
        [vl_b] "=&r"(vl_b)           // %[vl_b]
      : [kff] "r"(kff),              // %[kff]
        [kff00] "r"(kff00),          // %[kff00]
        [kff0000] "r"(kff0000),      // %[kff0000]
        [k55000000] "r"(k55000000)   // %[k55000000]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19");
}
#endif  // HAS_AR30TOARGBROW_RVV

#ifdef HAS_AR30TOABGRROW_RVV
void AR30ToABGRRow_RVV(const uint8_t* src_ar30, uint8_t* dst_abgr, int width) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width;
  size_t vl, vl_b;
  uint32_t kff = 0xffu;
  uint32_t kff00 = 0xff00u;
  uint32_t kff0000 = 0xff0000u;
  uint32_t k55000000 = 0x55000000u;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e32, m4, ta, ma  \n"
      "slli        %[vl_b], %[vl], 2             \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma \n"
      "vle8.v      v8, (%[src])                  \n"
      "vsetvli     zero, %[vl], e32, m4, ta, ma  \n"
      // r = (ar30 >> 22) & 0xff
      "vsrl.vi     v16, v8, 22                   \n"
      "vand.vx     v16, v16, %[kff]              \n"
      // g << 8 = (ar30 >> 4) & 0xff00
      "vsrl.vi     v12, v8, 4                    \n"
      "vand.vx     v12, v12, %[kff00]            \n"
      "vor.vv      v16, v16, v12                 \n"
      // b << 16 = (ar30 << 14) & 0xff0000
      "vsll.vi     v12, v8, 14                   \n"
      "vand.vx     v12, v12, %[kff0000]          \n"
      "vor.vv      v16, v16, v12                 \n"
      // a << 24 = (ar30 >> 30) * 0x55000000
      "vsrl.vi     v12, v8, 30                   \n"
      "vmul.vx     v12, v12, %[k55000000]        \n"
      "vor.vv      v16, v16, v12                 \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma \n"
      "vse8.v      v16, (%[dst])                 \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl_b]       \n"
      "add         %[dst], %[dst], %[vl_b]       \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_ar30),        // %[src]
        [dst] "+r"(dst_abgr),        // %[dst]
        [w] "+r"(w),                 // %[w]
        [vl] "=&r"(vl),              // %[vl]
        [vl_b] "=&r"(vl_b)           // %[vl_b]
      : [kff] "r"(kff),              // %[kff]
        [kff00] "r"(kff00),          // %[kff00]
        [kff0000] "r"(kff0000),      // %[kff0000]
        [k55000000] "r"(k55000000)   // %[k55000000]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19");
}
#endif  // HAS_AR30TOABGRROW_RVV

#ifdef HAS_AR30TOAB30ROW_RVV
void AR30ToAB30Row_RVV(const uint8_t* src_ar30, uint8_t* dst_ab30, int width) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width;
  size_t vl, vl_b;
  uint32_t k3ff = 0x3ffu;
  uint32_t kga = 0xc00ffc00u;
  asm volatile(
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e32, m4, ta, ma  \n"
      "slli        %[vl_b], %[vl], 2             \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma \n"
      "vle8.v      v8, (%[src])                  \n"
      "vsetvli     zero, %[vl], e32, m4, ta, ma  \n"
      // b << 20
      "vand.vx     v12, v8, %[k3ff]              \n"
      "vsll.vi     v16, v12, 20                  \n"
      // ga = ar30 & 0xc00ffc00
      "vand.vx     v12, v8, %[kga]               \n"
      "vor.vv      v16, v16, v12                 \n"
      // r = (ar30 >> 20) & 0x3ff
      "vsrl.vi     v12, v8, 20                   \n"
      "vand.vx     v12, v12, %[k3ff]             \n"
      "vor.vv      v16, v16, v12                 \n"
      "vsetvli     zero, %[vl_b], e8, m4, ta, ma \n"
      "vse8.v      v16, (%[dst])                 \n"
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src], %[src], %[vl_b]       \n"
      "add         %[dst], %[dst], %[vl_b]       \n"
      "bgtz        %[w], 1b                      \n"
      : [src] "+r"(src_ar30),  // %[src]
        [dst] "+r"(dst_ab30),  // %[dst]
        [w] "+r"(w),           // %[w]
        [vl] "=&r"(vl),        // %[vl]
        [vl_b] "=&r"(vl_b)     // %[vl_b]
      : [k3ff] "r"(k3ff),      // %[k3ff]
        [kga] "r"(kga)         // %[kga]
      : "memory", RVV_VL_CLOBBER "v8", "v9", "v10", "v11", "v12", "v13", "v14",
        "v15", "v16", "v17", "v18", "v19");
}
#endif  // HAS_AR30TOAB30ROW_RVV

#ifdef HAS_YUY2TOARGBROW_RVV
void YUY2ToARGBRow_RVV(const uint8_t* src_yuy2,
                       uint8_t* dst_argb,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width;
  size_t vl, t;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //
      "vsetvli     %[vl], zero, e8, m2, ta, ma   \n"  // alpha for VLMAX
      "vmv.v.i     v30, -1                       \n"

      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "bgeu        %[vl], %[w], 2f               \n"  // not the last strip:
      "andi        %[vl], %[vl], -2              \n"  // whole chroma pairs
      "2:                                        \n"
      "addi        %[t], %[vl], 1                \n"
      "andi        %[t], %[t], -2                \n"
      "slli        %[k0101], %[t], 1             \n"
      "vsetvli     zero, %[k0101], e8, m4, ta, ma\n"
      "vle8.v      v16, (%[src_yuy2])            \n"
      "vsetvli     zero, %[t], e8, m2, ta, ma    \n"
      "vnsrl.wi    v6, v16, 0                    \n"
      "vnsrl.wi    v0, v16, 8                    \n"
      "srli        %[t], %[t], 1                 \n"
      "vsetvli     zero, %[t], e8, m1, ta, ma    \n"
      "vnsrl.wi    v12, v0, 0                    \n"
      "vnsrl.wi    v13, v0, 8                    \n"
      "vwaddu.vv   v2, v12, v12                  \n"
      "vwmaccu.vx  v2, %[kff], v12               \n"
      "vwaddu.vv   v4, v13, v13                  \n"
      "vwmaccu.vx  v4, %[kff], v13               \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma  \n"
      "vzext.vf2   v8, v6                        \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"
      "li          %[k0101], 0x0101              \n"  //
      YUVTORGB                                        //
      RGBTOARGB8                                      //
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_yuy2], %[src_yuy2], %[vl]\n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_yuy2] "+r"(src_yuy2),     // %[src_yuy2]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(w),                   // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : "memory", RVV_VL_CLOBBER YUVTORGB_REGS, "v6", "v7", "v30", "v31");
}
#endif  // HAS_YUY2TOARGBROW_RVV

#ifdef HAS_UYVYTOARGBROW_RVV
void UYVYToARGBRow_RVV(const uint8_t* src_uyvy,
                       uint8_t* dst_argb,
                       const struct YuvConstants* yuvconstants,
                       int width) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width;
  size_t vl, t;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //
      "vsetvli     %[vl], zero, e8, m2, ta, ma   \n"  // alpha for VLMAX
      "vmv.v.i     v30, -1                       \n"

      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "bgeu        %[vl], %[w], 2f               \n"  // not the last strip:
      "andi        %[vl], %[vl], -2              \n"  // whole chroma pairs
      "2:                                        \n"
      "addi        %[t], %[vl], 1                \n"
      "andi        %[t], %[t], -2                \n"
      "slli        %[k0101], %[t], 1             \n"
      "vsetvli     zero, %[k0101], e8, m4, ta, ma\n"
      "vle8.v      v16, (%[src_uyvy])            \n"
      "vsetvli     zero, %[t], e8, m2, ta, ma    \n"
      "vnsrl.wi    v6, v16, 8                    \n"
      "vnsrl.wi    v0, v16, 0                    \n"
      "srli        %[t], %[t], 1                 \n"
      "vsetvli     zero, %[t], e8, m1, ta, ma    \n"
      "vnsrl.wi    v12, v0, 0                    \n"
      "vnsrl.wi    v13, v0, 8                    \n"
      "vwaddu.vv   v2, v12, v12                  \n"
      "vwmaccu.vx  v2, %[kff], v12               \n"
      "vwaddu.vv   v4, v13, v13                  \n"
      "vwmaccu.vx  v4, %[kff], v13               \n"
      "vsetvli     zero, %[vl], e16, m4, ta, ma  \n"
      "vzext.vf2   v8, v6                        \n"
      "vsetvli     zero, %[vl], e8, m2, ta, ma   \n"
      "li          %[k0101], 0x0101              \n"  //
      YUVTORGB                                        //
      RGBTOARGB8                                      //
      "sub         %[w], %[w], %[vl]             \n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[src_uyvy], %[src_uyvy], %[vl]\n"
      "slli        %[vl], %[vl], 1               \n"
      "add         %[dst_argb], %[dst_argb], %[vl]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_uyvy] "+r"(src_uyvy),     // %[src_uyvy]
        [dst_argb] "+r"(dst_argb),     // %[dst_argb]
        [w] "+r"(w),                   // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : "memory", RVV_VL_CLOBBER YUVTORGB_REGS, "v6", "v7", "v30", "v31");
}
#endif  // HAS_UYVYTOARGBROW_RVV

// Dual-row 4:2:0 YUV->ARGB helpers: compute UV chroma terms once at e8,m2 ->
// e16,m4 into v16..v19 (ug*u+vg*v), v20..v23 (ub*u), v24..v27 (vr*v) and reuse
// them across both luma rows.  v30..v31 holds 0xff alpha.
#define YUVTORGB_UV_DUAL                         \
  "vsetvli     zero, %[vl], e8, m2, ta, ma   \n" \
  "vwmulu.vx   v16, v2, %[ug]                \n" \
  "vwmaccu.vx  v16, %[vg], v4                \n" \
  "vwmulu.vx   v20, v2, %[ub]                \n" \
  "vwmulu.vx   v24, v4, %[vr]                \n"

#if defined(LIBYUV_USE_VLSEG)
#define STOREARGB_DUAL(dst)                      \
  "vmv2r.v     v6, v30                       \n" \
  "vsseg4e8.v  v0, (%[" #dst "])             \n"
#else
#define STOREARGB_DUAL(dst)                      \
  "vwaddu.vv   v8, v0, v2                    \n" \
  "vwmaccu.vx  v8, %[kff], v2                \n" \
  "vwaddu.vv   v12, v4, v30                  \n" \
  "vwmaccu.vx  v12, %[kff], v30              \n" \
  "vsetvli     zero, %[vl], e16, m4, ta, ma  \n" \
  "vwaddu.vv   v0, v8, v12                   \n" \
  "vwmaccu.vx  v0, %[kff], v12               \n" \
  "slli        %[t], %[vl], 2                \n" \
  "vsetvli     zero, %[t], e8, m8, ta, ma    \n" \
  "vse8.v      v0, (%[" #dst "])             \n"
#endif

// Convert one Y row at e8,m2 (vl pixels) using chroma in v16..v27 and alpha in
// v30..v31.  Only clobbers v0..v15 and %[t].
#define YUVTORGB_Y_ARGB_DUAL(src_y, dst_argb)    \
  "vsetvli     zero, %[vl], e8, m2, ta, ma   \n" \
  "vle8.v      v0, (%[" #src_y "])           \n" \
  "vsetvli     zero, %[vl], e16, m4, ta, ma  \n" \
  "vzext.vf2   v8, v0                        \n" \
  "vmul.vx     v8, v8, %[k0101]              \n" \
  "vmulhu.vx   v8, v8, %[yg]                 \n" \
  "vadd.vv     v0, v8, v20                   \n" \
  "vadd.vx     v12, v8, %[bg]                \n" \
  "vadd.vv     v8, v8, v24                   \n" \
  "vssubu.vx   v0, v0, %[bb]                 \n" \
  "vssubu.vv   v12, v12, v16                 \n" \
  "vssubu.vx   v8, v8, %[br]                 \n" \
  "vsetvli     zero, %[vl], e8, m2, ta, ma   \n" \
  "vnclipu.wi  v0, v0, 6                     \n" \
  "vnclipu.wi  v2, v12, 6                    \n" \
  "vnclipu.wi  v4, v8, 6                     \n" \
  STOREARGB_DUAL(dst_argb)

#define RVV_DUAL_ARGB_REGS                                                  \
  "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8", "v9", "v10", "v11", \
      "v12", "v13", "v14", "v15", "v16", "v17", "v18", "v19", "v20", "v21", \
      "v22", "v23", "v24", "v25", "v26", "v27", "v30", "v31"

#ifdef HAS_I422TOARGB2ROW_RVV
void I422ToARGB2Row_RVV(const uint8_t* src_y0,
                        const uint8_t* src_y1,
                        const uint8_t* src_u,
                        const uint8_t* src_v,
                        uint8_t* dst_argb0,
                        uint8_t* dst_argb1,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width;
  size_t vl, t;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //
      "vsetvli     %[vl], zero, e8, m2, ta, ma   \n"  // alpha for VLMAX
      "vmv.v.i     v30, -1                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "bgeu        %[vl], %[w], 2f               \n"  // not the last strip:
      "andi        %[vl], %[vl], -2              \n"  // whole chroma pairs
      "2:                                        \n"
      "addi        %[t], %[vl], 1                \n"
      "srli        %[t], %[t], 1                 \n"
      "vsetvli     zero, %[t], e8, m1, ta, ma    \n"
      "vle8.v      v0, (%[src_u])                \n"
      "vle8.v      v1, (%[src_v])                \n"
      "vwaddu.vv   v2, v0, v0                    \n"
      "vwmaccu.vx  v2, %[kff], v0                \n"
      "vwaddu.vv   v4, v1, v1                    \n"
      "vwmaccu.vx  v4, %[kff], v1                \n"  //
      YUVTORGB_UV_DUAL                                //
      YUVTORGB_Y_ARGB_DUAL(src_y0, dst_argb0)         //
      YUVTORGB_Y_ARGB_DUAL(src_y1, dst_argb1)         //
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_y0], %[src_y0], %[vl]   \n"
      "add         %[src_y1], %[src_y1], %[vl]   \n"
      "srli        %[t], %[vl], 1                \n"
      "add         %[src_u], %[src_u], %[t]      \n"
      "add         %[src_v], %[src_v], %[t]      \n"
      "slli        %[t], %[vl], 2                \n"
      "add         %[dst_argb0], %[dst_argb0], %[t]\n"
      "add         %[dst_argb1], %[dst_argb1], %[t]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_y0] "+r"(src_y0),         // %[src_y0]
        [src_y1] "+r"(src_y1),         // %[src_y1]
        [src_u] "+r"(src_u),           // %[src_u]
        [src_v] "+r"(src_v),           // %[src_v]
        [dst_argb0] "+r"(dst_argb0),   // %[dst_argb0]
        [dst_argb1] "+r"(dst_argb1),   // %[dst_argb1]
        [w] "+r"(w),                   // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : "memory", RVV_VL_CLOBBER RVV_DUAL_ARGB_REGS);
}
#endif  // HAS_I422TOARGB2ROW_RVV

#ifdef HAS_NV12TOARGB2ROW_RVV
void NV12ToARGB2Row_RVV(const uint8_t* src_y0,
                        const uint8_t* src_y1,
                        const uint8_t* src_uv,
                        uint8_t* dst_argb0,
                        uint8_t* dst_argb1,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width;
  size_t vl, t;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //
      "vsetvli     %[vl], zero, e8, m2, ta, ma   \n"  // alpha for VLMAX
      "vmv.v.i     v30, -1                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "bgeu        %[vl], %[w], 2f               \n"  // not the last strip:
      "andi        %[vl], %[vl], -2              \n"  // whole chroma pairs
      "2:                                        \n"
      "addi        %[t], %[vl], 1                \n"
      "andi        %[t], %[t], -2                \n"
      "vsetvli     zero, %[t], e8, m2, ta, ma    \n"
      "vle8.v      v8, (%[src_uv])               \n"
      "srli        %[t], %[t], 1                 \n"
      "vsetvli     zero, %[t], e8, m1, ta, ma    \n"
      "vnsrl.wi    v0, v8, 0                     \n"
      "vnsrl.wi    v1, v8, 8                     \n"
      "vwaddu.vv   v2, v0, v0                    \n"
      "vwmaccu.vx  v2, %[kff], v0                \n"
      "vwaddu.vv   v4, v1, v1                    \n"
      "vwmaccu.vx  v4, %[kff], v1                \n"  //
      YUVTORGB_UV_DUAL                                //
      YUVTORGB_Y_ARGB_DUAL(src_y0, dst_argb0)         //
      YUVTORGB_Y_ARGB_DUAL(src_y1, dst_argb1)         //
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_y0], %[src_y0], %[vl]   \n"
      "add         %[src_y1], %[src_y1], %[vl]   \n"
      "add         %[src_uv], %[src_uv], %[vl]   \n"
      "slli        %[t], %[vl], 2                \n"
      "add         %[dst_argb0], %[dst_argb0], %[t]\n"
      "add         %[dst_argb1], %[dst_argb1], %[t]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_y0] "+r"(src_y0),         // %[src_y0]
        [src_y1] "+r"(src_y1),         // %[src_y1]
        [src_uv] "+r"(src_uv),         // %[src_uv]
        [dst_argb0] "+r"(dst_argb0),   // %[dst_argb0]
        [dst_argb1] "+r"(dst_argb1),   // %[dst_argb1]
        [w] "+r"(w),                   // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : "memory", RVV_VL_CLOBBER RVV_DUAL_ARGB_REGS);
}
#endif  // HAS_NV12TOARGB2ROW_RVV

#ifdef HAS_NV21TOARGB2ROW_RVV
void NV21ToARGB2Row_RVV(const uint8_t* src_y0,
                        const uint8_t* src_y1,
                        const uint8_t* src_vu,
                        uint8_t* dst_argb0,
                        uint8_t* dst_argb1,
                        const struct YuvConstants* yuvconstants,
                        int width) {
  if (width <= 0) {
    return;
  }
  size_t w = (size_t)width;
  size_t vl, t;
  size_t ub, vr, ug, vg;
  size_t yg, bb, bg, br;
  size_t k0101;
  asm volatile(       //
      YUVTORGB_SETUP  //
      "vsetvli     %[vl], zero, e8, m2, ta, ma   \n"  // alpha for VLMAX
      "vmv.v.i     v30, -1                       \n"
      "1:                                        \n"
      "vsetvli     %[vl], %[w], e8, m2, ta, ma   \n"
      "bgeu        %[vl], %[w], 2f               \n"  // not the last strip:
      "andi        %[vl], %[vl], -2              \n"  // whole chroma pairs
      "2:                                        \n"
      "addi        %[t], %[vl], 1                \n"
      "andi        %[t], %[t], -2                \n"
      "vsetvli     zero, %[t], e8, m2, ta, ma    \n"
      "vle8.v      v8, (%[src_vu])               \n"
      "srli        %[t], %[t], 1                 \n"
      "vsetvli     zero, %[t], e8, m1, ta, ma    \n"
      "vnsrl.wi    v0, v8, 8                     \n"
      "vnsrl.wi    v1, v8, 0                     \n"
      "vwaddu.vv   v2, v0, v0                    \n"
      "vwmaccu.vx  v2, %[kff], v0                \n"
      "vwaddu.vv   v4, v1, v1                    \n"
      "vwmaccu.vx  v4, %[kff], v1                \n"  //
      YUVTORGB_UV_DUAL                                //
      YUVTORGB_Y_ARGB_DUAL(src_y0, dst_argb0)         //
      YUVTORGB_Y_ARGB_DUAL(src_y1, dst_argb1)         //
      "sub         %[w], %[w], %[vl]             \n"
      "add         %[src_y0], %[src_y0], %[vl]   \n"
      "add         %[src_y1], %[src_y1], %[vl]   \n"
      "add         %[src_vu], %[src_vu], %[vl]   \n"
      "slli        %[t], %[vl], 2                \n"
      "add         %[dst_argb0], %[dst_argb0], %[t]\n"
      "add         %[dst_argb1], %[dst_argb1], %[t]\n"
      "bgtz        %[w], 1b                      \n"
      : [src_y0] "+r"(src_y0),         // %[src_y0]
        [src_y1] "+r"(src_y1),         // %[src_y1]
        [src_vu] "+r"(src_vu),         // %[src_vu]
        [dst_argb0] "+r"(dst_argb0),   // %[dst_argb0]
        [dst_argb1] "+r"(dst_argb1),   // %[dst_argb1]
        [w] "+r"(w),                   // %[w]
        [vl] "=&r"(vl),                // %[vl]
        [t] "=&r"(t),                  // %[t]
        [ub] "=&r"(ub),                // %[ub]
        [vr] "=&r"(vr),                // %[vr]
        [ug] "=&r"(ug),                // %[ug]
        [vg] "=&r"(vg),                // %[vg]
        [yg] "=&r"(yg),                // %[yg]
        [bb] "=&r"(bb),                // %[bb]
        [bg] "=&r"(bg),                // %[bg]
        [br] "=&r"(br),                // %[br]
        [k0101] "=&r"(k0101)           // %[k0101]
      : [yuvconst] "r"(yuvconstants),  // %[yuvconst]
        [kff] "r"(-1L)                 // %[kff]
      : "memory", RVV_VL_CLOBBER RVV_DUAL_ARGB_REGS);
}
#endif  // HAS_NV21TOARGB2ROW_RVV

#ifdef HAS_I422TORGB242ROW_RVV
void I422ToRGB242Row_RVV(const uint8_t* src_y0,
                         const uint8_t* src_y1,
                         const uint8_t* src_u,
                         const uint8_t* src_v,
                         uint8_t* dst_rgb24_0,
                         uint8_t* dst_rgb24_1,
                         const struct YuvConstants* yuvconstants,
                         int width) {
  if (width <= 0) {
    return;
  }
#if defined(LIBYUV_USE_VLSEG)
  I422ToRGB24Row_RVV(src_y0, src_u, src_v, dst_rgb24_0, yuvconstants, width);
  I422ToRGB24Row_RVV(src_y1, src_u, src_v, dst_rgb24_1, yuvconstants, width);
#else
  SIMD_ALIGNED(uint8_t row0[RVV_MAXTWIDTH * 4]);
  SIMD_ALIGNED(uint8_t row1[RVV_MAXTWIDTH * 4]);
  while (width > 0) {
    int twidth = width > RVV_MAXTWIDTH ? RVV_MAXTWIDTH : width;
    I422ToARGB2Row_RVV(src_y0, src_y1, src_u, src_v, row0, row1, yuvconstants,
                       twidth);
    ARGBToRGB24Row_RVV(row0, dst_rgb24_0, twidth);
    ARGBToRGB24Row_RVV(row1, dst_rgb24_1, twidth);
    src_y0 += twidth;
    src_y1 += twidth;
    src_u += twidth / 2;
    src_v += twidth / 2;
    dst_rgb24_0 += twidth * 3;
    dst_rgb24_1 += twidth * 3;
    width -= twidth;
  }
#endif
}
#endif  // HAS_I422TORGB242ROW_RVV

#ifdef HAS_NV12TORGB242ROW_RVV
void NV12ToRGB242Row_RVV(const uint8_t* src_y0,
                         const uint8_t* src_y1,
                         const uint8_t* src_uv,
                         uint8_t* dst_rgb24_0,
                         uint8_t* dst_rgb24_1,
                         const struct YuvConstants* yuvconstants,
                         int width) {
  if (width <= 0) {
    return;
  }
#if defined(LIBYUV_USE_VLSEG)
  NV12ToRGB24Row_RVV(src_y0, src_uv, dst_rgb24_0, yuvconstants, width);
  NV12ToRGB24Row_RVV(src_y1, src_uv, dst_rgb24_1, yuvconstants, width);
#else
  SIMD_ALIGNED(uint8_t row0[RVV_MAXTWIDTH * 4]);
  SIMD_ALIGNED(uint8_t row1[RVV_MAXTWIDTH * 4]);
  while (width > 0) {
    int twidth = width > RVV_MAXTWIDTH ? RVV_MAXTWIDTH : width;
    NV12ToARGB2Row_RVV(src_y0, src_y1, src_uv, row0, row1, yuvconstants,
                       twidth);
    ARGBToRGB24Row_RVV(row0, dst_rgb24_0, twidth);
    ARGBToRGB24Row_RVV(row1, dst_rgb24_1, twidth);
    src_y0 += twidth;
    src_y1 += twidth;
    src_uv += twidth;
    dst_rgb24_0 += twidth * 3;
    dst_rgb24_1 += twidth * 3;
    width -= twidth;
  }
#endif
}
#endif  // HAS_NV12TORGB242ROW_RVV

#ifdef HAS_NV21TORGB242ROW_RVV
void NV21ToRGB242Row_RVV(const uint8_t* src_y0,
                         const uint8_t* src_y1,
                         const uint8_t* src_vu,
                         uint8_t* dst_rgb24_0,
                         uint8_t* dst_rgb24_1,
                         const struct YuvConstants* yuvconstants,
                         int width) {
  if (width <= 0) {
    return;
  }
#if defined(LIBYUV_USE_VLSEG)
  NV21ToRGB24Row_RVV(src_y0, src_vu, dst_rgb24_0, yuvconstants, width);
  NV21ToRGB24Row_RVV(src_y1, src_vu, dst_rgb24_1, yuvconstants, width);
#else
  SIMD_ALIGNED(uint8_t row0[RVV_MAXTWIDTH * 4]);
  SIMD_ALIGNED(uint8_t row1[RVV_MAXTWIDTH * 4]);
  while (width > 0) {
    int twidth = width > RVV_MAXTWIDTH ? RVV_MAXTWIDTH : width;
    NV21ToARGB2Row_RVV(src_y0, src_y1, src_vu, row0, row1, yuvconstants,
                       twidth);
    ARGBToRGB24Row_RVV(row0, dst_rgb24_0, twidth);
    ARGBToRGB24Row_RVV(row1, dst_rgb24_1, twidth);
    src_y0 += twidth;
    src_y1 += twidth;
    src_vu += twidth;
    dst_rgb24_0 += twidth * 3;
    dst_rgb24_1 += twidth * 3;
    width -= twidth;
  }
#endif
}
#endif  // HAS_NV21TORGB242ROW_RVV

#ifdef __cplusplus
}  // extern "C"
}  // namespace libyuv
#endif

#endif  // !defined(LIBYUV_DISABLE_RVV) && defined(__riscv_vector)
