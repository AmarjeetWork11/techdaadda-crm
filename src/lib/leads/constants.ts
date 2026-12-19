import {
  Activity,
  BadgeIndianRupee,
  CalendarClock,
  ClipboardList,
  FileText,
  Filter,
  GitBranch,
  LayoutDashboard,
  Search,
  Wrench,
  Phone,
  PhoneCall,
  Radio,
  Settings,
  Trash2,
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

/** Soft-deleted leads are kept this many days before hard purge. */
export const DELETED_LEAD_RETENTION_DAYS = 15;

/**
 * Admin gets the full ops console. Sales gets a focused daily agenda:
 * Today → Follow-ups → Priority → My Leads → Quotes → Activity.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/today", label: "Today's Work", icon: Phone },
  { href: "/follow-ups", label: "Follow-ups", icon: CalendarClock },
  { href: "/priority", label: "Priority", icon: Filter },
  { href: "/research", label: "Research queue", icon: Search },
  { href: "/maintenance-today", label: "Maintenance today", icon: PhoneCall },
  { href: "/maintenance-follow-ups", label: "Maintenance follow-ups", icon: CalendarClock },
  { href: "/maintenance-leads", label: "Maintenance leads", icon: ClipboardList },
  { href: "/pipeline", label: "Warm Pipeline", icon: GitBranch },
  { href: "/maintenance", label: "Maintenance", icon: Wrench },
  { href: "/leads", label: "My Leads", icon: Users },
  { href: "/quotations", label: "Quotations", icon: FileText },
  { href: "/import", label: "CSV Import", icon: Upload },
  { href: "/activity", label: "Activity", icon: Activity },
  // Admin-only
  { href: "/overview", label: "Overview", icon: LayoutDashboard, roles: ["ADMIN"] },
  { href: "/live-desk", label: "Live desk", icon: Radio, roles: ["ADMIN"] },
  { href: "/payments", label: "Payments", icon: BadgeIndianRupee, roles: ["ADMIN"] },
  { href: "/team", label: "Team & niches", icon: TrendingUp, roles: ["ADMIN"] },
  { href: "/reports", label: "Daily reports", icon: FileText, roles: ["ADMIN"] },
  { href: "/deleted-leads", label: "Deleted leads", icon: Trash2, roles: ["ADMIN"] },
  { href: "/settings", label: "Settings", icon: Settings, roles: ["ADMIN"] },
] as const;

export function navItemsForRole(role: UserRole): NavItem[] {
  return NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role));
}

export function homePathForRole(role: UserRole): string {
  return role === "ADMIN" ? "/overview" : "/today";
}

export const APP_NAME = "TechDaAdda CRM";
/** Fallback home; prefer `homePathForRole` when membership is known. */
export const DEFAULT_AUTHED_PATH = "/today";
export const LOGIN_PATH = "/login";

/** Paths reachable without a session. Everything else requires auth. */
export const PUBLIC_PATHS = ["/login", "/auth"] as const;

export const PAGE_SIZES = [25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;
