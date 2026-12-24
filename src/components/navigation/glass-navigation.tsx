"use client";

import { BookOpen, CalendarDays, House, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { AppMark } from "@/components/brand/app-mark";
import { cn } from "@/lib/utils/cn";

const navigation = [
  { href: "/", label: "Inicio", icon: House },
  { href: "/materias", label: "Materias", icon: BookOpen },
  { href: "/agenda", label: "Agenda", icon: CalendarDays },
  { href: "/perfil", label: "Perfil", icon: UserRound },
] as const;

export function GlassNavigation() {
  const pathname = usePathname();

  return (
    <nav className="glass-navigation" aria-label="Navegación principal">
      <Link
        href="/"
        className="glass-navigation__brand"
        aria-label="UCASAL Student"
      >
        <AppMark compact />
        <span>
          <strong>UCASAL</strong>
          <small>Student</small>
        </span>
      </Link>

      <div className="glass-navigation__items">
        {navigation.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "glass-navigation__item",
                active && "glass-navigation__item--active",
              )}
              aria-current={active ? "page" : undefined}
            >
              <span className="glass-navigation__icon" aria-hidden="true">
                <Icon size={21} strokeWidth={active ? 2.25 : 1.8} />
              </span>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
