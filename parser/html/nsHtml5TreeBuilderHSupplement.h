/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#define NS_HTML5_TREE_BUILDER_HANDLE_ARRAY_LENGTH 512
private:
using Encoding = mozilla::Encoding;
template <typename T>
using NotNull = mozilla::NotNull<T>;

nsHtml5OplessBuilder* mBuilder;

// The spec's "parser sanitizer configuration" and the bookkeeping the
// insertion hooks need for it. Null unless sanitizing while parsing, which
// only ever happens with a non-null mBuilder. Defined in
// nsHtml5TreeBuilderCppSupplement.h.
class SanitizerState;
mozilla::UniquePtr<SanitizerState> mSanitizerState;

// The input that accumulateCharacters() may refer to instead of copying it to
// charBuffer. Empty unless the op-less builder tokenizes a string.
class BorrowableText {
 public:
  void Start(char16_t* aStart, char16_t* aEnd) {
    MOZ_ASSERT(!mBorrowed);
    mStart = aStart;
    mEnd = aEnd;
  }

  void Stop() { *this = BorrowableText(); }

  // Refers to the run at aSrc if it lies within the input.
  bool TryBorrow(const char16_t* aSrc, int32_t aLength) {
    std::less<const char16_t*> less;
    if (less(aSrc, mStart) || less(mEnd, aSrc + aLength)) {
      return false;
    }
    MOZ_ASSERT(!mBorrowed);
    mBorrowed = mStart + (aSrc - mStart);
    return true;
  }

  // Whether the pending text is the charBufferLen code units at the borrowed
  // run instead of in charBuffer.
  bool IsBorrowed() const { return mBorrowed; }

  // Returns the borrowed run, if any, and forgets it.
  char16_t* Take() { return std::exchange(mBorrowed, nullptr); }

 private:
  char16_t* mStart = nullptr;
  char16_t* mEnd = nullptr;
  char16_t* mBorrowed = nullptr;
};
BorrowableText mBorrowableText;

// !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
// If mBuilder is not null, the tree op machinery is not in use and
// the fields below aren't in use, either.
// !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
nsHtml5Highlighter* mViewSource;
mozilla::ImportScanner mImportScanner;
nsTArray<nsHtml5TreeOperation> mOpQueue;
nsTArray<nsHtml5SpeculativeLoad> mSpeculativeLoadQueue;
nsAHtml5TreeOpSink* mOpSink;
mozilla::UniquePtr<nsIContent*[]> mHandles;
int32_t mHandlesUsed;
nsTArray<mozilla::UniquePtr<nsIContent*[]>> mOldHandles;
nsHtml5TreeOpStage* mSpeculativeLoadStage;
nsresult mBroken;
// Controls whether the current HTML script goes through the more complex
// path that accommodates the possibility of the script becoming a
// parser-blocking script and the possibility of the script inserting
// content into this parse using document.write (as it is observable from
// the Web).
//
// Notably, in some cases scripts that do NOT NEED the more complex path
// BREAK the parse if they incorrectly go onto the complex path as their
// other handling doesn't necessarily take care of the responsibilities
// associated with the more complex path. See comments in
// `nsHtml5TreeBuilder::createElement` in the CppSupplement for details.
bool mCurrentHtmlScriptCannotDocumentWriteOrBlock;
bool mPreventScriptExecution;
/**
 * Whether to actually generate speculative load operations that actually
 * represent speculative loads as opposed to other operations traveling
 * in the same queue. True for normal loads and false for XHR, plain text,
 * and View Source. Needed, because we can't just null-check
 * mSpeculativeLoadStage, since it is used for transferring encoding
 * information even in the XHR/plain text/View Source cases.
 */
bool mGenerateSpeculativeLoads;

bool mHasSeenImportMap;

/**
 * A temporary ptr to the CustomElementRegistry for scoped registries.
 * We hold this RefPtr during parsing, which avoids having to pass further
 * into the parser internals. Whenever SetFragmentContext is called, we
 * want to set this, then clear it out once finished.
 */
mozilla::Maybe<RefPtr<mozilla::dom::CustomElementRegistry>>
    mCustomElementRegistry;

