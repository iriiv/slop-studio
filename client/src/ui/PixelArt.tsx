import { useMemo } from 'react';
import { ICONS, type IconName } from '../pixel/icons';

export function StudioLogo({ size }: { size: number }) {
  return <img className="studio-logo" src="/slop-studio.svg" alt="" width={size} height={size} />;
}

interface PixelArtProps {
  rows: string[];
  /** Масштаб в целых пикселях. */
  px?: number;
  colors?: Record<string, string>;
  className?: string;
  title?: string;
}

const BASE_COLORS: Record<string, string> = {
  '#': 'currentColor',
  a: 'var(--icon-a, #e9e3d3)',
  b: 'var(--icon-b, #f7df4a)',
};

/** Пиксельная картинка из строк: один path на цвет, рёбра без сглаживания. */
export function PixelArt({ rows, px = 2, colors, className, title }: PixelArtProps) {
  const w = rows[0]?.length ?? 0;
  const h = rows.length;
  const paths = useMemo(() => {
    const groups = new Map<string, string[]>();
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const key = row[x]!;
        if (key === '.') continue;
        const list = groups.get(key);
        if (list) list.push(`M${x} ${y}h1v1h-1z`);
        else groups.set(key, [`M${x} ${y}h1v1h-1z`]);
      }
    });
    return [...groups].map(([key, parts]) => ({ key, d: parts.join('') }));
  }, [rows]);
  return (
    <svg
      className={className}
      viewBox={`0 0 ${w} ${h}`}
      width={w * px}
      height={h * px}
      shapeRendering="crispEdges"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title && <title>{title}</title>}
      {paths.map((p) => (
        <path key={p.key} d={p.d} fill={(colors ?? {})[p.key] ?? BASE_COLORS[p.key] ?? p.key} />
      ))}
    </svg>
  );
}

export function Icon({
  name,
  px = 2,
  ...rest
}: Omit<PixelArtProps, 'rows'> & { name: IconName; px?: number }) {
  return <PixelArt rows={ICONS[name]} px={px} {...rest} />;
}
