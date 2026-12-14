import type { CSSProperties, InputHTMLAttributes, ReactNode } from 'react';
import '../styles/power.css';

type Props = InputHTMLAttributes<HTMLInputElement> & {
  min: number;
  max: number;
  value: number;
  ornament?: ReactNode;
};

export function PixelSlider({ min, max, value, ornament, ...input }: Props) {
  const steps = max - min;
  const amount = (value - min) / steps * 100 + '%';
  return (
    <span className="power-slider" style={{ '--amount': amount } as CSSProperties}>
      <span className="power-rail" aria-hidden="true">
        <span className="power-fill" />
        {Array.from({ length: steps + 1 }, (_, i) => (
          <i key={i} style={{ left: i / steps * 100 + '%' }} />
        ))}
        <b className="power-thumb">{ornament}</b>
      </span>
      <input {...input} type="range" min={min} max={max} step={1} value={value} />
    </span>
  );
}
