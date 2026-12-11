/* Any copyright is dedicated to the Public Domain.
http://creativecommons.org/publicdomain/zero/1.0/ */

package org.mozilla.gecko.util;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.mozilla.gecko.util.NetworkUtils.ConnectionType;
import org.mozilla.gecko.util.NetworkUtils.NetworkStatus;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowConnectivityManager;
import org.robolectric.shadows.ShadowNetworkInfo;

@RunWith(RobolectricTestRunner.class)
public class NetworkUtilsTest {
  private ConnectivityManager connectivityManager;
  private ShadowConnectivityManager shadowConnectivityManager;

  @Before
  public void setUp() {
    connectivityManager =
        (ConnectivityManager)
            RuntimeEnvironment.application.getSystemService(Context.CONNECTIVITY_SERVICE);

    // Not using Shadows.shadowOf(connectivityManager) because of Robolectric bug when using API23+
    // See: https://github.com/robolectric/robolectric/issues/1862
    shadowConnectivityManager = (ShadowConnectivityManager) Shadow.extract(connectivityManager);
  }

  @Test
  public void testIsConnected() throws Exception {
    assertFalse(NetworkUtils.isConnected((ConnectivityManager) null));

    shadowConnectivityManager.setActiveNetworkInfo(null);
    assertFalse(NetworkUtils.isConnected(connectivityManager));

    shadowConnectivityManager.setActiveNetworkInfo(
        ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED, ConnectivityManager.TYPE_WIFI, 0, true, true));
    assertTrue(NetworkUtils.isConnected(connectivityManager));

    shadowConnectivityManager.setActiveNetworkInfo(
        ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.DISCONNECTED, ConnectivityManager.TYPE_WIFI, 0, true, false));
    assertFalse(NetworkUtils.isConnected(connectivityManager));
  }

  @Test
  public void testGetConnectionType() {
    shadowConnectivityManager.setActiveNetworkInfo(null);
    assertEquals(ConnectionType.NONE, NetworkUtils.getConnectionType(connectivityManager));
    assertEquals(ConnectionType.NONE, NetworkUtils.getConnectionType(null));

    shadowConnectivityManager.setActiveNetworkInfo(
        ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED, ConnectivityManager.TYPE_VPN, 0, true, true));
    assertEquals(ConnectionType.OTHER, NetworkUtils.getConnectionType(connectivityManager));

    shadowConnectivityManager.setActiveNetworkInfo(
        ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED, ConnectivityManager.TYPE_WIFI, 0, true, true));
    assertEquals(ConnectionType.WIFI, NetworkUtils.getConnectionType(connectivityManager));

    shadowConnectivityManager.setActiveNetworkInfo(
        ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED, ConnectivityManager.TYPE_MOBILE, 0, true, true));
    assertEquals(ConnectionType.CELLULAR, NetworkUtils.getConnectionType(connectivityManager));

    shadowConnectivityManager.setActiveNetworkInfo(
        ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED, ConnectivityManager.TYPE_ETHERNET, 0, true, true));
    assertEquals(ConnectionType.ETHERNET, NetworkUtils.getConnectionType(connectivityManager));

    shadowConnectivityManager.setActiveNetworkInfo(
        ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED,
            ConnectivityManager.TYPE_BLUETOOTH,
            0,
            true,
            true));
    assertEquals(ConnectionType.BLUETOOTH, NetworkUtils.getConnectionType(connectivityManager));

    shadowConnectivityManager.setActiveNetworkInfo(
        ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED, ConnectivityManager.TYPE_WIMAX, 0, true, true));
    assertEquals(ConnectionType.CELLULAR, NetworkUtils.getConnectionType(connectivityManager));
  }

  @Test
  @Config(sdk = 28)
  @SuppressWarnings("deprecation")
  public void testNetworkInfoBeforeApi29() {
    final ConnectivityManager connectivityManager = mock(ConnectivityManager.class);
    assertEquals(NetworkStatus.DOWN, NetworkUtils.getNetworkStatus(connectivityManager));
    assertEquals(ConnectionType.NONE, NetworkUtils.getConnectionType(connectivityManager));

    final NetworkInfo info = mock(NetworkInfo.class);
    when(connectivityManager.getActiveNetworkInfo()).thenReturn(info);
    when(info.getType()).thenReturn(ConnectivityManager.TYPE_MOBILE);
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
  public void testGetNetworkStatus() {
    assertEquals(NetworkStatus.UNKNOWN, NetworkUtils.getNetworkStatus(null));

    shadowConnectivityManager.setActiveNetworkInfo(null);
    assertEquals(NetworkStatus.DOWN, NetworkUtils.getNetworkStatus(connectivityManager));

    shadowConnectivityManager.setActiveNetworkInfo(
        ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTING, ConnectivityManager.TYPE_MOBILE, 0, true, false));
    assertEquals(NetworkStatus.DOWN, NetworkUtils.getNetworkStatus(connectivityManager));

    shadowConnectivityManager.setActiveNetworkInfo(
        ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED, ConnectivityManager.TYPE_MOBILE, 0, true, true));
    assertEquals(NetworkStatus.UP, NetworkUtils.getNetworkStatus(connectivityManager));
  }
}