#ifdef DEBUG
bool mActive;
#endif

// DocumentModeHandler
/**
 * Tree builder uses this to report quirkiness of the document
 */
void documentMode(nsHtml5DocumentMode m);

nsIContentHandle* getDocumentFragmentForTemplate(nsIContentHandle* aTemplate);
void setDocumentFragmentForTemplate(nsIContentHandle* aTemplate,
                                    nsIContentHandle* aFragment);

nsIContentHandle* getShadowRootFromHost(
    nsIContentHandle* aHost, nsIContentHandle* aTemplateNode,
    nsHtml5String aShadowRootMode, bool aShadowRootIsClonable,
    bool aShadowRootIsSerializable, bool aShadowRootDelegatesFocus,
    bool aShadowRootCustomElementRegistry,
    nsHtml5String aShadowRootSlotAssignment,
    nsHtml5String aShadowRootReferenceTarget);

nsIContentHandle* getFormPointerForContext(nsIContentHandle* aContext);

/**
 * Using nsIContent** instead of nsIContent* is the parser deals with DOM
 * nodes in a way that works off the main thread. Non-main-thread code
 * can't refcount or otherwise touch nsIContent objects in any way.
 * Yet, the off-the-main-thread code needs to have a way to hold onto a
 * particular node and repeatedly operate on the same node.
 *
 * The way this works is that the off-the-main-thread code has an
 * nsIContent** for each DOM node and a given nsIContent** is only ever
 * actually dereferenced into an actual nsIContent* on the main thread.
 * When the off-the-main-thread code requests a new node, it gets an
 * nsIContent** immediately and a tree op is enqueued for later allocating
 * an actual nsIContent object and writing a pointer to it into the memory
 * location pointed to by the nsIContent**.
 *
 * Since tree ops are in a queue, the node creating tree op will always
 * run before tree ops that try to further operate on the node that the
 * nsIContent** is a handle to.
 *
 * On-the-main-thread parts of the parser use nsIContent* instead of
 * nsIContent**. Since both cases share the same parser core, the parser
 * core casts both to nsIContentHandle*.
 */
nsIContentHandle* AllocateContentHandle();

// The tree op queue half of createElement()
MOZ_NEVER_INLINE nsIContentHandle* createElementWithoutBuilder(
    int32_t aNamespace, nsAtom* aName, nsHtml5HtmlAttributes* aAttributes,
    nsIContentHandle* aIntendedParent, nsHtml5ContentCreatorFunction aCreator);

// Copies the borrowed pending text to charBuffer.
MOZ_NEVER_INLINE void CopyBorrowedText();

// Appends to charBuffer, copying any borrowed pending text there first.
void AppendToCharBuffer(const char16_t* aSrc, int32_t aLength);

// In table modes, flushCharacters() reads charBuffer, so never borrow.
void accumulateCharactersForced(const char16_t* aBuf, int32_t aStart,
                                int32_t aLength);

void MarkAsBrokenAndRequestSuspensionWithBuilder(nsresult aRv) {
  mBuilder->MarkAsBroken(aRv);
  requestSuspension();
}

void MarkAsBrokenAndRequestSuspensionWithoutBuilder(nsresult aRv) {
  MarkAsBroken(aRv);
  requestSuspension();
}

void MarkAsBrokenFromPortability(nsresult aRv);

public:
explicit nsHtml5TreeBuilder(nsHtml5OplessBuilder* aBuilder);

nsHtml5TreeBuilder(nsAHtml5TreeOpSink* aOpSink, nsHtml5TreeOpStage* aStage,
                   bool aGenerateSpeculativeLoads);

~nsHtml5TreeBuilder();

bool WantsLineAndColumn() {
  // Perhaps just checking mBuilder would be sufficient.
  // For createContextualFragment, we have non-null mBuilder and
  // false for mPreventScriptExecution. However, do the line and
  // column that get attached to script elements make any sense
  // anyway in that case?
  return !(mBuilder && mPreventScriptExecution);
}

void StartPlainTextViewSource(const nsAutoString& aTitle);

void StartPlainText();

void StartPlainTextBody();

