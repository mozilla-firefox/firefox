/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.exceptions.login.fakes

import mozilla.components.feature.logins.exceptions.LoginException
import org.mozilla.fenix.exceptions.login.LoginExceptionsInteractor

/** A [LoginExceptionsInteractor] for previews and tests that records every interaction it receives. */
internal class FakeLoginExceptionsInteractor : LoginExceptionsInteractor {
    var deleteAllCount = 0
        private set

    var navigateUpCount = 0
        private set

    val deleted = mutableListOf<LoginException>()

    override fun onNavigateUp() {
        navigateUpCount++
    }

    override fun onDeleteAll() {
        deleteAllCount++
    }

    override fun onDeleteOne(item: LoginException) {
        deleted.add(item)
    }
}

/** A [LoginException] for previews and tests. */
internal data class FakeLoginException(
    override val id: Long,
    override val origin: String,
) : LoginException
