---
id: godot-setup
title: Run Godot 4 locally
integration: godot
summary: Create game files with the editor closed. Install Godot 4 for local runs and checks.
---
## 1. Install the engine

Download [Godot 4](https://godotengine.org/download/) and extract it to a permanent folder. The standard edition supports GDScript. On Windows choose the executable ending in `_console.exe` if available.

## 2. Tell Slop Studio where to find it

On Windows, start Godot 4 and select **Tools → Check again**. Slop Studio recognizes portable Godot builds by their Windows version information and remembers the path when you close the editor.

If the editor has a different filename, open **Tools → Godot → Choose Godot .exe**. Select the extracted editor executable, not the installer or an exported game. Slop Studio checks the Godot 4 version metadata without launching the file. Repeat this step after moving the editor. For custom builds without version metadata, set `GODOT_PATH`.

If `godot4` or `godot` already works in your terminal, open **Tools** and select **Check again**. Otherwise set the user environment variable `GODOT_PATH` to the full executable path. Replace the example below with your actual filename.

```powershell
$env:GODOT_PATH = 'C:\Tools\Godot\Godot_v4.5-stable_win64_console.exe'
& $env:GODOT_PATH --headless --version
[Environment]::SetEnvironmentVariable('GODOT_PATH', $env:GODOT_PATH, 'User')
```

Restart Slop Studio in a new terminal. For a configured executable, **Check again** runs the [headless version command](https://docs.godotengine.org/en/stable/tutorials/editor/command_line_tutorial.html) without opening the editor. A successful check confirms the engine is available. You still need to run the game to test gameplay.
