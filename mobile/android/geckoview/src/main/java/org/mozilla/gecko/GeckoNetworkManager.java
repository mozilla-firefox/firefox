/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.gecko;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.DhcpInfo;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Proxy;
import android.net.ProxyInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import org.mozilla.gecko.annotation.WrapForJNI;
import org.mozilla.gecko.util.NetworkUtils;
import org.mozilla.gecko.util.NetworkUtils.ConnectionType;
import org.mozilla.gecko.util.NetworkUtils.NetworkStatus;

/**
 * Provides connection type, link type and general network status (up/down).
 *
 * <p>According to spec of Network Information API version 3, connection types include: bluetooth,
 * cellular, ethernet, none, wifi and other. The objective of providing such general connection is
 * due to some security concerns. In short, we don't want to expose exact network type, especially
 * the cellular network type.
 *
 * <p>Logic is implemented as a state machine, so see the transition matrix to figure out what
 * happens when. This class depends on access to the context, so only use after GeckoAppShell has
 * been initialized.
 */
public class GeckoNetworkManager extends BroadcastReceiver {
  private static final String LOGTAG = "GeckoNetworkManager";
  private static final boolean DEBUG = false;

  // If network configuration and/or status changed, we send details of what changed.
  // If we received a "check out new network state!" intent from the OS but nothing in it looks
  // different, we ignore it. See Bug 1330836 for some relevant details.
  private static final String LINK_DATA_CHANGED = "changed";

  static final long LOST_NETWORK_DELAY_MS = 1000;

  // start() receives the application context from GeckoRuntime.
  @SuppressLint("StaticFieldLeak")
  private static GeckoNetworkManager instance;

  // We hackishly (yet harmlessly, in this case) keep a Context reference passed in via the start
  // method.
  // See context handling notes in handleManagerEvent, and Bug 1277333.
  private Context mContext;

  public static void destroy() {
    if (instance != null) {
      instance.onDestroy();
      instance = null;
    }
  }

  public enum ManagerState {
    OffNoListeners,
    OffWithListeners,
    OnNoListeners,
    OnWithListeners
  }

  public enum ManagerEvent {
    start,
    stop,
    enableNotifications,
    disableNotifications,
    receivedUpdate
  }

  // Whether the current default network uses a private DNS (DNS-over-TLS) resolver. Updated from
  // NetworkCallback#onLinkPropertiesChanged and read from the Gecko thread, hence volatile.
  private static volatile boolean sIsPrivateDnsActive = false;

  private ConnectivityManager.NetworkCallback mNetworkCallback;
  // The network onLost last reported, which the system may still return as the active network
  // until it finishes tearing it down.
  @Nullable private Network mLostNetwork;
  private final Handler mMainHandler = new Handler(Looper.getMainLooper());
  private final Runnable mLostNetworkCheck = this::onDefaultNetworkChanged;

  private ManagerState mCurrentState = ManagerState.OffNoListeners;
  private ConnectionType mCurrentConnectionType = ConnectionType.NONE;
  private ConnectionType mPreviousConnectionType = ConnectionType.NONE;
  private NetworkStatus mCurrentNetworkStatus = NetworkStatus.UNKNOWN;
  private NetworkStatus mPreviousNetworkStatus = NetworkStatus.UNKNOWN;

  private GeckoNetworkManager() {}

  private void onDestroy() {
    handleManagerEvent(ManagerEvent.stop);
  }

  public static GeckoNetworkManager getInstance() {
    if (instance == null) {
      instance = new GeckoNetworkManager();
    }

    return instance;
  }

  public double[] getCurrentInformation() {
    final Context applicationContext = GeckoAppShell.getApplicationContext();
    final ConnectionType connectionType = mCurrentConnectionType;
    return new double[] {
      connectionType.value,
      connectionType == ConnectionType.WIFI ? 1.0 : 0.0,
      connectionType == ConnectionType.WIFI ? defaultGatewayAddress(applicationContext) : 0.0
    };
  }

  @Override
  public void onReceive(final Context aContext, final Intent aIntent) {
    if (aIntent.getAction().equals(Proxy.PROXY_CHANGE_ACTION)) {
      getProxyInfoAndReport(aContext);
      return;
    }

    handleManagerEvent(ManagerEvent.receivedUpdate);
  }

