import {
  BarChart3,
  CalendarDays,
  LayoutDashboard,
  Radio,
  Shield,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";

export interface AdminNavSection {
  key:
    | "dashboard"
    | "tournament"
    | "teams"
    | "matches"
    | "live-control"
    | "ai-assistant"
    | "statistics"
    | "administration";
  label: string;
  href: string;
}

export const ADMIN_NAV_ITEMS: Array<
  AdminNavSection & {
    icon: typeof LayoutDashboard;
    matchesPath: (pathname: string) => boolean;
  }
> = [
  {
    key: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    matchesPath: (p) => p === "/" || p.startsWith("/dashboard"),
  },
  {
    key: "tournament",
    label: "Tournament",
    href: "/tournaments/manage",
    icon: Trophy,
    matchesPath: (p) => p.startsWith("/tournaments"),
  },
  {
    key: "teams",
    label: "Teams & Players",
    href: "/teams",
    icon: Users,
    matchesPath: (p) => p.startsWith("/teams"),
  },
  {
    key: "matches",
    label: "Matches",
    href: "/matches",
    icon: CalendarDays,
    matchesPath: (p) => p.startsWith("/matches"),
  },
  {
    key: "live-control",
    label: "Live Control",
    href: "/scorer",
    icon: Radio,
    matchesPath: (p) => p.startsWith("/scorer"),
  },
  {
    key: "ai-assistant",
    label: "AI Assistant",
    href: "/ai",
    icon: Sparkles,
    matchesPath: (p) => p.startsWith("/ai"),
  },
  {
    key: "statistics",
    label: "Statistics",
    href: "/statistics",
    icon: BarChart3,
    matchesPath: (p) => p.startsWith("/statistics"),
  },
  {
    key: "administration",
    label: "Administration",
    href: "/admin",
    icon: Shield,
    matchesPath: (p) => p.startsWith("/admin"),
  },
];
