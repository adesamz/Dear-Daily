import type { Permission } from "@/lib/auth";

export type NavItem = { href: string; label: string; icon: string; perm: Permission };
export const ADMIN_NAV: { group: string; items: NavItem[] }[] = [
  { group: "Overview", items: [{ href: "/admin", label: "Dashboard", icon: "LayoutDashboard", perm: "dashboard.view" }] },
  {
    group: "Sell",
    items: [
      { href: "/admin/orders", label: "Orders", icon: "ShoppingBag", perm: "orders.read" },
      { href: "/admin/customers", label: "Customers", icon: "Users", perm: "customers.read" },
      { href: "/admin/subscriptions", label: "Subscriptions", icon: "Repeat", perm: "subscriptions.manage" },
      { href: "/admin/delivery", label: "Delivery", icon: "Truck", perm: "delivery.manage" },
    ],
  },
  {
    group: "Catalogue",
    items: [
      { href: "/admin/products", label: "Products", icon: "Package", perm: "products.read" },
      { href: "/admin/categories", label: "Categories", icon: "FolderTree", perm: "categories.write" },
      { href: "/admin/collections", label: "Collections", icon: "Layers", perm: "categories.write" },
      { href: "/admin/inventory", label: "Inventory", icon: "Boxes", perm: "inventory.read" },
      { href: "/admin/media", label: "Media", icon: "Image", perm: "media.write" },
    ],
  },
  {
    group: "Money",
    items: [
      { href: "/admin/payments", label: "Payments", icon: "CreditCard", perm: "payments.read" },
      { href: "/admin/payments/reconciliation", label: "Reconciliation", icon: "Scale", perm: "payments.read" },
      { href: "/admin/payments/araf", label: "ARAF", icon: "Landmark", perm: "araf.read" },
      { href: "/admin/reports", label: "Reports", icon: "BarChart3", perm: "reports.view" },
    ],
  },
  {
    group: "Grow",
    items: [
      { href: "/admin/marketing", label: "Marketing", icon: "Megaphone", perm: "marketing.manage" },
      { href: "/admin/website", label: "Website", icon: "PanelsTopLeft", perm: "content.write" },
    ],
  },
  {
    group: "System",
    items: [
      { href: "/admin/users", label: "Users & roles", icon: "ShieldCheck", perm: "users.manage" },
      { href: "/admin/integrations", label: "Integrations", icon: "Plug", perm: "integrations.manage" },
      { href: "/admin/settings", label: "Settings", icon: "Settings", perm: "settings.write" },
      { href: "/admin/audit-logs", label: "Audit log", icon: "ScrollText", perm: "audit.read" },
    ],
  },
];
