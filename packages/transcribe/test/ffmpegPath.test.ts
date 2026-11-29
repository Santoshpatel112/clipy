import { describe, expect, it } from "vitest";
import { ffmpegPath } from "../src/audio.js";

describe("ffmpegPath", () => {
  it("returns ffmpeg when CLIPY_FFMPEG is not set", () => {
    const originalEnv = process.env.CLIPY_FFMPEG;
    delete process.env.CLIPY_FFMPEG;
    expect(ffmpegPath()).toBe("ffmpeg");
    if (originalEnv !== undefined) process.env.CLIPY_FFMPEG = originalEnv;
  });

  it("returns the custom path when CLIPY_FFMPEG is set", () => {
    const originalEnv = process.env.CLIPY_FFMPEG;
    process.env.CLIPY_FFMPEG = "/custom/path/to/ffmpeg";
    expect(ffmpegPath()).toBe("/custom/path/to/ffmpeg");
    if (originalEnv !== undefined) process.env.CLIPY_FFMPEG = originalEnv;
    else delete process.env.CLIPY_FFMPEG;
  });

  it("treats empty string CLIPY_FFMPEG as unset and falls back to ffmpeg", () => {
    const originalEnv = process.env.CLIPY_FFMPEG;
    process.env.CLIPY_FFMPEG = "";
    expect(ffmpegPath()).toBe("ffmpeg");
    if (originalEnv !== undefined) process.env.CLIPY_FFMPEG = originalEnv;
    else delete process.env.CLIPY_FFMPEG;
  });

  it("treats whitespace-only CLIPY_FFMPEG as unset and falls back to ffmpeg", () => {
    const originalEnv = process.env.CLIPY_FFMPEG;
    
    process.env.CLIPY_FFMPEG = "   ";
    expect(ffmpegPath()).toBe("ffmpeg");
    
    process.env.CLIPY_FFMPEG = "\t\n  ";
    expect(ffmpegPath()).toBe("ffmpeg");
    
    process.env.CLIPY_FFMPEG = "     \t     ";
    expect(ffmpegPath()).toBe("ffmpeg");
    
    if (originalEnv !== undefined) process.env.CLIPY_FFMPEG = originalEnv;
    else delete process.env.CLIPY_FFMPEG;
  });

  it("trims whitespace from CLIPY_FFMPEG value", () => {
    const originalEnv = process.env.CLIPY_FFMPEG;
    process.env.CLIPY_FFMPEG = "  /path/to/ffmpeg  ";
    expect(ffmpegPath()).toBe("/path/to/ffmpeg");
    if (originalEnv !== undefined) process.env.CLIPY_FFMPEG = originalEnv;
    else delete process.env.CLIPY_FFMPEG;
  });
});
