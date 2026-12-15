---
id: godot-mcp
title: Connect Godot MCP to Codex
integration: godotMcp
summary: Optionally verify a local MCP server. Creating game files works without MCP.
---
## 1. Choose a server

Use a server you trust. It may read or change your projects. Follow its installation guide and enable its editor plugin if required. Some servers only work while the editor is open.

## 2. Register it with Codex

Use a name containing **godot**. Choose one method.

- **Local HTTP** — Start the server and register its actual Streamable HTTP endpoint. Slop Studio can probe loopback endpoints without authentication.

```powershell
codex mcp add godot --url http://127.0.0.1:8000/mcp
```

- **Node** — Install and build a trusted local server such as [Godot MCP](https://github.com/Coding-Solo/godot-mcp). Replace the example path with its actual entry script. Setting `GODOT_MCP_SCRIPT` allows Slop Studio to run this specific script during checks. Use the same absolute path in both settings.

```powershell
$script = 'C:\Tools\godot-mcp\build\index.js'
codex mcp add godot -- node "$script"
[Environment]::SetEnvironmentVariable('GODOT_MCP_SCRIPT', $script, 'User')
```

## 3. Verify

Restart Slop Studio from a new terminal and restart Codex. Run `codex mcp list`, then choose **Check again** in **Tools**. The check requests the available tools without running a game or editing files. Node servers start on demand and close after the check. Other configurations, including npx launchers, may appear as registered but unverified.
