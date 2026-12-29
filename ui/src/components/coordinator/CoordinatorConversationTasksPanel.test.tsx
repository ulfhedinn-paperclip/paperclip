// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Agent, CompactIssue, ConversationTaskHandoff } from "@paperclipai/shared";
import { MemoryRouter } from "@/lib/router";
import { TaskPanelPeekContext } from "@/context/TaskPanelPeekContext";
import { ToastProvider } from "@/context/ToastContext";
import {
  CoordinatorConversationTasksPanel,
  CoordinatorProjectTasksPanel,
} from "./CoordinatorConversationTasksPanel";
import { CoordinatorCreatedTaskLink } from "./CoordinatorTaskCommitment";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const mockHandoffs: ConversationTaskHandoff[] = [
  {
    id: "task-waiting",
    issueId: "task-waiting",
    identifier: "PAP-100",
    title: "Approve rollout plan",
    status: "in_review",
    group: "waiting_on_you",
    groupReason: "Needs approval",
    sourceRunId: null,
    suggestionInteractionId: null,
    createdAt: "2026-12-28T12:00:00.000Z",
  },
  {
    id: "task-1",
    issueId: "task-1",
    identifier: "PAP-101",
    title: "Refactor billing webhook",
    status: "in_progress",
    group: "working",
    groupReason: "Working",
    sourceRunId: null,
    suggestionInteractionId: null,
    createdAt: "2026-12-28T10:00:00.000Z",
  },
  {
    id: "task-2",
    issueId: "task-2",
    identifier: "PAP-102",
    title: "Update onboarding checklist",
    status: "todo",
    group: "working",
    groupReason: "Queued",
    sourceRunId: null,
    suggestionInteractionId: null,
    createdAt: "2026-12-28T11:00:00.000Z",
  },
  {
    id: "task-resolved",
    issueId: "task-resolved",
    identifier: "PAP-103",
    title: "Ship chat search bar",
    status: "done",
    group: "resolved",
    groupReason: "Done",
    sourceRunId: null,
    suggestionInteractionId: null,
    createdAt: "2026-12-28T09:00:00.000Z",
  },
];

vi.mock("./CoordinatorChatTaskHandoffs", () => ({
  useCoordinatorChatTaskHandoffs: () => ({
    handoffs: mockHandoffs,
    status: "success",
    fetchStatus: "idle",
    isPending: false,
    isError: false,
    error: null,
    data: { pages: [{ items: mockHandoffs, nextCursor: null }], pageParams: [null] },
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }),
}));

const mockAgents: Agent[] = [
  {
    id: "agent-1",
    companyId: "company-1",
    name: "Antigravity",
    urlKey: "antigravity",
    role: "engineer",
    title: "Staff Engineer",
    status: "idle",
    adapterType: "process",
    adapterConfig: {},
    runtimeConfig: {},
  } as Agent,
  {
    id: "agent-2",
    companyId: "company-1",
    name: "Mayer",
    urlKey: "mayer",
    role: "general",
    title: "Chief of Staff",
    status: "idle",
    adapterType: "process",
    adapterConfig: {},
    runtimeConfig: {},
  } as Agent,
];

const mockProjectTasks: CompactIssue[] = [
  {
    id: "proj-task-1",
    companyId: "company-1",
    projectId: "project-1",
    identifier: "PAP-201",
    title: "Ship project chat toggle",
    status: "in_progress",
    priority: "medium",
    assigneeAgentId: "agent-1",
    assigneeUserId: null,
    executionRunId: "run-1",
    checkoutRunId: null,
    startedAt: "2026-12-28T11:00:00.000Z",
    createdAt: "2026-12-28T10:00:00.000Z",
    updatedAt: "2026-12-28T12:00:00.000Z",
  } as unknown as CompactIssue,
  {
    id: "proj-task-2",
    companyId: "company-1",
    projectId: "project-1",
    identifier: "PAP-202",
    title: "Audit right sidebar agent indicator",
    status: "in_review",
    priority: "medium",
    assigneeAgentId: "agent-2",
    assigneeUserId: null,
    executionRunId: null,
    checkoutRunId: null,
    startedAt: "2026-12-28T09:00:00.000Z",
    createdAt: "2026-12-28T08:00:00.000Z",
    updatedAt: "2026-12-28T11:00:00.000Z",
  } as unknown as CompactIssue,
];

