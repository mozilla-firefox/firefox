/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.gecko.util;

import android.net.ConnectivityManager;
import android.net.NetworkInfo;

public class NetworkUtils {
  /*
   * Keep the below constants in sync with
   * http://searchfox.org/firefox-main/source/netwerk/base/nsINetworkLinkService.idl
   */
  public enum NetworkStatus {
    UP("up"),
    DOWN("down"),
    UNKNOWN("unknown");

    public final String value;

    NetworkStatus(final String value) {
      this.value = value;
    }
  }

  // Connection Type defined in Network Information API v3.
  // See Bug 1270401 - current W3C Spec (Editor's Draft) is different, it also contains wimax,
  // mixed, unknown.
  // W3C spec: http://w3c.github.io/netinfo/#the-connectiontype-enum
  //
  // linkType is the matching NS_NETWORK_LINK_TYPE_* string from nsINetworkLinkService.idl.
  public enum ConnectionType {
    CELLULAR(0, "mobile"),
    BLUETOOTH(1, "unknown"),
    ETHERNET(2, "ethernet"),
    WIFI(3, "wifi"),
    OTHER(4, "unknown"),
    NONE(5, "unknown");

    public final int value;
    public final String linkType;

    ConnectionType(final int value, final String linkType) {
      this.value = value;
      this.linkType = linkType;
    }
  }

  public static boolean isConnected(final ConnectivityManager connectivityManager) {
    if (connectivityManager == null) {
      return false;
    }

    final NetworkInfo networkInfo = connectivityManager.getActiveNetworkInfo();
    return networkInfo != null && networkInfo.isConnected();
  }

  public static ConnectionType getConnectionType(final ConnectivityManager connectivityManager) {
    if (connectivityManager == null) {
      return ConnectionType.NONE;
    }

    final NetworkInfo networkInfo = connectivityManager.getActiveNetworkInfo();
    if (networkInfo == null) {
      return ConnectionType.NONE;
    }

    switch (networkInfo.getType()) {
      case ConnectivityManager.TYPE_BLUETOOTH:
        return ConnectionType.BLUETOOTH;
      case ConnectivityManager.TYPE_ETHERNET:
        return ConnectionType.ETHERNET;
      // Fallthrough, MOBILE and WIMAX both map to CELLULAR.
      case ConnectivityManager.TYPE_MOBILE:
      case ConnectivityManager.TYPE_WIMAX:
        return ConnectionType.CELLULAR;
      case ConnectivityManager.TYPE_WIFI:
        return ConnectionType.WIFI;
      default:
        return ConnectionType.OTHER;
    }
  }

  public static NetworkStatus getNetworkStatus(final ConnectivityManager connectivityManager) {
    if (connectivityManager == null) {
      return NetworkStatus.UNKNOWN;
    }

    if (isConnected(connectivityManager)) {
      return NetworkStatus.UP;
    }
    return NetworkStatus.DOWN;
  }
}
