/*
 *  Copyright (c) 2016 The WebM project authors. All Rights Reserved.
 *
 *  Use of this source code is governed by a BSD-style license
 *  that can be found in the LICENSE file in the root of the source
 *  tree. An additional intellectual property rights grant can be found
 *  in the file PATENTS.  All contributing project authors may
 *  be found in the AUTHORS file in the root of the source tree.
 */

#include <array>
#include <cmath>
#include <cassert>
#include <climits>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <initializer_list>
#include <memory>
#include <vector>

#include "gtest/gtest.h"
#include "test/acm_random.h"
#include "test/video_source.h"
#include "test/y4m_video_source.h"
#include "test/yuv_video_source.h"

#include "./vpx_config.h"
#include "vpx/vp8cx.h"
#include "vpx/vpx_codec.h"
#include "vpx/vpx_encoder.h"
#include "vpx/vpx_image.h"
#include "vpx_mem/vpx_mem.h"
#include "test/util.h"

#if CONFIG_VP9_ENCODER
#include "vp9/encoder/vp9_encoder.h"
#include "vp9/encoder/vp9_firstpass_stats.h"
#endif
#if CONFIG_VP9_DECODER
#include "vpx/vp8dx.h"
#include "vpx/vpx_decoder.h"
#endif

namespace {

vpx_codec_iface_t *kCodecIfaces[] = {
#if CONFIG_VP8_ENCODER
  &vpx_codec_vp8_cx_algo,
#endif
#if CONFIG_VP9_ENCODER
  &vpx_codec_vp9_cx_algo,
#endif
};

bool IsVP9(vpx_codec_iface_t *iface) {
  static const char kVP9Name[] = "WebM Project VP9";
  return strncmp(kVP9Name, vpx_codec_iface_name(iface), sizeof(kVP9Name) - 1) ==
         0;
}

void *Memset16(void *dest, int val, size_t length) {
  uint16_t *dest16 = reinterpret_cast<uint16_t *>(dest);
  for (size_t i = 0; i < length; i++) {
    *dest16++ = val;
  }
  return dest;
}

vpx_image_t *CreateImage(vpx_bit_depth_t bit_depth, vpx_img_fmt_t fmt,
                         unsigned int width, unsigned int height,
                         libvpx_test::ACMRandom *rng = nullptr) {
  assert(fmt != VPX_IMG_FMT_NV12);
  if (bit_depth > VPX_BITS_8) {
    fmt = static_cast<vpx_img_fmt_t>(fmt | VPX_IMG_FMT_HIGHBITDEPTH);
  }
  vpx_image_t *image = vpx_img_alloc(nullptr, fmt, width, height, 1);
  if (!image) return image;

  auto get_val = [bit_depth, &rng]() {
    if (rng != nullptr) {
      switch (bit_depth) {
        case VPX_BITS_8: return static_cast<int>(rng->Rand8());
        case VPX_BITS_10: return static_cast<int>(rng->Rand10());
        case VPX_BITS_12: return static_cast<int>(rng->Rand12());
      }
    }
    return 1 << (bit_depth - 1);
  };
  const int val_y = get_val();
  const int val_u = get_val();
  const int val_v = get_val();
  const unsigned int uv_h =
      (image->d_h + image->y_chroma_shift) >> image->y_chroma_shift;
  const unsigned int uv_w =
      (image->d_w + image->x_chroma_shift) >> image->x_chroma_shift;
  if (bit_depth > VPX_BITS_8) {
    for (unsigned int i = 0; i < image->d_h; ++i) {
      Memset16(image->planes[0] + i * image->stride[0], val_y, image->d_w);
    }
    for (unsigned int i = 0; i < uv_h; ++i) {
      Memset16(image->planes[1] + i * image->stride[1], val_u, uv_w);
      Memset16(image->planes[2] + i * image->stride[2], val_v, uv_w);
    }
  } else {
    for (unsigned int i = 0; i < image->d_h; ++i) {
      memset(image->planes[0] + i * image->stride[0], val_y, image->d_w);
    }
    for (unsigned int i = 0; i < uv_h; ++i) {
      memset(image->planes[1] + i * image->stride[1], val_u, uv_w);
      memset(image->planes[2] + i * image->stride[2], val_v, uv_w);
    }
  }

  return image;
}

void InitCodec(vpx_codec_iface_t &iface, int width, int height,
               vpx_codec_ctx_t *enc, vpx_codec_enc_cfg_t *cfg) {
  cfg->g_w = width;
  cfg->g_h = height;
  cfg->g_lag_in_frames = 0;
  cfg->g_pass = VPX_RC_ONE_PASS;
  ASSERT_EQ(vpx_codec_enc_init(enc, &iface, cfg, 0), VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_control_(enc, VP8E_SET_CPUUSED, 2), VPX_CODEC_OK);
}

// Encodes 1 frame of size |cfg.g_w| x |cfg.g_h| setting |enc|'s configuration
// to |cfg|.
void EncodeWithConfig(const vpx_codec_enc_cfg_t &cfg, vpx_codec_ctx_t *enc) {
  libvpx_test::DummyVideoSource video;
  video.SetSize(cfg.g_w, cfg.g_h);
  video.Begin();
  EXPECT_EQ(vpx_codec_enc_config_set(enc, &cfg), VPX_CODEC_OK)
      << vpx_codec_error_detail(enc);

  EXPECT_EQ(vpx_codec_encode(enc, video.img(), video.pts(), video.duration(),
                             /*flags=*/0, VPX_DL_GOOD_QUALITY),
            VPX_CODEC_OK)
      << vpx_codec_error_detail(enc);
}

TEST(EncodeAPI, InvalidParams) {
  uint8_t buf[1] = { 0 };
  vpx_image_t img;
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  EXPECT_EQ(&img, vpx_img_wrap(&img, VPX_IMG_FMT_I420, 1, 1, 1, buf));

  EXPECT_EQ(VPX_CODEC_INVALID_PARAM,
            vpx_codec_enc_init(nullptr, nullptr, nullptr, 0));
  EXPECT_EQ(VPX_CODEC_INVALID_PARAM,
            vpx_codec_enc_init(&enc, nullptr, nullptr, 0));
  EXPECT_EQ(VPX_CODEC_INVALID_PARAM,
            vpx_codec_encode(nullptr, nullptr, 0, 0, 0, 0));
  EXPECT_EQ(VPX_CODEC_INVALID_PARAM,
            vpx_codec_encode(nullptr, &img, 0, 0, 0, 0));
  EXPECT_EQ(VPX_CODEC_INVALID_PARAM, vpx_codec_destroy(nullptr));
  EXPECT_EQ(VPX_CODEC_INVALID_PARAM,
            vpx_codec_enc_config_default(nullptr, nullptr, 0));
  EXPECT_EQ(VPX_CODEC_INVALID_PARAM,
            vpx_codec_enc_config_default(nullptr, &cfg, 0));
  EXPECT_NE(vpx_codec_error(nullptr), nullptr);

  for (const auto *iface : kCodecIfaces) {
    SCOPED_TRACE(vpx_codec_iface_name(iface));
    EXPECT_EQ(VPX_CODEC_INVALID_PARAM,
              vpx_codec_enc_init(nullptr, iface, nullptr, 0));
    EXPECT_EQ(VPX_CODEC_INVALID_PARAM,
              vpx_codec_enc_init(&enc, iface, nullptr, 0));
    EXPECT_EQ(VPX_CODEC_INVALID_PARAM,
              vpx_codec_enc_config_default(iface, &cfg, 1));

    EXPECT_EQ(VPX_CODEC_OK, vpx_codec_enc_config_default(iface, &cfg, 0));
    EXPECT_EQ(VPX_CODEC_OK, vpx_codec_enc_init(&enc, iface, &cfg, 0));
    EXPECT_EQ(VPX_CODEC_OK, vpx_codec_encode(&enc, nullptr, 0, 0, 0, 0));

    EXPECT_EQ(VPX_CODEC_OK, vpx_codec_destroy(&enc));
  }
}

TEST(EncodeAPI, InvalidUVStrides) {
  static const std::vector<vpx_img_fmt_t> kVp8ImageFormats = {
    VPX_IMG_FMT_YV12, VPX_IMG_FMT_I420, VPX_IMG_FMT_NV12
  };
  static const std::vector<vpx_img_fmt_t> kVp9ImageFormats = {
    VPX_IMG_FMT_YV12,   VPX_IMG_FMT_I420,   VPX_IMG_FMT_I422,
    VPX_IMG_FMT_I444,   VPX_IMG_FMT_I440,   VPX_IMG_FMT_NV12,
    VPX_IMG_FMT_I42016, VPX_IMG_FMT_I42216, VPX_IMG_FMT_I44416,
    VPX_IMG_FMT_I44016
  };
  struct UVStride {
    int u_stride;
    int v_stride;
  };
  constexpr int kWidth = 64;
  constexpr int kHeight = 64;
  static constexpr std::array<UVStride, 4> kUVStrides = {
    UVStride{ kWidth, kWidth - 1 }, UVStride{ kWidth, kWidth + 1 },
    UVStride{ kWidth - 1, kWidth }, UVStride{ kWidth + 1, kWidth }
  };
  vpx_image_t img;
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;
  // Allocate a buffer large enough for a non-subsampled, high bitdepth image.
  auto buf = std::make_unique<uint8_t[]>(kWidth * kHeight * 3 * 2);

  for (const auto *iface : kCodecIfaces) {
    SCOPED_TRACE(vpx_codec_iface_name(iface));
    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, /*usage=*/0),
              VPX_CODEC_OK);

    for (const auto img_fmt :
         IsVP9(iface) ? kVp9ImageFormats : kVp8ImageFormats) {
      const bool high_bit_depth =
          (img_fmt & VPX_IMG_FMT_HIGHBITDEPTH) == VPX_IMG_FMT_HIGHBITDEPTH;
      if (high_bit_depth &&
          !(vpx_codec_get_caps(iface) & VPX_CODEC_CAP_HIGHBITDEPTH)) {
        break;
      }
      ASSERT_EQ(vpx_img_wrap(&img, img_fmt, kWidth, kHeight, /*stride_align=*/1,
                             buf.get()),
                &img)
          << "Unable to wrap vpx_image for format: " << img_fmt;
      const bool is_420 = img.x_chroma_shift == 1 && img.y_chroma_shift == 1;
      // In profiles 0 and 2, only 4:2:0 format is allowed. In profiles 1 and 3,
      // all other subsampling formats are allowed. In profiles 0 and 1, only
      // bit depth 8 is allowed. In profiles 2 and 3, only bit depths 10 and 12
      // are allowed.
      cfg.g_profile = 2 * high_bit_depth + !is_420;
      cfg.g_w = kWidth;
      cfg.g_h = kHeight;
      cfg.g_bit_depth = high_bit_depth ? VPX_BITS_10 : VPX_BITS_8;
      ASSERT_EQ(
          vpx_codec_enc_init(&enc, iface, &cfg,
                             high_bit_depth ? VPX_CODEC_USE_HIGHBITDEPTH : 0),
          VPX_CODEC_OK)
          << " high_bit_depth: " << high_bit_depth;

      for (const auto uv_stride : kUVStrides) {
        const UVStride orig = { img.stride[VPX_PLANE_U],
                                img.stride[VPX_PLANE_V] };
        img.stride[VPX_PLANE_U] = uv_stride.u_stride;
        img.stride[VPX_PLANE_V] = uv_stride.v_stride;
        EXPECT_EQ(vpx_codec_encode(&enc, &img, /*pts=*/0, /*duration=*/1,
                                   /*flags=*/0, VPX_DL_REALTIME),
                  VPX_CODEC_INVALID_PARAM)
            << "Error: " << vpx_codec_error_detail(&enc)
            << ", format: " << img_fmt << ", U stride: " << uv_stride.u_stride
            << ", V stride: " << uv_stride.v_stride;

        // Ensure the encoder can recover when given valid strides.
        img.stride[VPX_PLANE_U] = orig.u_stride;
        img.stride[VPX_PLANE_V] = orig.v_stride;
        EXPECT_EQ(vpx_codec_encode(&enc, &img, /*pts=*/0, /*duration=*/1,
                                   /*flags=*/0, VPX_DL_REALTIME),
                  VPX_CODEC_OK)
            << "Error: " << vpx_codec_error_detail(&enc)
            << ", format: " << img_fmt << ", U stride: " << orig.u_stride
            << ", V stride: " << orig.v_stride;
      }

      EXPECT_EQ(
          vpx_codec_encode(&enc, /*img=*/nullptr, /*pts=*/0, /*duration=*/0,
                           /*flags=*/0, VPX_DL_REALTIME),
          VPX_CODEC_OK);
      EXPECT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
    }
  }
}

#if CONFIG_VP9_ENCODER
// Encodes one 64x64 I420 frame. With high_bit_depth the image is I42016
// (10-bit, profile 2) and the encoder is initialized with
// VPX_CODEC_USE_HIGHBITDEPTH. With flip the image is flipped with
// vpx_img_flip() before being passed to the encoder.
static void EncodeImageVp9(bool high_bit_depth, bool flip) {
  constexpr int kWidth = 64;
  constexpr int kHeight = 64;

  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(vpx_codec_vp9_cx(), &cfg, /*usage=*/0),
            VPX_CODEC_OK);
  cfg.g_profile = high_bit_depth ? 2 : 0;
  cfg.g_w = kWidth;
  cfg.g_h = kHeight;
  cfg.g_lag_in_frames = 0;
  if (high_bit_depth) cfg.g_bit_depth = VPX_BITS_10;
  ASSERT_EQ(vpx_codec_enc_init(&enc, vpx_codec_vp9_cx(), &cfg,
                               high_bit_depth ? VPX_CODEC_USE_HIGHBITDEPTH : 0),
            VPX_CODEC_OK);

  vpx_image_t *const img = vpx_img_alloc(
      nullptr, high_bit_depth ? VPX_IMG_FMT_I42016 : VPX_IMG_FMT_I420, kWidth,
      kHeight, 32);
  ASSERT_NE(img, nullptr);
  for (int plane = 0; plane < 3; ++plane) {
    const int w = plane ? kWidth >> 1 : kWidth;
    const int h = plane ? kHeight >> 1 : kHeight;
    uint8_t *row = img->planes[plane];
    for (int y = 0; y < h; ++y) {
      for (int x = 0; x < w; ++x) {
        if (high_bit_depth) {
          reinterpret_cast<uint16_t *>(row)[x] =
              static_cast<uint16_t>((x * 7 + y * 13) & 1023);
        } else {
          row[x] = static_cast<uint8_t>((x * 7 + y * 13) & 255);
        }
      }
      row += img->stride[plane];
    }
  }
  if (flip) vpx_img_flip(img);

  ASSERT_EQ(vpx_codec_encode(&enc, img, /*pts=*/0, /*duration=*/1, /*flags=*/0,
                             VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_codec_iter_t iter = nullptr;
  while (vpx_codec_get_cx_data(&enc, &iter) != nullptr) {
  }

  vpx_img_free(img);
  EXPECT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

#if CONFIG_VP9_HIGHBITDEPTH
// vpx_img_flip() negates the image strides. The high bit-depth input
// validation used an unsigned stride, so with a flipped image the source
// pointer stepped far out of the allocation on the first row. Encoding a
// flipped image must succeed.
TEST(EncodeAPI, HighBitDepthFlippedImageVp9) {
  EncodeImageVp9(/*high_bit_depth=*/true, /*flip=*/true);
}

// Non-flipped high bit-depth images must keep working.
TEST(EncodeAPI, HighBitDepthImageVp9) {
  EncodeImageVp9(/*high_bit_depth=*/true, /*flip=*/false);
}
#endif  // CONFIG_VP9_HIGHBITDEPTH

// Flipped 8-bit images must keep working.
TEST(EncodeAPI, FlippedImageVp9) {
  EncodeImageVp9(/*high_bit_depth=*/false, /*flip=*/true);
}
#endif  // CONFIG_VP9_ENCODER

TEST(EncodeAPI, InvalidImageFormats) {
  EXPECT_EQ(vpx_img_alloc(/*img=*/nullptr, VPX_IMG_FMT_NONE, /*d_w=*/32,
                          /*d_h=*/32, /*align=*/1),
            nullptr);
  EXPECT_EQ(vpx_img_alloc(/*img=*/nullptr,
                          static_cast<vpx_img_fmt_t>(VPX_IMG_FMT_NONE - 1),
                          /*d_w=*/32, /*d_h=*/32, /*align=*/1),
            nullptr);
  EXPECT_EQ(vpx_img_alloc(/*img=*/nullptr,
                          static_cast<vpx_img_fmt_t>(VPX_IMG_FMT_NV12 + 1),
                          /*d_w=*/32, /*d_h=*/32, /*align=*/1),
            nullptr);
  EXPECT_EQ(vpx_img_alloc(/*img=*/nullptr,
                          static_cast<vpx_img_fmt_t>(VPX_IMG_FMT_I44016 + 1),
                          /*d_w=*/32, /*d_h=*/32, /*align=*/1),
            nullptr);
}

TEST(EncodeAPI, HighBitDepthCapability) {
// VP8 should not claim VP9 HBD as a capability.
#if CONFIG_VP8_ENCODER
  const vpx_codec_caps_t vp8_caps = vpx_codec_get_caps(&vpx_codec_vp8_cx_algo);
  EXPECT_EQ(vp8_caps & VPX_CODEC_CAP_HIGHBITDEPTH, 0);
#endif

#if CONFIG_VP9_ENCODER
  const vpx_codec_caps_t vp9_caps = vpx_codec_get_caps(&vpx_codec_vp9_cx_algo);
#if CONFIG_VP9_HIGHBITDEPTH
  EXPECT_EQ(vp9_caps & VPX_CODEC_CAP_HIGHBITDEPTH, VPX_CODEC_CAP_HIGHBITDEPTH);
#else
  EXPECT_EQ(vp9_caps & VPX_CODEC_CAP_HIGHBITDEPTH, 0);
#endif
#endif
}

#if CONFIG_VP8_ENCODER || CONFIG_VP9_ENCODER
TEST(EncodeAPI, ImageSizeSettingNV12) {
  const unsigned int width = 711;
  const unsigned int height = 32;
  vpx_image_t img;
  ASSERT_EQ(vpx_img_wrap(&img, VPX_IMG_FMT_NV12, width, height,
                         /*stride_align=*/1, reinterpret_cast<uint8_t *>(1)),
            &img);
  const size_t y_size = static_cast<size_t>(img.stride[VPX_PLANE_Y]) * height;
  const size_t uv_size =
      static_cast<size_t>(img.stride[VPX_PLANE_U]) * ((height + 1) / 2);
  auto img_buf = std::make_unique<uint8_t[]>(y_size + uv_size);
  memset(img_buf.get(), 128, y_size + uv_size);
  ASSERT_EQ(vpx_img_wrap(&img, VPX_IMG_FMT_NV12, width, height,
                         /*stride_align=*/1, img_buf.get()),
            &img);

  for (const auto *iface : kCodecIfaces) {
    SCOPED_TRACE(vpx_codec_iface_name(iface));
    vpx_codec_enc_cfg_t cfg;
    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, /*usage=*/0),
              VPX_CODEC_OK);
    cfg.g_w = width;
    cfg.g_h = height;
    cfg.g_lag_in_frames = 0;

    vpx_codec_ctx_t enc;
    ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
    EXPECT_EQ(vpx_codec_encode(&enc, &img, 0, 1, 0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    EXPECT_EQ(vpx_codec_encode(&enc, nullptr, -1, 0, 0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    EXPECT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
  }
}
#endif  // CONFIG_VP8_ENCODER || CONFIG_VP9_ENCODER

#if CONFIG_VP8_ENCODER
TEST(EncodeAPI, ImageSizeSetting) {
  const int width = 711;
  const int height = 360;
  const int uv_width = (width + 1) / 2;
  const int uv_height = (height + 1) / 2;
  vpx_image_t img;
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;
  uint8_t *img_buf = reinterpret_cast<uint8_t *>(
      calloc(width * height + 2 * uv_width * uv_height, sizeof(*img_buf)));
  vpx_codec_enc_config_default(vpx_codec_vp8_cx(), &cfg, 0);

  cfg.g_w = width;
  cfg.g_h = height;

  vpx_img_wrap(&img, VPX_IMG_FMT_I420, width, height, 1, img_buf);

  vpx_codec_enc_init(&enc, vpx_codec_vp8_cx(), &cfg, 0);

  EXPECT_EQ(VPX_CODEC_OK, vpx_codec_encode(&enc, &img, 0, 1, 0, 0));

  free(img_buf);

  vpx_codec_destroy(&enc);
}

// Verifies the fix for a float-cast-overflow in vp8_change_config().
//
// Causes cpi->framerate to become the largest possible value (10,000,000) in
// VP8 by setting cfg.g_timebase to 1/10000000 and passing a duration of 1 to
// vpx_codec_encode().
TEST(EncodeAPI, HugeFramerateVp8) {
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = 271;
  cfg.g_h = 1080;
  cfg.g_timebase.num = 1;
  // Largest value (VP8's TICKS_PER_SEC) such that frame duration is nonzero (1
  // tick).
  cfg.g_timebase.den = 10000000;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_lag_in_frames = 0;
  cfg.rc_end_usage = VPX_CBR;

  vpx_codec_ctx_t enc;
  // Before we encode the first frame, cpi->framerate is set to a guess (the
  // reciprocal of cfg.g_timebase). If this guess doesn't seem reasonable
  // (> 180), cpi->framerate is set to 30.
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, -12), VPX_CODEC_OK);

  vpx_image_t *const image =
      vpx_img_alloc(nullptr, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h, 1);
  ASSERT_NE(image, nullptr);

  for (unsigned int i = 0; i < image->d_h; ++i) {
    memset(image->planes[0] + i * image->stride[0], 128, image->d_w);
  }
  const unsigned int uv_h = (image->d_h + 1) / 2;
  const unsigned int uv_w = (image->d_w + 1) / 2;
  for (unsigned int i = 0; i < uv_h; ++i) {
    memset(image->planes[1] + i * image->stride[1], 128, uv_w);
    memset(image->planes[2] + i * image->stride[2], 128, uv_w);
  }

  // Encode a frame.
  // Up to this point cpi->framerate is 30. Now pass a duration of only 1. This
  // causes cpi->framerate to become 10,000,000.
  ASSERT_EQ(vpx_codec_encode(&enc, image, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  // Change to the same config. Since cpi->framerate is now huge, when it is
  // used to calculate raw_target_rate (bit rate of uncompressed frames), the
  // result is likely to overflow an unsigned int.
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// A test that reproduces https://crbug.com/webm/1831.
TEST(EncodeAPI, RandomPixelsVp8) {
  // Initialize libvpx encoder
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.rc_target_bitrate = 2000;
  cfg.g_w = 1280;
  cfg.g_h = 720;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  // Generate random frame data and encode
  libvpx_test::RandomVideoSource video;
  video.SetSize(cfg.g_w, cfg.g_h);
  video.SetImageFormat(VPX_IMG_FMT_I420);
  video.Begin();
  ASSERT_EQ(vpx_codec_encode(&enc, video.img(), video.pts(), video.duration(),
                             /*flags=*/0, VPX_DL_BEST_QUALITY),
            VPX_CODEC_OK);

  // Destroy libvpx encoder
  vpx_codec_destroy(&enc);
}

// Large static_threshold: issue: 505902433.
TEST(EncodeAPI, LargeStaticThresholdVp8) {
  // Initialize libvpx encoder
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.rc_target_bitrate = 2000;
  cfg.g_w = 1280;
  cfg.g_h = 720;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, -8), VPX_CODEC_OK);

  // 131071 = 1024 << 7 - 1: max value for static_threshold.
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_STATIC_THRESHOLD, 131072),
            VPX_CODEC_INVALID_PARAM);

  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_STATIC_THRESHOLD, 131071),
            VPX_CODEC_OK);

  // Generate random frame data and encode
  libvpx_test::RandomVideoSource video;
  video.SetSize(cfg.g_w, cfg.g_h);
  video.SetImageFormat(VPX_IMG_FMT_I420);
  video.Begin();
  ASSERT_EQ(vpx_codec_encode(&enc, video.img(), video.pts(), video.duration(),
                             /*flags=*/0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  // Destroy libvpx encoder
  vpx_codec_destroy(&enc);
}

TEST(EncodeAPI, ChangeToL1T3AndSetBitrateVp8) {
  // Initialize libvpx encoder
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_threads = 1;
  cfg.g_profile = 0;
  cfg.g_w = 1;
  cfg.g_h = 64;
  cfg.g_bit_depth = VPX_BITS_8;
  cfg.g_input_bit_depth = 8;
  cfg.g_timebase.num = 1;
  cfg.g_timebase.den = 1000000;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_lag_in_frames = 0;
  cfg.rc_dropframe_thresh = 0;  // Don't drop frames
  cfg.rc_resize_allowed = 0;
  cfg.rc_end_usage = VPX_VBR;
  cfg.rc_target_bitrate = 10;
  cfg.rc_min_quantizer = 2;
  cfg.rc_max_quantizer = 58;
  cfg.kf_mode = VPX_KF_AUTO;
  cfg.kf_min_dist = 0;
  cfg.kf_max_dist = 10000;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, -6), VPX_CODEC_OK);

  // Generate random frame data and encode
  uint8_t img[128];  // 1x64 with UV width == 1.
  libvpx_test::ACMRandom rng;
  for (size_t i = 0; i < sizeof(img); ++i) {
    img[i] = rng.Rand8();
  }
  vpx_image_t img_wrapper;
  ASSERT_EQ(
      vpx_img_wrap(&img_wrapper, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h, 1, img),
      &img_wrapper);
  vpx_enc_frame_flags_t flags = VPX_EFLAG_FORCE_KF;
  ASSERT_EQ(
      vpx_codec_encode(&enc, &img_wrapper, 0, 500000, flags, VPX_DL_REALTIME),
      VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_encode(&enc, nullptr, -1, 0, 0, 0), VPX_CODEC_OK);

  cfg.rc_target_bitrate = 4294967;
  // Set the scalability mode to L1T3.
  cfg.ts_number_layers = 3;
  cfg.ts_periodicity = 4;
  cfg.ts_layer_id[0] = 0;
  cfg.ts_layer_id[1] = 2;
  cfg.ts_layer_id[2] = 1;
  cfg.ts_layer_id[3] = 2;
  cfg.ts_rate_decimator[0] = 4;
  cfg.ts_rate_decimator[1] = 2;
  cfg.ts_rate_decimator[2] = 1;
  // Bitrate allocation L0: 50% L1: 20% L2: 30%
  cfg.layer_target_bitrate[0] = cfg.ts_target_bitrate[0] =
      50 * cfg.rc_target_bitrate / 100;
  cfg.layer_target_bitrate[1] = cfg.ts_target_bitrate[1] =
      70 * cfg.rc_target_bitrate / 100;
  cfg.layer_target_bitrate[2] = cfg.ts_target_bitrate[2] =
      cfg.rc_target_bitrate;
  cfg.temporal_layering_mode = VP9E_TEMPORAL_LAYERING_MODE_0212;
  cfg.g_error_resilient = VPX_ERROR_RESILIENT_DEFAULT;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_TEMPORAL_LAYER_ID, 2),
            VPX_CODEC_OK);

  constexpr vpx_enc_frame_flags_t VP8_UPDATE_NOTHING =
      VP8_EFLAG_NO_UPD_ARF | VP8_EFLAG_NO_UPD_GF | VP8_EFLAG_NO_UPD_LAST;
  // Layer 2: only reference last frame, no updates
  // It only depends on layer 0
  flags = VP8_UPDATE_NOTHING | VP8_EFLAG_NO_REF_ARF | VP8_EFLAG_NO_REF_GF;
  ASSERT_EQ(
      vpx_codec_encode(&enc, &img_wrapper, 0, 500000, flags, VPX_DL_REALTIME),
      VPX_CODEC_OK);

  // Destroy libvpx encoder
  vpx_codec_destroy(&enc);
}

// Bug: 526737981.
TEST(EncodeAPI, SetReferenceSizeValidationVp8) {
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_enc_cfg_t cfg;
  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 128;
  cfg.g_h = 128;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  vpx_image_t raw;
  ASSERT_NE(vpx_img_alloc(&raw, VPX_IMG_FMT_I420, 128, 128, 1), nullptr);
  memset(raw.img_data, 128, raw.stride[0] * raw.d_h * 3 / 2);
  ASSERT_EQ(vpx_codec_encode(&enc, &raw, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  // Create a larger reference frame.
  vpx_image_t ref_img;
  ASSERT_NE(vpx_img_alloc(&ref_img, VPX_IMG_FMT_I420, 256, 256, 1), nullptr);

  vpx_ref_frame_t ref_frame;
  ref_frame.frame_type = VP8_LAST_FRAME;
  ref_frame.img = ref_img;

  // Setting the reference frame with incorrect size must fail.
  EXPECT_EQ(vpx_codec_control(&enc, VP8_SET_REFERENCE, &ref_frame),
            VPX_CODEC_INVALID_PARAM);

  // Copying reference frame with incorrect size must also fail.
  EXPECT_EQ(vpx_codec_control(&enc, VP8_COPY_REFERENCE, &ref_frame),
            VPX_CODEC_INVALID_PARAM);

  vpx_img_free(&raw);
  vpx_img_free(&ref_img);
  EXPECT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// Bug: 564326761.
TEST(EncodeAPI, ValidateConfigVp8) {
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_enc_cfg_t default_cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &default_cfg, 0), VPX_CODEC_OK);

  const vpx_rational_t dsf = { 1, 1 };
  vpx_codec_ctx_t enc = {};

  // Invalid ss_number_layers (0 and > VPX_SS_MAX_LAYERS).
  for (const unsigned int layers : { 0U, VPX_SS_MAX_LAYERS + 1U }) {
    vpx_codec_enc_cfg_t cfg = default_cfg;
    cfg.ss_number_layers = layers;
    EXPECT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0),
              VPX_CODEC_INVALID_PARAM);
    EXPECT_EQ(vpx_codec_enc_init_multi(&enc, iface, &cfg, 1, 0, &dsf),
              VPX_CODEC_INVALID_PARAM);
  }

  // Invalid boost factor denominators (0).
  {
    vpx_codec_enc_cfg_t cfg = default_cfg;
    cfg.kf_frame_max_boost_first_factor.den = 0;
    EXPECT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0),
              VPX_CODEC_INVALID_PARAM);
  }
  {
    vpx_codec_enc_cfg_t cfg = default_cfg;
    cfg.kf_max_total_boost_factor.den = 0;
    EXPECT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0),
              VPX_CODEC_INVALID_PARAM);
  }

  // Ensure scalar range checks run before dereferencing rc_twopass_stats_in.buf
  // when g_pass == VPX_RC_LAST_PASS.
  {
    uint8_t dummy_buf[1] = { 0 };
    constexpr size_t kDummyStatsSize = 52992;
    vpx_codec_enc_cfg_t cfg = default_cfg;
    cfg.g_pass = VPX_RC_LAST_PASS;
    cfg.ss_number_layers = VPX_SS_MAX_LAYERS + 1;
    cfg.rc_twopass_stats_in.buf = dummy_buf;
    cfg.rc_twopass_stats_in.sz = kDummyStatsSize;
    EXPECT_EQ(vpx_codec_enc_init_multi(&enc, iface, &cfg, 1, 0, &dsf),
              VPX_CODEC_INVALID_PARAM);
  }
}

// Bug: 564326909.
TEST(EncodeAPI, SetReferenceValidationVp8) {
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_enc_cfg_t cfg;
  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  vpx_image_t *const ref_img =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(ref_img, nullptr);

  for (const int plane : { VPX_PLANE_Y, VPX_PLANE_U, VPX_PLANE_V }) {
    vpx_ref_frame_t ref_frame;
    ref_frame.frame_type = VP8_LAST_FRAME;
    ref_frame.img = *ref_img;
    ref_frame.img.planes[plane] = nullptr;
    EXPECT_EQ(vpx_codec_control(&enc, VP8_SET_REFERENCE, &ref_frame),
              VPX_CODEC_INVALID_PARAM);
    EXPECT_EQ(vpx_codec_control(&enc, VP8_COPY_REFERENCE, &ref_frame),
              VPX_CODEC_INVALID_PARAM);
  }

  vpx_img_free(ref_img);
  EXPECT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// Emulates the WebCodecs VideoEncoder interface.
class VP8Encoder {
 public:
  explicit VP8Encoder(int speed) : speed_(speed) {}
  ~VP8Encoder();

  void Configure(unsigned int threads, unsigned int width, unsigned int height,
                 vpx_rc_mode end_usage, vpx_enc_deadline_t deadline);
  void Encode(bool key_frame);

 private:
  const int speed_;
  bool initialized_ = false;
  vpx_codec_enc_cfg_t cfg_;
  vpx_codec_ctx_t enc_;
  int frame_index_ = 0;
  vpx_enc_deadline_t deadline_ = 0;
};

VP8Encoder::~VP8Encoder() {
  if (initialized_) {
    EXPECT_EQ(vpx_codec_destroy(&enc_), VPX_CODEC_OK);
  }
}

void VP8Encoder::Configure(unsigned int threads, unsigned int width,
                           unsigned int height, vpx_rc_mode end_usage,
                           vpx_enc_deadline_t deadline) {
  deadline_ = deadline;

  if (!initialized_) {
    vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg_, /*usage=*/0),
              VPX_CODEC_OK);
    cfg_.g_threads = threads;
    cfg_.g_w = width;
    cfg_.g_h = height;
    cfg_.g_timebase.num = 1;
    cfg_.g_timebase.den = 1000 * 1000;  // microseconds
    cfg_.g_pass = VPX_RC_ONE_PASS;
    cfg_.g_lag_in_frames = 0;
    cfg_.rc_end_usage = end_usage;
    cfg_.rc_min_quantizer = 2;
    cfg_.rc_max_quantizer = 58;
    ASSERT_EQ(vpx_codec_enc_init(&enc_, iface, &cfg_, 0), VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc_, VP8E_SET_CPUUSED, speed_), VPX_CODEC_OK);
    initialized_ = true;
    return;
  }

  cfg_.g_threads = threads;
  cfg_.g_w = width;
  cfg_.g_h = height;
  cfg_.rc_end_usage = end_usage;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc_, &cfg_), VPX_CODEC_OK)
      << vpx_codec_error_detail(&enc_);
}

