/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

@file:OptIn(ExperimentalGenAiApi::class)

package mozilla.components.lib.llm.gemini.nano.fakes

import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.ExperimentalGenAiApi
import com.google.mlkit.genai.common.GenAiException
import com.google.mlkit.genai.common.StreamingCallback
import com.google.mlkit.genai.prompt.Caches
import com.google.mlkit.genai.prompt.Candidate
import com.google.mlkit.genai.prompt.CountTokensResponse
import com.google.mlkit.genai.prompt.GenerateContentRequest
import com.google.mlkit.genai.prompt.GenerateContentResponse
import com.google.mlkit.genai.prompt.GenerateTypedContentRequest
import com.google.mlkit.genai.prompt.GenerateTypedContentResponse
import com.google.mlkit.genai.prompt.GenerativeModel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.asFlow
import kotlinx.coroutines.flow.flowOf
import mozilla.components.support.test.mock
import org.mockito.Mockito.`when`

internal class FakeGenerativeModel(
    status: Sequence<Int>,
    private val downloadFlow: Flow<DownloadStatus> = flowOf(DownloadStatus.DownloadCompleted),
    private val responseMap: Map<String, List<String>> = emptyMap(),
    private val exception: GenAiException? = null,
) : GenerativeModel {
    var lastPromptProcessed: String? = null
    val prompts = mutableListOf<String>()
    private val statusIterator = status.iterator()

    override suspend fun checkStatus(): Int = statusIterator.next()

    override fun generateContentStream(prompt: String): Flow<GenerateContentResponse> {
        lastPromptProcessed = prompt
        prompts.add(prompt)
        if (exception != null) {
            throw exception
        }

        val responseTextParts = responseMap[prompt]!!
        return responseTextParts
            .mapIndexed { idx, text ->
                val mockCandidate: Candidate = mock()
                `when`(mockCandidate.text).thenReturn(text)
                if (idx == responseTextParts.size - 1) {
                    `when`(mockCandidate.finishReason).thenReturn(Candidate.FinishReason.STOP)
                }
                val mockResponse = mock<GenerateContentResponse>()
                `when`(mockResponse.candidates).thenReturn(listOf(mockCandidate))
                mockResponse
            }
            .asFlow()
    }

    override suspend fun generateContent(prompt: String): GenerateContentResponse {
        TODO("Not yet implemented")
    }

    override suspend fun getBaseModelName(): String {
        TODO("Not yet implemented")
    }

    override fun download(): Flow<DownloadStatus> = downloadFlow

    override suspend fun warmup() {
        TODO("Not yet implemented")
    }

    override suspend fun countTokens(request: GenerateContentRequest): CountTokensResponse {
        TODO("Not yet implemented")
    }

    override suspend fun <T : Any> countTokens(request: GenerateTypedContentRequest<T>): CountTokensResponse {
        TODO("Not yet implemented")
    }

    override suspend fun getTokenLimit(): Int {
        TODO("Not yet implemented")
    }

    override suspend fun generateContent(request: GenerateContentRequest): GenerateContentResponse {
        TODO("Not yet implemented")
    }

    override suspend fun <T : Any> generateContent(
        request: GenerateTypedContentRequest<T>
    ): GenerateTypedContentResponse<T> {
        TODO("Not yet implemented")
    }

    override suspend fun generateContent(
        request: GenerateContentRequest,
        streamingCallback: StreamingCallback,
    ): GenerateContentResponse {
        TODO("Not yet implemented")
    }

    override suspend fun generateContent(
        prompt: String,
        streamingCallback: StreamingCallback,
    ): GenerateContentResponse {
        TODO("Not yet implemented")
    }

    override fun generateContentStream(request: GenerateContentRequest): Flow<GenerateContentResponse> {
        TODO("Not yet implemented")
    }

    override suspend fun getAvailableFeatures(): List<Int> {
        TODO("Not yet implemented")
    }

    @Suppress("OVERRIDE_DEPRECATION")
    override suspend fun isCachingFeatureAvailable(): Boolean {
        TODO("Not yet implemented")
    }

    @Suppress("OVERRIDE_DEPRECATION")
    override suspend fun isStructuredOutputFeatureAvailable(): Boolean {
        TODO("Not yet implemented")
    }

    @Suppress("OVERRIDE_DEPRECATION")
    override suspend fun isSystemPromptAvailable(): Boolean {
        TODO("Not yet implemented")
    }

    @Suppress("OVERRIDE_DEPRECATION")
    override suspend fun isThinkingModeAvailable(): Boolean {
        TODO("Not yet implemented")
    }

    override val caches: Caches
        get() = TODO("Not yet implemented")

    override suspend fun clearImplicitCaches() {
        TODO("Not yet implemented")
    }

    override suspend fun clearAllSessionCaches() {
        TODO("Not yet implemented")
    }

    override suspend fun deleteSessionCache(sessionId: String): Boolean {
        TODO("Not yet implemented")
    }

    override fun close() {
        TODO("Not yet implemented")
    }
}
