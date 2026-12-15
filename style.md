# Slop Studio UI

Use this guide when building or changing a component. The office is the main view. Keep the pixel art visible through floating controls. Inside a panel, give most of the space to the answer, document, conversation or artwork.

## Shared sources

| Need | Start here |
| --- | --- |
| Palette, type, sizing, motion | [tokens.css](client/src/styles/tokens.css) and [base.css](client/src/styles/base.css) |
| Buttons, badges and fields | [kit.tsx](client/src/ui/kit.tsx), [kit.css](client/src/styles/kit.css) and [frame.css](client/src/styles/frame.css) |
| Icons | [icons.ts](client/src/pixel/icons.ts) and [PixelArt.tsx](client/src/ui/PixelArt.tsx) |
| Panels and navigation | [Window.tsx](client/src/ui/Window.tsx) and [windows.css](client/src/styles/windows.css) |

Change a shared value in its source. Screen styles own layout and placement. Keep global selectors such as `.btn` out of screen stylesheets.

## Buttons

Use `Button` from the kit. The minimum height includes padding. Allow a longer label to wrap at a word boundary. Keep the same height, font and baseline across adjacent actions and across steps.

| Control | Size | Use |
| --- | --- | --- |
| Standard | `--button-height` 40px, 12px horizontal padding | Forms, toolbars, primary and secondary actions |
| Compact `size="sm"` | 40px, 10px horizontal padding | Dense rows with several actions |
| Text `variant="ghost"` | 40px, 6px horizontal padding | Optional actions such as Finish early |
| Icon only | 40 × 40px hit target | Attach, download, delete and close |
| Answer choice | 32px minimum | Short selectable suggestions with `aria-pressed` |
| Hero | `--hero-action-height` 48px | The main gold action on the hub or office map |

- Use `--button-font` for standard actions. A primary action uses `carpet`, a secondary action uses the default raised surface, a confirmation can use `teal` and a destructive confirmation uses `red`.
- Give paired actions the same width. Use `--action-width` (184px) as the preferred width for substantial actions. Short step controls such as Previous and Next share a 112px basis. Reserve room for the longest label, including Saving….
- Keep the action in place while saving. Disable repeat clicks and suppress hover and press feedback while disabled.

## Icons, tabs and interaction

- Draw icons on a transparent pixel grid. Use `#` for currentColor and `.` for empty pixels. Pass the icon name to `Button`. Give every icon-only action an accessible name and a tooltip.
- Transparent controls stay transparent at rest, on hover and on press. No square fill, bevel, shadow or mouse outline. Change the ink, underline the text or lift the glyph by two pixels. Keep the hit target still.
- Use a visible, contrasting `:focus-visible` indicator for keyboard navigation. Respect reduced motion. Give toggles a persistent selected state.
- Use `.tabs` with direct button children, `aria-pressed` for selection and a `b` element for each count. Tabs share one row, one baseline, equal padding and a bottom marker. Keep counts inline with tabular digits and transparent backgrounds. Put the page action in the content toolbar so its width cannot change tab spacing.

```tsx
<Button icon="paperclip" aria-label="Attach references" title="Attach references" onClick={attach} />
<Button variant="ghost" onClick={clear}>Clear</Button>
<Button variant="carpet" disabled={saving} onClick={save}>Save plan</Button>
```

## Panels and available space

Use one title bar and one Back action. Pass persistent controls through the `footer` prop of `Window`. Keep the header and footer outside the scrolling content. Avoid repeating a title or wrapping the whole form in a second framed card.

Use a flex column through every wrapper between the panel body and the growing content. The [Reception form](client/src/shell/planning.css) uses this pattern.

```css
.form-page {
  display: flex;
  flex-direction: column;
  min-height: 100%;
  gap: 16px;
}
.editor {
  display: flex;
  flex-direction: column;
  flex: 1 0 auto;
  min-width: 0;
}
.editor textarea {
  flex: 1 0 90px;
  min-height: 90px;
  resize: none;
}
```

- Let the prompt and suggestions use their natural height. The editor takes the remaining space. Keep the tool row and textarea inside one focus boundary.
- Use one vertical scroll owner. For a flush workspace, give the growing pane `flex: 1 1 0`, `min-height: 0` and `overflow: auto`. Let ordinary lists grow in the panel body.
- Open the gallery from the right at full height and about half the viewport width. Let media and empty states fill the available drawer height. Center the empty state and explain the next action. Preserve the aspect ratio of preview media.
- Start with 4px for tight icon spacing, 8px between controls, 12–16px between groups and 16–24px for panel padding. Avoid spacer blocks that reserve height for absent content.

## Type and color

Use English sentence case. Name the action and its result. Keep file paths and diagnostics in expandable details.

Use `--font-display` (Pixelify Sans with Studio Digits) for headings at 32, 26 or 22px. Use `--font-ui` (Consolas with monospace fallbacks) for text, inputs, counts and buttons. Body text is 16–18px with 1.4–1.5 line height. Keep explanations short and readable.

Use `--ink` and `--ink-soft` over the panel's local `--putty-*` and `--paper` surfaces. Use `--carpet` for selection, `--teal` for completed steps and `--sticky` for highlights on dark backgrounds. Pair color with a label, icon or marker.

## Before adding a component

Check the empty, populated, loading, error, disabled and keyboard states. Account for a short window, long labels, two-digit counts and wrapped choices. Navigation should stay reachable while the user edits or scrolls.
