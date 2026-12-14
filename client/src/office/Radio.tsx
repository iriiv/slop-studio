import { useEffect, useRef, useState } from 'react';
import { Icon, PixelArt } from '../ui/PixelArt';
import './radio.css';

const stations = [
  { id: 'lofi-beats', name: 'Lofi Beats', color: '#ffcb82' },
  { id: 'jazzloft', name: 'Jazzloft', color: '#ff978a' },
  { id: 'ambient', name: 'Ambient Radio', color: '#79e7d3' },
  { id: 'synthwave', name: 'Synthwave', color: '#dc9cff' },
];
const skip = ['#.....#','###...#','#####.#','#####.#','###...#','#.....#'];
const vinyl = [
  '.....######.....','...##aaaaaa##...','..#aa######aa#..','.#aa##....##aa#.',
  '.#a##......##a#.','#a##..bbbb..##a#','#a#..bbbbbb..#a#','#a#..bb##bb..#a#',
  '#a#..bb##bb..#a#','#a#..bbbbbb..#a#','#a##..bbbb..##a#','.#a##......##a#.',
  '.#aa##....##aa#.','..#aa######aa#..','...##aaaaaa##...','.....######.....',
];

function readPreference(key: string) {
  try { return localStorage.getItem('radio.' + key); } catch { return null; }
}

export function Radio({ onPlayback, close }: { onPlayback: (active: boolean) => void; close: () => void }) {
  const [index, setIndex] = useState(() => Math.max(0, stations.findIndex(s => s.id === readPreference('station'))));
  const station = stations[index]!;
  const [volume, setVolume] = useState(() => {
    const value = Number(readPreference('volume') ?? 35);
    return value >= 0 && value <= 100 ? value : 35;
  });
  const [muted, setMuted] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [status, setStatus] = useState('Connecting…');
  const audio = useRef<HTMLAudioElement | null>(null);
  const playing = status === 'Now playing';

  useEffect(() => {
    if (!enabled) return;
    const stream = new Audio();
    audio.current = stream;
    let timer: number;
    const stop = (message: string) => {
      if (audio.current !== stream) return;
      setEnabled(false);
      setStatus(message);
    };
    const wait = () => {
      clearTimeout(timer);
      setStatus('Connecting…');
      timer = window.setTimeout(() => stop('Unavailable'), 18000);
    };
    stream.onwaiting = wait;
    stream.onplaying = () => { clearTimeout(timer); setStatus('Now playing'); };
    stream.onerror = stream.onended = () => stop('Unavailable');
    stream.onpause = () => stop('Paused');
    wait();
    stream.src = 'https://stream.laut.fm/' + station.id;
    stream.play().catch(error => stop(error.name === 'NotAllowedError' ? 'Press play' : 'Unavailable'));
    return () => {
      audio.current = null;
      clearTimeout(timer);
      stream.onwaiting = stream.onplaying = stream.onerror = stream.onended = stream.onpause = null;
      stream.pause();
      stream.removeAttribute('src');
      stream.load();
    };
  }, [station, enabled]);

  useEffect(() => {
    if (audio.current) audio.current.volume = muted ? 0 : volume / 100;
    try {
      localStorage.setItem('radio.volume', String(volume));
      localStorage.setItem('radio.station', station.id);
    } catch { /* Storage is optional. */ }
  }, [volume, muted, station, enabled]);

  useEffect(() => {
    onPlayback(playing);
    return () => onPlayback(false);
  }, [playing, onPlayback]);

  function tune(next: number) {
    setIndex((next + stations.length) % stations.length);
    setEnabled(true);
  }
  const silent = muted || volume === 0;
  return <aside className="studio-radio" aria-label="Studio radio" style={{ color: station.color }}>
    <div className="radio-dial">
      <div className="radio-deck" aria-hidden="true">
        <PixelArt rows={vinyl} px={3} colors={{ '#': '#100f24', a: '#494260', b: station.color }} />
        <i className={playing ? 'spinning' : ''} />
      </div>
      <div className="radio-info">
        <div role="status">{status}
          {playing && <span className="radio-meter" aria-hidden="true"><i/><i/><i/><i/><i/></span>}
        </div>
        <label>
          <select aria-label="Choose station" value={index} onChange={e => tune(Number(e.target.value))}>
            {stations.map((s, i) => <option key={s.id} value={i}>{s.name}</option>)}
          </select>
          <PixelArt rows={['##....##','..####..','...##...']} />
        </label>
      </div>
      <button aria-label="Stop and close radio" onClick={close}><Icon name="close" px={1.5} /></button>
    </div>
    <div className="radio-controls">
      <button aria-label="Previous station" onClick={() => tune(index - 1)}><PixelArt rows={skip} /></button>
      <button className="radio-play" aria-label={enabled ? 'Pause' : status === 'Unavailable' ? 'Retry' : 'Play'}
        onClick={() => { setStatus(enabled ? 'Paused' : 'Connecting…'); setEnabled(!enabled); }}>
        {enabled ? <PixelArt rows={Array(8).fill('###..###')} /> : <Icon name="play" />}
      </button>
      <button aria-label="Next station" onClick={() => tune(index + 1)}><PixelArt rows={skip} /></button>
      <button aria-label={silent ? 'Unmute' : 'Mute'} onClick={() => {
        if (!volume) setVolume(35);
        setMuted(!silent);
      }}>
        <PixelArt rows={silent ? ['...#.....','..##.....','####..#.#','####...#.','####..#.#','..##.....','...#.....']
          : ['...#.....','..##..#..','####...#.','####.#.#.','####.#.#.','####...#.','..##..#..','...#.....']} />
      </button>
      <input type="range" aria-label="Volume" min="0" max="100" value={silent ? 0 : volume}
        style={{ background: 'linear-gradient(to right,currentColor ' + (silent ? 0 : volume) + '%,#554c73 0)' }}
        onChange={e => { setMuted(false); setVolume(e.target.valueAsNumber); }} />
      <output>{silent ? 0 : volume}%</output>
    </div>
    <a href={'https://laut.fm/' + station.id} target="_blank" rel="noreferrer">laut.fm ↗</a>
  </aside>;
}
