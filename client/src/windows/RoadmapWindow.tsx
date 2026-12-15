import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { ChatWindow } from './SessionsWindow';
import { ROADMAP, roadmapIndex } from '@shared/stages';
import { gameIdea } from '@shared/idea';
import { areaById } from '@shared/areas';
import type { Project } from '@shared/types';
import { api, downloadProject, P, type ExportFormat } from '../lib/api';
import { act, toast, useApp, useAssistantEnabled } from '../lib/store';
import { Button } from '../ui/kit';
import { GalleryLink } from './References';
import { Icon } from '../ui/PixelArt';
import { Window } from '../ui/Window';

type ProjectWindow = { project: Project; onClose: () => void };

function ExportWindow({ project, onClose }: ProjectWindow) {
  const [format, setFormat] = useState<ExportFormat>(project.assistant === 'local' ? 'plan' : 'handoff');
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const plan = format === 'plan';
  const filename = plan ? 'START-HERE.md' : 'HANDOFF.md';
  useEffect(() => {
    const controller = new AbortController();
    setPreview('');
    setError('');
    const path = P(project.id) + '/handoff' + (plan ? '?format=plan' : '');
    api.get<{ text: string }>(path, controller.signal).then(({ text }) => {
      if (!controller.signal.aborted) setPreview(text);
    }).catch(err => {
      if (!controller.signal.aborted) setError(err.message || 'Check the project folder.');
    });
    return () => controller.abort();
  }, [project.id, project.updatedAt, plan, retry]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(preview);
      toast(filename + ' copied', 'ok');
    } catch {
      if (field.current?.value !== preview) return;
      field.current.focus();
      field.current.select();
      toast('Preview selected. Use the Copy command to copy it.', 'info');
    }
  };
  const download = async () => {
    setDownloading(true);
    await act(() => downloadProject(project, format));
    setDownloading(false);
  };

  return (
    <Window title="Export & handoff" icon="upload" onClose={onClose}
      footer={<>
        <Button size="sm" icon="doc" onClick={copy} disabled={!preview}>Copy {plan ? 'overview' : 'handoff'}</Button>
        <span className="spacer" />
        <Button size="sm" variant="carpet" icon="folder" onClick={download} disabled={!preview || downloading}>
          {downloading ? 'Preparing…' : 'Download ZIP'}
        </Button>
      </>}>
      <div className="handoff">
        <h2>{project.name}</h2>
        <div className="handoff__options">
          <div className="handoff__formats" role="group" aria-label="ZIP contents">
            <Button icon="checklist" variant={plan ? 'carpet' : 'default'} aria-pressed={plan}
              disabled={downloading} onClick={() => setFormat('plan')}>Plan only</Button>
            <Button icon="team" variant={plan ? 'default' : 'carpet'} aria-pressed={!plan}
              disabled={downloading} onClick={() => setFormat('handoff')}>Agent handoff</Button>
          </div>
          <p aria-live="polite">{plan
            ? 'Share your Markdown documents, interview, checklist and references with a teammate.'
            : 'Include the plan, templates, agent profiles, skills and instructions for a coding assistant.'}</p>
        </div>
        <div className="handoff__preview">
          <div className="handoff__filename"><Icon name="doc" px={1.5} />{filename}<span>Preview</span></div>
          {error ? <div role="alert">
            <p>Could not load the preview. {error}</p>
            <Button size="sm" onClick={() => setRetry(n => n + 1)}>Retry</Button>
          </div> : <textarea key={format} ref={field} className="input" aria-label="Handoff preview" readOnly
            aria-busy={!preview} value={preview} placeholder="Preparing preview…" />}
        </div>
        <p className="fine soft">Check the included references for private material before sharing.</p>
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
  const idea = gameIdea(project, interview);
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
  if (pathname.endsWith('/export') || params.get('export') === '1') return <ExportWindow key={project.id} project={project} onClose={onClose} />;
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
          {idea && <p className="brief-idea">{idea}</p>}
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
