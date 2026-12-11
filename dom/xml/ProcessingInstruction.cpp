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
  nsAutoString data;
  GetData(data);
  nsAutoString name;
  if (!nsContentUtils::GetProcessingInstructionAttribute(data, nsGkAtoms::name,
                                                         name)) {
    return;
  }
  nsINode* root = SubtreeRoot();
  PatchMarkerMap* map = GetPatchMarkerMap(root);
  if (!map) {
    map = new PatchMarkerMap();
    root->SetProperty(nsGkAtoms::patchMarkerMap, map, DeletePatchMarkerMap,
                      /* aTransfer = */ true);
  }
  RefPtr<nsAtom> nameAtom = NS_Atomize(name);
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
    CharacterDataChangeInfo::Details* aDetails) {
  nsresult rv =
      CharacterData::SetTextInternal(aOffset, aCount, aBuffer, aLength, aNotify,
                                     aMutationEffectOnScript, aDetails);
  if (NS_SUCCEEDED(rv)) {
    UpdatePatchMarkerRegistration();
  }
  return rv;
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
