import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../ui/kit';
import './tour.css';

const shortcut = (label: string) => `.office-dock button[aria-label="${label}"]`;
const steps = [
  {
    targets: [shortcut('Reception')],
    title: 'Start at Reception',
    text: 'Select the gold Reception sign. Your assistant guides you through one question at a time.',
  },
  {
    targets: [shortcut('Game idea')],
    title: 'Shape the gameplay',
    text: 'Describe your game in your own words. You can edit the idea or add references at any time.',
  },
  {
    targets: [shortcut('References')],
    title: 'Collect references',
    text: 'Add images and files to References. Use this gallery to keep examples of the look and feel you want for your game.',
  },
  {
    targets: ['.room-label--orchestrator', '.map-chat'],
    title: 'Meet your assistant',
    text: 'You direct the game. Your assistant collects decisions locally. Use Ask assistant for optional Codex feedback.',
  },
  {
    targets: ['.room-label--dev', '.room-label--art', '.hud__team'],
    title: 'Choose your team',
    text: 'Finish the interview to meet your developer, writer and code reviewer. Select a department to hire more specialists. With Codex on, the bars show each team’s model tier.',
  },
  {
    targets: ['.power--map', '.hud__team'],
    title: 'Adjust agent power',
    text: 'Preview team size and parallel tasks with the slider. Token Max uses Smart for every new Codex request and can spend tokens faster.',
  },
  {
    targets: [shortcut('Documents')],
    title: 'Review the game plan',
    text: 'Open Documents to see what each file covers. Edit the drafts and approve the ones you want the team to use.',
  },
  {
    targets: [shortcut('Tools')],
    title: 'Check connections',
    text: 'Tools shows whether Codex and Roblox Studio are ready. Check the MCP connection to see if the studio can reach your open game.',
  },
  {
    targets: [shortcut('Tasks')],
    title: 'Assign work',
    text: 'Open Tasks to assign work and follow each agent’s progress. For Roblox development or QA, open the target place and choose “Run in Studio”.',
  },
  {
    targets: ['.room-label--gallery', shortcut('References')],
    title: 'Review new artwork',
    text: 'Open the gallery by selecting the statuette in the office or the To review tab in References. Approve a preview, reject it or send notes back to the artist.',
  },
  {
    targets: ['.hud__menu'],
    title: 'Explore the studio menu',
    text: 'Open Settings to choose models for each team. When you want to share the plan, choose “Export & handoff” to download the project ZIP.',
  },
];

// Prefer a room label, falling back to its shortcut when the map is zoomed in.
function visibleTarget(targets: string[]) {
  for (const selector of targets) {
    const element = document.querySelector(selector);
    if (!element || getComputedStyle(element).visibility !== 'visible') continue;
    const rect = element.getBoundingClientRect();
    const map = element.closest('.office-viewport')?.getBoundingClientRect();
    if (map && (rect.top < map.top || rect.bottom > map.bottom || rect.left < map.left || rect.right > map.right)) continue;
    if (rect.width && rect.height) return rect;
  }
}

function positionTour(dialog: HTMLDialogElement, card: HTMLElement, ring: HTMLElement, targets: string[]) {
  const width = dialog.clientWidth, height = dialog.clientHeight;
  const margin = 12, gap = 20;
  const cardWidth = card.offsetWidth;
  const cardHeight = card.scrollHeight + card.offsetHeight - card.clientHeight;
  const center = (at: number, size: number, limit: number) =>
    Math.max(margin, Math.min(at - size / 2, limit - size - margin));
  let left = center(width / 2, cardWidth, width);
  let top = center(height / 2, cardHeight, height);
  let maxHeight = height - margin * 2;
  const rect = visibleTarget(targets);
  ring.hidden = !rect;
  if (rect) {
    Object.assign(ring.style, {
      left: `${rect.left - 5}px`, top: `${rect.top - 5}px`,
      width: `${rect.width + 10}px`, height: `${rect.height + 10}px`,
    });
    const above = rect.top - margin - gap;
    const below = height - rect.bottom - margin - gap;
    const side = Math.max(rect.left, width - rect.right) - margin - gap;
    if (Math.max(above, below) >= cardHeight || (side < cardWidth && Math.max(above, below) >= 90)) {
      maxHeight = Math.max(above, below);
      top = below >= above ? rect.bottom + gap : rect.top - gap - Math.min(cardHeight, above);
      left = center(rect.left + rect.width / 2, cardWidth, width);
    } else if (side >= cardWidth) {
      left = rect.left > width - rect.right ? rect.left - gap - cardWidth : rect.right + gap;
      top = center(rect.top + rect.height / 2, cardHeight, height);
    } else {
      ring.hidden = true;
    }
  }
  Object.assign(card.style, { left: `${Math.round(left)}px`, top: `${Math.round(top)}px`, maxHeight: `${maxHeight}px` });
}

export function OfficeTour({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const step = steps[index];
  const last = index === steps.length - 1;
  const back = () => setIndex(Math.max(0, index - 1));
  const next = () => last ? onClose() : setIndex(index + 1);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  useLayoutEffect(() => {
    const modal = dialog.current!, panel = card.current!, highlight = ring.current!;
    const place = () => positionTour(modal, panel, highlight, step.targets);
    place();
    panel.scrollTop = 0;
    panel.querySelector<HTMLButtonElement>('.office-tour__next')?.focus({ preventScroll: true });
    const sizes = new ResizeObserver(place);
    sizes.observe(modal);
    sizes.observe(panel);
    const moved = new MutationObserver(place);
    for (const selector of step.targets) {
      const target = document.querySelector(selector);
      if (!target) continue;
      sizes.observe(target);
      if (target.matches('.room-label')) moved.observe(target, { attributes: true, attributeFilter: ['style'] });
    }
    return () => { sizes.disconnect(); moved.disconnect(); };
  }, [step]);

  return createPortal(
    <dialog ref={dialog} className="office-tour" aria-labelledby="tour-title" aria-describedby="tour-text"
      onCancel={e => { e.preventDefault(); onClose(); }}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'ArrowLeft') back();
        else if (!last) next();
      }}>
      <div className="office-tour__ring" aria-hidden="true" ref={ring} />
      <section ref={card} className="office-tour__card">
        <div aria-live="polite" aria-atomic="true">
          <header>
            <img src="/mascot.svg" alt="" width="28" height="24" />
            <h2 id="tour-title">{step.title}</h2>
            <span>{index + 1} / {steps.length}</span>
          </header>
          <p id="tour-text">{step.text}</p>
        </div>
        <footer>
          {!last && <Button size="sm" variant="ghost" onClick={onClose}>Skip</Button>}
          <Button size="sm" disabled={index === 0} onClick={back}>Back</Button>
          <Button size="sm" className="office-tour__next" variant="carpet" onClick={next}>{last ? 'Finish' : 'Next'}</Button>
        </footer>
      </section>
    </dialog>,
    document.body,
  );
}
