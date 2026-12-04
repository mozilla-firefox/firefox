/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "NativeMenuGtk.h"

#include <dlfcn.h>
#include <gtk/gtk.h>

#include <algorithm>

#include "AsyncDBus.h"
#include "DBusMenu.h"
#include "ImageRegion.h"
#include "gdk/gdkkeysyms-compat.h"
#include "gfxContext.h"
#include "gfxPlatform.h"
#include "mozilla/BasicEvents.h"
#include "mozilla/EventDispatcher.h"
#include "mozilla/SVGImageContext.h"
#include "mozilla/StaticPrefs_widget.h"
#include "mozilla/UniquePtr.h"
#include "mozilla/WeakPtr.h"
#include "mozilla/WidgetUtilsGtk.h"
#include "mozilla/dom/Document.h"
#include "mozilla/dom/DocumentInlines.h"
#include "mozilla/dom/Element.h"
#include "mozilla/dom/XULCommandEvent.h"
#include "mozilla/intl/LocaleService.h"
#include "mozilla/widget/IconLoader.h"
#include "nsCRT.h"
#include "nsGtkKeyUtils.h"
#include "nsGtkUtils.h"
#include "nsIWidget.h"
#include "nsImageToPixbuf.h"
#include "nsLayoutUtils.h"
#include "nsPresContext.h"
#include "nsStubMutationObserver.h"
#include "nsThreadUtils.h"
#include "nsUnicharUtils.h"
#include "nsWindow.h"

#ifdef MOZ_WAYLAND
#  include "nsWaylandDisplay.h"
#endif  // MOZ_WAYLAND

namespace mozilla::widget {

using GtkMenuPopupAtRect = void (*)(GtkMenu* menu, GdkWindow* rect_window,
                                    const GdkRectangle* rect,
                                    GdkGravity rect_anchor,
                                    GdkGravity menu_anchor,
                                    const GdkEvent* trigger_event);

static bool NodeIsRelevant(const nsINode& aNode) {
  return aNode.IsAnyOfXULElements(nsGkAtoms::menu, nsGkAtoms::menuseparator,
                                  nsGkAtoms::menuitem, nsGkAtoms::menugroup,
                                  nsGkAtoms::menubar);
}

// If this is a radio / checkbox menuitem, get the current value.
static Maybe<bool> GetChecked(const dom::Element& aMenuItem) {
  static dom::Element::AttrValuesArray strings[] = {nsGkAtoms::checkbox,
                                                    nsGkAtoms::radio, nullptr};
  switch (aMenuItem.FindAttrValueIn(kNameSpaceID_None, nsGkAtoms::type, strings,
                                    eCaseMatters)) {
    case 0:
      break;
    case 1:
      break;
    default:
      return Nothing();
  }

  return Some(aMenuItem.GetBoolAttr(nsGkAtoms::checked));
}

struct Actions {
  RefPtr<GSimpleActionGroup> mGroup;
  size_t mNextActionIndex = 0;

  nsPrintfCString Register(const dom::Element&, bool aForSubmenu);
  void Clear();
};

static MOZ_CAN_RUN_SCRIPT void ActivateItem(dom::Element& aElement) {
  if (Maybe<bool> checked = GetChecked(aElement)) {
    if (!aElement.AttrValueIs(kNameSpaceID_None, nsGkAtoms::autocheck,
                              nsGkAtoms::_false, eCaseMatters)) {
      bool newValue = !*checked;
      if (newValue) {
        aElement.SetAttr(kNameSpaceID_None, nsGkAtoms::checked, u"true"_ns,
                         true, dom::IsKnownNewAttr::No);
      } else {
        aElement.UnsetAttr(kNameSpaceID_None, nsGkAtoms::checked, true);
      }
    }
  }

  RefPtr doc = aElement.OwnerDoc();
  RefPtr event = new dom::XULCommandEvent(doc, doc->GetPresContext(), nullptr);
  IgnoredErrorResult rv;
  event->InitCommandEvent(u"command"_ns, true, true,
                          nsGlobalWindowInner::Cast(doc->GetInnerWindow()), 0,
                          /* ctrlKey = */ false, /* altKey = */ false,
                          /* shiftKey = */ false, /* cmdKey = */ false,
                          /* button = */ MouseButton::ePrimary, nullptr, 0, rv);
  if (MOZ_UNLIKELY(rv.Failed())) {
    return;
  }
  aElement.DispatchEvent(*event);
}

static MOZ_CAN_RUN_SCRIPT void ActivateSignal(GSimpleAction* aAction,
                                              GVariant* aParam,
                                              gpointer aUserData) {
  RefPtr element = static_cast<dom::Element*>(aUserData);
  ActivateItem(*element);
}

static MOZ_CAN_RUN_SCRIPT void FireEvent(dom::Element* aTarget,
                                         EventMessage aPopupMessage) {
  nsEventStatus status = nsEventStatus_eIgnore;
  WidgetMouseEvent event(true, aPopupMessage, nullptr, WidgetMouseEvent::eReal);
  EventDispatcher::Dispatch(aTarget, nullptr, &event, nullptr, &status);
}

static MOZ_CAN_RUN_SCRIPT void ChangeStateSignal(GSimpleAction* aAction,
                                                 GVariant* aParam,
                                                 gpointer aUserData) {
  // TODO: Fire events when safe. These run at a bad time for now.
  static constexpr bool kEnabled = false;
  if (!kEnabled) {
    return;
  }
  const bool open = g_variant_get_boolean(aParam);
  RefPtr popup = static_cast<dom::Element*>(aUserData);
  if (open) {
    FireEvent(popup, eXULPopupShowing);
    FireEvent(popup, eXULPopupShown);
  } else {
    FireEvent(popup, eXULPopupHiding);
    FireEvent(popup, eXULPopupHidden);
  }
}

nsPrintfCString Actions::Register(const dom::Element& aMenuItem,
                                  bool aForSubmenu) {
  nsPrintfCString actionName("item-%zu", mNextActionIndex++);
  Maybe<bool> paramValue = aForSubmenu ? Some(false) : GetChecked(aMenuItem);
  RefPtr<GSimpleAction> action;
  if (paramValue) {
    action = dont_AddRef(g_simple_action_new_stateful(
        actionName.get(), nullptr, g_variant_new_boolean(*paramValue)));
  } else {
    action = dont_AddRef(g_simple_action_new(actionName.get(), nullptr));
  }
  if (aForSubmenu) {
    g_signal_connect(action, "change-state", G_CALLBACK(ChangeStateSignal),
                     gpointer(&aMenuItem));
  } else {
    g_signal_connect(action, "activate", G_CALLBACK(ActivateSignal),
                     gpointer(&aMenuItem));
    g_simple_action_set_enabled(action,
                                !aMenuItem.GetBoolAttr(nsGkAtoms::disabled));
  }
  g_action_map_add_action(G_ACTION_MAP(mGroup.get()), G_ACTION(action.get()));
  return actionName;
}

void Actions::Clear() {
  for (size_t i = 0; i < mNextActionIndex; ++i) {
    g_action_map_remove_action(G_ACTION_MAP(mGroup.get()),
                               nsPrintfCString("item-%zu", i).get());
  }
  mNextActionIndex = 0;
}

class MenuModel : public nsStubMutationObserver {
  NS_DECL_ISUPPORTS

