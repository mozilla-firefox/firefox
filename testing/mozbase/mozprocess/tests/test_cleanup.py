import sys
import threading
from unittest import mock

import mozunit
import pytest

pytestmark = pytest.mark.skipif(
    sys.platform != "win32", reason="Job object cleanup only exists on Windows"
)


@pytest.fixture
def process():
    from mozprocess.processhandler import ProcessHandlerMixin

    proc = ProcessHandlerMixin.Process.__new__(ProcessHandlerMixin.Process)
    proc.pid = 1234
    proc._cleanup_lock = threading.Lock()
    proc._io_port = mock.Mock()
    proc._job = mock.Mock()
    proc._thread = mock.Mock()
    proc._handle = mock.Mock()
    proc._procmgrthread = mock.Mock(**{"is_alive.return_value": True})
    return proc


def test_cleanup_when_io_port_signaling_fails(process, capsys):
    io_port = process._io_port
    job = process._job
    thread = process._thread
    handle = process._handle
    procmgrthread = process._procmgrthread

    with mock.patch(
        "mozprocess.processhandler.winprocess.PostQueuedCompletionStatus",
        side_effect=OSError,
    ):
        process._cleanup()

    out = capsys.readouterr().out
    assert "Failed to post completion status to IO port" in out
    assert "Process manager thread still alive after 10s timeout" in out

    procmgrthread.join.assert_called_once_with(timeout=10)
    for h in (io_port, job, thread, handle):
        h.Close.assert_called_once_with()

    assert process._io_port is None
    assert process._job is None
    assert process._thread is None
    assert process._handle is None
    assert process._procmgrthread is None
    assert not process._cleanup_lock.locked()


if __name__ == "__main__":
    mozunit.main()
