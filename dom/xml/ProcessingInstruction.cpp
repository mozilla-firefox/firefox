/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/dom/ProcessingInstruction.h"

#include "mozilla/ErrorResult.h"
#include "mozilla/IntegerPrintfMacros.h"
#include "mozilla/StaticPrefs_dom.h"
#include "mozilla/dom/LinkStyle.h"
#include "mozilla/dom/ProcessingInstructionBinding.h"
#include "mozilla/dom/XMLStylesheetProcessingInstruction.h"
#include "nsContentUtils.h"
#include "nsDOMString.h"
#include "nsGkAtoms.h"
#include "nsHashKeys.h"
#include "nsTHashMap.h"
#include "nsUnicharUtils.h"

already_AddRefed<mozilla::dom::ProcessingInstruction>
NS_NewXMLProcessingInstruction(nsNodeInfoManager* aNodeInfoManager,
                               const nsAString& aTarget,
                               const nsAString& aData) {
  using mozilla::dom::ProcessingInstruction;
  using mozilla::dom::XMLStylesheetProcessingInstruction;

  MOZ_ASSERT(aNodeInfoManager, "Missing nodeinfo manager");

  RefPtr<nsAtom> target = NS_Atomize(aTarget);
  MOZ_ASSERT(target);

  if (target == nsGkAtoms::xml_stylesheet) {
    RefPtr<XMLStylesheetProcessingInstruction> pi = new (aNodeInfoManager)
        XMLStylesheetProcessingInstruction(aNodeInfoManager, aData);
    return pi.forget();
  }

  RefPtr<mozilla::dom::NodeInfo> ni;
  ni = aNodeInfoManager->GetNodeInfo(
      nsGkAtoms::processingInstructionTagName, nullptr, kNameSpaceID_None,
      nsINode::PROCESSING_INSTRUCTION_NODE, target);

  RefPtr<ProcessingInstruction> instance =
      new (aNodeInfoManager) ProcessingInstruction(ni.forget(), aData);

  return instance.forget();
}

namespace mozilla::dom {

NS_IMPL_ISUPPORTS_CYCLE_COLLECTION_INHERITED_0(ProcessingInstruction,
                                               CharacterData)

NS_IMPL_CYCLE_COLLECTION_CLASS(ProcessingInstruction)

NS_IMPL_CYCLE_COLLECTION_TRAVERSE_BEGIN_INHERITED(ProcessingInstruction,
                                                  CharacterData)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mPatchMarkerRoot)
NS_IMPL_CYCLE_COLLECTION_TRAVERSE_END

NS_IMPL_CYCLE_COLLECTION_UNLINK_BEGIN_INHERITED(ProcessingInstruction,
                                                CharacterData)
  tmp->UnregisterPatchMarker();
NS_IMPL_CYCLE_COLLECTION_UNLINK_END

ProcessingInstruction::ProcessingInstruction(
    already_AddRefed<mozilla::dom::NodeInfo> aNodeInfo, const nsAString& aData)
    : CharacterData(std::move(aNodeInfo)) {
  MOZ_ASSERT(mNodeInfo->NodeType() == nsINode::PROCESSING_INSTRUCTION_NODE,
             "Bad NodeType in aNodeInfo");

  SetTextInternal(0, mBuffer.GetLength(), aData.BeginReading(), aData.Length(),
                  false);  // Don't notify (bug 420429).
}

ProcessingInstruction::~ProcessingInstruction() {
  MOZ_ASSERT(!mPatchMarkerRoot, "Should have unregistered in UnbindFromTree");
}

// Maps a marker name to the <?start?> and <?marker?> PIs bound in a subtree,
// in no particular order. Owned by the subtree root as a patchMarkerMap
// property; entries are added and removed strictly by bind, unbind and data
// mutation, so the raw pointers never dangle.
using PatchMarkerMap =
    nsTHashMap<nsRefPtrHashKey<nsAtom>, nsTArray<ProcessingInstruction*>>;

static void DeletePatchMarkerMap(void* aObject, nsAtom* aPropertyName,
                                 void* aPropertyValue, void* aData) {
  delete static_cast<PatchMarkerMap*>(aPropertyValue);
}

static PatchMarkerMap* GetPatchMarkerMap(nsINode* aRoot) {
  return static_cast<PatchMarkerMap*>(
      aRoot->GetProperty(nsGkAtoms::patchMarkerMap));
}

void ProcessingInstruction::UpdatePatchMarkerRegistration() {
  UnregisterPatchMarker();
  if (!StaticPrefs::dom_template_for_enabled()) {
    return;
  }
  if (!GetParentNode()) {
    return;
  }
  nsAtom* target = NodeInfo()->GetExtraName();
  if (target != nsGkAtoms::start && target != nsGkAtoms::marker) {
    return;
  }
  const ProcessingInstructionAttribute* name = FindAttribute(nsGkAtoms::name);
  if (!name) {
    return;
  }
  nsINode* root = SubtreeRoot();
  PatchMarkerMap* map = GetPatchMarkerMap(root);
  if (!map) {
    map = new PatchMarkerMap();
    root->SetProperty(nsGkAtoms::patchMarkerMap, map, DeletePatchMarkerMap,
                      /* aTransfer = */ true);
  }
  RefPtr<nsAtom> nameAtom = NS_Atomize(name->mValue);
  map->LookupOrInsert(nameAtom).AppendElement(this);
  mPatchMarkerRoot = root;
  mPatchMarkerName = std::move(nameAtom);
}