  NS_DECL_NSIMUTATIONOBSERVER_CONTENTREMOVED
  NS_DECL_NSIMUTATIONOBSERVER_CONTENTINSERTED
  NS_DECL_NSIMUTATIONOBSERVER_CONTENTAPPENDED
  NS_DECL_NSIMUTATIONOBSERVER_ATTRIBUTECHANGED

 public:
  explicit MenuModel(dom::Element* aElement) : mElement(aElement) {
    mElement->AddMutationObserver(this);
  }

  dom::Element* Element() { return mElement; }

  void RecomputeModelIfNeeded() {
    if (!mDirty) {
      return;
    }
    RecomputeModel();
    mDirty = false;
  }

  bool IsShowing() { return mShowing; }
  void WillShow() {
    RecomputeModelIfNeeded();
    mShowing = true;
  }
  void DidHide() { mShowing = false; }

 protected:
  virtual void RecomputeModel() = 0;
  virtual ~MenuModel() { mElement->RemoveMutationObserver(this); }

  // Marks the model to be recomputed, which a showing model is right away, or
  // from a runnable with mRecomputeFromRunnable.
  void DirtyModel() {
    mDirty = true;
    if (!mShowing) {
      return;
    }
    if (!mRecomputeFromRunnable) {
      RecomputeModelIfNeeded();
      return;
    }
    // All the changes of a task, like the icons which a menu adds to its items
    // when it is shown, are handled by one recomputation.
    if (mRecomputePending) {
      return;
    }
    mRecomputePending = true;
    NS_DispatchToCurrentThread(
        NS_NewRunnableFunction("MenuModel::DirtyModel", [self = RefPtr{this}] {
          self->mRecomputePending = false;
          if (self->mShowing) {
            self->RecomputeModelIfNeeded();
          }
        }));
  }

  RefPtr<dom::Element> mElement;
  bool mDirty = true;
  bool mShowing = false;
  // Whether DirtyModel() recomputes a showing model from a runnable, for a
  // model whose recomputation is too expensive to repeat for every change.
  bool mRecomputeFromRunnable = false;
  bool mRecomputePending = false;
};

class MenuModelGMenu final : public MenuModel {
 public:
  MenuModelGMenu(dom::Element* aElement, NativeMenuGtk* aOwner)
      : MenuModel(aElement), mOwner(aOwner) {
    mGMenu = dont_AddRef(g_menu_new());
    mActions.mGroup = dont_AddRef(g_simple_action_group_new());
  }

  void DetachFromOwner() { mOwner = nullptr; }

  GMenuModel* GetModel() { return G_MENU_MODEL(mGMenu.get()); }
  GActionGroup* GetActionGroup() {
    return G_ACTION_GROUP(mActions.mGroup.get());
  }

 protected:
  void RecomputeModel() override;
  static void RecomputeModelFor(GMenu* aMenu, Actions& aActions,
                                const dom::Element& aElement);

