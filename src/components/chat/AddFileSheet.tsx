import { Camera, FileText, Images } from "lucide-react";
import { useRef } from "react";
import { SettingsButton } from "../SettingsRow";
import { Sheet } from "../Sheet";
import ui from "../ui.module.css";

/** Samo za Android aplikaciju: njen birač, za razliku od Chrome-ovog, ne nudi kameru, a neke tekstualne fajlove ne prepoznaje. */
export function AddFileSheet({ onAdd, onClose }: { onAdd: (files: File[]) => void; onClose: () => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  // Prozor ostaje otvoren dok se bira, jer su polja u njemu.
  const picker = {
    type: "file",
    hidden: true,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      onAdd([...(event.target.files ?? [])]);
      onClose();
    },
  } as const;
  return (
    <Sheet title="Dodaj uz pitanje" isDirty={false} onClose={onClose}>
      <input ref={camera} {...picker} accept="image/*" capture="environment" aria-label="Slikaj" />
      <input ref={gallery} {...picker} accept="image/*,video/*" multiple aria-label="Galerija" />
      <input ref={files} {...picker} multiple aria-label="Fajl" />
      <div className={ui.form}>
        <SettingsButton Icon={Camera} title="Slikaj" value="Otvara kameru" onClick={() => camera.current?.click()} />
        <SettingsButton Icon={Images} title="Galerija" value="Slike i video" onClick={() => gallery.current?.click()} />
        <SettingsButton Icon={FileText} title="Fajl" value="PDF ili tekst" onClick={() => files.current?.click()} />
      </div>
    </Sheet>
  );
}
