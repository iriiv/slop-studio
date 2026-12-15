import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { ChatWindow } from './SessionsWindow';
import { ROADMAP, roadmapIndex } from '@shared/stages';
import { areaById } from '@shared/areas';
import type { Project } from '@shared/types';
import { api, downloadProject, P } from '../lib/api';
import { act, toast, useApp, useAssistantEnabled } from '../lib/store';
import { Button } from '../ui/kit';
import { GalleryLink } from './References';
import { Icon } from '../ui/PixelArt';
import { Window } from '../ui/Window';

type ProjectWindow = { project: Project; onClose: () => void };

function ExportWindow({ project, onClose }: ProjectWindow) {
  const [fallback, setFallback] = useState('');
  const [preview, setPreview] = useState('');
  const [downloading, setDownloading] = useState(false);
  useEffect(() => {
    let alive = true;
    api.get<{ text: string }>(P(project.id) + '/handoff').then(({ text }) => {
      if (alive) setPreview(text);
    }).catch(() => { if (alive) setPreview('Could not load the preview. Check the project folder.'); });
    return () => { alive = false; };
  }, [project.id, project.updatedAt]);
  const copy = () => act(async () => {
    const { text } = await api.get<{ text: string }>(`${P(project.id)}/handoff`);
    try { await navigator.clipboard.writeText(text); toast('Handoff copied', 'ok'); }
    catch { setFallback(text); }
  });
  const download = async () => {
    setDownloading(true);
    await act(() => downloadProject(project));
    setDownloading(false);
  };

  return (
    <Window title="Export & handoff" icon="upload" onClose={onClose}
      footer={<>
        <Button size="sm" icon="doc" onClick={copy}>Copy handoff</Button>
        <span className="spacer" />
        <Button size="sm" variant="carpet" icon="folder" onClick={download} disabled={downloading}>
          {downloading ? 'Preparing…' : 'Download ZIP'}
        </Button>
      </>}>
      <div className="handoff">
        <h2>{project.name}</h2>
        <div>
          <h3>Continue with another agent</h3>
          <ol>
            <li>Download the ZIP and check the included references before sharing.</li>
            <li>Attach it to your agent or extract it into a new project folder.</li>
            <li>Ask the agent to read START-HERE.md and HANDOFF.md, then propose the first playable milestone.</li>
          </ol>
          <p>For a text-only chat, use Copy handoff. You can return to this local project at any time.</p>
        </div>
        <textarea className="input" aria-label="Handoff preview" readOnly value={fallback || preview}
          placeholder="Preparing the handoff…" onFocus={e => e.target.select()}
          ref={node => { if (node && fallback) { node.focus(); node.select(); } }} />
      </div>
    </Window>
  );
}

const links = ['interview', 'build', 'tasks', 'team/qa', 'docs?file=docs/14-store-listing.md'];
const names = ['Reception', 'Engine & team', 'Development', 'Testing', 'Store listing'];
const actions = ['Start interview', 'Build with Codex', 'View tasks', 'Choose testers', 'Edit listing'];

export function RoadmapWindow({ project, onClose }: ProjectWindow) {
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const index = roadmapIndex(project.stage);
  const base = '/p/' + project.id + '/';
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const state = useApp((s) => s.state)!;
  const interview = state.interviews[project.id];
  const go = (route: string) => navigate(base + route);
  const answers = interview?.rounds.flatMap(r => r.questions.flatMap(q => {
    const a = interview.answers.find(a => a.questionId === q.id);
    if (!a || q.area === 'audience') return [];
    const answer = a.delegated ? 'Let the team decide' : [a.option, a.text.trim()].filter(Boolean).join(' · ');
    return answer ? [{ ...q, answer }] : [];
  })) ?? [];
  const next = async () => {
    if (!index && (!interview || interview.status === 'idle')) {
      setBusy(true);
      const started = await act(() => api.post(P(project.id) + '/interview/start'));
      setBusy(false);
      if (!started) return;
    }
    go(links[index]);
  };

  const assistant = useAssistantEnabled(project);
  if (pathname.endsWith('/export') || params.get('export') === '1') return <ExportWindow project={project} onClose={onClose} />;
  if (assistant && params.get('chat') === '1') {
    const sessionKey = params.get('session') || (params.has('interview') ? 'interview' : 'assistant');
    return <ChatWindow key={sessionKey + state.settings.codexProjectContext} project={project} sessionKey={sessionKey} onClose={onClose} />;
  }
  return (
    <Window title="Game roadmap" icon="checklist" onClose={onClose}
      footer={<>
        {assistant && <Button size="sm" icon="chat" onClick={() => go('roadmap?chat=1')}>Assistant</Button>}
        <Button size="sm" icon="upload" onClick={() => go('export')}>Export & handoff</Button>
        <span className="spacer" />
        <Button variant="carpet" size="sm" icon={!index && interview?.status === 'active' ? 'resume' : 'arrowRight'} onClick={next} disabled={busy}>
          {!index && interview?.status === 'active' ? 'Resume interview' : actions[index]}
        </Button>
      </>}>
      <div className="roadmap">
        <section className="roadmap__plan">
          <h2>{project.name}</h2>
          <p className="soft fine">{ROADMAP[index].hint}</p>
          <ol>
            {ROADMAP.map((stage, i) => (
              <li key={stage.id}>
                <Link to={base + links[i]} aria-current={i === index ? 'step' : undefined}>
                  <b>{i < index ? <Icon name="check" px={1.2} /> : i + 1}</b>{names[i]}
                </Link>
              </li>
            ))}
          </ol>
          <div className="row">
            <Link to={base + 'reception'}>Project details</Link>
            <Link to={base + 'team'}>Team</Link>
            <Link to={base + 'artwork'}>Store art</Link>
          </div>
        </section>
        <section className="game-brief">
          <div className="row"><h2>Game brief</h2><span className="spacer" />
            <Button size="sm" icon="pencil" onClick={() => go('reception')}>Edit idea</Button>
          </div>
          {project.globalPrompt && <p className="brief-idea">{project.globalPrompt}</p>}
          {!answers.length && <p className="soft">Start with the game you want to make. Your answers in the interview will appear here for the team. You can skip any question.</p>}
          {answers.map(q => <div key={q.id} className="brief-answer">
            <b>{areaById(q.area).title}</b>
            <div><small>{q.text}</small><p>{q.answer}</p></div>
          </div>)}
          <Link to={base + 'interview'}>{answers.length ? 'Review interview answers' : 'Open interview'}</Link>
          <GalleryLink project={project} />
        </section>
      </div>
    </Window>
  );
}
