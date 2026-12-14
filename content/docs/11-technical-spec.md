---
title: Technical specification
owner: gameplay-developer
required: true
areas: tech mechanics content
summary: Target platforms, game systems, saved data and build steps.
---
# {{name}} — Technical specification

## 1. Architecture
<!-- Map out each module, what it owns, and which other modules it calls. -->

## 2. Project structure
<!-- Group files by feature and explain dependencies. -->

## 3. Game modes
<!-- Describe single-player behavior and any shared state for multiplayer. -->

## 4. Game events
<!-- List triggers, inputs and outcomes for each event. -->

## 5. Saved data
<!-- Describe data store fields, schema versions, and handling of overlapping sessions. -->

## 6. Performance
<!-- Set frame rate targets for target devices and memory limits. -->

## 7. Third-party libraries
<!-- List each dependency, its license, and why the project needs it. -->

## 8. Checks
<!-- Document static analysis, unit tests, and build checks. -->

Before importing or spawning any new visual object or 3D model, verify its Gallery ID and the director’s explicit approval of the exact version shown in the image or video preview and detailed description. Stop integration if the decision is missing or the version has changed.

## 9. Build and publish
<!-- Explain how to package and distribute the game. -->
