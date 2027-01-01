/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <memory>

#include "GLContext.h"
#include "GLContextProvider.h"
#include "gfxPlatform.h"
#include "gtest/gtest.h"

// clang-format off: X11 macros conflict with gtest.
#include "GLContextEGL.h"
#include "GLLibraryEGL.h"
// clang-format on

namespace mozilla::gl {

TEST(GLContextEGL, DestroyedContextIsNotCurrent)
{
  gfxPlatform::GetPlatform();

  nsCString failureId;
  const RefPtr<GLLibraryEGL> lib = GLLibraryEGL::Get(&failureId);
  ASSERT_TRUE(lib)
  << failureId.get();
  // Keep the display alive so that terminating it does not release the
  // context behind our back.
  const std::shared_ptr<EglDisplay> display = DefaultEglDisplay(&failureId);
  ASSERT_TRUE(display)
  << failureId.get();

  RefPtr<GLContext> gl = GLContextProviderEGL::CreateHeadless({}, &failureId);
  ASSERT_TRUE(gl)
  << failureId.get();
  ASSERT_TRUE(gl->MakeCurrent());
  ASSERT_NE(lib->fGetCurrentContext(), EGL_NO_CONTEXT);

  gl = nullptr;

  EXPECT_EQ(lib->fGetCurrentContext(), EGL_NO_CONTEXT);
}

}  // namespace mozilla::gl