  // Weak, NativeMenuGtk owns us.
  NativeMenuGtk* mOwner;
  RefPtr<GMenu> mGMenu;
  Actions mActions;
};

NS_IMPL_ISUPPORTS(MenuModel, nsIMutationObserver)

// Whether aNode is an element of the menus or the icon of one, which a menu
// item adds only when it is first shown.
static bool NodeChangesModel(const nsINode& aNode) {
  return NodeIsRelevant(aNode) || NativeMenu::GetIconOwner(aNode);
}

void MenuModel::ContentWillBeRemoved(nsIContent* aChild,
                                     const ContentRemoveInfo&) {
  if (NodeChangesModel(*aChild)) {
    // Keep the child alive until the model is recomputed, so that no item
    // outlives the element it was created for.
    nsContentUtils::AddScriptRunner(NS_NewRunnableFunction(
        "MenuModel::ContentWillBeRemoved",
        [self = RefPtr{this}, child = RefPtr{aChild}] { self->DirtyModel(); }));
  }
}

void MenuModel::ContentInserted(nsIContent* aChild, const ContentInsertInfo&) {
  if (NodeChangesModel(*aChild)) {
    DirtyModel();
  }
}

void MenuModel::ContentAppended(nsIContent* aChild, const ContentAppendInfo&) {
  if (NodeChangesModel(*aChild)) {
    DirtyModel();
  }
}

void MenuModel::AttributeChanged(dom::Element* aElement, int32_t,
                                 nsAtom* aAttribute, AttrModType,
                                 const nsAttrValue*) {
  if (NodeIsRelevant(*aElement) &&
      (aAttribute == nsGkAtoms::label || aAttribute == nsGkAtoms::aria_label ||
       aAttribute == nsGkAtoms::accesskey ||
       aAttribute == nsGkAtoms::disabled || aAttribute == nsGkAtoms::hidden)) {
    DirtyModel();
  } else if ((aAttribute == nsGkAtoms::src ||
              aAttribute == nsGkAtoms::srcset) &&
             NativeMenu::GetIconOwner(*aElement)) {
    DirtyModel();
  }
}

static const dom::Element* GetMenuPopupChild(const dom::Element& aElement) {
  for (const nsIContent* child = aElement.GetFirstChild(); child;
       child = child->GetNextSibling()) {
    if (child->IsXULElement(nsGkAtoms::menupopup)) {
      return child->AsElement();
    }
  }
  return nullptr;
}

void MenuModelGMenu::RecomputeModelFor(GMenu* aMenu, Actions& aActions,
                                       const dom::Element& aElement) {
  RefPtr<GMenu> sectionMenu;
  auto FlushSectionMenu = [&] {
    if (sectionMenu) {
      g_menu_append_section(aMenu, nullptr, G_MENU_MODEL(sectionMenu.get()));
      sectionMenu = nullptr;
    }
  };

  for (const nsIContent* child = aElement.GetFirstChild(); child;
       child = child->GetNextSibling()) {
    if (!child->IsElement() ||
        child->AsElement()->GetBoolAttr(nsGkAtoms::hidden)) {
      continue;
    }
    if (child->IsXULElement(nsGkAtoms::menuitem)) {
      nsAutoString label;
      child->AsElement()->GetAttr(nsGkAtoms::label, label);
      if (label.IsEmpty()) {
        child->AsElement()->GetAttr(nsGkAtoms::aria_label, label);
      }
      nsPrintfCString actionName(
          "menu.%s",
          aActions.Register(*child->AsElement(), /* aForSubmenu = */ false)
              .get());
      g_menu_append(sectionMenu ? sectionMenu.get() : aMenu,
                    NS_ConvertUTF16toUTF8(label).get(), actionName.get());
      continue;
    }
    if (child->IsXULElement(nsGkAtoms::menuseparator)) {
      FlushSectionMenu();
      sectionMenu = dont_AddRef(g_menu_new());
      continue;
    }
    if (child->IsXULElement(nsGkAtoms::menugroup)) {
      FlushSectionMenu();
      sectionMenu = dont_AddRef(g_menu_new());
      RecomputeModelFor(sectionMenu, aActions, *child->AsElement());
      FlushSectionMenu();
      continue;
    }
    if (child->IsXULElement(nsGkAtoms::menu)) {
      // TODO: Support disabled submenus if needed. GTK only uses the regular
      // action (not the submenu-action) for sensitivity.
      if (const auto* popup = GetMenuPopupChild(*child->AsElement())) {
        RefPtr<GMenu> submenu = dont_AddRef(g_menu_new());
        RecomputeModelFor(submenu, aActions, *popup);
        nsAutoString label;
        child->AsElement()->GetAttr(nsGkAtoms::label, label);
        RefPtr<GMenuItem> submenuItem = dont_AddRef(g_menu_item_new_submenu(
            NS_ConvertUTF16toUTF8(label).get(), G_MENU_MODEL(submenu.get())));
        nsPrintfCString actionName(
            "menu.%s",
            aActions.Register(*popup, /* aForSubmenu = */ true).get());
        g_menu_item_set_attribute_value(submenuItem.get(), "submenu-action",
                                        g_variant_new_string(actionName.get()));
        g_menu_append_item(sectionMenu ? sectionMenu.get() : aMenu,
                           submenuItem.get());
      }
    }
  }

  FlushSectionMenu();
}

void MenuModelGMenu::RecomputeModel() {
  mActions.Clear();
  g_menu_remove_all(mGMenu.get());
  RecomputeModelFor(mGMenu.get(), mActions, *mElement);
  if (mShowing && mOwner) {
    mOwner->QueueResizeToContent();
  }
}

static GtkMenuPopupAtRect GetPopupAtRectFn() {
  static GtkMenuPopupAtRect sFunc =
      (GtkMenuPopupAtRect)dlsym(RTLD_DEFAULT, "gtk_menu_popup_at_rect");
  return sFunc;
}

bool NativeMenuGtk::CanUse() {
  return StaticPrefs::widget_gtk_native_context_menus() && GetPopupAtRectFn();
}

void NativeMenuGtk::FireEvent(EventMessage aPopupMessage) {
  RefPtr target = Element();
  widget::FireEvent(target, aPopupMessage);
}

#define METHOD_SIGNAL(name_)                                 \
  static MOZ_CAN_RUN_SCRIPT_BOUNDARY void On##name_##Signal( \
      GtkWidget* widget, gpointer user_data) {               \
    RefPtr menu = static_cast<NativeMenuGtk*>(user_data);    \
    return menu->On##name_();                                \
  }

METHOD_SIGNAL(Unmap);

#undef METHOD_SIGNAL

NativeMenuGtk::NativeMenuGtk(dom::Element* aElement)
    : mMenuModel(MakeRefPtr<MenuModelGMenu>(aElement, this)) {
  // Floating, so no need to dont_AddRef.
  mNativeMenu = gtk_menu_new_from_model(mMenuModel->GetModel());
  gtk_widget_insert_action_group(mNativeMenu.get(), "menu",
                                 mMenuModel->GetActionGroup());
  g_signal_connect(mNativeMenu, "unmap", G_CALLBACK(OnUnmapSignal), this);
}

NativeMenuGtk::~NativeMenuGtk() {
  mMenuModel->DetachFromOwner();
  g_signal_handlers_disconnect_by_data(mNativeMenu, this);
}

void NativeMenuGtk::QueueResizeToContent() {
  if (mResizePending) {
    return;
  }
  mResizePending = true;
  NS_DispatchToCurrentThread(NewRunnableMethod(
      "NativeMenuGtk::ResizeToContent", this, &NativeMenuGtk::ResizeToContent));
}

// GtkMenu pins the size of its toplevel once it has been placed, so content
// changes while the menu is open don't resize it unless done manually.
void NativeMenuGtk::ResizeToContent() {
  mResizePending = false;
  if (mClosePending || !mMenuModel->IsShowing() ||
      !gtk_widget_get_mapped(mNativeMenu)) {
    return;
  }
  GtkWidget* toplevel = gtk_widget_get_toplevel(mNativeMenu);
  if (NS_WARN_IF(!GTK_IS_WINDOW(toplevel))) {
    return;
  }
  GtkRequisition natural;
  gtk_widget_get_preferred_size(toplevel, nullptr, &natural);
  gtk_window_set_resizable(GTK_WINDOW(toplevel), TRUE);
  gtk_window_resize(GTK_WINDOW(toplevel), natural.width, natural.height);
  // re-constrain to the screen.
  gtk_menu_reposition(GTK_MENU(mNativeMenu.get()));
  gtk_window_set_resizable(GTK_WINDOW(toplevel), FALSE);
}

RefPtr<dom::Element> NativeMenuGtk::Element() { return mMenuModel->Element(); }

void NativeMenuGtk::ShowMenuAnchored(nsIFrame* aClickedFrame,
                                     const nsMenuPopupFrame* aPopupFrame) {
  MOZ_ASSERT_UNREACHABLE("GTK native anchored menus are not implemented");
}

