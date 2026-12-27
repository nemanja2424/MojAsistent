import {
  Baby, BookOpen, Briefcase, Car, Code, Dumbbell, GraduationCap, Hash, HeartPulse, House, Lightbulb, Music, Plane, ShoppingCart, Utensils, Wallet, type LucideIcon,
} from "lucide-react";
import { readIcon, type ChannelIconName } from "@/lib/talk-text";

export const ICONS: Record<ChannelIconName, { Icon: LucideIcon; label: string }> = {
  hash: { Icon: Hash, label: "Bilo šta" },
  home: { Icon: House, label: "Kuća" },
  work: { Icon: Briefcase, label: "Posao" },
  study: { Icon: GraduationCap, label: "Učenje" },
  health: { Icon: HeartPulse, label: "Zdravlje" },
  sport: { Icon: Dumbbell, label: "Trening" },
  money: { Icon: Wallet, label: "Novac" },
  shopping: { Icon: ShoppingCart, label: "Kupovina" },
  car: { Icon: Car, label: "Auto" },
  travel: { Icon: Plane, label: "Putovanje" },
  food: { Icon: Utensils, label: "Hrana" },
  family: { Icon: Baby, label: "Porodica" },
  ideas: { Icon: Lightbulb, label: "Ideje" },
  code: { Icon: Code, label: "Programiranje" },
  music: { Icon: Music, label: "Muzika" },
  book: { Icon: BookOpen, label: "Knjige" },
};

export function ChannelIcon({ icon, size = 20 }: { icon: string; size?: number }) {
  const { Icon } = ICONS[readIcon(icon)];
  return <Icon size={size} aria-hidden="true" />;
}
