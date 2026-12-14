/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "GLContext.h"
#include "WebGLContext.h"
#include "WebGLTexture.h"
#include "gfxPlatform.h"
#include "gtest/gtest.h"

namespace mozilla {

class WebGLTextureMaxLevel : public ::testing::Test {
 protected:
  void SetUp() override {
    gfxPlatform::GetPlatform();

    webgl::InitContextDesc desc;
    desc.isWebgl2 = true;
    desc.size = {512, 512};

    webgl::InitContextResult initResult;
    mWebGL = WebGLContext::Create(nullptr, desc, &initResult);
    if (!mWebGL) {
      GTEST_SKIP() << "No usable WebGL context in this environment: "
                   << initResult.error->c_str();
    }

    mTex = mWebGL->CreateTexture();
    ASSERT_TRUE(mTex);
  }

  GLint GetDriverTexParameteri(GLenum target, GLenum pname) {
    GLint value = 0;
    mWebGL->GL()->fGetTexParameteriv(target, pname, &value);
    EXPECT_EQ(mWebGL->GetError(), GLenum(LOCAL_GL_NO_ERROR));
    return value;
  }

  void SetLevel(GLenum target, uint32_t level, const uvec3& size) {
    webgl::PackingInfo pi = {LOCAL_GL_RGBA, LOCAL_GL_UNSIGNED_BYTE};
    webgl::TexUnpackBlobDesc blob = {target, size};
    mWebGL->TexImage(level, LOCAL_GL_RGBA8, {0, 0, 0}, pi, blob);
    EXPECT_EQ(mWebGL->GetError(), GLenum(LOCAL_GL_NO_ERROR));
  }

  RefPtr<WebGLContext> mWebGL;
  RefPtr<WebGLTexture> mTex;
};

TEST_F(WebGLTextureMaxLevel, MutableStorage2D) {
  constexpr GLenum kTexTarget = LOCAL_GL_TEXTURE_2D;

  constexpr uint32_t kWidth = 560;
  constexpr uint32_t kHeight = 160;

  constexpr GLint kBaseLevel = 2;
  constexpr GLint kMaxLevel = 9;
  constexpr uint32_t kMaxDefinedLevel = 5;

  mWebGL->BindTexture(kTexTarget, mTex);

  mWebGL->TexParameter_base(kTexTarget, LOCAL_GL_TEXTURE_BASE_LEVEL,
                            FloatOrInt{kBaseLevel});
  EXPECT_EQ(mTex->Es3_level_base(), uint32_t(kBaseLevel));
  EXPECT_EQ(GetDriverTexParameteri(kTexTarget, LOCAL_GL_TEXTURE_BASE_LEVEL),
            kBaseLevel);

  mWebGL->TexParameter_base(kTexTarget, LOCAL_GL_TEXTURE_MAX_LEVEL,
                            FloatOrInt{kMaxLevel});
  EXPECT_EQ(mTex->Es3_level_max(), uint32_t(kMaxLevel));
  EXPECT_EQ(GetDriverTexParameteri(kTexTarget, LOCAL_GL_TEXTURE_MAX_LEVEL),
            GLint(kBaseLevel));

  uint32_t width = kWidth;
  uint32_t height = kHeight;
  for (uint32_t level = kBaseLevel; level <= kMaxDefinedLevel; ++level) {
    SetLevel(kTexTarget, level, {width, height, 1});

    EXPECT_EQ(mTex->Es3_level_max(), uint32_t(kMaxLevel));
    EXPECT_EQ(GetDriverTexParameteri(kTexTarget, LOCAL_GL_TEXTURE_MAX_LEVEL),
              GLint(level));

    const auto& imageInfo = mTex->ImageInfoAtFace(0, level);
    EXPECT_TRUE(imageInfo.IsDefined());
    EXPECT_EQ(imageInfo.mWidth, width);
    EXPECT_EQ(imageInfo.mHeight, height);

    width /= 2;
    height /= 2;
  }
}

TEST_F(WebGLTextureMaxLevel, MutableStorage2DGenerateMipmap) {
  constexpr GLenum kTexTarget = LOCAL_GL_TEXTURE_2D;

  constexpr uint32_t kSize = 16;
  constexpr GLint kBaseLevel = 2;

  mWebGL->BindTexture(kTexTarget, mTex);

  mWebGL->TexParameter_base(kTexTarget, LOCAL_GL_TEXTURE_BASE_LEVEL,
                            FloatOrInt{kBaseLevel});
  EXPECT_EQ(mTex->Es3_level_base(), uint32_t(kBaseLevel));
  EXPECT_EQ(GetDriverTexParameteri(kTexTarget, LOCAL_GL_TEXTURE_BASE_LEVEL),
            kBaseLevel);

  SetLevel(kTexTarget, kBaseLevel, {kSize, kSize, 1});

  EXPECT_EQ(mTex->Es3_level_max(), uint32_t(1000));
  EXPECT_EQ(GetDriverTexParameteri(kTexTarget, LOCAL_GL_TEXTURE_MAX_LEVEL),
            GLint(kBaseLevel));

  mWebGL->GenerateMipmap(kTexTarget);
  EXPECT_EQ(mWebGL->GetError(), GLenum(LOCAL_GL_NO_ERROR));

  EXPECT_EQ(mTex->Es3_level_max(), uint32_t(1000));
  EXPECT_EQ(GetDriverTexParameteri(kTexTarget, LOCAL_GL_TEXTURE_MAX_LEVEL),
            GLint(kBaseLevel + std::bit_width(kSize) - 1));
}

}  // namespace mozilla
