/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

#include "GtkIMContextProxy.h"

#include <gtk/gtk.h>

#include "GtkIMETester.h"
#include "IMContextWrapper.h"
#include "PangoAttrProxy.h"
#include "mozilla/AutoRestore.h"
#include "nsWindow.h"
#include "prenv.h"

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

void GtkIMContextProxy::ConnectEmulator(nsIGtkIMContextEmulator& aEmulator,
                                        JSContext* aCx) {
  if (mEmulator) {
    MOZ_ASSERT_UNREACHABLE("Disconnect the old emulator first.");
    return;
  }
  mEmulator = &aEmulator;
  mEmulatorJSContext = aCx;
  // Update mIMContextID, etc. so that it isn't still the native value if
  // the test doesn't set it explicitly.
  mIMContextWrapper->UpdateIMContextID();
}

void GtkIMContextProxy::DisconnectEmulator(nsIGtkIMContextEmulator& aEmulator) {
  if (mEmulator != &aEmulator) {
    MOZ_ASSERT_UNREACHABLE("Disconnecting the wrong emulator.");
    return;
  }
  mEmulator = nullptr;
  mEmulatorJSContext = nullptr;
  aEmulator.OnDetached();
  mEmulatorContextId.Truncate();
  // Change context ID back to the native IME.
  mIMContextWrapper->UpdateIMContextID();
}

/*****************************************************************************
 * API wrappers
 ****************************************************************************/

void GtkIMContextProxy::GObjectSet(const char* aPropertyName,
                                   uint32_t aPropertyValue) const {
  ASSUME_NO_SCRIPT_TO_RUN
  if (mEmulator) [[unlikely]] {
    if (!std::strcmp(aPropertyName, "input-purpose")) {
      mEmulator->OnSetInputPurpose(
          static_cast<nsIGtkIMContextEmulator::InputPurpose>(aPropertyValue));
      return;
    }
    if (!std::strcmp(aPropertyName, "input-hints")) {
      mEmulator->OnSetInputHints(
          static_cast<nsIGtkIMContextEmulator::InputHints>(aPropertyValue));
      return;
    }
    MOZ_ASSERT_UNREACHABLE("Implement emulator for the new property");
    return;
  }
  g_object_set(mContext, aPropertyName, aPropertyValue, nullptr);
}

const char* GtkIMContextProxy::GetContextId() const {
  MOZ_DIAGNOSTIC_ASSERT(mContextType == ContextType::Multi);
  ASSUME_NO_SCRIPT_TO_RUN
  if (mEmulator) [[unlikely]] {
    return mEmulatorContextId.get();
  }
  return gtk_im_multicontext_get_context_id(GTK_IM_MULTICONTEXT(mContext));
}

void GtkIMContextProxy::GetPreeditString(
    nsACString& aPreeditString, PangoAttrListProxy* aAttrs /* = nullptr */,
    int32_t* aCursorPos /* = nullptr */) const {
  ASSUME_NO_SCRIPT_TO_RUN
  if (mEmulator) [[unlikely]] {
    JS::Rooted<JS::Value> attrsJS(mEmulatorJSContext);
    int32_t cursorPos = 0;
    mEmulator->OnGetPreeditString(aPreeditString, &cursorPos, &attrsJS);
    if (aCursorPos) {
      *aCursorPos = cursorPos;
    }
    if (aAttrs) {
      *aAttrs = PangoAttrListProxy(mEmulatorJSContext, attrsJS);
    }
    return;
  }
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
  if (mEmulator) [[unlikely]] {
    mEmulator->OnSetCursorLocation(aCursorRect.x, aCursorRect.y,
                                   aCursorRect.width, aCursorRect.height);
    return;
  }
  gtk_im_context_set_cursor_location(mContext, &aCursorRect);
}

