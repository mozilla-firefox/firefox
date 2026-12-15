/*
 *  Copyright 2012 The LibYuv Project Authors. All rights reserved.
 *
 *  Use of this source code is governed by a BSD-style license
 *  that can be found in the LICENSE file in the root of the source
 *  tree. An additional intellectual property rights grant can be found
 *  in the file PATENTS. All contributing project authors may
 *  be found in the AUTHORS file in the root of the source tree.
 */

#include <stdlib.h>

#include "../unit_test/unit_test.h"
#include "libyuv/cpu_id.h"
#include "libyuv/planar_functions.h"
#include "libyuv/rotate_argb.h"

namespace libyuv {

static void TestRotateBpp(int src_width,
                          int src_height,
                          int dst_width,
                          int dst_height,
                          libyuv::RotationMode mode,
                          int benchmark_iterations,
                          int disable_cpu_flags,
                          int benchmark_cpu_info,
                          const int kBpp,
                          int off = 0) {
  if (src_width < 1) {
    src_width = 1;
  }
  if (src_height == 0) {
    src_height = 1;
  }
  if (dst_width < 1) {
    dst_width = 1;
  }
  if (dst_height < 1) {
    dst_height = 1;
  }
  int src_stride_argb = src_width * kBpp;
  int src_argb_plane_size = src_stride_argb * abs(src_height);
  align_buffer_page_end(src_argb, src_argb_plane_size + off);
  for (int i = 0; i < src_argb_plane_size; ++i) {
    src_argb[off + i] = fastrand() & 0xff;
  }

  int dst_stride_argb = dst_width * kBpp;
  int dst_argb_plane_size = dst_stride_argb * dst_height;
  align_buffer_page_end(dst_argb_c, dst_argb_plane_size + off);
  align_buffer_page_end(dst_argb_opt, dst_argb_plane_size + off);
  memset(dst_argb_c + off, 2, dst_argb_plane_size);
  memset(dst_argb_opt + off, 3, dst_argb_plane_size);

  if (kBpp == 1) {
    MaskCpuFlags(disable_cpu_flags);  // Disable all CPU optimization.
    RotatePlane(src_argb + off, src_stride_argb, dst_argb_c + off,
                dst_stride_argb, src_width, src_height, mode);

    MaskCpuFlags(benchmark_cpu_info);  // Enable all CPU optimization.
    for (int i = 0; i < benchmark_iterations; ++i) {
      RotatePlane(src_argb + off, src_stride_argb, dst_argb_opt + off,
                  dst_stride_argb, src_width, src_height, mode);
    }
  } else if (kBpp == 3) {
    MaskCpuFlags(disable_cpu_flags);  // Disable all CPU optimization.
    RGBRotate(src_argb + off, src_stride_argb, dst_argb_c + off,
              dst_stride_argb, src_width, src_height, mode);

    MaskCpuFlags(benchmark_cpu_info);  // Enable all CPU optimization.
    for (int i = 0; i < benchmark_iterations; ++i) {
      RGBRotate(src_argb + off, src_stride_argb, dst_argb_opt + off,
                dst_stride_argb, src_width, src_height, mode);
    }
  } else if (kBpp == 4) {
    MaskCpuFlags(disable_cpu_flags);  // Disable all CPU optimization.
    ARGBRotate(src_argb + off, src_stride_argb, dst_argb_c + off,
               dst_stride_argb, src_width, src_height, mode);

    MaskCpuFlags(benchmark_cpu_info);  // Enable all CPU optimization.
    for (int i = 0; i < benchmark_iterations; ++i) {
      ARGBRotate(src_argb + off, src_stride_argb, dst_argb_opt + off,
                 dst_stride_argb, src_width, src_height, mode);
    }
  }

  // Rotation should be exact.
  for (int i = 0; i < dst_argb_plane_size; ++i) {
    ASSERT_EQ(dst_argb_c[off + i], dst_argb_opt[off + i]);
  }

  free_aligned_buffer_page_end(dst_argb_c);
  free_aligned_buffer_page_end(dst_argb_opt);
  free_aligned_buffer_page_end(src_argb);
}

static void ARGBTestRotate(int src_width,
                           int src_height,
                           int dst_width,
                           int dst_height,
                           libyuv::RotationMode mode,
                           int benchmark_iterations,
                           int disable_cpu_flags,
                           int benchmark_cpu_info) {
  TestRotateBpp(src_width, src_height, dst_width, dst_height, mode,
                benchmark_iterations, disable_cpu_flags, benchmark_cpu_info, 4);
}

TEST_F(LibYUVRotateTest, ARGBRotate0_Opt) {
  ARGBTestRotate(benchmark_width_, benchmark_height_, benchmark_width_,
                 benchmark_height_, kRotate0, benchmark_iterations_,
                 disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, ARGBRotate90_Opt) {
  ARGBTestRotate(benchmark_width_, benchmark_height_, benchmark_height_,
                 benchmark_width_, kRotate90, benchmark_iterations_,
                 disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, ARGBRotate180_Opt) {
  ARGBTestRotate(benchmark_width_, benchmark_height_, benchmark_width_,
                 benchmark_height_, kRotate180, benchmark_iterations_,
                 disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, ARGBRotate270_Opt) {
  ARGBTestRotate(benchmark_width_, benchmark_height_, benchmark_height_,
                 benchmark_width_, kRotate270, benchmark_iterations_,
                 disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, ARGBRotate90_Odd) {
  ARGBTestRotate(benchmark_width_ + 1, benchmark_height_ + 1,
                 benchmark_height_ + 1, benchmark_width_ + 1, kRotate90,
                 benchmark_iterations_, disable_cpu_flags_,
                 benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, ARGBRotate270_Odd) {
  ARGBTestRotate(benchmark_width_ + 1, benchmark_height_ + 1,
                 benchmark_height_ + 1, benchmark_width_ + 1, kRotate270,
                 benchmark_iterations_, disable_cpu_flags_,
                 benchmark_cpu_info_);
}

static void RGBTestRotate(int src_width,
                          int src_height,
                          int dst_width,
                          int dst_height,
                          libyuv::RotationMode mode,
                          int benchmark_iterations,
                          int disable_cpu_flags,
                          int benchmark_cpu_info,
                          int off = 0) {
  TestRotateBpp(src_width, src_height, dst_width, dst_height, mode,
                benchmark_iterations, disable_cpu_flags, benchmark_cpu_info, 3,
                off);
}

TEST_F(LibYUVRotateTest, RGBRotate0_Opt) {
  RGBTestRotate(benchmark_width_, benchmark_height_, benchmark_width_,
                benchmark_height_, kRotate0, benchmark_iterations_,
                disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate90_Opt) {
  RGBTestRotate(benchmark_width_, benchmark_height_, benchmark_height_,
                benchmark_width_, kRotate90, benchmark_iterations_,
                disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate180_Opt) {
  RGBTestRotate(benchmark_width_, benchmark_height_, benchmark_width_,
                benchmark_height_, kRotate180, benchmark_iterations_,
                disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate270_Opt) {
  RGBTestRotate(benchmark_width_, benchmark_height_, benchmark_height_,
                benchmark_width_, kRotate270, benchmark_iterations_,
                disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate0_Any) {
  RGBTestRotate(benchmark_width_ - 1, benchmark_height_ - 1,
                benchmark_width_ - 1, benchmark_height_ - 1, kRotate0,
                benchmark_iterations_, disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate90_Any) {
  RGBTestRotate(benchmark_width_ - 1, benchmark_height_ - 1,
                benchmark_height_ - 1, benchmark_width_ - 1, kRotate90,
                benchmark_iterations_, disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate180_Any) {
  RGBTestRotate(benchmark_width_ - 1, benchmark_height_ - 1,
                benchmark_width_ - 1, benchmark_height_ - 1, kRotate180,
                benchmark_iterations_, disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate270_Any) {
  RGBTestRotate(benchmark_width_ - 1, benchmark_height_ - 1,
                benchmark_height_ - 1, benchmark_width_ - 1, kRotate270,
                benchmark_iterations_, disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate0_Odd) {
  RGBTestRotate(benchmark_width_ + 1, benchmark_height_ + 1,
                benchmark_width_ + 1, benchmark_height_ + 1, kRotate0,
                benchmark_iterations_, disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate90_Odd) {
  RGBTestRotate(benchmark_width_ + 1, benchmark_height_ + 1,
                benchmark_height_ + 1, benchmark_width_ + 1, kRotate90,
                benchmark_iterations_, disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate180_Odd) {
  RGBTestRotate(benchmark_width_ + 1, benchmark_height_ + 1,
                benchmark_width_ + 1, benchmark_height_ + 1, kRotate180,
                benchmark_iterations_, disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate270_Odd) {
  RGBTestRotate(benchmark_width_ + 1, benchmark_height_ + 1,
                benchmark_height_ + 1, benchmark_width_ + 1, kRotate270,
                benchmark_iterations_, disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate0_Unaligned) {
  RGBTestRotate(benchmark_width_, benchmark_height_, benchmark_width_,
                benchmark_height_, kRotate0, benchmark_iterations_,
                disable_cpu_flags_, benchmark_cpu_info_, 1);
}

TEST_F(LibYUVRotateTest, RGBRotate90_Unaligned) {
  RGBTestRotate(benchmark_width_, benchmark_height_, benchmark_height_,
                benchmark_width_, kRotate90, benchmark_iterations_,
                disable_cpu_flags_, benchmark_cpu_info_, 1);
}

TEST_F(LibYUVRotateTest, RGBRotate180_Unaligned) {
  RGBTestRotate(benchmark_width_, benchmark_height_, benchmark_width_,
                benchmark_height_, kRotate180, benchmark_iterations_,
                disable_cpu_flags_, benchmark_cpu_info_, 1);
}

TEST_F(LibYUVRotateTest, RGBRotate270_Unaligned) {
  RGBTestRotate(benchmark_width_, benchmark_height_, benchmark_height_,
                benchmark_width_, kRotate270, benchmark_iterations_,
                disable_cpu_flags_, benchmark_cpu_info_, 1);
}

TEST_F(LibYUVRotateTest, RGBRotate0_Invert) {
  RGBTestRotate(benchmark_width_, -benchmark_height_, benchmark_width_,
                benchmark_height_, kRotate0, benchmark_iterations_,
                disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate90_Invert) {
  RGBTestRotate(benchmark_width_, -benchmark_height_, benchmark_height_,
                benchmark_width_, kRotate90, benchmark_iterations_,
                disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate180_Invert) {
  RGBTestRotate(benchmark_width_, -benchmark_height_, benchmark_width_,
                benchmark_height_, kRotate180, benchmark_iterations_,
                disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate270_Invert) {
  RGBTestRotate(benchmark_width_, -benchmark_height_, benchmark_height_,
                benchmark_width_, kRotate270, benchmark_iterations_,
                disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate_AnySizes) {
  static const int kSizes[] = {1,  2,  3,  4,  5,  6,  7,  8,  9,  12, 15, 16,
                               17, 19, 24, 31, 32, 33, 47, 48, 49, 64, 65};
  static const libyuv::RotationMode kModes[] = {kRotate0, kRotate90, kRotate180,
                                                kRotate270};
  for (size_t wi = 0; wi < sizeof(kSizes) / sizeof(kSizes[0]); ++wi) {
    const int w = kSizes[wi];
    for (size_t hi = 0; hi < sizeof(kSizes) / sizeof(kSizes[0]); ++hi) {
      const int h = kSizes[hi];
      if ((w > 24 && h > 24) && w != h && w != 33 && h != 31) {
        continue;
      }
      const int src_stride = w * 3 + (wi & 1);
      const int src_size = src_stride * h;
      align_buffer_page_end(src, src_size);
      for (int i = 0; i < src_size; ++i) {
        src[i] = fastrand() & 0xff;
      }
      // RGBRotate 0/90/180/270 with tight/padded byte strides and +/- heights.
      for (int m = 0; m < 4; ++m) {
        const libyuv::RotationMode mode = kModes[m];
        const bool swap_wh = (mode == kRotate90 || mode == kRotate270);
        const int dw = swap_wh ? h : w;
        const int dh = swap_wh ? w : h;
        const int dst_stride = dw * 3 + ((m ^ hi) & 1);
        const int dst_size = dst_stride * dh;
        align_buffer_page_end(dst_c, dst_size);
        align_buffer_page_end(dst_opt, dst_size);
        for (int sign = 0; sign < 2; ++sign) {
          const int sh = sign ? -h : h;
          memset(dst_c, 0xa5, dst_size);
          memset(dst_opt, 0xa5, dst_size);
          MaskCpuFlags(disable_cpu_flags_);
          ASSERT_EQ(0,
                    RGBRotate(src, src_stride, dst_c, dst_stride, w, sh, mode));
          MaskCpuFlags(benchmark_cpu_info_);
          ASSERT_EQ(
              0, RGBRotate(src, src_stride, dst_opt, dst_stride, w, sh, mode));
          ASSERT_EQ(0, memcmp(dst_c, dst_opt, dst_size))
              << "RGBRotate mode=" << mode << " w=" << w << " h=" << sh;
        }
        free_aligned_buffer_page_end(dst_c);
        free_aligned_buffer_page_end(dst_opt);
      }
      free_aligned_buffer_page_end(src);
    }
  }
  MaskCpuFlags(benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RGBRotate_MatchesARGB) {
  const int w = 37;
  const int h = 29;
  const int src_stride = w * 3;
  align_buffer_page_end(src_rgb, src_stride * h);
  for (int i = 0; i < src_stride * h; ++i) {
    src_rgb[i] = fastrand() & 0xff;
  }
  static const libyuv::RotationMode kModes[] = {kRotate0, kRotate90, kRotate180,
                                                kRotate270};
  for (int m = 0; m < 4; ++m) {
    const libyuv::RotationMode mode = kModes[m];
    const bool swap_wh = (mode == kRotate90 || mode == kRotate270);
    const int dw = swap_wh ? h : w;
    const int dh = swap_wh ? w : h;
    align_buffer_page_end(dst_rgb, dw * 3 * dh);
    align_buffer_page_end(ref_rgb, dw * 3 * dh);
    memset(dst_rgb, 0x33, dw * 3 * dh);
    memset(ref_rgb, 0x44, dw * 3 * dh);
    MaskCpuFlags(benchmark_cpu_info_);
    ASSERT_EQ(0, RGBRotate(src_rgb, src_stride, dst_rgb, dw * 3, w, h, mode));
    // Independent coordinate reference verification.
    for (int y = 0; y < h; ++y) {
      for (int x = 0; x < w; ++x) {
        int dx = x, dy = y;
        if (mode == kRotate90) {
          dx = h - 1 - y;
          dy = x;
        } else if (mode == kRotate180) {
          dx = w - 1 - x;
          dy = h - 1 - y;
        } else if (mode == kRotate270) {
          dx = y;
          dy = w - 1 - x;
        }
        for (int c = 0; c < 3; ++c) {
          ref_rgb[(dy * dw + dx) * 3 + c] = src_rgb[(y * w + x) * 3 + c];
        }
      }
    }
    ASSERT_EQ(0, memcmp(ref_rgb, dst_rgb, dw * 3 * dh)) << "mode=" << mode;
    free_aligned_buffer_page_end(dst_rgb);
    free_aligned_buffer_page_end(ref_rgb);
  }
  // Invalid arguments should return -1.
  uint8_t dummy[12] = {0};
  EXPECT_EQ(-1, RGBRotate(nullptr, 3, dummy, 3, 1, 1, kRotate90));
  EXPECT_EQ(-1, RGBRotate(dummy, 3, nullptr, 3, 1, 1, kRotate90));
  EXPECT_EQ(-1, RGBRotate(dummy, 3, dummy, 3, 0, 1, kRotate90));
  EXPECT_EQ(-1, RGBRotate(dummy, 3, dummy, 3, 1, 0, kRotate90));
  free_aligned_buffer_page_end(src_rgb);
}

static void TestRotatePlane(int src_width,
                            int src_height,
                            int dst_width,
                            int dst_height,
                            libyuv::RotationMode mode,
                            int benchmark_iterations,
                            int disable_cpu_flags,
                            int benchmark_cpu_info) {
  TestRotateBpp(src_width, src_height, dst_width, dst_height, mode,
                benchmark_iterations, disable_cpu_flags, benchmark_cpu_info, 1);
}

TEST_F(LibYUVRotateTest, RotatePlane0_Opt) {
  TestRotatePlane(benchmark_width_, benchmark_height_, benchmark_width_,
                  benchmark_height_, kRotate0, benchmark_iterations_,
                  disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane90_Opt) {
  TestRotatePlane(benchmark_width_, benchmark_height_, benchmark_height_,
                  benchmark_width_, kRotate90, benchmark_iterations_,
                  disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane180_Opt) {
  TestRotatePlane(benchmark_width_, benchmark_height_, benchmark_width_,
                  benchmark_height_, kRotate180, benchmark_iterations_,
                  disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane270_Opt) {
  TestRotatePlane(benchmark_width_, benchmark_height_, benchmark_height_,
                  benchmark_width_, kRotate270, benchmark_iterations_,
                  disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane0_Odd) {
  TestRotatePlane(benchmark_width_ + 1, benchmark_height_ + 1,
                  benchmark_width_ + 1, benchmark_height_ + 1, kRotate0,
                  benchmark_iterations_, disable_cpu_flags_,
                  benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane90_Odd) {
  TestRotatePlane(benchmark_width_ + 1, benchmark_height_ + 1,
                  benchmark_height_ + 1, benchmark_width_ + 1, kRotate90,
                  benchmark_iterations_, disable_cpu_flags_,
                  benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane180_Odd) {
  TestRotatePlane(benchmark_width_ + 1, benchmark_height_ + 1,
                  benchmark_width_ + 1, benchmark_height_ + 1, kRotate180,
                  benchmark_iterations_, disable_cpu_flags_,
                  benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane270_Odd) {
  TestRotatePlane(benchmark_width_ + 1, benchmark_height_ + 1,
                  benchmark_height_ + 1, benchmark_width_ + 1, kRotate270,
                  benchmark_iterations_, disable_cpu_flags_,
                  benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane90_TestStride) {
  // The odd stride cases rotate benchmark_width_ - 1 pixels.
  if (benchmark_width_ < 2) {
    GTEST_SKIP() << "width must be at least 2";
  }
  int argb_plane_size = benchmark_width_ * 4 * abs(benchmark_height_);

  align_buffer_page_end(src_argb, argb_plane_size);
  align_buffer_page_end(dst_argb, argb_plane_size);

  ASSERT_EQ(0, ARGBRotate(src_argb, benchmark_width_ * 4, dst_argb,
                          benchmark_width_ * 4, benchmark_width_,
                          benchmark_height_, kRotate0));

  ASSERT_EQ(0, ARGBRotate(src_argb, benchmark_width_ * 4 - 1, dst_argb,
                          benchmark_width_ * 4 - 1, benchmark_width_ - 1,
                          benchmark_height_, kRotate0));

  ASSERT_EQ(0, ARGBRotate(src_argb, benchmark_width_ * 4, dst_argb,
                          benchmark_width_ * 4, benchmark_width_,
                          benchmark_height_, kRotate180));

  ASSERT_EQ(0, ARGBRotate(src_argb, benchmark_width_ * 4 - 1, dst_argb,
                          benchmark_width_ * 4 - 1, benchmark_width_ - 1,
                          benchmark_height_, kRotate180));

  ASSERT_EQ(0, ARGBRotate(src_argb, benchmark_width_ * 4, dst_argb,
                          abs(benchmark_height_) * 4, benchmark_width_,
                          benchmark_height_, kRotate90));

  ASSERT_EQ(-1, ARGBRotate(src_argb, benchmark_width_ * 4 - 1, dst_argb,
                           abs(benchmark_height_) * 4, benchmark_width_ - 1,
                           benchmark_height_, kRotate90));

  ASSERT_EQ(0, ARGBRotate(src_argb, benchmark_width_ * 4, dst_argb,
                          abs(benchmark_height_) * 4, benchmark_width_,
                          benchmark_height_, kRotate270));

  ASSERT_EQ(-1, ARGBRotate(src_argb, benchmark_width_ * 4 - 1, dst_argb,
                           abs(benchmark_height_) * 4, benchmark_width_ - 1,
                           benchmark_height_, kRotate270));

  free_aligned_buffer_page_end(dst_argb);
  free_aligned_buffer_page_end(src_argb);
}

static void TestRotatePlane_16(int src_width,
                               int src_height,
                               int dst_width,
                               int dst_height,
                               libyuv::RotationMode mode,
                               int benchmark_iterations,
                               int disable_cpu_flags,
                               int benchmark_cpu_info) {
  if (src_width < 1) {
    src_width = 1;
  }
  if (src_height < 1) {
    src_height = 1;
  }
  if (dst_width < 1) {
    dst_width = 1;
  }
  if (dst_height < 1) {
    dst_height = 1;
  }
  int src_stride = src_width;
  int src_plane_size = src_stride * abs(src_height);
  align_buffer_page_end_16(src, src_plane_size);
  for (int i = 0; i < src_plane_size; ++i) {
    src[i] = fastrand() & 0xffff;
  }

  int dst_stride = dst_width;
  int dst_plane_size = dst_stride * dst_height;
  align_buffer_page_end_16(dst_c, dst_plane_size);
  align_buffer_page_end_16(dst_opt, dst_plane_size);
  memset(dst_c, 2, dst_plane_size * 2);
  memset(dst_opt, 3, dst_plane_size * 2);

  MaskCpuFlags(disable_cpu_flags);  // Disable all CPU optimization.
  RotatePlane_16(src, src_stride, dst_c, dst_stride, src_width, src_height,
                 mode);

  MaskCpuFlags(benchmark_cpu_info);  // Enable all CPU optimization.
  for (int i = 0; i < benchmark_iterations; ++i) {
    RotatePlane_16(src, src_stride, dst_opt, dst_stride, src_width, src_height,
                   mode);
  }

  // Rotation should be exact.
  for (int i = 0; i < dst_plane_size; ++i) {
    ASSERT_EQ(dst_c[i], dst_opt[i]);
  }

  free_aligned_buffer_page_end_16(dst_c);
  free_aligned_buffer_page_end_16(dst_opt);
  free_aligned_buffer_page_end_16(src);
}

TEST_F(LibYUVRotateTest, RotatePlane0_16_Opt) {
  TestRotatePlane_16(benchmark_width_, benchmark_height_, benchmark_width_,
                     benchmark_height_, kRotate0, benchmark_iterations_,
                     disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane90_16_Opt) {
  TestRotatePlane_16(benchmark_width_, benchmark_height_, benchmark_height_,
                     benchmark_width_, kRotate90, benchmark_iterations_,
                     disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane180_16_Opt) {
  TestRotatePlane_16(benchmark_width_, benchmark_height_, benchmark_width_,
                     benchmark_height_, kRotate180, benchmark_iterations_,
                     disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane270_16_Opt) {
  TestRotatePlane_16(benchmark_width_, benchmark_height_, benchmark_height_,
                     benchmark_width_, kRotate270, benchmark_iterations_,
                     disable_cpu_flags_, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane0_16_Odd) {
  TestRotatePlane_16(benchmark_width_ + 1, benchmark_height_ + 1,
                     benchmark_width_ + 1, benchmark_height_ + 1, kRotate0,
                     benchmark_iterations_, disable_cpu_flags_,
                     benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane90_16_Odd) {
  TestRotatePlane_16(benchmark_width_ + 1, benchmark_height_ + 1,
                     benchmark_height_ + 1, benchmark_width_ + 1, kRotate90,
                     benchmark_iterations_, disable_cpu_flags_,
                     benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane180_16_Odd) {
  TestRotatePlane_16(benchmark_width_ + 1, benchmark_height_ + 1,
                     benchmark_width_ + 1, benchmark_height_ + 1, kRotate180,
                     benchmark_iterations_, disable_cpu_flags_,
                     benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane270_16_Odd) {
  TestRotatePlane_16(benchmark_width_ + 1, benchmark_height_ + 1,
                     benchmark_height_ + 1, benchmark_width_ + 1, kRotate270,
                     benchmark_iterations_, disable_cpu_flags_,
                     benchmark_cpu_info_);
}

static void TestRotatePlane16_SplitMergeUV(int src_width,
                                           int src_height,
                                           int dst_width,
                                           int dst_height,
                                           libyuv::RotationMode mode,
                                           int benchmark_cpu_info) {
  if (src_width < 1) {
    src_width = 1;
  }
  if (src_height < 1) {
    src_height = 1;
  }
  if (dst_width < 1) {
    dst_width = 1;
  }
  if (dst_height < 1) {
    dst_height = 1;
  }
  const int src_pixels = src_width * src_height;
  const int dst_pixels = dst_width * dst_height;
  align_buffer_page_end(src_16, src_pixels * 2);
  align_buffer_page_end(dst_16, dst_pixels * 2);
  align_buffer_page_end(ref_16, dst_pixels * 2);
  align_buffer_page_end(src_lo, src_pixels);
  align_buffer_page_end(src_hi, src_pixels);
  align_buffer_page_end(dst_lo, dst_pixels);
  align_buffer_page_end(dst_hi, dst_pixels);
  for (int i = 0; i < src_pixels * 2; ++i) {
    src_16[i] = fastrand() & 0xff;
  }
  memset(dst_16, 2, dst_pixels * 2);
  memset(ref_16, 3, dst_pixels * 2);

  MaskCpuFlags(benchmark_cpu_info);
  SplitUVPlane(src_16, src_width * 2, src_lo, src_width, src_hi, src_width,
               src_width, src_height);
  RotatePlane(src_lo, src_width, dst_lo, dst_width, src_width, src_height,
              mode);
  RotatePlane(src_hi, src_width, dst_hi, dst_width, src_width, src_height,
              mode);
  MergeUVPlane(dst_lo, dst_width, dst_hi, dst_width, ref_16, dst_width * 2,
               dst_width, dst_height);

  I410Rotate(reinterpret_cast<const uint16_t*>(src_16), src_width,
             reinterpret_cast<const uint16_t*>(src_16), src_width,
             reinterpret_cast<const uint16_t*>(src_16), src_width,
             reinterpret_cast<uint16_t*>(dst_16), dst_width,
             reinterpret_cast<uint16_t*>(dst_16), dst_width,
             reinterpret_cast<uint16_t*>(dst_16), dst_width, src_width,
             src_height, mode);

  EXPECT_EQ(0, memcmp(ref_16, dst_16, dst_pixels * 2));

  free_aligned_buffer_page_end(dst_hi);
  free_aligned_buffer_page_end(dst_lo);
  free_aligned_buffer_page_end(src_hi);
  free_aligned_buffer_page_end(src_lo);
  free_aligned_buffer_page_end(ref_16);
  free_aligned_buffer_page_end(dst_16);
  free_aligned_buffer_page_end(src_16);
}

TEST_F(LibYUVRotateTest, RotatePlane16_SplitMergeUV_Opt) {
  TestRotatePlane16_SplitMergeUV(benchmark_width_, benchmark_height_,
                                 benchmark_width_, benchmark_height_, kRotate0,
                                 benchmark_cpu_info_);
  TestRotatePlane16_SplitMergeUV(benchmark_width_, benchmark_height_,
                                 benchmark_height_, benchmark_width_, kRotate90,
                                 benchmark_cpu_info_);
  TestRotatePlane16_SplitMergeUV(benchmark_width_, benchmark_height_,
                                 benchmark_width_, benchmark_height_,
                                 kRotate180, benchmark_cpu_info_);
  TestRotatePlane16_SplitMergeUV(benchmark_width_, benchmark_height_,
                                 benchmark_height_, benchmark_width_,
                                 kRotate270, benchmark_cpu_info_);
}

TEST_F(LibYUVRotateTest, RotatePlane16_SplitMergeUV_Odd) {
  TestRotatePlane16_SplitMergeUV(benchmark_width_ + 3, benchmark_height_ + 5,
                                 benchmark_width_ + 3, benchmark_height_ + 5,
                                 kRotate0, benchmark_cpu_info_);
  TestRotatePlane16_SplitMergeUV(benchmark_width_ + 3, benchmark_height_ + 5,
                                 benchmark_height_ + 5, benchmark_width_ + 3,
                                 kRotate90, benchmark_cpu_info_);
  TestRotatePlane16_SplitMergeUV(benchmark_width_ + 3, benchmark_height_ + 5,
                                 benchmark_width_ + 3, benchmark_height_ + 5,
                                 kRotate180, benchmark_cpu_info_);
  TestRotatePlane16_SplitMergeUV(benchmark_width_ + 3, benchmark_height_ + 5,
                                 benchmark_height_ + 5, benchmark_width_ + 3,
                                 kRotate270, benchmark_cpu_info_);
}

// AR30 and AB30 are 4 bytes per pixel and rotate with the ARGB row functions.
// Check that every 32 bit pixel, including the 2 bit alpha and 10 bit
// channels, lands in the right place for all rotations, plus mirror.
TEST_F(LibYUVRotateTest, AR30Rotate_AllModes) {
  const int kWidth = benchmark_width_ + 3;
  const int kHeight = benchmark_height_ + 5;
  const int kSize = kWidth * kHeight;
  align_buffer_page_end(src, kSize * 4);
  align_buffer_page_end(dst, kSize * 4);
  uint32_t* src32 = reinterpret_cast<uint32_t*>(src);
  uint32_t* dst32 = reinterpret_cast<uint32_t*>(dst);
  for (int i = 0; i < kSize; ++i) {
    src32[i] = static_cast<uint32_t>(fastrand()) ^
               (static_cast<uint32_t>(fastrand()) << 16);
  }
  const RotationMode kModes[] = {kRotate0, kRotate90, kRotate180, kRotate270};
  for (RotationMode mode : kModes) {
    const bool swap = mode == kRotate90 || mode == kRotate270;
    const int dst_width = swap ? kHeight : kWidth;
    memset(dst, 0, kSize * 4);
    ASSERT_EQ(0, AR30Rotate(src, kWidth * 4, dst, dst_width * 4, kWidth,
                            kHeight, mode));
    for (int y = 0; y < kHeight; ++y) {
      for (int x = 0; x < kWidth; ++x) {
        int dx = x, dy = y;
        if (mode == kRotate90) {
          dx = kHeight - 1 - y;
          dy = x;
        } else if (mode == kRotate180) {
          dx = kWidth - 1 - x;
          dy = kHeight - 1 - y;
        } else if (mode == kRotate270) {
          dx = y;
          dy = kWidth - 1 - x;
        }
        ASSERT_EQ(src32[y * kWidth + x], dst32[dy * dst_width + dx])
            << "mode " << mode << " x " << x << " y " << y;
      }
    }
    memset(dst, 0, kSize * 4);
    ASSERT_EQ(0, AB30Rotate(src, kWidth * 4, dst, dst_width * 4, kWidth,
                            kHeight, mode));
  }
  memset(dst, 0, kSize * 4);
  ASSERT_EQ(0, AR30Mirror(src, kWidth * 4, dst, kWidth * 4, kWidth, kHeight));
  for (int y = 0; y < kHeight; ++y) {
    for (int x = 0; x < kWidth; ++x) {
      ASSERT_EQ(src32[y * kWidth + x], dst32[y * kWidth + kWidth - 1 - x]);
    }
  }
  free_aligned_buffer_page_end(src);
  free_aligned_buffer_page_end(dst);
}

}  // namespace libyuv
