---
name: slop-game-design
description: Turn a Slop Studio Roblox pitch and interview into a playable first session, game design document, or testable mechanic specification.
---

# Design a playable loop

Read `AGENTS.md`, `prompts/global-prompt.md`, and `interview.md` when present. Check the first-release scope in `docs/00-vision.md`. Separate the director’s decisions from open questions. When the team owns a decision, propose a concrete default and explain the tradeoff. Demo text and empty template headings carry no design authority.

Use `docs/01-gdd.md` for the player journey. Walk through the first session from spawn to a meaningful choice, visible result, reward or setback, and reason to try again. Specify how players learn the next action without reading a manual.

Use `docs/02-mechanics.md` for the rules. Define the trigger, eligibility, state change, feedback, and reset. Give tuning values units and mark estimates for playtesting. Work through a normal attempt and a boundary case, such as two players reaching the same pickup together. Check reward totals against `docs/03-progression-economy.md` when relevant.

For each new visual object or 3D model, specify the gameplay view the director needs to judge it. Plan a real image or video preview and a detailed description in Gallery. Leave integration pending until the director approves that exact version. Any revision based on feedback needs its own preview and approval.

Update only the requested documents. Hand off the smallest playable version, assumptions that affect implementation, and observable pass conditions for QA. Flag conflicts with approved documents for the director.
