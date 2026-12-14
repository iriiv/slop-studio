---
name: slop-ui
description: Design or implement Roblox HUDs, menus, and screen flows for Slop Studio games across touch, mouse, keyboard, and controller inputs.
---

# Build a game screen

Read `AGENTS.md`, `docs/08-ui-spec.md`, and `docs/06-art-bible.md`. Match the supported inputs in `docs/01-gdd.md` and use the project’s wording from `docs/05-story-copy/texts.md` when available. Inspect an existing screen for layout, styling, and state conventions.

Map how the screen opens, its primary player action, and how to leave or return. Specify the visible result of each action, including loading, empty content, a rejected request, and retry where relevant. Keep the player’s last selection when returning to a list.

Submit a real screenshot or video preview of each new visual object to Gallery with a detailed description of its layout, states and intended use. Wait for the director to approve the exact version before integrating it. Keep rejected versions out of the game. Follow requested changes in a new version and submit it for another decision.

For implementation, follow the project’s GUI framework and source mapping. Keep important controls clear of screen cutouts, Roblox controls, and movement inputs. Support tap and controller selection without requiring hover. Give focus a visible cue, restore it when a dialog closes, and pair color changes with text or shape.

Check the smallest supported phone layout, a wide desktop window, long labels, and the full back path. Hand off the changed screens or files, input methods actually tested, and any missing artwork, copy, or gameplay events.
