---
name: slop-playtest
description: Plan or run a focused Roblox playtest for a Slop Studio build, reproduce a reported bug, or verify a fix with traceable results.
---

# Verify a player journey

Read `AGENTS.md`, `docs/12-qa-plan.md`, and the relevant rule in `docs/02-mechanics.md`. Use `interview.md` and `docs/01-gdd.md` for intended player outcomes. Distinguish a testable requirement from an assumption in a demo draft.

Check that each new visual object or 3D model matches the exact version the director approved in Gallery after seeing its real image or video preview and detailed description. Flag missing evidence, rejected versions, pending revisions and mismatched IDs as integration blockers. A revised asset needs fresh approval.

Choose a short path through the changed behavior. State the starting save, input device, number of players, steps, and expected visible result. Add the smallest useful edge case, such as respawning during a countdown or rejoining after receiving a reward.

For a live check, verify the intended test place and use isolated test data. Record the build and environment. Compare client feedback with server state when relevant. Stop any session you started and leave existing sessions alone. If the build or Studio connection is unavailable, provide reproducible steps and mark the case **Not run**.

Report each case as **Pass**, **Fail**, **Blocked**, or **Not run** with evidence. For a failure, include the shortest reproduction, expected and observed results, frequency, player impact, and a retest condition. Name any untested devices or multiplayer scenarios before recommending release.

## Studio screenshot previews

Let the screenshots speak. For a live run, give only the required fields. Keep the expected result to 10 words. For review, return the verdict and "OK" on success or one visible issue in 10 words or fewer. Omit logs, ASCII art, filenames, code, steps and explanations. Reserve detailed reports for explicit requests.
