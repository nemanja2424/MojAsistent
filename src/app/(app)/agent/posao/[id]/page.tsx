import type { Metadata } from "next";
import { JobView } from "@/components/chat/JobView";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { getJob } from "@/lib/jobs";
import { requireSession } from "@/lib/session";
import { isId } from "@/lib/validation";

export const metadata: Metadata = { title: "Posao" };

/** Jedan posao u pozadini, iz kanala ili iz „Sve“. */
export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSession();
  const { id } = await params;
  const job = isId(id) ? await getJob(user, id) : null;
  if (!job) {
    return (
      <>
        <PageHeader title="Posao" back={{ href: "/agent", label: "Rajka" }} />
        <EmptyState title="Ovaj posao nije dostupan" text="Obrisan je, ili je u privatnom kanalu." />
      </>
    );
  }
  return (
    <>
      <PageHeader title={job.title} back={{ href: `/agent?chat=${job.chatId}`, label: job.chatName }} />
      <JobView job={job} />
    </>
  );
}
