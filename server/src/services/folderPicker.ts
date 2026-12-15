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
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class StudioFolderPicker {
  // IFileDialog vtable through GetResult. Unused methods reserve their native slots.
  [ComImport, Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IFileDialog {
    [PreserveSig] int Show(IntPtr owner);
    void SetFileTypes(); void SetFileTypeIndex(); void GetFileTypeIndex();
    void Advise(); void Unadvise();
    void SetOptions(uint options); void GetOptions(out uint options);
    void SetDefaultFolder(); void SetFolder(); void GetFolder(); void GetCurrentSelection();
    void SetFileName(); void GetFileName();
    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string text);
    void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
    void SetFileNameLabel();
    void GetResult(out IShellItem result);
  }
  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItem {
    void BindToHandler(); void GetParent();
    void GetDisplayName(uint format, [MarshalAs(UnmanagedType.LPWStr)] out string path);
  }
  public static string Choose(IntPtr owner) {
    var dialog = (IFileDialog)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")));
    IShellItem item = null;
    try {
      uint options;
      dialog.GetOptions(out options);
      dialog.SetOptions(options | 0x20 | 0x40 | 0x800); // Pick folders, filesystem only, path must exist.
      dialog.SetTitle("Choose a folder for your game projects");
      dialog.SetOkButtonLabel("Select folder");
      int hr = dialog.Show(owner);
      if (hr == unchecked((int)0x800704C7)) return null;
      Marshal.ThrowExceptionForHR(hr);
      dialog.GetResult(out item);
      string path;
      item.GetDisplayName(0x80058000, out path);
      return path;
    } finally {
      if (item != null) Marshal.ReleaseComObject(item);
      Marshal.ReleaseComObject(dialog);
    }
  }
}
'@
try {
  $owner.ShowInTaskbar = $false
  $owner.Opacity = 0
  $owner.TopMost = $true
  $owner.Show()
  $folder = [StudioFolderPicker]::Choose($owner.Handle)
  if ($folder) { [Console]::Write($folder) }
} finally {
  $owner.Dispose()
}`;

const godotPicker = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()
$owner = [System.Windows.Forms.Form]::new()
$dialog = [System.Windows.Forms.OpenFileDialog]::new()
try {
  $owner.ShowInTaskbar = $false
  $owner.Opacity = 0
  $owner.TopMost = $true
  $owner.Show()
  $dialog.Title = 'Choose your Godot 4 editor'
  $dialog.Filter = 'Godot editor (*.exe)|*.exe'
  if ($dialog.ShowDialog($owner) -eq 'OK') { [Console]::Write($dialog.FileName) }
} finally {
  $dialog.Dispose()
  $owner.Dispose()
}`;

let open = false;
export async function pickProjectsFolder(signal: AbortSignal): Promise<string | null> {
  return pickPath(signal, picker);
}

export async function pickGodotEditor(signal: AbortSignal) {
  return pickPath(signal, godotPicker);
}

async function pickPath(signal: AbortSignal, script: string): Promise<string | null> {
  if (process.platform !== 'win32') throw new ApiError(501, 'Enter the full folder path on this computer.');
  if (open) throw new ApiError(409, 'A picker is already open. Check your desktop.');
  const binary = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  open = true;
  try {
    return await new Promise((resolve, reject) => {
      execFile(binary, ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-Command', script], {
        encoding: 'utf8', shell: false, windowsHide: true, signal, timeout: 180_000, maxBuffer: 16_384,
      }, (error, output) => {
        if (error || (output && !path.isAbsolute(output))) {
          reject(new ApiError(503, 'Could not open the Windows picker. Try again.'));
        } else if (output.length > 500) {
          reject(new ApiError(400, 'Choose a path under 500 characters.'));
        } else resolve(output || null);
      });
    });
  } finally {
    open = false;
  }
}
