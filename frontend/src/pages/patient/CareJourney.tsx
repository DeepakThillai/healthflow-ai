import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  Check,
  ChevronRight,
  EmptyState,
  ErrorState,
  HeartPulse,
  Journey,
  LoadingState,
  PageIntro,
  SectionHeading,
  StatusPill,
} from '@/components/healthflow-ui';
import { patientApi, type Followup } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Link } from 'wouter';

function FollowupCard({ followup }: { followup: Followup }) {
  const isPending = followup.status === 'pending';
  const isOverdue = isPending && new Date(followup.due_date) < new Date();
  return (
    <div
      className="flex items-start justify-between gap-4 rounded-xl border border-[hsl(var(--border))] p-4"
      data-testid={`card-followup-${followup.followup_id}`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`grid size-9 shrink-0 place-items-center rounded-xl ${
            followup.status === 'completed'
              ? 'bg-[hsl(164_47%_38%/.13)] text-[hsl(164_47%_30%)]'
              : isOverdue
                ? 'bg-[hsl(3_64%_52%/.1)] text-[hsl(3_64%_40%)]'
                : 'bg-[hsl(var(--muted))] text-[hsl(var(--primary))]'
          }`}
        >
          {followup.status === 'completed' ? <Check size={16} /> : <CalendarDays size={16} />}
        </div>
        <div>
          <p className="text-sm font-bold">
            {followup.followup_id}
          </p>
          {followup.notes && (
            <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">{followup.notes}</p>
          )}
          <p className="mt-2 font-mono-ui text-[10px] tracking-[.04em] text-[hsl(var(--foreground)/.6)]">
            Due: {followup.due_date}
            {isOverdue && <span className="ml-2 text-[hsl(3_64%_45%)] font-bold">OVERDUE</span>}
          </p>
        </div>
      </div>
      <StatusPill status={followup.status} tone={followup.status === 'completed' ? 'green' : isOverdue ? 'red' : 'amber'} />
    </div>
  );
}

