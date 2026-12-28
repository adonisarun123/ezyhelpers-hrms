"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BriefcaseIcon, CalendarIcon, CogIcon, DocIcon, GiftIcon, HomeIcon, LogoutIcon, MegaphoneIcon, MenuIcon, PlaneIcon, UserIcon, UsersIcon, WalletIcon, XIcon,
} from "./icons";
import { BrandMark, BrandWordmark } from "./brand";

const ICONS = { home: HomeIcon, users: UsersIcon, calendar: CalendarIcon, plane: PlaneIcon, wallet: WalletIcon, cog: CogIcon, doc: DocIcon, briefcase: BriefcaseIcon, gift: GiftIcon, megaphone: MegaphoneIcon };
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; badge?: number; heading?: boolean };

function isActive(pathname: string, href: string) {
  if (href === "/" || href === "/me") return pathname === href;
  return pathname === href || pathname.startsWith(href + "/");
}

export function Sidebar({ items, email, role, logout }: {
  items: NavItem[]; email: string; role: string; logout: () => Promise<void>;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const initials = email.slice(0, 2).toUpperCase();

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 px-3">
      {items.map((it) => {
        if (it.heading) {
          return <div key={`h-${it.label}`} className="mt-4 px-3 pb-1 text-xs font-medium text-brand-300">{it.label}</div>;
        }
        const Icon = ICONS[it.icon];
        const active = isActive(pathname, it.href);
        return (
          <Link key={it.href} href={it.href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${active ? "bg-white/15 text-white shadow-[inset_3px_0_0_var(--color-brand-300)]" : "text-brand-100 hover:bg-white/10 hover:text-white"} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-300`}>
            <Icon className="h-5 w-5 shrink-0" />
            <span className="flex-1">{it.label}</span>
            {it.badge ? <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-semibold text-amber-950">{it.badge}</span> : null}
          </Link>
        );
      })}
    </nav>
  );

  const footer = (
    <div className="border-t border-white/10 p-3">
      <Link href="/account" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-brand-100 hover:bg-white/10 hover:text-white">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-xs font-semibold text-white">{initials}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-white">{email}</span>
          <span className="block text-xs">{role}</span>
        </span>
        <UserIcon className="h-4 w-4" />
      </Link>
      <form action={logout}>
        <button type="submit" className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-brand-100 hover:bg-white/10 hover:text-white">
          <LogoutIcon className="h-5 w-5" /> Sign out
        </button>
      </form>
    </div>
  );

  const brand = (
    <div className="flex items-center gap-2 px-6 py-5">
      <BrandMark size={40} />
      <div>
        <BrandWordmark className="block text-lg leading-tight" />
        <div className="text-xs text-brand-100">HRMS</div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-brand-800 lg:flex">
        {brand}
        {nav}
        {footer}
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between bg-brand-800 px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2">
          <BrandMark size={32} />
          <span><BrandWordmark /> <span className="text-sm text-brand-100">HRMS</span></span>
        </div>
        <button type="button" aria-label="Open menu" onClick={() => setOpen(true)} className="rounded-md p-2 text-white hover:bg-white/10">
          <MenuIcon />
        </button>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-brand-800">
            <div className="flex items-center justify-between pr-3">
              {brand}
              <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="rounded-md p-2 text-white hover:bg-white/10">
                <XIcon />
              </button>
            </div>
            {nav}
            {footer}
          </aside>
        </div>
      )}
    </>
  );
}
