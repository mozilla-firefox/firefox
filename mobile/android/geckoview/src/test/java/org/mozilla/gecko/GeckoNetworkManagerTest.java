/* Any copyright is dedicated to the Public Domain.
http://creativecommons.org/publicdomain/zero/1.0/ */

package org.mozilla.gecko;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.robolectric.Shadows.shadowOf;

import android.Manifest;
import android.content.Context;
import android.content.ContextWrapper;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.DhcpInfo;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.net.RouteInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import java.lang.reflect.Method;
import java.net.InetAddress;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.mockito.ArgumentCaptor;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowLog;
import org.robolectric.shadows.ShadowNetworkCapabilities;
import org.robolectric.shadows.ShadowNetworkInfo;
import org.robolectric.util.ReflectionHelpers;

@RunWith(RobolectricTestRunner.class)
public class GeckoNetworkManagerTest {
  private Context mContext;
  private Context mApplicationContext;

  @Before
  public void setUp() {
    mContext = RuntimeEnvironment.getApplication();
    mApplicationContext = GeckoAppShell.getApplicationContext();
    GeckoThread.getNativeQueue().mQueue.clear();
  }

  @After
  public void tearDown() {
    GeckoNetworkManager.destroy();
    GeckoAppShell.setApplicationContext(mApplicationContext);
    ReflectionHelpers.setStaticField(GeckoNetworkManager.class, "sIsPrivateDnsActive", false);
  }

  private static List<List<Object>> queuedCalls(final String name) {
    final List<List<Object>> calls = new ArrayList<>();
    for (final Object call : GeckoThread.getNativeQueue().mQueue) {
      final Method method = ReflectionHelpers.getField(call, "method");
      if (method.getName().equals(name)) {
        final Object[] args = ReflectionHelpers.getField(call, "args");
        calls.add(Arrays.asList(args));
      }
    }
    return calls;
  }

  @Test
  public void startWithoutNetworkReportsDown() {
    mockConnectivityManager();
    start();

    assertEquals(statuses("down"), queuedCalls("onStatusChanged"));
  }

  private ConnectivityManager mockConnectivityManager() {
    final ConnectivityManager connectivityManager = mock(ConnectivityManager.class);
    mContext =
        new ContextWrapper(mContext) {
          @Override
          public Object getSystemService(final String name) {
            return Context.CONNECTIVITY_SERVICE.equals(name)
                ? connectivityManager
                : super.getSystemService(name);
          }
        };
    return connectivityManager;
  }

  private static Network setActiveNetwork(
      final ConnectivityManager connectivityManager, final int transport) {
    final Network network = mock(Network.class);
    final NetworkCapabilities capabilities = ShadowNetworkCapabilities.newInstance();
    shadowOf(capabilities).addTransportType(transport);
    shadowOf(capabilities).addCapability(NetworkCapabilities.NET_CAPABILITY_NOT_SUSPENDED);
    when(connectivityManager.getActiveNetwork()).thenReturn(network);
    when(connectivityManager.getNetworkCapabilities(network)).thenReturn(capabilities);
    return network;
  }

  private static ConnectivityManager.NetworkCallback registeredCallback(
      final ConnectivityManager connectivityManager) {
    final ArgumentCaptor<ConnectivityManager.NetworkCallback> callback =
        ArgumentCaptor.forClass(ConnectivityManager.NetworkCallback.class);
    final ArgumentCaptor<Handler> handler = ArgumentCaptor.forClass(Handler.class);
    verify(connectivityManager)
        .registerDefaultNetworkCallback(callback.capture(), handler.capture());
    assertEquals(Looper.getMainLooper(), handler.getValue().getLooper());
    return callback.getValue();
  }

  private void start() {
    GeckoNetworkManager.getInstance().start(mContext);
    shadowOf(Looper.getMainLooper()).idle();
  }

  private void sendConnectivityAction() {
    @SuppressWarnings("deprecation")
    final String connectivityAction = ConnectivityManager.CONNECTIVITY_ACTION;
    RuntimeEnvironment.getApplication().sendBroadcast(new Intent(connectivityAction));
    shadowOf(Looper.getMainLooper()).idle();
  }

  private static void waitForLostNetworkCheck() {
    shadowOf(Looper.getMainLooper())
        .idleFor(Duration.ofMillis(GeckoNetworkManager.LOST_NETWORK_DELAY_MS));
  }