void NativeMenuGtk::ShowMenuAtPosition(nsIFrame* aClickedFrame,
                                       const CSSIntPoint& aPosition,
                                       bool aIsContextMenu) {
  if (mMenuModel->IsShowing()) {
    return;
  }
  RefPtr<nsIWidget> widget = aClickedFrame->PresContext()->GetRootWidget();
  if (NS_WARN_IF(!widget)) {
    // XXX Do we need to close menus here?
    return;
  }
  auto* win = static_cast<GdkWindow*>(widget->GetNativeData(NS_NATIVE_WINDOW));
  if (NS_WARN_IF(!win)) {
    return;
  }

  auto* geckoWin = nsWindow::FromWidget(widget);

  // The position needs to be relative to our window.
  auto pos = (aPosition * aClickedFrame->PresContext()->CSSToDevPixelScale()) -
             geckoWin->WidgetToScreenOffset();
  auto gdkPos = geckoWin->DevicePixelsToGdkPointRoundDown(
      LayoutDeviceIntPoint::Round(pos));

  mMenuModel->WillShow();
  const GdkRectangle rect = {gdkPos.x, gdkPos.y, 1, 1};
  auto openFn = GetPopupAtRectFn();
  openFn(GTK_MENU(mNativeMenu.get()), win, &rect, GDK_GRAVITY_NORTH_WEST,
         GDK_GRAVITY_NORTH_WEST, GetLastPointerDownEvent());

  RefPtr pin{this};
  FireEvent(eXULPopupShown);
}

bool NativeMenuGtk::Close() {
  if (mMenuModel->IsShowing()) {
    // Runs OnUnmap().
    gtk_menu_popdown(GTK_MENU(mNativeMenu.get()));
  }
  // Close() is synchronous: fire the events now so they can't reach a menu
  // the popup manager opens next for the same element.
  return FinishClose();
}

// The menu is unmapped before the chosen item is activated. Postpone
// popuphiding / popuphidden so the item's command runs first, as it does for
// XUL menus: the hiding handlers tear down state the command needs.
void NativeMenuGtk::OnUnmap() {
  // Mutations from the hiding handlers only mark the model dirty now.
  mMenuModel->DidHide();
  mClosePending = true;
  NS_DispatchToCurrentThread(NS_NewRunnableFunction(
      "NativeMenuGtk::OnUnmap",
      [self = RefPtr{this}]()
          MOZ_CAN_RUN_SCRIPT_BOUNDARY { self->FinishClose(); }));
}

bool NativeMenuGtk::FinishClose() {
  if (!mClosePending) {
    return false;
  }
  mClosePending = false;

  FireEvent(eXULPopupHiding);
  FireEvent(eXULPopupHidden);
  OnClosed();
  return true;
}

void NativeMenuGtk::ActivateItem(dom::Element* aItemElement, Modifiers,
                                 int16_t aButton, ErrorResult&) {
  // TODO: For testing only.
}

void NativeMenuGtk::OpenSubmenu(dom::Element*) {
  // TODO: For testing mostly.
}

void NativeMenuGtk::CloseSubmenu(dom::Element*) {
  // TODO: For testing mostly.
}

#ifdef MOZ_ENABLE_DBUS

class MenubarModelDBus final : public MenuModel {
 public:
  explicit MenubarModelDBus(dom::Element* aElement) : MenuModel(aElement) {
    mRoot = dont_AddRef(dbusmenu_menuitem_new());
    dbusmenu_menuitem_set_root(mRoot.get(), true);
    mShowing = true;
    // SyncChildren() walks the whole menu bar and looks up the icon of every
    // item, see NativeMenu::GetIcon(). Places adds the items of the Bookmarks
    // menu one by one when it is first shown, and each item then adds its
    // icon, so recomputing for every change would walk the menu bar several
    // times for each item.
    mRecomputeFromRunnable = true;
  }

  DbusmenuMenuitem* Root() const { return mRoot.get(); }

 protected:
  void RecomputeModel() override;

  // Brings the children of aParent in line with the children of aElement.
  // The dbusmenu protocol identifies items by id, and a new DbusmenuMenuitem
  // gets a new id. We try to reuse existing items for elements that are still
  // around to prevent the menu from closing unexpectedly when the tree changes,
  // and to make submenus work better in general (some clients don't re-fetch
  // submenus on layout changes properly).
  static void SyncChildren(DbusmenuMenuitem* aParent,
                           const dom::Element& aElement);

  RefPtr<DbusmenuMenuitem> mRoot;
};

void MenubarModelDBus::RecomputeModel() {
  SyncChildren(mRoot.get(), *Element());
}

static const dom::Element* RelevantElementForKeys(
    const dom::Element* aElement) {
  nsAutoString key;
  aElement->GetAttr(nsGkAtoms::key, key);
  if (!key.IsEmpty()) {
    dom::Document* document = aElement->OwnerDoc();
    dom::Element* element = document->GetElementById(key);
    if (element) {
      return element;
    }
  }
  return aElement;
}

static uint32_t ParseKey(const nsAString& aKey, const nsAString& aKeyCode) {
  guint key = 0;
  if (!aKey.IsEmpty()) {
    key = gdk_unicode_to_keyval(*aKey.BeginReading());
  }

  if (key == 0 && !aKeyCode.IsEmpty()) {
    key = KeymapWrapper::ConvertGeckoKeyCodeToGDKKeyval(aKeyCode);
  }

  return key;
}

static uint32_t KeyFrom(const dom::Element* aElement) {
  const auto* element = RelevantElementForKeys(aElement);

  nsAutoString key;
  nsAutoString keycode;
  element->GetAttr(nsGkAtoms::key, key);
  element->GetAttr(nsGkAtoms::keycode, keycode);

  return ParseKey(key, keycode);
}

// TODO(emilio): Unify with nsMenuUtilsX::GeckoModifiersForNodeAttribute (or
// at least switch to strtok_r).
static uint32_t ParseModifiers(const nsAString& aModifiers) {
  if (aModifiers.IsEmpty()) {
    return 0;
  }

  uint32_t modifier = 0;
  char* str = ToNewUTF8String(aModifiers);
  char* token = strtok(str, ", \t");
  while (token) {
    if (nsCRT::strcmp(token, "shift") == 0) {
      modifier |= GDK_SHIFT_MASK;
    } else if (nsCRT::strcmp(token, "alt") == 0) {
      modifier |= GDK_MOD1_MASK;
    } else if (nsCRT::strcmp(token, "meta") == 0) {
      modifier |= GDK_META_MASK;
    } else if (nsCRT::strcmp(token, "control") == 0) {
      modifier |= GDK_CONTROL_MASK;
    } else if (nsCRT::strcmp(token, "accel") == 0) {
      auto accel = WidgetInputEvent::AccelModifier();
      if (accel == MODIFIER_META) {
        modifier |= GDK_META_MASK;
      } else if (accel == MODIFIER_ALT) {
        modifier |= GDK_MOD1_MASK;
      } else if (accel == MODIFIER_CONTROL) {
        modifier |= GDK_CONTROL_MASK;
      }
    }

    token = strtok(nullptr, ", \t");
  }

  free(str);

  return modifier;
}

