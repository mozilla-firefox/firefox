/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.ttsplayback.chunked

/**
 * An article in the two pieces [splitFirstSentence] divides it into: what to read first, and what is left.
 *
 * @property firstChunks What to synthesize first. One sentence, or the parts of one sentence too long for the engine to
 *   accept in a single request.
 * @property remainingText The article after [firstChunks], exactly as the page gave it. A substring rather than
 *   something the chunker returned, so it can be chunked later without anything having been dropped.
 */
internal data class SplitArticle(val firstChunks: List<String>, val remainingText: String)

/**
 * Splits the first sentence off [text], so that the first request to the engine is short and something plays soon.
 *
 * @param text The article.
 * @param languageTag The language to read [text] as.
 * @param maxInputLength The engine's own limit, which caps a request because one over it is rejected outright and plays
 *   nothing at all.
 */
internal fun Chunker.splitFirstSentence(text: String, languageTag: String, maxInputLength: Int): SplitArticle {
    val firstSentenceEnd = firstSentenceEnd(text, languageTag)

    return SplitArticle(
        firstChunks = chunk(text.substring(0, firstSentenceEnd), maxInputLength, languageTag),
        remainingText = text.substring(firstSentenceEnd),
    )
}