bool HasScriptThatMayDocumentWriteOrBlock();

void SetOpSink(nsAHtml5TreeOpSink* aOpSink) { mOpSink = aOpSink; }

void ClearOps() { mOpQueue.Clear(); }

/**
 * Flushes tree ops.
 * @return Ok(true) if there were ops to flush, Ok(false)
 *         if there were no ops to flush and Err() on OOM.
 */
mozilla::Result<bool, nsresult> Flush(bool aDiscretionary = false);

void FlushLoads();

/**
 * Sets the document charset via the speculation queue.
 *
 * @param aCommitEncodingSpeculation true iff the main thread should
 *                           treat the first speculation as an
 *                           encoding speculation.
 */
void SetDocumentCharset(NotNull<const Encoding*> aEncoding,
                        nsCharsetSource aCharsetSource,
                        bool aCommitEncodingSpeculation);

/**
 * Updates the charset source via the op queue.
 */
void UpdateCharsetSource(nsCharsetSource aCharsetSource);

void StreamEnded();

void NeedsCharsetSwitchTo(NotNull<const Encoding*> aEncoding, int32_t aSource,
                          int32_t aLineNumber);

void MaybeComplainAboutCharset(const char* aMsgId, bool aError,
                               int32_t aLineNumber);

void TryToEnableEncodingMenu();

void AddSnapshotToScript(nsAHtml5TreeBuilderState* aSnapshot, int32_t aLine);

void DropHandles();

void SetPreventScriptExecution(bool aPrevent) {
  mPreventScriptExecution = aPrevent;
}

void SetCustomElementRegistry(
    mozilla::Maybe<RefPtr<mozilla::dom::CustomElementRegistry>> aRegistry) {
  mCustomElementRegistry = std::move(aRegistry);
}

/**
 * Sets the spec's "parser sanitizer configuration" (null not to sanitize
 * while parsing) and "remove javascript navigation URLs" for the next parse.
 * The tree builder holds aSanitizer until the parse ends.
 */
void SetSanitizer(mozilla::dom::Sanitizer* aSanitizer, bool aSafe);

/**
 * Whether the sanitizer replaced an adoption agency algorithm clone with its
 * children, in which case the clone is not in the tree and the algorithm
 * leaves lastNode where it is. sanitizerRedirectPending() then decides where
 * the clone's content goes.
 */
bool sanitizerRedirectsClone(nsIContentHandle* aClone) {
  return MOZ_UNLIKELY(mSanitizerState) &&
         SanitizerRedirectsCloneImpl(static_cast<nsIContent*>(aClone));
}

/**
 * Queues a furthest block that the sanitizer replaced with its children for
 * sanitizerRedirectPending(), which re-points its content at wherever the
 * adoption agency algorithm moves the content the block already has.
 */
void sanitizerDeferRedirect(nsIContentHandle* aFurthestBlock) {
  if (MOZ_UNLIKELY(mSanitizerState)) {
    SanitizerDeferRedirectImpl(static_cast<nsIContent*>(aFurthestBlock));
  }
}

/**
 * Re-points the content of every queued element at aParent, where the
 * adoption agency algorithm inserts lastNode. The two overloads take the two
 * shapes of insertion target the algorithm has at that point: a plain parent,
 * and a foster parenting location.
 */
void sanitizerRedirectPending(nsIContentHandle* aParent) {
  if (MOZ_UNLIKELY(mSanitizerState)) {
    SanitizerRedirectPendingImpl(static_cast<nsIContent*>(aParent));
  }
}

void sanitizerRedirectPendingToFosterParent(nsIContentHandle* aTable,
                                            nsIContentHandle* aStackParent) {
  if (MOZ_UNLIKELY(mSanitizerState)) {
    SanitizerRedirectPendingToFosterParentImpl(
        static_cast<nsIContent*>(aTable),
        static_cast<nsIContent*>(aStackParent));
  }
}

/**
 * Re-points the content of the run of elements the sanitizer replaced with
 * their children immediately below the adoption agency algorithm's new
 * formatting clone, at stack position aClonePos, into the clone. The clone
 * now sits between them and the furthest block whose content they followed.
 */
