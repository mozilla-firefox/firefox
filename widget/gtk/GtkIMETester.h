/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

#ifndef WIDGET_GTKIMETESTER_H_
#define WIDGET_GTKIMETESTER_H_

#include "nsIGtkIMETester.h"

namespace mozilla::widget {

class IMContextWrapper;

/**
 * GtkIMETester is owned by IMContextWrapper and the pointer to it is
 * cleared when the instance is discarded.
 */
class GtkIMETester final : public nsIGtkIMETester {
 public:
  NS_DECL_ISUPPORTS
  NS_DECL_NSIGTKIMETESTER

  explicit GtkIMETester(IMContextWrapper& aWrapper);
  GtkIMETester(const GtkIMETester&) = delete;
  GtkIMETester& operator=(const GtkIMETester&) = delete;
  void Destroy();

 private:
  virtual ~GtkIMETester() { Destroy(); }

  IMContextWrapper* MOZ_NON_OWNING_REF mIMContextWrapper;
};

}  // namespace mozilla::widget

#endif  // WIDGET_GTKIMETESTER_H_
