import { useEffect, useRef, useState } from 'react';
import { Icon, PixelArt } from '../ui/PixelArt';
import './radio.css';

const host = 'https://www.youtube-nocookie.com';
const station = 'rFZHOHl-L8A';
const url = host + '/embed/' + station + '?enablejsapi=1&playsinline=1&autoplay=1&origin=' + encodeURIComponent(location.origin);

// Keep the player isolated from the studio's local files and project state.
export function Radio({ onPlayback, close }: { onPlayback: (active: boolean) => void; close: () => void }) {
  const player = useRef<HTMLIFrameElement>(null);
  const [compact, setCompact] = useState(true);
  const [volume, setVolume] = useState(40);
  const volumeRef = useRef(40);
  const command = (func: string, args: number[] = []) =>
    player.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), host);
  const [status, setStatus] = useState('Connecting…');
  const [retry, setRetry] = useState(0);
  const unavailable = status === 'Unavailable';
  useEffect(() => {
    const send = (data: object) => player.current?.contentWindow?.postMessage(JSON.stringify(data), host);
    const listen = () => send({ event: 'listening', id: 'studio-radio', channel: 'widget' });
    const timer = window.setInterval(listen, 500);
    const timeout = window.setTimeout(() => {
      clearInterval(timer);
      setStatus('Unavailable');
    }, 15000);
    const stopWaiting = () => { clearInterval(timer); clearTimeout(timeout); };
    const receive = (event: MessageEvent) => {
      if (event.origin !== host || event.source !== player.current?.contentWindow || typeof event.data !== 'string') return;
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data?.event === 'onReady') {
        stopWaiting();
        command('setVolume', [volumeRef.current]);
        for (const name of ['onStateChange', 'onError', 'onAutoplayBlocked']) {
          send({ event: 'command', func: 'addEventListener', args: [name] });
        }
        setStatus(old => old === 'Connecting…' ? 'Press play' : old);
      } else if (data?.event === 'onAutoplayBlocked') {
        setStatus('Press play');
        onPlayback(false);
      } else if (data?.event === 'onError') {
        stopWaiting();
        setStatus('Unavailable');
        onPlayback(false);
      } else {
        if (typeof data?.info?.volume === 'number') {
          volumeRef.current = data.info.volume;
          setVolume(data.info.volume);
        }
        const state = data?.event === 'onStateChange' ? data.info : data?.info?.playerState;
        if (typeof state !== 'number') return;
        stopWaiting();
        onPlayback(state === 1);
        setStatus(state === 1 ? 'Live' : state === 3 ? 'Buffering…' : state === 2 ? 'Paused' : 'Press play');
      }
    };
    window.addEventListener('message', receive);
    listen();
    return () => {
      stopWaiting();
      window.removeEventListener('message', receive);
      onPlayback(false);
    };
  }, [retry, onPlayback]);

  return <aside className={'studio-radio' + (compact ? ' compact' : '')} aria-label="Lo-fi radio">
    <div className="radio-heading">
      <b>Lo-fi radio</b>
      <span role="status">{status === 'Live' ? 'Now playing' : status}</span>
      <button type="button" aria-label={compact ? 'Expand player' : 'Compact player'} onClick={() => setCompact(!compact)}>
        {compact ? '+' : '−'}
      </button>
      <button type="button" aria-label="Stop and close radio" onClick={close}><Icon name="close" px={1.5} /></button>
    </div>
    <iframe key={retry} ref={player} src={url} allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin" title="Lo-fi radio on YouTube" />
    <div className="radio-links">
      <a target="_blank" rel="noopener noreferrer" onClick={() => window.setTimeout(close, 0)} href={'https://www.youtube.com/watch?v=' + station}>Open on YouTube ↗</a>
      {!unavailable && <>
        <button type="button" aria-label={status === 'Live' ? 'Pause' : 'Play'}
          onClick={() => command(status === 'Live' ? 'pauseVideo' : 'playVideo')}>
          {status === 'Live' ? 'Ⅱ' : <Icon name="play" />}
        </button>
        <label className="radio-volume">
          <PixelArt px={2} rows={['...#.....','..##..#..','####...#.','####.#.#.','####.#.#.','####...#.','..##..#..','...#.....']} />
          <span><input type="range" aria-label="Radio volume" min="0" max="100" value={volume}
            onChange={e => {
              volumeRef.current = e.target.valueAsNumber;
              setVolume(volumeRef.current);
              command('unMute');
              command('setVolume', [volumeRef.current]);
            }} /></span>
        </label>
      </>}
      {unavailable && <button type="button" onClick={() => { setStatus('Connecting…'); setRetry(n => n + 1); }}>Retry</button>}
    </div>
  </aside>;
}
