// Each cel is a 14-pixel-wide sprite with space for a one-pixel outline and drifting sparks.
const colors: Record<string, string> = {
  d: '#aa1741', r: '#f13827', o: '#ff7416', y: '#ffca2e', w: '#fffde0',
};

const frames = [
  [
    '..............',
    '..............',
    '.....d........',
    '.....rr.......',
    '......rr......',
    '......ror.....',
    '.....roor.....',
    '....roooyr..d.',
    '..d.rooyor..r.',
    '..rroooyorrorr',
    '.rrooyyyyoorr.',
    '.rooyyoyyooor.',
    'drooyyowyyyoor',
    'rroyyywwyyyoor',
    'rooyywwwywwyor',
    'royywwwwwwwyor',
    'droywwwwwwwyor',
    '.royywwwwwyor.',
    '..rooywwwyoor.',
    '...drooyyord..',
    '.....dddd.....',
  ],
  [
    '..............',
    '.......d......',
    '......dr......',
    '......rr......',
    '.....ror......',
    '....roor......',
    '....roor......',
    '.d..rooyr.....',
    '.r..royyor....',
    '.rr.rooyoor.r.',
    '.rorrooyyoorr.',
    '.rooooywyyoor.',
    'drooyyywwyoord',
    'rroyyoywwyyyor',
    'rooyywwwwwyyor',
    'royywwwwwwyyor',
    'droyywwwwwwyor',
    '.royywwwwyyor.',
    '..rooywwyyoor.',
    '...drooyyord..',
    '.....dddd.....',
  ],
  [
    '..............',
    '..............',
    '..............',
    '........d.....',
    '.......rr.....',
    '......ror.....',
    '.....roor..d..',
    '.....roor..r..',
    '.....rooyr.rr.',
    '..d.rooyyrrro.',
    '..rrooyyyooor.',
    '.rroooyyooyor.',
    '.royoyyyoyyorr',
    'droyyywwyyyorr',
    'royyywwwyywyor',
    'royywwwwwwwyor',
    'rroywwwwwwwyor',
    '.royywwwwwyor.',
    '..royywwwyoor.',
    '...drooyyord..',
    '.....dddd.....',
  ],
  [
    '..............',
    '..............',
    '.......d......',
    '.......rr.....',
    '.......ror....',
    '.......ror....',
    '...d..roor....',
    '...r..royor...',
    '..rr.rooyor...',
    '..rorrooyor.d.',
    '.rroooyyyorr..',
    '.rooyywyyoorr.',
    'droyyywyyooor.',
    'royyoywwyyyoor',
    'royywwwwwyyyor',
    'royywwwwwwwyor',
    'droyywwwwwwyor',
    '.royywwwwyyor.',
    '..rooywwyyoor.',
    '...drooyyord..',
    '.....dddd.....',
  ],
];

const sparks = [
  ['M2 7h2v2H2z', 'M13 2h1v2h-1z'],
  ['M3 5h1v2H3z', 'M15 7h2v2h-2z'],
  ['M4 3h1v1H4z', 'M14 4h2v1h-2z'],
  ['M1 10h1v2H1z', 'M13 2h1v1h-1z'],
];

// Batch contiguous pixels by color once, so the loop needs no React updates.
const artwork = frames.map((rows) => {
  const paths: Record<string, string> = {};
  rows.forEach((row, y) => {
    for (const run of row.matchAll(/([droyw])\1*/g)) {
      const key = run[1];
      const size = run[0].length;
      paths[key] = (paths[key] ?? '') + 'M' + (run.index + 2) + ' ' + y + 'h' + size + 'v1h-' + size + 'z';
    }
  });
  return paths;
});

export function Flame() {
  return (
    <svg viewBox="0 0 18 22" width="36" height="44" shapeRendering="crispEdges" aria-hidden="true"
      style={{ display: 'block', width: '100%', height: '100%', pointerEvents: 'none' }}>
      <style>{`
        @keyframes slop-power-flame {
          0% { opacity: 1 }
          25%, 100% { opacity: 0 }
        }
        @media (prefers-reduced-motion: no-preference) {
          .slop-power-flame { animation: slop-power-flame 480ms steps(1, end) infinite }
        }
      `}</style>
      {artwork.map((paths, i) => (
        <g key={i} className="slop-power-flame" opacity={i === 0 ? 1 : 0}
          style={{ animationDelay: (i - artwork.length) * 120 + 'ms' }}>
          <path d={Object.values(paths).join('')} fill="#661638" stroke="#661638" strokeWidth="2" />
          {Object.entries(paths).map(([key, d]) => <path key={key} d={d} fill={colors[key]} />)}
          <path d={sparks[i][0]} fill={i % 2 ? colors.o : colors.y} />
          <path d={sparks[i][1]} fill={i % 2 ? colors.y : colors.o} />
        </g>
      ))}
    </svg>
  );
}