void VP8Encoder::Encode(bool key_frame) {
  assert(initialized_);
  const vpx_codec_cx_pkt_t *pkt;
  vpx_image_t *image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg_.g_w, cfg_.g_h);
  ASSERT_NE(image, nullptr);
  const vpx_enc_frame_flags_t flags = key_frame ? VPX_EFLAG_FORCE_KF : 0;
  ASSERT_EQ(vpx_codec_encode(&enc_, image, frame_index_, 1, flags, deadline_),
            VPX_CODEC_OK);
  ++frame_index_;
  vpx_codec_iter_t iter = nullptr;
  while ((pkt = vpx_codec_get_cx_data(&enc_, &iter)) != nullptr) {
    ASSERT_EQ(pkt->kind, VPX_CODEC_CX_FRAME_PKT);
    if (key_frame) {
      ASSERT_EQ(pkt->data.frame.flags & VPX_FRAME_IS_KEY, VPX_FRAME_IS_KEY);
    }
  }
  vpx_img_free(image);
}

// This is the reproducer testcase for crbug.com/324459561. However,
// just running this test is not enough to reproduce the bug. We also
// need to send signals to the test.
TEST(EncodeAPI, Chromium324459561) {
  VP8Encoder encoder(-12);

  encoder.Configure(11, 1685, 652, VPX_CBR, VPX_DL_REALTIME);

  encoder.Encode(true);
  encoder.Encode(true);
  encoder.Encode(true);

  encoder.Configure(0, 1685, 1, VPX_VBR, VPX_DL_REALTIME);
}

TEST(EncodeAPI, VP8GlobalHeaders) {
  constexpr int kWidth = 320;
  constexpr int kHeight = 240;

  vpx_codec_enc_cfg_t cfg = {};
  struct Encoder {
    ~Encoder() { EXPECT_EQ(vpx_codec_destroy(&ctx), VPX_CODEC_OK); }
    vpx_codec_ctx_t ctx = {};
  } enc;

  ASSERT_EQ(vpx_codec_enc_config_default(vpx_codec_vp8_cx(), &cfg, 0),
            VPX_CODEC_OK);
  ASSERT_NO_FATAL_FAILURE(
      InitCodec(*vpx_codec_vp8_cx(), kWidth, kHeight, &enc.ctx, &cfg));
  EXPECT_EQ(vpx_codec_get_global_headers(&enc.ctx), nullptr);
  EXPECT_NO_FATAL_FAILURE(EncodeWithConfig(cfg, &enc.ctx));
  EXPECT_EQ(vpx_codec_get_global_headers(&enc.ctx), nullptr);
}

// Encode a few frames for 2 temporal layers realtime mode.
// Set duration to be very large on first frame, much smaller
// on second frames, with the timestamp (pts) parameter very
// inconsistent with the duration (i.e, pts != prev_pts + duration).
// This reproduces the issue found in the bug: 431520320.
TEST(EncodeAPI, Vp8ChromiumIssue431520320) {
  // Initialize libvpx encoder.
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 320;
  cfg.g_h = 240;
  cfg.g_lag_in_frames = 0;
  cfg.rc_target_bitrate = 500;

  // 2-layers, 2-frame period.
  int ids[2] = { 0, 1 };
  cfg.ts_periodicity = 2;
  cfg.ts_number_layers = 2;
  cfg.ts_rate_decimator[0] = 2;
  cfg.ts_rate_decimator[1] = 1;
  cfg.ts_target_bitrate[0] = 300;
  cfg.ts_target_bitrate[1] = 500;
  memcpy(cfg.ts_layer_id, ids, sizeof(ids));

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  // Create input image.
  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);

  // Encode first frame.
  ASSERT_EQ(
      vpx_codec_encode(&enc, image, 0, /*duration=*/800000, 0, VPX_DL_REALTIME),
      VPX_CODEC_OK);

  // Encode second frame.
  ASSERT_EQ(vpx_codec_encode(&enc, image, 40000, /*duration=*/40000, 0,
                             VPX_DL_REALTIME),
            VPX_CODEC_OK);

  // Encode third frame.
  ASSERT_EQ(vpx_codec_encode(&enc, image, 80000, /*duration=*/40000, 0,
                             VPX_DL_REALTIME),
            VPX_CODEC_OK);

  // Free resources.
  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, AomediaIssue3509VbrMinSection2PercentVP8) {
  // Initialize libvpx encoder.
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 1920;
  cfg.g_h = 1080;
  cfg.g_lag_in_frames = 0;
  cfg.rc_target_bitrate = 1000000;
  // Set this to more than 1 percent to cause a signed integer overflow in the
  // multiplication cpi->av_per_frame_bandwidth *
  // cpi->oxcf.two_pass_vbrmin_section in vp8_new_framerate() if the
  // multiplication is done in the `int` type.
  cfg.rc_2pass_vbr_minsection_pct = 2;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  // Create input image.
  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);

  // Encode frame.
  // `duration` can go as high as 300, but the UBSan error is gone if
  // `duration` is 301 or higher.
  ASSERT_EQ(
      vpx_codec_encode(&enc, image, 0, /*duration=*/300, 0, VPX_DL_REALTIME),
      VPX_CODEC_OK);

  // Free resources.
  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, AomediaIssue3509VbrMinSection101PercentVP8) {
  // Initialize libvpx encoder.
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 1920;
  cfg.g_h = 1080;
  cfg.g_lag_in_frames = 0;
  cfg.rc_target_bitrate = 1000000;
  // Set this to more than 100 percent to cause an error when vbr_min_bits is
  // cast to `int` in vp8_new_framerate() if vbr_min_bits is not clamped to
  // INT_MAX.
  cfg.rc_2pass_vbr_minsection_pct = 101;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  // Create input image.
  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);

  // Encode frame.
  // `duration` can go as high as 300, but the UBSan error is gone if
  // `duration` is 301 or higher.
  ASSERT_EQ(
      vpx_codec_encode(&enc, image, 0, /*duration=*/300, 0, VPX_DL_REALTIME),
      VPX_CODEC_OK);

  // Free resources.
  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// VP8 realtime mode does not support lag in frames.
#if !CONFIG_REALTIME_ONLY
TEST(EncodeAPI, OssFuzz69100) {
  // Initialize libvpx encoder.
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 64;
  cfg.g_h = 64;
  cfg.g_lag_in_frames = 25;
  cfg.g_timebase.num = 1;
  cfg.g_timebase.den = 6240592;
  cfg.rc_target_bitrate = 1202607620;
  cfg.kf_max_dist = 24377;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 1), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_ARNR_MAXFRAMES, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_ARNR_STRENGTH, 3), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control_(&enc, VP8E_SET_ARNR_TYPE, 3),
            VPX_CODEC_OK);  // deprecated
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_NOISE_SENSITIVITY, 0),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_TOKEN_PARTITIONS, 0),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_STATIC_THRESHOLD, 0),
            VPX_CODEC_OK);

  libvpx_test::RandomVideoSource video;
  video.set_limit(30);
  video.SetSize(cfg.g_w, cfg.g_h);
  video.SetImageFormat(VPX_IMG_FMT_I420);
  video.Begin();
  do {
    ASSERT_EQ(vpx_codec_encode(&enc, video.img(), video.pts(), video.duration(),
                               /*flags=*/0, VPX_DL_GOOD_QUALITY),
              VPX_CODEC_OK);
    video.Next();
  } while (video.img() != nullptr);

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}
#endif  // !CONFIG_REALTIME_ONLY

void EncodeOssFuzz69906(int cpu_used, vpx_enc_deadline_t deadline) {
  char str[80];
  snprintf(str, sizeof(str), "cpu_used: %d deadline: %d", cpu_used,
           static_cast<int>(deadline));
  SCOPED_TRACE(str);

  // Initialize libvpx encoder.
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 4097;
  cfg.g_h = 16;
  cfg.rc_target_bitrate = 1237084865;
  cfg.kf_max_dist = 4336;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, cpu_used), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_ARNR_MAXFRAMES, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_ARNR_STRENGTH, 3), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control_(&enc, VP8E_SET_ARNR_TYPE, 3),
            VPX_CODEC_OK);  // deprecated
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_NOISE_SENSITIVITY, 0),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_TOKEN_PARTITIONS, 0),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_STATIC_THRESHOLD, 0),
            VPX_CODEC_OK);

  libvpx_test::Y4mVideoSource video("repro-oss-fuzz-69906.y4m", /*start=*/0,
                                    /*limit=*/3);
  video.Begin();
  do {
    ASSERT_EQ(vpx_codec_encode(&enc, video.img(), video.pts(), video.duration(),
                               /*flags=*/0, deadline),
              VPX_CODEC_OK);
    video.Next();
  } while (video.img() != nullptr);

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, OssFuzz69906) {
  // Note the original bug report was for speed 1, good quality. The remainder
  // of the settings are for added coverage.
  for (int cpu_used = 0; cpu_used <= 5; ++cpu_used) {
    EncodeOssFuzz69906(cpu_used, VPX_DL_GOOD_QUALITY);
  }

  for (int cpu_used = -16; cpu_used <= -5; ++cpu_used) {
    EncodeOssFuzz69906(cpu_used, VPX_DL_REALTIME);
  }
}

TEST(EncodeAPI, OssFuzz471723682) {
  // Initialize libvpx encoder.
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 253;
  cfg.g_h = 252;
  cfg.rc_target_bitrate = 2611345883;
  cfg.kf_max_dist = 16515082;
  cfg.g_timebase.num = 89;
  cfg.g_timebase.den = 655613;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.rc_dropframe_thresh = 0;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 1), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_ARNR_MAXFRAMES, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_ARNR_STRENGTH, 3), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control_(&enc, VP8E_SET_ARNR_TYPE, 3),
            VPX_CODEC_OK);  // deprecated
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_NOISE_SENSITIVITY, 0),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_TOKEN_PARTITIONS, 0),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_STATIC_THRESHOLD, 0),
            VPX_CODEC_OK);

  libvpx_test::YUVVideoSource video(
      "repro-oss-fuzz-471723682.yuv", VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h,
      /*rate_numerator=*/786684, /*rate_denominator=*/4980772,
      /*start=*/0,
      /*limit=*/8);
  video.Begin();
  do {
    ASSERT_EQ(vpx_codec_encode(&enc, video.img(), /*pts=*/0, /*duration=*/46640,
                               /*flags=*/0, VPX_DL_GOOD_QUALITY),
              VPX_CODEC_OK);
    video.Next();
  } while (video.img() != nullptr);

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, Vp8TotalrateOverflow) {
  vpx_codec_enc_cfg_t cfg;
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 1156;
  cfg.g_h = 700;
  cfg.g_threads = 8;
  cfg.g_pass = VPX_RC_ONE_PASS;

  vpx_codec_ctx_t codec;
  ASSERT_EQ(vpx_codec_enc_init(&codec, iface, &cfg, 0), VPX_CODEC_OK);

  libvpx_test::ACMRandom rng;
  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h, &rng);
  ASSERT_NE(image, nullptr);

  EXPECT_EQ(vpx_codec_encode(&codec, image, 0, 1, 0, VPX_DL_GOOD_QUALITY),
            VPX_CODEC_OK);

  vpx_img_free(image);
  EXPECT_EQ(vpx_codec_destroy(&codec), VPX_CODEC_OK);
}

// Bug: 526739171.
TEST(EncodeAPI, Vp8InvalidTemporalLayerId) {
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 64;
  cfg.g_h = 64;

  cfg.ts_number_layers = 2;
  cfg.ts_periodicity = 2;
  cfg.ts_target_bitrate[0] = 500;
  cfg.ts_target_bitrate[1] = 1000;
  cfg.ts_rate_decimator[0] = 2;
  cfg.ts_rate_decimator[1] = 1;

  cfg.ts_layer_id[0] = 0;
  cfg.ts_layer_id[1] = 2;  // Invalid, must be < ts_number_layers (2)

  EXPECT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_INVALID_PARAM);
}

// Bug: 526739171.
TEST(EncodeAPI, Vp8InvalidTemporalLayerPeriodicity) {
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 64;
  cfg.g_h = 64;

  cfg.ts_number_layers = 2;
  cfg.ts_periodicity = 0;  // Invalid, must be >= 1

  EXPECT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_INVALID_PARAM);
}

// Bug: 540945422.
// Test resolution changes combined with noise sensitivity toggles.
// If the resolution increases while noise sensitivity is disabled,
// the denoiser allocation is skipped. If noise sensitivity is subsequently
// enabled at the larger resolution, we must ensure the denoiser buffers
// are properly reallocated to match the larger size to avoid OOB writes.
TEST(EncodeAPI, Vp8DenoiserResolutionChange) {
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_enc_cfg_t cfg;
  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 640;
  cfg.g_h = 480;
  cfg.g_lag_in_frames = 0;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  // Enable noise sensitivity to 1.
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_NOISE_SENSITIVITY, 1),
            VPX_CODEC_OK);

  // Change to smaller resolution.
  cfg.g_w = 320;
  cfg.g_h = 240;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  // Disable noise sensitivity so the next resolution increase skips
  // denoiser reallocation.
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_NOISE_SENSITIVITY, 0),
            VPX_CODEC_OK);

  // Change back to large resolution.
  cfg.g_w = 640;
  cfg.g_h = 480;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  // Re-enable noise sensitivity.
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_NOISE_SENSITIVITY, 1),
            VPX_CODEC_OK);

  // Encode a frame.
  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);
  ASSERT_EQ(vpx_codec_encode(&enc, image, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_img_free(image);

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// Test VP8 SSIM tuning with multiple frames.
TEST(EncodeAPI, Vp8SSIMMultipleFrames) {
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  // Set VP8_TUNE_SSIM.
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_TUNING, VP8_TUNE_SSIM),
            VPX_CODEC_OK);

  vpx_image_t *const img =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(img, nullptr);

  // Encode multiple frames with GOOD_QUALITY to enable coefficient
  // optimization.
  for (int frame = 0; frame < 2; ++frame) {
    ASSERT_EQ(vpx_codec_encode(&enc, img, frame, 1, 0, VPX_DL_GOOD_QUALITY),
              VPX_CODEC_OK);
  }

  vpx_img_free(img);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// Bug: 454794528, 567288636.
TEST(EncodeAPI, Vp8GfOverspendBitsUnderflow) {
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 320;
  cfg.g_h = 240;
  cfg.g_threads = 0;
  cfg.g_error_resilient = 0;
  cfg.g_timebase.num = 1;
  cfg.g_timebase.den = 1000000;
  cfg.rc_target_bitrate = 40000;
  cfg.rc_end_usage = VPX_VBR;
  cfg.rc_dropframe_thresh = 0;
  cfg.g_lag_in_frames = 0;
  cfg.kf_max_dist = 3000;
  cfg.kf_min_dist = 3000;
  cfg.kf_mode = VPX_KF_AUTO;
  cfg.g_profile = 0;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_STATIC_THRESHOLD, 1),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, -8), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_TOKEN_PARTITIONS, 0),
            VPX_CODEC_OK);

  vpx_image_t *const img =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(img, nullptr);

  constexpr unsigned long kDuration = 5000000;
  for (int frame = 0; frame < 120; ++frame) {
    ASSERT_EQ(vpx_codec_encode(&enc, img, frame * kDuration, kDuration,
                               /*flags=*/0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
  }

  vpx_img_free(img);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}
#endif  // CONFIG_VP8_ENCODER

#if CONFIG_VP9_ENCODER
TEST(EncodeAPI, SetReferenceValidationVp9) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  vpx_image_t *const ref_img =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(ref_img, nullptr);

  for (const int plane : { VPX_PLANE_Y, VPX_PLANE_U, VPX_PLANE_V }) {
    vpx_ref_frame_t ref_frame;
    ref_frame.frame_type = VP8_LAST_FRAME;
    ref_frame.img = *ref_img;
    ref_frame.img.planes[plane] = nullptr;
    EXPECT_EQ(vpx_codec_control(&enc, VP8_SET_REFERENCE, &ref_frame),
              VPX_CODEC_INVALID_PARAM);
    EXPECT_EQ(vpx_codec_control(&enc, VP8_COPY_REFERENCE, &ref_frame),
              VPX_CODEC_INVALID_PARAM);
  }

  vpx_img_free(ref_img);
  EXPECT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}
#endif  // CONFIG_VP9_ENCODER

// Set up 2 spatial streams with 2 temporal layers per stream, and generate
// invalid configuration by setting the temporal layer rate allocation
// (ts_target_bitrate[]) to 0 for both layers. This should fail independent of
// CONFIG_MULTI_RES_ENCODING.
TEST(EncodeAPI, MultiResEncode) {
  const int width = 1280;
  const int height = 720;
  const int width_down = width / 2;
  const int height_down = height / 2;
  const int target_bitrate = 1000;
  const int framerate = 30;

  for (const auto *iface : kCodecIfaces) {
    vpx_codec_ctx_t enc[2];
    vpx_codec_enc_cfg_t cfg[2];
    vpx_rational_t dsf[2] = { { 2, 1 }, { 2, 1 } };

    memset(enc, 0, sizeof(enc));

    for (int i = 0; i < 2; i++) {
      vpx_codec_enc_config_default(iface, &cfg[i], 0);
    }

    /* Highest-resolution encoder settings */
    cfg[0].g_w = width;
    cfg[0].g_h = height;
    cfg[0].rc_dropframe_thresh = 0;
    cfg[0].rc_end_usage = VPX_CBR;
    cfg[0].rc_resize_allowed = 0;
    cfg[0].rc_min_quantizer = 2;
    cfg[0].rc_max_quantizer = 56;
    cfg[0].rc_undershoot_pct = 100;
    cfg[0].rc_overshoot_pct = 15;
    cfg[0].rc_buf_initial_sz = 500;
    cfg[0].rc_buf_optimal_sz = 600;
    cfg[0].rc_buf_sz = 1000;
    cfg[0].g_error_resilient = 1; /* Enable error resilient mode */
    cfg[0].g_lag_in_frames = 0;

    cfg[0].kf_mode = VPX_KF_AUTO;
    cfg[0].kf_min_dist = 3000;
    cfg[0].kf_max_dist = 3000;

    cfg[0].rc_target_bitrate = target_bitrate; /* Set target bitrate */
    cfg[0].g_timebase.num = 1;                 /* Set fps */
    cfg[0].g_timebase.den = framerate;

    cfg[1] = cfg[0];
    cfg[1].rc_target_bitrate = 500;
    cfg[1].g_w = width_down;
    cfg[1].g_h = height_down;

    for (int i = 0; i < 2; i++) {
      cfg[i].ts_number_layers = 2;
      cfg[i].ts_periodicity = 2;
      cfg[i].ts_rate_decimator[0] = 2;
      cfg[i].ts_rate_decimator[1] = 1;
      cfg[i].ts_layer_id[0] = 0;
      cfg[i].ts_layer_id[1] = 1;
      // Invalid parameters.
      cfg[i].ts_target_bitrate[0] = 0;
      cfg[i].ts_target_bitrate[1] = 0;
    }

    // VP9 should report incapable, VP8 invalid for all configurations.
    EXPECT_EQ(IsVP9(iface) ? VPX_CODEC_INCAPABLE : VPX_CODEC_INVALID_PARAM,
              vpx_codec_enc_init_multi(&enc[0], iface, &cfg[0], 2, 0, &dsf[0]));

    for (int i = 0; i < 2; i++) {
      vpx_codec_destroy(&enc[i]);
    }
  }
}

#if CONFIG_VP8_ENCODER && CONFIG_MULTI_RES_ENCODING
// Regression test for an off-by-one in vpx_codec_encode()'s multi-resolution
// loop: when the *first* iteration (highest-index encoder, smallest stream)
// returns non-OK, `break` skips `ctx--`, the post-loop `ctx++` advances ctx to
// one past the caller's array, and SAVE_STATUS(ctx, res) writes ctx->err out of
// bounds. With a heap-allocated 3-element array (matching WebRTC's
// std::vector<vpx_codec_ctx_t> encoders_), ASan reports a 4-byte
// heap-buffer-overflow WRITE at +16 past a 168-byte region.
// Bug: 513405023.
TEST(EncodeAPI, MultiResEncodeFirstIterFailOOB) {
  constexpr int kNumEnc = 3;
  // Heap-allocate exactly kNumEnc contexts, mirroring WebRTC's
  // encoders_.reserve(3); encoders_.resize(3);
  std::vector<vpx_codec_ctx_t> enc;
  enc.reserve(kNumEnc);
  enc.resize(kNumEnc);
  memset(enc.data(), 0, sizeof(vpx_codec_ctx_t) * kNumEnc);

  vpx_codec_enc_cfg_t cfg[kNumEnc];
  vpx_rational_t dsf[kNumEnc] = { { 2, 1 }, { 2, 1 }, { 1, 1 } };
  const int w[kNumEnc] = { 320, 160, 80 };
  const int h[kNumEnc] = { 240, 120, 60 };

  for (int i = 0; i < kNumEnc; ++i) {
    ASSERT_EQ(vpx_codec_enc_config_default(&vpx_codec_vp8_cx_algo, &cfg[i], 0),
              VPX_CODEC_OK);
    cfg[i].g_w = w[i];
    cfg[i].g_h = h[i];
    cfg[i].g_lag_in_frames = 0;
    cfg[i].rc_end_usage = VPX_CBR;
    cfg[i].rc_resize_allowed = 0;
    cfg[i].rc_target_bitrate = 300 >> i;
    cfg[i].g_timebase.num = 1;
    cfg[i].g_timebase.den = 30;
  }

  ASSERT_EQ(vpx_codec_enc_init_multi(enc.data(), &vpx_codec_vp8_cx_algo, cfg,
                                     kNumEnc, 0, dsf),
            VPX_CODEC_OK);

  // Contiguous image array; vpx_codec_encode walks img += num_enc-1.
  vpx_image_t imgs[kNumEnc];
  for (int i = 0; i < kNumEnc; ++i) {
    ASSERT_NE(vpx_img_alloc(&imgs[i], VPX_IMG_FMT_I420, w[i], h[i], 1),
              nullptr);
    memset(imgs[i].img_data, 128, imgs[i].stride[0] * h[i] * 3 / 2);
  }

  // Force the FIRST loop iteration (i = num_enc-1, ctx = &enc[2]) to fail in
  // validate_img() before any ctx-- runs: set an unsupported format on the
  // highest-index image. validate_img returns VPX_CODEC_INVALID_PARAM, the
  // loop breaks, ctx++ advances to &enc[3], and SAVE_STATUS writes
  // (&enc[3])->err — a 4-byte heap OOB write at offset 16 past the vector's
  // 168-byte backing store.
  imgs[kNumEnc - 1].fmt = VPX_IMG_FMT_I444;

  // Under ASan this line reports:
  //   heap-buffer-overflow WRITE of size 4 ... in vpx_codec_encode
  //   0 bytes to the right of (or 16 past) 168-byte region.
  EXPECT_EQ(vpx_codec_encode(enc.data(), imgs, /*pts=*/0, /*duration=*/1,
                             /*flags=*/0, VPX_DL_REALTIME),
            VPX_CODEC_INVALID_PARAM);

  for (int i = 0; i < kNumEnc; ++i) vpx_img_free(&imgs[i]);
  for (int i = kNumEnc - 1; i >= 0; --i) vpx_codec_destroy(&enc[i]);
}
#endif  // CONFIG_VP8_ENCODER && CONFIG_MULTI_RES_ENCODING

TEST(EncodeAPI, SetRoi) {
  static struct {
    vpx_codec_iface_t *iface;
    int ctrl_id;
  } kCodecs[] = {
#if CONFIG_VP8_ENCODER
    { &vpx_codec_vp8_cx_algo, VP8E_SET_ROI_MAP },
#endif
#if CONFIG_VP9_ENCODER
    { &vpx_codec_vp9_cx_algo, VP9E_SET_ROI_MAP },
#endif
  };
  constexpr int kWidth = 64;
  constexpr int kHeight = 64;

  for (const auto &codec : kCodecs) {
    SCOPED_TRACE(vpx_codec_iface_name(codec.iface));
    vpx_codec_ctx_t enc;
    vpx_codec_enc_cfg_t cfg;

    EXPECT_EQ(vpx_codec_enc_config_default(codec.iface, &cfg, 0), VPX_CODEC_OK);
    cfg.g_w = kWidth;
    cfg.g_h = kHeight;
    EXPECT_EQ(vpx_codec_enc_init(&enc, codec.iface, &cfg, 0), VPX_CODEC_OK);

    vpx_roi_map_t roi = {};
    uint8_t roi_map[kWidth * kHeight] = {};
    if (IsVP9(codec.iface)) {
      roi.rows = (cfg.g_w + 7) >> 3;
      roi.cols = (cfg.g_h + 7) >> 3;
    } else {
      roi.rows = (cfg.g_w + 15) >> 4;
      roi.cols = (cfg.g_h + 15) >> 4;
    }
    EXPECT_EQ(vpx_codec_control_(&enc, codec.ctrl_id, &roi), VPX_CODEC_OK);

    roi.roi_map = roi_map;
    // VP8 only. This value isn't range checked.
    roi.static_threshold[1] = 1000;
    roi.static_threshold[2] = UINT_MAX / 2 + 1;
    roi.static_threshold[3] = UINT_MAX;

    for (const auto delta : { -63, -1, 0, 1, 63 }) {
      for (int i = 0; i < 8; ++i) {
        roi.delta_q[i] = delta;
        roi.delta_lf[i] = delta;
        // VP9 only.
        roi.skip[i] ^= 1;
        roi.ref_frame[i] = (roi.ref_frame[i] + 1) % 4;
        EXPECT_EQ(vpx_codec_control_(&enc, codec.ctrl_id, &roi), VPX_CODEC_OK);
      }
    }

    vpx_codec_err_t expected_error;
    for (const auto delta : { -64, 64, INT_MIN, INT_MAX }) {
      expected_error = VPX_CODEC_INVALID_PARAM;
      for (int i = 0; i < 8; ++i) {
        roi.delta_q[i] = delta;
        // The max segment count for VP8 is 4, the remainder of the entries are
        // ignored.
        if (i >= 4 && !IsVP9(codec.iface)) expected_error = VPX_CODEC_OK;

        EXPECT_EQ(vpx_codec_control_(&enc, codec.ctrl_id, &roi), expected_error)
            << "delta_q[" << i << "]: " << delta;
        roi.delta_q[i] = 0;

        roi.delta_lf[i] = delta;
        EXPECT_EQ(vpx_codec_control_(&enc, codec.ctrl_id, &roi), expected_error)
            << "delta_lf[" << i << "]: " << delta;
        roi.delta_lf[i] = 0;
      }
    }

    // VP8 should ignore skip[] and ref_frame[] values.
    expected_error =
        IsVP9(codec.iface) ? VPX_CODEC_INVALID_PARAM : VPX_CODEC_OK;
    for (const auto skip : { -2, 2, INT_MIN, INT_MAX }) {
      for (int i = 0; i < 8; ++i) {
        roi.skip[i] = skip;
        EXPECT_EQ(vpx_codec_control_(&enc, codec.ctrl_id, &roi), expected_error)
            << "skip[" << i << "]: " << skip;
        roi.skip[i] = 0;
      }
    }

    // VP9 allows negative values to be used to disable segmentation.
    for (int ref_frame = -3; ref_frame < 0; ++ref_frame) {
      for (int i = 0; i < 8; ++i) {
        roi.ref_frame[i] = ref_frame;
        EXPECT_EQ(vpx_codec_control_(&enc, codec.ctrl_id, &roi), VPX_CODEC_OK)
            << "ref_frame[" << i << "]: " << ref_frame;
        roi.ref_frame[i] = 0;
      }
    }

    for (const auto ref_frame : { 4, INT_MIN, INT_MAX }) {
      for (int i = 0; i < 8; ++i) {
        roi.ref_frame[i] = ref_frame;
        EXPECT_EQ(vpx_codec_control_(&enc, codec.ctrl_id, &roi), expected_error)
            << "ref_frame[" << i << "]: " << ref_frame;
        roi.ref_frame[i] = 0;
      }
    }

    EXPECT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
  }
}

