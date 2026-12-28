import type { Metadata } from "next";
import { ChatView } from "@/components/chat/ChatView";
import { getAgentTasks } from "@/lib/agent-tasks";
import { getChatGptModels, getChatGptStatus } from "@/lib/chatgpt";
import { getChats, getMemory, getMessages } from "@/lib/chats";
import { describeDay, greet } from "@/lib/day-line";
import { isPlanned } from "@/lib/habit-schedule";
import { getHabits } from "@/lib/habits";
import { getItemsBetween } from "@/lib/items";
import { getJobs } from "@/lib/jobs";
import { timeOf } from "@/lib/reminder";
import { requireSession, type User } from "@/lib/session";
import { getHasChannels, getNow, getRajkaSettings, getToday } from "@/lib/settings";
import { getMainId } from "@/lib/talks";
import { getSearchUsage } from "@/lib/tavily";
import { isId } from "@/lib/validation";

export const metadata: Metadata = { title: "Rajka" };

/** Pozdrav i rečenica o današnjem danu. O obavezama ćuti dok Rajka ne sme da ih vidi. */
async function getWelcome(user: User) {
  const [now, today, { seesPlanner }] = await Promise.all([getNow(), getToday(user), getRajkaSettings(user)]);
  const time = timeOf(now);
  const greeting = `${greet(time)}, ${user.name}`;
  if (!seesPlanner) return { greeting, day: "" };
  const [items, habits] = await Promise.all([getItemsBetween(user, today, today), getHabits(user, today, today)]);
  const day = describeDay(
    {
      open: items.filter(({ kind, status }) => kind === "task" && status === "open"),
      done: items.filter(({ status }) => status === "done").length,
      // Navika sa nedeljnim ciljem ne mora baš danas.
      habits: habits.filter((habit) => habit.schedule !== "weekly_count" && isPlanned(habit, today) && !habit.days.includes(today)).length,
    },
    time,
  );
  return { greeting, day };
}

/** Bez izabranog chata otvara „Sve“, a `?nov` ekran za nov chat. Kad su kanali isključeni, oba otvaraju nov chat. */
export default async function RajkaPage({ searchParams }: { searchParams: Promise<{ chat?: string | string[]; nov?: string | string[] }> }) {
  const user = await requireSession();
  const { chat, nov } = await searchParams;
  const mainId = (await getHasChannels()) ? await getMainId(user) : null;
  const isNew = !chat && (nov !== undefined || mainId === null);
  const id = chat || (isNew ? null : mainId);
  const [welcome, chats, messages, memory, tasks, jobs, chatGpt, { isConnected }, searchUsage, settings] = await Promise.all([
    isNew ? getWelcome(user) : null,
    getChats(user), isId(id) ? getMessages(user, id) : [], isId(id) ? getMemory(user, id) : null, isId(id) ? getAgentTasks(user, id) : [], getJobs(user),
    getChatGptModels(), getChatGptStatus(), getSearchUsage(), getRajkaSettings(user),
  ]);
  return (
    <ChatView
      mainId={mainId}
      welcome={welcome}
      chats={chats}
      messages={messages}
      memory={memory}
      tasks={tasks}
      jobs={jobs}
      chatGpt={{ isConnected, models: chatGpt.list, error: chatGpt.error, canManage: user.isAdmin }}
      searchUsage={searchUsage}
      settings={settings}
    />
  );
}
