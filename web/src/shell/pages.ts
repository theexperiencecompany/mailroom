import { ChartSpline, Globe, type LucideIcon, Mail, Plug, Tag, Undo2 } from "lucide-react";

export interface PageLink {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Pressed after G to go there. */
  key: string;
}

export const PAGES: PageLink[] = [
  { path: "/", label: "Overview", icon: ChartSpline, key: "o" },
  { path: "/emails", label: "Emails", icon: Mail, key: "e" },
  { path: "/types", label: "Types", icon: Tag, key: "t" },
  { path: "/bounces", label: "Bounces", icon: Undo2, key: "b" },
  { path: "/domains", label: "Domains", icon: Globe, key: "d" },
  { path: "/providers", label: "Providers", icon: Plug, key: "p" },
];
