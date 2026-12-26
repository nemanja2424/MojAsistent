"use client";

import { useOptimistic, useState } from "react";
import { setChatChoice } from "@/actions/chats";
import { findEffort, findModel, MODELS, type ChatModel, type ModelChoice } from "@/lib/chat-models";
import { readOptions, startOptions, type ChatOptions, type RajkaSettings } from "@/lib/rajka-settings";
import type { Chat } from "@/lib/types";
import { useAction } from "../AppProvider";

type Choice = ModelChoice & ChatOptions;

/**
 * Model, razmišljanje, internet i prikazi u ovom chatu, isti na svim uređajima. Nov chat počinje od podešavanja naloga,
 * a ono što se u njemu promeni server upisuje u chat sa prvim pitanjem.
 */
export function useChatChoice(chat: Chat | null, settings: RajkaSettings, chatGptModels: ChatModel[]) {
  const { run } = useAction();
  const [draft, setDraft] = useState<Partial<Choice>>({});
  // Izbor za nov chat ne prelazi u sledeći.
  if (chat && Object.keys(draft).length > 0) setDraft({});

  const start: Choice = { model: settings.model, effort: settings.effort, think: settings.think, ...startOptions(settings) };
  // Stari chatovi još nemaju svoj izbor.
  const saved: Choice = chat
    ? { ...start, ...(chat.model && { model: chat.model, effort: chat.effort, think: chat.think }), ...readOptions(chat.options) }
    : { ...start, ...draft };
  const [pending, setPending] = useOptimistic<{ chatId: string; choice: Choice } | null>(null);
  const current = pending && pending.chatId === chat?.id ? pending.choice : saved;
  const model = findModel(current.model, [...MODELS, ...chatGptModels]);
  const effort = findEffort(model, current.effort);

  const choose = (change: Partial<Choice>) => {
    if (!chat) return setDraft({ ...draft, ...change });
    const choice = { ...current, model: model.id, effort, ...change };
    run(() => setChatChoice(chat.id, choice), { optimistic: () => setPending({ chatId: chat.id, choice }) });
  };

  return {
    ...current,
    model,
    effort,
    choose,
    chooseModel: (next: ChatModel) => {
      // Nivoi se razlikuju po modelu, pa drugi model kreće od svog početnog.
      if (next.id !== model.id) choose({ model: next.id, effort: findEffort(next, null) });
    },
  };
}
