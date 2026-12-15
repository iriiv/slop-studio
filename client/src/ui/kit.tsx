import { lazy, Suspense, useEffect, useMemo } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { roleById } from '@shared/roles';
import type { Employee } from '@shared/types';
import { portraitDataUrl } from '../pixel/characters';
import { departmentColor, lookFor } from '../pixel/looks';
import { toast, useApp } from '../lib/store';
import { Icon } from './PixelArt';

// ── Кнопка ──────────────────────────────────────────────────────────────────
type Variant = 'default' | 'carpet' | 'teal' | 'red' | 'ghost';

const VARIANT_CLASS: Record<Variant, string> = {
  default: 'px px--raised',
  carpet: 'px btn--carpet px--carpet',
  teal: 'px btn--teal px--teal',
  red: 'px btn--red px--red',
  ghost: 'btn--ghost',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm';
  icon?: Parameters<typeof Icon>[0]['name'];
  children?: ReactNode;
}

export function Button({ variant = 'default', size, icon, className, children, type, ...rest }: ButtonProps) {
  const iconOnly = icon && children == null;
  const appearance = iconOnly ? 'btn--icon' : VARIANT_CLASS[variant];
  const cls = ['btn', appearance, size === 'sm' && 'btn--sm', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type ?? 'button'} className={cls} title={iconOnly ? rest['aria-label'] : undefined} {...rest}>
      {icon && <Icon name={icon} px={iconOnly ? 2 : 1.5} />}
      {children}
    </button>
  );
}

// ── Бейдж ───────────────────────────────────────────────────────────────────
type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'flat' | 'carpet' | 'sticky';

const TONE_CLASS: Record<Tone, string> = {
  ok: 'px--phosphor badge--ok',
  warn: 'px--amber badge--warn',
  bad: 'px--red badge--bad',
  info: 'px--paper badge--info',
  flat: 'px--flat',
  carpet: 'px--carpet badge--ok',
  sticky: 'px--sticky',
};

export function Badge({ tone = 'flat', className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={`badge px ${TONE_CLASS[tone]} ${className ?? ''}`.trim()}>{children}</span>;
}

export const docTone = (status: string): Tone =>
  status === 'approved' ? 'ok' : status === 'review' ? 'info' : status === 'empty' ? 'flat' : 'warn';

export const taskTone = (status: string): Tone =>
  status === 'done' ? 'ok' : status === 'running' || status === 'queued' ? 'carpet' : status === 'failed' ? 'bad' : status === 'review' ? 'warn' : 'flat';

// ── Полоса прогресса ────────────────────────────────────────────────────────
export function Progress({ value, color, label }: { value: number; color?: string; label?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <div
      className="px progress"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
      style={color ? ({ ['--progress-color' as string]: color } as CSSProperties) : undefined}
    >
      <div className="progress__fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

// ── Звёзды скилла ───────────────────────────────────────────────────────────
export function Stars({ level }: { level: number }) {
  return (
    <span className="stars" aria-label={`${level} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= level ? 'on' : ''} />
      ))}
    </span>
  );
}

// ── Портрет ─────────────────────────────────────────────────────────────────
export function Portrait({
  employee,
  size = 54,
  title,
}: {
  employee: Pick<Employee, 'avatar' | 'roleId'>;
  size?: number;
  title?: string;
}) {
  const role = roleById(employee.roleId);
  const src = useMemo(
    () => portraitDataUrl(lookFor(employee, role), departmentColor(role)),
    [employee, role],
  );
  return <img src={src} width={size} height={size} alt={title ?? ''} title={title} style={{ display: 'block' }} draggable={false} />;
}

/** Квадратная рамка под портрет. */
export function PortraitFrame({ children, selected }: { children: ReactNode; selected?: boolean }) {
  return <span className={`px ${selected ? 'px--carpet' : 'px--sunken'} portrait-frame`}>{children}</span>;
}

// ── Поле формы ──────────────────────────────────────────────────────────────
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      {children}
      {hint && <span className="field__hint">{hint}</span>}
    </label>
  );
}

// ── Пустое состояние ────────────────────────────────────────────────────────
export function Empty({ icon, title, text, action }: { icon?: Parameters<typeof Icon>[0]['name']; title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty px px--paper">
      {icon && <Icon name={icon} px={3} />}
      <h3>{title}</h3>
      {text && <p className="soft">{text}</p>}
      {action}
    </div>
  );
}

// ── Загрузка ────────────────────────────────────────────────────────────────
export function Loading({ text = 'Loading…' }: { text?: string }) {
  return (
    <div className="row soft" role="status">
      <span className="spinner" />
      {text}
    </div>
  );
}

// ── Markdown ────────────────────────────────────────────────────────────────
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (node && typeof node === 'object' && 'props' in node) return textOf((node as { props: { children?: ReactNode } }).props.children);
  return '';
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const text = textOf(children);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text.replace(/\n$/, ''));
      toast('Copied to clipboard', 'ok');
    } catch {
      toast('Clipboard access is blocked. Select the text and copy it manually.', 'error');
    }
  };
  return (
    <div className="codeblock">
      <pre>{children}</pre>
      <button type="button" className="codeblock__copy" onClick={copy}>
        Copy
      </button>
    </div>
  );
}

const Markdown = lazy(async () => {
  const [{ default: Renderer }, { default: gfm }] = await Promise.all([import('react-markdown'), import('remark-gfm')]);
  return { default: (props: import('react-markdown').Options) => <Renderer {...props} remarkPlugins={[gfm]} /> };
});

export function MarkdownView({ text, className = 'doc' }: { text: string; className?: string }) {
  return (
    <div className={className}>
      <Suspense fallback={<Loading />}>
      <Markdown
        components={{
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          img: ({ alt }) => <span>{alt || 'Image reference'}</span>,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </Markdown>
      </Suspense>
    </div>
  );
}

// ── Уведомления ─────────────────────────────────────────────────────────────
const TOAST_CLASS: Record<string, string> = { info: 'px--carpet badge--ok', error: 'px--red badge--bad', ok: 'px--phosphor badge--ok' };

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast px ${TOAST_CLASS[t.kind]}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

/** Escape закрывает окно. */
export function useEscape(onEscape: () => void) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onEscape();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onEscape]);
}