void sanitizerRedirectBelowFormattingClone(int32_t aClonePos) {
  if (MOZ_UNLIKELY(mSanitizerState)) {
    SanitizerRedirectBelowFormattingCloneImpl(aClonePos);
  }
}

/**
 * Sanitizes a template start tag token before the declarative shadow DOM
 * steps read its attributes, and reports whether the sanitizer drops the
 * template element the token creates. The spec sanitizes the template element
 * before it applies declarative shadow DOM, so that a configuration that
 * removes shadowrootmode (or the template itself) suppresses the shadow root.
 */
bool sanitizerDropsTemplateToken(nsHtml5HtmlAttributes* aAttributes) {
  return MOZ_UNLIKELY(mSanitizerState) &&
         SanitizerDropsTemplateTokenImpl(aAttributes);
}

// The sanitizing-while-parsing side of the insertion hooks. Kept out of line
// so that a parse without a sanitizer pays only the mSanitizerState null
// check, which is what the hooks above and below guard these with.
MOZ_NEVER_INLINE bool SanitizerRedirectsCloneImpl(nsIContent* aClone);
MOZ_NEVER_INLINE void SanitizerDeferRedirectImpl(nsIContent* aFurthestBlock);
MOZ_NEVER_INLINE void SanitizerRedirectPendingImpl(nsIContent* aParent);
MOZ_NEVER_INLINE void SanitizerRedirectPendingToFosterParentImpl(
    nsIContent* aTable, nsIContent* aStackParent);
MOZ_NEVER_INLINE void SanitizerRedirectBelowFormattingCloneImpl(
    int32_t aClonePos);
MOZ_NEVER_INLINE bool SanitizerDropsTemplateTokenImpl(
    nsHtml5HtmlAttributes* aAttributes);
MOZ_NEVER_INLINE void SanitizedAppendElement(nsIContent* aChild,
                                             nsIContent* aParent);
MOZ_NEVER_INLINE void SanitizedAppendCharacters(nsIContent* aParent,
                                                char16_t* aBuffer,
                                                int32_t aLength);
MOZ_NEVER_INLINE void SanitizedAppendComment(nsIContent* aParent,
                                             char16_t* aBuffer,
                                             int32_t aLength);
MOZ_NEVER_INLINE void SanitizedFosterParentCharacters(char16_t* aBuffer,
                                                      int32_t aLength,
                                                      nsIContent* aTable,
                                                      nsIContent* aStackParent);
MOZ_NEVER_INLINE void SanitizedFosterParentChild(nsIContent* aChild,
                                                 nsIContent* aTable,
                                                 nsIContent* aStackParent);

bool HasBuilder() { return mBuilder; }

/**
 * Lets the tree builder refer to text that lies within [aStart, aEnd) until
 * it creates the text node, instead of copying it. The memory must stay
 * alive and unchanged until StopBorrowingText().
 */
void StartBorrowingText(char16_t* aStart, char16_t* aEnd) {
  MOZ_ASSERT(mBuilder);
  mBorrowableText.Start(aStart, aEnd);
}

void StopBorrowingText() { mBorrowableText.Stop(); }

// Whether the parse still has the spec's "parser sanitizer configuration",
// which the parse end drops.
bool HasSanitizer() { return !!mSanitizerState; }

/**
 * Makes sure the buffers are large enough to be able to tokenize aLength
 * UTF-16 code units before having to make the buffers larger.
 *
 * @param aLength the number of UTF-16 code units to be tokenized before the
 *                next call to this method.
 * @return true if successful; false if out of memory
 */
bool EnsureBufferSpace(int32_t aLength);

void EnableViewSource(nsHtml5Highlighter* aHighlighter);

void errDeepTree();

void errStrayStartTag(nsAtom* aName);

void errStrayEndTag(nsAtom* aName);

void errUnclosedElements(int32_t aIndex, nsAtom* aName);

void errUnclosedElementsImplied(int32_t aIndex, nsAtom* aName);

void errUnclosedElementsCell(int32_t aIndex);

void errStrayDoctype();

void errAlmostStandardsDoctype();

