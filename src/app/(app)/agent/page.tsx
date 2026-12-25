import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";

export const metadata: Metadata = { title: "AI agent" };

export default function AgentPage() {
  return <PageHeader title="AI agent" />;
}