#if CONFIG_VP9_ENCODER
// Segment ids in the ROI map must be in [0, MAX_SEGMENTS). vp9_set_roi_map()
// did not validate the map contents, so out-of-range ids were used to index
// segment count arrays on the stack while encoding inter frames.
TEST(EncodeAPI, SetRoiInvalidSegmentIdVp9) {
  constexpr int kWidth = 64;
  constexpr int kHeight = 64;
  constexpr int kRows = (kHeight + 7) >> 3;
  constexpr int kCols = (kWidth + 7) >> 3;
  constexpr uint8_t kMaxSegments = 8;  // MAX_SEGMENTS

  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(vpx_codec_vp9_cx(), &cfg, /*usage=*/0),
            VPX_CODEC_OK);
  cfg.g_w = kWidth;
  cfg.g_h = kHeight;
  cfg.g_lag_in_frames = 0;
  ASSERT_EQ(vpx_codec_enc_init(&enc, vpx_codec_vp9_cx(), &cfg, 0),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 5), VPX_CODEC_OK);

  vpx_image_t *const img =
      vpx_img_alloc(nullptr, VPX_IMG_FMT_I420, kWidth, kHeight, 32);
  ASSERT_NE(img, nullptr);
  for (int plane = 0; plane < 3; ++plane) {
    const int w = plane ? kWidth >> 1 : kWidth;
    const int h = plane ? kHeight >> 1 : kHeight;
    uint8_t *row = img->planes[plane];
    for (int y = 0; y < h; ++y) {
      for (int x = 0; x < w; ++x) {
        row[x] = static_cast<uint8_t>((x * 7 + y * 13) & 255);
      }
      row += img->stride[plane];
    }
  }

  vpx_roi_map_t roi = {};
  uint8_t roi_map[kRows * kCols];
  roi.roi_map = roi_map;
  roi.rows = kRows;
  roi.cols = kCols;
  roi.delta_q[0] = -10;  // Enable segmentation.
  // -1 disables the ref frame feature: with 0 the ROI would force intra
  // prediction and the second frame would not exercise an inter frame.
  for (int i = 0; i < 8; ++i) {
    roi.ref_frame[i] = -1;
  }

  // Segment ids out of range must be rejected.
  memset(roi_map, kMaxSegments, sizeof(roi_map));
  EXPECT_EQ(vpx_codec_control(&enc, VP9E_SET_ROI_MAP, &roi),
            VPX_CODEC_INVALID_PARAM);

  // Valid segment ids must be accepted...
  for (size_t i = 0; i < sizeof(roi_map); ++i) {
    roi_map[i] = static_cast<uint8_t>(i % kMaxSegments);
  }
  EXPECT_EQ(vpx_codec_control(&enc, VP9E_SET_ROI_MAP, &roi), VPX_CODEC_OK);

  // ...and encoding a key frame followed by an inter frame with the ROI map
  // enabled must succeed.
  for (int frame = 0; frame < 2; ++frame) {
    ASSERT_EQ(vpx_codec_encode(&enc, img, /*pts=*/frame, /*duration=*/1,
                               /*flags=*/0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    vpx_codec_iter_t iter = nullptr;
    while (vpx_codec_get_cx_data(&enc, &iter) != nullptr) {
    }
  }

  vpx_img_free(img);
  EXPECT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}
#endif  // CONFIG_VP9_ENCODER

TEST(EncodeAPI, ConfigChangeThreadCount) {
  constexpr int kWidth = 1920;
  constexpr int kHeight = 1080;

  for (const auto *iface : kCodecIfaces) {
    SCOPED_TRACE(vpx_codec_iface_name(iface));
    for (int i = 0; i < (IsVP9(iface) ? 2 : 1); ++i) {
      vpx_codec_enc_cfg_t cfg = {};
      struct Encoder {
        ~Encoder() { EXPECT_EQ(vpx_codec_destroy(&ctx), VPX_CODEC_OK); }
        vpx_codec_ctx_t ctx = {};
      } enc;

      ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
      EXPECT_NO_FATAL_FAILURE(
          InitCodec(*iface, kWidth, kHeight, &enc.ctx, &cfg));
      if (IsVP9(iface)) {
        EXPECT_EQ(vpx_codec_control_(&enc.ctx, VP9E_SET_TILE_COLUMNS, 6),
                  VPX_CODEC_OK);
        EXPECT_EQ(vpx_codec_control_(&enc.ctx, VP9E_SET_ROW_MT, i),
                  VPX_CODEC_OK);
      }

      for (const auto threads : { 1, 4, 8, 6, 2, 1 }) {
        cfg.g_threads = threads;
        EXPECT_NO_FATAL_FAILURE(EncodeWithConfig(cfg, &enc.ctx))
            << "iteration: " << i << " threads: " << threads;
      }
    }
  }
}

TEST(EncodeAPI, ConfigResizeChangeThreadCount) {
  constexpr int kInitWidth = 1024;
  constexpr int kInitHeight = 1024;

  for (const auto *iface : kCodecIfaces) {
    SCOPED_TRACE(vpx_codec_iface_name(iface));
    for (int i = 0; i < (IsVP9(iface) ? 2 : 1); ++i) {
      vpx_codec_enc_cfg_t cfg = {};
      struct Encoder {
        ~Encoder() { EXPECT_EQ(vpx_codec_destroy(&ctx), VPX_CODEC_OK); }
        vpx_codec_ctx_t ctx = {};
      } enc;

      ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
      // Start in threaded mode to ensure resolution and thread related
      // allocations are updated correctly across changes in resolution and
      // thread counts. See https://crbug.com/1486441.
      cfg.g_threads = 4;
      EXPECT_NO_FATAL_FAILURE(
          InitCodec(*iface, kInitWidth, kInitHeight, &enc.ctx, &cfg));
      if (IsVP9(iface)) {
        EXPECT_EQ(vpx_codec_control_(&enc.ctx, VP9E_SET_TILE_COLUMNS, 6),
                  VPX_CODEC_OK);
        EXPECT_EQ(vpx_codec_control_(&enc.ctx, VP9E_SET_ROW_MT, i),
                  VPX_CODEC_OK);
      }

      cfg.g_w = 1000;
      cfg.g_h = 608;
      EXPECT_EQ(vpx_codec_enc_config_set(&enc.ctx, &cfg), VPX_CODEC_OK)
          << vpx_codec_error_detail(&enc.ctx);

      cfg.g_w = 1000;
      cfg.g_h = 720;

      for (const auto threads : { 1, 4, 8, 6, 2, 1 }) {
        cfg.g_threads = threads;
        EXPECT_NO_FATAL_FAILURE(EncodeWithConfig(cfg, &enc.ctx))
            << "iteration: " << i << " threads: " << threads;
      }
    }
  }
}

TEST(EncodeAPI, ConfigResizeBiggerAfterInit) {
  for (const auto *iface : kCodecIfaces) {
    SCOPED_TRACE(vpx_codec_iface_name(iface));
    vpx_codec_enc_cfg_t cfg;
    vpx_codec_ctx_t enc;

    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
    EXPECT_NO_FATAL_FAILURE(InitCodec(*iface, 1, 1, &enc, &cfg));

    cfg.g_w = 1920;
    cfg.g_h = 1;
    EXPECT_EQ(vpx_codec_enc_config_set(&enc, &cfg),
              IsVP9(iface) ? VPX_CODEC_OK : VPX_CODEC_INVALID_PARAM);

    EXPECT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
  }
}

TEST(EncodeAPI, ConfigResizeBiggerAfterEncode) {
  for (const auto *iface : kCodecIfaces) {
    SCOPED_TRACE(vpx_codec_iface_name(iface));
    vpx_codec_enc_cfg_t cfg;
    vpx_codec_ctx_t enc;

    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
    EXPECT_NO_FATAL_FAILURE(InitCodec(*iface, 1, 1, &enc, &cfg));
    EXPECT_NO_FATAL_FAILURE(EncodeWithConfig(cfg, &enc));

    cfg.g_w = 1920;
    cfg.g_h = 1;
    EXPECT_EQ(vpx_codec_enc_config_set(&enc, &cfg),
              IsVP9(iface) ? VPX_CODEC_OK : VPX_CODEC_INVALID_PARAM);

    cfg.g_w = 1920;
    cfg.g_h = 1080;
    EXPECT_EQ(vpx_codec_enc_config_set(&enc, &cfg),
              IsVP9(iface) ? VPX_CODEC_OK : VPX_CODEC_INVALID_PARAM);

    EXPECT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
  }
}

TEST(EncodeAPI, PtsSmallerThanInitialPts) {
  for (const auto *iface : kCodecIfaces) {
    // Initialize libvpx encoder.
    vpx_codec_ctx_t enc;
    vpx_codec_enc_cfg_t cfg;

    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

    ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

    // Create input image.
    vpx_image_t *const image =
        CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
    ASSERT_NE(image, nullptr);

    // Encode frame.
    ASSERT_EQ(vpx_codec_encode(&enc, image, 12, 1, 0, VPX_DL_BEST_QUALITY),
              VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_encode(&enc, image, 13, 1, 0, VPX_DL_BEST_QUALITY),
              VPX_CODEC_OK);
    // pts (10) is smaller than the initial pts (12).
    ASSERT_EQ(vpx_codec_encode(&enc, image, 10, 1, 0, VPX_DL_BEST_QUALITY),
              VPX_CODEC_INVALID_PARAM);

    // Free resources.
    vpx_img_free(image);
    ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
  }
}

TEST(EncodeAPI, PtsOrDurationTooBig) {
  for (const auto *iface : kCodecIfaces) {
    // Initialize libvpx encoder.
    vpx_codec_ctx_t enc;
    vpx_codec_enc_cfg_t cfg;

    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

    ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

    // Create input image.
    vpx_image_t *const image =
        CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
    ASSERT_NE(image, nullptr);

    // Encode frame.
    ASSERT_EQ(vpx_codec_encode(&enc, image, 0, 1, 0, VPX_DL_BEST_QUALITY),
              VPX_CODEC_OK);
#if ULONG_MAX > INT64_MAX
    // duration is too big.
    ASSERT_EQ(vpx_codec_encode(&enc, image, 0, (1ul << 63), 0, 2),
              VPX_CODEC_INVALID_PARAM);
#endif
    // pts, when converted to ticks, is too big.
    ASSERT_EQ(vpx_codec_encode(&enc, image, INT64_MAX / 1000000 + 1, 1, 0,
                               VPX_DL_BEST_QUALITY),
              VPX_CODEC_INVALID_PARAM);
#if ULONG_MAX > INT64_MAX
    // duration is too big.
    ASSERT_EQ(
        vpx_codec_encode(&enc, image, 0, (1ul << 63), 0, VPX_DL_BEST_QUALITY),
        VPX_CODEC_INVALID_PARAM);
    // pts + duration is too big.
    ASSERT_EQ(
        vpx_codec_encode(&enc, image, 1, INT64_MAX, 0, VPX_DL_BEST_QUALITY),
        VPX_CODEC_INVALID_PARAM);
#endif
    // pts + duration, when converted to ticks, is too big.
#if ULONG_MAX > INT64_MAX
    ASSERT_EQ(vpx_codec_encode(&enc, image, 0, 0xbd6b566b15c7, 0,
                               VPX_DL_BEST_QUALITY),
              VPX_CODEC_INVALID_PARAM);
#endif
    ASSERT_EQ(vpx_codec_encode(&enc, image, INT64_MAX / 1000000, 1, 0,
                               VPX_DL_BEST_QUALITY),
              VPX_CODEC_INVALID_PARAM);

    // Free resources.
    vpx_img_free(image);
    ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
  }
}

TEST(EncodeAPI, PerFramePsnr) {
  for (const auto *iface : kCodecIfaces) {
    SCOPED_TRACE(vpx_codec_iface_name(iface));
    vpx_codec_enc_cfg_t cfg;
    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
    cfg.g_lag_in_frames = 0;

    vpx_codec_ctx_t enc;
    ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

    vpx_image_t *const image =
        CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
    ASSERT_NE(image, nullptr);

    vpx_enc_frame_flags_t psnr_flags = VPX_EFLAG_CALCULATE_PSNR;
    ASSERT_EQ(vpx_codec_encode(&enc, image, /*pts=*/0, /*duration=*/1,
                               psnr_flags, VPX_DL_REALTIME),
              VPX_CODEC_OK);

    const vpx_codec_cx_pkt_t *pkt;
    vpx_codec_iter_t iter = nullptr;
    bool had_psnr = false;
    while ((pkt = vpx_codec_get_cx_data(&enc, &iter)) != nullptr) {
      if (pkt->kind != VPX_CODEC_CX_FRAME_PKT) {
        ASSERT_EQ(pkt->kind, VPX_CODEC_PSNR_PKT);
        had_psnr = true;
      }
    }
    EXPECT_TRUE(had_psnr);

    vpx_enc_frame_flags_t no_psnr_flags = 0;
    ASSERT_EQ(vpx_codec_encode(&enc, image, /*pts=*/1, /*duration=*/1,
                               no_psnr_flags, VPX_DL_REALTIME),
              VPX_CODEC_OK);

    iter = nullptr;
    had_psnr = false;
    while ((pkt = vpx_codec_get_cx_data(&enc, &iter)) != nullptr) {
      if (pkt->kind != VPX_CODEC_CX_FRAME_PKT) {
        ASSERT_EQ(pkt->kind, VPX_CODEC_PSNR_PKT);
        had_psnr = true;
      }
    }
#if CONFIG_INTERNAL_STATS
    // CONFIG_INTERNAL_STATS unconditionally generates PSNR.
    EXPECT_TRUE(had_psnr);
#else
    EXPECT_FALSE(had_psnr);
#endif  // CONFIG_INTERNAL_STATS

    // Free resources.
    vpx_img_free(image);
    ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
  }
}

#if CONFIG_VP8_ENCODER && CONFIG_TEMPORAL_DENOISING
uint64_t CalcPlaneSseVp8(const uint8_t *a, int stride_a, const uint8_t *b,
                         int stride_b, int width, int height) {
  uint64_t sse = 0;
  for (int y = 0; y < height; ++y) {
    for (int x = 0; x < width; ++x) {
      const int diff = static_cast<int>(a[y * stride_a + x]) -
                       static_cast<int>(b[y * stride_b + x]);
      sse += static_cast<uint64_t>(diff * diff);
    }
  }
  return sse;
}

TEST(EncodeAPI, VP8DenoiserPsnr) {
  constexpr int kWidth = 64;
  constexpr int kHeight = 64;

  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = kWidth;
  cfg.g_h = kHeight;
  cfg.g_lag_in_frames = 0;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.rc_end_usage = VPX_CBR;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, VPX_CODEC_USE_PSNR),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, -6), VPX_CODEC_OK);
  // Set noise_sensitivity = 2 (kDenoiserOnYUV) so UV planes are denoised
  // in-place in cpi->Source.
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_NOISE_SENSITIVITY, 2),
            VPX_CODEC_OK);

  // Frame 0 (keyframe, Y=128, U/V=200) initializes the denoiser reference.
  // U/V must be away from 128 so vp8_denoiser_filter_uv does not skip them.
  vpx_image_t *const img =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, kWidth, kHeight);
  ASSERT_NE(img, nullptr);
  for (int y = 0; y < kHeight / 2; ++y) {
    memset(img->planes[VPX_PLANE_U] + y * img->stride[VPX_PLANE_U], 200,
           kWidth / 2);
    memset(img->planes[VPX_PLANE_V] + y * img->stride[VPX_PLANE_V], 200,
           kWidth / 2);
  }
  ASSERT_EQ(vpx_codec_encode(&enc, img, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  // Frame 1 (inter frame, U/V=202): small chroma perturbation is filtered back
  // toward 200 in-place in cpi->Source (u_buffer/v_buffer) by the denoiser.
  for (int y = 0; y < kHeight / 2; ++y) {
    memset(img->planes[VPX_PLANE_U] + y * img->stride[VPX_PLANE_U], 202,
           kWidth / 2);
    memset(img->planes[VPX_PLANE_V] + y * img->stride[VPX_PLANE_V], 202,
           kWidth / 2);
  }
  ASSERT_EQ(vpx_codec_encode(&enc, img, 1, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  const vpx_image_t *const recon = vpx_codec_get_preview_frame(&enc);
  ASSERT_NE(recon, nullptr);

  const uint64_t expected_sse_y = CalcPlaneSseVp8(
      img->planes[VPX_PLANE_Y], img->stride[VPX_PLANE_Y],
      recon->planes[VPX_PLANE_Y], recon->stride[VPX_PLANE_Y], kWidth, kHeight);
  const uint64_t expected_sse_u =
      CalcPlaneSseVp8(img->planes[VPX_PLANE_U], img->stride[VPX_PLANE_U],
                      recon->planes[VPX_PLANE_U], recon->stride[VPX_PLANE_U],
                      kWidth / 2, kHeight / 2);
  const uint64_t expected_sse_v =
      CalcPlaneSseVp8(img->planes[VPX_PLANE_V], img->stride[VPX_PLANE_V],
                      recon->planes[VPX_PLANE_V], recon->stride[VPX_PLANE_V],
                      kWidth / 2, kHeight / 2);
  EXPECT_GT(expected_sse_u, 0u);
  EXPECT_GT(expected_sse_v, 0u);

  const vpx_codec_cx_pkt_t *pkt;
  vpx_codec_iter_t iter = nullptr;
  bool had_psnr_pkt = false;
  while ((pkt = vpx_codec_get_cx_data(&enc, &iter)) != nullptr) {
    if (pkt->kind == VPX_CODEC_PSNR_PKT) {
      had_psnr_pkt = true;
      EXPECT_EQ(pkt->data.psnr.sse[0],
                expected_sse_y + expected_sse_u + expected_sse_v);
      EXPECT_EQ(pkt->data.psnr.sse[1], expected_sse_y);
      EXPECT_EQ(pkt->data.psnr.sse[2], expected_sse_u);
      EXPECT_EQ(pkt->data.psnr.sse[3], expected_sse_v);
    }
  }
  EXPECT_TRUE(had_psnr_pkt);

  vpx_img_free(img);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}
#endif  // CONFIG_VP8_ENCODER && CONFIG_TEMPORAL_DENOISING

#if CONFIG_VP9_ENCODER
// Frame size needed to trigger the overflow exceeds the max buffer allowed on
// 32-bit systems defined by VPX_MAX_ALLOCABLE_MEMORY
#if VPX_ARCH_X86_64 || VPX_ARCH_AARCH64
TEST(EncodeAPI, ConfigLargeTargetBitrateVp9) {
#ifdef CHROMIUM
  GTEST_SKIP() << "Under Chromium's configuration the allocator is unable"
                  "to provide the space required for the frames below.";
#else
  constexpr int kWidth = 12383;
  constexpr int kHeight = 8192;
  constexpr auto *iface = &vpx_codec_vp9_cx_algo;
  SCOPED_TRACE(vpx_codec_iface_name(iface));
  vpx_codec_enc_cfg_t cfg = {};
  struct Encoder {
    ~Encoder() { EXPECT_EQ(vpx_codec_destroy(&ctx), VPX_CODEC_OK); }
    vpx_codec_ctx_t ctx = {};
  } enc;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  // The following setting will cause avg_frame_bandwidth in rate control to be
  // larger than INT_MAX
  cfg.rc_target_bitrate = INT_MAX;
  // Framerate 0.1 (equivalent to timebase 10) is the smallest framerate allowed
  // by libvpx
  cfg.g_timebase.den = 1;
  cfg.g_timebase.num = 10;
  EXPECT_NO_FATAL_FAILURE(InitCodec(*iface, kWidth, kHeight, &enc.ctx, &cfg))
      << "target bitrate: " << cfg.rc_target_bitrate << " framerate: "
      << static_cast<double>(cfg.g_timebase.den) / cfg.g_timebase.num;
#endif  // defined(CHROMIUM)
}
#endif  // VPX_ARCH_X86_64 || VPX_ARCH_AARCH64

// Emulates the WebCodecs VideoEncoder interface.
class VP9Encoder {
 public:
  explicit VP9Encoder(int speed)
      : speed_(speed), row_mt_(0), bit_depth_(VPX_BITS_8),
        fmt_(VPX_IMG_FMT_I420) {}
  // The image format `fmt` must not have the VPX_IMG_FMT_HIGHBITDEPTH bit set.
  // If bit_depth > 8, we will set the VPX_IMG_FMT_HIGHBITDEPTH bit before
  // passing the image format to vpx_img_alloc().
  VP9Encoder(int speed, unsigned int row_mt, vpx_bit_depth_t bit_depth,
             vpx_img_fmt_t fmt)
      : speed_(speed), row_mt_(row_mt), bit_depth_(bit_depth), fmt_(fmt) {}
  ~VP9Encoder();

  void Configure(unsigned int threads, unsigned int width, unsigned int height,
                 vpx_rc_mode end_usage, vpx_enc_deadline_t deadline);
  // If `rng` is non-null, use it to generate the image values for encoding.
  // Otherwise the midpoint of the configured bitdepth is used.
  void Encode(bool key_frame, libvpx_test::ACMRandom *rng = nullptr);

 private:
  const int speed_;
  const unsigned int row_mt_;
  const vpx_bit_depth_t bit_depth_;
  const vpx_img_fmt_t fmt_;
  bool initialized_ = false;
  vpx_codec_enc_cfg_t cfg_;
  vpx_codec_ctx_t enc_;
  int frame_index_ = 0;
  vpx_enc_deadline_t deadline_ = 0;
};

VP9Encoder::~VP9Encoder() {
  if (initialized_) {
    EXPECT_EQ(vpx_codec_destroy(&enc_), VPX_CODEC_OK);
  }
}

void VP9Encoder::Configure(unsigned int threads, unsigned int width,
                           unsigned int height, vpx_rc_mode end_usage,
                           vpx_enc_deadline_t deadline) {
  deadline_ = deadline;

  if (!initialized_) {
    ASSERT_EQ(fmt_ & VPX_IMG_FMT_HIGHBITDEPTH, 0);
    const bool high_bit_depth = bit_depth_ > VPX_BITS_8;
    const bool is_420 = fmt_ == VPX_IMG_FMT_I420;
    vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg_, /*usage=*/0),
              VPX_CODEC_OK);
    cfg_.g_threads = threads;
    // In profiles 0 and 2, only 4:2:0 format is allowed. In profiles 1 and 3,
    // all other subsampling formats are allowed. In profiles 0 and 1, only bit
    // depth 8 is allowed. In profiles 2 and 3, only bit depths 10 and 12 are
    // allowed.
    cfg_.g_profile = 2 * high_bit_depth + !is_420;
    cfg_.g_w = width;
    cfg_.g_h = height;
    cfg_.g_bit_depth = bit_depth_;
    cfg_.g_input_bit_depth = bit_depth_;
    cfg_.g_timebase.num = 1;
    cfg_.g_timebase.den = 1000 * 1000;  // microseconds
    cfg_.g_pass = VPX_RC_ONE_PASS;
    cfg_.g_lag_in_frames = 0;
    cfg_.rc_end_usage = end_usage;
    cfg_.rc_min_quantizer = 2;
    cfg_.rc_max_quantizer = 58;
    ASSERT_EQ(
        vpx_codec_enc_init(&enc_, iface, &cfg_,
                           high_bit_depth ? VPX_CODEC_USE_HIGHBITDEPTH : 0),
        VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc_, VP8E_SET_CPUUSED, speed_), VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc_, VP9E_SET_ROW_MT, row_mt_), VPX_CODEC_OK);
    initialized_ = true;
    return;
  }

  cfg_.g_threads = threads;
  cfg_.g_w = width;
  cfg_.g_h = height;
  cfg_.rc_end_usage = end_usage;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc_, &cfg_), VPX_CODEC_OK)
      << vpx_codec_error_detail(&enc_);
}

void VP9Encoder::Encode(bool key_frame, libvpx_test::ACMRandom *rng) {
  assert(initialized_);
  const vpx_codec_cx_pkt_t *pkt;
  vpx_image_t *image = CreateImage(bit_depth_, fmt_, cfg_.g_w, cfg_.g_h, rng);
  ASSERT_NE(image, nullptr);
  const vpx_enc_frame_flags_t frame_flags = key_frame ? VPX_EFLAG_FORCE_KF : 0;
  ASSERT_EQ(
      vpx_codec_encode(&enc_, image, frame_index_, 1, frame_flags, deadline_),
      VPX_CODEC_OK);
  ++frame_index_;
  vpx_codec_iter_t iter = nullptr;
  while ((pkt = vpx_codec_get_cx_data(&enc_, &iter)) != nullptr) {
    ASSERT_EQ(pkt->kind, VPX_CODEC_CX_FRAME_PKT);
  }
  vpx_img_free(image);
}

// This is a test case from clusterfuzz.
TEST(EncodeAPI, PrevMiCheckNullptr) {
  VP9Encoder encoder(0);
  encoder.Configure(0, 1554, 644, VPX_VBR, VPX_DL_REALTIME);

  // First step: encode, without forcing KF.
  encoder.Encode(false);
  // Second step: change config
  encoder.Configure(0, 1131, 644, VPX_CBR, VPX_DL_GOOD_QUALITY);
  // Third step: encode, without forcing KF
  encoder.Encode(false);
}

// This is a test case from clusterfuzz: based on b/310477034.
// Encode a few frames with multiple change config calls
// with different frame sizes.
TEST(EncodeAPI, MultipleChangeConfigResize) {
  VP9Encoder encoder(3);

  // Set initial config.
  encoder.Configure(3, 41, 1, VPX_VBR, VPX_DL_REALTIME);

  // Encode first frame.
  encoder.Encode(true);

  // Change config.
  encoder.Configure(16, 31, 1, VPX_VBR, VPX_DL_GOOD_QUALITY);

  // Change config again.
  encoder.Configure(0, 17, 1, VPX_CBR, VPX_DL_REALTIME);

  // Encode 2nd frame with new config, set delta frame.
  encoder.Encode(false);

  // Encode 3rd frame with same config, set delta frame.
  encoder.Encode(false);
}

// This is a test case from clusterfuzz: based on b/310663186.
// Encode set of frames while varying the deadline on the fly from
// good to realtime to best and back to realtime.
TEST(EncodeAPI, DynamicDeadlineChange) {
  // Use realtime speed: 5 to 9.
  VP9Encoder encoder(5);

  // Set initial config, in particular set deadline to GOOD mode.
  encoder.Configure(0, 1, 1, VPX_VBR, VPX_DL_GOOD_QUALITY);

  // Encode 1st frame.
  encoder.Encode(true);

  // Encode 2nd frame, delta frame.
  encoder.Encode(false);

  // Change config: change deadline to REALTIME.
  encoder.Configure(0, 1, 1, VPX_VBR, VPX_DL_REALTIME);

  // Encode 3rd frame with new config, set key frame.
  encoder.Encode(true);

  // Encode 4th frame with same config, delta frame.
  encoder.Encode(false);

  // Encode 5th frame with same config, key frame.
  encoder.Encode(true);

  // Change config: change deadline to BEST.
  encoder.Configure(0, 1, 1, VPX_VBR, VPX_DL_BEST_QUALITY);

  // Encode 6th frame with new config, set delta frame.
  encoder.Encode(false);

  // Change config: change deadline to REALTIME.
  encoder.Configure(0, 1, 1, VPX_VBR, VPX_DL_REALTIME);

  // Encode 7th frame with new config, set delta frame.
  encoder.Encode(false);

  // Encode 8th frame with new config, set key frame.
  encoder.Encode(true);

  // Encode 9th frame with new config, set delta frame.
  encoder.Encode(false);
}

TEST(EncodeAPI, Buganizer310340241) {
  VP9Encoder encoder(-6);

  // Set initial config, in particular set deadline to GOOD mode.
  encoder.Configure(0, 1, 1, VPX_VBR, VPX_DL_GOOD_QUALITY);

  // Encode 1st frame.
  encoder.Encode(true);

  // Encode 2nd frame, delta frame.
  encoder.Encode(false);

  // Change config: change deadline to REALTIME.
  encoder.Configure(0, 1, 1, VPX_VBR, VPX_DL_REALTIME);

  // Encode 3rd frame with new config, set key frame.
  encoder.Encode(true);
}

// This is a test case from clusterfuzz: based on b/312517065.
TEST(EncodeAPI, Buganizer312517065) {
  VP9Encoder encoder(4);
  encoder.Configure(0, 1060, 437, VPX_CBR, VPX_DL_REALTIME);
  encoder.Encode(true);
  encoder.Configure(10, 33, 437, VPX_VBR, VPX_DL_GOOD_QUALITY);
  encoder.Encode(false);
  encoder.Configure(6, 327, 269, VPX_VBR, VPX_DL_GOOD_QUALITY);
  encoder.Configure(15, 1060, 437, VPX_CBR, VPX_DL_REALTIME);
  encoder.Encode(false);
}

// This is a test case from clusterfuzz: based on b/311489136.
// Encode a few frames with multiple change config calls
// with different frame sizes.
TEST(EncodeAPI, Buganizer311489136) {
  VP9Encoder encoder(1);

  // Set initial config.
  encoder.Configure(12, 1678, 620, VPX_VBR, VPX_DL_GOOD_QUALITY);

  // Encode first frame.
  encoder.Encode(true);

  // Change config.
  encoder.Configure(3, 1678, 202, VPX_CBR, VPX_DL_GOOD_QUALITY);

  // Encode 2nd frame with new config, set delta frame.
  encoder.Encode(false);

  // Change config again.
  encoder.Configure(8, 1037, 476, VPX_CBR, VPX_DL_REALTIME);

  // Encode 3rd frame with new config, set delta frame.
  encoder.Encode(false);

  // Change config again.
  encoder.Configure(0, 580, 620, VPX_CBR, VPX_DL_GOOD_QUALITY);

  // Encode 4th frame with same config, set delta frame.
  encoder.Encode(false);
}

// This is a test case from clusterfuzz: based on b/312656387.
// Encode a few frames with multiple change config calls
// with different frame sizes.
TEST(EncodeAPI, Buganizer312656387) {
  VP9Encoder encoder(1);

  // Set initial config.
  encoder.Configure(16, 1, 1024, VPX_CBR, VPX_DL_REALTIME);

  // Change config.
  encoder.Configure(15, 1, 1024, VPX_VBR, VPX_DL_REALTIME);

  // Encode first frame.
  encoder.Encode(true);

  // Change config again.
  encoder.Configure(14, 1, 595, VPX_VBR, VPX_DL_GOOD_QUALITY);

  // Encode 2nd frame with new config.
  encoder.Encode(true);

  // Change config again.
  encoder.Configure(2, 1, 1024, VPX_VBR, VPX_DL_GOOD_QUALITY);

  // Encode 3rd frame with new config, set delta frame.
  encoder.Encode(false);
}

// This is a test case from clusterfuzz: based on b/310329177.
// Encode a few frames with multiple change config calls
// with different frame sizes.
TEST(EncodeAPI, Buganizer310329177) {
  VP9Encoder encoder(6);

  // Set initial config.
  encoder.Configure(10, 41, 1, VPX_VBR, VPX_DL_REALTIME);

  // Encode first frame.
  encoder.Encode(true);

  // Change config.
  encoder.Configure(16, 1, 1, VPX_VBR, VPX_DL_REALTIME);

  // Encode 2nd frame with new config, set delta frame.
  encoder.Encode(false);
}

// This is a test case from clusterfuzz: based on b/311394513.
// Encode a few frames with multiple change config calls
// with different frame sizes.
TEST(EncodeAPI, Buganizer311394513) {
  VP9Encoder encoder(-7);

  // Set initial config.
  encoder.Configure(0, 5, 9, VPX_VBR, VPX_DL_REALTIME);

  // Encode first frame.
  encoder.Encode(false);

  // Change config.
  encoder.Configure(5, 2, 1, VPX_VBR, VPX_DL_REALTIME);

  // Encode 2nd frame with new config.
  encoder.Encode(true);
}

TEST(EncodeAPI, Buganizer311985118) {
  VP9Encoder encoder(0);

  // Set initial config, in particular set deadline to GOOD mode.
  encoder.Configure(12, 1678, 620, VPX_VBR, VPX_DL_GOOD_QUALITY);

  // Encode 1st frame.
  encoder.Encode(false);

  // Change config: change threads and width.
  encoder.Configure(0, 1574, 620, VPX_VBR, VPX_DL_GOOD_QUALITY);

  // Change config: change threads, width and height.
  encoder.Configure(16, 837, 432, VPX_VBR, VPX_DL_GOOD_QUALITY);

  // Encode 2nd frame.
  encoder.Encode(false);
}

// This is a test case from clusterfuzz: based on b/314857577.
// Encode a few frames with multiple change config calls
// with different frame sizes.
TEST(EncodeAPI, Buganizer314857577) {
  VP9Encoder encoder(4);

  // Set initial config.
  encoder.Configure(12, 1060, 437, VPX_VBR, VPX_DL_REALTIME);

  // Encode first frame.
  encoder.Encode(false);

  // Change config.
  encoder.Configure(16, 1060, 1, VPX_CBR, VPX_DL_REALTIME);

  // Encode 2nd frame with new config.
  encoder.Encode(false);

  // Encode 3rd frame with new config.
  encoder.Encode(true);

  // Change config.
  encoder.Configure(15, 33, 437, VPX_VBR, VPX_DL_GOOD_QUALITY);

  // Encode 4th frame with new config.
  encoder.Encode(true);

  // Encode 5th frame with new config.
  encoder.Encode(false);

  // Change config.
  encoder.Configure(5, 327, 269, VPX_VBR, VPX_DL_REALTIME);

  // Change config.
  encoder.Configure(15, 1060, 437, VPX_CBR, VPX_DL_REALTIME);

  // Encode 6th frame with new config.
  encoder.Encode(false);

  // Encode 7th frame with new config.
  encoder.Encode(false);

  // Change config.
  encoder.Configure(4, 1060, 437, VPX_VBR, VPX_DL_REALTIME);

  // Encode 8th frame with new config.
  encoder.Encode(false);
}

TEST(EncodeAPI, Buganizer312875957PredBufferStride) {
  VP9Encoder encoder(-1);

  encoder.Configure(12, 1678, 620, VPX_VBR, VPX_DL_REALTIME);
  encoder.Encode(true);
  encoder.Encode(false);
  encoder.Configure(0, 456, 486, VPX_VBR, VPX_DL_REALTIME);
  encoder.Encode(true);
  encoder.Configure(0, 1678, 620, VPX_CBR, 1000000);
  encoder.Encode(false);
  encoder.Encode(false);
}

// This is a test case from clusterfuzz: based on b/311294795
// Encode a few frames with multiple change config calls
// with different frame sizes.
TEST(EncodeAPI, Buganizer311294795) {
  VP9Encoder encoder(1);

  // Set initial config.
  encoder.Configure(12, 1678, 620, VPX_VBR, VPX_DL_REALTIME);

  // Encode first frame.
  encoder.Encode(false);

  // Change config.
  encoder.Configure(16, 632, 620, VPX_VBR, VPX_DL_GOOD_QUALITY);

  // Encode 2nd frame with new config
  encoder.Encode(true);

  // Change config.
  encoder.Configure(16, 1678, 342, VPX_VBR, VPX_DL_GOOD_QUALITY);

  // Encode 3rd frame with new config.
  encoder.Encode(false);

  // Change config.
  encoder.Configure(0, 1574, 618, VPX_VBR, VPX_DL_REALTIME);
  // Encode more frames with new config.
  encoder.Encode(false);
  encoder.Encode(false);
}

// Test case to capture assert issue triggered in
// vp9_bitstream.c for good_quality, speed 1, lossless;
// See comment#22 in issue:433941753.
TEST(EncodeAPI, AssertIssueGoodQualitySpeed1Lossless) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = 1540;
  cfg.g_h = 838;
  cfg.g_profile = 0;
  cfg.g_bit_depth = VPX_BITS_8;
  cfg.g_timebase.num = 1;
  cfg.g_timebase.den = 10000;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_lag_in_frames = 0;
  cfg.rc_end_usage = VPX_VBR;
  cfg.g_threads = 1;
  cfg.rc_target_bitrate = 10000;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_LOSSLESS, 1), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 1), VPX_CODEC_OK);
  libvpx_test::RandomVideoSource video;
  video.SetSize(cfg.g_w, cfg.g_h);
  video.SetImageFormat(VPX_IMG_FMT_I420);
  video.set_limit(20);
  video.Begin();
  do {
    ASSERT_EQ(vpx_codec_encode(&enc, video.img(), video.pts(), video.duration(),
                               0, VPX_DL_GOOD_QUALITY),
              VPX_CODEC_OK);
    video.Next();
  } while (video.img() != nullptr);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

void FillPlane(uint8_t *plane, int stride, int width, int height,
               uint8_t value) {
  for (int y = 0; y < height; ++y) {
    memset(plane + y * stride, value, width);
  }
}

// Test case to capture ioc in vp9_caq_select_segment()
// in b/475394382
TEST(EncodeAPI, Buganizer475394382) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 41;
  cfg.g_h = 43;
  cfg.g_timebase.num = 1;
  cfg.g_timebase.den = 30;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_lag_in_frames = 2;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_AQ_MODE, 2), VPX_CODEC_OK);

  cfg.rc_target_bitrate = 141452;
  cfg.g_lag_in_frames = 0;
  vpx_codec_enc_config_set(&enc, &cfg);

  vpx_image_t *img =
      vpx_img_alloc(nullptr, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h, 16);
  ASSERT_NE(img, nullptr);

  FillPlane(img->planes[VPX_PLANE_Y], img->stride[VPX_PLANE_Y], cfg.g_w,
            cfg.g_h, 0x80);
  FillPlane(img->planes[VPX_PLANE_U], img->stride[VPX_PLANE_U],
            (cfg.g_w + 1) / 2, (cfg.g_h + 1) / 2, 0x40);
  FillPlane(img->planes[VPX_PLANE_V], img->stride[VPX_PLANE_V],
            (cfg.g_w + 1) / 2, (cfg.g_h + 1) / 2, 0xC0);

  static constexpr std::array<vpx_enc_frame_flags_t, 3> frame_flags = {
    VPX_EFLAG_FORCE_KF, VP8_EFLAG_NO_REF_LAST | VP8_EFLAG_NO_REF_GF, 0
  };

  int frame_idx = 0;
  for (const auto flags : frame_flags) {
    vpx_codec_encode(&enc, img, frame_idx, 1, flags, VPX_DL_GOOD_QUALITY);
    vpx_codec_iter_t iter = nullptr;
    while (vpx_codec_get_cx_data(&enc, &iter)) {
    }
    ++frame_idx;
  }

  vpx_img_free(img);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, Buganizer317105128) {
  VP9Encoder encoder(-9);
  encoder.Configure(0, 1, 1, VPX_CBR, VPX_DL_GOOD_QUALITY);
  encoder.Configure(16, 1920, 1, VPX_CBR, VPX_DL_REALTIME);
}

