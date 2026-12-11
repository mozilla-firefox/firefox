/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.gecko.util;

import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.net.RouteInfo;
import android.os.Build;
import androidx.annotation.Nullable;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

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

  @Nullable
  private static NetworkCapabilities getActiveNetworkCapabilities(
      @Nullable final ConnectivityManager connectivityManager) {
    if (connectivityManager == null) {
      return null;
    }
    final Network network = connectivityManager.getActiveNetwork();
    return network == null ? null : connectivityManager.getNetworkCapabilities(network);
  }

  // A VPN reports the transports of the networks it runs over, and only TRANSPORT_VPN when none of
  // them is connected, which counts as no network.
  private static boolean isNetwork(@Nullable final NetworkCapabilities capabilities) {
    if (capabilities == null) {
      return false;
    }
    if (!capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
      return true;
    }
    for (int transport = 0; transport < Long.SIZE; transport++) {
      if (transport != NetworkCapabilities.TRANSPORT_VPN && capabilities.hasTransport(transport)) {
        return true;
      }
    }
    return false;
  }

  // Whether there is an active network, connected or not.
  public static boolean hasActiveNetwork(@Nullable final ConnectivityManager connectivityManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      return BeforeQ.hasActiveNetwork(connectivityManager);
    }
    try {
      return isNetwork(getActiveNetworkCapabilities(connectivityManager));
    } catch (final SecurityException e) {
      return BeforeQ.hasActiveNetwork(connectivityManager);
    }
  }

  public static boolean isConnected(@Nullable final ConnectivityManager connectivityManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      return BeforeQ.isConnected(connectivityManager);
    }
    try {
      return getNetworkStatusFromCapabilities(getActiveNetworkCapabilities(connectivityManager))
          == NetworkStatus.UP;
    } catch (final SecurityException e) {
      return BeforeQ.isConnected(connectivityManager);
    }
  }

  public static ConnectionType getConnectionType(
      @Nullable final ConnectivityManager connectivityManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      return BeforeQ.getConnectionType(connectivityManager);
    }
    try {
      return getConnectionTypeFromCapabilities(getActiveNetworkCapabilities(connectivityManager));
    } catch (final SecurityException e) {
      return BeforeQ.getConnectionType(connectivityManager);
    }
  }

  // What getConnectionType reports on Android 10 and later for an active network with these
  // capabilities.
  private static ConnectionType getConnectionTypeFromCapabilities(
      @Nullable final NetworkCapabilities capabilities) {
    if (!isNetwork(capabilities)) {
      return ConnectionType.NONE;
    }
    if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
      return ConnectionType.WIFI;
    }
    if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) {
      return ConnectionType.CELLULAR;
    }
    if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) {
      return ConnectionType.ETHERNET;
    }
    if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH)) {
      return ConnectionType.BLUETOOTH;
    }
    return ConnectionType.OTHER;
  }

  // What getNetworkStatus reports on Android 10 and later for an active network with these
  // capabilities.
  private static NetworkStatus getNetworkStatusFromCapabilities(
      @Nullable final NetworkCapabilities capabilities) {
    return isNetwork(capabilities)
            && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_SUSPENDED)
        ? NetworkStatus.UP
        : NetworkStatus.DOWN;
  }

  // Before Android 10, a VPN's capabilities don't reliably reflect the networks it runs over or
  // their suspension, so NetworkInfo, which describes the underlying network, stays the source. It
  // is also the fallback where getNetworkCapabilities throws SecurityException, which some Android
  // 11 devices do when the calling package doesn't match the calling uid.
  @SuppressWarnings("deprecation")
  private static final class BeforeQ {
    @Nullable
    private static NetworkInfo activeNetworkInfo(
        @Nullable final ConnectivityManager connectivityManager) {
      return connectivityManager == null ? null : connectivityManager.getActiveNetworkInfo();
    }

    static boolean hasActiveNetwork(@Nullable final ConnectivityManager connectivityManager) {
      return activeNetworkInfo(connectivityManager) != null;
    }

    static boolean isConnected(@Nullable final ConnectivityManager connectivityManager) {
      final NetworkInfo info = activeNetworkInfo(connectivityManager);
      return info != null && info.isConnected();
    }

    static ConnectionType getConnectionType(
        @Nullable final ConnectivityManager connectivityManager) {
      final NetworkInfo info = activeNetworkInfo(connectivityManager);
      if (info == null) {
        return ConnectionType.NONE;
      }
      switch (info.getType()) {
        case ConnectivityManager.TYPE_BLUETOOTH:
          return ConnectionType.BLUETOOTH;
        case ConnectivityManager.TYPE_ETHERNET:
          return ConnectionType.ETHERNET;
        case ConnectivityManager.TYPE_MOBILE:
        case ConnectivityManager.TYPE_WIMAX:
          return ConnectionType.CELLULAR;
        case ConnectivityManager.TYPE_WIFI:
          return ConnectionType.WIFI;
        default:
          return ConnectionType.OTHER;
      }
    }
  }

  public static NetworkStatus getNetworkStatus(
      @Nullable final ConnectivityManager connectivityManager) {
    if (connectivityManager == null) {
      return NetworkStatus.UNKNOWN;
    }

    if (isConnected(connectivityManager)) {
      return NetworkStatus.UP;
    }
    return NetworkStatus.DOWN;
  }

  // The IPv4 gateway of the active network's default route, packed the way DhcpInfo packs addresses
  // (first octet in the lowest byte, which is network byte order on Android's little-endian ABIs),
  // or 0 if there is none.
  public static int getDefaultIpv4Gateway(@Nullable final ConnectivityManager connectivityManager) {
    if (connectivityManager == null) {
      return 0;
    }
    final LinkProperties linkProperties;
    try {
      final Network network = connectivityManager.getActiveNetwork();
      linkProperties = network == null ? null : connectivityManager.getLinkProperties(network);
    } catch (final SecurityException e) {
      return 0;
    }
    if (linkProperties == null) {
      return 0;
    }
    for (final RouteInfo route : linkProperties.getRoutes()) {
      final InetAddress gateway = route.getGateway();
      if (route.isDefaultRoute()
          && gateway instanceof Inet4Address
          && !gateway.isAnyLocalAddress()) {
        return ByteBuffer.wrap(gateway.getAddress()).order(ByteOrder.LITTLE_ENDIAN).getInt();
      }
    }
    return 0;
  }
}
