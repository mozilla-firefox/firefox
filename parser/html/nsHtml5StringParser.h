/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef nsHtml5StringParser_h
#define nsHtml5StringParser_h

#include "mozilla/UniquePtr.h"
#include "nsContentUtils.h"
#include "nsHtml5AtomTable.h"
#include "nsParserBase.h"

class nsHtml5OplessBuilder;
class nsHtml5TreeBuilder;
class nsHtml5Tokenizer;
class nsIContent;
namespace mozilla {
template <typename T>
class Maybe;
namespace dom {
class CustomElementRegistry;
class Document;
class Sanitizer;
}  // namespace dom
}  // namespace mozilla

class nsHtml5StringParser : public nsParserBase {
 public:
  NS_DECL_ISUPPORTS

  /**
   * Constructor for use ONLY by nsContentUtils. Others, please call the
   * nsContentUtils statics that wrap this.
   */
  nsHtml5StringParser();

  // ===== METHODS FOR ONE-SHOT PARSING ON THE nsContentUtils SINGLETON =====

  /**
   * Invoke the fragment parsing algorithm (innerHTML).
   * https://html.spec.whatwg.org/#html-fragment-parsing-algorithm
   * DO NOT CALL from outside nsContentUtils.cpp.
   *
   * @param aSourceBuffer the string being set as innerHTML
   * @param aTargetNode the target container
   * @param aContextLocalName local name of context node
   * @param aContextNamespace namespace of context node
   * @param aQuirks true to make <table> not close <p>
   * @param aPreventScriptExecution true to prevent scripts from executing;
   * don't set to false when parsing into a target node that has been bound
   * to tree.
   * @param aAllowDeclarativeShadowRoots allow the creation of declarative
   * shadow roots.
   * @param aSanitizer the Sanitizer API configuration to apply while parsing
   * (the spec's "parser sanitizer configuration"), or nullptr not to sanitize
   * while parsing.
   * @param aSanitizerMode whether to safely sanitize, i.e.
   * "remove javascript navigation URLs".
   * @param aAllowTemplateForPatching allow <template for> content patching;
   * pass false when the parsed fragment will be sanitized after parsing.
   */
  nsresult ParseFragment(
      const nsAString& aSourceBuffer, nsIContent* aTargetNode,
      nsAtom* aContextLocalName, int32_t aContextNamespace, bool aQuirks,
      bool aPreventScriptExecution, bool aAllowDeclarativeShadowRoots,
      mozilla::Maybe<RefPtr<mozilla::dom::CustomElementRegistry>>
          aCustomElementRegistry,
      mozilla::dom::Sanitizer* aSanitizer = nullptr,
      nsContentUtils::SanitizerMode aSanitizerMode =
          nsContentUtils::SanitizerMode::Unsafe,
      bool aAllowTemplateForPatching = true);

  /**
   * Parse an entire HTML document from a source string.
   * DO NOT CALL from outside nsContentUtils.cpp.
   *
   */
  nsresult ParseDocument(const nsAString& aSourceBuffer,
                         mozilla::dom::Document* aTargetDoc,
                         bool aScriptingEnabledForNoscriptParsing,
                         mozilla::dom::Sanitizer* aSanitizer,
                         nsContentUtils::SanitizerMode aSanitizerMode);

  // ===== METHODS FOR STREAMING PARSING ON DEDICATED INSTANCES =====

  /**
   * Streaming fragment parsing session for streamAppendHTMLUnsafe().
   * Unlike ParseFragment(), the session parses directly into the live
   * aTargetNode, one Write() per stream chunk, so content is visible to the
   * DOM after every chunk. Use on a dedicated instance, not on the shared
   * nsContentUtils singleton. DO NOT CALL from outside nsContentUtils.cpp.
   */
  nsresult StartStream(
      nsIContent* aTargetNode, nsAtom* aContextLocalName,
      int32_t aContextNamespace, bool aQuirks,
      mozilla::Maybe<RefPtr<mozilla::dom::CustomElementRegistry>>
          aCustomElementRegistry,
      mozilla::dom::Sanitizer* aSanitizer,
      nsContentUtils::SanitizerMode aSanitizerMode);
  nsresult WriteStream(const nsAString& aChunk);
  nsresult FinishStream();
  void CancelStream();

 private:
  virtual ~nsHtml5StringParser();

  nsresult Tokenize(const nsAString& aSourceBuffer,
                    mozilla::dom::Document* aDocument,
                    bool aScriptingEnabledForNoscriptParsing,
                    bool aDeclarativeShadowRootsAllowed);

  void TryCache();
  void ClearCaches();

  /**
   * The tree operation executor
   */
  RefPtr<nsHtml5OplessBuilder> mBuilder;

  /**
   * The HTML5 tree builder
   */
  const mozilla::UniquePtr<nsHtml5TreeBuilder> mTreeBuilder;

  /**
   * The HTML5 tokenizer
   */
  const mozilla::UniquePtr<nsHtml5Tokenizer> mTokenizer;

  /**
   * The scoped atom table
   */
  nsHtml5AtomTable mAtomTable;

  /**
   * Whether a StartStream() session is open.
   */
  bool mStreaming = false;

  /**
   * Carries a trailing CR across stream chunk boundaries.
   */
  bool mStreamLastWasCR = false;

  class CacheClearer : public mozilla::Runnable {
   public:
    explicit CacheClearer(nsHtml5StringParser* aParser)
        : Runnable("CacheClearer"), mParser(aParser) {}
    NS_IMETHOD Run() {
      if (mParser) {
        mParser->ClearCaches();
      }
      return NS_OK;
    }
    void Disconnect() { mParser = nullptr; }

   private:
    nsHtml5StringParser* mParser;
  };

  RefPtr<CacheClearer> mCacheClearer;
};

#endif  // nsHtml5StringParser_h
