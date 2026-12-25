import type { Metadata } from "next";
import { ChatView } from "@/components/chat/ChatView";
import { getChats, getMemory, getMessages } from "@/lib/chats";
import { requireSession } from "@/lib/session";
import { isId } from "@/lib/validation";

export const metadata: Metadata = { title: "Rajka" };

export default async function RajkaPage({ searchParams }: { searchParams: Promise<{ chat?: string | string[] }> }) {
  const user = await requireSession();
  const { chat: id } = await searchParams;
  const [chats, messages, memory] = await Promise.all([
    getChats(user), isId(id) ? getMessages(user, id) : [], isId(id) ? getMemory(user, id) : null,
  ]);
  return <ChatView chats={chats} messages={messages} memory={memory} />;
}
