"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import * as Icons from "lucide-react";
import { Dialog } from "radix-ui";
import type { NavItem } from "@/lib/admin/nav";
import { cn } from "@/lib/utils";

function Links({ groups, onNavigate }: { groups: { group: string; items: NavItem[] }[]; onNavigate?: () => void }) {
  const path = usePathname();
  const activeHref = groups.flatMap((g) => g.items).map((i) => i.href).filter((h) => path === h || (h !== "/admin" && path.startsWith(h + "/")) || path === h).sort((a, b) => b.length - a.length)[0];
  return (
    <nav aria-label="Admin" className="space-y-6">
      {groups.map((g) => (
        <div key={g.group}>
          <p className="px-3 text-[0.68rem] font-bold uppercase tracking-[0.16em] text-white/50">{g.group}</p>
          <ul className="mt-2 space-y-0.5">
            {g.items.map((i) => {
              const Icon = (Icons as unknown as Record<string, Icons.LucideIcon>)[i.icon] ?? Icons.Circle;
              const active = i.href === activeHref;
              return (
                <li key={i.href}>
                  <Link href={i.href} onClick={onNavigate} aria-current={active ? "page" : undefined} className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition", active ? "bg-white text-plum" : "text-white/85 hover:bg-white/10")}>
                    <Icon className="size-4" aria-hidden /> {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function AdminSidebar({ groups }: { groups: { group: string; items: NavItem[] }[] }) {
  return <Links groups={groups} />;
}

export function AdminMobileNav({ groups }: { groups: { group: string; items: NavItem[] }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="grid size-10 place-items-center rounded-full text-plum hover:bg-blush lg:hidden" aria-label="Open admin menu"><Icons.Menu className="size-5" /></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-plum-900/50" />
        <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-72 overflow-y-auto bg-plum p-5" aria-describedby={undefined}>
          <Dialog.Title className="mb-6 font-display text-xl !text-white">Dear and Daily admin</Dialog.Title>
          <Links groups={groups} onNavigate={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
