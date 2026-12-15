import { useEffect, useRef } from 'react';

export function HeroBanner() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, visible = false, disposed = false, elapsed = 0, previous = 0;
    let paint: ((time: number) => void) | undefined;

    function tick(now: number) {
      if (!paint || !visible || document.hidden || disposed) return;
      if (!previous || now - previous >= 65) {
        if (previous) elapsed += Math.min(now - previous, 125);
        previous = now;
        paint(elapsed / 1000);
      }
      if (!reduced.matches) frame = requestAnimationFrame(tick);
    }
    function refresh() {
      cancelAnimationFrame(frame);
      previous = 0;
      tick(performance.now());
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      refresh();
    });
    observer.observe(canvas);
    reduced.addEventListener('change', refresh);
    document.addEventListener('visibilitychange', refresh);
    void import('./heroOffice').then(({ createPreview }) => {
      if (disposed) return;
      paint = createPreview(canvas);
      refresh();
    });
    return () => {
      disposed = true;
      observer.disconnect();
      reduced.removeEventListener('change', refresh);
      document.removeEventListener('visibilitychange', refresh);
      cancelAnimationFrame(frame);
    };
  }, []);
  return <canvas ref={ref} width={540} height={256} className="hero-banner" aria-hidden="true" />;
}