static uint32_t ModifiersFrom(const dom::Element* aContent) {
  const auto* element = RelevantElementForKeys(aContent);

  nsAutoString modifiers;
  element->GetAttr(nsGkAtoms::modifiers, modifiers);

  return ParseModifiers(modifiers);
}

static void UpdateAccel(DbusmenuMenuitem* aItem, const nsIContent* aContent) {
  uint32_t key = KeyFrom(aContent->AsElement());
  if (key != 0) {
    dbusmenu_menuitem_property_set_shortcut(
        aItem, key,
        static_cast<GdkModifierType>(ModifiersFrom(aContent->AsElement())));
  } else {
    dbusmenu_menuitem_property_remove(aItem, DBUSMENU_MENUITEM_PROP_SHORTCUT);
  }
}

static void UpdateRadioOrCheck(DbusmenuMenuitem* aItem,
                               const dom::Element* aContent) {
  static mozilla::dom::Element::AttrValuesArray attrs[] = {
      nsGkAtoms::checkbox, nsGkAtoms::radio, nullptr};
  int32_t type = aContent->FindAttrValueIn(kNameSpaceID_None, nsGkAtoms::type,
                                           attrs, eCaseMatters);

  if (type < 0 || type >= 2) {
    dbusmenu_menuitem_property_remove(aItem,
                                      DBUSMENU_MENUITEM_PROP_TOGGLE_TYPE);
    dbusmenu_menuitem_property_remove(aItem,
                                      DBUSMENU_MENUITEM_PROP_TOGGLE_STATE);
    return;
  }

  if (type == 0) {
    dbusmenu_menuitem_property_set(aItem, DBUSMENU_MENUITEM_PROP_TOGGLE_TYPE,
                                   DBUSMENU_MENUITEM_TOGGLE_CHECK);
  } else {
    dbusmenu_menuitem_property_set(aItem, DBUSMENU_MENUITEM_PROP_TOGGLE_TYPE,
                                   DBUSMENU_MENUITEM_TOGGLE_RADIO);
  }

  const bool isChecked = aContent->GetBoolAttr(nsGkAtoms::checked);
  dbusmenu_menuitem_property_set_int(
      aItem, DBUSMENU_MENUITEM_PROP_TOGGLE_STATE,
      isChecked ? DBUSMENU_MENUITEM_TOGGLE_STATE_CHECKED
                : DBUSMENU_MENUITEM_TOGGLE_STATE_UNCHECKED);
}

static void UpdateEnabled(DbusmenuMenuitem* aItem, const nsIContent* aContent) {
  const bool disabled = aContent->AsElement()->GetBoolAttr(nsGkAtoms::disabled);
  dbusmenu_menuitem_property_set_bool(aItem, DBUSMENU_MENUITEM_PROP_ENABLED,
                                      !disabled);
}

enum class DBusItemKind : uint8_t {
  MenuItem = 1,
  Separator,
  Submenu,
};

// Helpers to manage DbusmenuMenuitem properties.
namespace Props {
#  define PROP(type_, ident_, name_, cast_)                                    \
    [[maybe_unused]] static type_ ident_(DbusmenuMenuitem* aItem) {            \
      return cast_<type_>(reinterpret_cast<uintptr_t>(                         \
          g_object_get_data(G_OBJECT(aItem), name_)));                         \
    }                                                                          \
    static void Set##ident_(DbusmenuMenuitem* aItem, const type_ aValue) {     \
      g_object_set_data(G_OBJECT(aItem), name_,                                \
                        reinterpret_cast<gpointer>(cast_<uintptr_t>(aValue))); \
    }

PROP(DBusItemKind, Kind, "moz-menu-item-kind", static_cast);

#  undef PROP

// The element of an item, which the item keeps alive, so that no item outlives
// the element it was created for, also when the model is recomputed only after
// the element was removed.
static dom::Element* Element(DbusmenuMenuitem* aItem) {
  return static_cast<dom::Element*>(
      g_object_get_data(G_OBJECT(aItem), "moz-menu-item-element"));
}

static void SetElement(DbusmenuMenuitem* aItem, const dom::Element* aElement) {
  if (!aElement) {
    g_object_set_data(G_OBJECT(aItem), "moz-menu-item-element", nullptr);
    return;
  }
  RefPtr element = const_cast<dom::Element*>(aElement);
  g_object_set_data_full(
      G_OBJECT(aItem), "moz-menu-item-element", element.forget().take(),
      [](gpointer aData) { static_cast<dom::Element*>(aData)->Release(); });
}

static void ForgetElements(DbusmenuMenuitem* aItem) {
  SetElement(aItem, nullptr);
  for (GList* l = dbusmenu_menuitem_get_children(aItem); l; l = l->next) {
    ForgetElements(static_cast<DbusmenuMenuitem*>(l->data));
  }
}

}  // namespace Props

static MOZ_CAN_RUN_SCRIPT void DBusActivationCallback(
    DbusmenuMenuitem* aMenuitem, guint aTimestamp, gpointer) {
  RefPtr element = Props::Element(aMenuitem);
  if (NS_WARN_IF(!element)) {
    return;
  }
  ActivateItem(*element);
}

static MOZ_CAN_RUN_SCRIPT bool DBusEventCallback(DbusmenuMenuitem* aMenuItem,
                                                 const gchar* name,
                                                 GVariant* variant,
                                                 guint timestamp, gpointer) {
  RefPtr element = Props::Element(aMenuItem);
  if (NS_WARN_IF(!element)) {
    return false;
  }
  if (strcmp(name, "opened") == 0) {
    FireEvent(element, eXULPopupShowing);
    FireEvent(element, eXULPopupShown);
  } else if (strcmp(name, "closed") == 0) {
    FireEvent(element, eXULPopupHiding);
    FireEvent(element, eXULPopupHidden);
  }
  return false;
}

