---
id: codex-setup
title: Connect Codex
integration: codex
summary: Use the Codex installation on this computer and verify sign-in.
---
Open **Tools → Check again**. If Codex shows **Signed in**, you can use it for chat and tasks. No separate install is needed. Demo tasks stay local.

## 1. Find Codex

Slop Studio checks the host app's Codex runtime, your system PATH and common installation folders. On macOS this includes the CLI inside ChatGPT.app and Codex.app in Applications or your user Applications folder. Use the same operating system account for both apps.

For a custom installation, set SLOP_CODEX_PATH in the environment that launches Slop Studio. Use the absolute path to the executable (codex.exe on Windows), without arguments. Restart Slop Studio after changing the environment.

## 2. Install a standalone CLI if needed

If no compatible runtime is available, install [Node.js and npm](https://nodejs.org/) and run these commands in Terminal or PowerShell.

```sh
npm install -g @openai/codex
codex --version
codex login
codex login status
```

Follow the sign-in instructions. If you use the desktop app's bundled runtime, sign in from that app instead.

## 3. Check the connection

Open Tools and run the checks again. Enable Codex in Settings and in the project. Open Codex sessions to set up any missing chats. Sending messages and running AI tasks uses your Codex allowance.

See the [Codex CLI guide](https://developers.openai.com/codex/cli/) for other installation options.
