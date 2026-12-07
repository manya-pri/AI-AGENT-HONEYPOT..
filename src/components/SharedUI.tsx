import type {ReactNode} from 'react';
import {AlertTriangle, CheckCircle2, ShieldAlert, XOctagon} from 'lucide-react';
import type {AttemptResult, RiskLevel} from '../types.ts';

export function HoneyTrapLogo({className = 'size-8'}: {className?: string}) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path
        d="M32 9 52 20.5v23L32 55 12 43.5v-23z"
        fill="none"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="32" r="6" fill="currentColor" />
    </svg>
  );
}

export function TopBar({
  userName,
  role,
  navItems,
  activeTab,
  onSelectTab,
  onLogout,
  loggingOut,
}: {
  userName: string;
  role: string;
  navItems?: Array<{id: string; label: string}>;
  activeTab?: string;
  onSelectTab?: (id: string) => void;
  onLogout: () => void;
  loggingOut?: boolean;
}) {
  return (
    <header className="border-b border-[#FFF0DC]/10 bg-[#1D1A17]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <HoneyTrapLogo className="size-7 text-[#EAB308]" />
          <span className="font-display text-lg font-bold tracking-tight text-[#F5EFE6] whitespace-nowrap shrink-0">
            HoneyTrap
          </span>
        </div>

        {navItems && navItems.length > 0 && onSelectTab ? (
          <nav
            aria-label="Console sections"
            className="hidden md:flex items-center gap-6 overflow-x-auto text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`cursor-pointer whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                    active
                      ? 'border-[#EAB308] text-[#F5EFE6]'
                      : 'border-transparent text-[#A89F91] hover:text-[#F5EFE6]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        ) : (
          <div className="hidden md:flex items-center gap-2 text-xs text-[#A89F91] whitespace-nowrap shrink-0">
            <span className="font-medium text-[#F5EFE6]">{userName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{role}</span>
          </div>
        )}

        <div className="flex items-center gap-4 shrink-0">
          <span className="hidden sm:inline md:hidden text-xs text-[#A89F91] whitespace-nowrap">
            {userName} · {role}
          </span>
          <button
            type="button"
            onClick={onLogout}
            disabled={loggingOut}
            className="cursor-pointer rounded-md border border-[#FFF0DC]/15 bg-[#26221E] px-4 py-2 text-xs font-medium text-[#F5EFE6] transition-colors hover:bg-[#312C26] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loggingOut ? 'Logging out…' : 'Log out'}
          </button>
        </div>
      </div>

      {navItems && navItems.length > 0 && onSelectTab ? (
        <nav
          aria-label="Console sections mobile"
          className="flex md:hidden items-center gap-1 overflow-x-auto border-t border-[#FFF0DC]/10 px-4 py-1.5 text-xs font-medium"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`cursor-pointer whitespace-nowrap shrink-0 rounded px-3 py-1.5 transition-colors ${
                  active
                    ? 'bg-[#EAB308] text-[#181614] font-semibold'
                    : 'text-[#A89F91] hover:text-[#F5EFE6]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      ) : null}
    </header>
  );
}

export function Panel({
  title,
  hint,
  action,
  children,
  className = '',
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-lg border border-[#FFF0DC]/10 bg-[#221F1C] ${className}`}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#FFF0DC]/10 px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-[#F5EFE6]">{title}</h2>
          {hint ? <p className="mt-0.5 text-xs text-[#A89F91]">{hint}</p> : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function EmptyBox({children}: {children: ReactNode}) {
  return (
    <p className="rounded-md border border-dashed border-[#FFF0DC]/15 px-4 py-8 text-center text-sm text-[#A89F91]">
      {children}
    </p>
  );
}

export function RiskIndicator({level, score}: {level: RiskLevel; score?: number}) {
  const tone =
    level === 'high'
      ? 'text-[#F87171]'
      : level === 'medium'
        ? 'text-[#FBBF24]'
        : 'text-[#4ADE80]';

  const Icon = level === 'high' ? ShieldAlert : level === 'medium' ? AlertTriangle : CheckCircle2;

  return (
    <span className={`inline-flex items-center gap-1.5 font-mono text-xs whitespace-nowrap ${tone}`}>
      <Icon className="size-3.5 shrink-0" />
      <span>
        {level} risk{score !== undefined ? ` · ${score}` : ''}
      </span>
    </span>
  );
}

export function ResultIndicator({result}: {result: AttemptResult}) {
  if (result === 'success') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#4ADE80] whitespace-nowrap">
        <CheckCircle2 className="size-3.5 shrink-0" />
        success
      </span>
    );
  }
  if (result === 'blocked') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#F87171] whitespace-nowrap">
        <XOctagon className="size-3.5 shrink-0" />
        blocked
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#FBBF24] whitespace-nowrap">
      <AlertTriangle className="size-3.5 shrink-0" />
      failed
    </span>
  );
}