void ProcessingInstruction::UnregisterPatchMarker() {
  if (!mPatchMarkerRoot) {
    return;
  }
  if (PatchMarkerMap* map = GetPatchMarkerMap(mPatchMarkerRoot)) {
    if (auto entry = map->Lookup(mPatchMarkerName)) {
      entry.Data().RemoveElement(this);
      if (entry.Data().IsEmpty()) {
        entry.Remove();
      }
    }
  }
  mPatchMarkerRoot = nullptr;
  mPatchMarkerName = nullptr;
}

/* static */
bool ProcessingInstruction::SubtreeHasPatchMarkers(nsINode* aNode) {
  if (!StaticPrefs::dom_template_for_enabled()) {
    return false;
  }
  PatchMarkerMap* map = GetPatchMarkerMap(aNode->SubtreeRoot());
  return map && !map->IsEmpty();
}

/* static */
ProcessingInstruction* ProcessingInstruction::FindPatchMarker(nsINode* aScope,
                                                              nsAtom* aName) {
  PatchMarkerMap* map = GetPatchMarkerMap(aScope->SubtreeRoot());
  if (!map) {
    return nullptr;
  }
  auto entry = map->Lookup(aName);
  if (!entry) {
    return nullptr;
  }
  ProcessingInstruction* first = nullptr;
  for (ProcessingInstruction* pi : entry.Data()) {
    if (pi != aScope && pi->IsInclusiveDescendantOf(aScope) &&
        (!first || nsContentUtils::PositionIsBefore(pi, first))) {
      first = pi;
    }
  }
  return first;
}

nsresult ProcessingInstruction::BindToTree(BindContext& aContext,
                                           nsINode& aParent) {
  nsresult rv = CharacterData::BindToTree(aContext, aParent);
  NS_ENSURE_SUCCESS(rv, rv);
  UpdatePatchMarkerRegistration();
  return NS_OK;
}

void ProcessingInstruction::UnbindFromTree(UnbindContext& aContext) {
  UnregisterPatchMarker();
  CharacterData::UnbindFromTree(aContext);
}

nsresult ProcessingInstruction::SetTextInternal(
    uint32_t aOffset, uint32_t aCount, const char16_t* aBuffer,
    uint32_t aLength, bool aNotify,
    MutationEffectOnScript aMutationEffectOnScript,
    CharacterDataChangeInfo::Details* aDetails,
    bool aPiAttributesAlreadyUpdated) {
  nsresult rv = CharacterData::SetTextInternal(
      aOffset, aCount, aBuffer, aLength, aNotify, aMutationEffectOnScript,
      aDetails, aPiAttributesAlreadyUpdated);
  if (NS_FAILED(rv)) {
    // The buffer may have been partially mutated, or the caller may have
    // mutated the map for a data change that didn't happen; re-parse.
    UpdateAttributesFromData();
  }
  UpdatePatchMarkerRegistration();
  return rv;
}

nsTArray<ProcessingInstructionAttribute>& ProcessingInstruction::Attributes() {
  if (!mAttributes) {
    mAttributes = std::make_unique<nsTArray<ProcessingInstructionAttribute>>();
    nsAutoString data;
    GetData(data);
    nsContentUtils::ParseProcessingInstructionAttributes(data, *mAttributes);
  }
  return *mAttributes;
}

const ProcessingInstructionAttribute* ProcessingInstruction::FindAttribute(
    nsAtom* aName) {
  for (const auto& attr : Attributes()) {
    if (attr.mName == aName) {
      return &attr;
    }
  }
  return nullptr;
}

// https://dom.spec.whatwg.org/#update-data-from-attributes
void ProcessingInstruction::UpdateDataFromAttributes() {
  nsAutoString data;
  for (const auto& attr : Attributes()) {
    if (!data.IsEmpty()) {
      data.Append(' ');
    }
    data.Append(nsDependentAtomString(attr.mName));
    data.AppendLiteral(u"=\"");
    nsAutoString value(attr.mValue);
    value.ReplaceSubstring(u"&", u"&amp;");
    value.ReplaceSubstring(u"<", u"&lt;");
    value.ReplaceSubstring(u">", u"&gt;");
    value.ReplaceSubstring(u"\"", u"&quot;");
    data.Append(value);
    data.Append('"');
  }
  SetTextInternal(0, mBuffer.GetLength(), data.BeginReading(), data.Length(),
                  true, MutationEffectOnScript::DropTrustWorthiness, nullptr,
                  /* aPiAttributesAlreadyUpdated = */ true);
}

bool ProcessingInstruction::HasAttributes() { return !Attributes().IsEmpty(); }

