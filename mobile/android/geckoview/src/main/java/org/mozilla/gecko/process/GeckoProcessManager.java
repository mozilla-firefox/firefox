/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.gecko.process;

import android.os.DeadObjectException;
import android.os.IBinder;
import android.os.ParcelFileDescriptor;
import android.os.RemoteException;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.collection.ArrayMap;
import androidx.collection.ArraySet;
import androidx.collection.SimpleArrayMap;
import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;
import org.mozilla.gecko.CrashReport;
import org.mozilla.gecko.EventDispatcher;
import org.mozilla.gecko.GeckoAppShell;
import org.mozilla.gecko.GeckoThread;
import org.mozilla.gecko.IGeckoEditableChild;
import org.mozilla.gecko.IGeckoEditableParent;
import org.mozilla.gecko.annotation.WrapForJNI;
import org.mozilla.gecko.gfx.CompositorSurfaceManager;
import org.mozilla.gecko.gfx.ISurfaceAllocator;
import org.mozilla.gecko.gfx.RemoteSurfaceAllocator;
import org.mozilla.gecko.mozglue.JNIObject;
import org.mozilla.gecko.process.ServiceAllocator.PriorityLevel;
import org.mozilla.gecko.util.GeckoBundle;
import org.mozilla.gecko.util.XPCOMEventTarget;
import org.mozilla.geckoview.BuildConfig;
import org.mozilla.geckoview.GeckoResult;
import org.mozilla.geckoview.GeckoRuntime;

public final class GeckoProcessManager {
  private static final String LOGTAG = "GeckoProcessManager";
  private static final GeckoProcessManager INSTANCE = new GeckoProcessManager();
  private static final int INVALID_PID = 0;

  /** For Preload process that doesn't start Gecko */
  private static final int PRELOAD_CHILD_ID = -1;

  // This id univocally identifies the current process manager instance
  private final String mInstanceId;

  private boolean mIsolatedProcess = false;
  private boolean mAppZygote = false;
  private volatile boolean mIsolatedGmp = false;

  public static GeckoProcessManager getInstance() {
    return INSTANCE;
  }

  @WrapForJNI(calledFrom = "gecko")
  private static void setEditableChildParent(
      final IGeckoEditableChild child, final IGeckoEditableParent parent) {
    try {
      child.transferParent(parent);
    } catch (final RemoteException e) {
      Log.e(LOGTAG, "Cannot set parent", e);
    }
  }

  @WrapForJNI(stubName = "GetEditableParent", dispatchTo = "gecko")
  private static native void nativeGetEditableParent(
      IGeckoEditableChild child, int contentId, long tabId);

  /** The IProcessManager implementation handed to an individual child process. */
  private static final class ProcessManagerProxy extends IProcessManager.Stub {
    private final ChildConnection mConnection;
    private boolean mCrashReported;

    ProcessManagerProxy(@NonNull final ChildConnection connection) {
      mConnection = connection;
    }

    @Override // IProcessManager
    public void getEditableParent(final IGeckoEditableChild child, final long tabId) {
      nativeGetEditableParent(child, mConnection.getChildId(), tabId);
    }

    @Override // IProcessManager
    public ISurfaceAllocator getSurfaceAllocator(final IBinder client) {
      // TODO(m_kato): This is a GPU process connection, we can use
      // GpuProcessConnection.getSurfaceAllocator() directly.
      return INSTANCE.getSurfaceAllocator(client);
    }

    @Override // IProcessManager
    public boolean reportException(final String extras) {
      synchronized (this) {
        if (mCrashReported) {
          return false;
        }
        mCrashReported = true;
      }
      return GeckoProcessManager.reportException(mConnection.getType(), extras);
    }
  }

