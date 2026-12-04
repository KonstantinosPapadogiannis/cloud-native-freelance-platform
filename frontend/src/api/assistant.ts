/** Client for the assistant service (SSE contract D1). Uses fetch, not EventSource, so it can send Authorization. */

/** One turn: a typed message, or a follow-up after a confirmed card. The server holds the history. */
export interface ChatRequest {
  conversationId?: string;
  message?: string;
  afterAction?: string;
  /** The page the user is on; the assistant passes it to the knowledge search. */
  routeHint?: string;
}

/** A policy clause an answer relies on. Built by the service from what its tools returned. */
export interface AssistantCitation {
  slug: string;
  version: number;
  clauseId: string;
  title: string;
  url: string;
}

export interface AssistantEntity {
  kind: 'project' | 'freelancer';
  id: number;
  label: string;
  /** Public username; present for freelancers, used to link to /freelancers/:username. */
  username?: string;
}

export interface ConfirmParam {
  label: string;
  value: string;
}

export type AssistantEvent =
  | { type: 'conversation'; id: string }
  | { type: 'text'; delta: string }
  | { type: 'tool_start'; id: string; name: string; title: string }
  | { type: 'tool_result'; id: string; status: 'ok' | 'error'; summary: string; entities: AssistantEntity[] }
  | { type: 'citations'; items: AssistantCitation[]; dropped: number; uncited: boolean }
  | { type: 'confirm'; id: string; tool: string; title: string; params: ConfirmParam[]; expires_at: string }
  | { type: 'done'; input_tokens: number; output_tokens: number; steps: number }
  | { type: 'error'; code: string; message: string };

export interface ConfirmResult {
  status: 'ok' | 'error' | 'cancelled';
  summary: string;
  entities: AssistantEntity[];
}

/** The service answered with a non-2xx status, or could not be reached (status null). */
export class AssistantHttpError extends Error {
  status: number | null;
  constructor(status: number | null) {
    super(status === null ? 'network' : `http ${status}`);
    this.name = 'AssistantHttpError';
    this.status = status;
  }
}

/** The stream closed before a `done` or `error` event arrived. */
export class AssistantStreamError extends Error {
  constructor() {
    super('stream interrupted');
    this.name = 'AssistantStreamError';
  }
}

const EVENT_TYPES = new Set(['conversation', 'text', 'tool_start', 'tool_result', 'citations', 'confirm', 'done', 'error']);

function parseBlock(block: string): AssistantEvent | null {
  let type = '';
  const data: string[] = [];
  for (const raw of block.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (line.startsWith('event:')) type = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
  }
  if (!EVENT_TYPES.has(type) || data.length === 0) return null;
  try {
    const payload = JSON.parse(data.join('\n'));
    return payload !== null && typeof payload === 'object' ? ({ type, ...payload } as AssistantEvent) : null;
  } catch {
    return null;
  }
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

async function post(path: string, body: unknown, token: string, signal?: AbortSignal): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new AssistantHttpError(null);
  }
  if (!res.ok) throw new AssistantHttpError(res.status);
  return res;
}

/** Streams the answer as typed events. Aborting through `signal` ends the iteration quietly. */
export async function* streamChat(
  req: ChatRequest,
  token: string,
  signal: AbortSignal,
): AsyncGenerator<AssistantEvent> {
  let res: Response;
  try {
    // snake_case on the wire: the service ignores unknown keys, so a camelCase body would open a new conversation
    const body = {
      conversation_id: req.conversationId,
      message: req.message,
      after_action: req.afterAction,
      route_hint: req.routeHint,
      locale: 'el',
    };
    res = await post('/assistant/chat', body, token, signal);
  } catch (error) {
    if (isAbort(error)) return;
    throw error;
  }
  if (!res.body) throw new AssistantStreamError();

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');
      let idx: number;
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const event = parseBlock(buffer.slice(0, idx));
        buffer = buffer.slice(idx + 2);
        if (!event) continue;
        if (event.type === 'done' || event.type === 'error') finished = true;
        yield event;
      }
    }
  } catch (error) {
    if (isAbort(error) || signal.aborted) return;
    throw new AssistantStreamError();
  } finally {
    reader.cancel().catch(() => undefined);
  }
  if (!finished && !signal.aborted) throw new AssistantStreamError();
}

export async function confirmAction(id: string, approve: boolean, token: string): Promise<ConfirmResult> {
  const res = await post('/assistant/confirm', { id, approve }, token);
  return (await res.json()) as ConfirmResult;
}
