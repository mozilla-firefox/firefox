/* Any copyright is dedicated to the Public Domain.
http://creativecommons.org/publicdomain/zero/1.0/ */

package org.mozilla.gecko.util;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.robolectric.Shadows.shadowOf;

import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.net.RouteInfo;
import android.os.Build;
import java.net.InetAddress;
import java.util.Arrays;
import java.util.List;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.mozilla.gecko.util.NetworkUtils.ConnectionType;
import org.mozilla.gecko.util.NetworkUtils.NetworkStatus;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowNetworkCapabilities;

@RunWith(RobolectricTestRunner.class)
public class NetworkUtilsTest {
  private ConnectivityManager connectivityManager;
  private Network network;

  @Before
  public void setUp() {
    connectivityManager = mock(ConnectivityManager.class);
    network = mock(Network.class);
  }

  private void setActiveNetwork(final boolean suspended, final int... transports) {
    final NetworkCapabilities capabilities = ShadowNetworkCapabilities.newInstance();
    for (final int transport : transports) {
      shadowOf(capabilities).addTransportType(transport);
    }
    if (suspended) {
      shadowOf(capabilities).removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_SUSPENDED);
    } else {
      shadowOf(capabilities).addCapability(NetworkCapabilities.NET_CAPABILITY_NOT_SUSPENDED);
    }
    when(connectivityManager.getActiveNetwork()).thenReturn(network);
    when(connectivityManager.getNetworkCapabilities(network)).thenReturn(capabilities);
  }

  private void setActiveNetwork(final int... transports) {
    setActiveNetwork(false, transports);
  }

  private static RouteInfo route(final boolean isDefault, final String gateway) throws Exception {
    final RouteInfo route = mock(RouteInfo.class);
    when(route.isDefaultRoute()).thenReturn(isDefault);
    when(route.getGateway()).thenReturn(InetAddress.getByName(gateway));
    return route;
  }

  @Test
  @Config(sdk = {Build.VERSION_CODES.Q, Config.NEWEST_SDK})
  public void testIsConnected() {
    assertFalse(NetworkUtils.isConnected(null));
    assertFalse(NetworkUtils.isConnected(connectivityManager));

    setActiveNetwork(NetworkCapabilities.TRANSPORT_WIFI);
    assertTrue(NetworkUtils.isConnected(connectivityManager));

    setActiveNetwork(true, NetworkCapabilities.TRANSPORT_CELLULAR);
    assertFalse(NetworkUtils.isConnected(connectivityManager));

    setActiveNetwork(NetworkCapabilities.TRANSPORT_VPN);
    assertFalse(NetworkUtils.isConnected(connectivityManager));
  }

  @Test
  @Config(sdk = {Build.VERSION_CODES.Q, Config.NEWEST_SDK})
  public void testHasActiveNetwork() {
    assertFalse(NetworkUtils.hasActiveNetwork(null));
    assertFalse(NetworkUtils.hasActiveNetwork(connectivityManager));

    when(connectivityManager.getActiveNetwork()).thenReturn(network);
    assertFalse(NetworkUtils.hasActiveNetwork(connectivityManager));

    setActiveNetwork(true, NetworkCapabilities.TRANSPORT_CELLULAR);
    assertTrue(NetworkUtils.hasActiveNetwork(connectivityManager));

    setActiveNetwork(NetworkCapabilities.TRANSPORT_VPN);
    assertFalse(NetworkUtils.hasActiveNetwork(connectivityManager));
  }

  @Test
  @Config(sdk = {Build.VERSION_CODES.Q, Config.NEWEST_SDK})
  public void testGetConnectionType() {
    assertEquals(ConnectionType.NONE, NetworkUtils.getConnectionType(null));
    assertEquals(ConnectionType.NONE, NetworkUtils.getConnectionType(connectivityManager));

    setActiveNetwork(NetworkCapabilities.TRANSPORT_WIFI);
    assertEquals(ConnectionType.WIFI, NetworkUtils.getConnectionType(connectivityManager));

    setActiveNetwork(NetworkCapabilities.TRANSPORT_CELLULAR);
    assertEquals(ConnectionType.CELLULAR, NetworkUtils.getConnectionType(connectivityManager));

    setActiveNetwork(NetworkCapabilities.TRANSPORT_ETHERNET);
    assertEquals(ConnectionType.ETHERNET, NetworkUtils.getConnectionType(connectivityManager));

    setActiveNetwork(NetworkCapabilities.TRANSPORT_BLUETOOTH);
    assertEquals(ConnectionType.BLUETOOTH, NetworkUtils.getConnectionType(connectivityManager));

    setActiveNetwork(
        NetworkCapabilities.TRANSPORT_VPN,
        NetworkCapabilities.TRANSPORT_CELLULAR,
        NetworkCapabilities.TRANSPORT_WIFI);
    assertEquals(ConnectionType.WIFI, NetworkUtils.getConnectionType(connectivityManager));

    setActiveNetwork(NetworkCapabilities.TRANSPORT_VPN, NetworkCapabilities.TRANSPORT_CELLULAR);
    assertEquals(ConnectionType.CELLULAR, NetworkUtils.getConnectionType(connectivityManager));

    setActiveNetwork(
        NetworkCapabilities.TRANSPORT_VPN,
        NetworkCapabilities.TRANSPORT_BLUETOOTH,
        NetworkCapabilities.TRANSPORT_ETHERNET);
    assertEquals(ConnectionType.ETHERNET, NetworkUtils.getConnectionType(connectivityManager));

    setActiveNetwork(NetworkCapabilities.TRANSPORT_VPN, NetworkCapabilities.TRANSPORT_WIFI_AWARE);
    assertEquals(ConnectionType.OTHER, NetworkUtils.getConnectionType(connectivityManager));

    setActiveNetwork(NetworkCapabilities.TRANSPORT_WIFI_AWARE);
    assertEquals(ConnectionType.OTHER, NetworkUtils.getConnectionType(connectivityManager));

    setActiveNetwork(NetworkCapabilities.TRANSPORT_VPN);
    assertEquals(ConnectionType.NONE, NetworkUtils.getConnectionType(connectivityManager));
  }

  @Test
  @Config(sdk = 28)
  @SuppressWarnings("deprecation")
  public void testNetworkInfoBeforeApi29() {
    setActiveNetwork(NetworkCapabilities.TRANSPORT_VPN);
    assertFalse(NetworkUtils.hasActiveNetwork(connectivityManager));
    assertEquals(NetworkStatus.DOWN, NetworkUtils.getNetworkStatus(connectivityManager));
    assertEquals(ConnectionType.NONE, NetworkUtils.getConnectionType(connectivityManager));

    final NetworkInfo info = mock(NetworkInfo.class);
    when(connectivityManager.getActiveNetworkInfo()).thenReturn(info);
    when(info.getType()).thenReturn(ConnectivityManager.TYPE_MOBILE);
    assertTrue(NetworkUtils.hasActiveNetwork(connectivityManager));
    assertEquals(NetworkStatus.DOWN, NetworkUtils.getNetworkStatus(connectivityManager));
    assertEquals(ConnectionType.CELLULAR, NetworkUtils.getConnectionType(connectivityManager));

    when(info.isConnected()).thenReturn(true);
    assertEquals(NetworkStatus.UP, NetworkUtils.getNetworkStatus(connectivityManager));

    when(info.getType()).thenReturn(ConnectivityManager.TYPE_WIMAX);
    assertEquals(ConnectionType.CELLULAR, NetworkUtils.getConnectionType(connectivityManager));

    when(info.getType()).thenReturn(ConnectivityManager.TYPE_WIFI);
    assertEquals(ConnectionType.WIFI, NetworkUtils.getConnectionType(connectivityManager));

    when(info.getType()).thenReturn(ConnectivityManager.TYPE_ETHERNET);
    assertEquals(ConnectionType.ETHERNET, NetworkUtils.getConnectionType(connectivityManager));

    when(info.getType()).thenReturn(ConnectivityManager.TYPE_BLUETOOTH);
    assertEquals(ConnectionType.BLUETOOTH, NetworkUtils.getConnectionType(connectivityManager));

    when(info.getType()).thenReturn(ConnectivityManager.TYPE_VPN);
    assertEquals(ConnectionType.OTHER, NetworkUtils.getConnectionType(connectivityManager));
  }

  @Test
  @Config(sdk = {Build.VERSION_CODES.Q, Config.NEWEST_SDK})
  @SuppressWarnings("deprecation")
  public void testNetworkInfoWhenCapabilitiesThrow() {
    when(connectivityManager.getActiveNetwork()).thenReturn(network);
    when(connectivityManager.getNetworkCapabilities(network))
        .thenThrow(new SecurityException("Package android does not belong to 10123"));
    assertFalse(NetworkUtils.hasActiveNetwork(connectivityManager));
    assertEquals(ConnectionType.NONE, NetworkUtils.getConnectionType(connectivityManager));

    final NetworkInfo info = mock(NetworkInfo.class);
    when(connectivityManager.getActiveNetworkInfo()).thenReturn(info);
    when(info.getType()).thenReturn(ConnectivityManager.TYPE_WIFI);
    when(info.isConnected()).thenReturn(true);
    assertTrue(NetworkUtils.hasActiveNetwork(connectivityManager));
    assertEquals(NetworkStatus.UP, NetworkUtils.getNetworkStatus(connectivityManager));
    assertEquals(ConnectionType.WIFI, NetworkUtils.getConnectionType(connectivityManager));
  }

  @Test
  public void testGetNetworkStatus() {
    assertEquals(NetworkStatus.UNKNOWN, NetworkUtils.getNetworkStatus(null));
    assertEquals(NetworkStatus.DOWN, NetworkUtils.getNetworkStatus(connectivityManager));

    setActiveNetwork(true, NetworkCapabilities.TRANSPORT_CELLULAR);
    assertEquals(NetworkStatus.DOWN, NetworkUtils.getNetworkStatus(connectivityManager));

    setActiveNetwork(NetworkCapabilities.TRANSPORT_CELLULAR);
    assertEquals(NetworkStatus.UP, NetworkUtils.getNetworkStatus(connectivityManager));
  }

  @Test
  public void testGetDefaultIpv4Gateway() throws Exception {
    assertEquals(0, NetworkUtils.getDefaultIpv4Gateway(null));
    assertEquals(0, NetworkUtils.getDefaultIpv4Gateway(connectivityManager));

    when(connectivityManager.getActiveNetwork()).thenReturn(network);
    assertEquals(0, NetworkUtils.getDefaultIpv4Gateway(connectivityManager));

    final LinkProperties linkProperties = mock(LinkProperties.class);
    when(connectivityManager.getLinkProperties(network)).thenReturn(linkProperties);
    final List<RouteInfo> routes =
        Arrays.asList(
            route(true, "fe80::1"),
            route(true, "0.0.0.0"),
            route(false, "10.0.0.1"),
            route(true, "192.168.1.1"));
    when(linkProperties.getRoutes()).thenReturn(routes);
    // DhcpInfo packing: 192.168.1.1 is c0 a8 01 01, first octet in the lowest byte.
    assertEquals(0x0101a8c0, NetworkUtils.getDefaultIpv4Gateway(connectivityManager));

    final List<RouteInfo> notDefault = Arrays.asList(route(false, "10.0.0.1"));
    when(linkProperties.getRoutes()).thenReturn(notDefault);
    assertEquals(0, NetworkUtils.getDefaultIpv4Gateway(connectivityManager));

    when(connectivityManager.getLinkProperties(network))
        .thenThrow(new SecurityException("Package android does not belong to 10123"));
    assertEquals(0, NetworkUtils.getDefaultIpv4Gateway(connectivityManager));
  }
}
