# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## Encoding warnings and errors

html-parser-encoding-no-declaration-frame = The character encoding of a framed document was not declared. The document may appear different if viewed without the document framing it.
html-parser-encoding-xml-decl = The character encoding of an HTML document was declared using the XML declaration syntax. This is non-conforming, and declaring the encoding using a meta tag at the start of the head part is more efficient.
html-parser-encoding-meta-too-late = A meta tag attempting to declare the character encoding declaration was found too late, and the encoding was guessed from content instead. The meta tag needs to be moved to the start of the head part of the document.
html-parser-encoding-meta-too-late-frame = A meta tag attempting to declare the character encoding declaration was found too late, and the encoding of the parent document was used instead. The meta tag needs to be moved to the start of the head part of the document.
html-parser-encoding-meta-after-head-in-kilobyte = The meta tag declaring the character encoding of the document should be moved to start of the head part of the document.
html-parser-encoding-no-decl = The character encoding of the document was not declared, so the encoding was guessed from content. The character encoding needs to be declared in the Content-Type HTTP header, using a meta tag, or using a byte order mark.
html-parser-encoding-no-decl-plain = The character encoding of the document was not declared, so the encoding was guessed from content. The character encoding needs to be declared in the Content-Type HTTP header or using a byte order mark.
html-parser-encoding-meta-unsupported = An unsupported character encoding was declared for the HTML document using a meta tag. The declaration was ignored.
html-parser-encoding-protocol-unsupported = An unsupported character encoding was declared on the transfer protocol level. The declaration was ignored.
html-parser-encoding-meta-utf16 = A meta tag was used to declare the character encoding as UTF-16. This was interpreted as an UTF-8 declaration instead.
html-parser-encoding-meta-user-defined = A meta tag was used to declare the character encoding as x-user-defined. This was interpreted as a windows-1252 declaration instead for compatibility with intentionally mis-encoded legacy fonts. This site should migrate to Unicode.
html-parser-encoding-meta-replacement = A meta tag was used to declare an encoding that is a cross-site scripting hazard. The replacement encoding was used instead.
html-parser-encoding-protocol-replacement = An encoding that is a cross-site scripting hazard was declared on the transfer protocol level. The replacement encoding was used instead.
html-parser-encoding-detector-reload = The character encoding of the document was not declared, and the encoding was guessable from content only late. This caused the document to be reloaded. The character encoding needs to be declared in the Content-Type HTTP header, using a meta tag, or using a byte order mark.
html-parser-encoding-detector-reload-plain = The character encoding of the document was not declared, and the encoding was guessable from content only late. This caused the document to be reloaded. The character encoding needs to be declared in the Content-Type HTTP header or using a byte order mark.
html-parser-encoding-error = The byte stream was erroneous according to the character encoding that was declared. The character encoding declaration may be incorrect.
html-parser-encoding-error-frame = The byte stream was erroneous according to the character encoding that was inherited from the parent document. The character encoding needs to be declared in the Content-Type HTTP header, using a meta tag, or using a byte order mark.
html-parser-encoding-error-frame-plain = The byte stream was erroneous according to the character encoding that was inherited from the parent document. The character encoding needs to be declared in the Content-Type HTTP header or using a byte order mark.
html-parser-encoding-speculation-fail-meta = The start of the document was reparsed, because there were non-ASCII characters before the meta tag that declared the encoding. The meta should be the first child of head without non-ASCII comments before.
html-parser-encoding-speculation-fail-xml = The start of the document was reparsed, because there were non-ASCII characters in the part of the document that was unsuccessfully searched for a meta tag before falling back to the XML declaration syntax. A meta tag at the start of the head part should be used instead of the XML declaration syntax.
# The audience of the following message isn't the author of the document but other people debugging browser behavior.
html-parser-encoding-speculation-fail-2022 = The start of the document was reparsed, because ISO-2022-JP is an ASCII-incompatible encoding.