  private static boolean reportException(final GeckoProcessType type, final String extras) {
    if (extras == null
        || !EventDispatcher.getInstance().hasListener("GeckoView:ChildCrashReport")) {
      return false;
    }

    final JSONObject annotations;
    try {
      annotations = new JSONObject(extras);
      annotations.put(
          CrashReport.Annotation.ServerURL.toString(),
          GeckoAppShell.getCrashServerUrl(
              BuildConfig.MOZ_APP_ID, BuildConfig.MOZ_APP_VERSION, BuildConfig.MOZ_APP_BUILDID));
    } catch (final JSONException e) {
      Log.e(LOGTAG, "Invalid child crash annotations", e);
      return false;
    }

    final File dir = GeckoAppShell.getApplicationContext().getCacheDir();
    final String id = UUID.randomUUID().toString();
    final File dmpFile = new File(dir, id + ".dmp");
    final File extraFile = new File(dir, id + ".extra");

    // Java crashes have no minidump, but crash handlers expect the file to exist.
    try (final FileWriter extraWriter = new FileWriter(extraFile)) {
      dmpFile.createNewFile();
      extraWriter.write(annotations.toString());
    } catch (final IOException e) {
      Log.e(LOGTAG, "Error writing child crash report", e);
      dmpFile.delete();
      extraFile.delete();
      return false;
    }

    final GeckoBundle data = new GeckoBundle(4);
    data.putString(GeckoRuntime.EXTRA_MINIDUMP_PATH, dmpFile.getAbsolutePath());
    data.putString(GeckoRuntime.EXTRA_EXTRAS_PATH, extraFile.getAbsolutePath());
    // Match what ChildCrashHandler.sys.mjs reports for native child crashes, except that
    // extension processes are reported as foreground because their remote type isn't known here.
    data.putString(
        GeckoRuntime.EXTRA_CRASH_PROCESS_VISIBILITY,
        isContent(type)
            ? GeckoRuntime.CRASHED_PROCESS_VISIBILITY_FOREGROUND_CHILD
            : GeckoRuntime.CRASHED_PROCESS_VISIBILITY_BACKGROUND_CHILD);
    data.putString(
        GeckoRuntime.EXTRA_CRASH_PROCESS_TYPE, isContent(type) ? "content" : type.toString());
    EventDispatcher.getInstance().dispatch("GeckoView:ChildCrashReport", data);
    return true;
  }

  /**
   * Returns the surface allocator interface to be used by the client process to allocate Surfaces.
   * The service bound to the returned interface may live in either the GPU process or parent
   * process.
   *
   * @param client the binder of the client process
   * @return the surface allocator
   */
  public ISurfaceAllocator getSurfaceAllocator(final IBinder client) {
    final boolean gpuEnabled = GeckoAppShell.isGpuProcessEnabled();

    try {
      final GeckoResult<ISurfaceAllocator> allocator = new GeckoResult<>();
      if (gpuEnabled) {
        // The GPU process is enabled, so look it up and ask it for its surface allocator.
        XPCOMEventTarget.runOnLauncherThread(
            () -> {
              final Selector selector = new Selector(GeckoProcessType.GPU);
              final GpuProcessConnection conn =
                  (GpuProcessConnection) INSTANCE.mConnections.getExistingConnection(selector);
              if (conn != null) {
                allocator.complete(conn.getSurfaceAllocator(client));
              } else {
                // If we cannot find a GPU process, it has probably been killed and not yet
                // restarted. Return null here, and allow the caller to try again later.
                // We definitely do *not* want to return a parent process allocator instead, as
                // that will result in surfaces being allocated in the parent process, which
                // therefore won't be usable when the GPU process is eventually launched.
                allocator.complete(null);
              }
            });
      } else {
        // The GPU process is disabled, so return a parent process allocator instance.
        allocator.complete(RemoteSurfaceAllocator.create(0, client));
      }
      return allocator.poll(100);
    } catch (final Throwable e) {
      Log.e(LOGTAG, "Error in getSurfaceAllocator", e);
      return null;
    }
  }

  @WrapForJNI
  public static CompositorSurfaceManager getCompositorSurfaceManager() {
    final Selector selector = new Selector(GeckoProcessType.GPU);
    final GpuProcessConnection conn =
        (GpuProcessConnection) INSTANCE.mConnections.getExistingConnection(selector);
    if (conn == null) {
      return null;
    }
    return conn.getCompositorSurfaceManager();
  }

  /** Gecko uses this class to uniquely identify a process managed by GeckoProcessManager. */
  public static final class Selector {
    private final GeckoProcessType mType;
    private final int mPid;

