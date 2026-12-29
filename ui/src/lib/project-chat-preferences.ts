import type { Agent } from "@paperclipai/shared";

export interface ProjectChatPreference {
  agentId?: string | null;
  sidebarOpen?: boolean;
}

const STORAGE_KEY_PREFIX = "paperclip.projectChatPrefs";
const memoryFallback = new Map<string, ProjectChatPreference>();

function storageKey(companyId: string, userId: string | null | undefined, projectId: string): string {
  return `${STORAGE_KEY_PREFIX}:${companyId}:${userId ?? "__local_board__"}:${projectId}`;
}

function parsePreference(raw: string | null): ProjectChatPreference {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const record = parsed as Record<string, unknown>;
    const pref: ProjectChatPreference = {};
    if (typeof record.agentId === "string" && record.agentId.length > 0) {
      pref.agentId = record.agentId;
    }
    if (typeof record.sidebarOpen === "boolean") {
      pref.sidebarOpen = record.sidebarOpen;
    }
    return pref;
  } catch {
    return {};
  }
}

export function readProjectChatPreference(
  companyId: string,
  userId: string | null | undefined,
  projectId: string,
): ProjectChatPreference {
  const key = storageKey(companyId, userId, projectId);
  try {
    const raw = window.localStorage.getItem(key);
    if (raw !== null) return parsePreference(raw);
    return memoryFallback.get(key) ?? {};
  } catch {
    return memoryFallback.get(key) ?? {};
  }
}

export function saveProjectChatPreference(
  companyId: string,
  userId: string | null | undefined,
  projectId: string,
  patch: ProjectChatPreference,
): ProjectChatPreference {
  const key = storageKey(companyId, userId, projectId);
  const current = readProjectChatPreference(companyId, userId, projectId);
  const next: ProjectChatPreference = {
    ...current,
    ...patch,
  };
  if (next.agentId === null || next.agentId === "") {
    delete next.agentId;
  }
  memoryFallback.set(key, next);
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Keep the in-memory fallback when browser storage is unavailable.
  }
  return next;
}

export function clearProjectChatPreferenceMemory(): void {
  memoryFallback.clear();
}

function isSelectableChatAgent(agent: Agent): boolean {
  return agent.status !== "terminated" && agent.status !== "pending_approval";
}

/**
 * Resolve which agent should be active in a project chat:
 * 1. Saved per-project agent (if still available and not terminated)
 * 2. The current user's primary agent (if selectable)
 * 3. First selectable agent in the company roster
 */
export function resolveProjectChatAgentId({
  agents,
  primaryAgentId,
  savedAgentId,
}: {
  agents: readonly Agent[];
  primaryAgentId?: string | null;
  savedAgentId?: string | null;
}): string | null {
  if (savedAgentId) {
    const saved = agents.find((agent) => agent.id === savedAgentId && agent.status !== "terminated");
    if (saved) return saved.id;
  }
  if (primaryAgentId) {
    const primary = agents.find((agent) => agent.id === primaryAgentId && isSelectableChatAgent(agent));
    if (primary) return primary.id;
  }
  const fallback = agents.find(isSelectableChatAgent);
  return fallback?.id ?? null;
}

/** Right tasks sidebar defaults to open unless the user closed it for this project. */
export function resolveProjectChatSidebarOpen(pref: ProjectChatPreference): boolean {
  return pref.sidebarOpen ?? true;
}
