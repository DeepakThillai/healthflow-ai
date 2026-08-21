import { type ReactNode, useState } from 'react';
import { Link, useLocation } from 'wouter';
import {
  Activity,
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardCheck,
  FileText,
  HeartPulse,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MessageCircle,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; badge?: string };

// ─── Navigation definitions ───────────────────────────────────────────────────
const patientNav: NavItem[] = [
  { href: '/patient', label: 'My overview', icon: LayoutDashboard },
  { href: '/patient/appointments', label: 'Appointments', icon: CalendarDays },
  { href: '/patient/referrals', label: 'My referrals', icon: Inbox },
  { href: '/patient/care', label: 'Care journey', icon: HeartPulse },
];

const opsNav: NavItem[] = [
  { href: '/ops', label: 'Dashboard', icon: BarChart3 },
  { href: '/ops/referrals', label: 'Referral queue', icon: Inbox },
  { href: '/ops/appointments', label: 'Appointments', icon: CalendarDays },
  { href: '/ops/patients', label: 'Patients', icon: Users },
  { href: '/ops/reviews', label: 'Human review', icon: ClipboardCheck },
];

// ─── BrandMark ────────────────────────────────────────────────────────────────
export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3" data-testid="brand-healthflow">
      <div className="relative grid size-9 place-items-center rounded-[12px] bg-[hsl(var(--sidebar-primary))] text-[hsl(var(--sidebar-primary-foreground))] shadow-[0_8px_20px_hsl(var(--sidebar-primary)/.22)]">
        <HeartPulse size={19} strokeWidth={2.4} />
        <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-[hsl(var(--accent))]" />
      </div>
      {!compact && (
        <span className="font-display text-[20px] font-extrabold tracking-[-.04em]">HealthFlow</span>
      )}
    </div>
  );
}

// ─── NavLink ─────────────────────────────────────────────────────────────────
function NavLink({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      data-testid={`link-nav-${item.label.toLowerCase().replaceAll(' ', '-')}`}
      className={`focus-ring group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-all duration-200 ${
        active
          ? 'bg-[hsl(var(--sidebar-accent))] text-[hsl(var(--sidebar-foreground))] shadow-[inset_3px_0_0_hsl(var(--sidebar-primary))]'
          : 'text-[hsl(var(--sidebar-foreground)/.65)] hover:bg-[hsl(var(--sidebar-accent)/.7)] hover:text-[hsl(var(--sidebar-foreground))]'
      }`}
    >
      <Icon
        size={17}
        strokeWidth={active ? 2.2 : 1.8}
        className={active ? 'text-[hsl(var(--sidebar-primary))]' : 'opacity-80'}
      />
      <span>{item.label}</span>
      {item.badge && (
        <span className="ml-auto rounded-full bg-[hsl(var(--accent))] px-1.5 py-0.5 font-mono-ui text-[9px] font-bold text-[hsl(var(--accent-foreground))]">
          {item.badge}
        </span>
      )}
    </Link>
  );
}

