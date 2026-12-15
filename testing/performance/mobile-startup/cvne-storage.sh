#!/bin/bash

#name: storage-applink-startup
#owner: perftest
#description: Runs the applink startup(cvne) test for fenix with a profile that has site data for many origins
#options: {"default": {"hooks": "testing/performance/mobile-startup/hooks_opencv.py"}}

# The profile gets site data for STORAGE_ORIGINS origins (see
# android_startup_videoapplink.py). The test page reads localStorage before its
# first paint, so the measured startup includes QuotaManager's storage
# initialization, which scales with the number of origins.

SCRIPT_PATH="testing/performance/mobile-startup/android_startup_videoapplink.py"
SERVER_SCRIPT="testing/performance/mobile-startup/storage-server.py"
PORT=8001

$PYTHON_PATH_SHELL_SCRIPT $SERVER_SCRIPT $PORT > "$TESTING_DIR"/storage-server.log 2>&1 &
SERVER_PID=$!
sleep 2
if ! kill -0 $SERVER_PID 2>/dev/null; then
    echo "ERROR: Storage test server failed to start. Server log:"
    cat "$TESTING_DIR"/storage-server.log
    exit 1
fi

# Reroute the port on the device to the host. Gecko resolves *.localhost to the
# loopback address, so this covers every origin the test uses.
adb reverse tcp:$PORT tcp:$PORT

export STORAGE_TEST_SERVER="http://localhost:$PORT"
$PYTHON_PATH_SHELL_SCRIPT $SCRIPT_PATH "$APP" cold_view_nav_end "$STORAGE_TEST_SERVER/storage-test.html"
TEST_STATUS=$?

adb reverse --remove tcp:$PORT
kill $SERVER_PID

# Propagate the test status so the harness reports the script failure instead
# of a missing metrics error.
exit $TEST_STATUS