vi.mock("@/api/agents", () => ({
  agentsApi: {
    list: vi.fn(async () => mockAgents),
  },
}));

vi.mock("@/api/issues", () => ({
  issuesApi: {
    chatSettings: vi.fn().mockResolvedValue({ updateLevel: "results", updateNote: null }),
    updateChatSettings: vi.fn(),
    listCompact: vi.fn(async () => mockProjectTasks),
  },
}));

vi.mock("@/context/CompanyContext", () => ({
  useCompany: () => ({
    selectedCompanyId: "company-1",
    selectedCompany: { id: "company-1", issuePrefix: "PAP", name: "Paperclip" },
  }),
  useOptionalCompany: () => ({
    selectedCompanyId: "company-1",
    selectedCompany: { id: "company-1", issuePrefix: "PAP", name: "Paperclip" },
  }),
}));

describe("CoordinatorConversationTasksPanel", () => {
  let container: HTMLDivElement;
  let root: Root;
  let queryClient: QueryClient;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    queryClient.clear();
    container.remove();
  });

  async function render(node: React.ReactNode) {
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            <ToastProvider>
              <TaskPanelPeekContext.Provider value={{ opensOnClick: true, open: vi.fn(), isOpen: () => false, currentTaskRefs: [] }}>
                {node}
              </TaskPanelPeekContext.Provider>
            </ToastProvider>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  it("omits the redundant Tasks heading and puts expandable search next to Results in one row", async () => {
    await render(<CoordinatorConversationTasksPanel conversationIssueId="chat-1" />);

    const section = container.querySelector('section[aria-label="Tasks from this conversation"]');
    expect(section).not.toBeNull();
    expect(section?.querySelector("h1, h2, h3")).toBeNull();

    await vi.waitFor(() => {
      expect(section!.querySelector<HTMLButtonElement>('[data-testid="chat-update-level"]')).not.toBeNull();
    });

    const search = section!.querySelector<HTMLDivElement>("[data-toolbar-search]");
    const trigger = section!.querySelector<HTMLButtonElement>("[data-toolbar-search-trigger]");
    const resultsButton = section!.querySelector<HTMLButtonElement>('[data-testid="chat-update-level"]');

    expect(search).not.toBeNull();
    expect(trigger).not.toBeNull();
    expect(resultsButton).not.toBeNull();
    expect(search?.parentElement).toBe(resultsButton?.parentElement);
    expect(search?.getAttribute("data-toolbar-search-expandable")).toBe("true");
    expect(search?.getAttribute("data-expanded")).toBe("false");
    expect(trigger?.getAttribute("aria-expanded")).toBe("false");

    // Expand search, filter tasks, then clear and collapse on Escape.
    await act(async () => {
      trigger!.click();
      await Promise.resolve();
    });
    expect(search?.getAttribute("data-expanded")).toBe("true");

    const input = search!.querySelector<HTMLInputElement>("input")!;
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setInputValue.call(input, "billing");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });

    expect(section!.querySelector('a[href="/PAP/issues/PAP-101"]')).not.toBeNull();
    expect(section!.querySelector('a[href="/PAP/issues/PAP-102"]')).toBeNull();

    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(input.value).toBe("");
    expect(section!.querySelector('a[href="/PAP/issues/PAP-102"]')).not.toBeNull();
    expect(search?.getAttribute("data-expanded")).toBe("true");

    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await Promise.resolve();
    });
    expect(search?.getAttribute("data-expanded")).toBe("false");
  });

  it("renders borderless compact list rows across all status sections without card wrappers", async () => {
    await render(<CoordinatorConversationTasksPanel conversationIssueId="chat-1" />);

    const resolvedTrigger = container.querySelector<HTMLButtonElement>(
      '[data-testid="conversation-tasks-resolved"] button',
    );
    expect(resolvedTrigger).not.toBeNull();
    await act(async () => {
      resolvedTrigger!.click();
    });

    for (const group of ["waiting_on_you", "working", "resolved"] as const) {
      const section = container.querySelector(`[data-testid="conversation-tasks-${group}"]`);
      expect(section).not.toBeNull();
      const link = section!.querySelector<HTMLAnchorElement>("a.coordinator-created-task");
      expect(link).not.toBeNull();
      expect(link!.classList.contains("coordinator-created-task-list")).toBe(true);
      expect(link!.closest(".border-border")).toBeNull();
      expect(link!.closest(".bg-card")).toBeNull();
    }

    const workingLink = container.querySelector<HTMLAnchorElement>('a[href="/PAP/issues/PAP-101"]')!;
    expect(workingLink.textContent).toContain("Refactor billing webhook");
    expect(workingLink.textContent).toContain("PAP-101 · Working");
  });

  it("keeps search results borderless and compact across matched sections", async () => {
    await render(<CoordinatorConversationTasksPanel conversationIssueId="chat-1" />);

    const trigger = container.querySelector<HTMLButtonElement>("[data-toolbar-search-trigger]")!;
    await act(async () => {
      trigger.click();
      await Promise.resolve();
    });

    const input = container.querySelector<HTMLInputElement>('input[aria-label="Search conversation tasks"]')!;
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setInputValue.call(input, "PAP-103");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const resolvedSection = container.querySelector('[data-testid="conversation-tasks-resolved"]');
    expect(resolvedSection).not.toBeNull();
    const link = resolvedSection!.querySelector<HTMLAnchorElement>("a.coordinator-created-task");
    expect(link).not.toBeNull();
    expect(link!.classList.contains("coordinator-created-task-list")).toBe(true);
    expect(link!.closest(".border-border")).toBeNull();
    expect(link!.textContent).toContain("Ship chat search bar");
    expect(link!.textContent).toContain("PAP-103 · Done");
  });

  it("preserves the default card variant of CoordinatorCreatedTaskLink for chat thread cards", async () => {
    await render(<CoordinatorCreatedTaskLink task={mockHandoffs[1]!} />);
    const link = container.querySelector<HTMLAnchorElement>("a.coordinator-created-task");
    expect(link).not.toBeNull();
    expect(link!.classList.contains("coordinator-created-task-list")).toBe(false);
  });

  it("renders the assigned agent indicator on right-sidebar task links", async () => {
    await render(
      <CoordinatorCreatedTaskLink
        task={mockHandoffs[1]!}
        assigneeAgent={mockAgents[0]}
        variant="list"
      />,
    );
    const indicator = container.querySelector<HTMLElement>('[data-slot="task-assignee-indicator"]');
    expect(indicator).not.toBeNull();
    expect(indicator?.getAttribute("title")).toBe("Assigned to Antigravity");
    expect(indicator?.textContent).toContain("Antigravity");
    expect(indicator?.querySelector('[data-slot="agent-avatar"]')).not.toBeNull();
  });

  it("renders project-scoped tasks grouped with assigned agent indicators in CoordinatorProjectTasksPanel", async () => {
    await render(
      <CoordinatorProjectTasksPanel
        companyId="company-1"
        projectId="project-1"
        conversationIssueId="chat-1"
      />,
    );

    await vi.waitFor(() => {
      const taskOne = container.querySelector<HTMLAnchorElement>('a[href="/PAP/issues/PAP-201"]');
      const taskTwo = container.querySelector<HTMLAnchorElement>('a[href="/PAP/issues/PAP-202"]');
      expect(taskOne?.querySelector('[data-slot="task-assignee-indicator"]')?.textContent).toContain("Antigravity");
      expect(taskTwo?.querySelector('[data-slot="task-assignee-indicator"]')?.textContent).toContain("Mayer");
    });
  });
});
