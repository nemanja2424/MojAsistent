import { Globe, Link2, Volume2 } from "lucide-react";
import type { Metadata } from "next";
import { AsiDocs } from "@/components/AsiDocs";
import { ChannelsSwitch } from "@/components/ChannelsSwitch";
import { PageHeader } from "@/components/PageHeader";
import { RajkaSettings } from "@/components/RajkaSettings";
import { SearchUsage } from "@/components/SearchUsage";
import settings from "@/components/settings.module.css";
import { SettingsGroup, SettingsLink } from "@/components/SettingsRow";
import { SettingsSection } from "@/components/SettingsSection";
import { VoiceUsage } from "@/components/VoiceUsage";
import { getDocsName } from "@/lib/asi-docs";
import { getChatGptModels, getChatGptStatus } from "@/lib/chatgpt";
import { formatCount } from "@/lib/format";
import { canManageVoice, getVoiceUsage } from "@/lib/google-voice";
import { getMemories } from "@/lib/memory";
import { requireSession } from "@/lib/session";
import { getHasChannels, getRajkaSettings } from "@/lib/settings";
import { getSearchUsage } from "@/lib/tavily";
import { isId } from "@/lib/validation";

export const metadata: Metadata = { title: "Podešavanja Rajke" };

export default async function RajkaSettingsPage({ searchParams }: { searchParams: Promise<{ chat?: string | string[] }> }) {
  const user = await requireSession();
  const [{ chat }, saved, chatGpt, { isConnected }, searchUsage, voiceUsage, memories, hasChannels, docsName] = await Promise.all([
    searchParams, getRajkaSettings(user), getChatGptModels(), getChatGptStatus(), getSearchUsage(), getVoiceUsage(), getMemories(user), getHasChannels(), getDocsName(user),
  ]);
  // Iz liste chatova se vraća na isti chat, a odavde na podešavanja.
  const back =
    chat === undefined ? { href: "/podesavanja", label: "Podešavanja" } : { href: isId(chat) ? `/agent?chat=${chat}` : "/agent", label: "Nazad na chat" };
  const connection = isConnected ? "Povezan" : "Nije povezan";
  return (
    <>
      <PageHeader title="Rajka" subtitle="Izbori se čuvaju odmah i važe na svim tvojim uređajima" back={back} />
      <RajkaSettings saved={saved} memories={memories} chatGpt={{ isConnected, models: chatGpt.list, error: chatGpt.error, canManage: user.isAdmin }} searchUsage={searchUsage} />
      <AsiDocs name={docsName} />
      {user.isAdmin && <ChannelsSwitch saved={hasChannels} />}
      <SettingsGroup id="links-title" title="Glas, veze i potrošnja" note="Zajedno za sve naloge.">
        {voiceUsage && (
          <SettingsSection
            id="glas"
            Icon={Volume2}
            title="Glas za čitanje"
            level={3}
            value={`Potrošeno ${formatCount(voiceUsage.used)} od ${formatCount(voiceUsage.limit)} znakova`}
          >
            <VoiceUsage {...voiceUsage} canManage={canManageVoice(user)} />
          </SettingsSection>
        )}
        {searchUsage && (
          <SettingsSection
            id="internet"
            Icon={Globe}
            title="Internet"
            level={3}
            value={`Potrošeno ${formatCount(searchUsage.month)} od ${formatCount(searchUsage.monthLimit)} kredita`}
          >
            <SearchUsage {...searchUsage} />
          </SettingsSection>
        )}
        {user.isAdmin ? (
          <SettingsLink href="/podesavanja/chatgpt" Icon={Link2} title="ChatGPT" value={connection} />
        ) : (
          <div className={settings.row}>
            <Link2 size={22} aria-hidden="true" />
            <div className={settings.text}>
              <strong>ChatGPT</strong>
              <span>{connection}. Vezom upravlja vlasnik aplikacije.</span>
            </div>
          </div>
        )}
      </SettingsGroup>
    </>
  );
}
