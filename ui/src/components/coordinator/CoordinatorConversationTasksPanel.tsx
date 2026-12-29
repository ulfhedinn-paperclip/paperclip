import { useQueryView } from "@/components/QueryView";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import {
  deriveTaskGroup,
  TASK_GROUPS,
  TASK_GROUP_LABELS,
  type Agent,
  type CompactIssue,
  type ConversationTaskHandoff,
  type TaskGroup,
} from "@paperclipai/shared";
import { issuesApi } from "@/api/issues";
import { useOptionalCompany } from "@/context/CompanyContext";
import { useCoordinatorWorkspaceEnabled } from "@/hooks/useCoordinatorWorkspaceEnabled";
import { companyAgentsQuery } from "@/lib/company-agents-query";
import { queryKeys } from "@/lib/queryKeys";
import { ChatUpdateLevelMenu } from "./ChatUpdateLevelMenu";
import { useCoordinatorChatTaskHandoffs } from "./CoordinatorChatTaskHandoffs";
import { CoordinatorCreatedTaskLink } from "./CoordinatorTaskCommitment";
import { ToolbarSearch } from "@/components/ToolbarSearch";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

const COLLAPSED_GROUPS: ReadonlySet<TaskGroup> = new Set(["not_started", "resolved"]);
const PROJECT_TASKS_LIMIT = 200;
const EMPTY_PROJECT_TASKS: CompactIssue[] = [];

type SidebarTaskItem = Pick<
  ConversationTaskHandoff,
  "id" | "issueId" | "identifier" | "title" | "status" | "group" | "groupReason" | "assigneeAgentId"
> & {
  displayStatus?: CompactIssue["displayStatus"];
  externalConversationState?: CompactIssue["externalConversationState"];
  blockerAttention?: CompactIssue["blockerAttention"];
};

function TaskGroupSection({
  group,
  tasks,
  searching,
  agentById,
  defaultOpen,
}: {
  group: TaskGroup;
  tasks: SidebarTaskItem[];
  searching: boolean;
  agentById: ReadonlyMap<string, Agent>;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen ?? !COLLAPSED_GROUPS.has(group));
  return <Collapsible open={open || searching} onOpenChange={setOpen} data-testid={`conversation-tasks-${group}`}>
    <CollapsibleTrigger className="group flex w-full items-center gap-1.5 rounded-md py-1 text-left text-sm font-medium hover:text-foreground">
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-90 motion-reduce:transition-none" aria-hidden />
      {TASK_GROUP_LABELS[group]}<span className="font-normal text-muted-foreground">{tasks.length}</span>
    </CollapsibleTrigger>
    <CollapsibleContent className="space-y-0.5 pt-0.5">
      {tasks.map(task => (
        <CoordinatorCreatedTaskLink
          key={task.id}
          task={task}
          assigneeAgent={task.assigneeAgentId ? agentById.get(task.assigneeAgentId) ?? null : null}
          variant="list"
        />
      ))}
    </CollapsibleContent>
  </Collapsible>;
}

function useCompanyAgentMap(companyId: string | null | undefined, enabled: boolean): ReadonlyMap<string, Agent> {
  const agentsQuery = useQuery({
    ...companyAgentsQuery(companyId ?? "__none__"),
    enabled: Boolean(companyId) && enabled,
  });
  return useMemo(
    () => new Map((agentsQuery.data ?? []).map((agent) => [agent.id, agent])),
    [agentsQuery.data],
  );
}

/** The task list is source-conversation scoped, independent of reassignment. */
export function CoordinatorConversationTasksPanel({
  conversationIssueId,
  companyId: providedCompanyId,
}: {
  conversationIssueId: string;
  companyId?: string;
}) {
  const company = useOptionalCompany();
  const companyId = providedCompanyId ?? company?.selectedCompanyId ?? null;
  const tasks = useCoordinatorChatTaskHandoffs(conversationIssueId);
  const tasksView = useQueryView(tasks);
  const waiting = ["loading", "reconnecting"].includes(tasksView.kind);
  const hasAssignedAgents = useMemo(
    () => tasks.handoffs.some((task) => Boolean(task.assigneeAgentId)),
    [tasks.handoffs],
  );
  const agentById = useCompanyAgentMap(companyId, hasAssignedAgents);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLocaleLowerCase();
  const groups = useMemo(() => {
    const visible = tasks.handoffs
      .filter(task => !needle || `${task.identifier ?? ""} ${task.title}`.toLocaleLowerCase().includes(needle))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return TASK_GROUPS.map(group => ({ group, tasks: visible.filter(task => (task.group ?? "working") === group) })).filter(entry => entry.tasks.length);
  }, [tasks.handoffs, needle]);
  return <section className="space-y-3" aria-label="Tasks from this conversation">
    <div className="flex items-center justify-end gap-2">
      <ToolbarSearch expandable query={query} onQueryChange={setQuery} label="Search conversation tasks" placeholder="Search tasks or IDs…" />
      <ChatUpdateLevelMenu conversationIssueId={conversationIssueId} />
    </div>
    {waiting && <p role="status" className="text-sm text-muted-foreground">Loading tasks…</p>}
    {(tasksView.kind === "error") && <div role="alert" className="space-y-2"><p className="text-sm">Tasks couldn’t load.</p><Button variant="outline" onClick={() => void tasks.refetch()}>Retry</Button></div>}
    {groups.map(entry => <TaskGroupSection key={entry.group} {...entry} searching={!!needle} agentById={agentById} />)}
    {!waiting && !(tasksView.kind === "error") && !groups.length && <p className="py-4 text-sm text-muted-foreground">{needle ? "No loaded tasks match this search." : "Tasks created from this conversation will appear here."}</p>}
    {tasks.hasNextPage && <Button variant="outline" disabled={tasks.isFetchingNextPage} onClick={() => void tasks.fetchNextPage()}>{tasks.isFetchingNextPage ? "Loading…" : "Load more tasks"}</Button>}
  </section>;
}