bool GtkIMContextProxy::FilterKeypress(GdkEventKey* aGdkEventKey) const {
  MOZ_ASSERT(!mAssumeNoScriptToRun);
  if (mEmulator) [[unlikely]] {
    JSContext* cx = mEmulatorJSContext;
    MOZ_ASSERT(JS::CurrentGlobalOrNull(cx),
               "FilterKeypress called with an emulator not from script (maybe "
               "you pressed a key while the test was running?)");
    JS::Rooted<JSObject*> event(cx, JS_NewPlainObject(cx));
    auto setProperty = [&](const char* aName, JS::Value aValue) {
      JS::Rooted<JS::Value> value(cx, aValue);
      JS_SetProperty(cx, event, aName, value);
    };
    setProperty("is_press",
                JS::BooleanValue(aGdkEventKey->type == GDK_KEY_PRESS));
    setProperty("time", JS::NumberValue(aGdkEventKey->time));
    setProperty("state", JS::NumberValue(aGdkEventKey->state));
    setProperty("keyval", JS::NumberValue(aGdkEventKey->keyval));
    setProperty("hardware_keycode",
                JS::NumberValue(aGdkEventKey->hardware_keycode));
    setProperty("group", JS::NumberValue(aGdkEventKey->group));
    setProperty("is_modifier", JS::BooleanValue(aGdkEventKey->is_modifier));
    JS::Rooted<JS::Value> eventValue(cx);
    eventValue.setObject(*event);
    bool result = false;
    DebugOnly<nsresult> rv = mEmulator->OnFilterKeyPress(eventValue, &result);
    NS_WARNING_ASSERTION(NS_SUCCEEDED(rv), "OnFilterKeyPress failed");
    return result;
  }
  return gtk_im_context_filter_keypress(mContext, aGdkEventKey) != FALSE;
}

void GtkIMContextProxy::Reset() const {
  MOZ_ASSERT(!mAssumeNoScriptToRun);
  if (mEmulator) [[unlikely]] {
    mEmulator->OnReset();
    return;
  }
  gtk_im_context_reset(mContext);
}

void GtkIMContextProxy::NotifyFocusIn() const {
  MOZ_ASSERT(!mAssumeNoScriptToRun);
  if (mEmulator) [[unlikely]] {
    mEmulator->OnFocusIn();
    return;
  }
  gtk_im_context_focus_in(mContext);
}

void GtkIMContextProxy::NotifyFocusOut() const {
  MOZ_ASSERT(!mAssumeNoScriptToRun);
  if (mEmulator) [[unlikely]] {
    mEmulator->OnFocusOut();
    return;
  }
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
  if (mEmulator) [[unlikely]] {
    mEmulator->OnSetSurrounding(aText, cursorIndex);
    return;
  }
  gtk_im_context_set_surrounding(mContext, aText.Data(), lengthInBytes,
                                 cursorIndex);
}