TEST(EncodeAPI, Buganizer319964497) {
  VP9Encoder encoder(7);
  encoder.Configure(/*threads=*/1, /*width=*/320, /*height=*/240, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/true);
  encoder.Encode(/*key_frame=*/true);
  encoder.Encode(/*key_frame=*/false);
  encoder.Configure(/*threads=*/1, /*width=*/1, /*height=*/1, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
  encoder.Configure(/*threads=*/1, /*width=*/2, /*height=*/2, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
}

TEST(EncodeAPI, Buganizer329088759RowMT0) {
  VP9Encoder encoder(8, 0, VPX_BITS_8, VPX_IMG_FMT_I444);
  encoder.Configure(/*threads=*/8, /*width=*/1686, /*height=*/398, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/true);
  encoder.Encode(/*key_frame=*/false);
  encoder.Configure(/*threads=*/0, /*width=*/1686, /*height=*/1, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/true);
  encoder.Configure(/*threads=*/0, /*width=*/1482, /*height=*/113, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/true);
  encoder.Configure(/*threads=*/0, /*width=*/881, /*height=*/59, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Configure(/*threads=*/13, /*width=*/1271, /*height=*/385, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
  encoder.Configure(/*threads=*/2, /*width=*/1, /*height=*/62, VPX_VBR,
                    VPX_DL_REALTIME);
}

TEST(EncodeAPI, Buganizer329088759RowMT1) {
  VP9Encoder encoder(8, 1, VPX_BITS_8, VPX_IMG_FMT_I444);
  encoder.Configure(/*threads=*/8, /*width=*/1686, /*height=*/398, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/true);
  encoder.Encode(/*key_frame=*/false);
  // Needs to set threads to non-zero to repro the issue.
  encoder.Configure(/*threads=*/2, /*width=*/1686, /*height=*/1, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/true);
  encoder.Configure(/*threads=*/2, /*width=*/1482, /*height=*/113, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/true);
  encoder.Configure(/*threads=*/2, /*width=*/881, /*height=*/59, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Configure(/*threads=*/13, /*width=*/1271, /*height=*/385, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
  encoder.Configure(/*threads=*/2, /*width=*/1, /*height=*/62, VPX_VBR,
                    VPX_DL_REALTIME);
}

TEST(EncodeAPI, Buganizer331086799) {
  VP9Encoder encoder(6, 1, VPX_BITS_8, VPX_IMG_FMT_I420);
  encoder.Configure(0, 1385, 1, VPX_CBR, VPX_DL_REALTIME);
  encoder.Configure(0, 1, 1, VPX_VBR, VPX_DL_REALTIME);
  encoder.Encode(false);
  encoder.Configure(16, 1385, 1, VPX_VBR, VPX_DL_GOOD_QUALITY);
  encoder.Encode(false);
  encoder.Encode(false);
  encoder.Configure(0, 1, 1, VPX_CBR, VPX_DL_REALTIME);
  encoder.Encode(true);
}

TEST(EncodeAPI, Buganizer331108729) {
  VP9Encoder encoder(1, 1, VPX_BITS_8, VPX_IMG_FMT_I422);
  encoder.Configure(0, 1919, 260, VPX_VBR, VPX_DL_REALTIME);
  encoder.Configure(9, 440, 1, VPX_CBR, VPX_DL_GOOD_QUALITY);
  encoder.Encode(true);
  encoder.Configure(8, 1919, 260, VPX_VBR, VPX_DL_REALTIME);
  encoder.Encode(false);
}

TEST(EncodeAPI, Buganizer331108922BitDepth8) {
  VP9Encoder encoder(9, 1, VPX_BITS_8, VPX_IMG_FMT_I420);
  encoder.Configure(/*threads=*/1, /*width=*/1, /*height=*/1080, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
  encoder.Configure(/*threads=*/0, /*width=*/1, /*height=*/1080, VPX_CBR,
                    VPX_DL_GOOD_QUALITY);
  encoder.Configure(/*threads=*/16, /*width=*/1, /*height=*/394, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
  encoder.Encode(/*key_frame=*/true);
  encoder.Configure(/*threads=*/16, /*width=*/1, /*height=*/798, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
}

// Encode some frames, flip from BEST_QUALITY to REALTIME after 2 frames.
// This test is taken from the code snippet in issue:441668134.
TEST(EncodeAPI, Buganizer441668134) {
  // Get VP9 encoder interface.
  vpx_codec_iface_t *iface = vpx_codec_vp9_cx();
  // Initialize encoder configuration with default values.
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_lag_in_frames = 0;
  cfg.rc_max_quantizer = 0;
  unsigned long init_flags = 0;
  vpx_codec_ctx_t ctx;
  ASSERT_EQ(vpx_codec_enc_init(&ctx, iface, &cfg, init_flags), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control_(&ctx, VP8E_SET_CPUUSED, 9), 0);
  ASSERT_EQ(vpx_codec_control_(&ctx, VP9E_SET_DELTA_Q_UV, -15), 0);
  // Image allocation.
  vpx_img_fmt_t img_fmt = VPX_IMG_FMT_I420;
  vpx_image_t *img = vpx_img_alloc(nullptr, img_fmt, cfg.g_w, cfg.g_h, 32);
  for (unsigned int y = 0; y < img->d_h; y++) {
    for (unsigned int x = 0; x < img->d_w; x++) {
      img->planes[0][y * img->stride[0] + x] = ((x ^ y) * 127) & 0xFF;
    }
  }
  const unsigned int uv_height = (img->d_h + 1) >> 1;
  for (int i : { VPX_PLANE_U, VPX_PLANE_V }) {
    memset(img->planes[i], 0, img->stride[i] * uv_height);
  }
  // Encode some frames.
  int num_frames = 6;
  static constexpr int kChoices[6] = { 1, 1, 0, 0, 0, 0 };
  for (int frame = 0; frame < num_frames; frame++) {
    vpx_enc_deadline_t deadline = VPX_DL_REALTIME;
    uint8_t dl_choice = kChoices[frame];
    if (dl_choice == 1) deadline = VPX_DL_BEST_QUALITY;
    // Encode frame.
    ASSERT_EQ(vpx_codec_encode(&ctx, img, frame, 1, 0, deadline), VPX_CODEC_OK);
  }
  vpx_img_free(img);
  vpx_codec_destroy(&ctx);
}

// Encode a few frames, with realtime mode and tile_rows set to 1,
// with row-mt enabled. This triggers an assertion in vp9_bitstream.c (in
// function write_modes()), as in the issue:442105459. In this test it happens
// on very first encoded frame since lag_in_frames = 0. Issue is due to enabling
// TILE_ROWS, with number of tile_rows more than the number of superblocks.
// This test sets 2 tile_rows with height corresponding to 1 superblock (sb).
TEST(EncodeAPI, Buganizer442105459_2RowTiles) {
  // Initialize VP9 encoder interface
  vpx_codec_iface_t *iface = vpx_codec_vp9_cx();
  // Get default encoder configuration
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  // Configure encoder
  cfg.g_w = 946u;
  cfg.g_h = 64u;  // 1 sb row, 2 tile_rows set below.
  cfg.g_threads = 1;
  cfg.g_profile = 0;
  cfg.g_bit_depth = VPX_BITS_8;
  // Rate control targeting deeper encoding paths
  cfg.rc_target_bitrate = 100;
  cfg.rc_min_quantizer = 0;
  cfg.rc_max_quantizer = 0;
  cfg.rc_end_usage = VPX_VBR;
  cfg.ss_number_layers = 1;
  cfg.g_lag_in_frames = 0;
  // Initialize encoder context
  vpx_codec_ctx_t ctx;
  ASSERT_EQ(vpx_codec_enc_init(&ctx, iface, &cfg, 0), VPX_CODEC_OK);
  // Set control parameters
  vpx_codec_control_(&ctx, VP8E_SET_CPUUSED, -5);
  vpx_codec_control_(&ctx, VP9E_SET_TILE_ROWS, 1);
  vpx_codec_control_(&ctx, VP9E_SET_TILE_COLUMNS, 1);
  vpx_codec_control_(&ctx, VP9E_SET_ROW_MT, 1);
  // Image format selection
  vpx_img_fmt_t img_fmt = VPX_IMG_FMT_I420;
  // Allocate image with varied alignment
  vpx_image_t *img = vpx_img_alloc(nullptr, img_fmt, cfg.g_w, cfg.g_h, 1);
  for (unsigned int y = 0; y < img->d_h; y++) {
    for (unsigned int x = 0; x < img->d_w; x++) {
      img->planes[0][y * img->stride[0] + x] = ((x ^ y) * 127) & 0xFF;
    }
  }
  const unsigned int uv_height = (img->d_h + 1) >> 1;
  for (int i : { VPX_PLANE_U, VPX_PLANE_V }) {
    memset(img->planes[i], 0, img->stride[i] * uv_height);
  }
  // Encode with dynamic configuration changes
  int num_frames = 2;
  // Per-frame constants captured from the original run (indices consumed per
  // frame)
  const vpx_codec_pts_t frame_pts_mul[] = { 33333UL, 33333UL };
  const unsigned long frame_durations[] = { 33333UL, 33333UL };
  const vpx_enc_deadline_t frame_deadlines[] = { VPX_DL_REALTIME,
                                                 VPX_DL_REALTIME };
  for (int frame = 0; frame < num_frames; frame++) {
    // Encode frame
    vpx_codec_pts_t pts = frame * frame_pts_mul[frame];
    unsigned long duration = frame_durations[frame];
    vpx_enc_deadline_t deadline = frame_deadlines[frame];
    ASSERT_EQ(vpx_codec_encode(&ctx, img, pts, duration, /*flags*/ 0, deadline),
              VPX_CODEC_OK);
  }
  // Flush encoder.
  ASSERT_EQ(vpx_codec_encode(&ctx, nullptr, 0, 0, 0, VPX_DL_REALTIME), 0);
  // Get remaining data
  vpx_codec_iter_t iter = nullptr;
  while (vpx_codec_get_cx_data(&ctx, &iter) != nullptr) {
    // Process remaining packets
  }
  vpx_img_free(img);
  vpx_codec_destroy(&ctx);
}

// Encode a few frames, with realtime mode and tile_rows set to 1,
// with row-mt enabled. This triggers an assertion in vp9_bitstream.c (in
// function write_modes()), as in the issue:442105459. In this test it happens
// on very first encoded frame since lag_in_frames = 0. Issue is due to enabling
// TILE_ROWS, with number of tile_rows more than the number of superblocks.
// This test sets 4 tile_rows with height corresponding to 3 superblocks.
TEST(EncodeAPI, Buganizer442105459_4RowTiles) {
  // Initialize VP9 encoder interface
  vpx_codec_iface_t *iface = vpx_codec_vp9_cx();
  // Get default encoder configuration
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  // Configure encoder
  cfg.g_w = 946u;
  cfg.g_h = 192u;  // 3 sb rows, 4 tile_rows set below.
  cfg.g_threads = 1;
  cfg.g_profile = 0;
  cfg.g_bit_depth = VPX_BITS_8;
  // Rate control targeting deeper encoding paths
  cfg.rc_target_bitrate = 100;
  cfg.rc_min_quantizer = 0;
  cfg.rc_max_quantizer = 0;
  cfg.rc_end_usage = VPX_VBR;
  cfg.ss_number_layers = 1;
  cfg.g_lag_in_frames = 0;
  // Initialize encoder context
  vpx_codec_ctx_t ctx;
  ASSERT_EQ(vpx_codec_enc_init(&ctx, iface, &cfg, 0), VPX_CODEC_OK);
  // Set control parameters
  vpx_codec_control_(&ctx, VP8E_SET_CPUUSED, -5);
  vpx_codec_control_(&ctx, VP9E_SET_TILE_ROWS, 2);
  vpx_codec_control_(&ctx, VP9E_SET_TILE_COLUMNS, 1);
  vpx_codec_control_(&ctx, VP9E_SET_ROW_MT, 1);
  // Image format selection
  vpx_img_fmt_t img_fmt = VPX_IMG_FMT_I420;
  // Allocate image with varied alignment
  vpx_image_t *img = vpx_img_alloc(nullptr, img_fmt, cfg.g_w, cfg.g_h, 1);
  for (unsigned int y = 0; y < img->d_h; y++) {
    for (unsigned int x = 0; x < img->d_w; x++) {
      img->planes[0][y * img->stride[0] + x] = ((x ^ y) * 127) & 0xFF;
    }
  }
  const unsigned int uv_height = (img->d_h + 1) >> 1;
  for (int i : { VPX_PLANE_U, VPX_PLANE_V }) {
    memset(img->planes[i], 0, img->stride[i] * uv_height);
  }
  // Encode with dynamic configuration changes
  int num_frames = 2;
  // Per-frame constants captured from the original run (indices consumed per
  // frame)
  const vpx_codec_pts_t frame_pts_mul[] = { 33333UL, 33333UL };
  const unsigned long frame_durations[] = { 33333UL, 33333UL };
  const vpx_enc_deadline_t frame_deadlines[] = { VPX_DL_REALTIME,
                                                 VPX_DL_REALTIME };
  for (int frame = 0; frame < num_frames; frame++) {
    // Encode frame
    vpx_codec_pts_t pts = frame * frame_pts_mul[frame];
    unsigned long duration = frame_durations[frame];
    vpx_enc_deadline_t deadline = frame_deadlines[frame];
    ASSERT_EQ(vpx_codec_encode(&ctx, img, pts, duration, /*flags*/ 0, deadline),
              VPX_CODEC_OK);
  }
  // Flush encoder.
  ASSERT_EQ(vpx_codec_encode(&ctx, nullptr, 0, 0, 0, VPX_DL_REALTIME), 0);
  // Get remaining data
  vpx_codec_iter_t iter = nullptr;
  while (vpx_codec_get_cx_data(&ctx, &iter) != nullptr) {
    // Process remaining packets
  }
  vpx_img_free(img);
  vpx_codec_destroy(&ctx);
}

#if CONFIG_VP9_HIGHBITDEPTH
TEST(EncodeAPI, Buganizer329674887RowMT0BitDepth12) {
  VP9Encoder encoder(8, 0, VPX_BITS_12, VPX_IMG_FMT_I444);
  encoder.Configure(/*threads=*/2, /*width=*/1030, /*height=*/583, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/true);
  encoder.Configure(/*threads=*/0, /*width=*/1030, /*height=*/1, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/true);
  encoder.Configure(/*threads=*/0, /*width=*/548, /*height=*/322, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
  encoder.Configure(/*threads=*/16, /*width=*/24, /*height=*/583, VPX_CBR,
                    VPX_DL_GOOD_QUALITY);
}

TEST(EncodeAPI, Buganizer329179808RowMT0BitDepth10) {
  VP9Encoder encoder(4, 0, VPX_BITS_10, VPX_IMG_FMT_I444);
  encoder.Configure(/*threads=*/16, /*width=*/1488, /*height=*/5, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/true);
  encoder.Configure(/*threads=*/16, /*width=*/839, /*height=*/1, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
  encoder.Configure(/*threads=*/11, /*width=*/657, /*height=*/5, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
}

TEST(EncodeAPI, Buganizer329179808RowMT1BitDepth10) {
  VP9Encoder encoder(4, 1, VPX_BITS_10, VPX_IMG_FMT_I444);
  encoder.Configure(/*threads=*/16, /*width=*/1488, /*height=*/5, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/true);
  encoder.Configure(/*threads=*/16, /*width=*/839, /*height=*/1, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
  encoder.Configure(/*threads=*/11, /*width=*/657, /*height=*/5, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
}

TEST(EncodeAPI, Buganizer331108922BitDepth12) {
  VP9Encoder encoder(9, 1, VPX_BITS_12, VPX_IMG_FMT_I444);
  encoder.Configure(/*threads=*/1, /*width=*/1, /*height=*/1080, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
  encoder.Configure(/*threads=*/0, /*width=*/1, /*height=*/1080, VPX_CBR,
                    VPX_DL_GOOD_QUALITY);
  encoder.Configure(/*threads=*/16, /*width=*/1, /*height=*/394, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
  encoder.Encode(/*key_frame=*/true);
  encoder.Configure(/*threads=*/16, /*width=*/1, /*height=*/798, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false);
}

TEST(EncodeAPI, InvalidInputRange) {
  constexpr int kWidth = 64;
  constexpr int kHeight = 64;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(vpx_codec_vp9_cx(), &cfg,
                                         /*usage=*/0),
            VPX_CODEC_OK);
  cfg.g_w = kWidth;
  cfg.g_h = kHeight;

  std::unique_ptr<vpx_image_t, decltype(&vpx_img_free)> image(
      vpx_img_alloc(nullptr, VPX_IMG_FMT_I42016, cfg.g_w, cfg.g_h, 0),
      &vpx_img_free);
  vpx_image_t *img = image.get();
  ASSERT_NE(img, nullptr);

  for (const auto bitdepth : { VPX_BITS_8, VPX_BITS_10, VPX_BITS_12 }) {
    cfg.g_profile = (bitdepth == VPX_BITS_8) ? 0 : 2;
    cfg.g_bit_depth = bitdepth;

    // A value that's slightly over the max is used to ensure when the range is
    // not checked an encode won't produce any integer overflows. Values
    // outside of the valid range are not supported, so overflows will be
    // ignored in that case.
    const int val = 1 << bitdepth;
    for (const int plane : { VPX_PLANE_Y, VPX_PLANE_U, VPX_PLANE_V }) {
      const int width = (plane == VPX_PLANE_Y) ? img->d_w : (img->d_w + 1) / 2;
      const int height = (plane == VPX_PLANE_Y) ? img->d_h : (img->d_h + 1) / 2;
      uint8_t *p = img->planes[plane];
      for (int y = 0; y < height; ++y) {
        vpx_memset16(p, val, width);
        p += img->stride[plane];
      }
    }

    vpx_codec_ctx_t enc;
    ASSERT_EQ(vpx_codec_enc_init(&enc, vpx_codec_vp9_cx(), &cfg,
                                 VPX_CODEC_USE_HIGHBITDEPTH),
              VPX_CODEC_OK);

    for (int check_input_range = 0; check_input_range <= 1;
         ++check_input_range) {
      EXPECT_EQ(vpx_codec_control(&enc, VP9E_SET_VALIDATE_HBD_INPUT,
                                  check_input_range),
                VPX_CODEC_OK);

      EXPECT_EQ(vpx_codec_encode(&enc, img, /*pts=*/0, /*duration=*/1,
                                 /*flags=*/0, VPX_DL_REALTIME),
                check_input_range ? VPX_CODEC_INVALID_PARAM : VPX_CODEC_OK)
          << "Error: " << vpx_codec_error_detail(&enc)
          << ", bitdepth: " << bitdepth
          << ", check_input_range: " << check_input_range;
    }

    EXPECT_EQ(vpx_codec_encode(&enc, /*img=*/nullptr, /*pts=*/0, /*duration=*/0,
                               /*flags=*/0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    EXPECT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
  }
}
#endif  // CONFIG_VP9_HIGHBITDEPTH

TEST(EncodeAPI, VP9GlobalHeaders) {
  constexpr int kWidth = 320;
  constexpr int kHeight = 240;

  libvpx_test::DummyVideoSource video;
  video.SetSize(kWidth, kHeight);

#if CONFIG_VP9_HIGHBITDEPTH
  const int profiles[] = { 0, 1, 2, 3 };
#else
  const int profiles[] = { 0, 1 };
#endif
  char str[80];
  for (const int profile : profiles) {
    std::vector<vpx_bit_depth_t> bitdepths;
    std::vector<vpx_img_fmt_t> formats;
    switch (profile) {
      case 0:
        bitdepths = { VPX_BITS_8 };
        formats = { VPX_IMG_FMT_I420 };
        break;
      case 1:
        bitdepths = { VPX_BITS_8 };
        formats = { VPX_IMG_FMT_I422, VPX_IMG_FMT_I444 };
        break;
#if CONFIG_VP9_HIGHBITDEPTH
      case 2:
        bitdepths = { VPX_BITS_10, VPX_BITS_12 };
        formats = { VPX_IMG_FMT_I42016 };
        break;
      case 3:
        bitdepths = { VPX_BITS_10, VPX_BITS_12 };
        formats = { VPX_IMG_FMT_I42216, VPX_IMG_FMT_I44416 };
        break;
#endif
    }

    for (const auto format : formats) {
      for (const auto bitdepth : bitdepths) {
        snprintf(str, sizeof(str), "profile: %d bitdepth: %d format: %d",
                 profile, bitdepth, format);
        SCOPED_TRACE(str);

        vpx_codec_enc_cfg_t cfg = {};
        struct Encoder {
          ~Encoder() { EXPECT_EQ(vpx_codec_destroy(&ctx), VPX_CODEC_OK); }
          vpx_codec_ctx_t ctx = {};
        } enc;
        vpx_codec_ctx_t *const ctx = &enc.ctx;

        ASSERT_EQ(vpx_codec_enc_config_default(vpx_codec_vp9_cx(), &cfg, 0),
                  VPX_CODEC_OK);
        cfg.g_w = kWidth;
        cfg.g_h = kHeight;
        cfg.g_lag_in_frames = 0;
        cfg.g_pass = VPX_RC_ONE_PASS;
        cfg.g_profile = profile;
        cfg.g_bit_depth = bitdepth;
        ASSERT_EQ(
            vpx_codec_enc_init(ctx, vpx_codec_vp9_cx(), &cfg,
                               bitdepth == 8 ? 0 : VPX_CODEC_USE_HIGHBITDEPTH),
            VPX_CODEC_OK);
        ASSERT_EQ(vpx_codec_control_(ctx, VP8E_SET_CPUUSED, 2), VPX_CODEC_OK);
        ASSERT_EQ(vpx_codec_control_(ctx, VP9E_SET_TARGET_LEVEL, 62),
                  VPX_CODEC_OK);

        vpx_fixed_buf_t *global_headers = vpx_codec_get_global_headers(ctx);
        EXPECT_NE(global_headers, nullptr);
        EXPECT_EQ(global_headers->sz, size_t{ 9 });

        video.SetImageFormat(format);
        video.Begin();
        EXPECT_EQ(
            vpx_codec_encode(ctx, video.img(), video.pts(), video.duration(),
                             /*flags=*/0, VPX_DL_GOOD_QUALITY),
            VPX_CODEC_OK)
            << vpx_codec_error_detail(ctx);

        global_headers = vpx_codec_get_global_headers(ctx);
        EXPECT_NE(global_headers, nullptr);
        EXPECT_EQ(global_headers->sz, size_t{ 12 });
        uint8_t chroma_subsampling;
        if ((format & VPX_IMG_FMT_I420) == VPX_IMG_FMT_I420) {
          chroma_subsampling = 1;
        } else if ((format & VPX_IMG_FMT_I422) == VPX_IMG_FMT_I422) {
          chroma_subsampling = 2;
        } else {  // VPX_IMG_FMT_I444
          chroma_subsampling = 3;
        }
        const uint8_t expected_headers[] = { 1,
                                             1,
                                             static_cast<uint8_t>(profile),
                                             2,
                                             1,
                                             /*level,*/ 3,
                                             1,
                                             static_cast<uint8_t>(bitdepth),
                                             4,
                                             1,
                                             chroma_subsampling };
        const uint8_t *actual_headers =
            reinterpret_cast<const uint8_t *>(global_headers->buf);
        for (int i = 0; i < 5; ++i) {
          EXPECT_EQ(expected_headers[i], actual_headers[i]) << "index: " << i;
        }
        EXPECT_NE(actual_headers[6], 0);  // level
        for (int i = 5; i < 11; ++i) {
          EXPECT_EQ(expected_headers[i], actual_headers[i + 1])
              << "index: " << i + 1;
        }
      }
    }
  }
}

TEST(EncodeAPI, AomediaIssue3509VbrMinSection2PercentVP9) {
  // Initialize libvpx encoder.
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 1920;
  cfg.g_h = 1080;
  cfg.g_lag_in_frames = 0;
  cfg.rc_target_bitrate = 1000000;
  // Set this to more than 1 percent to cause a signed integer overflow in the
  // multiplication rc->avg_frame_bandwidth * oxcf->rc_cfg.vbrmin_section in
  // vp9_rc_update_framerate() if the multiplication is done in the `int` type.
  cfg.rc_2pass_vbr_minsection_pct = 2;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  // Create input image.
  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);

  // Encode frame.
  // `duration` can go as high as 300, but the UBSan error is gone if
  // `duration` is 301 or higher.
  ASSERT_EQ(
      vpx_codec_encode(&enc, image, 0, /*duration=*/300, 0, VPX_DL_REALTIME),
      VPX_CODEC_OK);

  // Free resources.
  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, AomediaIssue3509VbrMinSection101PercentVP9) {
  // Initialize libvpx encoder.
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 1920;
  cfg.g_h = 1080;
  cfg.g_lag_in_frames = 0;
  cfg.rc_target_bitrate = 1000000;
  // Set this to more than 100 percent to cause an error when vbr_min_bits is
  // cast to `int` in vp9_rc_update_framerate() if vbr_min_bits is not clamped
  // to INT_MAX.
  cfg.rc_2pass_vbr_minsection_pct = 101;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  // Create input image.
  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);

  // Encode frame.
  // `duration` can go as high as 300, but the UBSan error is gone if
  // `duration` is 301 or higher.
  ASSERT_EQ(
      vpx_codec_encode(&enc, image, 0, /*duration=*/300, 0, VPX_DL_REALTIME),
      VPX_CODEC_OK);

  // Free resources.
  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, Chromium352414650) {
  // Initialize libvpx encoder.
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 1024;
  cfg.g_h = 1024;
  cfg.g_profile = 0;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_lag_in_frames = 0;
  cfg.rc_max_quantizer = 58;
  cfg.rc_min_quantizer = 2;
  cfg.g_threads = 4;
  cfg.rc_resize_allowed = 0;
  cfg.rc_dropframe_thresh = 0;
  cfg.g_timebase.num = 1;
  cfg.g_timebase.den = 1000000;
  cfg.kf_min_dist = 0;
  cfg.kf_max_dist = 10000;
  cfg.rc_end_usage = VPX_CBR;
  cfg.rc_target_bitrate = 754974;
  cfg.ts_number_layers = 3;
  cfg.ts_periodicity = 4;
  cfg.ts_layer_id[0] = 0;
  cfg.ts_layer_id[1] = 2;
  cfg.ts_layer_id[2] = 1;
  cfg.ts_layer_id[3] = 2;
  cfg.ts_rate_decimator[0] = 4;
  cfg.ts_rate_decimator[1] = 2;
  cfg.ts_rate_decimator[2] = 1;
  cfg.layer_target_bitrate[0] = 2147483;
  cfg.layer_target_bitrate[1] = 3006476;
  cfg.layer_target_bitrate[2] = 4294967;
  cfg.temporal_layering_mode = VP9E_TEMPORAL_LAYERING_MODE_0212;
  cfg.g_error_resilient = VPX_ERROR_RESILIENT_DEFAULT;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 7), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_TILE_COLUMNS, 2), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_ROW_MT, 1), VPX_CODEC_OK);

  vpx_svc_extra_cfg_t svc_cfg = {};
  svc_cfg.max_quantizers[0] = svc_cfg.max_quantizers[1] =
      svc_cfg.max_quantizers[2] = 58;
  svc_cfg.min_quantizers[0] = svc_cfg.min_quantizers[1] =
      svc_cfg.min_quantizers[2] = 2;
  svc_cfg.scaling_factor_num[0] = svc_cfg.scaling_factor_num[1] =
      svc_cfg.scaling_factor_num[2] = 1;
  svc_cfg.scaling_factor_den[0] = svc_cfg.scaling_factor_den[1] =
      svc_cfg.scaling_factor_den[2] = 1;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_AQ_MODE, 3), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_STATIC_THRESHOLD, 1),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_COLOR_SPACE, VPX_CS_SMPTE_170),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_COLOR_RANGE, VPX_CR_STUDIO_RANGE),
            VPX_CODEC_OK);

  // Create input image.
  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);

  // Encode frame.
  ASSERT_EQ(vpx_codec_encode(&enc, image, 0, /*duration=*/500000,
                             VPX_EFLAG_FORCE_KF, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  // Free resources.
  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, PerFramePsnrNotSupportedWithLagInFrames) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_NE(cfg.g_lag_in_frames, 0u);

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);

  vpx_enc_frame_flags_t psnr_flags = VPX_EFLAG_CALCULATE_PSNR;
  ASSERT_EQ(vpx_codec_encode(&enc, image, /*pts=*/0, /*duration=*/1, psnr_flags,
                             VPX_DL_REALTIME),
            VPX_CODEC_INCAPABLE);

  // Free resources.
  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, Buganizer487259772ScaledRefs) {
  libvpx_test::ACMRandom rng;
  VP9Encoder encoder(/*speed=*/7, /*row_mt=*/0, VPX_BITS_8, VPX_IMG_FMT_I420);
  encoder.Configure(/*threads=*/1, /*width=*/478, /*height=*/755, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Configure(/*threads=*/1, /*width=*/387, /*height=*/438, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false, &rng);
  encoder.Encode(/*key_frame=*/true, &rng);
  encoder.Encode(/*key_frame=*/false, &rng);
  encoder.Encode(/*key_frame=*/false, &rng);

  encoder.Configure(/*threads=*/1, /*width=*/341, /*height=*/655, VPX_VBR,
                    VPX_DL_REALTIME);
  encoder.Encode(/*key_frame=*/false, &rng);
  encoder.Encode(/*key_frame=*/false, &rng);
}

#if CONFIG_VP9_HIGHBITDEPTH
// This test uses source input based on the issue: 488585490,
// which is invalid for 10 bit. This test checks that the
// encoder correctly returns VPX_CODEC_INVALID_PARAM.
TEST(EncodeAPI, Buganizer488585490CostTableOverflow) {
  // Initialize libvpx encoder.
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, /*usage=*/0),
            VPX_CODEC_OK);

  cfg.g_w = 149;
  cfg.g_h = 48;
  cfg.g_profile = 3;
  cfg.g_bit_depth = VPX_BITS_10;
  cfg.g_input_bit_depth = 10;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_lag_in_frames = 0;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, VPX_CODEC_USE_HIGHBITDEPTH),
            VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 7), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_LOSSLESS, 1), VPX_CODEC_OK);

  libvpx_test::YUVVideoSource video(
      "repro-b488585490.yuv", VPX_IMG_FMT_I44416, cfg.g_w, cfg.g_h,
      /*rate_numerator=*/1, /*rate_denominator=*/30, /*start=*/0, /*limit=*/1);
  video.Begin();
  ASSERT_EQ(vpx_codec_encode(&enc, video.img(), video.pts(), /*duration=*/66666,
                             /*flags=*/0, VPX_DL_REALTIME),
            VPX_CODEC_INVALID_PARAM);

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

void TestEncoderImageMismatch(bool use_highbitdepth) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 180;
  cfg.g_h = 68;
  cfg.g_lag_in_frames = 0;

  vpx_img_fmt_t img_fmt;
  vpx_codec_flags_t flags = 0;

  if (use_highbitdepth) {
    cfg.g_profile = 2;
    cfg.g_bit_depth = VPX_BITS_10;
    flags = VPX_CODEC_USE_HIGHBITDEPTH;
    img_fmt = VPX_IMG_FMT_I420;
  } else {
    cfg.g_profile = 0;
    flags = 0;
    img_fmt = VPX_IMG_FMT_I42016;
  }

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, flags), VPX_CODEC_OK);

  vpx_image_t *img = vpx_img_alloc(nullptr, img_fmt, cfg.g_w, cfg.g_h, 1);
  ASSERT_NE(img, nullptr);

  ASSERT_EQ(vpx_codec_encode(&enc, img, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_INVALID_PARAM);

  vpx_img_free(img);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, HighbdEncoderI420ImageMismatch) {
  TestEncoderImageMismatch(true);
}

TEST(EncodeAPI, NonHighbdEncoderI42016ImageMismatch) {
  TestEncoderImageMismatch(false);
}

