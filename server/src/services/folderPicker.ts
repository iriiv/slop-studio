import { execFile } from 'node:child_process';
import path from 'node:path';
import { ApiError } from '../lib/errors';

// A fixed script with no input from HTTP or project files. The hidden owner keeps
// the Windows folder dialog above the browser even when the server has no console.
const picker = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()
$owner = [System.Windows.Forms.Form]::new()
$dialog = [System.Windows.Forms.FolderBrowserDialog]::new()
try {
  $owner.ShowInTaskbar = $false
  $owner.Opacity = 0
  $owner.TopMost = $true
  $owner.Show()
  $dialog.Description = 'Choose where Slop Studio will save new game projects'
  if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {
    [Console]::Write($dialog.SelectedPath)
  }
} finally {
  $dialog.Dispose()
  $owner.Dispose()
}`;

let open = false;
export async function pickProjectsFolder(signal: AbortSignal): Promise<string | null> {
  if (process.platform !== 'win32') throw new ApiError(501, 'Enter the full folder path on this computer.');
  if (open) throw new ApiError(409, 'A folder picker is already open. Check your desktop.');
  const binary = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  open = true;
  try {
    return await new Promise((resolve, reject) => {
      execFile(binary, ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-Command', picker], {
        encoding: 'utf8', shell: false, windowsHide: true, signal, timeout: 180_000, maxBuffer: 16_384,
      }, (error, output) => {
        if (error || (output && !path.isAbsolute(output))) {
          reject(new ApiError(503, 'Could not open the folder picker. Type or paste the full folder path.'));
        } else if (output.length > 500) {
          reject(new ApiError(400, 'Choose a folder with a path under 500 characters.'));
        } else resolve(output || null);
      });
    });
  } finally {
    open = false;
  }
}
