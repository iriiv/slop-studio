import { useId, useState } from 'react';
import { api } from '../lib/api';
import { act, useApp } from '../lib/store';
import { Button } from '../ui/kit';
import '../styles/preferences.css';

export function ProjectsFolder({ folder, change }: { folder: string; change: (folder: string) => void }) {
  const id = useId();
  const canPick = useApp((s) => s.meta?.canPickFolder);
  const [selecting, setSelecting] = useState(false);

  async function browse() {
    if (selecting) return;
    setSelecting(true);
    const result = await act(() => api.post<{ folder: string | null }>('/api/settings/folder-picker'));
    if (result?.folder) change(result.folder);
    setSelecting(false);
  }

  return (
    <div className="field projects-folder">
      <label className="field__label" htmlFor={id}>Projects folder</label>
      <div className="folder-path">
        <span className="px px--sunken">
          <input className="input" id={id} value={folder} onChange={(e) => change(e.target.value)}
            placeholder="D:\Games" spellCheck={false} maxLength={500} readOnly={selecting} />
        </span>
        {canPick && <Button icon="folder" size="sm" onClick={browse} disabled={selecting}>{selecting ? 'Choosing…' : 'Browse'}</Button>}
      </div>
      <span className="field__hint" role="status">
        {selecting ? 'Choose a folder in the Windows dialog.' : 'Enter a full path. Each new game gets its own folder here.'}
      </span>
    </div>
  );
}