// Returns the child of aParent at aPosition for aElement, reusing a matching
// child from aChildren[aPosition..], or creating a new one.
static DbusmenuMenuitem* GetOrCreateChild(
    DbusmenuMenuitem* aParent, nsTArray<RefPtr<DbusmenuMenuitem>>& aChildren,
    size_t aPosition, DBusItemKind aKind, const dom::Element* aElement) {
  auto ReuseItem = [&](size_t aIndex) -> DbusmenuMenuitem* {
    DbusmenuMenuitem* item = aChildren[aIndex];
    dbusmenu_menuitem_property_remove(item, DBUSMENU_MENUITEM_PROP_VISIBLE);
    if (aIndex != aPosition) {
      dbusmenu_menuitem_child_reorder(aParent, item, aPosition);
      RefPtr<DbusmenuMenuitem> moved = std::move(aChildren[aIndex]);
      aChildren.RemoveElementAt(aIndex);
      aChildren.InsertElementAt(aPosition, std::move(moved));
    }
    return item;
  };

  // First try to reuse the item for our actual DOM element. If that's not
  // around, then try to reuse a hidden or disconnected item.
  Maybe<size_t> reusablePosition;
  for (size_t i = aPosition; i < aChildren.Length(); ++i) {
    DbusmenuMenuitem* item = aChildren[i];
    const dom::Element* oldElement = Props::Element(item);
    if (oldElement == aElement) {
      return ReuseItem(i);
    }
    if (Props::Kind(item) != aKind) {
      continue;
    }
    if (!reusablePosition && (!oldElement || !oldElement->IsInComposedDoc())) {
      reusablePosition.emplace(i);
    }
  }
  if (reusablePosition) {
    Props::SetElement(aChildren[*reusablePosition], aElement);
    return ReuseItem(*reusablePosition);
  }
  RefPtr<DbusmenuMenuitem> item = dont_AddRef(dbusmenu_menuitem_new());
  Props::SetElement(item, aElement);
  Props::SetKind(item, aKind);
  switch (aKind) {
    case DBusItemKind::MenuItem:
      g_signal_connect(G_OBJECT(item.get()),
                       DBUSMENU_MENUITEM_SIGNAL_ITEM_ACTIVATED,
                       G_CALLBACK(DBusActivationCallback), nullptr);
      break;
    case DBusItemKind::Separator:
      dbusmenu_menuitem_property_set(item, DBUSMENU_MENUITEM_PROP_TYPE,
                                     "separator");
      break;
    case DBusItemKind::Submenu:
      g_signal_connect(G_OBJECT(item.get()), DBUSMENU_MENUITEM_SIGNAL_EVENT,
                       G_CALLBACK(DBusEventCallback), nullptr);
      break;
  }
  dbusmenu_menuitem_child_add_position(aParent, item, aPosition);
  return aChildren.InsertElementAt(aPosition, std::move(item))->get();
}

// The size of the icons of menu items, twice the 16 pixels at which menus show
// them, so that they stay sharp on screens with a scale of up to 2. Clients
// scale larger icons down to the size they show.
static constexpr int32_t kDBusMenuIconSize = 32;

// The icon of a DbusmenuMenuitem, see NativeMenu::GetIcon, which it owns. The
// icon is loaded whenever the URL of the item's icon changes, and set as the
// icon data of the item once it is loaded.
class DBusMenuItemIcon final : public IconLoader::Listener {
 public:
  explicit DBusMenuItemIcon(DbusmenuMenuitem* aItem) : mItem(aItem) {}

  ~DBusMenuItemIcon() {
    if (mLoader) {
      mLoader->Destroy();
    }
  }

  void Update(dom::Element& aElement) {
    NativeMenuIcon icon = NativeMenu::GetIcon(aElement);
    nsAutoCString spec;
    if (icon) {
      icon.mURI->GetSpec(spec);
    }
    if (spec == mSpec) {
      return;
    }
    mSpec = spec;
    if (mLoader) {
      mLoader->Destroy();
      mLoader = nullptr;
    }
    if (!icon) {
      dbusmenu_menuitem_property_remove(mItem,
                                        DBUSMENU_MENUITEM_PROP_ICON_DATA);
      return;
    }
    mStyle = std::move(icon.mStyle);
    mPresContext = aElement.OwnerDoc()->GetPresContext();
    mLoader = new IconLoader(this);
    if (NS_FAILED(mLoader->LoadIcon(icon.mURI, &aElement))) {
      mLoader->Destroy();
      mLoader = nullptr;
      mStyle = nullptr;
      mPresContext = nullptr;
      dbusmenu_menuitem_property_remove(mItem,
                                        DBUSMENU_MENUITEM_PROP_ICON_DATA);
    }
  }

  nsresult OnComplete(imgIContainer* aImage) override {
    RefPtr<GdkPixbuf> pixbuf = ToPixbuf(aImage);
    mStyle = nullptr;
    mPresContext = nullptr;
    if (pixbuf) {
      dbusmenu_menuitem_property_set_image(
          mItem, DBUSMENU_MENUITEM_PROP_ICON_DATA, pixbuf);
    } else {
      dbusmenu_menuitem_property_remove(mItem,
                                        DBUSMENU_MENUITEM_PROP_ICON_DATA);
    }
    RefPtr<IconLoader> loader = std::move(mLoader);
    loader->Destroy();
    return NS_OK;
  }

 private:
  // Returns aImage at kDBusMenuIconSize, or a raster image which is smaller at
  // its own size, see FitIntoIconSize(). A vector image is drawn with the
  // context paint of the menu item's style, as the menus in the window draw it,
  // so that an icon which uses context-fill or context-stroke has the colors of
  // the menu item and not its fallback colors.
  already_AddRefed<GdkPixbuf> ToPixbuf(imgIContainer* aImage) {
    const nsIntSize size(kDBusMenuIconSize, kDBusMenuIconSize);
    RefPtr<nsPresContext> presContext = mPresContext.get();
    if (aImage->GetType() != imgIContainer::TYPE_VECTOR || !presContext ||
        !mStyle) {
      // GetFrameAtSize() returns the frame of a raster image at another size
      // when the image has none at the requested size.
      return FitIntoIconSize(
          nsImageToPixbuf::ImageToPixbuf(aImage, Some(size)));
    }
    RefPtr<gfx::DrawTarget> drawTarget =
        gfxPlatform::GetPlatform()->CreateOffscreenContentDrawTarget(
            size, gfx::SurfaceFormat::B8G8R8A8);
    if (!drawTarget || !drawTarget->IsValid()) {
      return nullptr;
    }
    gfxContext context(drawTarget);
    SVGImageContext svgContext;
    SVGImageContext::MaybeStoreContextPaint(svgContext, *presContext, *mStyle,
                                            aImage);
    if (aImage->Draw(
            &context, size, image::ImageRegion::Create(size),
            imgIContainer::FRAME_CURRENT, gfx::SamplingFilter::POINT,
            svgContext,
            imgIContainer::FLAG_SYNC_DECODE | imgIContainer::FLAG_ASYNC_NOTIFY,
            1.0) != image::ImgDrawResult::SUCCESS) {
      return nullptr;
    }
    RefPtr<gfx::SourceSurface> surface = drawTarget->Snapshot();
    return nsImageToPixbuf::SourceSurfaceToPixbuf(surface, size.width,
                                                  size.height);
  }

