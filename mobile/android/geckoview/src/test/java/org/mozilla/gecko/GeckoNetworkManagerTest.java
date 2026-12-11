/* Any copyright is dedicated to the Public Domain.
http://creativecommons.org/publicdomain/zero/1.0/ */

package org.mozilla.gecko;

import static org.junit.Assert.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.robolectric.Shadows.shadowOf;

import android.content.Context;
import android.content.ContextWrapper;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.DhcpInfo;
import android.net.NetworkInfo;
import android.net.wifi.WifiManager;
import android.os.Looper;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowNetworkInfo;
import org.robolectric.util.ReflectionHelpers;

@RunWith(RobolectricTestRunner.class)
public class GeckoNetworkManagerTest {
  private Context mContext;

  @Before
  public void setUp() {
    mContext = RuntimeEnvironment.getApplication();
    GeckoThread.getNativeQueue().mQueue.clear();
  }

  @After
  public void tearDown() {
    GeckoNetworkManager.destroy();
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

  private static List<List<Object>> statuses(final String... statuses) {
    final List<List<Object>> calls = new ArrayList<>();
    for (final String status : statuses) {
      calls.add(Collections.singletonList(status));
    }
    return calls;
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
    assertEquals(Collections.emptyList(), queuedCalls("onStatusChanged"));

    sendConnectivityAction();
    assertEquals(statuses("up"), queuedCalls("onStatusChanged"));
    assertEquals(
        Collections.singletonList(Arrays.<Object>asList(3, "wifi", true, 0x0101a8c0)),
        queuedCalls("onConnectionChanged"));
  }
}
