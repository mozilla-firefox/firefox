/* Any copyright is dedicated to the Public Domain.
http://creativecommons.org/publicdomain/zero/1.0/ */

package org.mozilla.geckoview;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.IOException;
import java.io.InterruptedIOException;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;

@RunWith(RobolectricTestRunner.class)
public class GeckoInputStreamTest {
  private static final int MAX = (int) GeckoInputStream.MAX_BUFFERED_BYTES;
  private static final int RESUME = (int) GeckoInputStream.RESUME_BUFFERED_BYTES;

  private static class TestStream extends GeckoInputStream {
    int resumeCount;

    TestStream() {
      super(null);
    }

    @Override
    void resumeRequest() {
      resumeCount++;
    }
  }

  private static void startReading(final TestStream stream) {
    // The first read on an empty stream resumes the initially suspended request.
    stream.setReadTimeoutMillis(1);
    try {
      stream.read(new byte[1]);
      fail("Expected the read to time out");
    } catch (final IOException e) {
      // Expected.
    }
    stream.setReadTimeoutMillis(0);
    assertEquals(1, stream.resumeCount);
  }

  @Test
  public void suspendsAndResumes() throws IOException {
    final TestStream stream = new TestStream();
    startReading(stream);

    stream.appendBuffer(new byte[MAX - 1]);
    assertFalse("Below the buffer limit, don't suspend", stream.shouldSuspend());

    stream.appendBuffer(new byte[1]);
    assertTrue("Should suspend once the buffer limit is reached", stream.shouldSuspend());
    assertFalse("Only ask to suspend once until resumed", stream.shouldSuspend());

    final byte[] dest = new byte[(MAX - RESUME) / 2];
    stream.read(dest);
    assertEquals("Should not resume before the buffer is drained", 1, stream.resumeCount);
    stream.read(dest);
    assertEquals("Should resume once the buffer is drained", 2, stream.resumeCount);

    stream.appendBuffer(new byte[MAX]);
    assertTrue(stream.shouldSuspend());
  }

  @Test
  public void doesNotSuspendToStart() throws IOException {
    final TestStream stream = new TestStream();
    stream.appendBuffer(new byte[2 * MAX]);
    assertFalse(stream.shouldSuspend());
  }

  @Test
  public void doesNotSuspendWhenClosed() throws IOException {
    final TestStream stream = new TestStream();
    startReading(stream);

    stream.appendBuffer(new byte[MAX]);
    stream.close();
    assertFalse(stream.shouldSuspend());
  }

  @Test
  public void readReturnsOneUnsignedByte() throws IOException {
    final TestStream stream = new TestStream();
    stream.appendBuffer(new byte[0]);
    stream.appendBuffer(new byte[] {0x01, (byte) 0xff, (byte) 0x80});
    stream.sendEof();

    assertEquals(0x01, stream.read());
    assertEquals(0xff, stream.read());
    assertEquals(0x80, stream.read());
    assertEquals(-1, stream.read());
  }

  @Test
  public void zeroLengthAndInvalidRangeReads() throws IOException {
    final TestStream stream = new TestStream();
    stream.setReadTimeoutMillis(1);
    assertEquals(0, stream.read(new byte[0]));
    assertThrows(IndexOutOfBoundsException.class, () -> stream.read(new byte[1], 2, 0));
    assertThrows(IndexOutOfBoundsException.class, () -> stream.read(new byte[1], -1, 0));
    assertThrows(IndexOutOfBoundsException.class, () -> stream.read(new byte[1], 0, -1));
    assertThrows(IndexOutOfBoundsException.class, () -> stream.read(new byte[1], 0, 2));
  }

  private static final class BlockedRead extends Thread {
    final TestStream stream = new TestStream();
    int bytesRead;
    Throwable thrown;
    boolean interruptedAfterThrow;

    static BlockedRead begin(final long timeoutMillis) throws InterruptedException {
      final BlockedRead read = new BlockedRead();
      read.setDaemon(true);
      read.stream.setReadTimeoutMillis(timeoutMillis);
      read.start();
      while (read.getState() != State.TIMED_WAITING && read.getState() != State.WAITING) {
        assertTrue("The read ended before blocking", read.isAlive());
        sleep(1);
      }
      return read;
    }

    @Override
    public void run() {
      try {
        bytesRead = stream.read(new byte[1]);
      } catch (final Throwable e) {
        thrown = e;
        interruptedAfterThrow = isInterrupted();
      }
    }

    void awaitEnd() throws InterruptedException {
      join(5_000);
      assertFalse("The blocked read should have ended", isAlive());
    }
  }

  @Test
  public void interruptEndsBlockedRead() throws InterruptedException {
    final BlockedRead read = BlockedRead.begin(30_000);
    read.interrupt();
    read.awaitEnd();

    assertTrue(read.thrown instanceof InterruptedIOException);
    assertTrue("The interrupt flag should be restored", read.interruptedAfterThrow);
  }

  @Test
  public void closeEndsBlockedRead() throws IOException, InterruptedException {
    final BlockedRead read = BlockedRead.begin(30_000);
    read.stream.close();
    read.awaitEnd();

    assertEquals("Stream is closed", read.thrown.getMessage());
  }

  @Test
  public void wakeupWithoutDataKeepsReadDeadline() throws InterruptedException {
    final long start = System.nanoTime();
    final BlockedRead read = BlockedRead.begin(1_000);
    Thread.sleep(800);
    final long wakeup = System.nanoTime();
    read.stream.writeError();
    read.awaitEnd();

    assertEquals("Timed out", read.thrown.getMessage());
    final long end = System.nanoTime();
    assertTrue("The wakeup should not end the read early", (end - start) / 1_000_000 >= 1_000);
    assertTrue(
        "The deadline should count from the start of the read", (end - wakeup) / 1_000_000 < 900);
  }

  @Test
  public void wakeupWithoutDataKeepsUntimedReadWaiting() throws IOException, InterruptedException {
    final BlockedRead read = BlockedRead.begin(0);
    // Let at least 1 ms pass, so a read that wrongly times its wait would fail.
    Thread.sleep(5);
    read.stream.writeError();
    Thread.sleep(50);
    assertTrue("The untimed read should still be waiting", read.isAlive());

    read.stream.appendBuffer(new byte[1]);
    read.awaitEnd();
    assertNull(read.thrown);
    assertEquals(1, read.bytesRead);
  }
}
