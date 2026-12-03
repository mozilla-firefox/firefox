/*
 *  Copyright (c) 2026 The WebM project authors. All Rights Reserved.
 *
 *  Use of this source code is governed by a BSD-style license
 *  that can be found in the LICENSE file in the root of the source
 *  tree. An additional intellectual property rights grant can be found
 *  in the file PATENTS.  All contributing project authors may
 *  be found in the AUTHORS file in the root of the source tree.
 */

#include <cstring>
#include <memory>

#include "gtest/gtest.h"

#include "./vpx_config.h"
#include "vp9/encoder/vp9_lookahead.h"
#include "vpx/vpx_image.h"
#include "vpx_ports/mem.h"
#include "vpx_scale/yv12config.h"

namespace {

using ImagePtr = std::unique_ptr<vpx_image_t, decltype(&vpx_img_free)>;
using LookaheadPtr =
    std::unique_ptr<struct lookahead_ctx, decltype(&vp9_lookahead_destroy)>;

void PopulateYv12FromImage(const vpx_image_t *img, YV12_BUFFER_CONFIG *yv12) {
  memset(yv12, 0, sizeof(*yv12));
  yv12->y_buffer = img->planes[VPX_PLANE_Y];
  yv12->u_buffer = img->planes[VPX_PLANE_U];
  yv12->v_buffer = img->planes[VPX_PLANE_V];
  yv12->y_crop_width = img->d_w;
  yv12->y_crop_height = img->d_h;
  yv12->y_width = img->w;
  yv12->y_height = img->h;
  yv12->uv_width = (yv12->y_width + img->x_chroma_shift) >> img->x_chroma_shift;
  yv12->uv_height =
      (yv12->y_height + img->y_chroma_shift) >> img->y_chroma_shift;
  yv12->uv_crop_width =
      (yv12->y_crop_width + img->x_chroma_shift) >> img->x_chroma_shift;
  yv12->uv_crop_height =
      (yv12->y_crop_height + img->y_chroma_shift) >> img->y_chroma_shift;
  yv12->y_stride = img->stride[VPX_PLANE_Y];
  yv12->uv_stride = img->stride[VPX_PLANE_U];
  yv12->subsampling_x = img->x_chroma_shift;
  yv12->subsampling_y = img->y_chroma_shift;
#if CONFIG_VP9_HIGHBITDEPTH
  if (img->fmt & VPX_IMG_FMT_HIGHBITDEPTH) {
    yv12->y_buffer = CONVERT_TO_BYTEPTR(yv12->y_buffer);
    yv12->u_buffer = CONVERT_TO_BYTEPTR(yv12->u_buffer);
    yv12->v_buffer = CONVERT_TO_BYTEPTR(yv12->v_buffer);
    yv12->y_stride >>= 1;
    yv12->uv_stride >>= 1;
    yv12->flags = YV12_FLAG_HIGHBITDEPTH;
  }
#endif
}

void FillImage(vpx_image_t *img, uint8_t y_val, uint8_t u_val, uint8_t v_val) {
  const int use_highbd = (img->fmt & VPX_IMG_FMT_HIGHBITDEPTH) != 0;
  const unsigned int uv_h =
      (img->d_h + img->y_chroma_shift) >> img->y_chroma_shift;
  const unsigned int uv_w =
      (img->d_w + img->x_chroma_shift) >> img->x_chroma_shift;
  const size_t pixel_bytes = use_highbd ? 2 : 1;
  for (unsigned int y = 0; y < img->d_h; ++y) {
    memset(img->planes[VPX_PLANE_Y] + y * img->stride[VPX_PLANE_Y], y_val,
           img->d_w * pixel_bytes);
  }
  for (unsigned int y = 0; y < uv_h; ++y) {
    memset(img->planes[VPX_PLANE_U] + y * img->stride[VPX_PLANE_U], u_val,
           uv_w * pixel_bytes);
    memset(img->planes[VPX_PLANE_V] + y * img->stride[VPX_PLANE_V], v_val,
           uv_w * pixel_bytes);
  }
}

void ExpectAlignedEntry(const struct lookahead_entry *entry,
                        const vpx_image_t *img) {
  const unsigned int uv_w =
      (img->d_w + img->x_chroma_shift) >> img->x_chroma_shift;
  const unsigned int uv_h =
      (img->d_h + img->y_chroma_shift) >> img->y_chroma_shift;
  const int expected_aligned_w =
      ALIGN_POWER_OF_TWO(static_cast<int>(img->d_w), 3);
  const int expected_aligned_h =
      ALIGN_POWER_OF_TWO(static_cast<int>(img->d_h), 3);
  const int expected_y_stride =
      ALIGN_POWER_OF_TWO(expected_aligned_w + 2 * entry->img.border, 5);
  EXPECT_EQ(entry->img.y_crop_width, static_cast<int>(img->d_w));
  EXPECT_EQ(entry->img.y_crop_height, static_cast<int>(img->d_h));
  EXPECT_EQ(entry->img.uv_crop_width, static_cast<int>(uv_w));
  EXPECT_EQ(entry->img.uv_crop_height, static_cast<int>(uv_h));
  EXPECT_EQ(entry->img.y_width, expected_aligned_w);
  EXPECT_EQ(entry->img.y_height, expected_aligned_h);
  EXPECT_EQ(entry->img.uv_width, expected_aligned_w >> img->x_chroma_shift);
  EXPECT_EQ(entry->img.uv_height, expected_aligned_h >> img->y_chroma_shift);
  EXPECT_EQ(entry->img.y_stride, expected_y_stride);
  EXPECT_EQ(entry->img.uv_stride, expected_y_stride >> img->x_chroma_shift);
}

void VerifyLookaheadDownwardResizeAlignment(vpx_img_fmt_t fmt,
                                            unsigned int init_w,
                                            unsigned int init_h,
                                            unsigned int shrunk_w,
                                            unsigned int shrunk_h) {
  ImagePtr img(vpx_img_alloc(nullptr, fmt, shrunk_w, shrunk_h, 1),
               vpx_img_free);
  ASSERT_NE(img, nullptr);
  FillImage(img.get(), 0x42, 0x24, 0x18);

  const int use_highbd = (fmt & VPX_IMG_FMT_HIGHBITDEPTH) != 0;
  YV12_BUFFER_CONFIG src;
  PopulateYv12FromImage(img.get(), &src);

  LookaheadPtr ctx(vp9_lookahead_init(init_w, init_h, img->x_chroma_shift,
                                      img->y_chroma_shift,
#if CONFIG_VP9_HIGHBITDEPTH
                                      use_highbd,
#endif
                                      /*depth=*/1),
                   vp9_lookahead_destroy);
  ASSERT_NE(ctx, nullptr);

  // Push and pop across every ring-buffer slot so all slots shrink and the
  // next push wraps back to a shrunk slot.
  for (int i = 0; i < ctx->max_sz; ++i) {
    ASSERT_EQ(vp9_lookahead_push(ctx.get(), &src, i, i + 1, use_highbd, 0), 0);
    struct lookahead_entry *entry = vp9_lookahead_pop(ctx.get(), /*drain=*/1);
    ASSERT_NE(entry, nullptr);
    ExpectAlignedEntry(entry, img.get());
  }

  // Verify subsequent upward resize on a shrunk slot reallocates cleanly.
  const unsigned int grown_w = shrunk_w + 33;
  const unsigned int grown_h = shrunk_h + 19;
  ImagePtr grown_img(vpx_img_alloc(nullptr, fmt, grown_w, grown_h, 1),
                     vpx_img_free);
  ASSERT_NE(grown_img, nullptr);
  FillImage(grown_img.get(), 0x33, 0x55, 0x66);
  YV12_BUFFER_CONFIG grown_src;
  PopulateYv12FromImage(grown_img.get(), &grown_src);
  ASSERT_EQ(vp9_lookahead_push(ctx.get(), &grown_src, ctx->max_sz,
                               ctx->max_sz + 1, use_highbd, 0),
            0);
  struct lookahead_entry *grown_entry =
      vp9_lookahead_pop(ctx.get(), /*drain=*/1);
  ASSERT_NE(grown_entry, nullptr);
  ExpectAlignedEntry(grown_entry, grown_img.get());
}

TEST(VP9LookaheadTest, DownwardResizePreservesAlignment) {
  const vpx_img_fmt_t fmts[] = {
    VPX_IMG_FMT_I420,   VPX_IMG_FMT_I422,
    VPX_IMG_FMT_I440,   VPX_IMG_FMT_I444,
#if CONFIG_VP9_HIGHBITDEPTH
    VPX_IMG_FMT_I42016, VPX_IMG_FMT_I42216,
    VPX_IMG_FMT_I44016, VPX_IMG_FMT_I44416,
#endif
  };
  for (vpx_img_fmt_t fmt : fmts) {
    SCOPED_TRACE(fmt);
    ASSERT_NO_FATAL_FAILURE(
        VerifyLookaheadDownwardResizeAlignment(fmt, 640, 480, 317, 235));
    ASSERT_NO_FATAL_FAILURE(
        VerifyLookaheadDownwardResizeAlignment(fmt, 1619, 1078, 1445, 1078));
    ASSERT_NO_FATAL_FAILURE(
        VerifyLookaheadDownwardResizeAlignment(fmt, 640, 480, 1, 1));
  }
}

}  // namespace