  private static List<List<Object>> statuses(final String... statuses) {
    final List<List<Object>> calls = new ArrayList<>();
    for (final String status : statuses) {
      calls.add(Collections.singletonList(status));
    }
    return calls;
  }

  private static LinkProperties defaultRouteVia(final String gateway) throws Exception {
    final RouteInfo route = mock(RouteInfo.class);
    when(route.isDefaultRoute()).thenReturn(true);
    when(route.getGateway()).thenReturn(InetAddress.getByName(gateway));
    final LinkProperties linkProperties = mock(LinkProperties.class);
    when(linkProperties.getRoutes()).thenReturn(Collections.singletonList(route));
    return linkProperties;
  }

  @Test
  @Config(sdk = {Build.VERSION_CODES.Q, Config.NEWEST_SDK})
  public void defaultRouteGatewayNeedsWifiStatePermission() throws Exception {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network network =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    final LinkProperties linkProperties = defaultRouteVia("192.168.1.1");
    when(connectivityManager.getLinkProperties(network)).thenReturn(linkProperties);
    GeckoAppShell.setApplicationContext(mContext);

    start();

    assertEquals(0, (int) GeckoNetworkManager.getInstance().getCurrentInformation()[2]);
  }

  @Test
  @Config(sdk = {Build.VERSION_CODES.Q, Config.NEWEST_SDK})
  public void onlyWifiReportsDefaultRouteGateway() throws Exception {
    shadowOf(RuntimeEnvironment.getApplication())
        .grantPermissions(Manifest.permission.ACCESS_WIFI_STATE);
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network network =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    final LinkProperties linkProperties = defaultRouteVia("192.168.1.1");
    when(connectivityManager.getLinkProperties(network)).thenReturn(linkProperties);
    GeckoAppShell.setApplicationContext(mContext);

    start();
    assertEquals(0x0101a8c0, (int) GeckoNetworkManager.getInstance().getCurrentInformation()[2]);
    final Network cellular =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_CELLULAR);
    when(connectivityManager.getLinkProperties(cellular)).thenReturn(linkProperties);
    registeredCallback(connectivityManager)
        .onCapabilitiesChanged(cellular, connectivityManager.getNetworkCapabilities(cellular));
    shadowOf(Looper.getMainLooper()).idle();

