/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef GLCONTEXTPROVIDER_H_
#define GLCONTEXTPROVIDER_H_

#include "GLContextTypes.h"
#include "SurfaceTypes.h"
#include "mozilla/AlreadyAddRefed.h"
#include "nsSize.h"  // for gfx::IntSize (needed by GLContextProviderImpl.h below)
#include "nsStringFwd.h"  // needed by GLContextProviderImpl.h below

class nsIWidget;

namespace mozilla {
namespace widget {
class CompositorWidget;
}
namespace gl {

#define IN_GL_CONTEXT_PROVIDER_H

// Null is always there
#define GL_CONTEXT_PROVIDER_NAME GLContextProviderNull

// This header uses `already_AddRefed`.
#include "GLContextProviderImpl.h"
#undef GL_CONTEXT_PROVIDER_NAME

#ifdef XP_WIN
#  define GL_CONTEXT_PROVIDER_NAME GLContextProviderWGL
#  include "GLContextProviderImpl.h"
#  undef GL_CONTEXT_PROVIDER_NAME
#  define GL_CONTEXT_PROVIDER_DEFAULT GLContextProviderWGL
#  define DEFAULT_IMPL WGL
#endif

#ifdef XP_MACOSX
#  define GL_CONTEXT_PROVIDER_NAME GLContextProviderCGL
#  include "GLContextProviderImpl.h"
#  undef GL_CONTEXT_PROVIDER_NAME
#  define GL_CONTEXT_PROVIDER_DEFAULT GLContextProviderCGL
#endif

#define GL_CONTEXT_PROVIDER_NAME GLContextProviderEGL
#define GL_CONTEXT_PROVIDER_EGL
#include "GLContextProviderImpl.h"
#undef GL_CONTEXT_PROVIDER_EGL
#undef GL_CONTEXT_PROVIDER_NAME

#if defined(MOZ_WIDGET_GTK)
#  ifdef MOZ_X11
#    define GL_CONTEXT_PROVIDER_NAME GLContextProviderGLX
#    include "GLContextProviderImpl.h"
#    undef GL_CONTEXT_PROVIDER_NAME
#  endif
#endif

#if defined(MOZ_WIDGET_UIKIT)
#  define GL_CONTEXT_PROVIDER_NAME GLContextProviderEAGL
#  include "GLContextProviderImpl.h"
#  undef GL_CONTEXT_PROVIDER_NAME
#  ifndef GL_CONTEXT_PROVIDER_DEFAULT
#    define GL_CONTEXT_PROVIDER_DEFAULT GLContextProviderEAGL
#  endif
#endif

#ifndef GL_CONTEXT_PROVIDER_DEFAULT
#  define GL_CONTEXT_PROVIDER_DEFAULT GLContextProviderEGL
#endif

#ifdef MOZ_GL_PROVIDER
#  define GL_CONTEXT_PROVIDER_NAME MOZ_GL_PROVIDER
#  include "GLContextProviderImpl.h"
#  undef GL_CONTEXT_PROVIDER_NAME
#  define GL_CONTEXT_PROVIDER_DEFAULT MOZ_GL_PROVIDER
#endif

#ifdef GL_CONTEXT_PROVIDER_DEFAULT
typedef GL_CONTEXT_PROVIDER_DEFAULT GLContextProvider;
#else
typedef GLContextProviderNull GLContextProvider;
#endif

#undef IN_GL_CONTEXT_PROVIDER_H

}  // namespace gl
}  // namespace mozilla

#endif
