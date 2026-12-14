---
id: codex-setup
title: Set up Codex CLI
integration: codex
summary: Install the command-line app and sign in so Slop Studio can check your setup.
---
Slop Studio checks the Codex version and sign-in status. You can ask the Orchestrator for planning advice or choose Codex for a document draft or review. Demo runs stay local.

## 1. Install Codex

If you already use Codex in your terminal, skip to the next step. Otherwise, open PowerShell and run these commands with [Node.js and npm](https://nodejs.org/) installed.

```powershell
npm install -g @openai/codex
codex --version
```

You should see a version number. If PowerShell can't find the command, reopen the terminal and try again.

## 2. Sign in

```powershell
codex login
```

Follow the sign-in steps in your browser. Then check which account method is active.

```powershell
codex login status
```

## 3. Check again in Slop Studio

Run the integration checks again. If they still can't find Codex, restart the local Slop Studio server from the terminal where the version check worked.

For other installation options, see the [Codex CLI guide](https://developers.openai.com/codex/cli/).
