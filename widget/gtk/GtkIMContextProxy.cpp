/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

#include "GtkIMContextProxy.h"

#include <gtk/gtk.h>

#include "IMContextWrapper.h"
#include "PangoAttrProxy.h"
#include "mozilla/AutoRestore.h"
#include "nsWindow.h"

namespace mozilla::widget {

#ifdef DEBUG
#  define ASSUME_NO_SCRIPT_TO_RUN                              \
    AutoRestore<bool> restoreAssumption(mAssumeNoScriptToRun); \
    mAssumeNoScriptToRun = true;
#else
#  define ASSUME_NO_SCRIPT_TO_RUN
#endif  // #ifdef DEBUG #else

GtkIMContextProxy::GtkIMContextProxy(IMContextWrapper& aIMContextWrapper,
                                     ContextType aContextType)
    : mIMContextWrapper(aIMContextWrapper),
      // NOTE: gtk_im_*_new() abort (kill) the whole process when it fails.
      //       So, we don't need to check the result.
      mContext(aContextType == ContextType::Simple ? gtk_im_context_simple_new()
                                                   : gtk_im_multicontext_new()),
      mContextType(aContextType)
#ifdef DEBUG
      ,
      mAssumeNoScriptToRun(false)
#endif  // #ifdef DEBUG
{
  ASSUME_NO_SCRIPT_TO_RUN
  GdkWindow* gdkWindow = mIMContextWrapper->mOwnerWindow->GetGdkWindow();
  gtk_im_context_set_client_window(mContext, gdkWindow);
}

GtkIMContextProxy::~GtkIMContextProxy() { Destroy(); }

void GtkIMContextProxy::Destroy() {
  if (!mContext) {
    return;
  }
  ASSUME_NO_SCRIPT_TO_RUN
  gtk_im_context_set_client_window(mContext, nullptr);
  g_signal_handlers_disconnect_by_data(mContext, this);
  g_object_unref(mContext);
  mContext = nullptr;
}

void GtkIMContextProxy::ConnectSignals() {
  ASSUME_NO_SCRIPT_TO_RUN
  g_signal_connect(mContext, "preedit_changed",
                   G_CALLBACK(GtkIMContextProxy::OnPreeditChanged), this);
  g_signal_connect(mContext, "retrieve_surrounding",
                   G_CALLBACK(GtkIMContextProxy::OnRetrieveSurrounding), this);
  g_signal_connect(mContext, "delete_surrounding",
                   G_CALLBACK(GtkIMContextProxy::OnDeleteSurrounding), this);
  g_signal_connect(mContext, "commit", G_CALLBACK(GtkIMContextProxy::OnCommit),
                   this);
  g_signal_connect(mContext, "preedit_start",
                   G_CALLBACK(GtkIMContextProxy::OnPreeditStart), this);
  g_signal_connect(mContext, "preedit_end",
                   G_CALLBACK(GtkIMContextProxy::OnPreeditEnd), this);
}

/*****************************************************************************
 * API wrappers
 ****************************************************************************/

void GtkIMContextProxy::GObjectSet(const char* aPropertyName,
                                   uint32_t aPropertyValue) const {
  ASSUME_NO_SCRIPT_TO_RUN
  g_object_set(mContext, aPropertyName, aPropertyValue, nullptr);
}

const char* GtkIMContextProxy::GetContextId() const {
  MOZ_DIAGNOSTIC_ASSERT(mContextType == ContextType::Multi);
  ASSUME_NO_SCRIPT_TO_RUN
  return gtk_im_multicontext_get_context_id(GTK_IM_MULTICONTEXT(mContext));
}

void GtkIMContextProxy::GetPreeditString(
    nsACString& aPreeditString, PangoAttrListProxy* aAttrs /* = nullptr */,
    int32_t* aCursorPos /* = nullptr */) const {
  ASSUME_NO_SCRIPT_TO_RUN
  gchar* preeditString = nullptr;
  gint cursorPos = -1;
  PangoAttrList* feedbackList = nullptr;
  gtk_im_context_get_preedit_string(mContext, &preeditString, &feedbackList,
                                    &cursorPos);
  if (preeditString && *preeditString) {
    aPreeditString.Assign(preeditString);
  } else {
    aPreeditString.Truncate();
  }
  if (aAttrs) {
    *aAttrs = PangoAttrListProxy(feedbackList);
  } else {
    pango_attr_list_unref(feedbackList);
  }
  if (aCursorPos) {
    *aCursorPos = cursorPos;
  }
  g_free(preeditString);
}

void GtkIMContextProxy::SetCursorLocation(
    const GdkRectangle& aCursorRect) const {
  ASSUME_NO_SCRIPT_TO_RUN
  gtk_im_context_set_cursor_location(mContext, &aCursorRect);
}

bool GtkIMContextProxy::FilterKeypress(GdkEventKey* aGdkEventKey) const {
  MOZ_ASSERT(!mAssumeNoScriptToRun);
  return gtk_im_context_filter_keypress(mContext, aGdkEventKey) != FALSE;
}

void GtkIMContextProxy::Reset() const {
  MOZ_ASSERT(!mAssumeNoScriptToRun);
  gtk_im_context_reset(mContext);
}

void GtkIMContextProxy::NotifyFocusIn() const {
  MOZ_ASSERT(!mAssumeNoScriptToRun);
  gtk_im_context_focus_in(mContext);
}

void GtkIMContextProxy::NotifyFocusOut() const {
  MOZ_ASSERT(!mAssumeNoScriptToRun);
  gtk_im_context_focus_out(mContext);
}

void GtkIMContextProxy::SetSurrounding(const nsACString& aText,
                                       uint32_t aCursorIndex) const {
  MOZ_ASSERT(!mAssumeNoScriptToRun);
  NS_ASSERTION(aText.Length() <= G_MAXINT,
               "aText is longer than G_MAXINT, the overflown characters will "
               "be ignored");
  NS_ASSERTION(aCursorIndex <= G_MAXINT,
               "aCursorIndex is larger than G_MAXINT, the cursor index is set "
               "to G_MAXINT instead");

  const int32_t lengthInBytes =
      std::min<nsACString::size_type>(aText.Length(), G_MAXINT);
  const int32_t cursorIndex = std::min<uint32_t>(aCursorIndex, G_MAXINT);
  gtk_im_context_set_surrounding(mContext, aText.Data(), lengthInBytes,
                                 cursorIndex);
}

/*****************************************************************************
 * Signal listeners
 ****************************************************************************/

// static
gboolean GtkIMContextProxy::OnRetrieveSurrounding(GtkIMContext* aContext,
                                                  GtkIMContextProxy* aProxy) {
  MOZ_ASSERT(!aProxy->mAssumeNoScriptToRun);
  if (NS_WARN_IF(!aProxy) || NS_WARN_IF(!aContext) ||
      NS_WARN_IF(aProxy->mContext != aContext)) {
    return FALSE;
  }
  if (RefPtr<IMContextWrapper> handler = aProxy->mIMContextWrapper) {
    OwningNonNull<GtkIMContextProxy> proxy(*aProxy);
    return handler->OnRetrieveSurroundingNative(proxy) ? TRUE : FALSE;
  }
  return FALSE;
}

// static
gboolean GtkIMContextProxy::OnDeleteSurrounding(GtkIMContext* aContext,
                                                gint aOffset, gint aNChars,
                                                GtkIMContextProxy* aProxy) {
  MOZ_ASSERT(!aProxy->mAssumeNoScriptToRun);
  if (NS_WARN_IF(!aProxy) || NS_WARN_IF(!aContext) ||
      NS_WARN_IF(aProxy->mContext != aContext)) {
    return FALSE;
  }
  if (RefPtr<IMContextWrapper> handler = aProxy->mIMContextWrapper) {
    OwningNonNull<GtkIMContextProxy> proxy(*aProxy);
    return handler->OnDeleteSurroundingNative(proxy, aOffset, aNChars) ? TRUE
                                                                       : FALSE;
  }
  return FALSE;
}

// static
void GtkIMContextProxy::OnCommit(GtkIMContext* aContext, const gchar* aString,
                                 GtkIMContextProxy* aProxy) {
  MOZ_ASSERT(!aProxy->mAssumeNoScriptToRun);
  if (NS_WARN_IF(!aProxy) || NS_WARN_IF(!aContext) ||
      NS_WARN_IF(aProxy->mContext != aContext)) {
    return;
  }
  if (RefPtr<IMContextWrapper> handler = aProxy->mIMContextWrapper) {
    OwningNonNull<GtkIMContextProxy> proxy(*aProxy);
    handler->OnCommitCompositionNative(proxy, aString);
  }
}

// static
void GtkIMContextProxy::OnPreeditChanged(GtkIMContext* aContext,
                                         GtkIMContextProxy* aProxy) {
  MOZ_ASSERT(!aProxy->mAssumeNoScriptToRun);
  if (NS_WARN_IF(!aProxy) || NS_WARN_IF(!aContext) ||
      NS_WARN_IF(aProxy->mContext != aContext)) {
    return;
  }
  if (RefPtr<IMContextWrapper> handler = aProxy->mIMContextWrapper) {
    OwningNonNull<GtkIMContextProxy> proxy(*aProxy);
    handler->OnChangeCompositionNative(proxy);
    if (handler->IsDestroyed()) {
      // A strong reference is already held during "preedit-changed" emission,
      // but _ibus_context_destroy_cb() in ibus 1.5.28 and
      // _fcitx_im_context_close_im_cb() in fcitx 4.2.9.9 want their
      // GtkIMContexts to live a little longer.  See bug 1824634.
      NS_DispatchToMainThread(
          NS_NewRunnableFunction(__func__, [context = RefPtr{aContext}]() {}));
    }
  }
}

// static
void GtkIMContextProxy::OnPreeditStart(GtkIMContext* aContext,
                                       GtkIMContextProxy* aProxy) {
  MOZ_ASSERT(!aProxy->mAssumeNoScriptToRun);
  if (NS_WARN_IF(!aProxy) || NS_WARN_IF(!aContext) ||
      NS_WARN_IF(aProxy->mContext != aContext)) {
    return;
  }
  if (RefPtr<IMContextWrapper> handler = aProxy->mIMContextWrapper) {
    OwningNonNull<GtkIMContextProxy> proxy(*aProxy);
    handler->OnStartCompositionNative(proxy);
  }
}

// static
void GtkIMContextProxy::OnPreeditEnd(GtkIMContext* aContext,
                                     GtkIMContextProxy* aProxy) {
  MOZ_ASSERT(!aProxy->mAssumeNoScriptToRun);
  if (NS_WARN_IF(!aProxy) || NS_WARN_IF(!aContext) ||
      NS_WARN_IF(aProxy->mContext != aContext)) {
    return;
  }
  if (RefPtr<IMContextWrapper> handler = aProxy->mIMContextWrapper) {
    OwningNonNull<GtkIMContextProxy> proxy(*aProxy);
    handler->OnEndCompositionNative(proxy);
  }
}

}  // namespace mozilla::widget
