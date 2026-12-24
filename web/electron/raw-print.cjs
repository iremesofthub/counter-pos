/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");

const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_JOB_BYTES = 5 * 1024 * 1024;

// The job bytes and printer name are passed as arguments and files, never interpolated
// into PowerShell or a command line. winspool.drv keeps the job RAW, so the printer
// receives the ESC/POS bytes untouched (including images, QR codes and cut commands).
const POWERSHELL_SCRIPT = `param(
  [Parameter(Mandatory = $true)][string]$PrinterName,
  [Parameter(Mandatory = $true)][string]$FilePath,
  [Parameter(Mandatory = $true)][int]$WaitMs
)

$ErrorActionPreference = "Stop"

Add-Type -TypeDefinition @"
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class CounterRawPrinter
{
    private const int JOB_STATUS_PAUSED = 0x00000001;
    private const int JOB_STATUS_ERROR = 0x00000002;
    private const int JOB_STATUS_DELETING = 0x00000004;
    private const int JOB_STATUS_OFFLINE = 0x00000020;
    private const int JOB_STATUS_PAPEROUT = 0x00000040;
    private const int JOB_STATUS_PRINTED = 0x00000080;
    private const int JOB_STATUS_DELETED = 0x00000100;
    private const int JOB_STATUS_BLOCKED_DEVQ = 0x00000200;
    private const int JOB_STATUS_USER_INTERVENTION = 0x00000400;
    private const int JOB_STATUS_COMPLETE = 0x00001000;
    private const int JOB_CONTROL_CANCEL = 3;

    [StructLayout(LayoutKind.Sequential)]
    private struct JOB_INFO_1
    {
        public int JobId;
        public IntPtr pPrinterName;
        public IntPtr pMachineName;
        public IntPtr pUserName;
        public IntPtr pDocument;
        public IntPtr pDatatype;
        public IntPtr pStatus;
        public int Status;
        public int Priority;
        public int Position;
        public int TotalPages;
        public int PagesPrinted;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private class DOC_INFO_1
    {
        [MarshalAs(UnmanagedType.LPWStr)]
        public string pDocName;
        [MarshalAs(UnmanagedType.LPWStr)]
        public string pOutputFile;
        [MarshalAs(UnmanagedType.LPWStr)]
        public string pDatatype;
    }

    [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool OpenPrinter(string pPrinterName, out IntPtr phPrinter, IntPtr pDefault);

    [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern int StartDocPrinter(IntPtr hPrinter, int level, [In] DOC_INFO_1 pDocInfo);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool StartPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool EndPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool EndDocPrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", EntryPoint = "GetJobW", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool GetJob(IntPtr hPrinter, int jobId, int level, IntPtr pJob, int cbBuf, out int pcbNeeded);

    [DllImport("winspool.drv", EntryPoint = "SetJobW", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool SetJob(IntPtr hPrinter, int jobId, int level, IntPtr pJob, int command);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool ClosePrinter(IntPtr hPrinter);

    private static Exception Win32(string step)
    {
        int code = Marshal.GetLastWin32Error();
        return new Exception(step + " failed (" + new Win32Exception(code).Message + ", error " + code + ").");
    }

    private static bool TryGetJobStatus(IntPtr printer, int jobId, out int status)
    {
        int needed = 0;
        GetJob(printer, jobId, 1, IntPtr.Zero, 0, out needed);
        if (needed <= 0)
        {
            status = 0;
            return false;
        }
        IntPtr buffer = Marshal.AllocHGlobal(needed);
        try
        {
            if (!GetJob(printer, jobId, 1, buffer, needed, out needed))
            {
                status = 0;
                return false;
            }
            JOB_INFO_1 info = (JOB_INFO_1)Marshal.PtrToStructure(buffer, typeof(JOB_INFO_1));
            status = info.Status;
            return true;
        }
        finally
        {
            Marshal.FreeHGlobal(buffer);
        }
    }

    private static void CancelJob(IntPtr printer, int jobId)
    {
        try
        {
            SetJob(printer, jobId, 0, IntPtr.Zero, JOB_CONTROL_CANCEL);
        }
        catch
        {
            // The queue may already have removed the failed job.
        }
    }

    private static void WaitForJob(IntPtr printer, int jobId, int waitMs)
    {
        int errorFlags = JOB_STATUS_ERROR | JOB_STATUS_OFFLINE | JOB_STATUS_PAPEROUT |
            JOB_STATUS_BLOCKED_DEVQ | JOB_STATUS_USER_INTERVENTION |
            JOB_STATUS_DELETING | JOB_STATUS_DELETED;
        int doneFlags = JOB_STATUS_PRINTED | JOB_STATUS_COMPLETE;
        int deadline = unchecked(Environment.TickCount + waitMs);

        while (true)
        {
            int status;
            // A missing job has left the queue, which is how Windows reports a completed RAW job.
            if (!TryGetJobStatus(printer, jobId, out status))
                return;
            if ((status & errorFlags) != 0)
            {
                CancelJob(printer, jobId);
                throw new Exception("The Windows print queue reported an error (job status " + status + "). Check that the printer is switched on, connected, and has paper.");
            }
            if ((status & doneFlags) != 0)
                return;
            if (unchecked(Environment.TickCount - deadline) >= 0)
            {
                CancelJob(printer, jobId);
                throw new Exception("Printing timed out waiting for the printer to finish the job. Check that the printer is switched on, connected, and has paper.");
            }
            System.Threading.Thread.Sleep(150);
        }
    }

    public static void Send(string printerName, byte[] data, int waitMs)
    {
        IntPtr printer = IntPtr.Zero;
        bool docStarted = false;
        bool pageStarted = false;
        IntPtr buffer = IntPtr.Zero;
        try
        {
            if (!OpenPrinter(printerName, out printer, IntPtr.Zero))
                throw Win32("OpenPrinter");
            DOC_INFO_1 info = new DOC_INFO_1();
            info.pDocName = "Counter Cashier receipt";
            info.pOutputFile = null;
            info.pDatatype = "RAW";
            int jobId = StartDocPrinter(printer, 1, info);
            if (jobId == 0)
                throw Win32("StartDocPrinter");
            docStarted = true;
            if (!StartPagePrinter(printer))
                throw Win32("StartPagePrinter");
            pageStarted = true;
            buffer = Marshal.AllocHGlobal(data.Length);
            Marshal.Copy(data, 0, buffer, data.Length);
            int written = 0;
            if (!WritePrinter(printer, buffer, data.Length, out written))
                throw Win32("WritePrinter");
            if (written != data.Length)
                throw new Exception("WritePrinter sent " + written + " of " + data.Length + " bytes.");
            if (!EndPagePrinter(printer))
                throw Win32("EndPagePrinter");
            pageStarted = false;
            if (!EndDocPrinter(printer))
                throw Win32("EndDocPrinter");
            docStarted = false;
            WaitForJob(printer, jobId, waitMs);
        }
        finally
        {
            if (pageStarted) EndPagePrinter(printer);
            if (docStarted) EndDocPrinter(printer);
            if (buffer != IntPtr.Zero) Marshal.FreeHGlobal(buffer);
            if (printer != IntPtr.Zero) ClosePrinter(printer);
        }
    }
}
"@

try {
  $bytes = [System.IO.File]::ReadAllBytes($FilePath)
  [CounterRawPrinter]::Send($PrinterName, $bytes, $WaitMs)
} catch {
  $message = $_.Exception.Message
  if ($_.Exception.InnerException -and $_.Exception.InnerException.Message) {
    $message = $_.Exception.InnerException.Message
  }
  [Console]::Error.WriteLine($message)
  exit 1
}
`;

