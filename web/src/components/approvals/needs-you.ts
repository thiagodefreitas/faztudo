import { useQueries } from "@tanstack/react-query"
import { api } from "../../api/client"
import { questionsWaiting, type Question } from "../../lib/approval-inbox"
import { qk } from "../../state/keys"
import { useAllMessages, useApprovals, useChannels, useMembers, useOrg, useRuns, useTasks } from "../../state/queries"
import type { Approval, Channel, Member, Message, Project, Run, Task } from "../../types"

export interface NeedsYou {
  approvals: Approval[]
  questions: Question[]
  failed: Run[]
  count: number
}

export function selectNeedsYou(input: {
  approvals: Approval[]
  messages: Message[]
  replies: Map<string, Message[]>
  channels: Channel[]
  projects: Project[]
  members: Member[]
  runs: Run[]
  tasks?: Task[]
}): NeedsYou {
  const approvals = input.approvals.filter((item) => item.state === "pending")
  const questions = questionsWaiting(input.messages, input.replies, input.channels, input.projects, input.members)
  const retried = new Set(input.runs.map((run) => run.retry_of).filter(Boolean))
  const dismissedTasks = new Set((input.tasks ?? []).filter((task) => task.dismissed_at).map((task) => task.id))
  const dismissedRunIds = new Set((input.tasks ?? []).filter((task) => dismissedTasks.has(task.id)).flatMap((task) => task.run_ids))
  const failed = input.runs.filter((run) => run.state === "failed" && !run.dismissed_at && !dismissedRunIds.has(run.id) && !retried.has(run.id))
  return { approvals, questions, failed, count: approvals.length + questions.length + failed.length }
}

export function useNeedsYou(): NeedsYou & { checking: boolean; messages: Message[] } {
  const approvals = useApprovals()
  const channels = useChannels()
  const members = useMembers()
  const org = useOrg()
  const runs = useRuns()
  const tasks = useTasks()
  const channelList = channels.data ?? []
  const messages = useAllMessages(channelList.map((channel) => channel.id))
  const withReplies = messages.filter((message) => message.options?.length && !message.thread_id && (message.reply_count ?? 0) > 0)
  const threads = useQueries({
    queries: withReplies.map((message) => ({ queryKey: qk.thread(message.id), queryFn: () => api.thread(message.id) })),
  })
  const replies = new Map<string, Message[]>()
  for (const thread of threads) if (thread.data) replies.set(thread.data.root.id, thread.data.replies)
  return {
    ...selectNeedsYou({
      approvals: approvals.data ?? [],
      messages,
      replies,
      channels: channelList,
      projects: org.data?.projects ?? [],
      members: members.data ?? [],
      runs: runs.data ?? [],
      tasks: tasks.data ?? [],
    }),
    checking: approvals.isPending || channels.isPending || members.isPending || runs.isPending || tasks.isPending || threads.some((thread) => thread.isPending),
    messages,
  }
}
