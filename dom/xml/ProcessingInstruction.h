/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_dom_ProcessingInstruction_h
#define mozilla_dom_ProcessingInstruction_h

#include "mozilla/UniquePtr.h"
#include "mozilla/dom/BindingDeclarations.h"
#include "mozilla/dom/CharacterData.h"
#include "nsAString.h"

class nsAtom;
class nsIPrincipal;
class nsIURI;

namespace mozilla {

class StyleSheet;

namespace dom {

// An entry of a ProcessingInstruction's attribute map
// (https://dom.spec.whatwg.org/#concept-pi-attribute-map).
struct ProcessingInstructionAttribute {
  RefPtr<nsAtom> mName;
  nsString mValue;
};

class ProcessingInstruction : public CharacterData {
 public:
  ProcessingInstruction(already_AddRefed<mozilla::dom::NodeInfo> aNodeInfo,
                        const nsAString& aData);

  NS_DECL_ISUPPORTS_INHERITED
  NS_DECL_CYCLE_COLLECTION_CLASS_INHERITED(ProcessingInstruction, CharacterData)

  virtual already_AddRefed<CharacterData> CloneDataNode(
      dom::NodeInfo* aNodeInfo, bool aCloneText) const override;

#ifdef MOZ_DOM_LIST
  virtual void List(FILE* out, int32_t aIndent) const override;
  virtual void DumpContent(FILE* out, int32_t aIndent,
                           bool aDumpAll) const override;
#endif

  nsresult BindToTree(BindContext&, nsINode& aParent) override;
  void UnbindFromTree(UnbindContext&) override;

  /**
   * Returns the first <?start?> or <?marker?> processing instruction in tree
   * order among the descendants of aScope whose name pseudo-attribute is
   * aName, using the per-subtree-root marker index.
   */
  static ProcessingInstruction* FindPatchMarker(nsINode* aScope, nsAtom* aName);

  /**
   * Whether any <?start?> or <?marker?> patch marker is registered in
   * aNode's subtree.
   */
  static bool SubtreeHasPatchMarkers(nsINode* aNode);

  // WebIDL API
  void GetTarget(nsAString& aTarget) { aTarget = NodeName(); }
  bool HasAttributes();
  void GetAttributeNames(nsTArray<nsString>& aNames);
  void GetAttribute(const nsAString& aName, nsAString& aValue);
  void SetAttribute(const nsAString& aName, const nsAString& aValue,
                    ErrorResult& aRv);
  void RemoveAttribute(const nsAString& aName);
  bool ToggleAttribute(const nsAString& aName, const Optional<bool>& aForce,
                       ErrorResult& aRv);
  bool HasAttribute(const nsAString& aName);
  // This is the WebIDL API for LinkStyle, even though only
  // XMLStylesheetProcessingInstruction actually implements LinkStyle.
  StyleSheet* GetSheetForBindings() const;

  NS_IMPL_FROMNODE_HELPER(ProcessingInstruction, IsProcessingInstruction())

  // https://dom.spec.whatwg.org/#update-attributes-from-data, done lazily:
  // the attribute map is re-parsed from data on next access.
  void UpdateAttributesFromData() { mAttributes = nullptr; }

 protected:
  virtual ~ProcessingInstruction();

  /**
   * This will parse the content of the PI, to extract the value of the pseudo
   * attribute with the name specified in aName. See
   * http://www.w3.org/TR/xml-stylesheet/#NT-StyleSheetPI for the specification
   * which is used to parse the content of the PI.
   *
   * @param aName the name of the attribute to get the value for
   * @param aValue [out] the value for the attribute with name specified in
   *                     aAttribute. Empty if the attribute isn't present.
   */
  bool GetAttrValue(nsAtom* aName, nsAString& aValue);

  nsresult SetTextInternal(uint32_t aOffset, uint32_t aCount,
                           const char16_t* aBuffer, uint32_t aLength,
                           bool aNotify,
                           MutationEffectOnScript aMutationEffectOnScript =
                               MutationEffectOnScript::DropTrustWorthiness,
                           CharacterDataChangeInfo::Details* aDetails = nullptr,
                           bool aPiAttributesAlreadyUpdated = false) override;

  JSObject* WrapNode(JSContext*, JS::Handle<JSObject*> aGivenProto) override;

 private:
  // The attribute map, parsed from data on first use; null until then.
  // Dropped by UpdateAttributesFromData whenever data changes.
  nsTArray<ProcessingInstructionAttribute>& Attributes();
  const ProcessingInstructionAttribute* FindAttribute(nsAtom* aName);

  // https://dom.spec.whatwg.org/#update-data-from-attributes
  void UpdateDataFromAttributes();

  void UpdatePatchMarkerRegistration();
  void UnregisterPatchMarker();

  UniquePtr<nsTArray<ProcessingInstructionAttribute>> mAttributes;

  // Non-null while this PI is indexed as a patch marker, under the key
  // mPatchMarkerName, in the map owned by this subtree root.
  RefPtr<nsINode> mPatchMarkerRoot;
  RefPtr<nsAtom> mPatchMarkerName;
};

}  // namespace dom
}  // namespace mozilla

/**
 * aNodeInfoManager must not be null.
 */
already_AddRefed<mozilla::dom::ProcessingInstruction>
NS_NewXMLProcessingInstruction(nsNodeInfoManager* aNodeInfoManager,
                               const nsAString& aTarget,
                               const nsAString& aData);

#endif  // mozilla_dom_ProcessingInstruction_h