  // Returns aPixbuf scaled down to fit into kDBusMenuIconSize, with its aspect
  // ratio, or aPixbuf itself when it fits already. A smaller image keeps its
  // size, since scaling it up adds no detail, and the host scales it to the
  // size at which it shows it anyway.
  static already_AddRefed<GdkPixbuf> FitIntoIconSize(
      RefPtr<GdkPixbuf> aPixbuf) {
    if (!aPixbuf) {
      return nullptr;
    }
    const int width = gdk_pixbuf_get_width(aPixbuf);
    const int height = gdk_pixbuf_get_height(aPixbuf);
    const int largest = std::max(width, height);
    if (largest <= kDBusMenuIconSize) {
      return aPixbuf.forget();
    }
    return dont_AddRef(gdk_pixbuf_scale_simple(
        aPixbuf, std::max(1, width * kDBusMenuIconSize / largest),
        std::max(1, height * kDBusMenuIconSize / largest),
        GDK_INTERP_BILINEAR));
  }

  DbusmenuMenuitem* const mItem;
  RefPtr<IconLoader> mLoader;
  // The style and the document of the icon which is being loaded, for its
  // context paint.
  RefPtr<const ComputedStyle> mStyle;
  WeakPtr<nsPresContext> mPresContext;
  // The URL of the icon loaded last, empty for an item without an icon.
  nsCString mSpec;
};

namespace Props {

// The DBusMenuItemIcon of an item, which the item owns.
static DBusMenuItemIcon* Icon(DbusmenuMenuitem* aItem) {
  return static_cast<DBusMenuItemIcon*>(
      g_object_get_data(G_OBJECT(aItem), "moz-menu-item-icon"));
}

static void SetIcon(DbusmenuMenuitem* aItem,
                    UniquePtr<DBusMenuItemIcon> aIcon) {
  g_object_set_data_full(
      G_OBJECT(aItem), "moz-menu-item-icon", aIcon.release(),
      [](gpointer aData) { delete static_cast<DBusMenuItemIcon*>(aData); });
}

}  // namespace Props

// Gives aItem the icon of aElement, see NativeMenu::GetIcon().
static void UpdateIcon(DbusmenuMenuitem* aItem, dom::Element& aElement) {
  DBusMenuItemIcon* icon = Props::Icon(aItem);
  if (!icon) {
    auto newIcon = std::make_unique<DBusMenuItemIcon>(aItem);
    icon = newIcon.get();
    Props::SetIcon(aItem, std::move(newIcon));
  }
  icon->Update(aElement);
}

// Appends aText to aResult, doubling its underscores, which the dbusmenu
// protocol uses to mark the mnemonic of a label.
static void AppendEscapedForDBus(const nsAString& aText, nsAString& aResult) {
  for (uint32_t i = 0; i < aText.Length(); ++i) {
    char16_t c = aText.CharAt(i);
    if (c == u'_') {
      aResult.Append(u'_');
    }
    aResult.Append(c);
  }
}

// Sets aResult to the label of aElement for the dbusmenu protocol, with its
// access key marked as the mnemonic, where the menus in the window underline it
// (see MozTextLabel.formatAccessKey in toolkit/content/widgets/text.js): the
// first occurrence of the key in the label, or else the key appended in
// parentheses.
static void GetDBusLabel(const dom::Element& aElement, nsACString& aResult) {
  nsAutoString label;
  aElement.GetAttr(nsGkAtoms::label, label);
  if (label.IsEmpty()) {
    aElement.GetAttr(nsGkAtoms::aria_label, label);
  }

  nsAutoString accessKey;
  aElement.GetAttr(nsGkAtoms::accesskey, accessKey);
  nsAutoString result;
  // As in formatAccessKey(), an empty label shows no access key either.
  if (accessKey.IsEmpty() || label.IsEmpty()) {
    AppendEscapedForDBus(label, result);
    CopyUTF16toUTF8(result, aResult);
    return;
  }
  accessKey.Truncate(1);
  nsAutoString upperAccessKey(accessKey);
  ToUpperCase(upperAccessKey);

  auto* localeService = intl::LocaleService::GetInstance();
  int32_t index = kNotFound;
  if (!localeService->AlwaysAppendAccesskeys()) {
    index = label.Find(accessKey);
    if (index == kNotFound) {
      nsAutoString upperLabel(label);
      ToUpperCase(upperLabel);
      index = upperLabel.Find(upperAccessKey);
    }
  } else {
    nsAutoString appended(u"("_ns + upperAccessKey + u")"_ns);
    if (StringEndsWith(label, appended)) {
      index = int32_t(label.Length()) - 2;
    }
  }

  if (index != kNotFound) {
    AppendEscapedForDBus(Substring(label, 0, index), result);
    result.Append(u'_');
    AppendEscapedForDBus(Substring(label, index), result);
    CopyUTF16toUTF8(result, aResult);
    return;
  }

  // A colon at the end stays after the parentheses, and a space at the end
  // separates them already.
  bool endsWithColon = StringEndsWith(label, u":"_ns);
  if (endsWithColon) {
    label.Truncate(label.Length() - 1);
  }
  AppendEscapedForDBus(label, result);
  if (localeService->InsertSeparatorBeforeAccesskeys() &&
      !StringEndsWith(label, u" "_ns)) {
    result.Append(u' ');
  }
  result.Append(u"(_"_ns);
  AppendEscapedForDBus(upperAccessKey, result);
  result.Append(u')');
  if (endsWithColon) {
    result.Append(u':');
  }
  CopyUTF16toUTF8(result, aResult);
}

