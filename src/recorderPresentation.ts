import type { RecorderStatus } from './recorder';

export function recorderPresentation(status: RecorderStatus | null, now = Date.now()) {
  if (!status) return { state: 'loading', action: null } as const;
  if (!status.config.enabled) return { state: 'off', action: 'start' } as const;
  if (!status.permitted) return { state: 'permission', action: 'start' } as const;
  if (!status.running) return { state: 'resume', action: 'start' } as const;
  if (!status.quietHours?.configured) return { state: 'schedule', action: null } as const;
  if (status.quietHours.active) return { state: 'quiet', action: null } as const;
  if (status.config.pausedUntil > now) return { state: 'paused', action: 'resume' } as const;
  if (status.silenced) return { state: 'busy', action: 'pause' } as const;
  if (!status.recording) return { state: 'starting', action: 'pause' } as const;
  return { state: 'listening', action: 'pause' } as const;
}