export default function CareJourney() {
  const { session } = useAuth();
  const patientName = session?.user?.name ?? 'Your';

  const profileQ = useQuery({ queryKey: ['patient-profile'], queryFn: patientApi.getProfile });
  const appointmentsQ = useQuery({ queryKey: ['patient-appointments'], queryFn: patientApi.getAppointments });
  const referralsQ = useQuery({ queryKey: ['patient-referrals'], queryFn: patientApi.getReferrals });
  const followupsQ = useQuery({ queryKey: ['patient-followups'], queryFn: patientApi.getFollowups });

  const loading = profileQ.isLoading || appointmentsQ.isLoading || referralsQ.isLoading || followupsQ.isLoading;
  const isError = profileQ.isError;

  if (loading) {
    return (
      <>
        <PageIntro eyebrow="Your care · journey" title="Your complete care picture." detail="Conditions, appointments, referrals, and follow-ups in one view." />
        <LoadingState />
      </>
    );
  }

  if (isError || !profileQ.data) {
    return <ErrorState onRetry={() => profileQ.refetch()} />;
  }

  const patient = profileQ.data;
  const appointments = appointmentsQ.data ?? [];
  const referrals = referralsQ.data ?? [];
  const followups = followupsQ.data ?? [];

  const confirmed = appointments.filter((a) => a.status === 'confirmed');
  const completed = appointments.filter((a) => a.status === 'completed');
  const activeReferrals = referrals.filter((r) => r.status !== 'completed');
  const pendingFollowups = followups.filter((f) => f.status === 'pending');

  // Build a unified timeline
  const journeySteps = [
    { label: 'Patient registered', status: 'Completed' },
    ...patient.conditions.map((c) => ({
      label: `Condition: ${c.condition}`,
      status: c.status === 'active' ? 'Active' : 'Managed',
    })),
    ...(patient.current_care.department
      ? [{ label: `Under care: ${patient.current_care.department}`, status: 'Active' }]
      : []),
    ...confirmed.map((a) => ({ label: `${a.department} — appointment`, status: 'Confirmed' })),
    ...activeReferrals.map((r) => ({
      label: `Referral to ${r.target_department}`,
      status: r.status.replace(/_/g, ' '),
    })),
    ...pendingFollowups.map((f) => ({
      label: `Follow-up: ${f.followup_id}`,
      status: 'Pending',
    })),
    ...completed.map((a) => ({ label: `${a.department} — visit completed`, status: 'Completed' })),
  ];

  return (
    <div className="space-y-8">
      <PageIntro
        eyebrow="Your care · journey"
        title={`${patientName.split(' ')[0]}'s complete care picture.`}
        detail="Conditions, appointments, referrals, and follow-ups all in one view."
      />

      {/* Patient banner */}
      <section
        className="animate-rise surface glass-line flex flex-col gap-6 rounded-2xl p-6 md:flex-row md:items-start"
        data-testid="section-patient-summary"
      >
        <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-[hsl(var(--sidebar))] text-[hsl(var(--sidebar-primary))]">
          <HeartPulse size={26} />
        </div>
        <div className="flex-1">
          <p className="font-display text-2xl font-extrabold tracking-[-.04em]">{patient.name}</p>
          <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
            {patient.age} years old · {patient.gender} · {patient.patient_id}
          </p>
          {patient.conditions.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {patient.conditions.map((c) => (
                <StatusPill key={c.condition} status={c.status} tone={c.status === 'active' ? 'amber' : 'green'} />
              ))}
              {patient.conditions.map((c) => (
                <span key={`dept-${c.department}`} className="rounded-full bg-[hsl(var(--muted))] px-2.5 py-1 text-[10px] font-bold tracking-[.05em]">
                  {c.department}
                </span>
              ))}
            </div>
          )}
        </div>
        {patient.current_care.department && (
          <div className="shrink-0 rounded-xl bg-[hsl(var(--muted)/.7)] p-4">
            <p className="eyebrow mb-2">Current care</p>
            <p className="text-xs font-bold">{patient.current_care.doctor_name}</p>
            <p className="mt-0.5 text-xs text-[hsl(var(--muted-foreground))]">{patient.current_care.department}</p>
            <p className="mt-0.5 text-xs text-[hsl(var(--muted-foreground))]">{patient.current_care.organization_name}</p>
          </div>
        )}
      </section>

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { label: 'Confirmed appts', value: confirmed.length, href: '/patient/appointments' },
          { label: 'Active referrals', value: activeReferrals.length, href: '/patient/referrals' },
          { label: 'Pending follow-ups', value: pendingFollowups.length, href: '/patient/care' },
          { label: 'Completed visits', value: completed.length, href: '/patient/appointments' },
        ].map(({ label, value, href }) => (
          <Link
            key={label}
            href={href}
            data-testid={`metric-${label.toLowerCase().replaceAll(' ', '-')}`}
            className="focus-ring surface glass-line flex flex-col gap-3 rounded-2xl p-5 transition hover:-translate-y-0.5 hover:border-[hsl(var(--primary)/.4)]"
          >
            <p className="eyebrow">{label}</p>
            <p className="font-display text-3xl font-extrabold tracking-[-.05em]">{value}</p>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[hsl(var(--primary))]">
              View <ChevronRight size={11} />
            </span>
          </Link>
        ))}
      </div>

      {/* Full journey timeline */}
      <div className="grid gap-6 xl:grid-cols-[1.15fr_.85fr]">
        <section className="surface rounded-2xl p-6 sm:p-7" data-testid="section-timeline">
          <SectionHeading eyebrow="Timeline" title="Your care journey" />
          <div className="mt-6">
            {journeySteps.length > 0 ? (
              <Journey steps={journeySteps} />
            ) : (
              <EmptyState
                title="Journey not yet started"
                detail="Book an appointment or create a referral to begin."
                icon={HeartPulse}
              />
            )}
          </div>
        </section>

        <div className="space-y-6">
          {/* Follow-ups */}
          <section className="surface rounded-2xl p-6" data-testid="section-followups">
            <SectionHeading eyebrow="Care continuity" title="Follow-ups" />
            {followups.length === 0 ? (
              <EmptyState title="No follow-ups scheduled" detail="Your care team will add follow-ups after appointments." />
            ) : (
              <div className="mt-4 space-y-3">
                {followups.map((f) => <FollowupCard key={f.followup_id} followup={f} />)}
              </div>
            )}
          </section>

          {/* Active referrals summary */}
          {activeReferrals.length > 0 && (
            <section className="surface rounded-2xl p-6" data-testid="section-active-referrals">
              <SectionHeading eyebrow="In progress" title="Active referrals" action={
                <Link href="/patient/referrals" data-testid="link-care-referrals" className="focus-ring text-xs font-bold text-[hsl(var(--primary))]">
                  View all
                </Link>
              } />
              <div className="mt-4 space-y-3">
                {activeReferrals.slice(0, 3).map((r) => (
                  <div key={r.referral_id} className="flex items-center justify-between gap-3 rounded-xl border border-[hsl(var(--border))] px-4 py-3">
                    <div>
                      <p className="text-xs font-bold">{r.target_department}</p>
                      <p className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{r.referral_id}</p>
                    </div>
                    <StatusPill status={r.status} />
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