  private void getProxyInfoAndReport(final Context aContext) {
    if (mCurrentState != ManagerState.OnNoListeners
        && mCurrentState != ManagerState.OnWithListeners) {
      return;
    }

    final ConnectivityManager connectivityManager =
        (ConnectivityManager) aContext.getSystemService(Context.CONNECTIVITY_SERVICE);
    if (connectivityManager == null) {
      return;
    }

    final ProxyInfo proxyInfo = connectivityManager.getDefaultProxy();
    if (proxyInfo == null) {
      if (GeckoThread.isRunning()) {
        onProxyChanged("", 0, "", new String[0]);
      } else {
        GeckoThread.queueNativeCall(
            GeckoNetworkManager.class,
            "onProxyChanged",
            String.class,
            "",
            0,
            String.class,
            "",
            String[].class,
            new String[0]);
      }
      return;
    }

    final String host = proxyInfo.getHost();
    final int port = proxyInfo.getPort();
    final String[] exclusionList = proxyInfo.getExclusionList();
    final String pacFileUrl =
        proxyInfo.getPacFileUrl() != null ? proxyInfo.getPacFileUrl().toString() : "";

    if (GeckoThread.isRunning()) {
      onProxyChanged(host, port, pacFileUrl, exclusionList);
    } else {
      GeckoThread.queueNativeCall(
          GeckoNetworkManager.class,
          "onProxyChanged",
          String.class,
          host,
          port,
          String.class,
          pacFileUrl,
          String[].class,
          exclusionList);
    }
  }

  public void start(final Context context) {
    mContext = context;
    handleManagerEvent(ManagerEvent.start);
    getProxyInfoAndReport(context);
  }

  public void stop() {
    handleManagerEvent(ManagerEvent.stop);
  }

  public void enableNotifications() {
    handleManagerEvent(ManagerEvent.enableNotifications);
  }

  public void disableNotifications() {
    handleManagerEvent(ManagerEvent.disableNotifications);
  }

  /**
   * For a given event, figure out the next state, run any transition by-product actions, and switch
   * current state to the next state. If event is invalid for the current state, this is a no-op.
   *
   * @param event Incoming event
   * @return Boolean indicating if transition was performed.
   */
  private synchronized boolean handleManagerEvent(final ManagerEvent event) {
    final ManagerState nextState = getNextState(mCurrentState, event);

    if (DEBUG) {
      Log.d(LOGTAG, "Incoming event " + event + " for state " + mCurrentState + " -> " + nextState);
    }
    if (nextState == null) {
      Log.w(LOGTAG, "Invalid event " + event + " for state " + mCurrentState);
      return false;
    }

    // We're being deliberately careful about handling context here; it's possible that in some
    // rare cases and possibly related to timing of when this is called (seems to be early in the
    // startup phase),
    // GeckoAppShell.getApplicationContext() will be null, and .start() wasn't called yet,
    // so we don't have a local Context reference either. If both of these are true, we have to drop
    // the event.
    // NB: this is hacky (and these checks attempt to isolate the hackiness), and root cause
    // seems to be how this class fits into the larger ecosystem and general flow of events.
    // See Bug 1277333.
    final Context contextForAction;
    if (mContext != null) {
      contextForAction = mContext;
    } else {
      contextForAction = GeckoAppShell.getApplicationContext();
    }

    if (contextForAction == null) {
      Log.w(
          LOGTAG,
          "Context is not available while processing event "
              + event
              + " for state "
              + mCurrentState);
      return false;
    }

    performActionsForStateEvent(contextForAction, mCurrentState, event);
    mCurrentState = nextState;

    return true;
  }

