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

If Quick connect is unavailable, you can register the default installation once in a terminal. Use only one registration method.

```text
{{studioCommand}}
```

## 3. Check the connection

Restart Codex and run `codex mcp list`. Look for the Roblox Studio entry. In Slop Studio, open **Tools** and choose **Check again**.

**Connected** means the built-in server reported an open Studio session. Before building, keep one place open in **Edit** mode. Stop a running playtest first.

See the [Roblox Studio MCP guide](https://create.roblox.com/docs/studio/mcp) and [Codex MCP settings](https://developers.openai.com/codex/mcp/) for more options.
