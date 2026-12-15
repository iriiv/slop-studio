import { framesFor } from '../pixel/characters';
import { Icon } from '../ui/PixelArt';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../ui/kit';
import './tour.css';

const shortcut = (label: string) => `.office-dock button[aria-label="${label}"]`;
const steps = [
  { targets: ['.room-label--orchestrator', shortcut('Reception')], title: 'Welcome to Reception',
    text: 'Learn the studio with a sample 3D Snake game. Nothing here changes your game or uses tokens. Skip to work on your own project.' },
  { targets: [shortcut('Reception'), '.map-chat'], title: 'Start the interview',
    text: 'Choose Start interview in Reception. Describe what the player does over and over. Try editing this sample answer.' },
  { targets: [shortcut('Game idea')], title: 'Decide the rules',
    text: 'Choose a rule or leave it open. Next saves an answer. Previous lets you change it. Skip any question or use Finish early.' },
  { targets: [shortcut('References')], title: 'Show the style you want',
    text: 'Use the paperclip above your answer to add images. Try attaching a sample here. You can return to the interview afterwards.' },
  { targets: [shortcut('Reception')], title: 'Save your plan',
    text: 'Save plan keeps your answers locally. Export ZIP gives you the files without AI. Build with Codex opens setup for development.' },
  { targets: ['.hud__team', '.room-label--dev'], title: 'Meet your team',
    text: 'Click a department to hire specialists. Select a person to see their role and tasks. Ask assistant helps you plan.' },
  { targets: ['.power--map', '.hud__team'], title: 'Set the pace',
    text: 'Agent Power controls team size and parallel work. Token Max uses Smart models and spends tokens faster.' },
  { targets: [shortcut('Documents')], title: 'Check the plan',
    text: 'Documents explains each part of the plan. Open a draft, edit it and approve the rules your team should follow.' },
  { targets: [shortcut('Tools')], title: 'Connect Studio',
    text: 'For Roblox, open a copy of your game in Edit mode. Under Tools, check Codex and both Roblox checks, including MCP.' },
  { targets: [shortcut('Tasks')], title: 'Start work',
    text: 'In Tasks, choose Run in Studio and confirm your place. Auto-approve can send screenshots to Codex and assign QA. Real runs use tokens.' },
  { targets: ['.employee-signal', '.room-label--dev', shortcut('Tasks')], title: 'Read the team signals',
    text: 'Mint dots mean work is underway. A gold question mark needs your decision. Try clicking either bubble below. Click the person for their profile.' },
  { targets: ['.room-label--gallery', shortcut('References')], title: 'Find models to review',
    text: 'Click the gallery statuette or its References sign. To review holds new model previews and screenshots. References holds your own images.' },
  { targets: ['.room-label--gallery'], title: 'Review a 3D model',
    text: 'Try a decision on this sample cube. Approve accepts this version. Request changes sends notes to the artist. Reject sets it aside.' },
  { targets: [shortcut('Tasks'), '.hud__menu'], title: 'Check the game',
    text: 'Open every gameplay frame before approval. Tasks → History shows finished work. Replay this guide anytime from Tutorial.' },
];

const teamStart = 5;
const tourKey = (team: boolean) => 'slop-tour-v2-' + (team ? 'office' : 'reception');
export function offerTour(team: boolean) {
  try { return (!team || !!localStorage.getItem(tourKey(false))) && !localStorage.getItem(tourKey(team)); } catch { return false; }
}

