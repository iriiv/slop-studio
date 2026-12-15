---
name: slop-luau
description: Implement or repair Roblox gameplay in Luau for a Slop Studio project, including server rules, client feedback, and shared module contracts.
---

# Implement a gameplay change

Read `AGENTS.md`, the relevant decisions in `interview.md` if available, `docs/02-mechanics.md`, and `docs/11-technical-spec.md`. Trace one existing action from input to server decision to player feedback before adding a second pattern.

Before importing, placing or spawning a new visual object or 3D model, match its version to a real image or video preview and detailed description in Gallery. Proceed only when the director has explicitly approved that exact Gallery ID. If the version is missing, pending or rejected, keep it out of the game. A change request needs a separate revision following the director’s prompt and fresh approval.

Locate the source of truth. For a synced project, inspect the project mapping and edit the mapped source files. For a Studio-only game, verify the intended place and script paths before using an available Studio connection. If the project contains only planning documents, identify the intended script locations and distinguish any local scaffolding from a synced build.

Keep rules in small testable functions. Let the client request an action and render feedback. Have the server validate the request against player state, compute the result, and apply each reward once. Keep private state on the server. Disconnect listeners and cancel pending work when the owning round or character ends.

Run the project’s available checks. Exercise a valid action, a repeated input, and a reset during the action. Hand off the changed paths, any network contract changes, what ran locally or in Studio, and the remaining checks.

## Studio screenshot previews

Let the screenshots speak. For a live run, give only the required fields. Keep the expected result to 10 words. For review, return the verdict and "OK" on success or one visible issue in 10 words or fewer. Omit logs, ASCII art, filenames, code, steps and explanations. Reserve detailed reports for explicit requests.