function normalizeBytes(value) {
  if (!(value instanceof Uint8Array) && !Array.isArray(value)) {
    throw new Error("The receipt has no printable data.");
  }
  if (value.length === 0) throw new Error("The receipt has no printable data.");
  if (value.length > MAX_JOB_BYTES) throw new Error("The receipt is too large to print.");
  const bytes = new Uint8Array(value.length);
  for (let index = 0; index < value.length; index += 1) {
    const byte = Number(value[index]);
    if (!Number.isInteger(byte) || byte < 0 || byte > 255) {
      throw new Error("The receipt contains invalid printer data.");
    }
    bytes[index] = byte;
  }
  return bytes;
}

function powerShellPath() {
  const root = process.env.SystemRoot || process.env.windir || "C:\\Windows";
  const full = path.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return fs.existsSync(full) ? full : "powershell.exe";
}

function cleanup(directory) {
  try {
    fs.rmSync(directory, { recursive: true, force: true });
  } catch {
    // A leftover temp folder must never hide the real print result.
  }
}

/**
 * Sends bytes as one RAW Windows print job to an exact installed queue name.
 * Never chooses a default printer or falls back to another queue.
 */
function printRawWindows(printerName, bytes, options = {}) {
  const name = typeof printerName === "string" ? printerName.trim() : "";
  if (!name) return Promise.reject(new Error("Choose a Windows printer queue before printing."));
  if (name.length > 255 || /[\r\n\0]/.test(name)) {
    return Promise.reject(new Error("The Windows printer name is invalid."));
  }

  let data;
  try {
    data = normalizeBytes(bytes);
  } catch (error) {
    return Promise.reject(error);
  }

  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs
    : DEFAULT_TIMEOUT_MS;
  // Leave headroom for PowerShell to report its own queue error before execFile kills it.
  const waitMs = Math.max(250, Math.min(12_000, Math.floor(timeoutMs) - 1_000));
  const run = typeof options.execFile === "function" ? options.execFile : execFile;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "counter-raw-print-"));
  const jobPath = path.join(tempDir, "receipt.bin");
  const scriptPath = path.join(tempDir, "raw-print.ps1");

  try {
    fs.writeFileSync(jobPath, Buffer.from(data));
    fs.writeFileSync(scriptPath, POWERSHELL_SCRIPT, "utf8");
  } catch (error) {
    cleanup(tempDir);
    const message = error instanceof Error ? error.message : String(error);
    return Promise.reject(new Error(`Could not prepare the print job: ${message}`));
  }

  return new Promise((resolve, reject) => {
    try {
      run(
        powerShellPath(),
        [
          "-NoLogo",
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          scriptPath,
          "-PrinterName",
          name,
          "-FilePath",
          jobPath,
          "-WaitMs",
          String(waitMs),
        ],
        { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 64 },
        (error, _stdout, stderr) => {
          cleanup(tempDir);
          if (!error) {
            resolve();
            return;
          }
          const timedOut = error.killed === true || error.signal === "SIGTERM" || error.code === "ETIMEDOUT";
          if (timedOut) {
            reject(new Error(`Printing to "${name}" timed out after ${timeoutMs} ms.`));
            return;
          }
          const detail = String(stderr || "").trim() || String(error.message || error).trim();
          reject(new Error(`Printing to "${name}" failed: ${detail}`));
        },
      );
    } catch (error) {
      cleanup(tempDir);
      const message = error instanceof Error ? error.message : String(error);
      reject(new Error(`Printing to "${name}" failed: ${message}`));
    }
  });
}

module.exports = { printRawWindows, DEFAULT_TIMEOUT_MS, MAX_JOB_BYTES };