// ─── AppShell ─────────────────────────────────────────────────────────────────
export function AppShell({
  children,
  mode,
  userName,
  patientId,
  onSignOut,
}: {
  children: ReactNode;
  mode: 'patient' | 'ops';
  userName: string;
  patientId?: string;
  onSignOut: () => void;
}) {
  const [location] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);

  const nav = mode === 'patient' ? patientNav : opsNav;

  const pageLabel =
    mode === 'patient'
      ? location === '/patient'
        ? 'My overview'
        : location === '/patient/appointments'
          ? 'Appointments'
          : location === '/patient/referrals'
            ? 'My referrals'
            : 'Care journey'
      : location === '/ops'
        ? 'Operations dashboard'
        : location === '/ops/referrals'
          ? 'Referral queue'
          : location === '/ops/appointments'
            ? 'Appointments'
            : location === '/ops/patients'
              ? 'Patients'
              : 'Human review';

  const sectionLabel = mode === 'patient' ? 'Patient space' : 'Team workspace';
  const initials = userName
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const sidebar = (
    <div className="flex h-full flex-col px-4 py-5">
      <BrandMark />
      <div className="mt-10 flex-1">
        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[.16em] text-[hsl(var(--sidebar-foreground)/.38)]">
          {sectionLabel}
        </p>
        <nav className="space-y-1">
          {nav.map((item) => (
            <NavLink
              key={item.href}
              item={item}
              active={location === item.href}
              onNavigate={() => setMobileOpen(false)}
            />
          ))}
        </nav>
      </div>

      {/* User info + sign out */}
      <div className="mb-3 rounded-2xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--sidebar-accent)/.5)] p-3">
        <div className="flex items-center gap-3">
          <div className="grid size-8 shrink-0 place-items-center rounded-full bg-[hsl(var(--accent)/.35)] text-[11px] font-bold text-[hsl(var(--accent-foreground))]">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-bold text-[hsl(var(--sidebar-foreground))]">
              {userName}
            </p>
            <p className="text-[10px] text-[hsl(var(--sidebar-foreground)/.5)]">
              {mode === 'patient' ? (patientId ?? 'Patient') : 'Ops staff'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          data-testid="button-sign-out"
          className="focus-ring mt-3 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[11px] font-semibold text-[hsl(var(--sidebar-foreground)/.55)] hover:bg-[hsl(var(--sidebar-accent))] hover:text-[hsl(var(--sidebar-foreground))] transition"
        >
          <LogOut size={13} />
          Sign out
        </button>
      </div>

      <div className="rounded-2xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--sidebar-accent)/.5)] p-3">
        <div className="mb-3 flex items-center gap-2">
          <ShieldCheck size={15} className="text-[hsl(var(--sidebar-primary))]" />
          <span className="text-[11px] font-bold">Privacy first</span>
        </div>
        <p className="text-[10px] leading-4 text-[hsl(var(--sidebar-foreground)/.55)]">
          HealthFlow keeps navigation clear and clinical decisions with your care team.
        </p>
      </div>
    </div>
  );

  return (
    <div className="app-shell flex text-[hsl(var(--foreground))]">
      {/* Desktop sidebar */}
      <aside className="side-rail fixed inset-y-0 left-0 z-40 hidden w-[238px] flex-col lg:flex">
        {sidebar}
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-[hsl(var(--foreground)/.32)] lg:hidden"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="side-rail h-full w-[280px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 pt-5">
              <BrandMark />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                data-testid="button-close-menu"
                className="focus-ring rounded-lg p-2"
              >
                <X size={18} />
              </button>
            </div>
            <div className="mt-6 px-4">{sidebar}</div>
          </aside>
        </div>
      )}

      {/* Main */}
      <main className="min-w-0 flex-1 lg:ml-[238px]">
        <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between border-b border-[hsl(var(--border)/.8)] bg-[hsl(var(--background)/.91)] px-5 backdrop-blur-xl sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              data-testid="button-open-menu"
              className="focus-ring rounded-xl p-2 hover:bg-[hsl(var(--muted))] lg:hidden"
            >
              <Menu size={19} />
            </button>
            <div>
              <p className="eyebrow">{sectionLabel}</p>
              <p className="mt-1 text-sm font-bold">{pageLabel}</p>
            </div>
          </div>

          {/* Header right — avatar with sign-out dropdown */}
          <div className="relative flex items-center gap-2 sm:gap-4">
            <div className="hidden items-center gap-2 rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-1.5 text-[11px] text-[hsl(var(--muted-foreground))] sm:flex">
              <span className="size-1.5 animate-breathe rounded-full bg-[hsl(var(--primary))]" />
              {mode === 'patient' ? (patientId ?? 'Secure workspace') : 'Ops console'}
            </div>

            <button
              type="button"
              onClick={() => setAvatarOpen((p) => !p)}
              data-testid="button-avatar-menu"
              className="focus-ring grid size-9 place-items-center rounded-full bg-[hsl(var(--accent)/.42)] text-xs font-bold text-[hsl(var(--accent-foreground))] hover:ring-2 hover:ring-[hsl(var(--primary)/.4)] transition"
              title={userName}
            >
              {initials}
            </button>

            {/* Dropdown */}
            {avatarOpen && (
              <>
                {/* backdrop */}
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setAvatarOpen(false)}
                />
                <div className="absolute right-0 top-11 z-50 min-w-[200px] rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-2 shadow-xl animate-rise">
                  {/* User info */}
                  <div className="px-3 py-2 border-b border-[hsl(var(--border))] mb-1">
                    <p className="text-xs font-bold">{userName}</p>
                    <p className="text-[10px] text-[hsl(var(--muted-foreground))] mt-0.5">
                      {mode === 'patient' ? patientId : 'Ops staff'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setAvatarOpen(false); onSignOut(); }}
                    data-testid="button-dropdown-sign-out"
                    className="focus-ring flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-[hsl(var(--destructive))] hover:bg-[hsl(var(--destructive)/.08)] transition"
                  >
                    <LogOut size={14} />
                    Sign out
                  </button>
                </div>
              </>
            )}
          </div>
        </header>
        <div className="mx-auto max-w-[1450px] px-5 py-7 sm:px-8 sm:py-10">{children}</div>
      </main>
    </div>
  );
}

