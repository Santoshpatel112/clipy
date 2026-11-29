import { describe, expect, it } from "vitest";
import { boundInteractions } from "../src/index.js";

describe("boundInteractions temporal ordering", () => {
  it("preserves original order when events are within limit", () => {
    const events = [
      { kind: "move", time_ms: 100, x: 10, y: 10 },
      { kind: "down", time_ms: 200, button: 1, x: 10, y: 10 },
      { kind: "scroll", time_ms: 300, delta_y: -50, x: 10, y: 10 },
      { kind: "up", time_ms: 400, button: 1, x: 10, y: 10 },
    ];
    const result = boundInteractions(events, 1000);
    expect(result).toEqual(events);
  });

  it("preserves temporal order when thinning events at same timestamp", () => {
    // Events at identical timestamps from different categories
    const events = [
      { kind: "scroll", time_ms: 100, delta_y: -50, x: 10, y: 10 },
      { kind: "down", time_ms: 100, button: 1, x: 10, y: 10 },
      { kind: "move", time_ms: 100, x: 11, y: 10 },
      { kind: "up", time_ms: 100, button: 1, x: 11, y: 10 },
      { kind: "scroll", time_ms: 100, delta_y: -50, x: 11, y: 10 },
    ];

    // Keep only 3 events - should maintain original index order
    const result = boundInteractions(events, 3);
    
    // Result should preserve original ordering by index
    // Not reorder by category (edges before scrolls before moves)
    expect(result.length).toBe(3);
    
    // Check that relative order is preserved
    const originalIndices: number[] = [];
    for (const kept of result) {
      const idx = events.indexOf(kept);
      originalIndices.push(idx);
    }
    
    // Indices should be in ascending order (preserving original sequence)
    for (let i = 1; i < originalIndices.length; i++) {
      expect(originalIndices[i]).toBeGreaterThan(originalIndices[i - 1]);
    }
  });

  it("maintains temporal causality across categories", () => {
    // Scenario: scroll happens, then click happens
    // When thinned, click should still appear after scroll
    const events = [
      { kind: "move", time_ms: 50, x: 10, y: 10 },
      { kind: "scroll", time_ms: 100, delta_y: -50, x: 10, y: 10 },
      { kind: "move", time_ms: 110, x: 10, y: 20 },
      { kind: "down", time_ms: 150, button: 1, x: 10, y: 20 },
      { kind: "up", time_ms: 160, button: 1, x: 10, y: 20 },
      { kind: "move", time_ms: 200, x: 15, y: 25 },
    ];

    const result = boundInteractions(events, 4);
    
    // Find scroll and click in result
    const scrollIdx = result.findIndex(e => e.kind === "scroll");
    const downIdx = result.findIndex(e => e.kind === "down");
    
    // If both are kept, scroll should come before click
    if (scrollIdx !== -1 && downIdx !== -1) {
      expect(scrollIdx).toBeLessThan(downIdx);
    }
  });

  it("preserves order for events with incrementing timestamps", () => {
    const events = [
      { kind: "move", time_ms: 10, x: 1, y: 1 },
      { kind: "down", time_ms: 20, button: 1, x: 2, y: 2 },
      { kind: "scroll", time_ms: 30, delta_y: -10, x: 3, y: 3 },
      { kind: "move", time_ms: 40, x: 4, y: 4 },
      { kind: "up", time_ms: 50, button: 1, x: 5, y: 5 },
      { kind: "scroll", time_ms: 60, delta_y: -20, x: 6, y: 6 },
      { kind: "move", time_ms: 70, x: 7, y: 7 },
      { kind: "annotation", time_ms: 80, active: true },
    ];

    const result = boundInteractions(events, 5);
    
    // Extract timestamps from result
    const timestamps = result.map(e => e.time_ms);
    
    // Timestamps should be in non-decreasing order
    for (let i = 1; i < timestamps.length; i++) {
      expect(timestamps[i]).toBeGreaterThanOrEqual(timestamps[i - 1]);
    }
  });

  it("handles large dataset with mixed timestamps correctly", () => {
    // Create events where different categories have overlapping timestamps
    const events: Array<{ kind: string; time_ms: number; x?: number; y?: number; button?: number; delta_y?: number }> = [];
    
    // Generate 100 events with timestamps 0-99
    for (let i = 0; i < 100; i++) {
      const time = i;
      // Mix of categories
      if (i % 4 === 0) {
        events.push({ kind: "down", time_ms: time, button: 1, x: i, y: i });
      } else if (i % 4 === 1) {
        events.push({ kind: "scroll", time_ms: time, delta_y: -10, x: i, y: i });
      } else if (i % 4 === 2) {
        events.push({ kind: "up", time_ms: time, button: 1, x: i, y: i });
      } else {
        events.push({ kind: "move", time_ms: time, x: i, y: i });
      }
    }

    const result = boundInteractions(events, 50);
    expect(result.length).toBe(50);
    
    // Verify temporal ordering
    const timestamps = result.map(e => e.time_ms);
    for (let i = 1; i < timestamps.length; i++) {
      expect(timestamps[i]).toBeGreaterThanOrEqual(timestamps[i - 1]);
    }
  });

  it("preserves order when only edges exceed limit", () => {
    // Many edges, few scrolls/moves
    const events = [
      { kind: "down", time_ms: 10, button: 1, x: 1, y: 1 },
      { kind: "up", time_ms: 20, button: 1, x: 1, y: 1 },
      { kind: "scroll", time_ms: 25, delta_y: -10, x: 1, y: 1 },
      { kind: "down", time_ms: 30, button: 1, x: 2, y: 2 },
      { kind: "up", time_ms: 40, button: 1, x: 2, y: 2 },
      { kind: "move", time_ms: 45, x: 3, y: 3 },
      { kind: "down", time_ms: 50, button: 1, x: 3, y: 3 },
      { kind: "up", time_ms: 60, button: 1, x: 3, y: 3 },
    ];

    const result = boundInteractions(events, 5);
    
    // Check temporal order
    const timestamps = result.map(e => e.time_ms);
    for (let i = 1; i < timestamps.length; i++) {
      expect(timestamps[i]).toBeGreaterThanOrEqual(timestamps[i - 1]);
    }
  });

  it("does not reorder events by category when at limit", () => {
    // This is the key test: events should stay in original order,
    // not be reordered by category priority
    const events = [
      { kind: "move", time_ms: 100, x: 10, y: 10 },      // index 0
      { kind: "scroll", time_ms: 100, delta_y: -50 },    // index 1
      { kind: "down", time_ms: 100, button: 1, x: 10 },  // index 2
      { kind: "move", time_ms: 100, x: 11, y: 11 },      // index 3
    ];

    // Keep all 4 - but they're at the limit
    const result = boundInteractions(events, 4);
    
    // Should be in original order: move, scroll, down, move
    // NOT category order: down, move, move, scroll
    expect(result[0].kind).toBe("move");
    expect(result[1].kind).toBe("scroll");
    expect(result[2].kind).toBe("down");
    expect(result[3].kind).toBe("move");
  });

  it("maintains order when thinning to very small limit", () => {
    const events = [
      { kind: "scroll", time_ms: 10, delta_y: -50 },
      { kind: "down", time_ms: 20, button: 1, x: 10, y: 10 },
      { kind: "move", time_ms: 30, x: 11, y: 11 },
      { kind: "up", time_ms: 40, button: 1, x: 11, y: 11 },
      { kind: "scroll", time_ms: 50, delta_y: -50 },
    ];

    const result = boundInteractions(events, 2);
    expect(result.length).toBe(2);
    
    // Whatever is kept should maintain temporal order
    if (result.length === 2) {
      const idx0 = events.indexOf(result[0]);
      const idx1 = events.indexOf(result[1]);
      expect(idx1).toBeGreaterThan(idx0);
    }
  });
});