  /**
   * Defines a transition matrix for our state machine. For a given state/event pair, returns
   * nextState.
   *
   * @param currentState Current state against which we have an incoming event
   * @param event Incoming event for which we'd like to figure out the next state
   * @return State into which we should transition as result of given event
   */
  @Nullable
  public static ManagerState getNextState(
      final @NonNull ManagerState currentState, final @NonNull ManagerEvent event) {
    switch (currentState) {
      case OffNoListeners:
        switch (event) {
          case start:
            return ManagerState.OnNoListeners;
          case enableNotifications:
            return ManagerState.OffWithListeners;
          default:
            return null;
        }
      case OnNoListeners:
        switch (event) {
          case stop:
            return ManagerState.OffNoListeners;
          case enableNotifications:
            return ManagerState.OnWithListeners;
          case receivedUpdate:
            return ManagerState.OnNoListeners;
          default:
            return null;
        }
      case OnWithListeners:
        switch (event) {
          case stop:
            return ManagerState.OffWithListeners;
          case disableNotifications:
            return ManagerState.OnNoListeners;
          case receivedUpdate:
            return ManagerState.OnWithListeners;
          default:
            return null;
        }
      case OffWithListeners:
        switch (event) {
          case start:
            return ManagerState.OnWithListeners;
          case disableNotifications:
            return ManagerState.OffNoListeners;
          default:
            return null;
        }
      default:
        throw new IllegalStateException("Unknown current state: " + currentState.name());
    }
  }

  /**
   * For a given state/event combination, run any actions which are by-products of leaving the state
   * because of a given event. Since this is a deterministic state machine, we can easily do that
   * without any additional information.
   *
   * @param currentState State which we are leaving
   * @param event Event which is causing us to leave the state
   */
  private void performActionsForStateEvent(
      final Context context, final ManagerState currentState, final ManagerEvent event) {
    // NB: network state might be queried via getCurrentInformation at any time; pre-rewrite
    // behaviour was
    // that network state was updated whenever enableNotifications was called. To avoid deviating
    // from previous behaviour and causing weird side-effects, we call
    // updateNetworkStateAndConnectionType
    // whenever notifications are enabled.
    switch (currentState) {
      case OffNoListeners:
        if (event == ManagerEvent.start) {
          updateNetworkStateAndConnectionType(context);
          registerBroadcastReceiver(context, this);
        }
        if (event == ManagerEvent.enableNotifications) {
          updateNetworkStateAndConnectionType(context);
        }
        break;
      case OnNoListeners:
        if (event == ManagerEvent.receivedUpdate) {
          updateNetworkStateAndConnectionType(context);
          sendNetworkStateToListeners(context);
        }
        if (event == ManagerEvent.enableNotifications) {
          updateNetworkStateAndConnectionType(context);
          registerBroadcastReceiver(context, this);
        }
        if (event == ManagerEvent.stop) {
          unregisterBroadcastReceiver(context, this);
        }
        break;
      case OnWithListeners:
        if (event == ManagerEvent.receivedUpdate) {
          updateNetworkStateAndConnectionType(context);
          sendNetworkStateToListeners(context);
        }
        if (event == ManagerEvent.stop) {
          unregisterBroadcastReceiver(context, this);
        }
        /* no-op event: ManagerEvent.disableNotifications */
        break;
      case OffWithListeners:
        if (event == ManagerEvent.start) {
          registerBroadcastReceiver(context, this);
        }
        /* no-op event: ManagerEvent.disableNotifications */
        break;
      default:
        throw new IllegalStateException("Unknown current state: " + currentState.name());
    }
  }

