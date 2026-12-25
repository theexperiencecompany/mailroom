import {
  ChartSpline,
  Globe,
  type LucideIcon,
  Mail,
  Megaphone,
  Plug,
  Tag,
  Undo2,
} from "lucide-react";
import type { Workspace } from "../../../shared/api.ts";

export interface PageLink {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Pressed after G to go there. */
  key: string;
}

const PAGES: PageLink[] = [
  { path: "/", label: "Overview", icon: ChartSpline, key: "o" },
  { path: "/emails", label: "Emails", icon: Mail, key: "e" },
  { path: "/broadcasts", label: "Broadcasts", icon: Megaphone, key: "r" },
  { path: "/types", label: "Types", icon: Tag, key: "t" },
  { path: "/bounces", label: "Bounces", icon: Undo2, key: "b" },
  { path: "/domains", label: "Domains", icon: Globe, key: "d" },
  { path: "/providers", label: "Providers", icon: Plug, key: "p" },
];

/** The pages this Mailroom has. Broadcasts need a service that sends them. */
export const pagesOf = (workspace: Workspace | undefined): PageLink[] =>
  PAGES.filter(({ path }) => path !== "/broadcasts" || workspace?.broadcasts);
