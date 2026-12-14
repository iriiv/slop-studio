---
title: Technical specification
owner: gameplay-developer
required: true
areas: tech mechanics content
summary: Roblox project structure, networking, saved data, and build steps.
---
# {{name}} — Technical specification

## 1. Architecture
<!-- Map out each module, what it owns, and which other modules it calls. -->

## 2. Project structure
<!-- List the scripts and modules in ServerScriptService, ReplicatedStorage, and StarterPlayerScripts. -->

## 3. Server and client
<!-- List decisions the server makes and what it needs to verify before acting on client input. -->

## 4. Remote events and functions
<!-- For each remote, list its name, direction, parameters, and server validation. -->

## 5. Saved data
<!-- Describe data store fields, schema versions, and handling of overlapping sessions. -->

## 6. Performance
<!-- Set frame rate targets for slower phones and resource limits for the server. -->

## 7. Third-party libraries
<!-- List each dependency, its license, and why the project needs it. -->

## 8. Checks
<!-- Document static analysis, unit tests, and build checks. -->

Before importing or spawning any new visual object or 3D model, verify its Gallery ID and the director’s explicit approval of the exact version shown in the image or video preview and detailed description. Stop integration if the decision is missing or the version has changed.

## 9. Build and publish
<!-- Explain how to build the place file and publish it to Roblox. -->