## Tokenizer errors
## The bulk of the messages below are derived from
## https://hg.mozilla.org/projects/htmlparser/file/1f633cef7de7/src/nu/validator/htmlparser/impl/ErrorReportingTokenizer.java
## which is available under the MIT license.
## Element names, attribute names, keywords and markup between quotes,
## like “head”, “SYSTEM”, or “</”, should not be translated.

html-parser-error-garbage-after-lt-slash = Garbage after “</”.
html-parser-error-lt-slash-gt = Saw “</>”. Probable causes: Unescaped “<” (escape as “&lt;”) or mistyped end tag.
html-parser-error-char-ref-lacks-semicolon = Character reference was not terminated by a semicolon.
html-parser-error-no-digits-in-ncr = No digits in numeric character reference.
html-parser-error-gt-in-system-id = “>” in system identifier.
html-parser-error-gt-in-public-id = “>” in public identifier.
html-parser-error-nameless-doctype = Nameless doctype.
html-parser-error-consecutive-hyphens = Consecutive hyphens did not terminate a comment. “--” is not permitted inside a comment, but e.g. “- -” is.
html-parser-error-premature-end-of-comment = Premature end of comment. Use “-->” to end a comment properly.
html-parser-error-bogus-comment = Bogus comment.
html-parser-error-unquoted-attribute-lt = “<” in an unquoted attribute value. Probable cause: Missing “>” immediately before.
html-parser-error-unquoted-attribute-grave = “`” in an unquoted attribute value. Probable cause: Using the wrong character as a quote.
html-parser-error-unquoted-attribute-quote = Quote in an unquoted attribute value. Probable causes: Attributes running together or a URL query string in an unquoted attribute value.
html-parser-error-unquoted-attribute-equals = “=” in an unquoted attribute value. Probable causes: Attributes running together or a URL query string in an unquoted attribute value.
html-parser-error-slash-not-followed-by-gt = A slash was not immediately followed by “>”.
html-parser-error-no-space-between-attributes = No space between attributes.
html-parser-error-unquoted-attribute-start-lt = “<” at the start of an unquoted attribute value. Probable cause: Missing “>” immediately before.
html-parser-error-unquoted-attribute-start-grave = “`” at the start of an unquoted attribute value. Probable cause: Using the wrong character as a quote.
html-parser-error-unquoted-attribute-start-equals = “=” at the start of an unquoted attribute value. Probable cause: Stray duplicate equals sign.
html-parser-error-attribute-value-missing = Attribute value missing.
html-parser-error-bad-char-before-attribute-name-lt = Saw “<” when expecting an attribute name. Probable cause: Missing “>” immediately before.
html-parser-error-equals-sign-before-attribute-name = Saw “=” when expecting an attribute name. Probable cause: Attribute name missing.
html-parser-error-bad-char-after-lt = Bad character after “<”. Probable cause: Unescaped “<”. Try escaping it as “&lt;”.
html-parser-error-lt-gt = Saw “<>”. Probable causes: Unescaped “<” (escape as “&lt;”) or mistyped start tag.
html-parser-error-processing-instruction = Saw “<?”. Probable cause: Attempt to use an XML processing instruction in HTML. (XML processing instructions are not supported in HTML.)
html-parser-error-eof-in-processing-instruction = End of file inside processing instruction.
html-parser-error-invalid-first-character-of-processing-instruction-target = Invalid first character of processing instruction target. Treating the processing instruction as a comment.
html-parser-error-invalid-processing-instruction-target = Invalid character in processing instruction target. Treating the processing instruction as a comment.
html-parser-error-disallowed-processing-instruction-target = Processing instruction targets “xml” and “xml-stylesheet” are not allowed. Treating the processing instruction as a comment.
html-parser-error-unescaped-ampersand-interpreted-as-character-reference = The string following “&” was interpreted as a character reference. (“&” probably should have been escaped as “&amp;”.)
html-parser-error-not-semicolon-terminated = Named character reference was not terminated by a semicolon. (Or “&” should have been escaped as “&amp;”.)
html-parser-error-no-named-character-match = “&” did not start a character reference. (“&” probably should have been escaped as “&amp;”.)
html-parser-error-quote-before-attribute-name = Saw a quote when expecting an attribute name. Probable cause: “=” missing immediately before.
html-parser-error-lt-in-attribute-name = “<” in attribute name. Probable cause: “>” missing immediately before.
html-parser-error-quote-in-attribute-name = Quote in attribute name. Probable cause: Matching quote missing somewhere earlier.
html-parser-error-expected-public-id = Expected a public identifier but the doctype ended.
html-parser-error-bogus-doctype = Bogus doctype.
html-parser-maybe-error-attributes-on-end-tag = End tag had attributes.
html-parser-maybe-error-slash-in-end-tag = Stray “/” at the end of an end tag.
html-parser-error-ncr-surrogate = Character reference expands to a surrogate.
html-parser-error-ncr-in-c1-range = A numeric character reference expanded to the C1 controls range.
html-parser-error-eof-in-public-id = End of file inside public identifier.
html-parser-error-eof-in-comment = End of file inside comment.
html-parser-error-eof-in-doctype = End of file inside doctype.
html-parser-error-eof-in-attribute-value = End of file reached when inside an attribute value. Ignoring tag.
html-parser-error-eof-in-attribute-name = End of file occurred in an attribute name. Ignoring tag.
html-parser-error-eof-without-gt = Saw end of file without the previous tag ending with “>”. Ignoring tag.
html-parser-error-eof-in-tag-name = End of file seen when looking for tag name. Ignoring tag.
html-parser-error-eof-in-end-tag = End of file inside end tag. Ignoring tag.
html-parser-error-eof-after-lt = End of file after “<”.
html-parser-error-ncr-out-of-range = Character reference outside the permissible Unicode range.
html-parser-error-ncr-unassigned = Character reference expands to a permanently unassigned code point.
html-parser-error-duplicate-attribute = Duplicate attribute.
html-parser-error-eof-in-system-id = End of file inside system identifier.
html-parser-error-expected-system-id = Expected a system identifier but the doctype ended.
html-parser-error-missing-space-before-doctype-name = Missing space before doctype name.
html-parser-error-nested-comment = Saw “<!--” within a comment. Probable cause: Nested comment (not allowed).
html-parser-error-ncr-zero = Character reference expands to zero.
html-parser-error-no-space-between-doctype-system-keyword-and-quote = No space between the doctype “SYSTEM” keyword and the quote.
html-parser-error-no-space-between-public-and-system-ids = No space between the doctype public and system identifiers.
html-parser-error-no-space-between-doctype-public-keyword-and-quote = No space between the doctype “PUBLIC” keyword and the quote.

