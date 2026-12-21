/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.View
import androidx.annotation.StringRes
import androidx.compose.foundation.layout.RowScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.lifecycleScope
import com.google.android.material.snackbar.Snackbar
import java.io.IOException
import java.net.MalformedURLException
import java.net.URL
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mozilla.components.browser.icons.IconRequest
import mozilla.components.browser.state.search.SearchEngine
import mozilla.components.browser.state.state.searchEngines
import mozilla.components.concept.fetch.Client
import mozilla.components.concept.fetch.Request
import mozilla.components.concept.fetch.Request.Redirect.FOLLOW
import mozilla.components.feature.search.ext.createSearchEngine
import mozilla.components.support.ktx.android.view.hideKeyboard
import mozilla.components.support.ktx.util.UrlStringUtils
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.focus.GleanMetrics.SearchEngines
import org.mozilla.focus.R
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.ext.settings
import org.mozilla.focus.settings.ManualAddSearchEngineSettingsFragment.Companion.SEARCH_QUERY_VALIDATION_TIMEOUT_MILLIS
import org.mozilla.focus.settings.ManualAddSearchEngineSettingsFragment.Companion.VALID_RESPONSE_CODE_UPPER_BOUND
import org.mozilla.focus.state.AppAction
import org.mozilla.focus.utils.SupportUtils
import org.mozilla.focus.utils.ViewUtils

/**
 * A fragment that provides a user interface for manually adding a custom search engine.
 *
 * This fragment allows users to input a display name and a search query URL (using `%s` as a placeholder). It performs
 * validation on the input:
 * 1. Checks if the engine name is unique and non-empty.
 * 2. Validates the search query format.
 * 3. Asynchronously attempts to ping the provided URL to ensure it is reachable and valid.
 *
 * If validation is successful, the search engine is saved to the application's search store and set as the default
 * search engine.
 *
 * @see ManualAddSearchEngineScreen
 */
class ManualAddSearchEngineSettingsFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.action_option_add_search_engine

    private var uiState by mutableStateOf(ManualAddSearchEngineUiState(engineName = "", searchQuery = ""))
    private var progressJob: Job? = null
    private var validationJob: Job? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        savedInstanceState?.let {
            uiState =
                uiState.copy(
                    engineName = it.getString(SEARCH_ENGINE_NAME_KEY).orEmpty(),
                    searchQuery = it.getString(SEARCH_QUERY_KEY).orEmpty(),
                )
        }
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        // Keep autofill services from suggesting or saving the engine name and search string.
        view.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)

        outState.putString(SEARCH_ENGINE_NAME_KEY, uiState.engineName)
        outState.putString(SEARCH_QUERY_KEY, uiState.searchQuery)
    }

    override fun onPause() {
        super.onPause()
        validationJob?.cancel()
        validationJob = null
        setValidating(false)
    }

    override fun onDestroyView() {
        super.onDestroyView()
        view?.hideKeyboard()
    }

    @Composable
    override fun Content() {
        ManualAddSearchEngineScreen(
            state = uiState,
            onEngineNameChange = ::onEngineNameChange,
            onSearchQueryChange = ::onSearchQueryChange,
        )
    }

    @Composable
    override fun RowScope.TopBarActions() {
        ManualAddSearchEngineActions(
            enabled = !uiState.isValidating,
            onLearnMoreClick = ::openLearnMore,
            onSaveClick = ::saveSearchEngine,
        )
    }

    private fun onEngineNameChange(engineName: String) {
        uiState = uiState.copy(engineName = engineName, engineNameError = null)
    }

    private fun onSearchQueryChange(searchQuery: String) {
        uiState = uiState.copy(searchQuery = searchQuery, searchQueryError = null)
    }

    private fun openLearnMore() {
        val learnMoreUrl =
            SupportUtils.getSumoURLForTopic(
                SupportUtils.getAppVersion(requireContext()),
                SupportUtils.SumoTopic.ADD_SEARCH_ENGINE,
            )
        SupportUtils.openUrlInCustomTab(requireActivity(), learnMoreUrl)
        SearchEngines.learnMoreTapped.record(NoExtras())
    }

    private fun saveSearchEngine() {
        if (uiState.isValidating) return

        val engineName = uiState.engineName
        val searchQuery = uiState.searchQuery
        val engineNameError = validateEngineName(engineName, requireComponents.store.state.search.searchEngines)
        val searchQueryError = validateSearchQuery(searchQuery)
        uiState = uiState.copy(engineNameError = engineNameError, searchQueryError = searchQueryError)

        if (engineNameError == null && searchQueryError == null) {
            view?.hideKeyboard()
            setValidating(true)

            validationJob =
                viewLifecycleOwner.lifecycleScope.launch {
                    validateSearchEngine(engineName, searchQuery, requireComponents.client)
                }
        } else {
            SearchEngines.saveEngineTapped.record(SearchEngines.SaveEngineTappedExtra(false))
        }
    }

    private fun setValidating(isValidating: Boolean) {
        progressJob?.cancel()
        progressJob = null
        uiState = uiState.copy(isValidating = isValidating, showProgress = false)

        if (isValidating) {
            // Delay showing the loading indicator to prevent it flashing on the screen
            progressJob =
                viewLifecycleOwner.lifecycleScope.launch {
                    delay(LOADING_INDICATOR_DELAY)
                    uiState = uiState.copy(showProgress = true)
                }
        }
    }

    companion object {
        private const val LOGTAG = "ManualAddSearchEngine"
        private const val SEARCH_QUERY_VALIDATION_TIMEOUT_MILLIS = 4000
        private const val VALID_RESPONSE_CODE_UPPER_BOUND = 300
        private const val LOADING_INDICATOR_DELAY: Long = 1000
        private const val SEARCH_ENGINE_NAME_KEY = "search-engine-name"
        private const val SEARCH_QUERY_KEY = "search-query"

        /**
         * Checks if a given search query URL is valid.
         *
         * A URL is considered valid if the network request is successful and returns a status code less than
         * [VALID_RESPONSE_CODE_UPPER_BOUND] (typically meaning a success or redirect, but not an error).
         *
         * @param client The [Client] to use for making the network request.
         * @param query The search query URL string to validate. This string should contain "%s" as a placeholder for
         *   the search term.
         * @param ioDispatcher The [CoroutineDispatcher] on which to perform the network operation. Defaults to
         *   [Dispatchers.IO].
         * @return `true` if the search query URL is valid, `false` otherwise (e.g., malformed URL, network error, etc).
         * @see UrlStringUtils.toNormalizedURL
         * @see SEARCH_QUERY_VALIDATION_TIMEOUT_MILLIS
         * @see VALID_RESPONSE_CODE_UPPER_BOUND
         */
        suspend fun isValidSearchQueryURL(
            client: Client,
            query: String,
            ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
        ): Boolean =
            withContext(ioDispatcher) {
                // we should share the code to substitute and normalize the search string
                // (see SearchEngine.buildSearchUrl).
                val encodedTestQuery = Uri.encode("testSearchEngineValidation")

                val normalizedHttpsSearchURLStr = UrlStringUtils.toNormalizedURL(query)
                val searchURLStr = normalizedHttpsSearchURLStr.replace("%s".toRegex(), encodedTestQuery)

                try {
                    URL(searchURLStr)
                } catch (e: MalformedURLException) {
                    // Don't log exception to avoid leaking URL.
                    Log.d(LOGTAG, "Failure to get response code from server: returning invalid search query")
                    return@withContext false
                }

                val request =
                    Request(
                        url = searchURLStr,
                        connectTimeout = SEARCH_QUERY_VALIDATION_TIMEOUT_MILLIS.toLong() to TimeUnit.MILLISECONDS,
                        readTimeout = SEARCH_QUERY_VALIDATION_TIMEOUT_MILLIS.toLong() to TimeUnit.MILLISECONDS,
                        redirect = FOLLOW,
                        private = true,
                    )

                return@withContext try {
                    val response = client.fetch(request)
                    // Close the response stream to ensure the body is closed correctly. See
                    // https://bugzilla.mozilla.org/show_bug.cgi?id=1603114.
                    response.close()

                    response.status < VALID_RESPONSE_CODE_UPPER_BOUND
                } catch (e: IOException) {
                    Log.d(LOGTAG, "Failure to get response code from server: returning invalid search query")
                    false
                }
            }
    }

    private suspend fun validateSearchEngine(engineName: String, query: String, client: Client) {
        val isValidSearchQuery = isValidSearchQueryURL(client, query)

        if (!currentCoroutineContext().isActive) return

        if (isValidSearchQuery) {
            requireComponents.searchUseCases.addSearchEngine(
                createSearchEngine(
                    engineName,
                    query.toSearchUrl(),
                    requireComponents.icons.loadIcon(IconRequest(query, isPrivate = true)).await().bitmap,
                )
            )

            ViewUtils.showBrandedSnackbar(
                requireView(),
                R.string.search_add_confirmation,
                Snackbar.LENGTH_SHORT,
            )
            requireActivity().settings.setDefaultSearchEngineByName(engineName)
            SearchEngines.saveEngineTapped.record(SearchEngines.SaveEngineTappedExtra(true))

            requireComponents.appStore.dispatch(AppAction.NavigateUp(requireComponents.store.state.selectedTabId))
        } else {
            uiState = uiState.copy(searchQueryError = R.string.error_hostLookup_title)
            SearchEngines.saveEngineTapped.record(SearchEngines.SaveEngineTappedExtra(false))
        }

        setValidating(false)
    }
}

/**
 * Validates the name of a search engine to add.
 *
 * @param engineName The name to validate.
 * @param existingEngines The installed search engines, whose names can't be reused (ignoring case).
 * @return The error message of an invalid [engineName], or `null` when it is valid.
 */
@StringRes
internal fun validateEngineName(engineName: String, existingEngines: List<SearchEngine>): Int? =
    when {
        engineName.isEmpty() -> R.string.search_add_error_empty_name
        existingEngines.any { it.name.equals(engineName, ignoreCase = true) } ->
            R.string.search_add_error_duplicate_name
        else -> null
    }

/**
 * Validates the search string of a search engine to add.
 *
 * @param searchQuery The search string to validate.
 * @return The error message of an invalid [searchQuery], or `null` when it is valid.
 */
@StringRes
internal fun validateSearchQuery(searchQuery: String): Int? =
    when {
        searchQuery.isEmpty() -> R.string.search_add_error_empty_search
        !UrlStringUtils.isValidSearchQueryUrl(searchQuery) -> R.string.search_add_error_format
        else -> null
    }

private fun String.toSearchUrl(): String {
    return replace("%s", "{searchTerms}")
}