    @WrapForJNI
    private Selector(@NonNull final GeckoProcessType type, final int pid) {
      if (pid == INVALID_PID) {
        throw new RuntimeException("Invalid PID");
      }

      if (type == GeckoProcessType.CONTENT) {
        mType = GeckoProcessType.determineContentProcessType();
      } else {
        mType = type;
      }
      mPid = pid;
    }

    @WrapForJNI
    private Selector(@NonNull final GeckoProcessType type) {
      mType = type;
      mPid = INVALID_PID;
    }

    public GeckoProcessType getType() {
      return mType;
    }

    public int getPid() {
      return mPid;
    }

    @Override
    public boolean equals(final Object obj) {
      if (obj == null) {
        return false;
      }

      if (obj == ((Object) this)) {
        return true;
      }

      final Selector other = (Selector) obj;
      return mType == other.mType && mPid == other.mPid;
    }

    @Override
    public int hashCode() {
      return Arrays.hashCode(new Object[] {mType, mPid});
    }
  }

  private static final class IncompleteChildConnectionException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    public IncompleteChildConnectionException(@NonNull final String msg) {
      super(msg);
    }
  }

  /**
   * Maintains state pertaining to an individual child process. Inheriting from
   * ServiceAllocator.InstanceInfo enables this class to work with ServiceAllocator.
   */
  private static class ChildConnection extends ServiceAllocator.InstanceInfo {
    private IChildProcess mChild;
    private GeckoResult<IChildProcess> mPendingBind;
    private int mPid;
    private int mChildId;

    protected ChildConnection(
        @NonNull final ServiceAllocator allocator,
        @NonNull final GeckoProcessType type,
        @NonNull final PriorityLevel initialPriority,
        final int childId) {
      super(allocator, type, initialPriority);
      mPid = INVALID_PID;
      mChildId = childId;
    }

    public int getPid() throws AssertionError, IncompleteChildConnectionException {
      XPCOMEventTarget.assertOnLauncherThread();
      if (mChild == null) {
        throw new IncompleteChildConnectionException(
            "Calling ChildConnection.getPid() on an incomplete connection");
      }

      return mPid;
    }

    public int getChildId() {
      return mChildId;
    }

    protected void setChildId(final int childId) {
      XPCOMEventTarget.assertOnLauncherThread();
      mChildId = childId;
    }

    protected ProcessManagerProxy createProcessManagerProxy() {
      XPCOMEventTarget.assertOnLauncherThread();
      if (mChildId == PRELOAD_CHILD_ID) {
        throw new IllegalStateException("Starting a child process with preload child ID");
      }

      return new ProcessManagerProxy(this);
    }

    protected IChildProcess getChild() {
      return mChild;
    }

    private GeckoResult<IChildProcess> completeFailedBind(
        @NonNull final ServiceAllocator.BindException e) {
      XPCOMEventTarget.assertOnLauncherThread();
      Log.e(LOGTAG, "Failed bind", e);

      if (mPendingBind == null) {
        throw new IllegalStateException("Bind failed with null mPendingBind");
      }

      final GeckoResult<IChildProcess> bindResult = mPendingBind;
      mPendingBind = null;
      unbind().accept(v -> bindResult.completeExceptionally(e));
      return bindResult;
    }

    public GeckoResult<IChildProcess> bind() {
      XPCOMEventTarget.assertOnLauncherThread();

      if (mChild != null) {
        // Already bound
        return GeckoResult.fromValue(mChild);
      }

      if (mPendingBind != null) {
        // Bind in progress
        return mPendingBind;
      }

      mPendingBind = new GeckoResult<>();
      try {
        if (!bindService()) {
          throw new ServiceAllocator.BindException("Cannot connect to process");
        }
      } catch (final ServiceAllocator.BindException e) {
        return completeFailedBind(e);
      }

      return mPendingBind;
    }

    public GeckoResult<Void> unbind() {
      XPCOMEventTarget.assertOnLauncherThread();

      if (mPendingBind != null) {
        // We called unbind() while bind() was still pending completion
        return mPendingBind.then(child -> unbind());
      }

      if (mChild == null) {
        // Not bound in the first place
        return GeckoResult.fromValue(null);
      }

      unbindService();

      return GeckoResult.fromValue(null);
    }

    @Override
    protected void onBinderConnected(final IBinder service) {
      XPCOMEventTarget.assertOnLauncherThread();

      final IChildProcess child = IChildProcess.Stub.asInterface(service);
      try {
        mPid = child.getPid();
      } catch (final DeadObjectException e) {
        unbindService();

        // mPendingBind might be null if a bind was initiated by the system (eg Service Restart)
        if (mPendingBind != null) {
          mPendingBind.completeExceptionally(e);
          mPendingBind = null;
        }

        return;
      } catch (final RemoteException e) {
        throw new RuntimeException(e);
      }

      mChild = child;
      GeckoProcessManager.INSTANCE.mConnections.onBindComplete(this);

      // mPendingBind might be null if a bind was initiated by the system (eg Service Restart)
      if (mPendingBind != null) {
        mPendingBind.complete(mChild);
        mPendingBind = null;
      }
    }

    @Override
    protected void onReleaseResources() {
      XPCOMEventTarget.assertOnLauncherThread();

      // NB: This must happen *before* resetting mPid!
      GeckoProcessManager.INSTANCE.mConnections.removeConnection(this);

      mChild = null;
      mPid = INVALID_PID;
    }
  }

  /** package */
  static boolean isContent(final GeckoProcessType type) {
    return type == GeckoProcessType.CONTENT
        || type == GeckoProcessType.CONTENT_ISOLATED
        || type == GeckoProcessType.CONTENT_ISOLATED_WITH_ZYGOTE;
  }

  private static class NonContentConnection extends ChildConnection {
    public NonContentConnection(
        @NonNull final ServiceAllocator allocator,
        @NonNull final GeckoProcessType type,
        final int childId) {
      super(allocator, type, PriorityLevel.FOREGROUND, childId);
      if (GeckoProcessManager.isContent(type)) {
        throw new AssertionError("Attempt to create a NonContentConnection as CONTENT");
      }
    }

    protected void onAppForeground() {
      setPriorityLevel(PriorityLevel.FOREGROUND);
    }

    protected void onAppBackground() {
      setPriorityLevel(PriorityLevel.IDLE);
    }
  }

  private static final class GpuProcessConnection extends NonContentConnection {
    private CompositorSurfaceManager mCompositorSurfaceManager;

    public GpuProcessConnection(@NonNull final ServiceAllocator allocator, final int childId) {
      super(allocator, GeckoProcessType.GPU, childId);
    }

    public CompositorSurfaceManager getCompositorSurfaceManager() {
      if (mCompositorSurfaceManager == null && getChild() != null) {
        try {
          mCompositorSurfaceManager =
              new CompositorSurfaceManager(getChild().getCompositorSurfaceManager());
        } catch (final RemoteException ignored) {
        }
      }
      return mCompositorSurfaceManager;
    }

    public ISurfaceAllocator getSurfaceAllocator(final IBinder client) {
      if (getChild() != null) {
        try {
          return getChild().getSurfaceAllocator(getChildId(), client);
        } catch (final RemoteException ignored) {
        }
      }
      return null;
    }
  }

  private static final class ContentConnection extends ChildConnection {

    public ContentConnection(
        @NonNull final ServiceAllocator allocator,
        @NonNull final PriorityLevel initialPriority,
        final int childId) {
      super(allocator, GeckoProcessType.determineContentProcessType(), initialPriority, childId);
    }

    @Override
    protected void onBinderConnected(final IBinder service) {
      super.onBinderConnected(service);
    }

    @Override
    protected void onReleaseResources() {
      super.onReleaseResources();
    }
  }

  /** This class manages the state surrounding existing connections and their priorities. */
  private static final class ConnectionManager extends JNIObject {
    // Connections to non-content processes
    private final ArrayMap<GeckoProcessType, NonContentConnection> mNonContentConnections;
    // Mapping of pid to content process
    private final SimpleArrayMap<Integer, ContentConnection> mContentPids;
    // Set of initialized content process connections
    private final ArraySet<ContentConnection> mContentConnections;
    // Set of bound but uninitialized content connections
    private final ArrayDeque<ContentConnection> mNonStartedContentConnections;
    // Allocator for service IDs
    private final ServiceAllocator mServiceAllocator;

    public ConnectionManager() {
      mNonContentConnections = new ArrayMap<GeckoProcessType, NonContentConnection>();
      mContentPids = new SimpleArrayMap<Integer, ContentConnection>();
      mContentConnections = new ArraySet<ContentConnection>();
      mNonStartedContentConnections = new ArrayDeque<ContentConnection>();
      mServiceAllocator = new ServiceAllocator();

      // Attach to native once JNI is ready.
      if (GeckoThread.isStateAtLeast(GeckoThread.State.JNI_READY)) {
        attachTo(this);
      } else {
        GeckoThread.queueNativeCallUntil(
            GeckoThread.State.JNI_READY, ConnectionManager.class, "attachTo", this);
      }
    }

    @WrapForJNI(dispatchTo = "gecko")
    private static native void attachTo(ConnectionManager instance);

    @WrapForJNI(calledFrom = "gecko")
    private void onBackground() {
      XPCOMEventTarget.runOnLauncherThread(() -> onAppBackgroundInternal());
    }

    @WrapForJNI(calledFrom = "gecko")
    private void onForeground() {
      XPCOMEventTarget.runOnLauncherThread(() -> onAppForegroundInternal());
    }

    @Override
    protected native void disposeNative();

    private void onAppBackgroundInternal() {
      XPCOMEventTarget.assertOnLauncherThread();

      for (final NonContentConnection conn : mNonContentConnections.values()) {
        conn.onAppBackground();
      }
    }

    private void onAppForegroundInternal() {
      XPCOMEventTarget.assertOnLauncherThread();

      for (final NonContentConnection conn : mNonContentConnections.values()) {
        conn.onAppForeground();
      }
    }

    private void removeContentConnection(@NonNull final ChildConnection conn) {
      if (!mContentConnections.remove(conn)) {
        throw new RuntimeException("Attempt to remove non-registered connection");
      }
      mNonStartedContentConnections.remove(conn);

      final int pid;

      try {
        pid = conn.getPid();
      } catch (final IncompleteChildConnectionException e) {
        // conn lost its binding before it was able to retrieve its pid. It follows that
        // mContentPids does not have an entry for this connection, so we can just return.
        return;
      }

      if (pid == INVALID_PID) {
        return;
      }

      final ChildConnection removed = mContentPids.remove(Integer.valueOf(pid));
      if (removed != null && removed != conn) {
        throw new RuntimeException(
            "Integrity error - connection mismatch for pid " + Integer.toString(pid));
      }
    }

    public void removeConnection(@NonNull final ChildConnection conn) {
      XPCOMEventTarget.assertOnLauncherThread();

      if (isContent(conn.getType())) {
        removeContentConnection(conn);
        return;
      }

      final ChildConnection removed = mNonContentConnections.remove(conn.getType());
      if (removed != conn) {
        throw new RuntimeException(
            "Integrity error - connection mismatch for process type " + conn.getType().toString());
      }
    }

    /** Saves any state information that was acquired upon start completion. */
    public void onBindComplete(@NonNull final ChildConnection conn) {
      if (isContent(conn.getType())) {
        final int pid = conn.getPid();
        if (pid == INVALID_PID) {
          throw new AssertionError(
              "PID is invalid even though our caller just successfully retrieved it after binding");
        }

        mContentPids.put(pid, (ContentConnection) conn);
      }
    }

    /** Retrieve the ChildConnection for an already running content process. */
    private ContentConnection getExistingContentConnection(@NonNull final Selector selector) {
      XPCOMEventTarget.assertOnLauncherThread();
      if (!isContent(selector.getType())) {
        throw new IllegalArgumentException("Selector is not for content!");
      }

      return mContentPids.get(selector.getPid());
    }

    /** Unconditionally create a new content connection for the specified priority. */
    private ContentConnection getNewContentConnection(
        @NonNull final PriorityLevel newPriority, final int childId) {
      final ContentConnection result =
          new ContentConnection(mServiceAllocator, newPriority, childId);
      mContentConnections.add(result);

      return result;
    }

    /** Retrieve the ChildConnection for an already running child process of any type. */
    public ChildConnection getExistingConnection(@NonNull final Selector selector) {
      XPCOMEventTarget.assertOnLauncherThread();

      final GeckoProcessType type = selector.getType();

      if (isContent(type)) {
        return getExistingContentConnection(selector);
      }

      return mNonContentConnections.get(type);
    }

    /**
     * Retrieve a ChildConnection for a content process for the purposes of starting. If there are
     * any preloaded content processes already running, we will use one of those. Otherwise we will
     * allocate a new ChildConnection.
     *
     * @param childId The new child ID to assign to the connection.
     */
    private ChildConnection getContentConnectionForStart(final int childId) {
      XPCOMEventTarget.assertOnLauncherThread();

      if (mNonStartedContentConnections.isEmpty()) {
        return getNewContentConnection(PriorityLevel.FOREGROUND, childId);
      }

      final ChildConnection conn = mNonStartedContentConnections.removeFirst();
      conn.setPriorityLevel(PriorityLevel.FOREGROUND);
      conn.setChildId(childId);
      return conn;
    }

    /** Retrieve or create a new child process for the specified non-content process. */
    private ChildConnection getNonContentConnection(
        @NonNull final GeckoProcessType type, final int childId) {
      XPCOMEventTarget.assertOnLauncherThread();
      if (isContent(type)) {
        throw new IllegalArgumentException("Content processes not supported by this method");
      }

      NonContentConnection connection = mNonContentConnections.get(type);
      if (connection == null) {
        if (type == GeckoProcessType.GPU) {
          connection = new GpuProcessConnection(mServiceAllocator, childId);
        } else {
          connection = new NonContentConnection(mServiceAllocator, type, childId);
        }

        mNonContentConnections.put(type, connection);
      } else if (connection.getChildId() == PRELOAD_CHILD_ID) {
        // If child id is preloaded, child process isn't running yet.
        // If not, child process is already running.
        connection.setChildId(childId);
      }

      return connection;
    }

    /** Retrieve a ChildConnection for the purposes of starting a new child process. */
    public ChildConnection getConnectionForStart(
        @NonNull final GeckoProcessType type, final int childId) {
      if (isContent(type)) {
        return getContentConnectionForStart(childId);
      }

      return getNonContentConnection(type, childId);
    }

    /** Retrieve a ChildConnection for the purposes of preloading a new child process. */
    public ChildConnection getConnectionForPreload(@NonNull final GeckoProcessType type) {
      if (isContent(type)) {
        final ContentConnection conn =
            getNewContentConnection(PriorityLevel.BACKGROUND, PRELOAD_CHILD_ID);
        mNonStartedContentConnections.addLast(conn);
        return conn;
      }

      return getNonContentConnection(type, PRELOAD_CHILD_ID);
    }
  }

  private final ConnectionManager mConnections;
  private final ArrayDeque<ChildConnection> mPreloadQueue = new ArrayDeque<>();

  private GeckoProcessManager() {
    mConnections = new ConnectionManager();
    mInstanceId = UUID.randomUUID().toString();
  }

  public void preload(final GeckoProcessType... types) {
    XPCOMEventTarget.launcherThread()
        .execute(
            () -> {
              for (final GeckoProcessType type : types) {
                final ChildConnection connection = mConnections.getConnectionForPreload(type);
                mPreloadQueue.addLast(connection);
                if (mPreloadQueue.size() == 1) {
                  connection.bind().finally_(this::onPreloadComplete);
                }
              }
            });
  }

  private void onPreloadComplete() {
    XPCOMEventTarget.assertOnLauncherThread();
    mPreloadQueue.removeFirst();
    final ChildConnection connection = mPreloadQueue.peekFirst();
    if (connection != null) {
      connection.bind().finally_(this::onPreloadComplete);
    }
  }

  /**
   * Sets whether the content service runs on isolated process.
   *
   * @param enabled whether to use isolated processes
   */
  public void setIsolatedProcessEnabled(final boolean enabled) {
    mIsolatedProcess = enabled;
  }

  /**
   * Sets whether the content service runs on isolated process with app Zygote preloading.
   *
   * @param enabled whether to use app Zygote preloading
   */
  public void setAppZygoteEnabled(final boolean enabled) {
    mAppZygote = enabled;
  }

  /** true if the content service runs on isolated process. */
  public boolean isIsolatedProcessEnabled() {
    return mIsolatedProcess;
  }

  /** true if app Zygote preloading is enabled. */
  public boolean isAppZygoteEnabled() {
    return mAppZygote;
  }

  /** Sets whether the GMP plugin service runs on isolated process. */
  @WrapForJNI(calledFrom = "any")
  private static void setIsolatedGmpEnabled(final boolean enabled) {
    INSTANCE.mIsolatedGmp = enabled;
  }

  /** true if the GMP plugin service runs on isolated process. */
  public boolean isIsolatedGmpEnabled() {
    return mIsolatedGmp;
  }

  public void crashChild(@NonNull final Selector selector) {
    XPCOMEventTarget.launcherThread()
        .execute(
            () -> {
              final ChildConnection conn = mConnections.getExistingConnection(selector);
              if (conn == null) {
                return;
              }

              conn.bind()
                  .accept(
                      proc -> {
                        try {
                          proc.crash();
                        } catch (final RemoteException e) {
                        }
                      });
            });
  }

  @WrapForJNI
  private static void shutdownProcess(final Selector selector) {
    XPCOMEventTarget.assertOnLauncherThread();
    final ChildConnection conn = INSTANCE.mConnections.getExistingConnection(selector);
    if (conn == null) {
      return;
    }

    conn.unbind();
  }

  @WrapForJNI
  private static void setProcessPriority(
      @NonNull final Selector selector,
      @NonNull final PriorityLevel priorityLevel,
      final int relativeImportance) {
    XPCOMEventTarget.runOnLauncherThread(
        () -> {
          final ChildConnection conn = INSTANCE.mConnections.getExistingConnection(selector);
          if (conn == null) {
            return;
          }

          conn.setPriorityLevel(priorityLevel, relativeImportance);
        });
  }

  @WrapForJNI
  private static GeckoResult<Integer> start(
      final GeckoProcessType type, final int childId, final String[] args, final int[] fds) {
    final GeckoResult<Integer> result = new GeckoResult<>();
    final StartInfo info =
        new StartInfo(
            type,
            childId,
            GeckoThread.InitInfo.builder()
                .args(args)
                .userSerialNumber(System.getenv("MOZ_ANDROID_USER_SERIAL_NUMBER"))
                .extras(GeckoThread.getActiveExtras())
                .flags(filterFlagsForChild(GeckoThread.getActiveFlags(), type))
                .fds(fds)
                .build());

    XPCOMEventTarget.runOnLauncherThread(
        () -> {
          INSTANCE
              .start(info)
              .accept(
                  result::complete,
                  exception -> {
                    if (type == GeckoProcessType.GPU) {
                      GeckoAppShell.logGpuProcessLaunchFailure(exception.getMessage());
                    }
                    result.completeExceptionally(exception);
                  })
              .finally_(info::cleanup);
        });

    return result;
  }

  private static boolean shouldThrowJavaExceptionBeforeLoad(final GeckoProcessType type) {
    return isContent(type)
        && "1".equals(System.getenv("MOZ_TEST_CONTENT_JAVA_EXCEPTION_BEFORE_LOAD"));
  }

  private static int filterFlagsForChild(final int flags, final GeckoProcessType type) {
    return (flags & GeckoThread.FLAG_ENABLE_NATIVE_CRASHREPORTER)
        | (type != GeckoProcessType.PARENT ? GeckoThread.FLAG_CHILD : 0)
        | (shouldThrowJavaExceptionBeforeLoad(type)
            ? GeckoThread.FLAG_THROW_JAVA_EXCEPTION_BEFORE_LOAD
            : 0);
  }

  private static class StartInfo {
    final GeckoProcessType type;
    final int childId;
    final String crashHandler;
    final GeckoThread.InitInfo init;

    final ParcelFileDescriptor[] pfds;

    private StartInfo(
        final GeckoProcessType type, final int childId, final GeckoThread.InitInfo initInfo) {
      this.type = type;
      this.childId = childId;
      this.init = initInfo;
      crashHandler =
          GeckoAppShell.getCrashHandlerService() != null
              ? GeckoAppShell.getCrashHandlerService().getName()
              : null;

      // The native side owns the File Descriptors so we cannot call adopt here.
      pfds = new ParcelFileDescriptor[initInfo.fds.length];
      for (int i = 0; i < initInfo.fds.length; ++i) {
        try {
          pfds[i] = ParcelFileDescriptor.fromFd(initInfo.fds[i]);
        } catch (final IOException ex) {
          throw new RuntimeException(ex);
        }
      }
    }

    private void cleanup() {
      for (final ParcelFileDescriptor pfd : pfds) {
        try {
          pfd.close();
        } catch (final IOException ex) {
          Log.d(LOGTAG, "Failed to close fd", ex);
        }
      }
    }
  }

  private static final int MAX_RETRIES = 3;

  private GeckoResult<Integer> start(final StartInfo info) {
    return start(info, new ArrayList<>());
  }

  private GeckoResult<Integer> retry(
      final StartInfo info, final List<Throwable> retryLog, final Throwable error) {
    retryLog.add(error);

    if (error instanceof StartException) {
      final StartException startError = (StartException) error;
      if (isContent(info.type) && startError.errorCode == IChildProcess.STARTED_BUSY) {
        // This process is owned by a different runtime, so we can't use
        // it. For content processes we will keep retrying indefinitely until
        // we find a non-busy process.
        // Note: this strategy is pretty bad, we go through each process in
        // sequence until one works, the multiple runtime case is test-only
        // for now, so that's ok. We can improve on this if we eventually
        // end up needing something fancier.
        // For non-content processes there is only a single service defined for
        // each process type, meaning this will never succeed while an instance
        // of that process is alive. We therefore do *not* want to retry
        // indefinitely. See bug 1844829.
        return start(info, retryLog);
      }
    }

    // If we couldn't unbind there's something very wrong going on and we bail
    // immediately.
    if (retryLog.size() >= MAX_RETRIES || error instanceof UnbindException) {
      return GeckoResult.fromException(fromRetryLog(retryLog));
    }

    return start(info, retryLog);
  }

  private String serializeLog(final List<Throwable> retryLog) {
    if (retryLog == null || retryLog.size() == 0) {
      return "Empty log.";
    }

    final StringBuilder message = new StringBuilder();

    for (final Throwable error : retryLog) {
      if (error instanceof UnbindException) {
        message.append("Could not unbind: ");
      } else if (error instanceof StartException) {
        message.append("Cannot restart child: ");
      } else {
        message.append("Error while binding: ");
      }
      message.append(error);
      message.append(";");
    }

    return message.toString();
  }

  private RuntimeException fromRetryLog(final List<Throwable> retryLog) {
    return new RuntimeException(serializeLog(retryLog), retryLog.get(retryLog.size() - 1));
  }

  private GeckoResult<Integer> start(final StartInfo info, final List<Throwable> retryLog) {
    return startInternal(info).then(GeckoResult::fromValue, error -> retry(info, retryLog, error));
  }

  private static class StartException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    public final int errorCode;

    public StartException(final int errorCode, final int pid) {
      super("Could not start process, errorCode: " + errorCode + " PID: " + pid);
      this.errorCode = errorCode;
    }
  }

  private GeckoResult<Integer> startInternal(final StartInfo info) {
    XPCOMEventTarget.assertOnLauncherThread();

    final ChildConnection connection = mConnections.getConnectionForStart(info.type, info.childId);
    return connection
        .bind()
        .map(
            child -> {
              final int result =
                  child.start(
                      connection.createProcessManagerProxy(),
                      mInstanceId,
                      info.init.args,
                      info.init.extras,
                      info.init.flags,
                      info.init.userSerialNumber,
                      info.crashHandler,
                      info.pfds);
              if (result == IChildProcess.STARTED_OK) {
                return connection.getPid();
              } else {
                throw new StartException(result, connection.getPid());
              }
            })
        .then(GeckoResult::fromValue, error -> handleBindError(connection, error));
  }

  private GeckoResult<Integer> handleBindError(
      final ChildConnection connection, final Throwable error) {
    return connection
        .unbind()
        .then(
            unused -> GeckoResult.fromException(error),
            unbindError -> GeckoResult.fromException(new UnbindException(unbindError)));
  }

  private static class UnbindException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    public UnbindException(final Throwable cause) {
      super(cause);
    }
  }
} // GeckoProcessManager