const char* GtkIMContextProxy::GetEnv(const char* aEnv) const {
  if (mEmulator) [[unlikely]] {
    // XXX: We could add some way for the test to specify environment variables,
    //      if we want to test IBus sync mode, etc. For now, always return null.
    return nullptr;
  }
  return PR_GetEnv(aEnv);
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

/*****************************************************************************
 * GtkIMETester
 *****************************************************************************/

NS_IMPL_ISUPPORTS(GtkIMETester, nsIGtkIMETester)

GtkIMETester::GtkIMETester(IMContextWrapper& aWrapper)
    : mIMContextWrapper(&aWrapper) {}

void GtkIMETester::Destroy() { mIMContextWrapper = nullptr; }

NS_IMETHODIMP GtkIMETester::SendRetrieveSurroundingSignal(
    nsIGtkIMContextEmulator* aSender, bool* aResult) {
  MOZ_ASSERT(aResult);
  // FYI: The lifetime of proxy is not guaranteed by this method, but it's
  //      same condition as when the proxy receives the signal.
  const GtkIMContextProxy* proxy =
      mIMContextWrapper ? mIMContextWrapper->GetCurrentContext() : nullptr;
  if (NS_WARN_IF(!proxy) || NS_WARN_IF(proxy->mEmulator != aSender)) {
    return NS_ERROR_FAILURE;
  }
  *aResult = GtkIMContextProxy::OnRetrieveSurrounding(
      proxy->mContext, MOZ_KnownLive(const_cast<GtkIMContextProxy*>(proxy)));
  return NS_OK;
}

NS_IMETHODIMP GtkIMETester::SendDeleteSurroundingSignal(
    nsIGtkIMContextEmulator* aSender, int32_t aOffset, int32_t aNChars,
    bool* aResult) {
  MOZ_ASSERT(aResult);
  // FYI: The lifetime of proxy is not guaranteed by this method, but it's
  //      same condition as when the proxy receives the signal.
  const GtkIMContextProxy* proxy =
      mIMContextWrapper ? mIMContextWrapper->GetCurrentContext() : nullptr;
  if (NS_WARN_IF(!proxy) || NS_WARN_IF(proxy->mEmulator != aSender)) {
    return NS_ERROR_FAILURE;
  }
  *aResult = GtkIMContextProxy::OnDeleteSurrounding(
      proxy->mContext, aOffset, aNChars,
      MOZ_KnownLive(const_cast<GtkIMContextProxy*>(proxy)));
  return NS_OK;
}

NS_IMETHODIMP GtkIMETester::SendCommitSignal(nsIGtkIMContextEmulator* aSender,
                                             const nsACString& aStr) {
  // FYI: The lifetime of proxy is not guaranteed by this method, but it's
  //      same condition as when the proxy receives the signal.
  const GtkIMContextProxy* proxy =
      mIMContextWrapper ? mIMContextWrapper->GetCurrentContext() : nullptr;
  if (NS_WARN_IF(!proxy) || NS_WARN_IF(proxy->mEmulator != aSender)) {
    return NS_ERROR_FAILURE;
  }
  GtkIMContextProxy::OnCommit(
      proxy->mContext, nsPromiseFlatCString(aStr).get(),
      MOZ_KnownLive(const_cast<GtkIMContextProxy*>(proxy)));
  return NS_OK;
}

NS_IMETHODIMP GtkIMETester::SendPreeditChangedSignal(
    nsIGtkIMContextEmulator* aSender) {
  // FYI: The lifetime of proxy is not guaranteed by this method, but it's
  //      same condition as when the proxy receives the signal.
  const GtkIMContextProxy* proxy =
      mIMContextWrapper ? mIMContextWrapper->GetCurrentContext() : nullptr;
  if (NS_WARN_IF(!proxy) || NS_WARN_IF(proxy->mEmulator != aSender)) {
    return NS_ERROR_FAILURE;
  }
  GtkIMContextProxy::OnPreeditChanged(
      proxy->mContext, MOZ_KnownLive(const_cast<GtkIMContextProxy*>(proxy)));
  return NS_OK;
}

NS_IMETHODIMP GtkIMETester::SendPreeditStartSignal(
    nsIGtkIMContextEmulator* aSender) {
  // FYI: The lifetime of proxy is not guaranteed by this method, but it's
  //      same condition as when the proxy receives the signal.
  const GtkIMContextProxy* proxy =
      mIMContextWrapper ? mIMContextWrapper->GetCurrentContext() : nullptr;
  if (NS_WARN_IF(!proxy) || NS_WARN_IF(proxy->mEmulator != aSender)) {
    return NS_ERROR_FAILURE;
  }
  GtkIMContextProxy::OnPreeditStart(
      proxy->mContext, MOZ_KnownLive(const_cast<GtkIMContextProxy*>(proxy)));
  return NS_OK;
}

NS_IMETHODIMP GtkIMETester::SendPreeditEndSignal(
    nsIGtkIMContextEmulator* aSender) {
  // FYI: The lifetime of proxy is not guaranteed by this method, but it's
  //      same condition as when the proxy receives the signal.
  const GtkIMContextProxy* proxy =
      mIMContextWrapper ? mIMContextWrapper->GetCurrentContext() : nullptr;
  if (NS_WARN_IF(!proxy) || NS_WARN_IF(proxy->mEmulator != aSender)) {
    return NS_ERROR_FAILURE;
  }
  GtkIMContextProxy::OnPreeditEnd(
      proxy->mContext, MOZ_KnownLive(const_cast<GtkIMContextProxy*>(proxy)));
  return NS_OK;
}

NS_IMETHODIMP GtkIMETester::SetContextID(nsIGtkIMContextEmulator* aSender,
                                         const nsACString& aID) {
  const GtkIMContextProxy* proxy =
      mIMContextWrapper ? mIMContextWrapper->GetCurrentContext() : nullptr;
  if (NS_WARN_IF(!proxy) || NS_WARN_IF(proxy->mEmulator != aSender) ||
      NS_WARN_IF(!mIMContextWrapper->mMultiContext)) {
    return NS_ERROR_FAILURE;
  }
  mIMContextWrapper->mMultiContext->mEmulatorContextId = aID;
  mIMContextWrapper->UpdateIMContextID();
  return NS_OK;
}

NS_IMETHODIMP GtkIMETester::SendKeyEvent(nsIGtkIMContextEmulator* aSender,
                                         bool aIsPress,
                                         JS::Handle<JS::Value> aOptions) {
  RefPtr<const GtkIMContextProxy> proxy =
      mIMContextWrapper ? mIMContextWrapper->GetCurrentContext() : nullptr;
  if (NS_WARN_IF(!proxy) || NS_WARN_IF(proxy->mEmulator != aSender)) {
    return NS_ERROR_FAILURE;
  }
  RefPtr<nsWindow> window = mIMContextWrapper->mOwnerWindow;
  if (NS_WARN_IF(!window)) {
    return NS_ERROR_FAILURE;
  }

  if (NS_WARN_IF(!aOptions.isObject())) {
    return NS_ERROR_INVALID_ARG;
  }
  JSContext* cx = proxy->mEmulatorJSContext;
  JS::Rooted<JSObject*> options(cx, &aOptions.toObject());

  JS::Rooted<JS::Value> isModifierJS(cx);
  if (NS_WARN_IF(!JS_GetProperty(cx, options, "is_modifier", &isModifierJS))) {
    return NS_ERROR_FAILURE;
  }
  if (!isModifierJS.isUndefined() && NS_WARN_IF(!isModifierJS.isBoolean())) {
    return NS_ERROR_INVALID_ARG;
  }

  auto getNumber = [&](const char* aName,
                       double aDefault) -> Result<double, nsresult> {
    JS::Rooted<JS::Value> value(cx);
    if (NS_WARN_IF(!JS_GetProperty(cx, options, aName, &value))) {
      return Err(NS_ERROR_FAILURE);
    }
    if (value.isUndefined()) {
      return aDefault;
    }
    if (!value.isNumber()) {
      NS_WARNING(fmt::format("Property {} is not a number", aName).c_str());
      return Err(NS_ERROR_INVALID_ARG);
    }
    return value.toNumber();
  };

  const double keyval = MOZ_TRY(getNumber("keyval", NAN));
  if (NS_WARN_IF(std::isnan(keyval))) {
    return NS_ERROR_INVALID_ARG;
  }

  GdkEventKey event = {
      .type = aIsPress ? GDK_KEY_PRESS : GDK_KEY_RELEASE,
      .window = window->GetGdkWindow(),
      .send_event = TRUE,
      .time = AssertedCast<guint32>(MOZ_TRY(getNumber("time", 0))),
      .state = AssertedCast<guint>(MOZ_TRY(getNumber("state", 0))),
      .keyval = AssertedCast<guint32>(keyval),
      // Default to "A" keycode
      .hardware_keycode =
          AssertedCast<guint16>(MOZ_TRY(getNumber("hardware_keycode", 0x26))),
      .group = AssertedCast<guint8>(MOZ_TRY(getNumber("group", 0))),
      .is_modifier = isModifierJS.isBoolean() && isModifierJS.toBoolean(),
  };

  if (aIsPress) {
    window->OnKeyPressEvent(&event);
  } else {
    window->OnKeyReleaseEvent(&event);
  }
  return NS_OK;
}

}  // namespace mozilla::widget