function projectTaskToSidebarItem(task: CompactIssue, viewerUserId: string | null): SidebarTaskItem {
  const status = task.displayStatus ?? task.status;
  const derived = deriveTaskGroup({
    status,
    request: null,
    run: task.executionRunId ? "running" : task.checkoutRunId ? "queued" : null,
    stopped: false,
    retrying: false,
    nextCheckAt: null,
    agentReview: false,
    openBlockers: [],
    assignee: task.assigneeAgentId
      ? "agent"
      : task.assigneeUserId
        ? (viewerUserId && task.assigneeUserId === viewerUserId ? "viewer" : "other_person")
        : null,
    everRan: Boolean(
      task.startedAt
      || task.executionRunId
      || task.checkoutRunId
      || status === "in_progress"
      || status === "in_review"
      || status === "done",
    ),
  });
  return {
    id: task.id,
    issueId: task.id,
    identifier: task.identifier ?? null,
    title: task.title,
    status: task.status,
    displayStatus: task.displayStatus,
    externalConversationState: task.externalConversationState,
    blockerAttention: task.blockerAttention,
    assigneeAgentId: task.assigneeAgentId,
    group: derived.group,
    groupReason: derived.reason,
  };
}

/** Project-scoped task list matching the native CoordinatorConversationTasksPanel structure. */
export function CoordinatorProjectTasksPanel({
  companyId,
  projectId,
  conversationIssueId,
}: {
  companyId: string;
  projectId: string;
  conversationIssueId?: string | null;
}) {
  const { userId } = useCoordinatorWorkspaceEnabled();
  const tasksQuery = useQuery({
    queryKey: [...queryKeys.issues.listByProject(companyId, projectId), "project-chat-panel", "index"] as const,
    queryFn: ({ signal }) =>
      issuesApi.listCompact(
        companyId,
        {
          projectId,
          projection: "index",
          sortField: "updated",
          sortDir: "desc",
          limit: PROJECT_TASKS_LIMIT,
        },
        { signal },
      ),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const tasksView = useQueryView(tasksQuery);
  const waiting = ["loading", "reconnecting"].includes(tasksView.kind);
  const rawTasks = tasksQuery.data ?? EMPTY_PROJECT_TASKS;
  const hasAssignedAgents = useMemo(
    () => rawTasks.some((task) => Boolean(task.assigneeAgentId)),
    [rawTasks],
  );
  const agentById = useCompanyAgentMap(companyId, hasAssignedAgents);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLocaleLowerCase();
  const groups = useMemo(() => {
    const visible = rawTasks
      .filter((task) => !needle || `${task.identifier ?? ""} ${task.title}`.toLocaleLowerCase().includes(needle))
      .map((task) => projectTaskToSidebarItem(task, userId));
    return TASK_GROUPS
      .map((group) => ({ group, tasks: visible.filter((task) => (task.group ?? "working") === group) }))
      .filter((entry) => entry.tasks.length > 0);
  }, [rawTasks, needle, userId]);
  const hasActiveGroups = groups.some((entry) => !COLLAPSED_GROUPS.has(entry.group));

  return (
    <section className="space-y-3" aria-label="Project tasks">
      <div className="flex items-center justify-end gap-2">
        <ToolbarSearch
          expandable
          query={query}
          onQueryChange={setQuery}
          label="Search project tasks"
          placeholder="Search tasks or IDs…"
        />
        {conversationIssueId ? <ChatUpdateLevelMenu conversationIssueId={conversationIssueId} /> : null}
      </div>
      {waiting && <p role="status" className="text-sm text-muted-foreground">Loading tasks…</p>}
      {tasksView.kind === "error" && (
        <div role="alert" className="space-y-2">
          <p className="text-sm">Tasks couldn’t load.</p>
          <Button variant="outline" onClick={() => void tasksQuery.refetch()}>Retry</Button>
        </div>
      )}
      {groups.map((entry) => (
        <TaskGroupSection
          key={entry.group}
          {...entry}
          searching={!!needle}
          agentById={agentById}
          defaultOpen={entry.group === "not_started" && !hasActiveGroups ? true : undefined}
        />
      ))}
      {!waiting && tasksView.kind !== "error" && !groups.length && (
        <p className="py-4 text-sm text-muted-foreground">
          {needle ? "No project tasks match this search." : "Tasks in this project will appear here."}
        </p>
      )}
    </section>
  );
}