void MenubarModelDBus::SyncChildren(DbusmenuMenuitem* aParent,
                                    const dom::Element& aElement) {
  AutoTArray<RefPtr<DbusmenuMenuitem>, 32> children;
  for (GList* l = dbusmenu_menuitem_get_children(aParent); l; l = l->next) {
    children.AppendElement(static_cast<DbusmenuMenuitem*>(l->data));
  }

  size_t position = 0;
  auto GetOrCreate = [&](DBusItemKind aKind, const dom::Element* aChild) {
    return GetOrCreateChild(aParent, children, position++, aKind, aChild);
  };

  for (const nsIContent* child = aElement.GetFirstChild(); child;
       child = child->GetNextSibling()) {
    if (!child->IsElement() ||
        child->AsElement()->GetBoolAttr(nsGkAtoms::hidden)) {
      continue;
    }
    if (child->IsXULElement(nsGkAtoms::menuitem)) {
      const dom::Element* element = child->AsElement();
      DbusmenuMenuitem* item = GetOrCreate(DBusItemKind::MenuItem, element);
      nsAutoCString label;
      GetDBusLabel(*element, label);
      dbusmenu_menuitem_property_set(item, DBUSMENU_MENUITEM_PROP_LABEL,
                                     label.get());
      UpdateAccel(item, element);
      UpdateRadioOrCheck(item, element);
      UpdateEnabled(item, element);
      // NativeMenu::GetIcon() computes the style of the icon, which needs a
      // mutable element.
      UpdateIcon(item, const_cast<dom::Element&>(*element));
      continue;
    }
    if (child->IsXULElement(nsGkAtoms::menuseparator)) {
      GetOrCreate(DBusItemKind::Separator, child->AsElement());
      continue;
    }
    if (child->IsXULElement(nsGkAtoms::menu)) {
      if (const auto* popup = GetMenuPopupChild(*child->AsElement())) {
        DbusmenuMenuitem* submenu = GetOrCreate(DBusItemKind::Submenu, popup);
        nsAutoCString label;
        GetDBusLabel(*child->AsElement(), label);
        dbusmenu_menuitem_property_set(submenu, DBUSMENU_MENUITEM_PROP_LABEL,
                                       label.get());
        UpdateEnabled(submenu, child);
        dbusmenu_menuitem_property_set(submenu,
                                       DBUSMENU_MENUITEM_PROP_CHILD_DISPLAY,
                                       DBUSMENU_MENUITEM_CHILD_DISPLAY_SUBMENU);
        SyncChildren(submenu, *popup);
      }
    }
  }

  // Any remaining children are unused. Hide them so that they can be reused
  // later if needed.
  for (DbusmenuMenuitem* child : Span(children).From(position)) {
    Props::ForgetElements(child);
    dbusmenu_menuitem_property_set_bool(child, DBUSMENU_MENUITEM_PROP_VISIBLE,
                                        false);
  }
}

void DBusMenuBar::NameOwnerChangedCallback(GObject*, GParamSpec*,
                                           gpointer user_data) {
  static_cast<DBusMenuBar*>(user_data)->OnNameOwnerChanged();
}

void DBusMenuBar::OnNameOwnerChanged() {
  GUniquePtr<gchar> nameOwner(g_dbus_proxy_get_name_owner(mProxy));
  if (!nameOwner) {
    return;
  }

  RefPtr win = mMenuModel->Element()->OwnerDoc()->GetInnerWindow();
  if (NS_WARN_IF(!win)) {
    return;
  }
  nsIWidget* widget = nsGlobalWindowInner::Cast(win.get())->GetNearestWidget();
  if (NS_WARN_IF(!widget)) {
    return;
  }
  auto* gdkWin =
      static_cast<GdkWindow*>(widget->GetNativeData(NS_NATIVE_WINDOW));
  if (NS_WARN_IF(!gdkWin)) {
    return;
  }

  gdkWin = gdk_window_get_toplevel(gdkWin);

#  ifdef MOZ_WAYLAND
  if (auto* display = widget::WaylandDisplayGet()) {
    if (!StaticPrefs::widget_gtk_global_menu_wayland_enabled()) {
      return;
    }
    org_kde_kwin_appmenu_manager* appMenuManager = display->GetAppMenuManager();
    if (NS_WARN_IF(!appMenuManager)) {
      return;
    }

    wl_surface* surface = gdk_wayland_window_get_wl_surface(gdkWin);
    if (NS_WARN_IF(!surface)) {
      return;
    }

    GDBusConnection* connection = g_dbus_proxy_get_connection(mProxy);
    const char* myServiceName = g_dbus_connection_get_unique_name(connection);
    if (NS_WARN_IF(!myServiceName)) {
      return;
    }

    if (!mAppMenu) {
      mAppMenu = org_kde_kwin_appmenu_manager_create(appMenuManager, surface);
    }

    mMenuModel->Element()->SetBoolAttr(nsGkAtoms::native, true);
    org_kde_kwin_appmenu_set_address(mAppMenu, myServiceName,
                                     mObjectPath.get());
    return;
  }
#  endif
#  ifdef MOZ_X11
  // legacy path
  auto xid = GDK_WINDOW_XID(gdkWin);
  widget::DBusProxyCall(mProxy, "RegisterWindow",
                        g_variant_new("(uo)", xid, mObjectPath.get()),
                        G_DBUS_CALL_FLAGS_NONE)
      ->Then(
          GetCurrentSerialEventTarget(), __func__,
          [self = RefPtr{this}](RefPtr<GVariant>&& aResult) {
            self->mMenuModel->Element()->SetBoolAttr(nsGkAtoms::native, true);
          },
          [self = RefPtr{this}](GUniquePtr<GError>&& aError) {
            g_printerr("Failed to register window menubar: %s\n",
                       aError->message);
            self->mMenuModel->Element()->SetBoolAttr(nsGkAtoms::native, false);
          });
#  endif
}

static unsigned sID = 0;

DBusMenuBar::DBusMenuBar(dom::Element* aElement)
    : mObjectPath(nsPrintfCString("/com/canonical/menu/%u", sID++)),
      mMenuModel(MakeRefPtr<MenubarModelDBus>(aElement)),
      mServer(dont_AddRef(dbusmenu_server_new(mObjectPath.get()))) {
  mMenuModel->RecomputeModelIfNeeded();
  dbusmenu_server_set_root(mServer.get(), mMenuModel->Root());
}

RefPtr<DBusMenuBar> DBusMenuBar::Create(dom::Element* aElement) {
  RefPtr<DBusMenuBar> self = new DBusMenuBar(aElement);
  widget::CreateDBusProxyForBus(
      G_BUS_TYPE_SESSION,
      GDBusProxyFlags(G_DBUS_PROXY_FLAGS_DO_NOT_LOAD_PROPERTIES |
                      G_DBUS_PROXY_FLAGS_DO_NOT_CONNECT_SIGNALS |
                      G_DBUS_PROXY_FLAGS_DO_NOT_AUTO_START),
      nullptr, "com.canonical.AppMenu.Registrar",
      "/com/canonical/AppMenu/Registrar", "com.canonical.AppMenu.Registrar")
      ->Then(
          GetCurrentSerialEventTarget(), __func__,
          [self](RefPtr<GDBusProxy>&& aProxy) {
            self->mProxy = std::move(aProxy);
            g_signal_connect(self->mProxy, "notify::g-name-owner",
                             G_CALLBACK(NameOwnerChangedCallback), self.get());
            self->OnNameOwnerChanged();
          },
          [](GUniquePtr<GError>&& aError) {
            g_printerr("Failed to create DBUS proxy for menubar: %s\n",
                       aError->message);
          });
  return self;
}

DBusMenuBar::~DBusMenuBar() {
#  ifdef MOZ_WAYLAND
  MozClearPointer(mAppMenu, org_kde_kwin_appmenu_release);
#  endif
}
#endif

}  // namespace mozilla::widget
