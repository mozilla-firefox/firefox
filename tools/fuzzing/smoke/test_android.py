# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import re
import subprocess
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import mozunit
import pytest
from mozdevice import ADBDeviceFactory, ADBHost, version_codes

MOZ_AUTOMATION = os.getenv("MOZ_AUTOMATION", "0") == "1"
MOZ_FETCHES_DIR = os.getenv("MOZ_FETCHES_DIR", "")
MOZ_UPLOAD_DIR = os.getenv("MOZ_UPLOAD_DIR", "")
ANDROID_SDK_ROOT = os.getenv("ANDROID_SDK_ROOT", "")

PKG = "org.mozilla.geckoview_example"
BOOT_TIMEOUT = 330
PAGE_TITLE = "fuzzing-smoke"
PAGE = f"<!DOCTYPE html><title>{PAGE_TITLE}</title><p>smoke</p>".encode()
PARENT_LOG = re.compile(r"/GeckoViewActivity\s*\(\s*(\d+)\):")
FAILURE_PATTERNS = ["AddressSanitizer", "Fatal signal", "Hit MOZ_CRASH", "onLoadError"]


class _PageHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(PAGE)))
        self.end_headers()
        self.wfile.write(PAGE)

    def log_message(self, format, *args):
        pass


def _wait_for(condition, timeout, message, interval=1):
    deadline = time.monotonic() + timeout
    while not (result := condition()):
        if time.monotonic() > deadline:
            pytest.fail(message)
        time.sleep(interval)
    return result


def _start_emulator(adb):
    if MOZ_AUTOMATION:
        os.environ["MOZBUILD_STATE_PATH"] = MOZ_FETCHES_DIR
    os.environ["MOZ_HEADLESS"] = "1"

    from mozrunner.devices.android_device import AndroidEmulator

    emulator = AndroidEmulator("x86_64")
    if not emulator.is_available() or not emulator.check_avd():
        msg = "Android emulator or x86_64 AVD not found. Set ANDROID_SDK_ROOT"
        if MOZ_AUTOMATION:
            pytest.fail(msg)
        pytest.skip(msg)

    def booted():
        assert emulator.proc.poll() is None, "Emulator exited during boot"
        try:
            result = subprocess.run(
                [adb, "-s", "emulator-5554", "shell", "getprop", "sys.boot_completed"],
                capture_output=True,
                text=True,
                check=False,
                timeout=30,
            )
        except subprocess.TimeoutExpired:
            return False
        return result.stdout.strip() == "1"

    emulator.start(gpu_arg="swiftshader_indirect")
    try:
        _wait_for(booted, BOOT_TIMEOUT, "Timed out waiting for the emulator", 5)
    except BaseException:
        _stop_emulator(emulator)
        raise
    return emulator


def _stop_emulator(emulator):
    emulator.proc.terminate()
    try:
        emulator.proc.wait(timeout=30)
    except subprocess.TimeoutExpired:
        emulator.proc.kill()
        emulator.proc.wait()


@pytest.fixture(scope="module")
def apk():
    apk = os.getenv("GECKOVIEW_APK") or str(
        Path(MOZ_FETCHES_DIR, "geckoview_example.apk")
    )
    if not Path(apk).exists():
        msg = "Missing geckoview_example.apk. Build it, or set GECKOVIEW_APK"
        if MOZ_AUTOMATION:
            pytest.fail(msg)
        pytest.skip(msg)
    return apk


@pytest.fixture(scope="module")
def device(apk):
    adb = Path(ANDROID_SDK_ROOT, "platform-tools", "adb")
    adb = str(adb) if ANDROID_SDK_ROOT and adb.exists() else "adb"
    emulator = None
    if not any(d["state"] == "device" for d in ADBHost(adb=adb).devices()):
        emulator = _start_emulator(adb)
    try:
        device = ADBDeviceFactory(adb=adb)
        device.install_app(apk, replace=True)
        if device.version >= version_codes.TIRAMISU:
            device.shell_output(f"pm grant {PKG} android.permission.POST_NOTIFICATIONS")
        yield device
    finally:
        if emulator:
            _stop_emulator(emulator)


@pytest.fixture(scope="module")
def page_url(device):
    server = ThreadingHTTPServer(("127.0.0.1", 0), _PageHandler)
    port = server.server_address[1]
    Thread(target=server.serve_forever, daemon=True).start()
    device.reverse(f"tcp:{port}", f"tcp:{port}")
    yield f"http://127.0.0.1:{port}/smoke.html"
    server.shutdown()


def test_android_startup(device, page_url):
    uid = re.search(r"uid:(\d+)", device.shell_output(f"pm list packages -U {PKG}"))[1]

    def app_logcat():
        cmd = ["logcat", "-d", "-v", "time", f"--uid={uid}"]
        return device.command_output(cmd).splitlines()

    def parent_pid():
        for line in app_logcat():
            if match := PARENT_LOG.search(line):
                return int(match[1])
        return None

    start = (
        f"am start -W -n {PKG}/{PKG}.GeckoViewActivity "
        "-a android.intent.action.MAIN --es env0 MOZ_IN_AUTOMATION=1 "
        f"-d {page_url}"
    )
    expected = f"Content title changed to {PAGE_TITLE}"
    device.clear_logcat()
    try:
        output = device.shell_output(start)
        assert "Status: ok" in output and "Warning:" not in output, output

        parent = _wait_for(parent_pid, 60, f"Timed out waiting for {PKG} to start")
        deadline = time.monotonic() + 60
        redeliver = time.monotonic() + 20
        while not any(expected in line for line in app_logcat()):
            if time.monotonic() > deadline:
                pytest.fail(f"Timed out waiting for '{expected}' in logcat")
            if time.monotonic() > redeliver:
                # A configuration change shortly after boot can recreate the
                # activity, which then restores its state instead of loading
                # the intent's URL. Deliver the URL again via onNewIntent.
                device.shell_output(start)
                redeliver += 20
            time.sleep(1)

        environ = device.shell_output(f"run-as {PKG} cat /proc/{parent}/environ")
        preloads = [e for e in environ.split("\0") if e.startswith("LD_PRELOAD=")]
        assert any("libclang_rt.asan" in e for e in preloads), "ASan not preloaded"

        time.sleep(5)
        assert device.shell_bool(f"test -d /proc/{parent}"), "Parent process exited"
        lines = app_logcat()
        for pattern in FAILURE_PATTERNS:
            assert not any(pattern in line for line in lines), f"Found '{pattern}'"
    except BaseException:
        lines = app_logcat()
        print("\n".join(lines[-200:]))
        if MOZ_UPLOAD_DIR:
            Path(MOZ_UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
            Path(MOZ_UPLOAD_DIR, "logcat.txt").write_text("\n".join(lines))
        raise
    finally:
        device.stop_application(PKG)


if __name__ == "__main__":
    mozunit.main()
