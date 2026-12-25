import type { Metadata } from "next";
import { ChatView } from "@/components/chat/ChatView";
import { getChats, getMessages } from "@/lib/chats";
import { requireSession } from "@/lib/session";
import { isId } from "@/lib/validation";

export const metadata: Metadata = { title: "Rajka" };

export default async function RajkaPage({ searchParams }: { searchParams: Promise<{ chat?: string | string[] }> }) {
  const user = await requireSession();
  const { chat: id } = await searchParams;
  const [chats, messages] = await Promise.all([getChats(user), isId(id) ? getMessages(user, id) : []]);
  return <ChatView chats={chats} messages={messages} />;
}
