import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { AppState } from '@shared/types';
import './WorkFeed.css';

export function WorkFeed({ state, projectId }: { state: AppState; projectId: string }) {
  const navigate = useNavigate();
  const [now, setNow] = useState(Date.now);
  const items = state.tasks.flatMap(task => {
    if (task.projectId !== projectId) return [];
    const active = task.status === 'running' || task.status === 'queued';
    const events = task.log.filter(e => e.kind === 'handoff');
    const latest = events.at(-1);
    const owner = state.employees.find(e => e.id === task.assigneeId)?.name;
    if (!active && (!latest || Date.parse(latest.ts) < now - 15000)) return [];
    return [{
      task, active, owner, event: latest,
      time: Date.parse(latest?.ts ?? task.startedAt ?? task.createdAt),
    }];
  }).sort((a,b) => Number(b.active) - Number(a.active) || b.time - a.time);
  const expires = items.some(item => !item.active);
  useEffect(() => {
    if (!expires) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [expires]);
  if (!items.length) return null;
  return <aside className="work-feed" aria-label="Team activity" aria-live="polite">
    {items.slice(0, 3).map(({ task, owner, event, active }) => (
      <button key={task.id} data-state={active ? 'active' : task.status}
        onClick={() => navigate('/p/' + projectId + '/tasks?task=' + task.id)}>
        <strong>{owner ?? 'Assistant'} · {task.title}</strong>
        <span key={event?.id}>{event?.text ?? 'Waiting to start'}</span>
      </button>
    ))}
    {items.length > 3 && <button onClick={() => navigate('/p/' + projectId + '/tasks')}>+ {items.length - 3} more</button>}
  </aside>;
}
