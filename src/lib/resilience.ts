export type CircuitState = 'closed' | 'open' | 'half-open';

export type ExternalIntegrationName =
  | 'gemini'
  | 'r2'
  | 'smtp'
  | 'whatsapp'
  | 'google_oauth'
  | 'webhooks';

export interface CircuitSnapshot {
  name: ExternalIntegrationName;
  state: CircuitState;
  consecutiveFailures: number;
  failureThreshold: number;
  resetTimeoutMs: number;
  openedAt: string | null;
  nextRetryAt: string | null;
  lastError: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  totalFailures: number;
  totalSuccesses: number;
}

interface InternalCircuitEntry {
  state: CircuitState;
  consecutiveFailures: number;
  openedAtMs: number | null;
  lastError: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  totalFailures: number;
  totalSuccesses: number;
}

const DEFAULT_THRESHOLD = 5;
const DEFAULT_RESET_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes

const INTEGRATIONS: ExternalIntegrationName[] = [
  'gemini',
  'r2',
  'smtp',
  'whatsapp',
  'google_oauth',
  'webhooks',
];

export class CircuitOpenError extends Error {
  readonly integration: ExternalIntegrationName;
  readonly retryAfterMs: number;

  constructor(integration: ExternalIntegrationName, retryAfterMs: number) {
    const minutes = Math.max(1, Math.ceil(retryAfterMs / 60_000));
    super(
      `Circuit breaker '${integration}' sedang OPEN setelah kegagalan beruntun. Coba kembali dalam ~${minutes} menit.`
    );
    this.name = 'CircuitOpenError';
    this.integration = integration;
    this.retryAfterMs = retryAfterMs;
  }
}

export class CircuitBreakerRegistry {
  private readonly threshold: number;
  private readonly resetTimeoutMs: number;
  private readonly entries = new Map<ExternalIntegrationName, InternalCircuitEntry>();

  constructor(options?: { failureThreshold?: number; resetTimeoutMs?: number }) {
    this.threshold = Math.max(1, options?.failureThreshold ?? DEFAULT_THRESHOLD);
    this.resetTimeoutMs = Math.max(100, options?.resetTimeoutMs ?? DEFAULT_RESET_TIMEOUT_MS);
    for (const name of INTEGRATIONS) {
      this.entries.set(name, {
        state: 'closed',
        consecutiveFailures: 0,
        openedAtMs: null,
        lastError: null,
        lastSuccessAt: null,
        lastFailureAt: null,
        totalFailures: 0,
        totalSuccesses: 0,
      });
    }
  }

  private getOrCreate(name: ExternalIntegrationName): InternalCircuitEntry {
    let entry = this.entries.get(name);
    if (!entry) {
      entry = {
        state: 'closed',
        consecutiveFailures: 0,
        openedAtMs: null,
        lastError: null,
        lastSuccessAt: null,
        lastFailureAt: null,
        totalFailures: 0,
        totalSuccesses: 0,
      };
      this.entries.set(name, entry);
    }
    return entry;
  }

  canExecute(
    name: ExternalIntegrationName,
    nowMs: number = Date.now()
  ): { allowed: boolean; state: CircuitState; retryAfterMs: number } {
    const entry = this.getOrCreate(name);
    if (entry.state === 'open') {
      const openedAt = entry.openedAtMs ?? nowMs;
      const elapsed = nowMs - openedAt;
      if (elapsed >= this.resetTimeoutMs) {
        entry.state = 'half-open';
        return { allowed: true, state: 'half-open', retryAfterMs: 0 };
      }
      return {
        allowed: false,
        state: 'open',
        retryAfterMs: Math.max(0, this.resetTimeoutMs - elapsed),
      };
    }
    return { allowed: true, state: entry.state, retryAfterMs: 0 };
  }

  recordSuccess(name: ExternalIntegrationName, nowMs: number = Date.now()): void {
    const entry = this.getOrCreate(name);
    entry.state = 'closed';
    entry.consecutiveFailures = 0;
    entry.openedAtMs = null;
    entry.lastError = null;
    entry.lastSuccessAt = new Date(nowMs).toISOString();
    entry.totalSuccesses += 1;
  }

  recordFailure(
    name: ExternalIntegrationName,
    errorMessage?: string,
    nowMs: number = Date.now()
  ): CircuitState {
    const entry = this.getOrCreate(name);
    entry.consecutiveFailures += 1;
    entry.totalFailures += 1;
    entry.lastFailureAt = new Date(nowMs).toISOString();
    if (errorMessage) {
      entry.lastError = errorMessage.slice(0, 240);
    }

    if (entry.state === 'half-open' || entry.consecutiveFailures >= this.threshold) {
      entry.state = 'open';
      entry.openedAtMs = nowMs;
    }
    return entry.state;
  }

  async execute<T>(
    name: ExternalIntegrationName,
    fn: () => Promise<T>,
    nowMs: number = Date.now()
  ): Promise<T> {
    const gate = this.canExecute(name, nowMs);
    if (!gate.allowed) {
      throw new CircuitOpenError(name, gate.retryAfterMs);
    }
    try {
      const result = await fn();
      this.recordSuccess(name);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.recordFailure(name, msg);
      throw err;
    }
  }

  getSnapshot(nowMs: number = Date.now()): Record<ExternalIntegrationName, CircuitSnapshot> {
    const result = {} as Record<ExternalIntegrationName, CircuitSnapshot>;
    for (const name of INTEGRATIONS) {
      const entry = this.getOrCreate(name);
      // Reflect half-open transition when inspected after cooldown
      if (
        entry.state === 'open' &&
        entry.openedAtMs !== null &&
        nowMs - entry.openedAtMs >= this.resetTimeoutMs
      ) {
        entry.state = 'half-open';
      }
      result[name] = {
        name,
        state: entry.state,
        consecutiveFailures: entry.consecutiveFailures,
        failureThreshold: this.threshold,
        resetTimeoutMs: this.resetTimeoutMs,
        openedAt: entry.openedAtMs ? new Date(entry.openedAtMs).toISOString() : null,
        nextRetryAt:
          entry.state === 'open' && entry.openedAtMs !== null
            ? new Date(entry.openedAtMs + this.resetTimeoutMs).toISOString()
            : null,
        lastError: entry.lastError,
        lastSuccessAt: entry.lastSuccessAt,
        lastFailureAt: entry.lastFailureAt,
        totalFailures: entry.totalFailures,
        totalSuccesses: entry.totalSuccesses,
      };
    }
    return result;
  }

  resetAll(): void {
    for (const name of INTEGRATIONS) {
      this.entries.set(name, {
        state: 'closed',
        consecutiveFailures: 0,
        openedAtMs: null,
        lastError: null,
        lastSuccessAt: null,
        lastFailureAt: null,
        totalFailures: 0,
        totalSuccesses: 0,
      });
    }
  }
}

export const circuitBreakers = new CircuitBreakerRegistry({
  failureThreshold: 5,
  resetTimeoutMs: 10 * 60 * 1000,
});