// Verifies that validate_img() rejects high bit-depth images whose plane
// pointers or byte strides are not 2-byte aligned.
// Bug: 578678096
TEST(EncodeAPI, HighbdMisalignedPlanesAndStrides) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, /*usage=*/0),
            VPX_CODEC_OK);

  const unsigned int kWidth = 72;
  const unsigned int kHeight = 72;
  const int kStride = 256;
  cfg.g_w = kWidth;
  cfg.g_h = kHeight;
  cfg.g_profile = 2;
  cfg.g_bit_depth = VPX_BITS_10;
  cfg.g_input_bit_depth = 10;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_lag_in_frames = 0;
  cfg.rc_end_usage = VPX_Q;
  cfg.rc_min_quantizer = 0;
  cfg.rc_max_quantizer = 0;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, VPX_CODEC_USE_HIGHBITDEPTH),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 6), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CQ_LEVEL, 0), VPX_CODEC_OK);

  std::vector<uint8_t> buf(kStride * kHeight * 3 + 16, 0);
  // Ensure base is 2-byte aligned so base + 1 is guaranteed to be odd and
  // base + 2 is guaranteed to be even.
  uint8_t *base = buf.data();
  if (reinterpret_cast<uintptr_t>(base) & 1) {
    ++base;
  }

  // Populate a 4x4 checkerboard pattern of [0x00, 0x7F] / [0x00, 0x80] in the
  // right-most 8x8 column. At base + 1 (odd), these 16-bit little-endian words
  // are 0x007F / 0x0080 (< 1024); at base + 0 (even), they are 0x7F00 / 0x8000.
  for (unsigned int y = 0; y < kHeight; ++y) {
    for (unsigned int x = 64; x < kWidth; ++x) {
      const size_t idx = y * kStride + x * 2;
      const bool sx = (x & 3) < 2;
      const bool sy = (y & 3) < 2;
      base[idx] = 0x00;
      base[idx + 1] = (sx ^ sy) ? 0x80 : 0x7F;
    }
  }

  vpx_image_t img;
  memset(&img, 0, sizeof(img));
  ASSERT_EQ(vpx_img_wrap(&img, VPX_IMG_FMT_I42016, kWidth, kHeight, 1, base),
            &img);
  uint8_t *const aligned_y = base + 2;
  uint8_t *const aligned_u = base + kStride * kHeight + 2;
  uint8_t *const aligned_v = base + kStride * kHeight * 2 + 2;
  auto reset_valid_img = [&]() {
    img.planes[VPX_PLANE_Y] = aligned_y;
    img.planes[VPX_PLANE_U] = aligned_u;
    img.planes[VPX_PLANE_V] = aligned_v;
    img.stride[VPX_PLANE_Y] = kStride;
    img.stride[VPX_PLANE_U] = kStride;
    img.stride[VPX_PLANE_V] = kStride;
  };

  // 1. Odd plane pointers on Y, U, or V must be rejected.
  for (int plane = 0; plane < 3; ++plane) {
    reset_valid_img();
    img.planes[plane] -= 1;  // Odd byte address.
    EXPECT_EQ(vpx_codec_encode(&enc, &img, /*pts=*/0, /*duration=*/1,
                               /*flags=*/VPX_EFLAG_FORCE_KF, VPX_DL_REALTIME),
              VPX_CODEC_INVALID_PARAM);
  }

  // 2. Odd byte strides on Y or U/V must be rejected.
  reset_valid_img();
  img.stride[VPX_PLANE_Y] = kStride + 1;
  EXPECT_EQ(vpx_codec_encode(&enc, &img, /*pts=*/0, /*duration=*/1,
                             /*flags=*/VPX_EFLAG_FORCE_KF, VPX_DL_REALTIME),
            VPX_CODEC_INVALID_PARAM);

  reset_valid_img();
  img.stride[VPX_PLANE_U] = kStride + 1;
  img.stride[VPX_PLANE_V] = kStride + 1;
  EXPECT_EQ(vpx_codec_encode(&enc, &img, /*pts=*/0, /*duration=*/1,
                             /*flags=*/VPX_EFLAG_FORCE_KF, VPX_DL_REALTIME),
            VPX_CODEC_INVALID_PARAM);

  // 3. Even with VP9E_SET_VALIDATE_HBD_INPUT disabled, odd plane pointers and
  // strides must still be rejected because CONVERT_TO_BYTEPTR and stride >>= 1
  // require 2-byte alignment.
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_VALIDATE_HBD_INPUT, 0),
            VPX_CODEC_OK);
  reset_valid_img();
  img.planes[VPX_PLANE_Y] -= 1;
  EXPECT_EQ(vpx_codec_encode(&enc, &img, /*pts=*/0, /*duration=*/1,
                             /*flags=*/VPX_EFLAG_FORCE_KF, VPX_DL_REALTIME),
            VPX_CODEC_INVALID_PARAM);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_VALIDATE_HBD_INPUT, 1),
            VPX_CODEC_OK);

  // 4. At the 2-byte aligned address (base + 2), the crafted bytes read as
  // 0x7F00 / 0x8000 (>= 1024) and are rejected by validate_hbd_input.
  // Moving the valid 10-bit samples (0x007F / 0x0080) to the 2-byte aligned
  // plane address allows the frame to encode cleanly.
  reset_valid_img();
  EXPECT_EQ(vpx_codec_encode(&enc, &img, /*pts=*/0, /*duration=*/1,
                             /*flags=*/VPX_EFLAG_FORCE_KF, VPX_DL_REALTIME),
            VPX_CODEC_INVALID_PARAM);

  memmove(base, base + 1, kStride * kHeight * 3);
  reset_valid_img();
  EXPECT_EQ(vpx_codec_encode(&enc, &img, /*pts=*/0, /*duration=*/1,
                             /*flags=*/VPX_EFLAG_FORCE_KF, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}
#endif

TEST(EncodeAPI, SvcTestInvalidInputs) {
  // Initialize libvpx encoder.
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = 1280;
  cfg.g_h = 720;
  cfg.g_profile = 0;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_timebase.num = 1;
  cfg.g_timebase.den = 1000;
  cfg.g_lag_in_frames = 0;
  cfg.rc_max_quantizer = 58;
  cfg.rc_min_quantizer = 2;
  cfg.ss_number_layers = 2;
  cfg.ts_number_layers = 2;
  cfg.ts_periodicity = 2;
  cfg.ts_layer_id[0] = 0;
  cfg.ts_layer_id[1] = 1;
  cfg.ts_rate_decimator[0] = 2;
  cfg.ts_rate_decimator[1] = 1;
  cfg.layer_target_bitrate[0] = 100;
  cfg.layer_target_bitrate[1] = 200;
  cfg.layer_target_bitrate[2] = 300;
  cfg.layer_target_bitrate[3] = 400;
  cfg.rc_target_bitrate = 700;
  // Multi-layer encoding is only supported for one-pass.
  cfg.g_pass = VPX_RC_FIRST_PASS;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_INVALID_PARAM);
  cfg.g_pass = VPX_RC_LAST_PASS;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_INVALID_PARAM);
  cfg.g_pass = VPX_RC_ONE_PASS;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  vpx_svc_extra_cfg_t svc_cfg = {};
  svc_cfg.scaling_factor_num[0] = 1;
  svc_cfg.scaling_factor_den[0] = 2;
  svc_cfg.scaling_factor_num[1] = 1;
  svc_cfg.scaling_factor_den[1] = 1;
  for (unsigned int i = 0; i < cfg.ss_number_layers * cfg.ss_number_layers;
       i++) {
    svc_cfg.max_quantizers[i] = 56;
    svc_cfg.min_quantizers[i] = 2;
  }
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);
  // Check for invalid quantizer inputs.
  svc_cfg.min_quantizers[1] = 2;
  svc_cfg.max_quantizers[1] = 65;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_INVALID_PARAM);
  svc_cfg.min_quantizers[1] = 2;
  svc_cfg.max_quantizers[1] = -1;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_INVALID_PARAM);
  svc_cfg.min_quantizers[1] = 64;
  svc_cfg.max_quantizers[1] = 56;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_INVALID_PARAM);
  svc_cfg.min_quantizers[1] = -1;
  svc_cfg.max_quantizers[1] = 56;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_INVALID_PARAM);

  // Check for invalid layer id input.
  vpx_svc_layer_id_t layer_id = {};
  layer_id.spatial_layer_id = 0;
  layer_id.temporal_layer_id = 0;
  for (unsigned int i = 0; i < cfg.ss_number_layers; i++) {
    layer_id.temporal_layer_id_per_spatial[i] = 0;
  }
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
            VPX_CODEC_OK);

  layer_id.temporal_layer_id_per_spatial[0] = cfg.ts_number_layers;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
            VPX_CODEC_INVALID_PARAM);

  layer_id.temporal_layer_id_per_spatial[0] = -1;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
            VPX_CODEC_INVALID_PARAM);
  layer_id.temporal_layer_id_per_spatial[0] = 0;

  layer_id.temporal_layer_id = cfg.ts_number_layers;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
            VPX_CODEC_INVALID_PARAM);

  layer_id.temporal_layer_id = -1;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
            VPX_CODEC_INVALID_PARAM);

  // Check for invalid frame buffer index input. Valid indices are in
  // [0, REF_FRAMES) (REF_FRAMES is 8); -1 is used internally for "no
  // reference" but is not a valid input here.
  vpx_svc_ref_frame_config_t fb_config = {};
  for (unsigned int i = 0; i < cfg.ss_number_layers; i++) {
    fb_config.lst_fb_idx[i] = 0;
    fb_config.gld_fb_idx[i] = 0;
    fb_config.alt_fb_idx[i] = 0;
    fb_config.reference_last[i] = 1;
    fb_config.update_last[i] = 1;
    fb_config.duration[i] = 1000;
  }
  fb_config.lst_fb_idx[0] = 7;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &fb_config),
            VPX_CODEC_OK);
  fb_config.lst_fb_idx[0] = 8;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &fb_config),
            VPX_CODEC_INVALID_PARAM);
  fb_config.lst_fb_idx[0] = -1;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &fb_config),
            VPX_CODEC_INVALID_PARAM);
  fb_config.lst_fb_idx[0] = 0;
  fb_config.gld_fb_idx[0] = -2000000;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &fb_config),
            VPX_CODEC_INVALID_PARAM);
  fb_config.gld_fb_idx[0] = 0;
  fb_config.alt_fb_idx[1] = 8;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &fb_config),
            VPX_CODEC_INVALID_PARAM);

  // Check for invalid duration input.
  vpx_svc_ref_frame_config_t ref_frame_config = {};
  for (unsigned int i = 0; i < cfg.ss_number_layers; i++) {
    ref_frame_config.lst_fb_idx[i] = 0;
    ref_frame_config.reference_last[i] = 1;
    ref_frame_config.update_last[i] = 1;
    ref_frame_config.duration[i] = 1000;
  }
  ref_frame_config.duration[0] = INT64_MAX;
  ASSERT_EQ(
      vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_frame_config),
      VPX_CODEC_OK);
  // Create input image.
  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);
  ASSERT_EQ(vpx_codec_encode(&enc, image, 0, 300, 0, VPX_DL_REALTIME),
            VPX_CODEC_INVALID_PARAM);
  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, LargeDimensionsTokenAllocOverflow) {
  // To trigger the signed integer overflow, we need:
  // aligned_mb_rows * aligned_mb_cols * 772 > INT_MAX (2147483647)
  // aligned_mb_rows * aligned_mb_cols > 2147483647 / 772 = 2781714.5
  // For a square-ish frame, sqrt(2781714.5) is approx 1667.8.
  // Since aligned dimensions are multiples of 4, we round up to 1668.
  // 1668 * 1668 * 772 = 2147876928, which is > INT_MAX.
  // To get aligned MBs of 1668, we need input MBs in range (1664, 1668].
  // 1665 is chosen as the smallest integer in this range.
  int64_t tokens = get_token_alloc(1665, 1665);
  EXPECT_EQ(tokens, (int64_t)1668 * 1668 * (16 * 16 * 3 + 4));
}

// 4 spatial layers, 1 temporal, speed 1 and 0 for spatial_layer = 0, 1,
// with different scale factors. Reproduces bug: 505665613.
TEST(EncodeAPI, SvcIssue505665613) {
  vpx_codec_ctx_t codec;
  vpx_codec_enc_cfg_t cfg;
  vpx_codec_iface_t *iface = vpx_codec_vp9_cx();
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = 935;
  cfg.g_h = 464;
  cfg.g_profile = 0;
  cfg.g_lag_in_frames = 0;
  cfg.ss_number_layers = 4;
  cfg.ts_number_layers = 1;
  for (int i = 0; i < 4; ++i) {
    cfg.layer_target_bitrate[i] = cfg.rc_target_bitrate / 4;
  }
  ASSERT_EQ(vpx_codec_enc_init(&codec, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&codec, VP9E_SET_SVC, 1), VPX_CODEC_OK);

  vpx_svc_extra_cfg_t svc = {};
  svc.max_quantizers[0] = 49;
  svc.min_quantizers[0] = 5;
  svc.scaling_factor_num[0] = 2;
  svc.scaling_factor_den[0] = 12;
  svc.speed_per_layer[0] = 1;
  svc.loopfilter_ctrl[0] = 1;

  svc.max_quantizers[1] = 46;
  svc.min_quantizers[1] = 28;
  svc.scaling_factor_num[1] = 9;
  svc.scaling_factor_den[1] = 9;
  svc.speed_per_layer[1] = 0;
  svc.loopfilter_ctrl[1] = 0;

  svc.max_quantizers[2] = 32;
  svc.min_quantizers[2] = 0;
  svc.scaling_factor_num[2] = 1;
  svc.scaling_factor_den[2] = 4;
  svc.speed_per_layer[2] = 4;
  svc.loopfilter_ctrl[2] = 0;

  svc.max_quantizers[3] = 38;
  svc.min_quantizers[3] = 25;
  svc.scaling_factor_num[3] = 7;
  svc.scaling_factor_den[3] = 16;
  svc.speed_per_layer[3] = 3;
  svc.loopfilter_ctrl[3] = 0;

  svc.temporal_layering_mode = VP9E_TEMPORAL_LAYERING_MODE_0212;
  ASSERT_EQ(vpx_codec_control(&codec, VP9E_SET_SVC_PARAMETERS, &svc),
            VPX_CODEC_OK);
  vpx_image_t *img = vpx_img_alloc(nullptr, VPX_IMG_FMT_I420, 935, 464, 1);
  ASSERT_NE(img, nullptr);
  libvpx_test::ACMRandom rng(libvpx_test::ACMRandom::DeterministicSeed());
  for (unsigned int i = 0; i < img->d_h; ++i) {
    for (unsigned int j = 0; j < img->d_w; ++j) {
      img->planes[0][i * img->stride[0] + j] = rng.Rand8();
    }
  }
  const unsigned int uv_h =
      (img->d_h + img->y_chroma_shift) >> img->y_chroma_shift;
  const unsigned int uv_w =
      (img->d_w + img->x_chroma_shift) >> img->x_chroma_shift;
  for (unsigned int i = 0; i < uv_h; ++i) {
    for (unsigned int j = 0; j < uv_w; ++j) {
      img->planes[1][i * img->stride[1] + j] = rng.Rand8();
      img->planes[2][i * img->stride[2] + j] = rng.Rand8();
    }
  }
  // Encode.
  ASSERT_EQ(vpx_codec_encode(&codec, img, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_img_free(img);
  vpx_codec_destroy(&codec);
}

TEST(EncodeAPI, Vp9TargetLevelTinyResolution) {
  vpx_codec_enc_cfg_t cfg;
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = 1;
  cfg.g_h = 1;

  vpx_codec_ctx_t codec;
  ASSERT_EQ(vpx_codec_enc_init(&codec, iface, &cfg, 0), VPX_CODEC_OK);

  EXPECT_EQ(vpx_codec_control_(&codec, VP9E_SET_TARGET_LEVEL, 40),
            VPX_CODEC_OK);

  EXPECT_EQ(vpx_codec_destroy(&codec), VPX_CODEC_OK);
}

// Bug: 501612368. Configuration changes with different resolution
// to trigger issues in the re-allocation logic.
void VerifyVp9EncoderMidstreamReconfig(int width1, int height1, bool encode1,
                                       int width2, int height2, bool encode2,
                                       int width3, int height3, bool encode3) {
  vpx_codec_iface_t *const iface = &vpx_codec_vp9_cx_algo;
  vpx_codec_enc_cfg_t cfg;
  vpx_codec_ctx_t enc;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = width1;
  cfg.g_h = height1;
  cfg.g_timebase.num = 1;
  cfg.g_timebase.den = 30;
  cfg.rc_target_bitrate = 1000;
  cfg.g_lag_in_frames = 0;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control_(&enc, VP8E_SET_CPUUSED, 5), VPX_CODEC_OK);

  if (encode1) {
    vpx_image_t *image =
        CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);

    ASSERT_EQ(vpx_codec_encode(&enc, image, 0, 1, 0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    vpx_img_free(image);
  }

  cfg.g_w = width2;
  cfg.g_h = height2;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  if (encode2) {
    vpx_image_t *image =
        CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);

    ASSERT_EQ(vpx_codec_encode(&enc, image, 0, 1, 0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    vpx_img_free(image);
  }

  cfg.g_w = width3;
  cfg.g_h = height3;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  if (encode3) {
    vpx_image_t *image =
        CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);

    ASSERT_EQ(vpx_codec_encode(&enc, image, 1, 1, 0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    vpx_img_free(image);
  }
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// Resizing from 64x128 to 128x64: same allocation area.
// Bug: 501612368.
TEST(EncodeAPI, Vp9EncoderMidstreamReconfig1) {
  VerifyVp9EncoderMidstreamReconfig(64, 128, true, 128, 64, true, 128, 64,
                                    true);
}

// Resizing from 192x192 to 256x128: allocation area decreases
// but width is increased (so alloc for context_buffer is increased).
// Bug: 501612368.
TEST(EncodeAPI, Vp9EncoderMidstreamReconfig2) {
  VerifyVp9EncoderMidstreamReconfig(192, 192, true, 256, 128, true, 256, 128,
                                    true);
}

// Resizing from 128x128 to 96x160: allocation area decreases
// but token_alloc is increased. Bug: 501612368.
TEST(EncodeAPI, Vp9EncoderMidstreamReconfig3) {
  VerifyVp9EncoderMidstreamReconfig(128, 128, true, 96, 160, true, 96, 160,
                                    true);
}

// Start at 128x128, encode a frame. Then update to larger resolution
// twice before encoding a frame: Bug: 501612368.
TEST(EncodeAPI, Vp9EncoderMidstreamReconfig4) {
  VerifyVp9EncoderMidstreamReconfig(128, 128, true, 256, 256, false, 512, 512,
                                    true);
}
#endif  // CONFIG_VP9_ENCODER

#if CONFIG_VP8_ENCODER
// Verify VP8 two-pass validation rejects non-finite, out-of-range, and sub-1.0
// EOS packet counts without float-to-int cast UB. Bug: 528828878.
void VerifyVp8UnsafeCastEosCount(double count_value) {
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_pass = VPX_RC_LAST_PASS;

  // VP8 FIRSTPASS_STATS consists of 18 doubles with `count` as the last field.
  // Two packets required: one frame packet + one EOS packet.
  constexpr size_t kVp8FirstpassStatsNumDoubles = 18;
  double packets[2][kVp8FirstpassStatsNumDoubles] = {};
  packets[1][kVp8FirstpassStatsNumDoubles - 1] = count_value;

  cfg.rc_twopass_stats_in.buf = packets;
  cfg.rc_twopass_stats_in.sz = sizeof(packets);

  vpx_codec_ctx_t codec;
  EXPECT_EQ(vpx_codec_enc_init(&codec, iface, &cfg, 0),
            VPX_CODEC_INVALID_PARAM);
}

TEST(EncodeAPI, Vp8UnsafeCastEosCount) {
  VerifyVp8UnsafeCastEosCount(1e300);
  VerifyVp8UnsafeCastEosCount(static_cast<double>(INT_MAX));
}

TEST(EncodeAPI, Vp8UnsafeCastEosCountInf) {
  VerifyVp8UnsafeCastEosCount(INFINITY);
  VerifyVp8UnsafeCastEosCount(-INFINITY);
}

TEST(EncodeAPI, Vp8UnsafeCastEosCountNaN) { VerifyVp8UnsafeCastEosCount(NAN); }

// Values in [0.5, 1.0) round to 1 with +0.5 when n_packets == 2, which
// previously bypassed validate_config and yielded frames_left == 0 on frame 0.
TEST(EncodeAPI, Vp8UnsafeCastEosCountZeroAndSubOne) {
  VerifyVp8UnsafeCastEosCount(-1.0);
  VerifyVp8UnsafeCastEosCount(0.0);
  VerifyVp8UnsafeCastEosCount(0.5);
  VerifyVp8UnsafeCastEosCount(0.6);
  VerifyVp8UnsafeCastEosCount(0.999999);
}

#if SIZE_MAX > UINT_MAX
// Verify oversized rc_twopass_stats_in.sz (> INT_MAX packets) is rejected
// before int truncation or dereferencing buf.
TEST(EncodeAPI, Vp8TwoPassStatsSizeOverflow) {
  vpx_codec_iface_t *const iface = vpx_codec_vp8_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_pass = VPX_RC_LAST_PASS;

  constexpr size_t kVp8FirstpassStatsSz = 18 * sizeof(double);
  uint8_t dummy_buf[1] = { 0 };
  cfg.rc_twopass_stats_in.buf = dummy_buf;
  cfg.rc_twopass_stats_in.sz =
      (static_cast<size_t>(INT_MAX) + 1) * kVp8FirstpassStatsSz;

  vpx_codec_ctx_t codec;
  EXPECT_EQ(vpx_codec_enc_init(&codec, iface, &cfg, 0),
            VPX_CODEC_INVALID_PARAM);
}
#endif  // SIZE_MAX > UINT_MAX
#endif  // CONFIG_VP8_ENCODER

#if !CONFIG_REALTIME_ONLY
// Encode 1 frame in first pass (EOS count == 1.0), then encode 3 frames in
// second pass so frames_left exercises 1, 0, and negative differences cleanly.
// Bug: 528828878.
TEST(EncodeAPI, TwoPassSecondPassFramesLeftBoundary) {
  for (auto *iface : kCodecIfaces) {
    vpx_codec_enc_cfg_t cfg;
    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
    cfg.g_w = 32;
    cfg.g_h = 32;
    cfg.g_timebase.num = 1;
    cfg.g_timebase.den = 30;
    cfg.g_lag_in_frames = 0;

    vpx_image_t *img =
        CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
    ASSERT_NE(img, nullptr);

    // First pass: encode 1 frame + flush to obtain valid 2-packet stats.
    cfg.g_pass = VPX_RC_FIRST_PASS;
    vpx_codec_ctx_t pass1;
    ASSERT_EQ(vpx_codec_enc_init(&pass1, iface, &cfg, 0), VPX_CODEC_OK);
    std::vector<uint8_t> stats_buf;
    ASSERT_EQ(vpx_codec_encode(&pass1, img, 0, 1, 0, VPX_DL_GOOD_QUALITY),
              VPX_CODEC_OK);
    vpx_codec_iter_t iter = nullptr;
    const vpx_codec_cx_pkt_t *pkt = nullptr;
    while ((pkt = vpx_codec_get_cx_data(&pass1, &iter)) != nullptr) {
      if (pkt->kind == VPX_CODEC_STATS_PKT) {
        const auto *src =
            static_cast<const uint8_t *>(pkt->data.twopass_stats.buf);
        stats_buf.insert(stats_buf.end(), src,
                         src + pkt->data.twopass_stats.sz);
      }
    }
    ASSERT_EQ(vpx_codec_encode(&pass1, nullptr, 0, 1, 0, VPX_DL_GOOD_QUALITY),
              VPX_CODEC_OK);
    iter = nullptr;
    while ((pkt = vpx_codec_get_cx_data(&pass1, &iter)) != nullptr) {
      if (pkt->kind == VPX_CODEC_STATS_PKT) {
        const auto *src =
            static_cast<const uint8_t *>(pkt->data.twopass_stats.buf);
        stats_buf.insert(stats_buf.end(), src,
                         src + pkt->data.twopass_stats.sz);
      }
    }
    ASSERT_EQ(vpx_codec_destroy(&pass1), VPX_CODEC_OK);
    ASSERT_FALSE(stats_buf.empty());

    // Second pass: encode 3 frames (exceeding EOS count == 1.0) and flush.
    cfg.g_pass = VPX_RC_LAST_PASS;
    cfg.rc_twopass_stats_in.buf = stats_buf.data();
    cfg.rc_twopass_stats_in.sz = stats_buf.size();
    vpx_codec_ctx_t pass2;
    ASSERT_EQ(vpx_codec_enc_init(&pass2, iface, &cfg, 0), VPX_CODEC_OK);
    for (int f = 0; f < 3; ++f) {
      ASSERT_EQ(vpx_codec_encode(&pass2, img, f, 1, 0, VPX_DL_GOOD_QUALITY),
                VPX_CODEC_OK);
    }
    ASSERT_EQ(vpx_codec_encode(&pass2, nullptr, 0, 1, 0, VPX_DL_GOOD_QUALITY),
              VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_destroy(&pass2), VPX_CODEC_OK);
    vpx_img_free(img);
  }
}
#endif  // !CONFIG_REALTIME_ONLY

#if CONFIG_VP9_ENCODER
// Verify VP9 two-pass validation rejects non-finite, out-of-range, and sub-1.0
// EOS packet counts without float-to-int cast UB. Bug: 505902439, 528828878.
void VerifyVp9UnsafeCastEosCount(double count_value) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_pass = VPX_RC_LAST_PASS;

  // Two packets required: one frame packet + one EOS packet.
  FIRSTPASS_STATS packets[2] = {};
  packets[1].count = count_value;

  cfg.rc_twopass_stats_in.buf = packets;
  cfg.rc_twopass_stats_in.sz = sizeof(packets);

  vpx_codec_ctx_t codec;
  // This should return VPX_CODEC_INVALID_PARAM instead of triggering UB.
  EXPECT_EQ(vpx_codec_enc_init(&codec, iface, &cfg, 0),
            VPX_CODEC_INVALID_PARAM);
}

TEST(EncodeAPI, Vp9UnsafeCastEosCount) {
  VerifyVp9UnsafeCastEosCount(1e300);
  VerifyVp9UnsafeCastEosCount(static_cast<double>(INT_MAX));
}

TEST(EncodeAPI, Vp9UnsafeCastEosCountInf) {
  VerifyVp9UnsafeCastEosCount(INFINITY);
  VerifyVp9UnsafeCastEosCount(-INFINITY);
}

TEST(EncodeAPI, Vp9UnsafeCastEosCountNaN) { VerifyVp9UnsafeCastEosCount(NAN); }

// Values in [0.5, 1.0) round to 1 with +0.5 when n_packets == 2, which
// previously bypassed validate_config and yielded frames_left == 0 on frame 0.
TEST(EncodeAPI, Vp9UnsafeCastEosCountZero) {
  VerifyVp9UnsafeCastEosCount(-1.0);
  VerifyVp9UnsafeCastEosCount(0.0);
  VerifyVp9UnsafeCastEosCount(0.5);
  VerifyVp9UnsafeCastEosCount(0.6);
  VerifyVp9UnsafeCastEosCount(0.999999);
}

#if SIZE_MAX > UINT_MAX
// Verify oversized rc_twopass_stats_in.sz (> INT_MAX packets) is rejected
// before int truncation or dereferencing buf.
TEST(EncodeAPI, Vp9TwoPassStatsSizeOverflow) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_pass = VPX_RC_LAST_PASS;

  uint8_t dummy_buf[1] = { 0 };
  cfg.rc_twopass_stats_in.buf = dummy_buf;
  cfg.rc_twopass_stats_in.sz =
      (static_cast<size_t>(INT_MAX) + 1) * sizeof(FIRSTPASS_STATS);

  vpx_codec_ctx_t codec;
  EXPECT_EQ(vpx_codec_enc_init(&codec, iface, &cfg, 0),
            VPX_CODEC_INVALID_PARAM);
}
#endif  // SIZE_MAX > UINT_MAX

TEST(EncodeAPI, Vp9SvcLayeringModeNotSet) {
  const unsigned int kSpatialLayers = 4;
  const unsigned int kTemporalLayers = 3;
  const unsigned int kWidth = 640;
  const unsigned int kHeight = 320;
  const int kFrames = 8;
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = kWidth;
  cfg.g_h = kHeight;
  cfg.g_timebase.num = 1;
  cfg.g_timebase.den = 30;
  cfg.g_error_resilient = 1;
  cfg.g_lag_in_frames = 0;
  cfg.rc_end_usage = VPX_CBR;
  cfg.ss_number_layers = kSpatialLayers;
  cfg.ts_number_layers = kTemporalLayers;
  cfg.rc_target_bitrate = 5000;
  cfg.ss_target_bitrate[0] = 500;
  cfg.ss_target_bitrate[1] = 1000;
  cfg.ss_target_bitrate[2] = 1500;
  cfg.ss_target_bitrate[3] = 2000;
  cfg.layer_target_bitrate[0] = 50 * cfg.ss_target_bitrate[0] / 100;
  cfg.layer_target_bitrate[1] = 70 * cfg.ss_target_bitrate[0] / 100;
  cfg.layer_target_bitrate[2] = cfg.ss_target_bitrate[0];
  cfg.layer_target_bitrate[3] = 50 * cfg.ss_target_bitrate[1] / 100;
  cfg.layer_target_bitrate[4] = 70 * cfg.ss_target_bitrate[1] / 100;
  cfg.layer_target_bitrate[5] = cfg.ss_target_bitrate[1];
  cfg.layer_target_bitrate[6] = 50 * cfg.ss_target_bitrate[2] / 100;
  cfg.layer_target_bitrate[7] = 70 * cfg.ss_target_bitrate[2] / 100;
  cfg.layer_target_bitrate[8] = cfg.ss_target_bitrate[2];
  cfg.layer_target_bitrate[9] = 50 * cfg.ss_target_bitrate[3] / 100;
  cfg.layer_target_bitrate[10] = 70 * cfg.ss_target_bitrate[3] / 100;
  cfg.layer_target_bitrate[11] = cfg.ss_target_bitrate[3];
  cfg.ts_rate_decimator[0] = 4;
  cfg.ts_rate_decimator[1] = 2;
  cfg.ts_rate_decimator[2] = 1;
  cfg.ts_periodicity = 12;
  for (unsigned int i = 0; i < cfg.ts_periodicity; ++i) {
    cfg.ts_layer_id[i] = i % kTemporalLayers;
  }
  vpx_codec_ctx_t codec;
  ASSERT_EQ(vpx_codec_enc_init(&codec, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&codec, VP9E_SET_SVC, 1), VPX_CODEC_OK);
  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, kWidth, kHeight);
  ASSERT_NE(image, nullptr);

  for (int f = 0; f < kFrames; ++f) {
    vpx_svc_layer_id_t layer_id = {};
    layer_id.spatial_layer_id = 0;
    if (f % 4 == 0)
      layer_id.temporal_layer_id = 0;
    else if (f % 2 == 0)
      layer_id.temporal_layer_id = 1;
    else if ((f - 1) % 2 == 0)
      layer_id.temporal_layer_id = 2;
    ASSERT_EQ(vpx_codec_control(&codec, VP9E_SET_SVC_LAYER_ID, &layer_id),
              VPX_CODEC_OK);
    const int flags = (f == 0) ? VPX_EFLAG_FORCE_KF : 0;
    ASSERT_EQ(vpx_codec_encode(&codec, image, f, 1, flags, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    vpx_codec_iter_t iter = nullptr;
    while (vpx_codec_get_cx_data(&codec, &iter) != nullptr) {
    }
  }
  ASSERT_EQ(vpx_codec_encode(&codec, nullptr, kFrames, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_codec_iter_t iter = nullptr;
  while (vpx_codec_get_cx_data(&codec, &iter) != nullptr) {
  }
  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&codec), VPX_CODEC_OK);
}

// Test for SSIM tuning with resolution change: bug: 512508456.
TEST(EncodeAPI, BuganizerSSIMHeapOverflow) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = 16;
  cfg.g_h = 16;
  cfg.g_threads = 1;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_lag_in_frames = 0;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  // Set VP8_TUNE_SSIM.
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_TUNING, VP8_TUNE_SSIM),
            VPX_CODEC_OK);

  vpx_image_t *img =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(img, nullptr);

  // Encode first frame
  ASSERT_EQ(vpx_codec_encode(&enc, img, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  // Change resolution to larger size.
  cfg.g_w = 4096;
  cfg.g_h = 4096;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  vpx_img_free(img);
  img = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(img, nullptr);

  // Encode second frame.
  ASSERT_EQ(vpx_codec_encode(&enc, img, 1, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  vpx_img_free(img);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// Configure spatial layers and encode first superframe with 0 layer bitrates
// for enhancement layers, and start with SL1 (don't call encoder for SL0).
// This causes an empty superframe. Bug: 508317885.
TEST(EncodeAPI, Vp9SvcEmptySuperframe) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 640;
  cfg.g_h = 360;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_lag_in_frames = 0;
  cfg.rc_end_usage = VPX_CBR;
  cfg.ss_number_layers = 3;
  cfg.ts_number_layers = 1;
  cfg.rc_dropframe_thresh = 30;
  cfg.rc_target_bitrate = 30;
  cfg.ss_target_bitrate[0] = 30;
  cfg.ss_target_bitrate[1] = 0;
  cfg.ss_target_bitrate[2] = 0;
  cfg.layer_target_bitrate[0] = 30;
  cfg.layer_target_bitrate[1] = 0;
  cfg.layer_target_bitrate[2] = 0;

  vpx_codec_ctx_t codec;
  ASSERT_EQ(vpx_codec_enc_init(&codec, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&codec, VP9E_SET_SVC, 1), VPX_CODEC_OK);

  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);

  vpx_svc_layer_id_t layer_id = {};
  layer_id.spatial_layer_id = 1;
  layer_id.temporal_layer_id = 0;
  ASSERT_EQ(vpx_codec_control(&codec, VP9E_SET_SVC_LAYER_ID, &layer_id),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_encode(&codec, image, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  layer_id.spatial_layer_id = 2;
  layer_id.temporal_layer_id = 0;
  ASSERT_EQ(vpx_codec_control(&codec, VP9E_SET_SVC_LAYER_ID, &layer_id),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_encode(&codec, image, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&codec), VPX_CODEC_OK);
}

// Increase the resolution with vpx_codec_enc_config_set() to a size whose
// context buffers exceed VPX_MAX_ALLOCABLE_MEMORY, then destroy the encoder.
// The failed reallocation must not leave freed buffers referenced by the
// encoder. The allocation limit is only low enough to fail deterministically
// when size_t is 32 bits.
#if SIZE_MAX <= UINT32_MAX
TEST(EncodeAPI, ConfigResizeAllocFailureVp9) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  vpx_codec_ctx_t enc;

  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  EXPECT_NO_FATAL_FAILURE(InitCodec(*iface, 64, 64, &enc, &cfg));

  vpx_image_t *img = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, 64, 64);
  ASSERT_NE(img, nullptr);
  ASSERT_EQ(vpx_codec_encode(&enc, img, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_img_free(img);

  // 46340 is the largest size whose square fits in an int, as frame size
  // computations in the encoder require.
  cfg.g_w = 46340;
  cfg.g_h = 46340;
  EXPECT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_MEM_ERROR);

  EXPECT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}
#endif  // SIZE_MAX <= UINT32_MAX

// Encode one pass VBR with nonzero-lookahead, with resize and realtime mode.
// Test for the re-allocation of count_arf_frame_usage and
// count_lastgolden_frame_usage. Bug: 515433297.
TEST(EncodeAPI, ResizeOnePassVbrAltrefUsageBug) {
  vpx_codec_ctx_t codec;
  vpx_codec_enc_cfg_t cfg;
  vpx_image_t *image;

  const int initial_width = 16;
  const int initial_height = 16;
  const int new_width = 4096;
  const int new_height = 4096;

  ASSERT_EQ(vpx_codec_enc_config_default(vpx_codec_vp9_cx(), &cfg, 0),
            VPX_CODEC_OK);

  cfg.g_w = initial_width;
  cfg.g_h = initial_height;
  cfg.g_threads = 1;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_lag_in_frames = 1;
  cfg.rc_end_usage = VPX_VBR;
  ASSERT_EQ(vpx_codec_enc_init(&codec, vpx_codec_vp9_cx(), &cfg, 0),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&codec, VP8E_SET_CPUUSED, 5), VPX_CODEC_OK);

  image = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);
  ASSERT_EQ(vpx_codec_encode(&codec, image, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  cfg.g_w = new_width;
  cfg.g_h = new_height;
  ASSERT_EQ(vpx_codec_enc_config_set(&codec, &cfg), VPX_CODEC_OK);

  vpx_img_free(image);
  image = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);

  for (int i = 1; i < 30; i++) {
    ASSERT_EQ(vpx_codec_encode(&codec, image, i, 1, 0, VPX_DL_GOOD_QUALITY),
              VPX_CODEC_OK);
  }

  vpx_img_free(image);
  vpx_codec_destroy(&codec);
}

// Resize with PERCEPTUAL_AQ. Bug: 515431489.
TEST(EncodeAPI, PerceptualAQKMeansHeapOverflow) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_ctx_t enc;
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 16;
  cfg.g_h = 16;
  cfg.g_threads = 1;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_lag_in_frames = 0;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);

  vpx_image_t *img =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(img, nullptr);

  ASSERT_EQ(vpx_codec_encode(&enc, img, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_AQ_MODE, PERCEPTUAL_AQ),
            VPX_CODEC_OK);

  cfg.g_w = 4096;
  cfg.g_h = 4096;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  vpx_img_free(img);
  img = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(img, nullptr);

  ASSERT_EQ(vpx_codec_encode(&enc, img, 1, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  vpx_img_free(img);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// Reproduces a VP9 encoder assertion failure / SEGV crash caused by
// superblock search failure under specific scaling and rate control scenarios.
// Bug: 479149056
TEST(EncodeAPI, VP9OssFuzz479149056) {
  VP9Encoder encoder(3, 1, VPX_BITS_8, VPX_IMG_FMT_I422);
  encoder.Configure(/*threads=*/2, /*width=*/33, /*height=*/341, VPX_CBR,
                    VPX_DL_GOOD_QUALITY);
  encoder.Encode(/*key_frame=*/true);
  encoder.Encode(/*key_frame=*/false);
  encoder.Encode(/*key_frame=*/false);
  encoder.Configure(/*threads=*/14, /*width=*/29, /*height=*/177, VPX_VBR,
                    VPX_DL_GOOD_QUALITY);
  encoder.Encode(/*key_frame=*/false);
  encoder.Configure(/*threads=*/0, /*width=*/33, /*height=*/337, VPX_CBR,
                    VPX_DL_REALTIME);
  encoder.Configure(/*threads=*/0, /*width=*/33, /*height=*/341, VPX_VBR,
                    VPX_DL_GOOD_QUALITY);
  encoder.Encode(/*key_frame=*/false);
  encoder.Encode(/*key_frame=*/false);
  encoder.Encode(/*key_frame=*/false);
  encoder.Encode(/*key_frame=*/false);
}

// Bug: 526717473. Resize up followed by activating AQ_MODE 3.
// This triggers an issue because the SVC layer buffers are not reallocated
// during the resize (since AQ_MODE is off), and they are also not reallocated
// when AQ_MODE is later turned on (since the resolution hasn't changed since
// the last config update).
TEST(EncodeAPI, SvcResolutionChangeAq3Vbr) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 320;
  cfg.g_h = 240;
  cfg.ss_number_layers = 2;
  cfg.ts_number_layers = 1;
  cfg.g_threads = 1;
  cfg.g_lag_in_frames = 0;
  cfg.rc_end_usage = VPX_VBR;
  cfg.rc_target_bitrate = 200;
  cfg.ss_target_bitrate[0] = 100;
  cfg.ss_target_bitrate[1] = 200;
  cfg.ts_target_bitrate[0] = 200;
  cfg.layer_target_bitrate[0] = 100;
  cfg.layer_target_bitrate[1] = 200;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 7), VPX_CODEC_OK);

  vpx_svc_extra_cfg_t svc_cfg = {};
  for (int i = 0; i < VPX_MAX_LAYERS; ++i) {
    svc_cfg.max_quantizers[i] = 58;
    svc_cfg.min_quantizers[i] = 2;
    svc_cfg.scaling_factor_num[i] = 1;
    svc_cfg.scaling_factor_den[i] = 1;
  }
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);

  // Resize up.
  cfg.g_w = 640;
  cfg.g_h = 480;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  // Set AQ mode 3.
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_AQ_MODE, 3), VPX_CODEC_OK);

  // Encode.
  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);
  ASSERT_EQ(vpx_codec_encode(&enc, image, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_img_free(image);

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// Bug: 526717473.
TEST(EncodeAPI, SvcResolutionChangeAq3Cbr) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 320;
  cfg.g_h = 240;
  cfg.ss_number_layers = 2;
  cfg.ts_number_layers = 1;
  cfg.g_threads = 1;
  cfg.g_lag_in_frames = 0;
  cfg.rc_end_usage = VPX_CBR;
  cfg.rc_target_bitrate = 200;
  cfg.ss_target_bitrate[0] = 100;
  cfg.ss_target_bitrate[1] = 200;
  cfg.ts_target_bitrate[0] = 200;
  cfg.layer_target_bitrate[0] = 100;
  cfg.layer_target_bitrate[1] = 200;

  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 7), VPX_CODEC_OK);

  vpx_svc_extra_cfg_t svc_cfg = {};
  for (int i = 0; i < VPX_MAX_LAYERS; ++i) {
    svc_cfg.max_quantizers[i] = 58;
    svc_cfg.min_quantizers[i] = 2;
    svc_cfg.scaling_factor_num[i] = 1;
    svc_cfg.scaling_factor_den[i] = 1;
  }
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);

  // Resize up to 640x480 while AQ_MODE is still 0.
  cfg.g_w = 640;
  cfg.g_h = 480;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  // Set AQ mode 3.
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_AQ_MODE, 3), VPX_CODEC_OK);

  // Encode at 640x480.
  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, 640, 480);
  ASSERT_NE(image, nullptr);
  ASSERT_EQ(vpx_codec_encode(&enc, image, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_img_free(image);

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}
// Bug: 540943267.
TEST(EncodeAPI, ResizeRealtimeSourceSadOverflow) {
  vpx_codec_ctx_t codec;
  vpx_codec_enc_cfg_t cfg;
  vpx_image_t *image;

  constexpr int kInitialWidth = 16;
  constexpr int kInitialHeight = 16;
  constexpr int kNewWidth = 4096;
  constexpr int kNewHeight = 4096;

  ASSERT_EQ(vpx_codec_enc_config_default(vpx_codec_vp9_cx(), &cfg, 0),
            VPX_CODEC_OK);

  cfg.g_w = kInitialWidth;
  cfg.g_h = kInitialHeight;
  cfg.g_threads = 1;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.g_lag_in_frames = 0;
  ASSERT_EQ(vpx_codec_enc_init(&codec, vpx_codec_vp9_cx(), &cfg, 0),
            VPX_CODEC_OK);
  // Set speed 6 to enable use_source_sad allocation
  ASSERT_EQ(vpx_codec_control(&codec, VP8E_SET_CPUUSED, 6), VPX_CODEC_OK);

  image = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);
  ASSERT_EQ(vpx_codec_encode(&codec, image, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  cfg.g_w = kNewWidth;
  cfg.g_h = kNewHeight;
  ASSERT_EQ(vpx_codec_enc_config_set(&codec, &cfg), VPX_CODEC_OK);

  vpx_img_free(image);
  image = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(image, nullptr);

  // Encode second frame. Without the fix, this will cause heap corruption
  // which will trigger a crash during encode or on codec destroy.
  ASSERT_EQ(vpx_codec_encode(&codec, image, 1, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&codec), VPX_CODEC_OK);
}

void FillScaledRefTestFrame(vpx_image_t *img, int frame) {
  for (unsigned int y = 0; y < img->d_h; ++y) {
    for (unsigned int x = 0; x < img->d_w; ++x) {
      img->planes[0][y * img->stride[0] + x] =
          static_cast<uint8_t>((x + 2 * frame) ^ (y + frame));
    }
  }
  for (int p = 1; p < 3; ++p) {
    for (unsigned int y = 0; y < (img->d_h + 1) / 2; ++y) {
      memset(img->planes[p] + y * img->stride[p], 128 + (frame & 7),
             (img->d_w + 1) / 2);
    }
  }
}

// Encodes a frame at half size with VP8E_SET_SCALEMODE, then frames at full
// size. The flags of the half-size frame and of the next frame are given.
void EncodeScaleModeWithRefFlags(int width, int height,
                                 vpx_enc_frame_flags_t scaled_frame_flags,
                                 vpx_enc_frame_flags_t next_frame_flags,
                                 vpx_enc_deadline_t deadline = VPX_DL_REALTIME,
                                 int cpu_used = 6) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = width;
  cfg.g_h = height;
  cfg.g_lag_in_frames = 0;
  cfg.rc_end_usage = VPX_CBR;
  cfg.rc_target_bitrate = 1000;

  std::unique_ptr<vpx_image_t, decltype(&vpx_img_free)> image(
      vpx_img_alloc(nullptr, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h, 1),
      &vpx_img_free);
  vpx_image_t *const img = image.get();
  ASSERT_NE(img, nullptr);
  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, cpu_used), VPX_CODEC_OK);
  for (int i = 0; i < 4; ++i) {
    vpx_scaling_mode_t mode = { VP8E_NORMAL, VP8E_NORMAL };
    vpx_enc_frame_flags_t flags = 0;
    if (i == 1) {
      mode.h_scaling_mode = VP8E_ONETWO;
      mode.v_scaling_mode = VP8E_ONETWO;
      flags = scaled_frame_flags;
    } else if (i == 2) {
      flags = next_frame_flags;
    }
    ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_SCALEMODE, &mode), VPX_CODEC_OK);
    FillScaledRefTestFrame(img, i);
    ASSERT_EQ(vpx_codec_encode(&enc, img, i, 1, flags, deadline), VPX_CODEC_OK);
    vpx_codec_iter_t iter = nullptr;
    while (vpx_codec_get_cx_data(&enc, &iter) != nullptr) {
    }
  }
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, Vp9ScaleReferencesReleasesUnusedScaledRef) {
  EncodeScaleModeWithRefFlags(
      320, 240,
      VP8_EFLAG_NO_UPD_LAST | VP8_EFLAG_NO_UPD_GF | VP8_EFLAG_NO_UPD_ARF,
      VP8_EFLAG_NO_REF_LAST);
}

