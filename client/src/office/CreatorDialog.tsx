import { useLayoutEffect, useRef } from 'react';
import { Icon, PixelArt } from '../ui/PixelArt';
import { developmentUsage } from './developmentUsage';
import './creator.css';

const profile = 'https://github.com/iriiv';
const repo = profile + '/slop-studio';
const links = [
  ['GitHub profile', profile, 'user'],
  ['Source code', repo, 'folder'],
  ['GitHub Issues', repo + '/issues', 'chat'],
] as const;

const mug = [
  '................',
  '................',
  '................',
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
          <span className="creator__mug" aria-hidden="true">
            <i /><i /><i />
            <PixelArt rows={mug} px={3} colors={{ '#': '#30213c', a: '#fffbf3', b: '#9b5648', w: '#c3b7e3', p: '#e7596d' }} />
          </span>
          <div><strong>@iriiv</strong><p>Creator of Slop Studio</p></div>
          <Icon name="crown" px={2} />
        </div>
        <nav aria-label="Creator links">
          {links.map(([title, url, icon]) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer">
              <Icon name={icon} px={1.5} />{title}<Icon name="arrowRight" px={1.5} />
            </a>
          ))}
        </nav>
        <button type="button" className="creator__support" disabled>
          <PixelArt rows={['.##..##.', '########', '########', '########', '.######.', '..####..', '...##...']} px={2} />
          Support the creator <small>Coming soon</small>
        </button>
      </div>
      <footer title={developmentUsage.total.toLocaleString('en-US') + ' tokens including cached input'}>
        <div className="creator__stat">
          <span>Development tokens</span><strong>≈ {millions(developmentUsage.total)}</strong>
        </div>
        <div className="creator__meter" aria-hidden="true"><i style={{width: 100 * developmentUsage.cachedInput / developmentUsage.total + '%'}} /></div>
        <div className="creator__legend">
          <span>{millions(developmentUsage.cachedInput)} cached</span>
          <span>{millions(developmentUsage.total - developmentUsage.cachedInput)} uncached</span>
        </div>
        <small>Codex usage · Dec 14–15, 2026</small>
      </footer>
    </dialog>
  );
}
