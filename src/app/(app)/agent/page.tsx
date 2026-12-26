import type { Metadata } from "next";
import { ChatView } from "@/components/chat/ChatView";
import { getAgentTasks } from "@/lib/agent-tasks";
import { getChatGptModels, getChatGptStatus } from "@/lib/chatgpt";
import { getChats, getMemory, getMessages } from "@/lib/chats";
import { requireSession } from "@/lib/session";
import { getRajkaSettings } from "@/lib/settings";
import { getSearchUsage } from "@/lib/tavily";
import { isId } from "@/lib/validation";

export const metadata: Metadata = { title: "Rajka" };

export default async function RajkaPage({ searchParams }: { searchParams: Promise<{ chat?: string | string[] }> }) {
  const user = await requireSession();
  const { chat: id } = await searchParams;
  const [chats, messages, memory, tasks, chatGpt, { isConnected }, searchUsage, settings] = await Promise.all([
    getChats(user), isId(id) ? getMessages(user, id) : [], isId(id) ? getMemory(user, id) : null, isId(id) ? getAgentTasks(user, id) : [],
    getChatGptModels(), getChatGptStatus(), getSearchUsage(), getRajkaSettings(user),
  ]);
  return (
    <ChatView
      chats={chats}
      messages={messages}
      memory={memory}
      tasks={tasks}
      chatGpt={{ isConnected, models: chatGpt.list, error: chatGpt.error, canManage: user.isAdmin }}
      searchUsage={searchUsage}
      settings={settings}
    />
  );
}
