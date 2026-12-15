import { createContext, useContext, useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './PixelArt';
import type { IconName } from '../pixel/icons';

export interface WindowProps {
  title: string;
  icon: IconName;
  onClose: () => void;
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  tools?: ReactNode;
  size?: 'narrow' | 'wide' | 'chat' | 'full';
  flush?: boolean;
}

export const WindowBack = createContext<(() => void) | undefined>(undefined);
const NestedWindow = createContext(false);

// Header shortcuts can leave the current form without going through its Back or Close buttons.
export type BeforeShortcut = (proceed: () => void) => void;
export const ShortcutGuard = createContext<RefObject<BeforeShortcut | null> | null>(null);
export function useBeforeShortcut(guard: BeforeShortcut | null) {
  const slot = useContext(ShortcutGuard);
  useLayoutEffect(() => {
    if (!slot || !guard) return;
    slot.current = guard;
    return () => { if (slot.current === guard) slot.current = null; };
  }, [slot, guard]);
}

export function Window({ title, icon, onClose, onBack, children, footer, tools, size, flush }: WindowProps) {
  const previousPage = useContext(WindowBack);
  const nested = useContext(NestedWindow);
  const panel = useRef<HTMLElement>(null);
  const back = onBack ?? (nested ? onClose : previousPage ?? onClose);

  useLayoutEffect(() => {
    const previous = document.activeElement;
    const parent = nested ? document.querySelector<HTMLElement>('.main .win') : null;
    if (parent) parent.inert = true;
    if (!panel.current?.contains(previous)) panel.current?.focus({ preventScroll: true });
    return () => {
      if (parent) parent.inert = false;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [nested]);

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || document.querySelector('dialog[open]')) return;
      if (!panel.current || panel.current.inert) return;
      event.preventDefault();
      onClose();
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [onClose]);

  const windowFrame = (
    <div className="scrim" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        ref={panel}
        tabIndex={-1}
        className={['win px px--thick', size && 'win--' + size].filter(Boolean).join(' ')}
        role="region"
        aria-label={title}
      >
        <header className="win__bar">
          <button type="button" className="win__back" onClick={back} aria-label="Back" title="Back">
            <Icon name="arrowLeft" px={1.2} /><span>Back</span>
          </button>
          <span className="win__icon"><Icon name={icon} px={1.5} /></span>
          <h2 className="win__title"><span title={title}>{title}</span></h2>
          {tools && <div className="win__tools">{tools}</div>}
        </header>
        <div className={flush ? 'win__body win__body--flush' : 'win__body'}>
          <NestedWindow.Provider value>{children}</NestedWindow.Provider>
        </div>
        {footer && <footer className="win__foot">{footer}</footer>}
      </section>
    </div>
  );

  // Task details need their own viewport outside the board's scroll area.
  return nested ? createPortal(windowFrame, document.querySelector('.main') ?? document.body) : windowFrame;
}
