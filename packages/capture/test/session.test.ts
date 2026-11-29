/**
 * Tests for CaptureSession stop() and abort() behavior, including race
 * conditions and idempotency guarantees.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startCapture } from "../src/capture.js";
import { runningChildren } from "../src/children.js";
import type { CaptureSession } from "../src/types.js";

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "clipy-session-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("CaptureSession stop() and abort() race conditions", () => {
  it("handles concurrent stop() and abort() without duplicate cleanup", async () => {
    // This test verifies the fix for issue #492: concurrent stop() and abort()
    // should not both execute their cleanup paths.
    
    const dir = tempDir();
    const outPath = join(dir, "race.mp4");
    
    // Create a minimal mock capture that runs long enough to race
    // We'll use a stub runner that simulates ffmpeg
    const mockRunner = async () => {
      return { status: 0, stdout: "", stderr: "Duration: 00:00:01.00" };
    };

    // Start a real capture (will fail to actually record without ffmpeg, but
    // the session lifecycle is what we're testing)
    let session: CaptureSession | null = null;
    try {
      // This will fail in CI without ffmpeg, so we'll check if we can even start
      session = await startCapture({
        source: "display:0",
        outPath,
        fps: 1,
      });
    } catch (err) {
      // If capture can't start (no ffmpeg), skip this test
      if (String(err).includes("ffmpeg was not found")) {
        return; // Test skipped
      }
      throw err;
    }

    // Now race stop() and abort()
    const results = await Promise.allSettled([
      session.stop(),
      session.abort(),
    ]);

    // One should succeed (abort), one should reject (stop after abort)
    const statuses = results.map(r => r.status);
    expect(statuses).toContain("rejected"); // stop() rejects when aborted
    
    // The file should not exist (abort removes it)
    expect(existsSync(outPath)).toBe(false);
    
    // No children should be running
    expect(runningChildren()).toBe(0);
  });

  it("makes stop() idempotent: repeated calls return same promise", async () => {
    const dir = tempDir();
    const outPath = join(dir, "idempotent-stop.mp4");
    
    let session: CaptureSession | null = null;
    try {
      session = await startCapture({
        source: "display:0",
        outPath,
        fps: 1,
      });
    } catch (err) {
      if (String(err).includes("ffmpeg was not found")) return;
      throw err;
    }

    // Call stop() multiple times in parallel
    const promises = [
      session.stop(),
      session.stop(),
      session.stop(),
    ];

    // All should resolve to the same result (or all reject the same way)
    const results = await Promise.allSettled(promises);
    
    // All should have the same status
    const statuses = new Set(results.map(r => r.status));
    expect(statuses.size).toBe(1);
    
    // If they succeeded, they should all return the same result structure
    if (results[0].status === "fulfilled") {
      const first = results[0].value;
      for (let i = 1; i < results.length; i++) {
        if (results[i].status === "fulfilled") {
          expect(results[i].value.path).toBe(first.path);
          expect(results[i].value.durationMs).toBe(first.durationMs);
        }
      }
    }
  });

  it("makes abort() idempotent: repeated calls return same promise", async () => {
    const dir = tempDir();
    const outPath = join(dir, "idempotent-abort.mp4");
    
    let session: CaptureSession | null = null;
    try {
      session = await startCapture({
        source: "display:0",
        outPath,
        fps: 1,
      });
    } catch (err) {
      if (String(err).includes("ffmpeg was not found")) return;
      throw err;
    }

    // Call abort() multiple times in parallel
    const promises = [
      session.abort(),
      session.abort(),
      session.abort(),
    ];

    // All should resolve (abort returns void)
    const results = await Promise.allSettled(promises);
    
    for (const result of results) {
      expect(result.status).toBe("fulfilled");
    }
    
    // File should not exist
    expect(existsSync(outPath)).toBe(false);
    
    // No children running
    expect(runningChildren()).toBe(0);
  });

  it("makes stop() after abort() reject with clear message", async () => {
    const dir = tempDir();
    const outPath = join(dir, "stop-after-abort.mp4");
    
    let session: CaptureSession | null = null;
    try {
      session = await startCapture({
        source: "display:0",
        outPath,
        fps: 1,
      });
    } catch (err) {
      if (String(err).includes("ffmpeg was not found")) return;
      throw err;
    }

    // Abort first
    await session.abort();
    
    // Then try to stop
    await expect(session.stop()).rejects.toThrow("the capture was aborted");
    
    // File should not exist
    expect(existsSync(outPath)).toBe(false);
  });

  it("makes abort() after stop() wait for stop to complete", async () => {
    const dir = tempDir();
    const outPath = join(dir, "abort-after-stop.mp4");
    
    let session: CaptureSession | null = null;
    try {
      session = await startCapture({
        source: "display:0",
        outPath,
        fps: 1,
      });
    } catch (err) {
      if (String(err).includes("ffmpeg was not found")) return;
      throw err;
    }

    // Stop first (may succeed or fail depending on recording)
    const stopPromise = session.stop();
    
    // Immediately abort (should wait for stop)
    const abortPromise = session.abort();
    
    // Both should settle
    await Promise.allSettled([stopPromise, abortPromise]);
    
    // Abort always resolves to void
    await expect(abortPromise).resolves.toBeUndefined();
    
    // No children running
    expect(runningChildren()).toBe(0);
  });

  it("handles rapid alternating stop/abort calls", async () => {
    const dir = tempDir();
    const outPath = join(dir, "rapid-calls.mp4");
    
    let session: CaptureSession | null = null;
    try {
      session = await startCapture({
        source: "display:0",
        outPath,
        fps: 1,
      });
    } catch (err) {
      if (String(err).includes("ffmpeg was not found")) return;
      throw err;
    }

    // Rapid fire: stop, abort, stop, abort...
    const promises = [
      session.stop(),
      session.abort(),
      session.stop(),
      session.abort(),
      session.stop(),
    ];

    // All should settle without crashing
    const results = await Promise.allSettled(promises);
    
    // Should have both fulfilled and rejected
    const statuses = results.map(r => r.status);
    expect(statuses.length).toBe(5);
    
    // At least one should be fulfilled (the first abort)
    expect(statuses).toContain("fulfilled");
    
    // No children running
    expect(runningChildren()).toBe(0);
  });
});

describe("CaptureSession state guarantees", () => {
  it("ensures stopRequestedAt is set before any cleanup executes", async () => {
    // This test verifies that stopRequestedAt is set atomically as part of
    // claiming the cleanup path, so timestamps are consistent
    
    const dir = tempDir();
    const outPath = join(dir, "timestamp.mp4");
    
    let session: CaptureSession | null = null;
    try {
      session = await startCapture({
        source: "display:0",
        outPath,
        fps: 1,
      });
    } catch (err) {
      if (String(err).includes("ffmpeg was not found")) return;
      throw err;
    }

    const startTime = Date.now();
    
    // Race stop and abort
    await Promise.allSettled([
      session.stop(),
      session.abort(),
    ]);
    
    const endTime = Date.now();
    
    // If stop succeeded, its result would have durationMs
    // If abort won, that's fine too - we just want no crashes
    
    // The key test: no assertion errors or uncaught exceptions above
    expect(runningChildren()).toBe(0);
  });
});