void errQuirkyDoctype();

void errNonSpaceInTrailer();

void errNonSpaceAfterFrameset();

void errNonSpaceInFrameset();

void errNonSpaceAfterBody();

void errNonSpaceInColgroupInFragment();

void errNonSpaceInNoscriptInHead();

void errFooBetweenHeadAndBody(nsAtom* aName);

void errStartTagWithoutDoctype();

void errNoSelectInTableScope();

void errStartSelectWhereEndSelectExpected();

void errStartTagWithSelectOpen(nsAtom* aName);

void errBadStartTagInNoscriptInHead(nsAtom* aName);

void errImage();

void errIsindex();

void errFooSeenWhenFooOpen(nsAtom* aName);

void errHeadingWhenHeadingOpen();

void errFramesetStart();

void errNoCellToClose();

void errStartTagInTable(nsAtom* aName);

void errFormWhenFormOpen();

void errTableSeenWhileTableOpen();

void errStartTagInTableBody(nsAtom* aName);

void errEndTagSeenWithoutDoctype();

void errEndTagAfterBody();

void errEndTagSeenWithSelectOpen(nsAtom* aName);

void errGarbageInColgroup();

void errEndTagBr();

void errNoElementToCloseButEndTagSeen(nsAtom* aName);

void errHtmlStartTagInForeignContext(nsAtom* aName);

void errNoTableRowToClose();

void errNonSpaceInTable();

void errUnclosedChildrenInRuby();

void errStartTagSeenWithoutRuby(nsAtom* aName);

void errSelfClosing();

void errNoCheckUnclosedElementsOnStack();

void errEndTagDidNotMatchCurrentOpenElement(nsAtom* aName, nsAtom* aOther);

void errEndTagViolatesNestingRules(nsAtom* aName);

void errEndWithUnclosedElements(nsAtom* aName);

void errListUnclosedStartTags(int32_t aIgnored);

void MarkAsBroken(nsresult aRv);

/**
 * Checks if this parser is broken. Returns a non-NS_OK (i.e. non-0)
 * value if broken.
 */
nsresult IsBroken() { return mBroken; }

/**
 * True iff characters() would only append to charBuffer, possibly after
 * dropping a leading line feed and reconstructing the active formatting
 * elements.
 */
bool AllowsCharacterWriteThrough() {
  switch (mode) {
    case IN_BODY:
    case IN_CELL:
    case IN_CAPTION:
    case TEXT:
    case IN_TABLE:
    case IN_TABLE_BODY:
    case IN_ROW:
      return true;
    default:
      return false;
  }
}

/**
 * If aFirst is a line feed that characters() would drop, clears
 * needToDropLF and returns true.
 */
bool DropLeadingLineFeedForWriteThrough(char16_t aFirst) {
  if (needToDropLF && aFirst == '\n') {
    needToDropLF = false;
    return true;
  }
  return false;
}

/**
 * Returns where in charBuffer to write through to and sets aAvailable to the
 * number of code units available there.
 * Copies any borrowed pending text to charBuffer first.
 */
char16_t* CharBufferWriteThroughSpace(int32_t& aAvailable) {
  if (MOZ_UNLIKELY(mBorrowableText.IsBorrowed())) {
    CopyBorrowedText();
  }
  aAvailable = charBuffer.length - charBufferLen;
  return charBuffer + charBufferLen;
}

/**
 * Accepts aLength code units written to the location returned by
 * CharBufferWriteThroughSpace() as if they had been passed to characters().
 */
void CommitCharBufferWriteThrough(int32_t aLength) {
  MOZ_ASSERT(aLength > 0);
  MOZ_ASSERT(AllowsCharacterWriteThrough());
  MOZ_ASSERT(charBufferLen + aLength <= charBuffer.length);
  MOZ_ASSERT(!mBorrowableText.IsBorrowed());
  needToDropLF = false;
  if ((mode == IN_BODY || mode == IN_CELL || mode == IN_CAPTION) &&
      !isInForeignButNotHtmlOrMathTextIntegrationPoint()) {
    reconstructTheActiveFormattingElements();
  }
  charBufferLen += aLength;
}
