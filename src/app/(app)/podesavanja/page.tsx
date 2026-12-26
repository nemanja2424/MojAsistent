import { LogOut, Moon, Tag, Users, Volume2 } from "lucide-react";
import type { Metadata } from "next";
import { logout } from "@/app/prijava/actions";
import { Accounts } from "@/components/Accounts";
import { ChatGptLink } from "@/components/ChatGptLink";
import { PageHeader } from "@/components/PageHeader";
import { SearchUsage } from "@/components/SearchUsage";
import { Collapsed } from "@/components/Section";
import settings from "@/components/settings.module.css";
import { AddArea, ArchivedAreaRow, AreaRow, DayEndForm } from "@/components/SettingsForms";
import { RajkaIcon } from "@/components/RajkaIcon";
import { SettingsSection } from "@/components/SettingsSection";
import styles from "@/components/ui.module.css";
import { VoiceUsage } from "@/components/VoiceUsage";
import { getChatGptStatus } from "@/lib/chatgpt";
import { formatCount } from "@/lib/format";
import { canManageVoice, getVoiceUsage } from "@/lib/google-voice";
import { requireSession } from "@/lib/session";
import { getAreas } from "@/lib/settings";
import { getSearchUsage } from "@/lib/tavily";
import { getAccounts } from "@/lib/users";

export const metadata: Metadata = { title: "Podešavanja" };

export default async function SettingsPage() {
  const user = await requireSession();
  const [areas, accounts, voiceUsage, chatGpt, searchUsage] = await Promise.all([
    getAreas(user), user.isAdmin ? getAccounts() : [], getVoiceUsage(), getChatGptStatus(), getSearchUsage(),
  ]);
  const active = areas.filter((area) => !area.archived);
  const archived = areas.filter((area) => area.archived);

  return (
    <>
      <PageHeader title="Podešavanja" subtitle={`Prijavljen nalog: ${user.name}`} />
      <div className={settings.group}>
        <div className={settings.row}>
          <Moon size={22} aria-hidden="true" />
          <div className={settings.text}>
            <h2 id="day-end-title">Kraj dana</h2>
            <p id="day-end-text">Do tada traje prethodni dan</p>
          </div>
          <DayEndForm />
        </div>
        <SettingsSection Icon={Tag} title="Oblasti" value={active.map((area) => area.name).join(", ") || "Nema nijedne"}>
          <p>Nova stavka u privatnoj oblasti je privatna, dok ne izabereš drugačije.</p>
          {active.length > 0 && (
            <ul className={styles.list}>
              {active.map((area) => (
                <AreaRow key={area.id} area={area} />
              ))}
            </ul>
          )}
          <AddArea />
          {archived.length > 0 && (
            <Collapsed title={`Arhivirane oblasti (${archived.length})`}>
              {archived.map((area) => (
                <ArchivedAreaRow key={area.id} area={area} />
              ))}
            </Collapsed>
          )}
        </SettingsSection>
        <SettingsSection Icon={RajkaIcon} title="Rajka" value={chatGpt.isConnected ? "ChatGPT je povezan" : "ChatGPT nije povezan"}>
          <p>{chatGpt.isConnected ? "ChatGPT modeli su u izboru modela u chatu." : "Uz ChatGPT pretplatu dobijaš još modela u chatu."}</p>
          {user.isAdmin ? <ChatGptLink isConnected={chatGpt.isConnected} /> : <p>Vezom upravlja vlasnik aplikacije.</p>}
          {searchUsage && <SearchUsage {...searchUsage} />}
        </SettingsSection>
        {voiceUsage && (
          <SettingsSection
            Icon={Volume2}
            title="Glas za čitanje"
            value={`Potrošeno ${formatCount(voiceUsage.used)} od ${formatCount(voiceUsage.limit)} znakova`}
          >
            <VoiceUsage {...voiceUsage} canManage={canManageVoice(user)} />
          </SettingsSection>
        )}
        {user.isAdmin && (
          <SettingsSection Icon={Users} title="Nalozi" value={accounts.map((account) => account.name).join(", ")}>
            <p>Drugi nalog vidi samo ono što nije označeno kao privatno.</p>
            <Accounts accounts={accounts} />
          </SettingsSection>
        )}
      </div>
      <form action={logout} className={settings.logout}>
        <button type="submit" className={`button secondary ${settings.wide} ${styles.danger}`}>
          <LogOut size={20} aria-hidden="true" />
          Odjavi se
        </button>
      </form>
    </>
  );
}