## Tree builder errors
## Element names, attribute names, keywords and markup between quotes,
## like “head”, “SYSTEM”, or “</”, should not be translated.
## Variables:
##   $name (String) - The name of an element, e.g. “div”.
##   $otherName (String) - The name of another element, e.g. “p”.

html-parser-error-deep-tree = The document tree is too deep. The tree will be flattened to be 513 elements deep.
html-parser-error-stray-start-tag = Stray start tag “{ $name }”.
html-parser-error-stray-end-tag = Stray end tag “{ $name }”.
html-parser-error-unclosed-elements = End tag “{ $name }” seen, but there were open elements.
html-parser-error-unclosed-elements-implied = End tag “{ $name }” implied, but there were open elements.
html-parser-error-unclosed-elements-cell = A table cell was implicitly closed, but there were open elements.
html-parser-error-stray-doctype = Stray doctype.
html-parser-error-almost-standards-doctype = Almost standards mode doctype. Expected “<!DOCTYPE html>”.
html-parser-error-quirky-doctype = Quirky doctype. Expected “<!DOCTYPE html>”.
html-parser-error-almost-standards-doctype-verbose = This page is in Almost Standards Mode. Page layout may be impacted. For Standards Mode use “<!DOCTYPE html>”.
html-parser-error-quirky-doctype-verbose = This page is in Quirks Mode. Page layout may be impacted. For Standards Mode use “<!DOCTYPE html>”.
html-parser-error-non-space-in-trailer = Non-space character in page trailer.
html-parser-error-non-space-after-frameset = Non-space after “frameset”.
html-parser-error-non-space-in-frameset = Non-space in “frameset”.
html-parser-error-non-space-after-body = Non-space character after body.
html-parser-error-non-space-in-colgroup-in-fragment = Non-space in “colgroup” when parsing fragment.
html-parser-error-non-space-in-noscript-in-head = Non-space character inside “noscript” inside “head”.
html-parser-error-foo-between-head-and-body = “{ $name }” element between “head” and “body”.
html-parser-error-start-tag-without-doctype = Start tag seen without seeing a doctype first. Expected “<!DOCTYPE html>”.
html-parser-error-no-select-in-table-scope = No “select” in table scope.
html-parser-error-start-select-where-end-select-expected = “select” start tag where end tag expected.
html-parser-error-start-tag-with-select-open = “{ $name }” start tag with “select” open.
html-parser-error-bad-start-tag-in-noscript-in-head = Bad start tag “{ $name }” in “noscript” in “head”.
html-parser-error-image = Saw a start tag “image”.
html-parser-error-foo-seen-when-foo-open = Start tag “{ $name }” seen but an element of the same type was already open.
html-parser-error-heading-when-heading-open = Heading cannot be a child of another heading.
html-parser-error-frameset-start = “frameset” start tag seen.
html-parser-error-no-cell-to-close = No cell to close.
html-parser-error-start-tag-in-table = Start tag “{ $name }” seen in “table”.
html-parser-error-form-when-form-open = Saw a “form” start tag, but there was already an active “form” element. Nested forms are not allowed. Ignoring the tag.
html-parser-error-table-seen-while-table-open = Start tag for “table” seen but the previous “table” is still open.
html-parser-error-start-tag-in-table-body = “{ $name }” start tag in table body.
html-parser-error-end-tag-seen-without-doctype = End tag seen without seeing a doctype first. Expected “<!DOCTYPE html>”.
html-parser-error-end-tag-after-body = Saw an end tag after “body” had been closed.
html-parser-error-end-tag-seen-with-select-open = “{ $name }” end tag with “select” open.
html-parser-error-garbage-in-colgroup = Garbage in “colgroup” fragment.
html-parser-error-end-tag-br = End tag “br”.
html-parser-error-no-element-to-close-but-end-tag-seen = No “{ $name }” element in scope but a “{ $name }” end tag seen.
html-parser-error-html-start-tag-in-foreign-context = HTML start tag “{ $name }” in a foreign namespace context.
html-parser-error-no-table-row-to-close = No table row to close.
html-parser-error-non-space-in-table = Misplaced non-space characters inside a table.
html-parser-error-unclosed-children-in-ruby = Unclosed children in “ruby”.
html-parser-error-start-tag-seen-without-ruby = Start tag “{ $name }” seen without a “ruby” element being open.
html-parser-error-self-closing = Self-closing syntax (“/>”) used on a non-void HTML element. Ignoring the slash and treating as a start tag.
html-parser-error-no-check-unclosed-elements-on-stack = Unclosed elements on stack.
html-parser-error-end-tag-did-not-match-current-open-element = End tag “{ $name }” did not match the name of the current open element (“{ $otherName }”).
html-parser-error-end-tag-violates-nesting-rules = End tag “{ $name }” violates nesting rules.
html-parser-error-end-with-unclosed-elements = End tag for “{ $name }” seen, but there were unclosed elements.
html-parser-error-list-unclosed-start-tags = Unclosed element or elements.
