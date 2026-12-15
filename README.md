<h1 align="center">Slop Studio</h1>

<p align="center">Plan a game, put your team to work and review the results in a pixel-art office.</p>

<p align="center">
  <a href="https://github.com/iriiv/slop-studio/releases/latest"><strong>Download Slop Studio</strong></a> ·
  <a href="#one-command">Run with npx</a> ·
  <a href="#use-the-office">Office guide</a> ·
  <a href="https://github.com/iriiv/slop-studio/issues">Report a bug</a>
</p>

![Animated Slop Studio office with developers at their desks, a teammate walking through the aisle and a cat exploring the workspace](docs/office.gif)

Start at **Reception** with a game idea. Answer a few questions, collect art references and export a Markdown plan as a ZIP. Planning works locally without AI or a game engine.

Connect **Codex** to assign tasks to specialists, follow their conversations and review their work. Build a prototype in **Godot 4** or connect **Roblox Studio** through MCP for live playtests and screenshot reviews.

## Desktop app

Choose your download from the [latest release](https://github.com/iriiv/slop-studio/releases/latest). The app includes the interface, local server and Electron runtime. Open **Tools** to check for Codex on this computer. Install the game engines separately.

| Platform | Package |
| --- | --- |
| Windows x64 | Setup installer or Portable EXE |
| macOS | DMG for Apple Silicon (arm64) or Intel (x64) |
| Linux x64 | AppImage or Debian package |

Check the SHA256SUMS.txt file for your download. On macOS, drag Slop Studio from the DMG to Applications. The release notes identify notarized builds. macOS may block downloaded ad-hoc previews. In that case use a notarized build or build from source. Windows may block unsigned previews. For Linux AppImage, make the file executable before opening it.

The app starts a private local server on 127.0.0.1 port 18787 and stops it when the main window closes. Games default to `Slop Studio Games` in your home folder. The index lives in the Electron user data folder under `Slop Studio/data` (Windows Roaming AppData, macOS Application Support, or Linux user config). Back up both. Desktop uses a separate index from the web launcher, including when using the portable EXE.

### Build desktop packages

Run these commands from the repository root with Node.js 24 and npm. In Windows PowerShell use npm.cmd if script execution is restricted.

```sh
npm ci
npm run desktop:install
npm run desktop:build
```

Use `npm run desktop` to open the desktop app from source. Local packaging targets the host OS and architecture and writes to `release/`. To build all platforms, run **Actions → Desktop packages → Run workflow** on GitHub. Download each platform's artifact from the completed run.

On a Mac, use `npm run desktop:update:mac` to build, verify and install a local preview. Save your work first. This command quits Slop Studio, replaces `/Applications/Slop Studio.app`, opens the new copy and moves its predecessor to the Trash. It leaves project data alone and ejects the image. Ordinary DMG builds clean up their unpacked staging app after packaging. When installing from a downloaded DMG, replace the existing app in Applications and eject the disk image.

To prepare a release, update the root package version and lockfile, commit and push a matching `vX.Y.Z` tag. After all four builds succeed, the workflow creates a draft GitHub Release with checksums. Review the files and publish it manually.

#### macOS signing

Local previews use an ad-hoc signature for the whole application bundle. To verify a local image, run `bash desktop/verify-mac.sh release/SlopStudio-0.1.2-mac-arm64.dmg` with the appropriate filename.

For distribution, configure GitHub Actions secrets `MAC_CSC_LINK` (base64-encoded Developer ID Application certificate and private key in a .p12), `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`. Keep credentials out of the repository. The macOS step imports the certificate through electron-builder, notarizes the app and checks the stapled ticket and Gatekeeper assessment inside the mounted DMG. Without these secrets, Actions builds and verifies ad-hoc previews. Incomplete credentials fail the macOS step. See [Apple's notarization guide](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution).

## Run locally

Install [Git](https://git-scm.com/downloads) and [Node.js 24 or later](https://nodejs.org/en/download) with npm. Open a new terminal in the folder where you want to keep Slop Studio. You need internet access to download the code and dependencies.

### One command

With Node.js 24+ and Git installed, run this from any folder.

```sh
npx github:iriiv/slop-studio#main
```

On Windows use `npx.cmd` if PowerShell blocks scripts. Accept the npm installation prompt. The launcher builds the UI and serves it with the API at [localhost:8787](http://localhost:8787/). Keep the terminal open. Stop with Ctrl+C and use the same command next time. Use a commit hash instead of `main` to pin a specific revision.

The launcher keeps its index in `~/.slop-studio/data` and defaults to `~/slop-studio-projects` for games. This is separate from the development checkout. To reuse an existing index, set `SLOP_DATA_DIR` to its absolute data directory. Never run two instances against the same index. Set `PORT` for a different port or `NO_OPEN=1` to skip browser launch. Install and sign in to Codex separately for AI tasks.

### Development checkout

Use the block for your operating system. If you already cloned the repository, open its `slop-studio` folder in a terminal and skip the first two commands.

**Windows PowerShell**

```powershell
git clone https://github.com/iriiv/slop-studio.git
Set-Location slop-studio
node --version
npm.cmd --version
npm.cmd ci
npm.cmd run dev
```

**macOS or Linux**

```sh
git clone https://github.com/iriiv/slop-studio.git
cd slop-studio
node --version
npm --version
npm ci
npm run dev
```

Keep the terminal open. Wait for Vite and the message `Slop Studio API listening`, then open [http://localhost:5173/](http://localhost:5173/). The page updates as you edit the client.

You can create projects, complete the interview, edit documents, hire agents, run demo tasks and export a ZIP without Codex or Roblox Studio. The local server saves settings and the project index in `data/db.json`. Game folders default to `slop-studio-projects` beside the cloned repository. Back up both locations.

### Stop, restart or update

Press **Ctrl+C** in the terminal to stop both servers. For later sessions, open the repository folder and run just the start command. To update, stop the servers and run the update commands in order.

| Action | Windows PowerShell | macOS or Linux |
| --- | --- | --- |
| Start again | `npm.cmd run dev` | `npm run dev` |
| Update code and dependencies | `git pull --ff-only`, then `npm.cmd ci` | `git pull --ff-only`, then `npm ci` |
| Build and serve | `npm.cmd run build`, then `npm.cmd start` | `npm run build`, then `npm start` |

For the built version, stop development mode first. Open [http://localhost:8787/](http://localhost:8787/). On later starts you can skip the build until the client changes. To prevent automatic browser tabs, set `$env:NO_OPEN = '1'` in PowerShell or `export NO_OPEN=1` on macOS or Linux before starting either mode.

### If the site does not open

- **Missing command or dependency** — Check that `node --version` reports v24 or higher. Run the install command again from the folder containing `package.json`. In PowerShell, use `npm.cmd` if scripts are blocked.
- **Page loads but the server is unreachable** — Open [the local API metadata](http://127.0.0.1:8787/api/meta). If you see no JSON, check the terminal for startup errors. Development mode needs both port `5173` for Vite and port `8787` for the API. Leave `PORT` unset in development.
- **Port already in use** — Stop any earlier Slop Studio session before restarting. Vite requires port `5173`. The built version uses only the API port and supports a different `PORT` value. Open the address printed by the server.

## Use the office

1. Choose **New project**. Keep **No AI** and **No engine** for a local plan. Roblox and Godot are available if you want to target an engine. The name, game idea and references are optional.
2. Select **Reception** above the entrance on the left. After genre, describe your visual style in your own words or skip it. In local mode, make eight essential decisions and choose **Save plan** to review your first playable brief. You can go back, skip questions or **Finish early**. If the brief says **Draft saved**, use **Decide** beside a missing answer to return to that question. Use **Add details** to explore one topic or all nine optional sections. Your answers become seven local Markdown documents.
3. Choose **Export ZIP**. Local projects default to **Plan only**. Open `START-HERE.md` for the brief, open questions and links to the documents, interview, references and `CHECKLIST.md`. **Agent handoff** adds templates, agent profiles, skills and instructions. Review the preview before choosing **Download ZIP**. A developer, copywriter and code reviewer join your team when the interview ends. No Codex tasks start automatically.
4. Use **Ask assistant** to discuss decisions with Codex. Choose **Build with Codex** to confirm your engine, check the connection and adjust Agent Power. Document approvals are optional. Gallery approvals still apply to artwork and 3D models.
5. **Plan with Codex** generates a task proposal. Review it and choose **Start build with Codex** to queue the selected assignments. Each request uses tokens. Reopen the office from the hub to resume. The browser stores unfinished interview entries and task previews. Submitted answers, documents, team settings and task records live on the local server.
6. Open **References** in the header to add, caption and browse images. Other files are listed separately. In **Tasks**, use the gallery to attach visual references to an art assignment.
7. In **Store artwork**, write a prompt or ask Codex to draft one. Copy it to your image generator and upload the result, or choose an image from References. The selected icon appears in the studio list. **Export & handoff** previews your brief and lets you copy it or download the project ZIP.

Drag to pan, scroll or pinch to zoom, and select the zoom percentage to reset the view. With the map focused, use arrows, plus, minus and zero. Use the back arrow to return to the previous window or the close button to return to the office.

Select the record player near the coffee bar to start **Studio radio**. Your browser connects directly to [laut.fm](https://laut.fm/) for live audio. Choose a preset or use the previous and next station buttons. The browser remembers the station and volume. Minimize to keep listening beside the map zoom controls. Select the station name there to expand. Pause disconnects until you rejoin the live broadcast. Stop closes the radio. Stations may include ads.

## Generate game art

In **Run team** choose **Yes, choose artwork** before a build, or open **Gallery → To review → Choose artwork** at any time. Choose concept art, a seamless texture or a sprite. Add your direction or use the game brief. **Generate image** starts one Codex art task and adds a 2D artist if necessary. The selected Codex model and account must support built-in image generation. This consumes usage and can take several minutes.

The studio saves the generated image locally in the project’s `art/` folder. Gallery uses that same file and checks its hash before approval. Inspect tiling and transparency yourself. **Request changes** creates a task. Open it and choose **Generate image** to send the previous preview and revision notes to Codex. Both generation and approval remain manual, including when automatic approval is on. No images are imported into the game automatically.

## Asset library

**Gallery → Assets** groups project artwork, animations and 3D files by task. Additional submissions have their own approval and leave the original task decision intact. New files are stored under `art/<task-id>/<version-id>/`. Existing previews stay in place. Choose **Show in folder** to locate the file on the machine running Slop Studio.

Approve a concept, choose **Add 3D model**, then attach a matching render and one GLB, BLEND, FBX or OBJ file (up to 25 MiB). For an existing model, use **Assets → Add asset**. Use **Show in folder** on the card for the model or below a preview for its render. The project ZIP with assets includes both. Each model needs manual review.

**Tools → Blender MCP** checks Codex registration and pings the local add-on on port 9876 or BLENDER_PORT. Start the add-on in Blender and choose **Check again**. This check does not create or export Blender scenes.

## Gallery review

Before adding any new visual object or 3D model to the game, open **Gallery → Submit preview**. Submit a real image or video of one version. Describe where players will see it, its scale, materials, behavior and any changes since the previous version. For a model, show its silhouette from multiple angles. For motion, include a clip of the action.

- **Approve** allows that exact version to be added to the game. Check its Gallery ID before integration.
- **Reject** blocks that version. Keep it out of the game.
- **Request changes** records the director’s revision prompt. Start the revision separately and submit the result as a new version for a fresh decision.

Pending submissions stay outside the game. Approval never starts a task or inserts an asset automatically. Ordinary text tasks only prepare briefs. Use the dedicated image action to generate artwork. If no preview exists, leave the asset awaiting media. A reference, a prompt or an approved design document cannot stand in for a reviewed asset.

Select **References** above the gallery on the office floor to see reference files or pending previews. The number on the sign counts versions waiting for review. **History** keeps decisions and links to previous versions. The coffee machine opens the creator’s profile separately.

Each submission takes up to eight PNG, JPEG, WebP, GIF, MP4 or WebM files, up to 25 MiB each and 100 MiB total. Link one version to an art or development task in the backlog, in review or completed. A revision gets its own task.

When project context is enabled, Codex can see the titles, IDs, kinds, statuses and short feedback excerpts of up to eight Gallery submissions. A linked revision takes priority. The handoff lists up to 24 recent submissions. The office handoff excludes Gallery preview media. Check the current decision in Gallery before using an exported plan.

The **ZIP** button in the home project list includes plans, references, supported files from `assets/` and Gallery previews with their review history. Review the archive before sharing it, since it includes rejected versions and feedback.

## Godot 4

Choose **Godot** for a new game or in **Build setup** after planning. Codex development tasks create a local project with a single scene and a procedural GDScript. The editor and MCP are optional during authoring. In **Tools** expand **Godot** to check the engine version and optional MCP connection separately. See the [installation guide](content/skills/godot-setup.md) and [MCP guide](content/skills/godot-mcp.md).

After building, click **Show project.godot** on Windows. Inspect `godot/Main.gd` before importing `godot/project.godot` in Godot 4. Press F5 to play. QA is a static code review. Godot development and QA run one at a time per game and require manual approval. Updated scripts have backups in `.godot-history/`. The ZIP includes the managed script, project file and Main.tscn. Back up any other files you add yourself separately.

## Agent power

Drag the slider in the lower-left corner of the office or open **Team & hiring**. The team updates on the map as you drag. The selection saves automatically. Settings → Hire QA with Agent Power controls QA hiring across projects. Token Max always includes every QA role.

| Preset | Suggested team size | Parallel tasks |
| --- | ---: | ---: |
| Eco | 2 | 1 |
| Small | 4 | 2 |
| Balanced | 8 | 3 |
| Turbo | 14 | 4 |
| Token Max | All specialties including QA | 8 |

Lowering power removes only unused slider hires. Manual hires, renamed agents and agents with task assignments or history stay on the team. Each agent handles one task at a time. The server runs up to eight tasks in total across all projects. **Team & hiring → Use studio default** returns a project to the shared limit in Settings. The slider changes how many queued tasks can run at once. It does not set a token budget or submit new tasks.

## Connect a game to Codex Desktop

1. Run Slop Studio and Codex under the same local account and Codex home. Check **Tools → Codex CLI** for **Signed in**. Slop Studio checks the host runtime, PATH and common installation directories, including the CLI bundled with ChatGPT or Codex on macOS. For custom installs, set `SLOP_CODEX_PATH` to an absolute executable path (`codex.exe` on Windows) before starting Slop Studio. This overrides automatic discovery. See the [setup guide](content/skills/codex-setup.md).
2. Select **Codex** when creating the game. Keep the workspace option checked and allow the browser to open Codex. Desktop opens the game folder, including its docs, references and prompts. If necessary, add that folder to Desktop manually.
3. Open **Codex sessions** in the office menu. For an older game, enable Codex and set up any missing sessions. Use **Open in Codex** on a conversation to continue it in Desktop. Empty Reception and Studio Assistant threads may only appear in the Desktop list after their first message.
4. Send messages from one app at a time. If the thread is busy, finish the turn and close it in the other app before retrying. Open conversations refresh automatically. The sessions list looks for other chats in this exact folder every 30 seconds when project context is enabled. Use **Refresh** to check sooner. Chats started in Desktop are read-only in the studio.

Codex stores the conversation history locally. The studio saves thread IDs in its project index. Older browser-only messages remain local to the original browser. Changing the project context setting switches between separate conversation histories. The interview form saves answers locally. Assistant questions and enabled interview follow-ups use Reception. Team planning, task work and screenshot reviews have separate threads.

## Data and capabilities

- Project folders default to the sibling directory `slop-studio-projects`. To change the folder for new projects, enter a path in **Settings** or use **Browse** on Windows. Settings and the project index are in `data/db.json`. Set `SLOP_DATA_DIR` for a separate index. Back up both the index and the game folders.
- Open **Team → Agent profiles → Browse all** to search and assign skills. Save the profile to apply your choices. Employees with the same role share that profile. Roblox projects also include eight original Slop Studio workflows.
- Hiring, demo runs and creating empty threads are local. Sending requests to Codex can consume tokens. Chat context can include the game idea, interview, team and reference notes. Task requests can include documents, skills and role instructions. Visual QA can send gameplay screenshots to Codex.
- **Tools & connections** checks Codex, the Roblox Studio process and the bundled MCP server separately on macOS and Windows. On other platforms, you can still plan and export a Roblox project. For live Roblox work, open your place in Studio and connect MCP. Review the gameplay screenshots before approving the result. Demo tasks are simulations.
- The handoff includes `HANDOFF.md`, project guidance, the interview, Markdown documents, eligible reference files, artwork and agent configuration. Review the archive before sharing it. Export limits are 1,500 files, 32 MiB per file and 500 MiB total.
- Background reading for the role library includes [Roblox development skills](https://github.com/emiliancristea/roblox-dev-skills).

## Community skill credits

Thank you to **Abhishek Barali and the [awesome-gamedev-agent-skills contributors](https://github.com/gamedev-skills/awesome-gamedev-agent-skills)**. Slop Studio bundles 42 of their skill directories, including the original supporting examples. The library includes 19 general workflows and disciplines, 15 Godot skills and 8 Roblox skills. Projects receive the general skills plus those for their engine.

[Sources and pinned revision](agent-skills/community/SOURCE.md) · [Apache License 2.0](agent-skills/community/LICENSE) · [Original NOTICE](agent-skills/community/NOTICE)

The project ZIP includes those credits under `.agents/skills/awesome-gamedev-credits/`. Keep the license and notices when redistributing the skills and mark any files you modify. The studio sends bounded excerpts from assigned guides to Codex. It does not automatically run third-party scripts or samples.

## Verify

```sh
npm run typecheck
npm test
npm run build
```

The tests use local fixtures and simulated Codex responses. They include map geometry and staff placement across desktop, tablet and phone layouts.

### Playtest the local planning flow

Run `npm run playtest` from the checkout with Node 24 and the development dependencies installed. The test uses a Playwright Chromium installation or Google Chrome. If neither is available, run `npx playwright-core install chromium` once. Set `CHROME_PATH` to use a specific browser executable.

The test builds the web client, serves it on a temporary local port and creates two projects in a temporary directory. It blocks external requests and records any attempt to discover integrations or models. It covers the eight essential decisions, optional visual style, the full interview, **Finish early**, resuming a single topic and both export formats. See the [scenario and findings](docs/local-plan-playtest.md) for the expected results.

Open `test-results/local-plan/report.md` for the questions, choices, answers and findings. The same directory contains screenshots, Markdown copies and five ZIP downloads. Set `PLAYTEST_DIR` to change the output directory. Broken navigation, missing answers and file mismatches fail the run. Use `npm run playtest -- --strict` to also fail on quality findings, including background requests to integrations.