// ─── PageIntro ────────────────────────────────────────────────────────────────
export function PageIntro({
  eyebrow,
  title,
  detail,
  action,
}: {
  eyebrow: string;
  title: string;
  detail: string;
  action?: ReactNode;
}) {
  return (
    <div className="animate-rise mb-8 flex flex-col justify-between gap-5 md:flex-row md:items-end">
      <div>
        <p className="eyebrow mb-3 text-[hsl(var(--primary))]">{eyebrow}</p>
        <h1 className="font-display text-[clamp(2rem,4vw,3.2rem)] font-extrabold leading-[.98] tracking-[-.055em] text-balance">
          {title}
        </h1>
        <p className="mt-3 max-w-2xl text-[14px] leading-6 text-[hsl(var(--muted-foreground))]">
          {detail}
        </p>
      </div>
      {action}
    </div>
  );
}

// ─── StatusPill ───────────────────────────────────────────────────────────────
export function StatusPill({
  status,
  tone,
}: {
  status: string;
  tone?: 'green' | 'amber' | 'blue' | 'red' | 'slate';
}) {
  const v = status.toLowerCase().replace(/_/g, ' ');
  const picked =
    tone ??
    (v.includes('complet') || v.includes('confirm') || v.includes('ready') || v.includes('active') || v.includes('scheduled')
      ? 'green'
      : v.includes('wait') || v.includes('pending') || v.includes('review') || v.includes('documentation') || v.includes('assignment')
        ? 'amber'
        : v.includes('cancel') || v.includes('overdue') || v.includes('escalat')
          ? 'red'
          : 'blue');
  const colors: Record<string, string> = {
    green: 'bg-[hsl(164_47%_38%/.12)] text-[hsl(164_47%_30%)]',
    amber: 'bg-[hsl(28_76%_72%/.24)] text-[hsl(28_60%_32%)]',
    blue: 'bg-[hsl(199_45%_58%/.15)] text-[hsl(199_55%_31%)]',
    red: 'bg-[hsl(3_64%_52%/.12)] text-[hsl(3_64%_40%)]',
    slate: 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.08em] ${colors[picked]}`}
      data-testid={`status-${status.toLowerCase().replaceAll(' ', '-')}`}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {v}
    </span>
  );
}

// ─── MetricTile ───────────────────────────────────────────────────────────────
export function MetricTile({
  label,
  value,
  detail,
  icon: Icon,
  accent = false,
}: {
  label: string;
  value: string | number;
  detail?: string;
  icon: typeof Activity;
  accent?: boolean;
}) {
  return (
    <div
      className={`surface glass-line relative overflow-hidden rounded-2xl p-5 ${accent ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : ''}`}
      data-testid={`metric-${label.toLowerCase().replaceAll(' ', '-')}`}
    >
      <div className="flex items-start justify-between">
        <p className={`eyebrow ${accent ? 'text-[hsl(var(--primary-foreground)/.66)]' : ''}`}>{label}</p>
        <Icon size={17} className={accent ? 'opacity-80' : 'text-[hsl(var(--primary))]'} />
      </div>
      <p className="mt-5 font-display text-3xl font-extrabold tracking-[-.05em]">{value}</p>
      {detail && (
        <p className={`mt-1 text-[11px] ${accent ? 'text-[hsl(var(--primary-foreground)/.7)]' : 'text-[hsl(var(--muted-foreground))]'}`}>
          {detail}
        </p>
      )}
      <span
        className={`pointer-events-none absolute -bottom-7 -right-5 size-20 rounded-full border-[12px] ${accent ? 'border-[hsl(var(--primary-foreground)/.08)]' : 'border-[hsl(var(--primary)/.08)]'}`}
      />
    </div>
  );
}

// ─── SectionHeading ───────────────────────────────────────────────────────────
export function SectionHeading({
  eyebrow,
  title,
  action,
}: {
  eyebrow?: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div>
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h2 className="font-display text-xl font-extrabold tracking-[-.035em]">{title}</h2>
      </div>
      {action}
    </div>
  );
}

// ─── LoadingState ─────────────────────────────────────────────────────────────
export function LoadingState({ label = 'Loading your workspace' }: { label?: string }) {
  return (
    <div className="space-y-4" aria-label={label} data-testid="state-loading">
      <div className="h-28 animate-pulse rounded-2xl bg-[hsl(var(--muted))]" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-32 animate-pulse rounded-2xl bg-[hsl(var(--muted))]" />
        <div className="h-32 animate-pulse rounded-2xl bg-[hsl(var(--muted))]" />
        <div className="h-32 animate-pulse rounded-2xl bg-[hsl(var(--muted))]" />
      </div>
    </div>
  );
}

// ─── ErrorState ───────────────────────────────────────────────────────────────
export function ErrorState({
  onRetry,
  label = 'We could not load this workspace.',
}: {
  onRetry: () => void;
  label?: string;
}) {
  return (
    <div className="surface rounded-2xl border-dashed p-10 text-center" data-testid="state-error">
      <div className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-[hsl(var(--destructive)/.1)] text-[hsl(var(--destructive))]">
        <LifeBuoy size={20} />
      </div>
      <h2 className="font-display text-lg font-bold">{label}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-[hsl(var(--muted-foreground))]">
        Try again, or ask a member of your care team for help.
      </p>
      <button
        type="button"
        onClick={onRetry}
        data-testid="button-retry"
        className="focus-ring mt-5 rounded-xl bg-[hsl(var(--foreground))] px-4 py-2.5 text-xs font-bold text-[hsl(var(--background))] transition hover:opacity-85"
      >
        Try again
      </button>
    </div>
  );
}

// ─── EmptyState ───────────────────────────────────────────────────────────────
export function EmptyState({
  title,
  detail,
  icon: Icon = Inbox,
}: {
  title: string;
  detail: string;
  icon?: typeof Inbox;
}) {
  return (
    <div className="surface rounded-2xl border-dashed p-10 text-center" data-testid="state-empty">
      <div className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-[hsl(var(--muted))] text-[hsl(var(--primary))]">
        <Icon size={20} />
      </div>
      <h2 className="font-display text-lg font-bold">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-5 text-[hsl(var(--muted-foreground))]">{detail}</p>
    </div>
  );
}

// ─── AgentPanel ───────────────────────────────────────────────────────────────
export function AgentPanel({
  title,
  label,
  placeholder,
  onAsk,
  pending,
  response,
  safety,
  compact = false,
}: {
  title: string;
  label: string;
  placeholder: string;
  onAsk: (message: string) => void;
  pending?: boolean;
  response?: {
    message: string;
    pathway?: string;
    action?: string;
    requires_human?: boolean;
    breakdown?: string[];
    source_label?: string;
  };
  safety?: string;
  compact?: boolean;
}) {
  const [message, setMessage] = useState('');
  const submit = () => {
    if (message.trim()) {
      onAsk(message.trim());
      setMessage('');
    }
  };
  return (
    <div className={`surface relative overflow-hidden rounded-2xl ${compact ? 'p-5' : 'p-6 sm:p-7'}`}>
      <div className="absolute right-0 top-0 size-32 rounded-bl-full bg-[hsl(var(--primary)/.08)]" />
      <div className="relative">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow mb-2 text-[hsl(var(--primary))]">{label}</p>
            <h2 className="font-display text-xl font-extrabold tracking-[-.035em]">{title}</h2>
          </div>
          <div className="grid size-10 place-items-center rounded-xl bg-[hsl(var(--primary)/.12)] text-[hsl(var(--primary))]">
            <MessageCircle size={19} />
          </div>
        </div>
        <div className="flex gap-2">
          <input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
            placeholder={placeholder}
            aria-label={placeholder}
            data-testid="input-agent-message"
            className="focus-ring min-w-0 flex-1 rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3.5 py-3 text-sm outline-none transition focus:border-[hsl(var(--primary))]"
          />
          <button
            type="button"
            onClick={submit}
            disabled={pending || !message.trim()}
            data-testid="button-ask-agent"
            className="focus-ring grid size-11 shrink-0 place-items-center rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {pending ? <Activity className="animate-pulse" size={18} /> : <ArrowRight size={18} />}
          </button>
        </div>
        {response && (
          <div className="mt-5 rounded-xl bg-[hsl(var(--muted)/.62)] p-4 animate-rise" data-testid="agent-response">
            <p className="text-sm leading-6">{response.message}</p>
            {response.pathway && (
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg bg-[hsl(var(--card))] p-3">
                  <p className="eyebrow mb-1">Pathway</p>
                  <p className="text-xs font-bold">{response.pathway}</p>
                </div>
                {response.action && (
                  <div className="rounded-lg bg-[hsl(var(--card))] p-3">
                    <p className="eyebrow mb-1">Next action</p>
                    <p className="text-xs font-bold">{response.action}</p>
                  </div>
                )}
              </div>
            )}
            {response.breakdown && (
              <ul className="mt-3 space-y-2 text-xs text-[hsl(var(--muted-foreground))]">
                {response.breakdown.map((item) => (
                  <li key={item} className="flex gap-2">
                    <Check size={14} className="mt-0.5 shrink-0 text-[hsl(var(--primary))]" />
                    {item}
                  </li>
                ))}
              </ul>
            )}
            {(safety || response.requires_human) && (
              <p className="mt-4 flex items-start gap-2 border-t border-[hsl(var(--border))] pt-3 text-[10px] leading-4 text-[hsl(var(--muted-foreground))]">
                <ShieldCheck size={14} className="mt-0.5 shrink-0 text-[hsl(var(--primary))]" />
                {safety || 'This output supports navigation only and requires human review for clinical decisions.'}
              </p>
            )}
            {response.source_label && (
              <p className="mt-4 font-mono-ui text-[9px] uppercase tracking-[.1em] text-[hsl(var(--muted-foreground))]">
                {response.source_label}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Journey ──────────────────────────────────────────────────────────────────
export function Journey({ steps }: { steps: { label: string; status: string }[] }) {
  return (
    <div className="space-y-0" data-testid="journey-list">
      {steps.map((step, index) => {
        const done =
          step.status.toLowerCase().includes('complet') ||
          step.status.toLowerCase().includes('done');
        const current =
          step.status.toLowerCase().includes('current') ||
          step.status.toLowerCase().includes('next') ||
          step.status.toLowerCase().includes('progress') ||
          step.status.toLowerCase().includes('active');
        return (
          <div key={`${step.label}-${index}`} className="relative flex gap-4 pb-6 last:pb-0">
            <div
              className="relative z-10 grid size-8 shrink-0 place-items-center rounded-full border-2 bg-[hsl(var(--card))] text-[10px] font-bold"
              style={{
                borderColor: done
                  ? 'hsl(var(--primary))'
                  : current
                    ? 'hsl(var(--accent))'
                    : 'hsl(var(--border))',
                color: done
                  ? 'hsl(var(--primary))'
                  : current
                    ? 'hsl(var(--accent-foreground))'
                    : 'hsl(var(--muted-foreground))',
              }}
            >
              {done ? <Check size={14} /> : index + 1}
            </div>
            {index < steps.length - 1 && (
              <span className="absolute left-[15px] top-8 h-full w-px bg-[hsl(var(--border))]" />
            )}
            <div className="min-w-0 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold">{step.label}</p>
                <StatusPill
                  status={step.status}
                  tone={done ? 'green' : current ? 'amber' : 'slate'}
                />
              </div>
              <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
                {done
                  ? 'Completed and recorded'
                  : current
                    ? 'The next step in your care plan'
                    : 'Coming up in your care journey'}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Re-exports for pages ─────────────────────────────────────────────────────
export {
  Activity,
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardCheck,
  FileText,
  HeartPulse,
  Inbox,
  LayoutDashboard,
  ShieldCheck,
  Users,
};