// A narrow, tall frame, so that reading the half-size copy at the offsets of
// the full-size frame goes past the end of its allocation.
TEST(EncodeAPI, Vp9ScaleReferencesReleasesUnusedScaledRefLarge) {
  EncodeScaleModeWithRefFlags(
      128, 1920,
      VP8_EFLAG_NO_UPD_LAST | VP8_EFLAG_NO_UPD_GF | VP8_EFLAG_NO_UPD_ARF,
      VP8_EFLAG_NO_REF_LAST);
}

TEST(EncodeAPI, Vp9ScaleReferencesUnusedRefsAllFlags) {
  EncodeScaleModeWithRefFlags(
      320, 240,
      VP8_EFLAG_NO_UPD_LAST | VP8_EFLAG_NO_UPD_GF | VP8_EFLAG_NO_UPD_ARF,
      VP8_EFLAG_NO_REF_LAST | VP8_EFLAG_NO_REF_GF | VP8_EFLAG_NO_REF_ARF);
}

TEST(EncodeAPI, Vp9ScaleReferencesUpdatedLastNotUsed) {
  EncodeScaleModeWithRefFlags(320, 240, 0, VP8_EFLAG_NO_REF_LAST);
}

TEST(EncodeAPI, Vp9ScaleReferencesNoFlags) {
  EncodeScaleModeWithRefFlags(320, 240, 0, 0);
}

#if !CONFIG_REALTIME_ONLY
// Good quality at speed 0 uses ml_predict_var_rd_partitioning(). LAST is the
// half-size frame and is not in ref_frame_flags for the next frame, so it has
// no scaled copy.
TEST(EncodeAPI, Vp9ScaleReferencesUpdatedLastNotUsedGoodQualityLarge) {
  EncodeScaleModeWithRefFlags(128, 1920, 0, VP8_EFLAG_NO_REF_LAST,
                              VPX_DL_GOOD_QUALITY, 0);
}
#endif  // !CONFIG_REALTIME_ONLY

#if CONFIG_VP9_TEMPORAL_DENOISING
uint64_t CalcPlaneSse(const uint8_t *a, int stride_a, const uint8_t *b,
                      int stride_b, int width, int height) {
  uint64_t sse = 0;
  for (int y = 0; y < height; ++y) {
    for (int x = 0; x < width; ++x) {
      const int diff = static_cast<int>(a[y * stride_a + x]) -
                       static_cast<int>(b[y * stride_b + x]);
      sse += static_cast<uint64_t>(diff * diff);
    }
  }
  return sse;
}

TEST(EncodeAPI, VP9DenoiserPsnr) {
  constexpr int kWidth = 64;
  constexpr int kHeight = 64;

  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = kWidth;
  cfg.g_h = kHeight;
  cfg.g_lag_in_frames = 0;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.rc_end_usage = VPX_CBR;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, VPX_CODEC_USE_PSNR),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 6), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_NOISE_SENSITIVITY, 1),
            VPX_CODEC_OK);

  // Frame 0 (keyframe, Y=128) initializes the temporal denoiser reference.
  vpx_image_t *const img =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, kWidth, kHeight);
  ASSERT_NE(img, nullptr);
  ASSERT_EQ(vpx_codec_encode(&enc, img, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  // Frame 1 (inter frame, Y=130): small luma perturbation is filtered back
  // toward 128 in-place in cpi->Source by the temporal denoiser.
  for (int y = 0; y < kHeight; ++y) {
    memset(img->planes[VPX_PLANE_Y] + y * img->stride[VPX_PLANE_Y], 130,
           kWidth);
  }
  ASSERT_EQ(vpx_codec_encode(&enc, img, 1, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  const vpx_image_t *const recon = vpx_codec_get_preview_frame(&enc);
  ASSERT_NE(recon, nullptr);

  const uint64_t expected_sse_y = CalcPlaneSse(
      img->planes[VPX_PLANE_Y], img->stride[VPX_PLANE_Y],
      recon->planes[VPX_PLANE_Y], recon->stride[VPX_PLANE_Y], kWidth, kHeight);
  const uint64_t expected_sse_u =
      CalcPlaneSse(img->planes[VPX_PLANE_U], img->stride[VPX_PLANE_U],
                   recon->planes[VPX_PLANE_U], recon->stride[VPX_PLANE_U],
                   kWidth / 2, kHeight / 2);
  const uint64_t expected_sse_v =
      CalcPlaneSse(img->planes[VPX_PLANE_V], img->stride[VPX_PLANE_V],
                   recon->planes[VPX_PLANE_V], recon->stride[VPX_PLANE_V],
                   kWidth / 2, kHeight / 2);
  EXPECT_GT(expected_sse_y, 0u);

  const vpx_codec_cx_pkt_t *pkt;
  vpx_codec_iter_t iter = nullptr;
  bool had_psnr_pkt = false;
  while ((pkt = vpx_codec_get_cx_data(&enc, &iter)) != nullptr) {
    if (pkt->kind == VPX_CODEC_PSNR_PKT) {
      had_psnr_pkt = true;
      EXPECT_EQ(pkt->data.psnr.sse[0],
                expected_sse_y + expected_sse_u + expected_sse_v);
      EXPECT_EQ(pkt->data.psnr.sse[1], expected_sse_y);
      EXPECT_EQ(pkt->data.psnr.sse[2], expected_sse_u);
      EXPECT_EQ(pkt->data.psnr.sse[3], expected_sse_v);
    }
  }
  EXPECT_TRUE(had_psnr_pkt);

  vpx_img_free(img);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, VP9DenoiserResolutionChange) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = 320;
  cfg.g_h = 240;
  cfg.g_lag_in_frames = 0;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.rc_end_usage = VPX_CBR;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 6), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_NOISE_SENSITIVITY, 1),
            VPX_CODEC_OK);

  vpx_image_t *img =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(img, nullptr);
  ASSERT_EQ(vpx_codec_encode(&enc, img, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_img_free(img);

  // Increase frame height while temporal denoiser is enabled.
  cfg.g_h = 720;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  img = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(img, nullptr);
  ASSERT_EQ(
      vpx_codec_encode(&enc, img, 1, 1, VPX_EFLAG_FORCE_KF, VPX_DL_REALTIME),
      VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_encode(&enc, img, 2, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_img_free(img);

  // Disable noise sensitivity, increase width, and re-enable noise sensitivity.
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_NOISE_SENSITIVITY, 0),
            VPX_CODEC_OK);
  cfg.g_w = 640;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_NOISE_SENSITIVITY, 1),
            VPX_CODEC_OK);

  img = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, cfg.g_w, cfg.g_h);
  ASSERT_NE(img, nullptr);
  ASSERT_EQ(
      vpx_codec_encode(&enc, img, 3, 1, VPX_EFLAG_FORCE_KF, VPX_DL_REALTIME),
      VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_encode(&enc, img, 4, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_img_free(img);

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}
#endif  // CONFIG_VP9_TEMPORAL_DENOISING

// Bug: 575939911.
// Test external resolution changes via vpx_codec_enc_config_set() in 1-pass
// CBR SVC mode (1 spatial layer, 3 temporal layers, RESIZE_NONE):
// 1. Initialize and encode 1 frame at 1280x720.
// 2. Downscale via vpx_codec_enc_config_set() to 80x46 (> 2x downscale, which
//    exceeds the valid reference scaling ratio and forces a keyframe) and
//    encode 5 frames so reference buffer slots hold 80x46 frames.
// 3. Upscale via vpx_codec_enc_config_set() back to 1280x720. Since 1280x720
//    is within the 16x maximum upscale ratio of 80x46 (1280 <= 16 * 80 and
//    720 <= 16 * 46), no keyframe is forced and the 1280x720 inter frames
//    reference the unscaled 80x46 buffers while vp9_scale_references() is
//    skipped in SVC mode.
TEST(EncodeAPI, SvcResizeUnscaledReferenceMotionSearch) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  // Configure 1-pass CBR with 1 spatial layer and 3 temporal layers (L1T3).
  cfg.g_w = 1280;
  cfg.g_h = 720;
  cfg.g_lag_in_frames = 0;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.rc_end_usage = VPX_CBR;
  cfg.rc_target_bitrate = 1000;
  cfg.ss_number_layers = 1;
  cfg.ts_number_layers = 3;
  cfg.temporal_layering_mode = VP9E_TEMPORAL_LAYERING_MODE_0212;
  cfg.ts_target_bitrate[0] = 400;
  cfg.ts_target_bitrate[1] = 600;
  cfg.ts_target_bitrate[2] = 1000;
  cfg.layer_target_bitrate[0] = 400;
  cfg.layer_target_bitrate[1] = 600;
  cfg.layer_target_bitrate[2] = 1000;
  cfg.ts_rate_decimator[0] = 4;
  cfg.ts_rate_decimator[1] = 2;
  cfg.ts_rate_decimator[2] = 1;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  // Use speed >= 5 (non-RD pickmode) and screen content mode.
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 7), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_TUNE_CONTENT, VP9E_CONTENT_SCREEN),
            VPX_CODEC_OK);

  // Enable SVC with 1:1 layer scaling factors.
  vpx_svc_extra_cfg_t svc_cfg = {};
  for (int i = 0; i < VPX_MAX_LAYERS; ++i) {
    svc_cfg.max_quantizers[i] = 56;
    svc_cfg.min_quantizers[i] = 2;
    svc_cfg.scaling_factor_num[i] = 1;
    svc_cfg.scaling_factor_den[i] = 1;
  }
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);

  // Reconfigure across three resolution batches:
  // 1280x720 (1 frame) -> 80x46 (5 frames) -> 1280x720 (4 frames).
  struct Batch {
    unsigned int w;
    unsigned int h;
    int count;
  };
  const Batch kBatches[] = { { 1280, 720, 1 },
                             { 80, 46, 5 },
                             { 1280, 720, 4 } };

  libvpx_test::ACMRandom rng(libvpx_test::ACMRandom::DeterministicSeed());
  vpx_codec_pts_t pts = 0;
  for (const auto &batch : kBatches) {
    cfg.g_w = batch.w;
    cfg.g_h = batch.h;
    ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

    vpx_image_t *const img =
        vpx_img_alloc(nullptr, VPX_IMG_FMT_I420, batch.w, batch.h, 1);
    ASSERT_NE(img, nullptr);

    // Fill each frame with pseudo-random noise so ZEROMV does not early-exit
    // before NEWMV is evaluated in vp9_pick_inter_mode().
    for (int i = 0; i < batch.count; ++i) {
      for (int plane = 0; plane < 3; ++plane) {
        const unsigned int plane_w = plane ? (batch.w + 1) >> 1 : batch.w;
        const unsigned int plane_h = plane ? (batch.h + 1) >> 1 : batch.h;
        for (unsigned int y = 0; y < plane_h; ++y) {
          uint8_t *const row = img->planes[plane] + y * img->stride[plane];
          for (unsigned int x = 0; x < plane_w; ++x) {
            row[x] = rng.Rand8();
          }
        }
      }
      ASSERT_EQ(vpx_codec_encode(&enc, img, pts++, 1, 0, VPX_DL_REALTIME),
                VPX_CODEC_OK);
    }
    vpx_img_free(img);
  }

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// Bug: 575903327.
// Test that dynamically enabling a higher spatial layer (with SL0 disabled)
// in 1-pass CBR flexible SVC mode at speed 8 does not use a stale/freed
// reference buffer pointer in get_estimated_pred() when the new spatial
// layer's LAST_FRAME buffer slot is unallocated (NULL).
TEST(EncodeAPI, SvcGetEstimatedPredStaleReference) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 64;
  cfg.g_h = 36;
  cfg.g_lag_in_frames = 0;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.rc_end_usage = VPX_CBR;
  cfg.rc_target_bitrate = 60;
  cfg.g_threads = 2;
  cfg.ss_number_layers = 3;
  cfg.ts_number_layers = 1;
  cfg.temporal_layering_mode = VP9E_TEMPORAL_LAYERING_MODE_BYPASS;
  cfg.ss_target_bitrate[0] = 60;
  cfg.layer_target_bitrate[0] = 60;
  cfg.ss_target_bitrate[1] = 0;
  cfg.layer_target_bitrate[1] = 0;
  cfg.ss_target_bitrate[2] = 0;
  cfg.layer_target_bitrate[2] = 0;
  cfg.ts_rate_decimator[0] = 1;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 8), VPX_CODEC_OK);

  vpx_svc_extra_cfg_t svc_cfg = {};
  for (int i = 0; i < VPX_MAX_LAYERS; ++i) {
    svc_cfg.max_quantizers[i] = 56;
    svc_cfg.min_quantizers[i] = 2;
    svc_cfg.scaling_factor_num[i] = 1;
    svc_cfg.scaling_factor_den[i] = 1;
    svc_cfg.speed_per_layer[i] = 8;
  }
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_INTER_LAYER_PRED,
                              INTER_LAYER_PRED_OFF),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_ROW_MT, 1), VPX_CODEC_OK);

  // Encode 2 frames on SL0 (64x36) using buffer slot 0.
  vpx_image_t *img = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, 64, 36);
  ASSERT_NE(img, nullptr);
  vpx_codec_pts_t pts = 0;
  for (int i = 0; i < 2; ++i) {
    vpx_svc_layer_id_t layer_id = {};
    layer_id.spatial_layer_id = 0;
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
              VPX_CODEC_OK);

    vpx_svc_ref_frame_config_t ref_cfg = {};
    ref_cfg.lst_fb_idx[0] = 0;
    ref_cfg.reference_last[0] = (i > 0) ? 1 : 0;
    ref_cfg.update_buffer_slot[0] = (1 << 0);
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
              VPX_CODEC_OK);

    ASSERT_EQ(
        vpx_codec_encode(&enc, img, pts++, 1, (i == 0) ? VPX_EFLAG_FORCE_KF : 0,
                         VPX_DL_REALTIME),
        VPX_CODEC_OK);
  }
  vpx_img_free(img);

  // Disable SL0 (64x36) and enable SL1 (128x72) and SL2 (256x144) on
  // previously unused buffer slots 1 and 2 without forcing a keyframe.
  cfg.g_w = 256;
  cfg.g_h = 144;
  cfg.rc_target_bitrate = 670;
  cfg.ss_target_bitrate[0] = 0;
  cfg.layer_target_bitrate[0] = 0;
  cfg.ss_target_bitrate[1] = 170;
  cfg.layer_target_bitrate[1] = 170;
  cfg.ss_target_bitrate[2] = 500;
  cfg.layer_target_bitrate[2] = 500;

  svc_cfg.scaling_factor_num[0] = 1;
  svc_cfg.scaling_factor_den[0] = 4;
  svc_cfg.scaling_factor_num[1] = 1;
  svc_cfg.scaling_factor_den[1] = 2;
  svc_cfg.scaling_factor_num[2] = 1;
  svc_cfg.scaling_factor_den[2] = 1;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  vpx_svc_layer_id_t layer_id = {};
  layer_id.spatial_layer_id = 1;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
            VPX_CODEC_OK);

  vpx_svc_ref_frame_config_t ref_cfg = {};
  ref_cfg.lst_fb_idx[1] = 1;
  ref_cfg.reference_last[1] = 0;
  ref_cfg.update_buffer_slot[1] = (1 << 1);
  ref_cfg.lst_fb_idx[2] = 2;
  ref_cfg.reference_last[2] = 0;
  ref_cfg.update_buffer_slot[2] = (1 << 2);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
            VPX_CODEC_OK);

  img = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, 256, 144);
  ASSERT_NE(img, nullptr);
  ASSERT_EQ(vpx_codec_encode(&enc, img, pts++, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_img_free(img);

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

struct SvcLayerPkt {
  vpx_codec_frame_flags_t flags;
  std::vector<uint8_t> data;
};

void CollectSvcLayerPktCallback(vpx_codec_cx_pkt *pkt, void *user_data) {
  if (pkt->kind != VPX_CODEC_CX_FRAME_PKT) return;
  auto *pkts = static_cast<std::vector<SvcLayerPkt> *>(user_data);
  SvcLayerPkt out;
  out.flags = pkt->data.frame.flags;
  const uint8_t *buf = static_cast<const uint8_t *>(pkt->data.frame.buf);
  out.data.assign(buf, buf + pkt->data.frame.sz);
  pkts->push_back(std::move(out));
}

// Bug: 585027365.
// Verify that in 3-layer VP9 simulcast mode (INTER_LAYER_PRED_OFF) with SL0
// disabled (first_spatial_layer_to_encode = 1) and {SL1, SL2} active, forcing
// a keyframe via VPX_EFLAG_FORCE_KF produces keyframes on both SL1 and SL2,
// and resets is_key_frame on the subsequent delta frame.
TEST(EncodeAPI, SvcSimulcastForceKeyFrameBaseLayerDisabled) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = 256;
  cfg.g_h = 144;
  cfg.g_lag_in_frames = 0;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.rc_end_usage = VPX_CBR;
  cfg.kf_mode = VPX_KF_DISABLED;
  cfg.rc_target_bitrate = 730;
  cfg.ss_number_layers = 3;
  cfg.ts_number_layers = 3;
  cfg.temporal_layering_mode = VP9E_TEMPORAL_LAYERING_MODE_BYPASS;
  cfg.ts_rate_decimator[0] = 4;
  cfg.ts_rate_decimator[1] = 2;
  cfg.ts_rate_decimator[2] = 1;

  const unsigned int sl_bitrates[3] = { 60, 170, 500 };
  for (int sl = 0; sl < 3; ++sl) {
    cfg.ss_target_bitrate[sl] = sl_bitrates[sl];
    cfg.layer_target_bitrate[3 * sl + 0] = sl_bitrates[sl] * 50 / 100;
    cfg.layer_target_bitrate[3 * sl + 1] = sl_bitrates[sl] * 70 / 100;
    cfg.layer_target_bitrate[3 * sl + 2] = sl_bitrates[sl];
  }

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 7), VPX_CODEC_OK);

  vpx_svc_extra_cfg_t svc_cfg = {};
  for (int i = 0; i < VPX_MAX_LAYERS; ++i) {
    svc_cfg.max_quantizers[i] = 56;
    svc_cfg.min_quantizers[i] = 2;
  }
  const int scale_den[3] = { 4, 2, 1 };
  for (int sl = 0; sl < 3; ++sl) {
    svc_cfg.scaling_factor_num[sl] = 1;
    svc_cfg.scaling_factor_den[sl] = scale_den[sl];
    svc_cfg.speed_per_layer[sl] = 7;
  }
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_INTER_LAYER_PRED,
                              INTER_LAYER_PRED_OFF),
            VPX_CODEC_OK);

  std::vector<SvcLayerPkt> pkts;
  vpx_codec_priv_output_cx_pkt_cb_pair_t cbp = { CollectSvcLayerPktCallback,
                                                 &pkts };
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_REGISTER_CX_CALLBACK,
                              reinterpret_cast<void *>(&cbp)),
            VPX_CODEC_OK);

  vpx_image_t *img = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, 256, 144);
  ASSERT_NE(img, nullptr);
  vpx_codec_pts_t pts = 0;

  // Frame 0: All 3 layers {SL0, SL1, SL2} active, initial keyframe.
  {
    vpx_svc_layer_id_t layer_id = {};
    layer_id.spatial_layer_id = 0;
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
              VPX_CODEC_OK);
    vpx_svc_ref_frame_config_t ref_cfg = {};
    for (int sl = 0; sl < 3; ++sl) {
      ref_cfg.lst_fb_idx[sl] = sl;
      ref_cfg.reference_last[sl] = 0;
      ref_cfg.update_buffer_slot[sl] = (1 << sl);
    }
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
              VPX_CODEC_OK);
    pkts.clear();
    ASSERT_EQ(vpx_codec_encode(&enc, img, pts++, 1, VPX_EFLAG_FORCE_KF,
                               VPX_DL_REALTIME),
              VPX_CODEC_OK);
    ASSERT_EQ(pkts.size(), 3u);
    for (size_t i = 0; i < 3; ++i) {
      EXPECT_NE(pkts[i].flags & VPX_FRAME_IS_KEY, 0u);
    }
  }

  // Disable SL0, leaving {SL1, SL2} active (first_spatial_layer_to_encode = 1).
  cfg.rc_target_bitrate = 670;
  cfg.ss_target_bitrate[0] = 0;
  for (int tl = 0; tl < 3; ++tl) {
    cfg.layer_target_bitrate[tl] = 0;
  }
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);

  // Frame 1: Delta frame on {SL1, SL2} (TL2).
  {
    vpx_svc_layer_id_t layer_id = {};
    layer_id.spatial_layer_id = 1;
    layer_id.temporal_layer_id = 2;
    for (int sl = 0; sl < 3; ++sl) {
      layer_id.temporal_layer_id_per_spatial[sl] = 2;
    }
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
              VPX_CODEC_OK);
    vpx_svc_ref_frame_config_t ref_cfg = {};
    for (int sl = 1; sl < 3; ++sl) {
      ref_cfg.lst_fb_idx[sl] = sl;
      ref_cfg.reference_last[sl] = 1;
      ref_cfg.update_buffer_slot[sl] = 0;
    }
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
              VPX_CODEC_OK);
    pkts.clear();
    ASSERT_EQ(vpx_codec_encode(&enc, img, pts++, 1, 0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    ASSERT_EQ(pkts.size(), 2u);
    EXPECT_EQ(pkts[0].flags & VPX_FRAME_IS_KEY, 0u);
    EXPECT_EQ(pkts[1].flags & VPX_FRAME_IS_KEY, 0u);
  }

  // Frame 2: Forced keyframe (VPX_EFLAG_FORCE_KF) with SL0 disabled and
  // {SL1, SL2} active. Both SL1 and SL2 must emit keyframes.
  std::vector<SvcLayerPkt> kf_pkts;
  {
    vpx_svc_layer_id_t layer_id = {};
    layer_id.spatial_layer_id = 1;
    layer_id.temporal_layer_id = 0;
    for (int sl = 0; sl < 3; ++sl) {
      layer_id.temporal_layer_id_per_spatial[sl] = 0;
    }
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
              VPX_CODEC_OK);
    vpx_svc_ref_frame_config_t ref_cfg = {};
    for (int sl = 1; sl < 3; ++sl) {
      ref_cfg.lst_fb_idx[sl] = sl;
      ref_cfg.reference_last[sl] = 0;
      ref_cfg.update_buffer_slot[sl] = (1 << sl);
    }
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
              VPX_CODEC_OK);
    pkts.clear();
    ASSERT_EQ(vpx_codec_encode(&enc, img, pts++, 1, VPX_EFLAG_FORCE_KF,
                               VPX_DL_REALTIME),
              VPX_CODEC_OK);
    ASSERT_EQ(pkts.size(), 2u);
    for (size_t i = 0; i < 2; ++i) {
      EXPECT_NE(pkts[i].flags & VPX_FRAME_IS_KEY, 0u) << "layer index " << i;
      ASSERT_GE(pkts[i].data.size(), 4u);
      // Profile 0 keyframe uncompressed header: frame_type bit (bit 2) == 0,
      // followed by VP9 sync code 0x49, 0x83, 0x42.
      EXPECT_EQ(pkts[i].data[0] & 0x04, 0) << "layer index " << i;
      EXPECT_EQ(pkts[i].data[1], 0x49) << "layer index " << i;
      EXPECT_EQ(pkts[i].data[2], 0x83) << "layer index " << i;
      EXPECT_EQ(pkts[i].data[3], 0x42) << "layer index " << i;
    }
    kf_pkts = pkts;
  }

  // Frame 3: Subsequent delta frame on {SL1, SL2} must not be marked key.
  std::vector<SvcLayerPkt> delta_pkts;
  {
    vpx_svc_layer_id_t layer_id = {};
    layer_id.spatial_layer_id = 1;
    layer_id.temporal_layer_id = 2;
    for (int sl = 0; sl < 3; ++sl) {
      layer_id.temporal_layer_id_per_spatial[sl] = 2;
    }
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
              VPX_CODEC_OK);
    vpx_svc_ref_frame_config_t ref_cfg = {};
    for (int sl = 1; sl < 3; ++sl) {
      ref_cfg.lst_fb_idx[sl] = sl;
      ref_cfg.reference_last[sl] = 1;
      ref_cfg.update_buffer_slot[sl] = 0;
    }
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
              VPX_CODEC_OK);
    pkts.clear();
    ASSERT_EQ(vpx_codec_encode(&enc, img, pts++, 1, 0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    ASSERT_EQ(pkts.size(), 2u);
    EXPECT_EQ(pkts[0].flags & VPX_FRAME_IS_KEY, 0u);
    EXPECT_EQ(pkts[1].flags & VPX_FRAME_IS_KEY, 0u);
    delta_pkts = pkts;
  }

  // Frame 4: Skip both SL0 and SL1 (first_spatial_layer_to_encode = 2) on a
  // TL0 delta frame; SL1's prior TL0 keyframe state must be cleared and SL2
  // must emit a delta frame.
  {
    vpx_svc_layer_id_t layer_id = {};
    layer_id.spatial_layer_id = 2;
    layer_id.temporal_layer_id = 0;
    for (int sl = 0; sl < 3; ++sl) {
      layer_id.temporal_layer_id_per_spatial[sl] = 0;
    }
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
              VPX_CODEC_OK);
    vpx_svc_ref_frame_config_t ref_cfg = {};
    ref_cfg.lst_fb_idx[2] = 2;
    ref_cfg.reference_last[2] = 1;
    ref_cfg.update_buffer_slot[2] = (1 << 2);
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
              VPX_CODEC_OK);
    pkts.clear();
    ASSERT_EQ(vpx_codec_encode(&enc, img, pts++, 1, 0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    ASSERT_EQ(pkts.size(), 1u);
    EXPECT_EQ(pkts[0].flags & VPX_FRAME_IS_KEY, 0u);
    ASSERT_GE(pkts[0].data.size(), 1u);
    EXPECT_NE(pkts[0].data[0] & 0x04, 0);
  }

#if CONFIG_VP9_DECODER
  // Verify both SL1 and SL2 are independently decodable starting from the
  // forced keyframe on Frame 2.
  for (size_t i = 0; i < 2; ++i) {
    vpx_codec_ctx_t dec;
    ASSERT_EQ(vpx_codec_dec_init(&dec, vpx_codec_vp9_dx(), nullptr, 0),
              VPX_CODEC_OK);
    EXPECT_EQ(
        vpx_codec_decode(&dec, kf_pkts[i].data.data(),
                         static_cast<unsigned int>(kf_pkts[i].data.size()),
                         nullptr, 0),
        VPX_CODEC_OK)
        << "layer index " << i;
    EXPECT_EQ(
        vpx_codec_decode(&dec, delta_pkts[i].data.data(),
                         static_cast<unsigned int>(delta_pkts[i].data.size()),
                         nullptr, 0),
        VPX_CODEC_OK)
        << "layer index " << i;
    ASSERT_EQ(vpx_codec_destroy(&dec), VPX_CODEC_OK);
  }
#endif  // CONFIG_VP9_DECODER

  vpx_img_free(img);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// Bug: 586941063.
// Verify that deactivating lower spatial layers in-place
// (first_spatial_layer_to_encode > 0) does not read stale base_mv or
// partitions from skipped lower spatial layers.
TEST(EncodeAPI, SvcDeactivateLowerLayersBaseMv) {
  constexpr unsigned int kWidth = 1280;
  constexpr unsigned int kHeight = 720;
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();

  for (int row_mt : { 0, 1 }) {
    SCOPED_TRACE(row_mt ? "row_mt=1" : "row_mt=0");
    vpx_codec_enc_cfg_t cfg;
    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

    cfg.g_w = kWidth;
    cfg.g_h = kHeight;
    cfg.g_threads = 4;
    cfg.g_error_resilient = VPX_ERROR_RESILIENT_DEFAULT;
    cfg.g_lag_in_frames = 0;
    cfg.g_pass = VPX_RC_ONE_PASS;
    cfg.rc_end_usage = VPX_CBR;
    cfg.kf_mode = VPX_KF_DISABLED;
    cfg.rc_dropframe_thresh = 0;
    cfg.ss_number_layers = 3;
    cfg.ts_number_layers = 3;
    cfg.temporal_layering_mode = VP9E_TEMPORAL_LAYERING_MODE_BYPASS;
    cfg.ts_rate_decimator[0] = 4;
    cfg.ts_rate_decimator[1] = 2;
    cfg.ts_rate_decimator[2] = 1;

    auto set_active_bitrates = [&](unsigned int br0, unsigned int br1,
                                   unsigned int br2) {
      const unsigned int sl_br[3] = { br0, br1, br2 };
      cfg.rc_target_bitrate = br0 + br1 + br2;
      for (int sl = 0; sl < 3; ++sl) {
        cfg.ss_target_bitrate[sl] = sl_br[sl];
        cfg.layer_target_bitrate[3 * sl + 0] = sl_br[sl] * 50 / 100;
        cfg.layer_target_bitrate[3 * sl + 1] = sl_br[sl] * 70 / 100;
        cfg.layer_target_bitrate[3 * sl + 2] = sl_br[sl];
      }
    };
    set_active_bitrates(150, 400, 1200);

    vpx_codec_ctx_t enc;
    ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 7), VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_ROW_MT, row_mt), VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_TILE_COLUMNS, 2), VPX_CODEC_OK);

    vpx_svc_extra_cfg_t svc_cfg = {};
    for (int i = 0; i < VPX_MAX_LAYERS; ++i) {
      svc_cfg.max_quantizers[i] = 56;
      svc_cfg.min_quantizers[i] = 2;
    }
    const int scale_den[3] = { 4, 2, 1 };
    for (int sl = 0; sl < 3; ++sl) {
      svc_cfg.scaling_factor_num[sl] = 1;
      svc_cfg.scaling_factor_den[sl] = scale_den[sl];
      svc_cfg.speed_per_layer[sl] = 7;
    }
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
              VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_INTER_LAYER_PRED,
                                INTER_LAYER_PRED_OFF),
              VPX_CODEC_OK);

    std::vector<SvcLayerPkt> pkts;
    vpx_codec_priv_output_cx_pkt_cb_pair_t cbp = { CollectSvcLayerPktCallback,
                                                   &pkts };
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_REGISTER_CX_CALLBACK,
                                reinterpret_cast<void *>(&cbp)),
              VPX_CODEC_OK);

    vpx_image_t *img =
        vpx_img_alloc(nullptr, VPX_IMG_FMT_I420, kWidth, kHeight, 16);
    ASSERT_NE(img, nullptr);
    auto fill_pattern = [&](int frame_idx) {
      for (unsigned int y = 0; y < kHeight; ++y) {
        for (unsigned int x = 0; x < kWidth; ++x) {
          img->planes[VPX_PLANE_Y][y * img->stride[VPX_PLANE_Y] + x] =
              static_cast<uint8_t>((x * 7 + y * 13 + frame_idx * 29) & 0xff);
        }
      }
      for (int p : { VPX_PLANE_U, VPX_PLANE_V }) {
        for (unsigned int y = 0; y < kHeight / 2; ++y) {
          for (unsigned int x = 0; x < kWidth / 2; ++x) {
            img->planes[p][y * img->stride[p] + x] =
                static_cast<uint8_t>((x * 3 + y * 5 + frame_idx * 11) & 0xff);
          }
        }
      }
    };

    vpx_codec_pts_t pts = 0;
    std::vector<std::vector<uint8_t>> sl1_stream;
    std::vector<std::vector<uint8_t>> sl2_stream;

    // Frame 0: Encode all 3 spatial layers to cache SL1 geometry (640x360).
    {
      fill_pattern(0);
      vpx_svc_layer_id_t layer_id = {};
      layer_id.spatial_layer_id = 0;
      ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
                VPX_CODEC_OK);
      vpx_svc_ref_frame_config_t ref_cfg = {};
      for (int sl = 0; sl < 3; ++sl) {
        ref_cfg.lst_fb_idx[sl] = sl;
        ref_cfg.reference_last[sl] = 0;
        ref_cfg.update_buffer_slot[sl] = (1 << sl);
      }
      ASSERT_EQ(
          vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
          VPX_CODEC_OK);
      pkts.clear();
      ASSERT_EQ(vpx_codec_encode(&enc, img, pts++, 1, VPX_EFLAG_FORCE_KF,
                                 VPX_DL_REALTIME),
                VPX_CODEC_OK);
      ASSERT_EQ(pkts.size(), 3u);
      sl1_stream.push_back(pkts[1].data);
      sl2_stream.push_back(pkts[2].data);
    }

    // Frame 1: Encode SL0 (320x180) only so cm->prev_frame holds a 320x180
    // MV buffer while SL1 and SL2 are skipped.
    {
      fill_pattern(1);
      set_active_bitrates(150, 0, 0);
      ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);
      vpx_svc_layer_id_t layer_id = {};
      layer_id.spatial_layer_id = 0;
      layer_id.temporal_layer_id = 2;
      for (int sl = 0; sl < 3; ++sl) {
        layer_id.temporal_layer_id_per_spatial[sl] = 2;
      }
      ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
                VPX_CODEC_OK);
      vpx_svc_ref_frame_config_t ref_cfg = {};
      ref_cfg.lst_fb_idx[0] = 0;
      ref_cfg.reference_last[0] = 1;
      ref_cfg.update_buffer_slot[0] = (1 << 3);
      ASSERT_EQ(
          vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
          VPX_CODEC_OK);
      pkts.clear();
      ASSERT_EQ(vpx_codec_encode(&enc, img, pts++, 1, 0, VPX_DL_REALTIME),
                VPX_CODEC_OK);
      ASSERT_EQ(pkts.size(), 3u);
      EXPECT_GT(pkts[0].data.size(), 0u);
      EXPECT_TRUE(pkts[1].data.empty());
      EXPECT_TRUE(pkts[2].data.empty());
    }

    // Frames 2-3: Deactivate SL0 and SL1 (first_spatial_layer_to_encode = 2);
    // SL2 must not read stale SL1 base_mv or partitions.
    set_active_bitrates(0, 0, 1200);
    ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);
    for (int tl : { 2, 0 }) {
      fill_pattern(static_cast<int>(pts));
      vpx_svc_layer_id_t layer_id = {};
      layer_id.spatial_layer_id = 2;
      layer_id.temporal_layer_id = tl;
      for (int sl = 0; sl < 3; ++sl) {
        layer_id.temporal_layer_id_per_spatial[sl] = tl;
      }
      ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
                VPX_CODEC_OK);
      vpx_svc_ref_frame_config_t ref_cfg = {};
      ref_cfg.lst_fb_idx[2] = 2;
      ref_cfg.reference_last[2] = 1;
      ref_cfg.update_buffer_slot[2] = (tl == 0) ? (1 << 2) : 0;
      ASSERT_EQ(
          vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
          VPX_CODEC_OK);
      pkts.clear();
      ASSERT_EQ(vpx_codec_encode(&enc, img, pts++, 1, 0, VPX_DL_REALTIME),
                VPX_CODEC_OK);
      ASSERT_EQ(pkts.size(), 1u);
      sl2_stream.push_back(pkts[0].data);
    }

    // Frames 4-5: Encode SL0-only, then {SL1, SL2} with SL0 deactivated
    // (first_spatial_layer_to_encode = 1); SL1 skips base_mv while populating
    // MVs and partitions for SL2.
    {
      fill_pattern(static_cast<int>(pts));
      set_active_bitrates(150, 0, 0);
      ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);
      vpx_svc_layer_id_t layer_id = {};
      layer_id.spatial_layer_id = 0;
      ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
                VPX_CODEC_OK);
      vpx_svc_ref_frame_config_t ref_cfg = {};
      ref_cfg.lst_fb_idx[0] = 0;
      ref_cfg.reference_last[0] = 1;
      ref_cfg.update_buffer_slot[0] = (1 << 4);
      ASSERT_EQ(
          vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
          VPX_CODEC_OK);
      pkts.clear();
      ASSERT_EQ(vpx_codec_encode(&enc, img, pts++, 1, 0, VPX_DL_REALTIME),
                VPX_CODEC_OK);
      ASSERT_EQ(pkts.size(), 3u);
      EXPECT_GT(pkts[0].data.size(), 0u);
      EXPECT_TRUE(pkts[1].data.empty());
      EXPECT_TRUE(pkts[2].data.empty());
    }
    {
      fill_pattern(static_cast<int>(pts));
      set_active_bitrates(0, 400, 1200);
      ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);
      vpx_svc_layer_id_t layer_id = {};
      layer_id.spatial_layer_id = 1;
      layer_id.temporal_layer_id = 1;
      for (int sl = 0; sl < 3; ++sl) {
        layer_id.temporal_layer_id_per_spatial[sl] = 1;
      }
      ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
                VPX_CODEC_OK);
      vpx_svc_ref_frame_config_t ref_cfg = {};
      for (int sl = 1; sl < 3; ++sl) {
        ref_cfg.lst_fb_idx[sl] = sl;
        ref_cfg.reference_last[sl] = 1;
        ref_cfg.update_buffer_slot[sl] = (1 << sl);
      }
      ASSERT_EQ(
          vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
          VPX_CODEC_OK);
      pkts.clear();
      ASSERT_EQ(vpx_codec_encode(&enc, img, pts++, 1, 0, VPX_DL_REALTIME),
                VPX_CODEC_OK);
      ASSERT_EQ(pkts.size(), 2u);
      sl1_stream.push_back(pkts[0].data);
      sl2_stream.push_back(pkts[1].data);
    }

