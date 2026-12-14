---
id: roblox-studio-mcp
title: Connect Codex to Roblox Studio
integration: robloxMcp
summary: Use Studio's built-in MCP server to let Codex inspect a place, edit scripts, and run playtests.
---
Only connect tools you trust. A connected client can read and edit any place your Roblox account can open.

## 1. Enable the server

Install or update [Roblox Studio](https://create.roblox.com/docs/studio/setup), sign in, and open **Assistant**. Select **… → Manage MCP Servers** and turn on **Enable Studio as MCP server**.

## 2. Connect Codex CLI

Expand **Quick connect** and turn on **Codex CLI**. If it doesn't appear, check that Codex CLI is installed and restart Studio.

As an alternative on Windows, register the server once in PowerShell.

```powershell
codex mcp add Roblox_Studio -- cmd.exe /c "%LOCALAPPDATA%\Roblox\mcp.bat"
```

You can also add this entry to `%USERPROFILE%\.codex\config.toml` if you manage your settings by hand. Use only one setup method.

```toml
[mcp_servers.Roblox_Studio]
command = "cmd.exe"
args = ["/c", '%LOCALAPPDATA%\Roblox\mcp.bat']
```

## 3. Check the connection

Restart Codex and run the following command.

```powershell
codex mcp list
```

Look for the Roblox Studio entry. Open **Tools** in Slop Studio and choose **Check again**. On Windows, **Connected** means the built-in MCP server reported an open Studio session. A registered server alone is not enough.

Open the place you plan to test. If several places are open, tell Codex which one to use before asking for changes.

See the [Roblox Studio MCP guide](https://create.roblox.com/docs/studio/mcp) and [Codex MCP settings](https://developers.openai.com/codex/mcp/) for more options.