void ProcessingInstruction::GetAttributeNames(nsTArray<nsString>& aNames) {
  for (const auto& attr : Attributes()) {
    attr.mName->ToString(*aNames.AppendElement());
  }
}

void ProcessingInstruction::GetAttribute(const nsAString& aName,
                                         nsAString& aValue) {
  RefPtr<nsAtom> name = NS_Atomize(aName);
  if (const auto* attr = FindAttribute(name)) {
    aValue = attr->mValue;
    return;
  }
  SetDOMStringToNull(aValue);
}

void ProcessingInstruction::SetAttribute(const nsAString& aName,
                                         const nsAString& aValue,
                                         ErrorResult& aRv) {
  if (!nsContentUtils::IsValidXMLName(aName)) {
    aRv.ThrowInvalidCharacterError("Invalid attribute name");
    return;
  }
  if (!nsContentUtils::IsValidXMLCharData(aValue)) {
    aRv.ThrowInvalidCharacterError("Invalid attribute value");
    return;
  }
  RefPtr<nsAtom> name = NS_Atomize(aName);
  nsTArray<ProcessingInstructionAttribute>& attributes = Attributes();
  for (auto& attr : attributes) {
    if (attr.mName == name) {
      attr.mValue = aValue;
      UpdateDataFromAttributes();
      return;
    }
  }
  attributes.AppendElement(
      ProcessingInstructionAttribute{std::move(name), nsString(aValue)});
  UpdateDataFromAttributes();
}

void ProcessingInstruction::RemoveAttribute(const nsAString& aName) {
  RefPtr<nsAtom> name = NS_Atomize(aName);
  nsTArray<ProcessingInstructionAttribute>& attributes = Attributes();
  for (size_t i = 0; i < attributes.Length(); ++i) {
    if (attributes[i].mName == name) {
      attributes.RemoveElementAt(i);
      UpdateDataFromAttributes();
      return;
    }
  }
}

bool ProcessingInstruction::ToggleAttribute(const nsAString& aName,
                                            const Optional<bool>& aForce,
                                            ErrorResult& aRv) {
  if (!nsContentUtils::IsValidXMLName(aName)) {
    aRv.ThrowInvalidCharacterError("Invalid attribute name");
    return false;
  }
  RefPtr<nsAtom> name = NS_Atomize(aName);
  nsTArray<ProcessingInstructionAttribute>& attributes = Attributes();
  for (size_t i = 0; i < attributes.Length(); ++i) {
    if (attributes[i].mName == name) {
      if (!aForce.WasPassed() || !aForce.Value()) {
        attributes.RemoveElementAt(i);
        UpdateDataFromAttributes();
        return false;
      }
      return true;
    }
  }
  if (!aForce.WasPassed() || aForce.Value()) {
    attributes.AppendElement(
        ProcessingInstructionAttribute{std::move(name), nsString()});
    UpdateDataFromAttributes();
    return true;
  }
  return false;
}

bool ProcessingInstruction::HasAttribute(const nsAString& aName) {
  RefPtr<nsAtom> name = NS_Atomize(aName);
  return !!FindAttribute(name);
}

StyleSheet* ProcessingInstruction::GetSheetForBindings() const {
  if (const auto* linkStyle = LinkStyle::FromNode(*this)) {
    return linkStyle->GetSheetForBindings();
  }
  return nullptr;
}

JSObject* ProcessingInstruction::WrapNode(JSContext* aCx,
                                          JS::Handle<JSObject*> aGivenProto) {
  return ProcessingInstruction_Binding::Wrap(aCx, this, aGivenProto);
}

bool ProcessingInstruction::GetAttrValue(nsAtom* aName, nsAString& aValue) {
  nsAutoString data;

  GetData(data);
  return nsContentUtils::GetPseudoAttributeValue(data, aName, aValue);
}

already_AddRefed<CharacterData> ProcessingInstruction::CloneDataNode(
    mozilla::dom::NodeInfo* aNodeInfo, bool aCloneText) const {
  nsAutoString data;
  GetData(data);
  RefPtr<mozilla::dom::NodeInfo> ni = aNodeInfo;
  auto* nim = ni->NodeInfoManager();
  return do_AddRef(new (nim) ProcessingInstruction(ni.forget(), data));
}

#ifdef MOZ_DOM_LIST
void ProcessingInstruction::List(FILE* out, int32_t aIndent) const {
  int32_t index;
  for (index = aIndent; --index >= 0;) fputs("  ", out);

  fprintf(out, "Processing instruction refcount=%" PRIuPTR "<", mRefCnt.get());

  nsAutoString tmp;
  ToCString(tmp, 0, mBuffer.GetLength());
  tmp.Insert(nsDependentAtomString(NodeInfo()->GetExtraName()).get(), 0);
  fputs(NS_LossyConvertUTF16toASCII(tmp).get(), out);

  fputs(">\n", out);
}

void ProcessingInstruction::DumpContent(FILE* out, int32_t aIndent,
                                        bool aDumpAll) const {}
#endif

}  // namespace mozilla::dom