    assertEquals(
        Arrays.asList(
            Arrays.<Object>asList(3, "wifi", true, 0x0101a8c0),
            Arrays.<Object>asList(0, "mobile", false, 0)),
        queuedCalls("onConnectionChanged"));
  }

  @Test
  @Config(sdk = {Build.VERSION_CODES.Q, Config.NEWEST_SDK})
  public void connectivityActionIgnoredWithNetworkCallback() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    start();

    setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_CELLULAR);
    sendConnectivityAction();

    assertEquals(statuses("up"), queuedCalls("onStatusChanged"));
  }

  @Test
  public void unchangedCapabilitiesSkipUpdate() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network network =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    start();
    final ConnectivityManager.NetworkCallback callback = registeredCallback(connectivityManager);
    clearInvocations(connectivityManager);

    callback.onCapabilitiesChanged(network, connectivityManager.getNetworkCapabilities(network));
    shadowOf(Looper.getMainLooper()).idle();

    verify(connectivityManager, never()).getActiveNetwork();
  }

  @Test
  public void suspendedNetworkReportsDown() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network network =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_CELLULAR);
    start();

    final NetworkCapabilities suspended = ShadowNetworkCapabilities.newInstance();
    shadowOf(suspended).addTransportType(NetworkCapabilities.TRANSPORT_CELLULAR);
    shadowOf(suspended).removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_SUSPENDED);
    when(connectivityManager.getNetworkCapabilities(network)).thenReturn(suspended);
    registeredCallback(connectivityManager).onCapabilitiesChanged(network, suspended);
    shadowOf(Looper.getMainLooper()).idle();

    assertEquals(statuses("up", "down"), queuedCalls("onStatusChanged"));
  }

  @Test
  public void lostNetworkStillActiveReportsDown() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network lost = setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    start();
    final ConnectivityManager.NetworkCallback callback = registeredCallback(connectivityManager);

    callback.onLost(lost);
    waitForLostNetworkCheck();
    final Network replacement =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    callback.onCapabilitiesChanged(
        replacement, connectivityManager.getNetworkCapabilities(replacement));
    shadowOf(Looper.getMainLooper()).idle();

    assertEquals(statuses("up", "down", "up"), queuedCalls("onStatusChanged"));
  }

  @Test
  public void reusedNetworkIdReportsUp() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network network =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    start();
    final ConnectivityManager.NetworkCallback callback = registeredCallback(connectivityManager);

    callback.onLost(network);
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(40));
    callback.onCapabilitiesChanged(network, connectivityManager.getNetworkCapabilities(network));
    waitForLostNetworkCheck();

    assertEquals(statuses("up"), queuedCalls("onStatusChanged"));
  }

  @Test
  public void lostNetworkAlreadyReplacedReportsReplacement() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network lost = setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    start();

    setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_CELLULAR);
    registeredCallback(connectivityManager).onLost(lost);
    waitForLostNetworkCheck();

    assertEquals(statuses("up", "changed"), queuedCalls("onStatusChanged"));
    assertEquals(
        Arrays.asList(
            Arrays.<Object>asList(3, "wifi", true, 0),
            Arrays.<Object>asList(0, "mobile", false, 0)),
        queuedCalls("onConnectionChanged"));
  }

  private void switchFromWifiWithinDelay(final int transport) {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network lost = setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    start();
    final ConnectivityManager.NetworkCallback callback = registeredCallback(connectivityManager);

    callback.onLost(lost);
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(40));
    final Network replacement = setActiveNetwork(connectivityManager, transport);
    callback.onCapabilitiesChanged(
        replacement, connectivityManager.getNetworkCapabilities(replacement));
    waitForLostNetworkCheck();
  }

  @Test
  public void replacementWithinDelayReportsChanged() {
    switchFromWifiWithinDelay(NetworkCapabilities.TRANSPORT_CELLULAR);
    assertEquals(statuses("up", "changed"), queuedCalls("onStatusChanged"));
  }

  @Test
  public void sameStateReplacementWithinDelayReportsNothing() {
    switchFromWifiWithinDelay(NetworkCapabilities.TRANSPORT_WIFI);
    assertEquals(statuses("up"), queuedCalls("onStatusChanged"));
  }

  @Test
  public void secondLossWaitsItsOwnDelay() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network wifi = setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    start();
    final ConnectivityManager.NetworkCallback callback = registeredCallback(connectivityManager);

    callback.onLost(wifi);
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(40));
    final Network cellular =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_CELLULAR);
    callback.onCapabilitiesChanged(cellular, connectivityManager.getNetworkCapabilities(cellular));
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(900));
    callback.onLost(cellular);
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(100));
    final Network next = setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    callback.onCapabilitiesChanged(next, connectivityManager.getNetworkCapabilities(next));
    waitForLostNetworkCheck();

    assertEquals(statuses("up", "changed", "changed"), queuedCalls("onStatusChanged"));
  }

  @Test
  public void blockedNetworkReportsNone() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network network =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    start();

    when(connectivityManager.getActiveNetwork()).thenReturn(null);
    registeredCallback(connectivityManager).onBlockedStatusChanged(network, true);
    shadowOf(Looper.getMainLooper()).idle();

    assertEquals(statuses("up", "down"), queuedCalls("onStatusChanged"));
    assertEquals(
        Arrays.asList(
            Arrays.<Object>asList(3, "wifi", true, 0),
            Arrays.<Object>asList(5, "unknown", false, 0)),
        queuedCalls("onConnectionChanged"));
  }

  @Test
  public void connectivityActionReportsWithoutNetworkCallback() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    doThrow(new RuntimeException())
        .when(connectivityManager)
        .registerDefaultNetworkCallback(any(), any());
    start();

    setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    sendConnectivityAction();

    assertEquals(statuses("down", "up"), queuedCalls("onStatusChanged"));
  }

  @Test
  public void stopUnregistersAndDropsPendingReport() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network network =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    GeckoNetworkManager.getInstance().start(mContext);
    registeredCallback(connectivityManager).onLost(network);
    GeckoNetworkManager.getInstance().stop();
    waitForLostNetworkCheck();

    assertEquals(Collections.emptyList(), queuedCalls("onStatusChanged"));
    for (final ShadowLog.LogItem item : ShadowLog.getLogsForTag("GeckoNetworkManager")) {
      assertFalse(item.msg, item.msg.startsWith("Invalid event"));
    }
    final ConnectivityManager.NetworkCallback callback = registeredCallback(connectivityManager);
    verify(connectivityManager).unregisterNetworkCallback(callback);
  }

  @Test
  public void restartForgetsLostNetwork() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network network =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    start();
    registeredCallback(connectivityManager).onLost(network);
    GeckoNetworkManager.getInstance().stop();
    start();

    assertEquals(statuses("up"), queuedCalls("onStatusChanged"));
  }

  @Test
  public void restartRegistersAgain() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    start();
    GeckoNetworkManager.getInstance().stop();
    start();

    final ArgumentCaptor<ConnectivityManager.NetworkCallback> callback =
        ArgumentCaptor.forClass(ConnectivityManager.NetworkCallback.class);
    verify(connectivityManager, times(2)).registerDefaultNetworkCallback(callback.capture(), any());
    final Network cellular =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_CELLULAR);
    callback
        .getValue()
        .onCapabilitiesChanged(cellular, connectivityManager.getNetworkCapabilities(cellular));
    shadowOf(Looper.getMainLooper()).idle();

    assertEquals(statuses("up", "changed"), queuedCalls("onStatusChanged"));
  }

  @Test
  public void lostNetworkClearsPrivateDns() {
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network network =
        setActiveNetwork(connectivityManager, NetworkCapabilities.TRANSPORT_WIFI);
    start();
    final ConnectivityManager.NetworkCallback callback = registeredCallback(connectivityManager);
    final LinkProperties linkProperties = mock(LinkProperties.class);
    when(linkProperties.isPrivateDnsActive()).thenReturn(true);

    callback.onLinkPropertiesChanged(network, linkProperties);
    assertTrue(ReflectionHelpers.callStaticMethod(GeckoNetworkManager.class, "isPrivateDnsActive"));
    callback.onLost(network);
    assertFalse(
        ReflectionHelpers.callStaticMethod(GeckoNetworkManager.class, "isPrivateDnsActive"));
    assertEquals(statuses("up", "changed", "changed"), queuedCalls("onStatusChanged"));
  }

  @Test
  @Config(sdk = 28)
  public void lostNetworkIgnoredBeforeApi29() {
    @SuppressWarnings("deprecation")
    final NetworkInfo info =
        ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED,
            ConnectivityManager.TYPE_WIFI,
            0,
            true,
            NetworkInfo.State.CONNECTED);
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    final Network network = mock(Network.class);
    when(connectivityManager.getActiveNetwork()).thenReturn(network);
    when(connectivityManager.getActiveNetworkInfo()).thenReturn(info);
    start();

    registeredCallback(connectivityManager).onLost(network);
    sendConnectivityAction();

    assertEquals(statuses("up"), queuedCalls("onStatusChanged"));
  }

  @Test
  @Config(sdk = 28)
  public void connectivityActionReportsBeforeApi29() {
    @SuppressWarnings("deprecation")
    final NetworkInfo info =
        ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED,
            ConnectivityManager.TYPE_WIFI,
            0,
            true,
            NetworkInfo.State.CONNECTED);
    final DhcpInfo dhcpInfo = new DhcpInfo();
    dhcpInfo.gateway = 0x0101a8c0;
    shadowOf(mContext.getSystemService(WifiManager.class)).setDhcpInfo(dhcpInfo);
    final ConnectivityManager connectivityManager = mockConnectivityManager();
    when(connectivityManager.getActiveNetworkInfo()).thenReturn(info);
    start();
    registeredCallback(connectivityManager)
        .onCapabilitiesChanged(mock(Network.class), ShadowNetworkCapabilities.newInstance());
    shadowOf(Looper.getMainLooper()).idle();
    assertEquals(Collections.emptyList(), queuedCalls("onStatusChanged"));

    sendConnectivityAction();
    assertEquals(statuses("up"), queuedCalls("onStatusChanged"));
    assertEquals(
        Collections.singletonList(Arrays.<Object>asList(3, "wifi", true, 0x0101a8c0)),
        queuedCalls("onConnectionChanged"));
  }
}