  /** Update current network state and connection types. */
  private void updateNetworkStateAndConnectionType(final Context context) {
    final ConnectivityManager connectivityManager =
        (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
    // Type/status getters below all have a defined behaviour for when connectivityManager == null
    if (connectivityManager == null) {
      Log.e(LOGTAG, "ConnectivityManager does not exist.");
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
        && mLostNetwork != null
        && connectivityManager != null
        && mLostNetwork.equals(connectivityManager.getActiveNetwork())) {
      mCurrentConnectionType = ConnectionType.NONE;
      mCurrentNetworkStatus = NetworkStatus.DOWN;
    } else {
      mCurrentConnectionType = NetworkUtils.getConnectionType(connectivityManager);
      mCurrentNetworkStatus = NetworkUtils.getNetworkStatus(connectivityManager);
    }
    if (DEBUG) {
      Log.d(LOGTAG, "New network state: " + mCurrentNetworkStatus + ", " + mCurrentConnectionType);
    }
  }

  @WrapForJNI(dispatchTo = "gecko")
  private static native void onConnectionChanged(
      int type, String linkType, boolean isWifi, int gateway);

  @WrapForJNI(dispatchTo = "gecko")
  private static native void onStatusChanged(String status);

  @WrapForJNI(dispatchTo = "gecko")
  private static native void onProxyChanged(
      String host, int port, String pacFileUrl, String[] exclusionList);

  /**
   * Whether the current default network uses a private DNS (DNS-over-TLS) resolver. This is kept up
   * to date via NetworkCallback#onLinkPropertiesChanged, as the value can change over time (for
   * instance while the private DNS server name is being resolved).
   */
  @WrapForJNI(calledFrom = "gecko")
  private static boolean isPrivateDnsActive() {
    return sIsPrivateDnsActive;
  }

  /** Send current network state and connection type to whomever is listening. */
  private void sendNetworkStateToListeners(final Context context) {
    final boolean connectionTypeChanged = mCurrentConnectionType != mPreviousConnectionType;
    if (connectionTypeChanged) {
      mPreviousConnectionType = mCurrentConnectionType;

      final boolean isWifi = mCurrentConnectionType == ConnectionType.WIFI;
      final int gateway = !isWifi ? 0 : defaultGatewayAddress(context);

      if (GeckoThread.isRunning()) {
        onConnectionChanged(
            mCurrentConnectionType.value, mCurrentConnectionType.linkType, isWifi, gateway);
      } else {
        GeckoThread.queueNativeCall(
            GeckoNetworkManager.class,
            "onConnectionChanged",
            mCurrentConnectionType.value,
            String.class,
            mCurrentConnectionType.linkType,
            isWifi,
            gateway);
      }
    }

    // If neither network status nor network configuration changed, do nothing.
    if (mCurrentNetworkStatus == mPreviousNetworkStatus && !connectionTypeChanged) {
      return;
    }

    // If network status remains the same, send "changed". Otherwise, send new network status.
    // See Bug 1330836 for relevant details.
    final String status;
    if (mCurrentNetworkStatus == mPreviousNetworkStatus) {
      status = LINK_DATA_CHANGED;
    } else {
      mPreviousNetworkStatus = mCurrentNetworkStatus;
      status = mCurrentNetworkStatus.value;
    }

    if (GeckoThread.isRunning()) {
      onStatusChanged(status);
    } else {
      GeckoThread.queueNativeCall(
          GeckoNetworkManager.class, "onStatusChanged", String.class, status);
    }
  }

  /** Stop listening for network state updates. */
  private void unregisterBroadcastReceiver(
      final Context context, final BroadcastReceiver receiver) {
    context.unregisterReceiver(receiver);
    unregisterNetworkCallback(context);
    mMainHandler.removeCallbacksAndMessages(null);
  }

  /** Start listening for network state updates. */
  private void registerBroadcastReceiver(final Context context, final BroadcastReceiver receiver) {
    final IntentFilter filter = new IntentFilter(Proxy.PROXY_CHANGE_ACTION);
    // The default network callback misses VPN and suspension changes before Android 10, and gives
    // nothing if it can't be registered.
    if (!registerNetworkCallback(context) || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      @SuppressWarnings("deprecation")
      final String connectivityAction = ConnectivityManager.CONNECTIVITY_ACTION;
      filter.addAction(connectivityAction);
    }
    context.registerReceiver(receiver, filter);
    // The default network callback stays silent while there is no default network, so report the
    // initial state once.
    mMainHandler.post(this::onDefaultNetworkChanged);
  }

  private void onDefaultNetworkChanged() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      handleManagerEvent(ManagerEvent.receivedUpdate);
    }
  }

  /**
   * Start listening for changes to the default network. Callbacks run on the main thread, where
   * broadcasts are delivered too. Returns whether a callback is registered.
   */
  private boolean registerNetworkCallback(final Context context) {
    if (mNetworkCallback != null) {
      return true;
    }

    final ConnectivityManager connectivityManager =
        (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
    if (connectivityManager == null) {
      return false;
    }

    final ConnectivityManager.NetworkCallback callback =
        new ConnectivityManager.NetworkCallback() {
          @Override
          public void onCapabilitiesChanged(
              @NonNull final Network network,
              @NonNull final NetworkCapabilities networkCapabilities) {
            // Network IDs are eventually reused.
            mLostNetwork = null;
            // Most changes, such as to signal strength or bandwidth, don't change what is reported.
            if (NetworkUtils.getConnectionTypeFromCapabilities(networkCapabilities)
                    == mCurrentConnectionType
                && NetworkUtils.getNetworkStatusFromCapabilities(networkCapabilities)
                    == mCurrentNetworkStatus) {
              return;
            }
            onDefaultNetworkChanged();
          }

          @Override
          public void onLinkPropertiesChanged(
              @NonNull final Network network, @NonNull final LinkProperties linkProperties) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
              updatePrivateDnsState(linkProperties.isPrivateDnsActive());
            }
          }

          @Override
          public void onBlockedStatusChanged(
              @NonNull final Network network, final boolean blocked) {
            onDefaultNetworkChanged();
          }

          @Override
          public void onLost(@NonNull final Network network) {
            updatePrivateDnsState(false);
            mLostNetwork = network;
            // onLost comes before the replacement network's callbacks, which can arrive tens of
            // milliseconds later.
            mMainHandler.removeCallbacks(mLostNetworkCheck);
            mMainHandler.postDelayed(mLostNetworkCheck, LOST_NETWORK_DELAY_MS);
          }
        };

    try {
      connectivityManager.registerDefaultNetworkCallback(callback, mMainHandler);
      mNetworkCallback = callback;
      return true;
    } catch (final RuntimeException e) {
      // registerDefaultNetworkCallback can throw if too many callbacks are already registered.
      Log.e(LOGTAG, "Failed to register default network callback", e);
      return false;
    }
  }

  /** Stop listening for default network changes. This is a no-op if no callback is registered. */
  private void unregisterNetworkCallback(final Context context) {
    if (mNetworkCallback == null) {
      return;
    }

    final ConnectivityManager connectivityManager =
        (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
    if (connectivityManager != null) {
      try {
        connectivityManager.unregisterNetworkCallback(mNetworkCallback);
      } catch (final RuntimeException e) {
        // The callback was not registered.
      }
    }
    mNetworkCallback = null;
    mLostNetwork = null;
  }

  /**
   * Update the cached private DNS state and, if it changed, notify Gecko so that network-dependent
   * heuristics (such as DoH autoselect) are re-evaluated.
   */
  private void updatePrivateDnsState(final boolean isActive) {
    if (isActive == sIsPrivateDnsActive) {
      return;
    }
    sIsPrivateDnsActive = isActive;

    if (GeckoThread.isRunning()) {
      onStatusChanged(LINK_DATA_CHANGED);
    } else {
      GeckoThread.queueNativeCall(
          GeckoNetworkManager.class, "onStatusChanged", String.class, LINK_DATA_CHANGED);
    }
  }

  private static int defaultGatewayAddress(final Context context) {
    if (context == null) {
      return 0;
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      return wifiDhcpGatewayAddress(context);
    }
    // getDhcpInfo() needs ACCESS_WIFI_STATE but LinkProperties doesn't. Keep reporting no gateway
    // without it, so nsHttpHandler::TickleWifi stays off in apps that never had it.
    if (context.checkSelfPermission(Manifest.permission.ACCESS_WIFI_STATE)
        != PackageManager.PERMISSION_GRANTED) {
      return 0;
    }
    return NetworkUtils.getDefaultIpv4Gateway(
        (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE));
  }

  // The gateway source before Android 10, like NetworkInfo for the rest of the network state.
  private static int wifiDhcpGatewayAddress(final Context context) {
    try {
      final WifiManager mgr =
          (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
      if (mgr == null) {
        return 0;
      }

      @SuppressWarnings("deprecation")
      final DhcpInfo d = mgr.getDhcpInfo();
      if (d == null) {
        return 0;
      }

      return d.gateway;

    } catch (final Exception ex) {
      // getDhcpInfo() is not documented to require any permissions, but on some devices
      // requires android.permission.ACCESS_WIFI_STATE. Just catch the generic exception
      // here and returning 0. Not logging because this could be noisy.
      return 0;
    }
  }
}