#if CONFIG_VP9_DECODER
    // Verify both SL1 and SL2 streams decode cleanly.
    for (const auto *stream : { &sl1_stream, &sl2_stream }) {
      vpx_codec_ctx_t dec;
      ASSERT_EQ(vpx_codec_dec_init(&dec, vpx_codec_vp9_dx(), nullptr, 0),
                VPX_CODEC_OK);
      for (const auto &frame : *stream) {
        EXPECT_EQ(vpx_codec_decode(&dec, frame.data(),
                                   static_cast<unsigned int>(frame.size()),
                                   nullptr, 0),
                  VPX_CODEC_OK);
      }
      ASSERT_EQ(vpx_codec_destroy(&dec), VPX_CODEC_OK);
    }
#endif  // CONFIG_VP9_DECODER

    vpx_img_free(img);
    ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
  }
}

// Bug: 587634710.
// Verify multi-spatial-layer SVC in BYPASS mode rejects encoding without
// VP9E_SET_SVC_REF_FRAME_CONFIG (instead of leaving spatial_layer_id at 0 and
// overflowing pending_frame_sizes), and rejects invalid temporal_layering_mode.
TEST(EncodeAPI, SvcBypassMultiSpatialWithoutRefFrameConfig) {
  constexpr unsigned int kWidth = 254;
  constexpr unsigned int kHeight = 254;
  constexpr int kBitrate = 174;
  constexpr int kMinQ = 31;
  constexpr int kMaxQ = 55;
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);

  cfg.g_w = kWidth;
  cfg.g_h = kHeight;
  cfg.g_lag_in_frames = 0;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.rc_end_usage = VPX_CBR;
  cfg.rc_target_bitrate = kBitrate * 4;
  cfg.rc_min_quantizer = kMinQ;
  cfg.rc_max_quantizer = kMaxQ;
  cfg.ss_number_layers = 2;
  cfg.ts_number_layers = 2;
  cfg.ts_rate_decimator[0] = 2;
  cfg.ts_rate_decimator[1] = 1;
  cfg.ts_periodicity = 2;
  cfg.ts_layer_id[0] = 0;
  cfg.ts_layer_id[1] = 1;
  for (unsigned int sl = 0; sl < 2; ++sl) {
    cfg.ss_target_bitrate[sl] = kBitrate * 2 * (sl + 1);
    for (unsigned int tl = 0; tl < 2; ++tl) {
      cfg.layer_target_bitrate[sl * 2 + tl] = kBitrate * (sl * 2 + tl + 1);
    }
  }

  // Out-of-range temporal_layering_mode must fail init.
  vpx_codec_ctx_t ctx = {};
  cfg.temporal_layering_mode = -1;
  EXPECT_EQ(vpx_codec_enc_init(&ctx, iface, &cfg, 0), VPX_CODEC_INVALID_PARAM);
  cfg.temporal_layering_mode = VP9E_TEMPORAL_LAYERING_MODE_0212 + 1;
  EXPECT_EQ(vpx_codec_enc_init(&ctx, iface, &cfg, 0), VPX_CODEC_INVALID_PARAM);

  cfg.temporal_layering_mode = VP9E_TEMPORAL_LAYERING_MODE_BYPASS;
  ASSERT_EQ(vpx_codec_enc_init(&ctx, iface, &cfg, 0), VPX_CODEC_OK);

  vpx_svc_extra_cfg_t svc = {};
  for (unsigned int sl = 0; sl < 2; ++sl) {
    svc.scaling_factor_num[sl] = 1;
    svc.scaling_factor_den[sl] = (sl == 0) ? 2 : 1;
    svc.speed_per_layer[sl] = 5;
    for (unsigned int tl = 0; tl < 2; ++tl) {
      svc.min_quantizers[sl * 2 + tl] = kMinQ;
      svc.max_quantizers[sl * 2 + tl] = kMaxQ;
    }
  }
  ASSERT_EQ(vpx_codec_control(&ctx, VP9E_SET_SVC, 1), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&ctx, VP9E_SET_SVC_PARAMETERS, &svc),
            VPX_CODEC_OK);

  vpx_image_t *const image =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, kWidth, kHeight);
  ASSERT_NE(image, nullptr);

  // Without VP9E_SET_SVC_REF_FRAME_CONFIG, multi-spatial BYPASS encode must
  // return VPX_CODEC_INVALID_PARAM with no output packets.
  for (unsigned int frame = 0; frame < 2; ++frame) {
    vpx_svc_layer_id_t id = {};
    id.spatial_layer_id = frame & 1;
    id.temporal_layer_id = frame & 1;
    for (int sl = 0; sl < 2; ++sl) {
      id.temporal_layer_id_per_spatial[sl] = (frame + sl) & 1;
    }
    ASSERT_EQ(vpx_codec_control(&ctx, VP9E_SET_SVC_LAYER_ID, &id),
              VPX_CODEC_OK);
    EXPECT_EQ(vpx_codec_encode(&ctx, image, frame, 1, 0, VPX_DL_REALTIME),
              VPX_CODEC_INVALID_PARAM);
    vpx_codec_iter_t iter = nullptr;
    EXPECT_EQ(vpx_codec_get_cx_data(&ctx, &iter), nullptr);
  }

  // Setting VP9E_SET_SVC_REF_FRAME_CONFIG allows encoding to proceed cleanly.
  vpx_svc_layer_id_t id = {};
  id.spatial_layer_id = 0;
  id.temporal_layer_id = 0;
  ASSERT_EQ(vpx_codec_control(&ctx, VP9E_SET_SVC_LAYER_ID, &id), VPX_CODEC_OK);
  vpx_svc_ref_frame_config_t ref_cfg = {};
  for (int sl = 0; sl < 2; ++sl) {
    ref_cfg.lst_fb_idx[sl] = sl;
    ref_cfg.gld_fb_idx[sl] = (sl > 0) ? sl - 1 : 0;
    ref_cfg.alt_fb_idx[sl] = 2 + sl;
    ref_cfg.reference_last[sl] = 0;
    ref_cfg.update_buffer_slot[sl] = (1 << sl);
  }
  ASSERT_EQ(vpx_codec_control(&ctx, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
            VPX_CODEC_OK);
  ASSERT_EQ(
      vpx_codec_encode(&ctx, image, 2, 1, VPX_EFLAG_FORCE_KF, VPX_DL_REALTIME),
      VPX_CODEC_OK);
  vpx_codec_iter_t iter = nullptr;
  const vpx_codec_cx_pkt_t *const pkt = vpx_codec_get_cx_data(&ctx, &iter);
  ASSERT_NE(pkt, nullptr);
  EXPECT_EQ(pkt->kind, VPX_CODEC_CX_FRAME_PKT);
  EXPECT_GT(pkt->data.frame.sz, 0u);

  vpx_img_free(image);
  ASSERT_EQ(vpx_codec_destroy(&ctx), VPX_CODEC_OK);
}

#if !CONFIG_REALTIME_ONLY
// Bug: 586165753.
// Verify that downsizing via vpx_codec_enc_config_set() to non-superblock
// multiples with multithreading (both tile-MT and row-MT) clears stale
// MODE_INFO pointers from the border/padding of both mi_grid_base and
// prev_mi_grid_base.
TEST(EncodeAPI, Vp9ResizeDownMultithreadStaleMiGrid) {
  struct Step {
    unsigned int w;
    unsigned int h;
    int frames;
  };
  // 1. 1280x128 (1 frame) populates one MI grid and swaps it into
  //    prev_mi_grid_base; downsizing to 1024x1 (4 tiles, mi_rows = 1) and
  //    encoding 2 frames swaps that grid back into mi_grid_base on the second
  //    frame.
  // 2. 1280x128 (2 frames) populates both ping-pong MI grids; downsizing to
  //    1027x67 (4 tiles, mi_cols = 129, mi_rows = 9) exercises both bottom and
  //    right MI_BLOCK_SIZE padding rows/columns across consecutive frames.
  const Step kSteps[] = {
    { 1280, 128, 1 },
    { 1024, 1, 2 },
    { 1280, 128, 2 },
    { 1027, 67, 2 },
  };

  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  for (int row_mt : { 0, 1 }) {
    SCOPED_TRACE(row_mt ? "row_mt=1" : "row_mt=0");
    vpx_codec_enc_cfg_t cfg;
    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
    cfg.g_threads = 8;
    cfg.g_w = kSteps[0].w;
    cfg.g_h = kSteps[0].h;
    cfg.g_pass = VPX_RC_ONE_PASS;
    cfg.g_lag_in_frames = 0;
    cfg.rc_end_usage = VPX_VBR;

    vpx_codec_ctx_t enc;
    ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 3), VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_TILE_COLUMNS, 2), VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_ROW_MT, row_mt), VPX_CODEC_OK);

    vpx_codec_pts_t pts = 0;
    for (const auto &step : kSteps) {
      cfg.g_w = step.w;
      cfg.g_h = step.h;
      ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK)
          << vpx_codec_error_detail(&enc);

      vpx_image_t *const img =
          CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, step.w, step.h);
      ASSERT_NE(img, nullptr);
      for (int i = 0; i < step.frames; ++i) {
        const vpx_enc_frame_flags_t flags = (i == 0) ? VPX_EFLAG_FORCE_KF : 0;
        ASSERT_EQ(
            vpx_codec_encode(&enc, img, pts++, 1, flags, VPX_DL_GOOD_QUALITY),
            VPX_CODEC_OK)
            << vpx_codec_error_detail(&enc);
      }
      vpx_img_free(img);
    }

    ASSERT_EQ(vpx_codec_encode(&enc, nullptr, 0, 1, 0, VPX_DL_GOOD_QUALITY),
              VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
  }
}
#endif  // !CONFIG_REALTIME_ONLY

// Verify that reusing the cached superblock partition MV in
// combined_motion_search() validates the candidate against x->mv_limits so
// vp9_mv_bit_cost() / mv_cost() cannot read out of bounds for extreme ref_mv.
// Bug: 591187675
TEST(EncodeAPI, Vp9ReusedPartitionMvCostRange) {
  constexpr int kWidth = 128;
  constexpr int kHeight = 16384;
  constexpr int kBlock = 64;
  constexpr int kTargetBlock = 254;
  constexpr int kTargetY = kTargetBlock * kBlock;

  // Generate a non-repeating vertical luma texture across 8-pixel-wide columns
  // using coprime vertical periods (256, 17, 257) so motion estimation locks
  // onto the exact vertical displacement of each 64x64 superblock row.
  auto pattern = [](int x, int y) -> uint8_t {
    if (x >= 64) return static_cast<uint8_t>((y / 17) & 255);
    switch ((x >> 3) & 3) {
      case 0: return static_cast<uint8_t>(y & 255);
      case 1: return static_cast<uint8_t>((y / 17) & 255);
      case 2: return static_cast<uint8_t>((y / 257) & 255);
      default: return static_cast<uint8_t>((y + (y / 257) * 73) & 255);
    }
  };

  // Build the initial 128x16384 luma keyframe populated with pattern(x, y).
  auto make_base_frame = [&]() {
    std::vector<uint8_t> y(kWidth * kHeight);
    for (int row = 0; row < kHeight; ++row) {
      const int off = row * kWidth;
      for (int col = 0; col < kWidth; ++col) {
        y[off + col] = pattern(col, row);
      }
    }
    return y;
  };

  // Build the next luma frame by shifting each 64x64 superblock row vertically
  // relative to `prev`: block `b` shifts by `-b * ramp_step` pixels so adjacent
  // rows differ by only `-ramp_step` while accumulating a large negative MV
  // down the tall frame. When `trigger` is true, `kTargetBlock` instead shifts
  // by +32 pixels so partition int-pro ME caches a positive MV (+256 in
  // 1/8-pel) while block `kTargetBlock - 1` above supplies an extreme negative
  // ref_mv.
  auto make_delta_frame = [&](const std::vector<uint8_t> &prev, bool trigger,
                              int ramp_step) {
    std::vector<uint8_t> out(prev.size());
    for (int block = 0; block < kHeight / kBlock; ++block) {
      const int y0 = block * kBlock;
      const int dy =
          (trigger && block == kTargetBlock) ? 32 : -block * ramp_step;
      for (int row = 0; row < kBlock; ++row) {
        const int src_y = ((y0 + row + dy) % kHeight + kHeight) % kHeight;
        memcpy(&out[(y0 + row) * kWidth], &prev[src_y * kWidth], kWidth);
      }
    }
    return out;
  };

  // Flip the MSB of every 32nd luma sample to raise per-superblock source SAD
  // (driving content_state_sb to kVeryHighSad so choose_partitioning() runs
  // int-pro ME and enables sb_use_mv_part). When `preserve_target` is true,
  // keep `kTargetBlock` unperturbed so its +32-pixel match stays clean.
  auto perturb = [&](std::vector<uint8_t> &y, bool preserve_target) {
    for (size_t i = 0; i < y.size(); i += 32) {
      const int row = static_cast<int>(i / kWidth);
      if (preserve_target && row >= kTargetY && row < kTargetY + kBlock) {
        continue;
      }
      y[i] ^= 0x80;
    }
  };

  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  // Test speeds 8 and 9 where sb_use_mv_part is active in nonrd pickmode.
  for (int speed : { 8, 9 }) {
    SCOPED_TRACE(testing::Message() << "speed=" << speed);
    vpx_codec_enc_cfg_t cfg;
    ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
    cfg.g_w = kWidth;
    cfg.g_h = kHeight;
    cfg.g_timebase.num = 1;
    cfg.g_timebase.den = 90000;
    cfg.g_pass = VPX_RC_ONE_PASS;
    cfg.g_lag_in_frames = 0;
    cfg.g_threads = 1;
    cfg.rc_end_usage = VPX_CBR;
    cfg.rc_target_bitrate = 1000;
    cfg.rc_min_quantizer = 8;
    cfg.rc_max_quantizer = 52;
    cfg.rc_undershoot_pct = 50;
    cfg.rc_overshoot_pct = 50;
    cfg.rc_buf_initial_sz = 500;
    cfg.rc_buf_optimal_sz = 600;
    cfg.rc_buf_sz = 1000;
    cfg.kf_mode = VPX_KF_DISABLED;

    vpx_codec_ctx_t enc;
    ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, speed), VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_MAX_INTRA_BITRATE_PCT, 300),
              VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_AQ_MODE, 3), VPX_CODEC_OK);
    ASSERT_EQ(
        vpx_codec_control(&enc, VP9E_SET_TUNE_CONTENT, VP9E_CONTENT_SCREEN),
        VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_STATIC_THRESHOLD, 1),
              VPX_CODEC_OK);

    vpx_image_t *const img =
        vpx_img_alloc(nullptr, VPX_IMG_FMT_I420, kWidth, kHeight, 16);
    ASSERT_NE(img, nullptr);

    std::vector<std::vector<uint8_t>> encoded_frames;
    // Copy luma plane `y` into `img` (with neutral 128 chroma), encode one
    // real-time VP9 frame at 1 fps (90 kHz timebase), and collect output
    // bitstream packets for decode verification.
    auto encode_frame = [&](const std::vector<uint8_t> &y, int idx,
                            vpx_enc_frame_flags_t flags) {
      for (int r = 0; r < kHeight; ++r) {
        memcpy(img->planes[VPX_PLANE_Y] + r * img->stride[VPX_PLANE_Y],
               &y[r * kWidth], kWidth);
      }
      for (int r = 0; r < kHeight / 2; ++r) {
        memset(img->planes[VPX_PLANE_U] + r * img->stride[VPX_PLANE_U], 128,
               kWidth / 2);
        memset(img->planes[VPX_PLANE_V] + r * img->stride[VPX_PLANE_V], 128,
               kWidth / 2);
      }
      ASSERT_EQ(vpx_codec_encode(&enc, img, idx * 90000LL, 90000, flags,
                                 VPX_DL_REALTIME),
                VPX_CODEC_OK)
          << vpx_codec_error_detail(&enc);
      vpx_codec_iter_t iter = nullptr;
      const vpx_codec_cx_pkt_t *pkt;
      while ((pkt = vpx_codec_get_cx_data(&enc, &iter)) != nullptr) {
        if (pkt->kind == VPX_CODEC_CX_FRAME_PKT) {
          const auto *buf = static_cast<const uint8_t *>(pkt->data.frame.buf);
          encoded_frames.emplace_back(buf, buf + pkt->data.frame.sz);
        }
      }
    };

    std::vector<uint8_t> y = make_base_frame();
    int idx = 0;
    encode_frame(y, idx++, VPX_EFLAG_FORCE_KF);

    // Ramp per-block vertical shift so block 253 reaches an extreme negative
    // ref_mv before the trigger frame.
    const int ramp_steps[] = { 1, 7, 8 };
    for (int i = 0; i < 3; ++i) {
      y = make_delta_frame(y, false, ramp_steps[i]);
      if (i == 0) perturb(y, false);
      encode_frame(y, idx++, 0);
    }

    // Shift target block +32 so partition int-pro ME caches a positive MV
    // while its top neighbor supplies an extreme negative ref_mv.
    y = make_delta_frame(y, true, 8);
    perturb(y, true);
    encode_frame(y, idx++, 0);

    EXPECT_EQ(encoded_frames.size(), 5u);

#if CONFIG_VP9_DECODER &&  \
    (!CONFIG_SIZE_LIMIT || \
     (DECODE_WIDTH_LIMIT >= 128 && DECODE_HEIGHT_LIMIT >= 16384))
    // Verify the encoded stream decodes cleanly.
    vpx_codec_ctx_t dec;
    ASSERT_EQ(vpx_codec_dec_init(&dec, vpx_codec_vp9_dx(), nullptr, 0),
              VPX_CODEC_OK);
    for (const auto &frame : encoded_frames) {
      EXPECT_EQ(
          vpx_codec_decode(&dec, frame.data(),
                           static_cast<unsigned int>(frame.size()), nullptr, 0),
          VPX_CODEC_OK);
    }
    ASSERT_EQ(vpx_codec_destroy(&dec), VPX_CODEC_OK);
#endif  // CONFIG_VP9_DECODER && (!CONFIG_SIZE_LIMIT || ...)

    vpx_img_free(img);
    ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
  }
}

// Sets an ROI map at one frame size and keeps encoding after
// vpx_codec_enc_config_set() changes the frame size. The ROI map is only as
// large as the frame it was set for, so ROI is disabled for frames of another
// size, and a new map may be set for the new size. The output is decoded to
// check that it stays consistent across the size changes.
void EncodeWithRoiMapAcrossResize(int init_w, int init_h, int roi_w, int roi_h,
                                  int new_w, int new_h, int aq_mode = 0,
                                  bool skip_background = false) {
  vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = init_w;
  cfg.g_h = init_h;
  cfg.g_lag_in_frames = 0;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.rc_end_usage = VPX_CBR;
  cfg.rc_target_bitrate = 500;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 7), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_AQ_MODE, aq_mode), VPX_CODEC_OK);
#if CONFIG_VP9_DECODER
  vpx_codec_ctx_t dec;
  ASSERT_EQ(vpx_codec_dec_init(&dec, vpx_codec_vp9_dx(), nullptr, 0),
            VPX_CODEC_OK);
#endif

  libvpx_test::ACMRandom rng;
  int pts = 0;
  auto encode_frames = [&](int w, int h, int count) {
    std::unique_ptr<vpx_image_t, decltype(&vpx_img_free)> img(
        vpx_img_alloc(nullptr, VPX_IMG_FMT_I420, w, h, 1), &vpx_img_free);
    ASSERT_NE(img, nullptr);
    // Random texture, so that the ROI segments are coded differently.
    for (int plane = 0; plane < 3; ++plane) {
      const int shift = plane > 0;
      for (int y = 0; y < (h + shift) >> shift; ++y) {
        for (int x = 0; x < (w + shift) >> shift; ++x) {
          img->planes[plane][y * img->stride[plane] + x] = rng.Rand8();
        }
      }
    }
    for (int i = 0; i < count; ++i) {
      ASSERT_EQ(vpx_codec_encode(&enc, img.get(), pts++, 1, 0, VPX_DL_REALTIME),
                VPX_CODEC_OK);
      vpx_codec_iter_t iter = nullptr;
      const vpx_codec_cx_pkt_t *pkt;
      while ((pkt = vpx_codec_get_cx_data(&enc, &iter)) != nullptr) {
        if (pkt->kind != VPX_CODEC_CX_FRAME_PKT) continue;
#if CONFIG_VP9_DECODER
        ASSERT_EQ(
            vpx_codec_decode(
                &dec, static_cast<const uint8_t *>(pkt->data.frame.buf),
                static_cast<unsigned int>(pkt->data.frame.sz), nullptr, 0),
            VPX_CODEC_OK);
        vpx_codec_iter_t dec_iter = nullptr;
        const vpx_image_t *const dec_img = vpx_codec_get_frame(&dec, &dec_iter);
        ASSERT_NE(dec_img, nullptr);
        vp9_ref_frame_t enc_ref = {};
        enc_ref.idx = 0;
        ASSERT_EQ(vpx_codec_control(&enc, VP9_GET_REFERENCE, &enc_ref),
                  VPX_CODEC_OK);
        ASSERT_EQ(enc_ref.img.d_w, dec_img->d_w);
        ASSERT_EQ(enc_ref.img.d_h, dec_img->d_h);
        for (int plane = 0; plane < 3; ++plane) {
          const int shift = plane > 0;
          const unsigned int plane_w = (dec_img->d_w + shift) >> shift;
          const unsigned int plane_h = (dec_img->d_h + shift) >> shift;
          for (unsigned int y = 0; y < plane_h; ++y) {
            ASSERT_EQ(
                memcmp(
                    enc_ref.img.planes[plane] + y * enc_ref.img.stride[plane],
                    dec_img->planes[plane] + y * dec_img->stride[plane],
                    plane_w),
                0);
          }
        }
#endif
      }
    }
  };
  auto set_size = [&](int w, int h) {
    cfg.g_w = w;
    cfg.g_h = h;
    ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);
  };
  auto set_roi_map = [&](int w, int h) {
    // The ROI map is in 8x8 block units.
    const unsigned int rows = (h + 7) >> 3;
    const unsigned int cols = (w + 7) >> 3;
    std::vector<uint8_t> roi_map(rows * cols);
    for (size_t i = 0; i < roi_map.size(); ++i) {
      roi_map[i] =
          static_cast<uint8_t>((skip_background && i % 4 == 3) ? 3 : i & 1);
    }
    vpx_roi_map_t roi = {};
    roi.rows = rows;
    roi.cols = cols;
    roi.roi_map = roi_map.data();
    roi.delta_q[1] = -10;
    // Segment 3 is the background that is skipped (BACKGROUND_SEG_SKIP_ID).
    if (skip_background) roi.skip[3] = 1;
    for (int i = 0; i < 8; ++i) roi.ref_frame[i] = -1;
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_ROI_MAP, &roi), VPX_CODEC_OK);
  };

  ASSERT_NO_FATAL_FAILURE(encode_frames(init_w, init_h, 2));
  if (roi_w != init_w || roi_h != init_h) {
    ASSERT_NO_FATAL_FAILURE(set_size(roi_w, roi_h));
    ASSERT_NO_FATAL_FAILURE(encode_frames(roi_w, roi_h, 2));
  }
  ASSERT_NO_FATAL_FAILURE(set_roi_map(roi_w, roi_h));
  // Past the first 20 frames after the key frame
  // (FRAMES_NO_SKIPPING_AFTER_KEY), when the skip segment is applied.
  ASSERT_NO_FATAL_FAILURE(encode_frames(roi_w, roi_h, 22));

  ASSERT_NO_FATAL_FAILURE(set_size(new_w, new_h));
  ASSERT_NO_FATAL_FAILURE(encode_frames(new_w, new_h, 3));
  // A map for the new size applies to it.
  ASSERT_NO_FATAL_FAILURE(set_roi_map(new_w, new_h));
  ASSERT_NO_FATAL_FAILURE(encode_frames(new_w, new_h, 3));
  // Back to the first map's size: the second map does not describe it.
  ASSERT_NO_FATAL_FAILURE(set_size(roi_w, roi_h));
  ASSERT_NO_FATAL_FAILURE(encode_frames(roi_w, roi_h, 3));

