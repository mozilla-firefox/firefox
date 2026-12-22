/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

#ifndef WIDGET_GTKIMCONTEXTPROXY_H_
#define WIDGET_GTKIMCONTEXTPROXY_H_

#include <glib.h>

#include "mozilla/OwningNonNull.h"
#include "nsString.h"

struct _cairo_rectangle_int;
using GdkRectangle = _cairo_rectangle_int;
struct _GtkIMContext;
using GtkIMContext = _GtkIMContext;
struct _GdkEventKey;
using GdkEventKey = _GdkEventKey;

class nsIGtkIMContextEmulator;

namespace mozilla::widget {

class IMContextWrapper;
class PangoAttrListProxy;

/**
 * IMContextProxy class is a proxy to access IMContext of GTK with any API.
 * This is instansitated per IMContext instance.
 */
class GtkIMContextProxy final {
 public:
  NS_INLINE_DECL_REFCOUNTING(GtkIMContextProxy)

  enum class ContextType : uint8_t {
    Multi,
    Simple,
  };

  explicit GtkIMContextProxy(IMContextWrapper& aIMContextWrapper,
                             ContextType aContextType);
  GtkIMContextProxy() = delete;
  GtkIMContextProxy(const GtkIMContextProxy&) = delete;
  GtkIMContextProxy(GtkIMContextProxy&&) = delete;
  GtkIMContextProxy& operator=(const GtkIMContextProxy&) = delete;

  explicit operator bool() const { return !!mContext; }

  void ConnectEmulator(nsIGtkIMContextEmulator& aEmulator, JSContext* aCx);
  void DisconnectEmulator(nsIGtkIMContextEmulator& aEmulator);

  void Destroy();
  void ConnectSignals();

  // g_object_set
  void GObjectSet(const char* aPropertyName, uint32_t aPropertyValue) const;
  // gtk_im_multicontext_get_context_id
  [[nodiscard]] const char* GetContextId() const;
  // gtk_im_context_get_preedit_string
  void GetPreeditString(nsACString& aPreeditString,
                        PangoAttrListProxy* aAttrs = nullptr,
                        int32_t* aCursorPos = nullptr) const;
  // gtk_im_context_set_cursor_location
  void SetCursorLocation(const GdkRectangle& aCursorRect) const;
  // gtk_im_context_filter_keypress
  [[nodiscard]] MOZ_CAN_RUN_SCRIPT bool FilterKeypress(
      GdkEventKey* aGdkEventKey) const;
  // gtk_im_context_reset
  MOZ_CAN_RUN_SCRIPT void Reset() const;
  // gtk_im_context_focus_in (Unfortunately, `FocusIn` conflicts with X.h)
  MOZ_CAN_RUN_SCRIPT void NotifyFocusIn() const;
  // gtk_im_context_focus_out (Unfortunately, `FocusOut` conflicts with X.h)
  MOZ_CAN_RUN_SCRIPT void NotifyFocusOut() const;

  /**
   * gtk_im_context_set_surrounding
   *
   * @param aText           New surrounding text encoded in UTF-8.
   * @param aCursorIndex    New cursor position in the byte index in aText.
   */
  MOZ_CAN_RUN_SCRIPT void SetSurrounding(const nsACString& aText,
                                         uint32_t aCursorIndex) const;

  // PR_GetEnv
  [[nodiscard]] const char* GetEnv(const char* aEnv) const;

 private:
  ~GtkIMContextProxy();

  [[nodiscard]] MOZ_CAN_RUN_SCRIPT static gboolean OnRetrieveSurrounding(
      GtkIMContext* aContext, GtkIMContextProxy* aProxy);
  [[nodiscard]] MOZ_CAN_RUN_SCRIPT static gboolean OnDeleteSurrounding(
      GtkIMContext* aContext, gint aOffset, gint aNChars,
      GtkIMContextProxy* aProxy);
  MOZ_CAN_RUN_SCRIPT static void OnCommit(GtkIMContext* aContext,
                                          const gchar* aString,
                                          GtkIMContextProxy* aProxy);
  MOZ_CAN_RUN_SCRIPT static void OnPreeditChanged(GtkIMContext* aContext,
                                                  GtkIMContextProxy* aProxy);
  MOZ_CAN_RUN_SCRIPT static void OnPreeditStart(GtkIMContext* aContext,
                                                GtkIMContextProxy* aProxy);
  MOZ_CAN_RUN_SCRIPT static void OnPreeditEnd(GtkIMContext* aContext,
                                              GtkIMContextProxy* aProxy);

  OwningNonNull<IMContextWrapper> mIMContextWrapper;
  GtkIMContext* mContext;
  nsCOMPtr<nsIGtkIMContextEmulator> mEmulator;
  // Temporary storage for GetContextId when we're connected to an emulator.
  mutable nsCString mEmulatorContextId;
  // JSContext stored from the call to attachGtkIMEEmulator,
  // so that we can create a JS object for the argument of onFilterKeyPress
  // and access the JS object from GetPreeditString.
  JSContext* mEmulatorJSContext = nullptr;
  ContextType mContextType;
#ifdef DEBUG
  mutable bool mAssumeNoScriptToRun;
#endif  // #ifdef DEBUG

  friend std::string format_as(ContextType aContextType) {
    switch (aContextType) {
      case ContextType::Multi:
        return "ContextType::Multi";
      case ContextType::Simple:
        return "ContextType::Simple";
    }
    return "Unknown";
  }
  friend std::ostream& operator<<(std::ostream& aStream,
                                  const ContextType& aContextType) {
    return aStream << format_as(aContextType);
  }
  friend std::string format_as(const GtkIMContextProxy& aProxy) {
    return fmt::format("{{ mContext={}, mContextType={} }}",
                       static_cast<void*>(aProxy.mContext),
                       aProxy.mContextType);
  }
  friend std::ostream& operator<<(std::ostream& aStream,
                                  const GtkIMContextProxy& aProxy) {
    return aStream << format_as(aProxy);
  }

  friend class GtkIMETester;  // For allowing to access signal listeners.
};

}  // namespace mozilla::widget

#endif  // WIDGET_GTKIMCONTEXTPROXY_H_
