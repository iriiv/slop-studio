import { exec } from 'node:child_process';

export interface CmdResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Run trusted shell commands only. Never pass user input here. */
export function runCmd(cmdline: string, opts: { timeoutMs?: number; cwd?: string } = {}): Promise<CmdResult> {
  return new Promise((resolve) => {
    exec(
      cmdline,
      {
        timeout: opts.timeoutMs ?? 15000,
        cwd: opts.cwd,
        windowsHide: true,
        maxBuffer: 4 * 1024 * 1024,
        encoding: 'utf8',
      },
      (err, stdout, stderr) => {
        if (!err) return resolve({ code: 0, stdout: String(stdout), stderr: String(stderr) });
        const code = typeof err.code === 'number' ? err.code : -1;
        resolve({ code, stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}
