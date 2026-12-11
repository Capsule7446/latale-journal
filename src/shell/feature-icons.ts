import {
  Armchair,
  BookOpen,
  Bike,
  Footprints,
  Hash,
  HeartHandshake,
  IdCard,
  ClipboardCheck,
  Scissors,
  Sword,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { FeatureId } from "./features.ts";

/** 装扮类别图标按评审记录第三十二节 D5；美容用剪刀。 */
export const FEATURE_ICONS: Record<FeatureId, LucideIcon> = {
  items: BookOpen,
  quests: ClipboardCheck,
  bond: HeartHandshake,
  beauty: Scissors,
  damage: Hash,
  card: IdCard,
  mount: Bike,
  motion: Armchair,
  weaponSkin: Sword,
  footEffect: Footprints,
};
