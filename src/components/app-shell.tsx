"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Blocks, Crosshair, ExternalLink, Menu, PlayCircle, Radar, ShieldCheck } from "lucide-react";

const navItems = [
  { href: "/", label: "Dashboard", icon: Activity },
  { href: "/scanner", label: "Scanner", icon: Radar },
  { href: "/analyze", label: "Analyze", icon: Crosshair },
  { href: "/on-chain", label: "On-chain", icon: Blocks }
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="app-shell">
      <nav className="nav-pill" aria-label="Primary">
        <Link className="wordmark" href="/" aria-label="TrapShield AI dashboard">
          <ShieldCheck size={18} aria-hidden="true" />
          TrapShield
        </Link>
        <ul className="nav-pill__links">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <li key={item.href}>
                <Link className="nav-link" href={item.href} aria-current={active ? "page" : undefined}>
                  <Icon size={15} aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <details className="mobile-menu">
          <summary aria-label="Open navigation menu">
            <Menu size={18} aria-hidden="true" />
          </summary>
          <div className="mobile-menu__panel">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link key={item.href} className="nav-link" href={item.href} aria-current={active ? "page" : undefined}>
                  <Icon size={15} aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </details>
      </nav>
      <main className="app-main">{children}</main>
      <footer className="foot-stmt">
        <div className="foot-stmt__grid">
          <div className="foot-stmt__brand">
            <span className="wordmark">
              <ShieldCheck size={16} aria-hidden="true" />
              TrapShield AI
            </span>
            <p className="foot-stmt__line">Do not be the liquidity that confirms someone else&apos;s exit.</p>
          </div>

          <div className="foot-stmt__links" aria-label="Footer links">
            <Link href="/scanner">Scanner</Link>
            <Link href="/analyze">Analyzer</Link>
            <Link href="/on-chain">On-chain guard</Link>
            <a href="https://youtu.be/QgtQytEX9Ok" target="_blank" rel="noreferrer">
              <PlayCircle size={15} aria-hidden="true" />
              Demo
            </a>
            <a href="https://trapshield-ai.vercel.app" target="_blank" rel="noreferrer">
              <ExternalLink size={15} aria-hidden="true" />
              Live site
            </a>
          </div>
        </div>

        <div className="foot-stmt__meta">
          <span>CMC market data, OpenAI reasoning, live RPC guard.</span>
          <span>Risk research only. Not financial advice or trade execution.</span>
        </div>
      </footer>
    </div>
  );
}
