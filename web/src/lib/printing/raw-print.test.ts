import { createRequire } from "node:module";
import fs from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const rawPrintPath = "../../../electron/raw-print.cjs";
const { printRawWindows } = require(rawPrintPath) as {
  printRawWindows(
    printerName: string,
    bytes: Uint8Array | number[],
    options?: {
      execFile?: (file: string, args: string[], options: Record<string, unknown>, callback: (error: Error | null, stdout: string, stderr: string) => void) => void;
      timeoutMs?: number;
    },
  ): Promise<void>;
};

const tempPaths: string[] = [];

afterEach(() => {
  for (const file of tempPaths.splice(0)) fs.rmSync(file, { recursive: true, force: true });
});

describe("Windows RAW print runner", () => {
  it("writes the ESC/POS bytes to a temp file, passes safe arguments, and cleans up", async () => {
    const calls: { file: string; args: string[]; options: Record<string, unknown> }[] = [];
    let jobPath = "";
    let scriptPath = "";
    let sentBytes: number[] = [];
    let script = "";

    await printRawWindows("POS-80-Series", new Uint8Array([27, 64, 72, 105, 10]), {
      timeoutMs: 1234,
      execFile: (file, args, options, callback) => {
        calls.push({ file, args, options });
        const printerAt = args.indexOf("-PrinterName");
        const fileAt = args.indexOf("-FilePath");
        const scriptAt = args.indexOf("-File");
        expect(printerAt).toBeGreaterThan(-1);
        expect(fileAt).toBeGreaterThan(-1);
        expect(scriptAt).toBeGreaterThan(-1);
        expect(args[printerAt + 1]).toBe("POS-80-Series");
        expect(args[fileAt + 1]).not.toBe("POS-80-Series");
        jobPath = args[fileAt + 1];
        scriptPath = args[scriptAt + 1];
        tempPaths.push(jobPath, scriptPath);
        sentBytes = [...fs.readFileSync(jobPath)];
        script = fs.readFileSync(scriptPath, "utf8");
        callback(null, "", "");
      },
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].file.toLowerCase()).toMatch(/powershell(\.exe)?$/);
    expect(calls[0].options.timeout).toBe(1234);
    expect(calls[0].options.windowsHide).toBe(true);
    expect(sentBytes).toEqual([27, 64, 72, 105, 10]);
    expect(script).toContain("winspool.drv");
    expect(script).toContain("RAW");
    expect(script).toContain("GetJob");
    expect(script).toContain("SetJob");
    const waitAt = calls[0].args.indexOf("-WaitMs");
    expect(waitAt).toBeGreaterThan(-1);
    expect(Number(calls[0].args[waitAt + 1])).toBeGreaterThan(0);
    expect(fs.existsSync(jobPath)).toBe(false);
    expect(fs.existsSync(scriptPath)).toBe(false);
  });

  it("refuses to run without a named Windows printer", async () => {
    let ran = false;
    await expect(printRawWindows("  ", new Uint8Array([27]), {
      execFile: () => { ran = true; },
    })).rejects.toThrow(/Windows printer/i);
    expect(ran).toBe(false);
  });

  it("returns a clear error and still removes temp files when PowerShell fails", async () => {
    let jobPath = "";
    let scriptPath = "";
    const failure = Object.assign(new Error("Command failed"), {
      code: 1,
      stderr: "Printer POS-80-Series was not found.",
    });

    await expect(printRawWindows("POS-80-Series", new Uint8Array([27, 64]), {
      execFile: (_file, args, _options, callback) => {
        jobPath = args[args.indexOf("-FilePath") + 1];
        scriptPath = args[args.indexOf("-File") + 1];
        tempPaths.push(jobPath, scriptPath);
        callback(failure, "", failure.stderr);
      },
    })).rejects.toThrow(/POS-80-Series.*not found/i);

    expect(fs.existsSync(jobPath)).toBe(false);
    expect(fs.existsSync(scriptPath)).toBe(false);
  });

  it("reports a timeout clearly and cleans up", async () => {
    let jobPath = "";
    let scriptPath = "";
    const timeout = Object.assign(new Error("killed"), { killed: true, signal: "SIGTERM" });

    await expect(printRawWindows("POS-80-Series", new Uint8Array([27, 64]), {
      timeoutMs: 250,
      execFile: (_file, args, _options, callback) => {
        jobPath = args[args.indexOf("-FilePath") + 1];
        scriptPath = args[args.indexOf("-File") + 1];
        tempPaths.push(jobPath, scriptPath);
        callback(timeout, "", "");
      },
    })).rejects.toThrow(/timed out/i);

    expect(fs.existsSync(jobPath)).toBe(false);
    expect(fs.existsSync(scriptPath)).toBe(false);
  });
});
