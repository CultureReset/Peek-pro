import {
  BadgeCheck,
  BarChart3,
  Bot,
  Boxes,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  Code2,
  Contact,
  CreditCard,
  FileSignature,
  Grid3x3,
  Handshake,
  LayoutDashboard,
  ListOrdered,
  Megaphone,
  MessagesSquare,
  Package,
  ScanLine,
  Settings,
  Share2,
  Ticket,
  TrendingUp,
  Users,
  type LucideIcon,
} from 'lucide-react';

/**
 * The module registry names its icon as a string so `@peek/core` stays free of
 * a UI dependency. This is the single place that string is resolved, which also
 * keeps the icon bundle explicit rather than pulling in all of lucide.
 */
const ICONS: Record<string, LucideIcon> = {
  LayoutDashboard,
  Ticket,
  CalendarDays,
  ClipboardCheck,
  ScanLine,
  Package,
  Users,
  Boxes,
  CalendarClock,
  TrendingUp,
  Contact,
  FileSignature,
  CreditCard,
  Megaphone,
  ListOrdered,
  Handshake,
  BadgeCheck,
  MessagesSquare,
  Share2,
  Grid3x3,
  Bot,
  Code2,
  BarChart3,
  Settings,
};

export function ModuleIcon({
  name,
  className,
  strokeWidth = 1.8,
}: {
  name: string;
  className?: string;
  strokeWidth?: number;
}) {
  const Icon = ICONS[name] ?? LayoutDashboard;
  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
}
