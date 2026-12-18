import {
  Activity,
  BadgeIndianRupee,
  CalendarClock,
  FileText,
  Filter,
  GitBranch,
  LayoutDashboard,
  Settings,
  TrendingUp,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "@/types/database";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** When set, only these roles see the item. */
  roles?: readonly UserRole[];
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/leads", label: "All Leads", icon: Users },
  { href: "/priority", label: "Priority Leads", icon: Filter },
  { href: "/follow-ups", label: "Follow-ups", icon: CalendarClock },
  { href: "/pipeline", label: "Pipeline", icon: GitBranch },
  { href: "/quotations", label: "Quotations", icon: FileText },
  { href: "/payments", label: "Payments", icon: BadgeIndianRupee },
  { href: "/import", label: "CSV Import & Export", icon: Upload, roles: ["ADMIN"] },
  { href: "/team", label: "Team performance", icon: TrendingUp, roles: ["ADMIN"] },
  { href: "/activity", label: "Activity", icon: Activity },
  { href: "/settings", label: "Settings", icon: Settings, roles: ["ADMIN"] },
] as const;

export function navItemsForRole(role: UserRole): NavItem[] {
  return NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role));
}

export const APP_NAME = "TechDaAdda CRM";
export const DEFAULT_AUTHED_PATH = "/overview";
export const LOGIN_PATH = "/login";

/** Paths reachable without a session. Everything else requires auth. */
export const PUBLIC_PATHS = ["/login", "/auth"] as const;

export const PAGE_SIZES = [25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;