function Example({ index }: { index: number }) {
  const [answer, setAnswer] = useState('');
  const [note, setNote] = useState('');
  const [viewed, setViewed] = useState<number[]>([]);
  const cube = <svg width="62" height="58" viewBox="0 0 32 30" shapeRendering="crispEdges" aria-label="Sample cube" role="img">
    <path d="M2 9L16 2L30 9V22L16 29L2 22Z" fill="#17132d" />
    <path d="M4 9L16 3L28 9L16 15Z" fill="#b6ffe3" />
    <path d="M4 10L16 16V27L4 21Z" fill="#4dd8b1" />
    <path d="M16 16L28 10V21L16 27Z" fill="#31888d" />
    <path d="M7 14L12 17V20L7 17Z" fill="#9bffcb" />
  </svg>;
  let demo;
  if (index === 1) demo = <label>What does the player do?
    <textarea rows={2} className="input" defaultValue="Guide a snake through a 3D garden. Eat glowing fruit and grow longer." /></label>;
  if (index === 2) demo = <>What happens at the edge?<div className="row">
    {['Wrap around', 'End the run', 'Undecided'].map(option => <Button key={option} variant={answer === option ? 'teal' : 'default'} aria-pressed={answer === option} onClick={() => setAnswer(option)}>{option}</Button>)}
  </div></>;
  if (index === 3) demo = <div className="row">{cube}<Button variant="ghost" icon="paperclip" onClick={() => setAnswer(answer ? '' : 'added')}>{answer ? 'Remove sample' : 'Add reference'}</Button>{answer ? '✓ 1 attached' : ''}</div>;
  if (index === 4) demo = <div className="row"><Icon name="folder" /> Game plan · Mechanics · Art direction</div>;
  if (index === 10) demo = <div className="tour-staff">
    {(['working','review'] as const).map((kind,i) => <button key={kind} type="button" className="employee-signal" data-signal={kind}
      onClick={() => setAnswer(i ? 'Review the fruit model in Gallery.' : 'Building movement controls.')} aria-label={i ? 'Review sample task' : 'View sample progress'}>
      <span>{i ? '?' : <><i/><i/><i/></>}</span>
      <img alt="" width="45" height="60" src={framesFor({ skin: i, hair: i ? 2 : 5, hairStyle: i, shirt: i ? '#ffb754' : '#59c8b3', prop: i ? 'beret' : 'headset', accent: '#a488ed' }).down[0].toDataURL()} />
      {i ? 'Artist' : 'Developer'}
    </button>)}
    <output>{answer || 'Click a bubble'}</output>
  </div>;
  if (index === 11) demo = <Button onClick={() => setAnswer('Fruit cube · 3D model')}>To review · 1</Button>;
  if (index === 12) demo = <>
    <div className="row">{cube} Fruit cube · v1</div>
    <div className="row">{['Approve','Request changes','Reject'].map(choice => <Button key={choice} onClick={() => setAnswer(choice)}>{choice}</Button>)}</div>
    {answer === 'Request changes' && <><input className="input" aria-label="Revision note" placeholder="Make the cube orange" value={note} onChange={e => setNote(e.target.value)} />
      <Button disabled={!note.trim()} onClick={() => setAnswer('Revision requested')}>Send for revision</Button></>}
  </>;
  if (index === 13) demo = <div className="row">{['Before input','After input'].map((label,i) => <Button key={label} onClick={() => setViewed(ids => ids.includes(i) ? ids : [...ids,i])}>{viewed.includes(i) ? '✓ ' : ''}{label}</Button>)}
    <Button disabled={viewed.length < 2} onClick={() => setAnswer('Approved')}>Approve</Button></div>;
  if (!demo) return null;
  return <div className="tour-demo"><small>Practice · Sample only</small>{demo}
    {index >= 11 && answer && answer !== 'Request changes' && <output>{answer === 'Approve' ? 'Approved' : answer === 'Reject' ? 'Rejected' : answer}</output>}
  </div>;
}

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

export function OfficeTour({ onClose, team, offer, start }: {
  onClose: () => void; team: boolean; offer: boolean; start: () => void;
}) {
  const short = offer && !team;
  const [index, setIndex] = useState(team && offer ? teamStart : 0);
  const close = () => {
    try {
      localStorage.setItem(tourKey(team), 'seen');
      if (team || index === 0 || index >= teamStart) localStorage.setItem(tourKey(true), 'seen');
    } catch { /* Tutorial is still available manually. */ }
    onClose();
  };
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const step = steps[index];
  const last = index === steps.length - 1;
  const back = () => setIndex(Math.max(0, index - 1));
  const next = () => {
    if (!last && (!short || index !== teamStart - 1)) return setIndex(index + 1);
    close();
    if (!team) start();
  };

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
      if (target.matches('.room-label, .employee-signal')) moved.observe(target, { attributes: true, attributeFilter: ['style'] });
    }
    return () => { sizes.disconnect(); moved.disconnect(); };
  }, [step]);

  return createPortal(
    <dialog ref={dialog} className="office-tour" aria-labelledby="tour-title" aria-describedby="tour-text"
      onCancel={e => { e.preventDefault(); close(); }}
      onKeyDown={event => {
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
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
            <img src="/studio-arrow.svg" alt="" width="28" height="24" />
            <h2 id="tour-title">{step.title}</h2>
            <span>{index + 1} / {short ? teamStart : steps.length}</span>
          </header>
          <p id="tour-text">{step.text}</p>
        </div>
        <Example key={index} index={index} />
        <footer>
          {!last && <Button size="sm" variant="ghost" onClick={close}>Skip</Button>}
          {index > 0 && <Button onClick={back}>Back</Button>}
          <Button size="sm" className="office-tour__next" variant="carpet" onClick={next}>{last ? 'Finish' : short && index === teamStart - 1 ? 'Open Reception' : index === 0 ? 'Start tutorial' : 'Next'}</Button>
        </footer>
      </section>
    </dialog>,
    document.body,
  );
}
