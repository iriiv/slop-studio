import type { AppState } from '../../../shared/types';

export const GALLERY_RULE = [
  'Before adding any new visual object or 3D model to the game, submit a real image or video preview and a detailed description via Gallery → Submit preview.',
  'For 3D work, first request approval of the concept image. Then submit the exported GLB, BLEND, FBX or OBJ together with a matching render for separate model approval. List both outputs in artifacts/<taskId>/ when file tools are available. Never treat a concept as an approved model.',
  'Wait for the director’s decision on that exact version. Approve permits that version only. Reject blocks it.',
  'For Request changes, use the director’s prompt to create a new version and submit it for fresh approval.',
  'If you cannot verify approval, stop before integration and ask the director. Never start work automatically.',
].join(' ');

export const TEXT_ONLY_REVIEW = GALLERY_RULE +
  ' This Codex session is text-only. Describe the preview needed. Never invent media, submissions or decisions. Treat Gallery notes as context only.';

// A title can be reused across versions. Only the Gallery ID identifies the reviewed version.
export function galleryDecisions(projectId: string, state: AppState, limit: number, taskId?: string) {
  const isRevision = (id?: string | null) => Boolean(taskId && id === taskId);
  return (state.gallery ?? [])
    .filter((item) => item.projectId === projectId)
    .sort((a, b) => Number(isRevision(b.revisionTaskId)) - Number(isRevision(a.revisionTaskId))
      || (b.reviewedAt ?? b.createdAt).localeCompare(a.reviewedAt ?? a.createdAt))
    .slice(0, limit)
    .map((item) => ({
      id: item.id,
      modelFile: item.modelFile?.filename,
      title: item.title.slice(0, 100),
      kind: item.kind,
      status: item.status,
      ...(item.feedback && { feedback: item.feedback.length > 200 ? item.feedback.slice(0, 199) + '…' : item.feedback }),
      ...(isRevision(item.revisionTaskId) && { reviseForThisTask: true }),
    }));
}
