"use client";

import { SunMoon } from "lucide-react";
import { useOptimistic } from "react";
import { setTheme } from "@/actions/theme";
import { THEMES, type Theme } from "@/lib/theme";
import { useAction, useApp } from "./AppProvider";
import { showTheme } from "./nativeApp";
import { SettingsSelect } from "./SettingsRow";

export function ThemeRow({ saved }: { saved: Theme }) {
  const { showToast } = useApp();
  const { run } = useAction();
  const [theme, setShown] = useOptimistic(saved);
  return (
    <SettingsSelect
      id="tema"
      Icon={SunMoon}
      title="Tema"
      value="Samo na ovom uređaju"
      options={[...THEMES]}
      selected={theme}
      onChange={(next) =>
        run(() => setTheme(next), {
          optimistic: () => {
            setShown(next);
            showTheme(next);
          },
          onError: (message) => {
            showTheme(saved);
            showToast({ message });
          },
        })
      }
    />
  );
}
