import { useLayoutEffect, useRef } from 'react';
import { Button } from '../ui/kit';
import { Icon, PixelArt } from '../ui/PixelArt';
import { developmentUsage } from './developmentUsage';
import './creator.css';

const profile = 'https://github.com/iriiv';
const repo = profile + '/slop-studio';
const links = [
  ['GitHub profile', profile],
  ['Slop Studio source', repo],
  ['Contact via GitHub Issues', repo + '/issues'],
] as const;

const mug = [
  '.....a...a......',
  '....a...a.......',
  '.....a...a......',
  '................',
  '.###########....',
  '.#bbbbbbbbb####.',
  '.#aaawwwwaa#..#.',
  '.#aapappapa#..#.',
  '.#aappppppa#.##.',
  '.#aaappppaa##...',
  '.#awwaappaw#....',
  '..#wwwwwww#.....',
  '...#######......',
  '................',
  '##############..',
  '.#bbbbbbbbbb#...',
  '..##########....',
];
const millions = (value: number) => (value / 1_000_000).toFixed(1) + 'M';

export function CreatorDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog ref={dialog} className="creator" aria-labelledby="creator-heading"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <header>
        <h2 id="creator-heading">Coffee break</h2>
        <button type="button" className="win__control win__close px" aria-label="Close credits" onClick={onClose}>
          <Icon name="close" px={1.5} />
        </button>
      </header>
      <div className="creator__body">
        <div className="creator__byline">
          <span className="creator__mug">
            <PixelArt rows={mug} px={3} colors={{ '#': '#30213c', a: '#fffbf3', b: '#9b5648', w: '#c3b7e3', p: '#e7596d' }} />
          </span>
          <div><strong>@iriiv</strong><p>Creator of Slop Studio</p></div>
        </div>
        <nav aria-label="Creator links">
          {links.map(([title, url]) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer">
              {title}<Icon name="arrowRight" px={1.5} />
            </a>
          ))}
        </nav>
        <Button disabled icon="coffee" size="sm" title="Help cover AI token costs">Support the creator · Coming soon</Button>
      </div>
      <footer title={developmentUsage.total.toLocaleString('en-US') + ' tokens including cached input'}>
        Built with approximately <strong>{millions(developmentUsage.total)} tokens</strong> so far
        <small>Includes {millions(developmentUsage.cachedInput)} cached · Dec 15, 2026</small>
      </footer>
    </dialog>
  );
}
