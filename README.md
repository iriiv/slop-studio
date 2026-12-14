# Slop Studio

A local game planning workspace with optional Codex tasks and Roblox Studio connection checks. The React client renders an interactive isometric office. An Express server manages project files, team profiles, task queues, integration checks and optional Codex requests.

## Run locally

Install [Git](https://git-scm.com/downloads) and [Node.js 24 or later](https://nodejs.org/en/download) with npm. Open a new terminal in the folder where you want to keep Slop Studio. You need internet access to download the code and dependencies.

### First start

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

1. Choose **New project**. Leave the engine on **Decide later** for a portable plan or select Roblox, Unity, Unreal Engine or Godot. The name, game idea and references are optional.
2. Open **Interview** and describe the game in your own words. Each of the four rounds lets you skip questions, leave notes or delegate decisions. Choose **Finish interview** to save interview.md and seven editable Markdown documents locally. Repeating the interview updates untouched generated drafts and keeps manual edits and approvals.
3. Choose **Export plan** for a portable ZIP. Open **START-HERE.md** for the handoff prompt. To continue locally, choose **Set up office**, confirm the target engine and enter the office. Click the **Boss** in the center of the office. **Add to brief** saves your text locally. **Ask Codex** sends a message for feedback or a follow-up question. Save useful responses to the Markdown library.
4. Click a department to hire specialists or use **Team & hiring** to adjust your team size. QA is optional. Open **Details** to see a role, its skills and its work. The map shows up to nine people per department, prioritizing working and selected agents. The department lists everyone.
5. In **Documents**, use **Edit** and **Approve & continue** to review the plan. Approval is optional for export. In **Build setup**, choose Agent Power, hire a developer, and review the required documents. **Plan with Codex** generates a task proposal. **Start build with Codex** queues the selected assignments. Each request uses tokens. Reopen a project from the hub to resume. The browser stores unfinished interview entries and task previews. Submitted answers, documents, team settings and task records live on the local server.
6. Open **References** in the header to add, caption and browse images. Other files are listed separately. In **Tasks**, use the gallery to attach visual references to an art assignment.
7. In **Store artwork**, write a prompt or ask Codex to draft one. Copy it to your image generator and upload the result, or choose an image from References. The selected icon appears in the studio list. **Export & handoff** previews your brief and lets you copy it or download the project ZIP.

Drag to pan, scroll or pinch to zoom, and select the zoom percentage to reset the view. With the map focused, use arrows, plus, minus and zero. Use the back arrow to return to the previous window or the close button to return to the office.

Select the record player near the coffee bar to start **Studio radio**. Your browser connects directly to [laut.fm](https://laut.fm/) for live audio. Choose a preset or use the previous and next station buttons. The browser remembers the station and volume. Minimize to keep listening beside the map zoom controls. Select the station name there to expand. Pause disconnects until you rejoin the live broadcast. Stop closes the radio. Stations may include ads.

## Gallery review

Before adding any new visual object or 3D model to the game, open **Gallery → Submit preview**. Submit a real image or video of one version. Describe where players will see it, its scale, materials, behavior and any changes since the previous version. For a model, show its silhouette from multiple angles. For motion, include a clip of the action.

- **Approve** allows that exact version to be added to the game. Check its Gallery ID before integration.
- **Reject** blocks that version. Keep it out of the game.
- **Request changes** records the director’s revision prompt. Start the revision separately and submit the result as a new version for a fresh decision.

Pending submissions stay outside the game. Approval never starts a task or inserts an asset automatically. The current Codex runner produces text only. If no preview exists, leave the asset awaiting media. A reference, a prompt or an approved design document cannot stand in for a reviewed asset.

Select **References** above the gallery on the office floor to see reference files or pending previews. The number on the sign counts versions waiting for review. **History** keeps decisions and links to previous versions. The coffee machine opens the creator’s profile separately.

Each submission takes up to eight PNG, JPEG, WebP, GIF, MP4 or WebM files, up to 25 MiB each and 100 MiB total. Link one version to an art or development task in the backlog, in review or completed. A revision gets its own task. Preview files are saved in `.studio-gallery` inside the game folder. A future media-producing task runner should save each new preview directly under `artifacts/<taskId>/<filename>` and list its project-relative path in that run’s `result.files`.

When project context is enabled, Codex can see the titles, IDs, kinds, statuses and short feedback excerpts of up to eight Gallery submissions. A linked revision takes priority. The handoff lists up to 24 recent submissions. The office handoff excludes Gallery preview media. Check the current decision in Gallery before using an exported plan.

The **ZIP** button in the home project list includes plans, references, supported files from `assets/` and Gallery previews with their review history. Review the archive before sharing it, since it includes rejected versions and feedback.

## Agent power

Drag the slider in the lower-left corner of the office or open **Team & hiring**. Preview who will join, adjust the hire count, and choose whether to include QA and review. Apply to save the preset to this project. Moving the slider alone does not hire people or run tasks.

| Preset | Suggested team size | Parallel tasks |
| --- | ---: | ---: |
| Eco | 2 | 1 |
| Small | 4 | 2 |
| Balanced | 8 | 3 |
| Turbo | 14 | 4 |
| Token Max | All 22 specialties, plus 3 optional QA roles | 6 |

Lowering power keeps your team and lets active tasks finish. Each agent handles one task at a time. The server runs up to six tasks in total across all projects. **Use studio default** returns a project to the shared limit in Settings. The slider changes how many queued tasks can run at once. It does not set a token budget or submit new tasks.

## Data and capabilities

- Project folders default to the sibling directory `slop-studio-projects`. To change the folder for new projects, enter a path in **Settings** or use **Browse** on Windows. Settings and the project index are in `data/db.json`. Set `SLOP_DATA_DIR` for a separate index. Back up both the index and the game folders.
- New Roblox projects receive the eight Markdown workflows in `agent-skills/` under `.agents/skills/`. **Agent profiles** edits project-specific `.agents/roles/<role-id>.md` files and skill assignments. Employees with the same role share that profile.
- Hiring and demo runs are local. **Ask Codex**, **Draft with Codex** and Codex document drafts and reviews use the signed-in Codex CLI and can consume tokens. Chat history lives in this browser. A chat request includes recent messages. In Settings, choose the model and whether to include the game idea, interview answers, team and reference names and captions. Images stay local. Turning off Codex cancels queued Codex tasks and lets active requests finish. Document tasks also use the selected document, template, role and assigned skills.
- **Tools & connections** checks Codex, Roblox Studio and its Windows MCP server. The MCP check lists open Studio sessions. The current version does not modify a Roblox place, publish games or run autonomous playtests. For tasks outside document editing, Codex writes Markdown work notes. In configured offices, development tasks also save recognized code blocks as versioned source files in `docs/worknotes/`. The app does not execute generated source, automatically import it into an engine, or compile a playable build. Review the files before use. Demo runs use a local simulation.
- The handoff includes `HANDOFF.md`, project guidance, the interview, Markdown documents, eligible reference files, artwork and agent configuration. Review the archive before sharing it. Export limits are 1,500 files, 32 MiB per file and 500 MiB total.
- Background reading for the role library includes [Roblox development skills](https://github.com/emiliancristea/roblox-dev-skills) and [Game development agent skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills). Bundled workflows are local Markdown.

## Verify

```sh
npm run typecheck
npm test
npm run build
```

The tests use local fixtures and simulated Codex responses. They include map geometry and staff placement across desktop, tablet and phone layouts.
