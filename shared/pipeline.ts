import type { DocStatus } from './types';

export interface GateInput {
  path: string;
  title?: string;
  required: boolean;
  status: DocStatus;
}

export interface GateStatus {
  open: boolean;
  approved: number;
  required: number;
  missing: string[];
}

/** Development unlocks once every required document is approved. */
export function gateStatus(docs: GateInput[]): GateStatus {
  const required = docs.filter((d) => d.required);
  const approved = required.filter((d) => d.status === 'approved');
  return {
    open: required.length > 0 && approved.length === required.length,
    approved: approved.length,
    required: required.length,
    missing: required.filter((d) => d.status !== 'approved').map((d) => d.title ?? d.path),
  };
}