#if CONFIG_VP9_DECODER
  ASSERT_EQ(vpx_codec_destroy(&dec), VPX_CODEC_OK);
#endif
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

// The new frame size is larger than the initial one.
TEST(EncodeAPI, Vp9RoiMapGrowFrameSize) {
  EncodeWithRoiMapAcrossResize(64, 64, 64, 64, 640, 480);
}

// The new frame size is within the initial one, so the encoder's frame
// buffers are not reallocated.
TEST(EncodeAPI, Vp9RoiMapGrowFrameSizeWithinInitialSize) {
  EncodeWithRoiMapAcrossResize(640, 480, 64, 64, 640, 480);
}

// A smaller frame size.
TEST(EncodeAPI, Vp9RoiMapShrinkFrameSize) {
  EncodeWithRoiMapAcrossResize(640, 480, 640, 480, 64, 64);
}

// With cyclic refresh, which ROI replaces, and a size change that does not
// force a key frame.
TEST(EncodeAPI, Vp9RoiMapCyclicRefreshResize) {
  EncodeWithRoiMapAcrossResize(640, 480, 640, 480, 320, 240,
                               /*aq_mode=*/3);
}

// With cyclic refresh and an ROI map that skips the background segment, which
// turns cyclic refresh off.
TEST(EncodeAPI, Vp9RoiMapCyclicRefreshSkipResize) {
  EncodeWithRoiMapAcrossResize(640, 480, 640, 480, 320, 240,
                               /*aq_mode=*/3, /*skip_background=*/true);
}

#if !CONFIG_REALTIME_ONLY
// With variance AQ (aq_mode = 1), ensuring ROI is disabled on resize instead of
// overriding AQ segment IDs in set_segment_index().
TEST(EncodeAPI, Vp9RoiMapVarianceAqResize) {
  EncodeWithRoiMapAcrossResize(640, 480, 640, 480, 320, 240,
                               /*aq_mode=*/1);
}
#endif  // !CONFIG_REALTIME_ONLY
#endif  // CONFIG_VP9_ENCODER

#if VPX_TEST_CAN_EXHAUST_ADDRESS_SPACE
#if (CONFIG_VP8_ENCODER && CONFIG_POSTPROC) || \
    (CONFIG_VP9_ENCODER && CONFIG_VP9_POSTPROC)
void RunPreviewPostProcAllocFailTest(vpx_codec_iface_t *iface) {
  constexpr unsigned int kWidth = 32;
  constexpr unsigned int kHeight = 32;

  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = kWidth;
  cfg.g_h = kHeight;
  cfg.g_lag_in_frames = 0;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 8), VPX_CODEC_OK);

  vp8_postproc_cfg_t pp = { VP8_DEBLOCK, 4, 0 };
  ASSERT_EQ(vpx_codec_control(&enc, VP8_SET_POSTPROC, &pp), VPX_CODEC_OK);

  vpx_image_t *const img =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, kWidth, kHeight);
  ASSERT_NE(img, nullptr);
  vpx_image_t *const ref_img =
      CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, kWidth, kHeight);
  ASSERT_NE(ref_img, nullptr);

  ASSERT_EQ(vpx_codec_encode(&enc, img, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  EXPECT_NE(vpx_codec_get_preview_frame(&enc), nullptr);

  pp.post_proc_flag = VP8_DEBLOCK | VP8_MFQE;
  ASSERT_EQ(vpx_codec_control(&enc, VP8_SET_POSTPROC, &pp), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_encode(&enc, img, 1, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);

  const vpx_image_t *oom_img = nullptr;
  bool armed = false;
  bool restored = false;
  {
    libvpx_test::ScopedAddressSpaceExhaustion exhaustion;
    armed = exhaustion.IsArmed();
    if (armed) {
      oom_img = vpx_codec_get_preview_frame(&enc);
    }
    restored = exhaustion.Restore();
  }
  EXPECT_TRUE(armed);
  EXPECT_TRUE(restored);
  EXPECT_EQ(oom_img, nullptr);

  vpx_ref_frame_t ref_frame = { VP8_LAST_FRAME, *ref_img };
  EXPECT_EQ(vpx_codec_control(&enc, VP8_COPY_REFERENCE, &ref_frame),
            VPX_CODEC_OK);
  if (IsVP9(iface)) {
    vp9_ref_frame_t vp9_ref = {};
    EXPECT_EQ(vpx_codec_control(&enc, VP9_GET_REFERENCE, &vp9_ref),
              VPX_CODEC_OK);
    EXPECT_NE(vp9_ref.img.planes[VPX_PLANE_Y], nullptr);
  }
  vpx_img_free(ref_img);

  // Verify the encoder preview remains usable after restoring memory limits.
  ASSERT_EQ(vpx_codec_encode(&enc, img, 2, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  EXPECT_NE(vpx_codec_get_preview_frame(&enc), nullptr);
  if (IsVP9(iface)) {
    vp9_ref_frame_t vp9_ref = {};
    EXPECT_EQ(vpx_codec_control(&enc, VP9_GET_REFERENCE, &vp9_ref),
              VPX_CODEC_OK);
    EXPECT_NE(vp9_ref.img.planes[VPX_PLANE_Y], nullptr);
  }

  vpx_img_free(img);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}
#endif

#if CONFIG_VP8_ENCODER && CONFIG_POSTPROC
TEST(EncodeAPI, Vp8PreviewPostProcAllocFail) {
  RunPreviewPostProcAllocFailTest(vpx_codec_vp8_cx());
}
#endif  // CONFIG_VP8_ENCODER && CONFIG_POSTPROC

#if CONFIG_VP9_ENCODER && CONFIG_VP9_POSTPROC
TEST(EncodeAPI, Vp9PreviewPostProcAllocFail) {
  RunPreviewPostProcAllocFailTest(vpx_codec_vp9_cx());
}
#endif  // CONFIG_VP9_ENCODER && CONFIG_VP9_POSTPROC
#endif  // VPX_TEST_CAN_EXHAUST_ADDRESS_SPACE

#if CONFIG_VP9_ENCODER
// Regression test for OOB read in NEWMV search on an unscaled LAST_FRAME
// inter-layer reference after disabling and re-enabling the top spatial layer.
// Bug: 590961992.
TEST(EncodeAPI, Vp9SvcLastInterLayerNewmvScreenContent) {
  const vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg = {};
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_w = 960;
  cfg.g_h = 540;
  cfg.g_timebase.num = 1;
  cfg.g_timebase.den = 30;
  cfg.g_lag_in_frames = 0;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.rc_end_usage = VPX_CBR;
  cfg.rc_buf_initial_sz = 500;
  cfg.rc_buf_optimal_sz = 600;
  cfg.rc_buf_sz = 1000;
  cfg.rc_min_quantizer = 2;
  cfg.rc_max_quantizer = 56;
  cfg.rc_dropframe_thresh = 30;
  cfg.rc_target_bitrate = 1500;
  cfg.g_threads = 1;
  cfg.ss_number_layers = 2;
  cfg.ts_number_layers = 1;
  cfg.temporal_layering_mode = VP9E_TEMPORAL_LAYERING_MODE_BYPASS;
  cfg.ss_target_bitrate[0] = 500;
  cfg.ss_target_bitrate[1] = 1000;
  cfg.layer_target_bitrate[0] = 500;
  cfg.layer_target_bitrate[1] = 1000;
  cfg.ts_rate_decimator[0] = 1;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, 0), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 8), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_AQ_MODE, 3), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_TUNE_CONTENT, VP9E_CONTENT_SCREEN),
            VPX_CODEC_OK);

  vpx_svc_extra_cfg_t svc_cfg = {};
  for (int i = 0; i < 2; ++i) {
    svc_cfg.max_quantizers[i] = 56;
    svc_cfg.min_quantizers[i] = 2;
    svc_cfg.speed_per_layer[i] = 8;
  }
  svc_cfg.scaling_factor_num[0] = 1;
  svc_cfg.scaling_factor_den[0] = 2;
  svc_cfg.scaling_factor_num[1] = 1;
  svc_cfg.scaling_factor_den[1] = 1;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);

  // Deterministic noise + +/-delta 1px checkerboard: averages out on 2x
  // downsampled SL0 (so SL0 stays static and picks (0, 0) base MVs) while
  // varying SL1 each frame (so SL1 does not early-exit NEWMV search).
  auto fill_frame = [](vpx_image_t *img, int delta) {
    const int w = img->d_w, h = img->d_h;
    uint32_t s = 0x13572468u;
    for (int y = 0; y < h; ++y) {
      uint8_t *row = img->planes[0] + y * img->stride[0];
      for (int x = 0; x < w; ++x) {
        s = (s >> 1) ^ ((s & 1) ? 0x80200003u : 0u);
        const int base = 100 + static_cast<int>(s % 56);
        const int offset = ((x + y) & 1) ? delta : -delta;
        row[x] = static_cast<uint8_t>(base + offset);
      }
    }
    for (int p = 1; p < 3; ++p) {
      const int cw = (w + 1) >> 1;
      const int ch = (h + 1) >> 1;
      for (int y = 0; y < ch; ++y) {
        memset(img->planes[p] + y * img->stride[p], 128, cw);
      }
    }
  };

  vpx_image_t *img_full = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, 960, 540);
  vpx_image_t *img_half = CreateImage(VPX_BITS_8, VPX_IMG_FMT_I420, 480, 270);
  ASSERT_NE(img_full, nullptr);
  ASSERT_NE(img_half, nullptr);

  vpx_codec_pts_t pts = 0;
  auto encode_layer = [&](vpx_image_t *img, int sid,
                          vpx_svc_ref_frame_config_t &ref_cfg,
                          vpx_enc_frame_flags_t flags) {
    vpx_svc_layer_id_t layer_id = {};
    layer_id.spatial_layer_id = sid;
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_LAYER_ID, &layer_id),
              VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_REF_FRAME_CONFIG, &ref_cfg),
              VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_encode(&enc, img, pts, 1, flags, VPX_DL_REALTIME),
              VPX_CODEC_OK);
  };

  // Encode 2 superframes with both spatial layers active.
  for (int f = 0; f < 2; ++f) {
    fill_frame(img_full, (f & 1) ? 100 : 20);
    vpx_svc_ref_frame_config_t ref_cfg = {};
    ref_cfg.lst_fb_idx[0] = 0;
    ref_cfg.reference_last[0] = (f > 0) ? 1 : 0;
    ref_cfg.update_buffer_slot[0] = (1 << 0);
    ref_cfg.lst_fb_idx[1] = 0;
    ref_cfg.reference_last[1] = 1;
    ref_cfg.gld_fb_idx[1] = 1;
    ref_cfg.reference_golden[1] = (f > 0) ? 1 : 0;
    ref_cfg.update_buffer_slot[1] = (1 << 1);
    ASSERT_NO_FATAL_FAILURE(
        encode_layer(img_full, 0, ref_cfg, (f == 0) ? VPX_EFLAG_FORCE_KF : 0));
    ASSERT_NO_FATAL_FAILURE(encode_layer(img_full, 1, ref_cfg, 0));
    ++pts;
  }

  // Disable top spatial layer (SL0 becomes 1/1, resetting its phase to 0).
  cfg.g_w = 480;
  cfg.g_h = 270;
  cfg.rc_target_bitrate = 500;
  cfg.ss_target_bitrate[1] = 0;
  cfg.layer_target_bitrate[1] = 0;
  svc_cfg.scaling_factor_num[0] = 1;
  svc_cfg.scaling_factor_den[0] = 1;
  svc_cfg.scaling_factor_num[1] = 1;
  svc_cfg.scaling_factor_den[1] = 1;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_OK);

  for (int f = 0; f < 2; ++f) {
    fill_frame(img_half, 0);
    vpx_svc_ref_frame_config_t ref_cfg = {};
    ref_cfg.lst_fb_idx[0] = 0;
    ref_cfg.reference_last[0] = 1;
    ref_cfg.update_buffer_slot[0] = (1 << 0);
    ASSERT_NO_FATAL_FAILURE(encode_layer(img_half, 0, ref_cfg, 0));
    ++pts;
  }

  // Re-enable top spatial layer; both LAST and GOLDEN reference SL0 so
  // inter_layer_ref is overwritten to GOLDEN_FRAME, leaving
  // force_mv_inter_layer == 0 on LAST_FRAME even when phase resets to 8.
  cfg.g_w = 960;
  cfg.g_h = 540;
  cfg.rc_target_bitrate = 4000;
  cfg.ss_target_bitrate[0] = 500;
  cfg.ss_target_bitrate[1] = 3500;
  cfg.layer_target_bitrate[0] = 500;
  cfg.layer_target_bitrate[1] = 3500;
  svc_cfg.scaling_factor_num[0] = 1;
  svc_cfg.scaling_factor_den[0] = 2;
  svc_cfg.scaling_factor_num[1] = 1;
  svc_cfg.scaling_factor_den[1] = 1;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_OK);

  for (int f = 0; f < 4; ++f) {
    fill_frame(img_full, (f & 1) ? 100 : 20);
    vpx_svc_ref_frame_config_t ref_cfg = {};
    ref_cfg.lst_fb_idx[0] = 0;
    ref_cfg.reference_last[0] = 1;
    ref_cfg.update_buffer_slot[0] = (1 << 0);
    ref_cfg.lst_fb_idx[1] = 0;
    ref_cfg.reference_last[1] = 1;
    ref_cfg.gld_fb_idx[1] = 0;
    ref_cfg.reference_golden[1] = 1;
    ref_cfg.update_buffer_slot[1] = (1 << 1);
    ASSERT_NO_FATAL_FAILURE(encode_layer(img_full, 0, ref_cfg, 0));
    ASSERT_NO_FATAL_FAILURE(encode_layer(img_full, 1, ref_cfg, 0));
    ++pts;
  }

  vpx_img_free(img_full);
  vpx_img_free(img_half);
  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

TEST(EncodeAPI, Vp9ExternalDownwardResizeNonAligned4Threads) {
  vpx_codec_enc_cfg_t cfg;
  ASSERT_EQ(vpx_codec_enc_config_default(vpx_codec_vp9_cx(), &cfg, 0),
            VPX_CODEC_OK);
  cfg.g_w = 640;
  cfg.g_h = 480;
  cfg.g_threads = 4;
  cfg.g_lag_in_frames = 0;
  cfg.rc_end_usage = VPX_CBR;
  cfg.rc_target_bitrate = 500;
  cfg.kf_mode = VPX_KF_AUTO;
  cfg.kf_min_dist = 10;
  cfg.kf_max_dist = 10;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, vpx_codec_vp9_cx(), &cfg, 0),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 6), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_ROW_MT, 1), VPX_CODEC_OK);

  libvpx_test::ACMRandom rnd(libvpx_test::ACMRandom::DeterministicSeed());
  auto encode_frames = [&](unsigned int w, unsigned int h, int start_pts,
                           int count) {
    std::unique_ptr<vpx_image_t, decltype(&vpx_img_free)> img(
        vpx_img_alloc(nullptr, VPX_IMG_FMT_I420, w, h, 1), vpx_img_free);
    ASSERT_NE(img, nullptr);
    const unsigned int uv_w = (w + 1) >> 1;
    const unsigned int uv_h = (h + 1) >> 1;
    for (int f = 0; f < count; ++f) {
      for (unsigned int y = 0; y < h; ++y) {
        for (unsigned int x = 0; x < w; ++x) {
          img->planes[VPX_PLANE_Y][y * img->stride[VPX_PLANE_Y] + x] =
              rnd.Rand8();
        }
      }
      for (unsigned int y = 0; y < uv_h; ++y) {
        for (unsigned int x = 0; x < uv_w; ++x) {
          img->planes[VPX_PLANE_U][y * img->stride[VPX_PLANE_U] + x] =
              rnd.Rand8();
          img->planes[VPX_PLANE_V][y * img->stride[VPX_PLANE_V] + x] =
              rnd.Rand8();
        }
      }
      ASSERT_EQ(vpx_codec_encode(&enc, img.get(), start_pts + f, 1, 0,
                                 VPX_DL_REALTIME),
                VPX_CODEC_OK);
      vpx_codec_iter_t iter = nullptr;
      while (vpx_codec_get_cx_data(&enc, &iter) != nullptr) {
      }
    }
  };

  ASSERT_NO_FATAL_FAILURE(encode_frames(640, 480, 0, 15));
  cfg.g_w = 317;
  cfg.g_h = 235;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);
  ASSERT_NO_FATAL_FAILURE(encode_frames(317, 235, 15, 25));

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}

#if CONFIG_VP9_HIGHBITDEPTH
// Regression test for signed 32-bit overflow in x_q4 during 10-bit resize
// (11587x9 -> 11587x8). Bug: 591194936.
TEST(EncodeAPI, Vp9HighbdResizeLargeWidthPhaseOverflow) {
  const vpx_codec_iface_t *const iface = vpx_codec_vp9_cx();
  vpx_codec_enc_cfg_t cfg = {};
  ASSERT_EQ(vpx_codec_enc_config_default(iface, &cfg, 0), VPX_CODEC_OK);
  cfg.g_profile = 2;
  cfg.g_bit_depth = VPX_BITS_10;
  cfg.g_input_bit_depth = 10;
  cfg.g_w = 11587;
  cfg.g_h = 9;
  cfg.g_timebase.num = 1;
  cfg.g_timebase.den = 30;
  cfg.g_lag_in_frames = 0;
  cfg.g_pass = VPX_RC_ONE_PASS;
  cfg.rc_end_usage = VPX_CBR;
  cfg.rc_target_bitrate = 1000;
  cfg.ss_number_layers = 1;
  cfg.ts_number_layers = 2;
  cfg.ts_rate_decimator[0] = 2;
  cfg.ts_rate_decimator[1] = 1;
  cfg.ts_periodicity = 2;
  cfg.ts_layer_id[0] = 0;
  cfg.ts_layer_id[1] = 1;
  cfg.ts_target_bitrate[0] = 600;
  cfg.ts_target_bitrate[1] = 1000;

  vpx_codec_ctx_t enc;
  ASSERT_EQ(vpx_codec_enc_init(&enc, iface, &cfg, VPX_CODEC_USE_HIGHBITDEPTH),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 7), VPX_CODEC_OK);

  vpx_svc_extra_cfg_t svc_cfg = {};
  svc_cfg.max_quantizers[0] = 56;
  svc_cfg.min_quantizers[0] = 2;
  svc_cfg.max_quantizers[1] = 56;
  svc_cfg.min_quantizers[1] = 2;
  svc_cfg.scaling_factor_num[0] = 1;
  svc_cfg.scaling_factor_den[0] = 1;
  svc_cfg.speed_per_layer[0] = 7;
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);

  // Encode initial 11587x9 frame to populate reference buffer.
  vpx_image_t *img9 = CreateImage(VPX_BITS_10, VPX_IMG_FMT_I42016, 11587, 9);
  ASSERT_NE(img9, nullptr);
  ASSERT_EQ(vpx_codec_encode(&enc, img9, 0, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_img_free(img9);

  // Shrink height to 8; triggers scale_and_extend_frame() at width 11587.
  cfg.g_h = 8;
  ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
            VPX_CODEC_OK);
  ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);

  vpx_image_t *img8 = CreateImage(VPX_BITS_10, VPX_IMG_FMT_I42016, 11587, 8);
  ASSERT_NE(img8, nullptr);
  ASSERT_EQ(vpx_codec_encode(&enc, img8, 1, 1, 0, VPX_DL_REALTIME),
            VPX_CODEC_OK);
  vpx_img_free(img8);

  ASSERT_EQ(vpx_codec_destroy(&enc), VPX_CODEC_OK);
}
#endif  // CONFIG_VP9_HIGHBITDEPTH

#if CONFIG_VP9_DECODER
TEST(EncodeAPI, Vp9SvcScaleSubsamplingChroma) {
  struct Case {
    vpx_img_fmt_t fmt;
    vpx_bit_depth_t bit_depth;
    unsigned int profile;
  };
  const Case cases[] = {
    { VPX_IMG_FMT_I422, VPX_BITS_8, 1 },
    { VPX_IMG_FMT_I440, VPX_BITS_8, 1 },
    { VPX_IMG_FMT_I444, VPX_BITS_8, 1 },
#if CONFIG_VP9_HIGHBITDEPTH
    { VPX_IMG_FMT_I42216, VPX_BITS_10, 3 },
    { VPX_IMG_FMT_I44016, VPX_BITS_10, 3 },
    { VPX_IMG_FMT_I44416, VPX_BITS_10, 3 },
    { VPX_IMG_FMT_I42216, VPX_BITS_12, 3 },
    { VPX_IMG_FMT_I44016, VPX_BITS_12, 3 },
    { VPX_IMG_FMT_I44416, VPX_BITS_12, 3 },
#endif
  };

  const unsigned int src_w = 128;
  const unsigned int src_h = 96;
  // 5/8 scaling (80x60) exercises the general path in both
  // vp9_scale_and_extend_frame_c() and highbd scale_and_extend_frame().
  const unsigned int sl0_w = 80;
  const unsigned int sl0_h = 60;

  for (const Case &c : cases) {
    vpx_codec_enc_cfg_t cfg;
    ASSERT_EQ(vpx_codec_enc_config_default(vpx_codec_vp9_cx(), &cfg, 0),
              VPX_CODEC_OK);
    cfg.g_profile = c.profile;
    cfg.g_w = src_w;
    cfg.g_h = src_h;
    cfg.g_bit_depth = c.bit_depth;
    cfg.g_input_bit_depth = c.bit_depth;
    cfg.g_lag_in_frames = 0;
    cfg.rc_end_usage = VPX_CBR;
    cfg.rc_target_bitrate = 500;
    cfg.ss_number_layers = 2;
    cfg.ts_number_layers = 1;
    cfg.ss_target_bitrate[0] = 500;
    cfg.ss_target_bitrate[1] = 0;
    cfg.ts_target_bitrate[0] = 500;
    cfg.layer_target_bitrate[0] = 500;
    cfg.layer_target_bitrate[1] = 0;

    const bool highbd = c.bit_depth > VPX_BITS_8;
    vpx_codec_ctx_t enc = {};
    ASSERT_EQ(vpx_codec_enc_init(&enc, vpx_codec_vp9_cx(), &cfg,
                                 highbd ? VPX_CODEC_USE_HIGHBITDEPTH : 0),
              VPX_CODEC_OK);
    std::unique_ptr<vpx_codec_ctx_t, decltype(&vpx_codec_destroy)> enc_guard(
        &enc, vpx_codec_destroy);
    ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 6), VPX_CODEC_OK);

    vpx_svc_extra_cfg_t svc_cfg = {};
    for (int i = 0; i < VPX_MAX_LAYERS; ++i) {
      svc_cfg.max_quantizers[i] = 58;
      svc_cfg.min_quantizers[i] = 2;
      svc_cfg.scaling_factor_num[i] = 1;
      svc_cfg.scaling_factor_den[i] = 1;
    }
    svc_cfg.scaling_factor_num[0] = 5;
    svc_cfg.scaling_factor_den[0] = 8;
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
              VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);

    vpx_codec_ctx_t dec = {};
    ASSERT_EQ(vpx_codec_dec_init(&dec, vpx_codec_vp9_dx(), nullptr, 0),
              VPX_CODEC_OK);
    std::unique_ptr<vpx_codec_ctx_t, decltype(&vpx_codec_destroy)> dec_guard(
        &dec, vpx_codec_destroy);

    std::unique_ptr<vpx_image_t, decltype(&vpx_img_free)> img(
        vpx_img_alloc(nullptr, c.fmt, src_w, src_h, 1), vpx_img_free);
    ASSERT_NE(img, nullptr);
    const int y_val = 128;
    const int uv_val = 1 << (c.bit_depth - 1);
    const unsigned int uv_w =
        (img->d_w + img->x_chroma_shift) >> img->x_chroma_shift;
    const unsigned int uv_h =
        (img->d_h + img->y_chroma_shift) >> img->y_chroma_shift;
    if (highbd) {
      for (unsigned int y = 0; y < img->d_h; ++y) {
        uint16_t *row = reinterpret_cast<uint16_t *>(
            img->planes[VPX_PLANE_Y] + y * img->stride[VPX_PLANE_Y]);
        for (unsigned int x = 0; x < img->d_w; ++x) row[x] = y_val;
      }
      for (unsigned int y = 0; y < uv_h; ++y) {
        uint16_t *u_row = reinterpret_cast<uint16_t *>(
            img->planes[VPX_PLANE_U] + y * img->stride[VPX_PLANE_U]);
        uint16_t *v_row = reinterpret_cast<uint16_t *>(
            img->planes[VPX_PLANE_V] + y * img->stride[VPX_PLANE_V]);
        for (unsigned int x = 0; x < uv_w; ++x) {
          u_row[x] = uv_val;
          v_row[x] = uv_val;
        }
      }
    } else {
      for (unsigned int y = 0; y < img->d_h; ++y) {
        memset(img->planes[VPX_PLANE_Y] + y * img->stride[VPX_PLANE_Y], y_val,
               img->d_w);
      }
      for (unsigned int y = 0; y < uv_h; ++y) {
        memset(img->planes[VPX_PLANE_U] + y * img->stride[VPX_PLANE_U], uv_val,
               uv_w);
        memset(img->planes[VPX_PLANE_V] + y * img->stride[VPX_PLANE_V], uv_val,
               uv_w);
      }
    }

    EXPECT_EQ(vpx_codec_encode(&enc, img.get(), 0, 1, 0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    vpx_codec_iter_t iter = nullptr;
    const vpx_codec_cx_pkt_t *pkt = nullptr;
    bool checked_sl0 = false;
    while ((pkt = vpx_codec_get_cx_data(&enc, &iter)) != nullptr) {
      if (pkt->kind == VPX_CODEC_CX_FRAME_PKT) {
        EXPECT_EQ(
            vpx_codec_decode(
                &dec, static_cast<const uint8_t *>(pkt->data.frame.buf),
                static_cast<unsigned int>(pkt->data.frame.sz), nullptr, 0),
            VPX_CODEC_OK);
        vpx_codec_iter_t dec_iter = nullptr;
        vpx_image_t *dimg = nullptr;
        while ((dimg = vpx_codec_get_frame(&dec, &dec_iter)) != nullptr) {
          if (dimg->d_w != sl0_w || dimg->d_h != sl0_h) continue;
          checked_sl0 = true;
          const unsigned int d_uv_w =
              (dimg->d_w + dimg->x_chroma_shift) >> dimg->x_chroma_shift;
          const unsigned int d_uv_h =
              (dimg->d_h + dimg->y_chroma_shift) >> dimg->y_chroma_shift;
          bool mismatch = false;
          for (int p = 1; p <= 2 && !mismatch; ++p) {
            for (unsigned int y = 0; y < d_uv_h && !mismatch; ++y) {
              for (unsigned int x = 0; x < d_uv_w; ++x) {
                const int got =
                    highbd ? reinterpret_cast<const uint16_t *>(
                                 dimg->planes[p] + y * dimg->stride[p])[x]
                           : dimg->planes[p][y * dimg->stride[p] + x];
                if (got != uv_val) {
                  ADD_FAILURE()
                      << "Chroma plane " << p << " mismatch at (" << x << ", "
                      << y << "): got " << got << ", expected " << uv_val
                      << " (fmt=" << c.fmt << ", bd=" << c.bit_depth << ")";
                  mismatch = true;
                  break;
                }
              }
            }
          }
        }
      }
    }
    EXPECT_TRUE(checked_sl0);
  }
}
#endif  // CONFIG_VP9_DECODER

TEST(EncodeAPI, Vp9SvcScaleSubsamplingSwitch) {
  struct SwitchCase {
    vpx_img_fmt_t fmt0;
    unsigned int profile0, w0, h0;
    vpx_img_fmt_t fmt1;
    unsigned int profile1, w1, h1;
    vpx_bit_depth_t bit_depth;
    int scale_num, scale_den;
  };
  const SwitchCase cases[] = {
    { VPX_IMG_FMT_I444, 1, 128, 96, VPX_IMG_FMT_I422, 1, 128, 96, VPX_BITS_8, 5,
      8 },
    { VPX_IMG_FMT_I444, 1, 128, 96, VPX_IMG_FMT_I420, 0, 1024, 768, VPX_BITS_8,
      5, 8 },
    { VPX_IMG_FMT_I420, 0, 512, 384, VPX_IMG_FMT_I444, 1, 512, 384, VPX_BITS_8,
      1, 2 },
#if CONFIG_VP9_HIGHBITDEPTH
    { VPX_IMG_FMT_I44416, 3, 128, 96, VPX_IMG_FMT_I42216, 3, 128, 96,
      VPX_BITS_10, 5, 8 },
    { VPX_IMG_FMT_I44416, 3, 128, 96, VPX_IMG_FMT_I42016, 2, 512, 384,
      VPX_BITS_10, 5, 8 },
#endif
  };

  auto alloc_and_fill = [](vpx_img_fmt_t fmt, unsigned int w, unsigned int h,
                           vpx_bit_depth_t bd) {
    std::unique_ptr<vpx_image_t, decltype(&vpx_img_free)> img(
        vpx_img_alloc(nullptr, fmt, w, h, 1), vpx_img_free);
    if (!img) return img;
    const bool highbd = bd > VPX_BITS_8;
    const int val = 1 << (bd - 1);
    const unsigned int uv_w =
        (img->d_w + img->x_chroma_shift) >> img->x_chroma_shift;
    const unsigned int uv_h =
        (img->d_h + img->y_chroma_shift) >> img->y_chroma_shift;
    if (highbd) {
      for (unsigned int y = 0; y < img->d_h; ++y) {
        uint16_t *row = reinterpret_cast<uint16_t *>(
            img->planes[VPX_PLANE_Y] + y * img->stride[VPX_PLANE_Y]);
        for (unsigned int x = 0; x < img->d_w; ++x) row[x] = val;
      }
      for (unsigned int y = 0; y < uv_h; ++y) {
        uint16_t *u_row = reinterpret_cast<uint16_t *>(
            img->planes[VPX_PLANE_U] + y * img->stride[VPX_PLANE_U]);
        uint16_t *v_row = reinterpret_cast<uint16_t *>(
            img->planes[VPX_PLANE_V] + y * img->stride[VPX_PLANE_V]);
        for (unsigned int x = 0; x < uv_w; ++x) {
          u_row[x] = val;
          v_row[x] = val;
        }
      }
    } else {
      for (unsigned int y = 0; y < img->d_h; ++y) {
        memset(img->planes[VPX_PLANE_Y] + y * img->stride[VPX_PLANE_Y], val,
               img->d_w);
      }
      for (unsigned int y = 0; y < uv_h; ++y) {
        memset(img->planes[VPX_PLANE_U] + y * img->stride[VPX_PLANE_U], val,
               uv_w);
        memset(img->planes[VPX_PLANE_V] + y * img->stride[VPX_PLANE_V], val,
               uv_w);
      }
    }
    return img;
  };

  for (const SwitchCase &c : cases) {
    vpx_codec_enc_cfg_t cfg;
    ASSERT_EQ(vpx_codec_enc_config_default(vpx_codec_vp9_cx(), &cfg, 0),
              VPX_CODEC_OK);
    cfg.g_profile = c.profile0;
    cfg.g_w = c.w0;
    cfg.g_h = c.h0;
    cfg.g_bit_depth = c.bit_depth;
    cfg.g_input_bit_depth = c.bit_depth;
    cfg.g_lag_in_frames = 0;
    cfg.rc_end_usage = VPX_CBR;
    cfg.rc_target_bitrate = 500;
    cfg.ss_number_layers = 2;
    cfg.ts_number_layers = 1;
    cfg.ss_target_bitrate[0] = 250;
    cfg.ss_target_bitrate[1] = 250;
    cfg.ts_target_bitrate[0] = 500;
    cfg.layer_target_bitrate[0] = 250;
    cfg.layer_target_bitrate[1] = 250;

    const bool highbd = c.bit_depth > VPX_BITS_8;
    vpx_codec_ctx_t enc = {};
    ASSERT_EQ(vpx_codec_enc_init(&enc, vpx_codec_vp9_cx(), &cfg,
                                 highbd ? VPX_CODEC_USE_HIGHBITDEPTH : 0),
              VPX_CODEC_OK);
    std::unique_ptr<vpx_codec_ctx_t, decltype(&vpx_codec_destroy)> enc_guard(
        &enc, vpx_codec_destroy);
    ASSERT_EQ(vpx_codec_control(&enc, VP8E_SET_CPUUSED, 6), VPX_CODEC_OK);
    ASSERT_EQ(
        vpx_codec_control(&enc, VP9E_SET_TUNE_CONTENT, VP9E_CONTENT_SCREEN),
        VPX_CODEC_OK);

    vpx_svc_extra_cfg_t svc_cfg = {};
    for (int i = 0; i < VPX_MAX_LAYERS; ++i) {
      svc_cfg.max_quantizers[i] = 58;
      svc_cfg.min_quantizers[i] = 2;
      svc_cfg.scaling_factor_num[i] = 1;
      svc_cfg.scaling_factor_den[i] = 1;
    }
    svc_cfg.scaling_factor_num[0] = c.scale_num;
    svc_cfg.scaling_factor_den[0] = c.scale_den;
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC_PARAMETERS, &svc_cfg),
              VPX_CODEC_OK);
    ASSERT_EQ(vpx_codec_control(&enc, VP9E_SET_SVC, 1), VPX_CODEC_OK);

    auto img0 = alloc_and_fill(c.fmt0, c.w0, c.h0, c.bit_depth);
    ASSERT_NE(img0, nullptr);
    ASSERT_EQ(vpx_codec_encode(&enc, img0.get(), 0, 1, 0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    vpx_codec_iter_t iter = nullptr;
    while (vpx_codec_get_cx_data(&enc, &iter) != nullptr) {
    }

    if (c.profile1 != c.profile0 || c.w1 != c.w0 || c.h1 != c.h0) {
      cfg.g_profile = c.profile1;
      cfg.g_w = c.w1;
      cfg.g_h = c.h1;
      ASSERT_EQ(vpx_codec_enc_config_set(&enc, &cfg), VPX_CODEC_OK);
    }

    auto img1 = alloc_and_fill(c.fmt1, c.w1, c.h1, c.bit_depth);
    ASSERT_NE(img1, nullptr);
    ASSERT_EQ(vpx_codec_encode(&enc, img1.get(), 1, 1, 0, VPX_DL_REALTIME),
              VPX_CODEC_OK);
    iter = nullptr;
    while (vpx_codec_get_cx_data(&enc, &iter) != nullptr) {
    }
  }
}
#endif  // CONFIG_VP9_ENCODER

}  // namespace
