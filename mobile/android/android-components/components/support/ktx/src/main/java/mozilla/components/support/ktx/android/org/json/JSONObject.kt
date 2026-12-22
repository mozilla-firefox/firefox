/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.support.ktx.android.org.json

import org.json.JSONObject

/**
 * Returns the value mapped by {@code key} if it exists, and if the value returned is not null. If it's null, it returns
 * null
 */
fun JSONObject.tryGet(key: String): Any? = if (isNull(key)) null else get(key)

/**
 * Returns the value mapped by {@code key} if it exists, and if the value returned is not null. If it's null, it returns
 * null
 */
fun JSONObject.tryGetString(key: String): String? = if (isNull(key)) null else getString(key)
