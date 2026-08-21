import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AgentPanel,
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
import { StarDisplay } from '@/components/ui/star-rating';
import { patientApi, type AgentResponse, type Appointment } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function PatientHome() {
  const { session } = useAuth();
  const patientName = session?.user?.name ?? 'there';
  const firstName = patientName.split(' ')[0];

  const profileQ = useQuery({
    queryKey: ['patient-profile'],
    queryFn: patientApi.getProfile,
  });

  const appointmentsQ = useQuery({
    queryKey: ['patient-appointments'],
    queryFn: patientApi.getAppointments,
  });

  const referralsQ = useQuery({
    queryKey: ['patient-referrals'],
    queryFn: patientApi.getReferrals,
  });

  const [agentResponse, setAgentResponse] = useState<AgentResponse | undefined>();
  const [agentSlots, setAgentSlots] = useState<Appointment[]>([]);
  const [bookedSlotId, setBookedSlotId] = useState<string | null>(null);
  const [bookError, setBookError] = useState<string | null>(null);
  const [, navigate] = useLocation();

  const queryClient = useQueryClient();

  const agentMut = useMutation({
    mutationFn: (message: string) => patientApi.sendRequest({ message }),
    onSuccess: (data) => {
      setAgentResponse(data);
      setAgentSlots(data.available_slots ?? data.slots ?? []);
      setBookedSlotId(null);
      setBookError(null);
    },
  });

  const bookMut = useMutation({
    mutationFn: (slot_id: string) => patientApi.bookSlot(slot_id),
    onSuccess: (_data, slot_id) => {
      setBookedSlotId(slot_id);
      setBookError(null);
      // Remove booked slot from the agent results
      setAgentSlots((prev) => prev.filter((s) => s.slot_id !== slot_id));
      queryClient.invalidateQueries({ queryKey: ['patient-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['patient-profile'] });
    },
    onError: (err) => {
      setBookError(err instanceof Error ? err.message : 'Could not book. Please try again.');
    },
  });

  if (profileQ.isLoading) {
    return (
      <>
        <PageIntro
          eyebrow={`Good morning, ${firstName}`}
          title="Your care, in a clearer order."
          detail="One place to understand the next operational step and keep moving."
        />
        <LoadingState />
      </>
    );
  }

  if (profileQ.isError || !profileQ.data) {
    return <ErrorState onRetry={() => profileQ.refetch()} />;
  }

  const patient = profileQ.data;
  const upcomingAppt = appointmentsQ.data?.find((a) => a.status === 'confirmed');
  const activeReferrals = referralsQ.data?.filter(
    (r) => r.status !== 'completed',
  ) ?? [];

  // Build journey steps from referrals + appointments
  const journeySteps = [
    { label: 'Account registered', status: 'Completed' },
    ...(patient.conditions.length > 0
      ? [{ label: `Active condition: ${patient.conditions[0].condition}`, status: patient.conditions[0].status === 'active' ? 'Active' : 'Managed' }]
      : []),
    ...(patient.current_care.department
      ? [{ label: `Current care: ${patient.current_care.department}`, status: 'Active' }]
      : []),
    ...(upcomingAppt
      ? [{ label: `Appointment: ${upcomingAppt.department}`, status: 'Confirmed' }]
      : [{ label: 'Book your next appointment', status: 'Next' }]),
    ...(activeReferrals.length > 0
      ? [{ label: `Referral: ${activeReferrals[0].target_department}`, status: activeReferrals[0].status.replace(/_/g, ' ') }]
      : []),
  ];

  return (
    <div className="space-y-8">
      <PageIntro
        eyebrow={`Good morning, ${firstName}`}
        title="Your care, in a clearer order."
        detail="One place to understand the next operational step, confirm details, and keep moving."
        action={
          <Link
            href="/patient/care"
            data-testid="link-view-care-journey"
            className="focus-ring inline-flex items-center gap-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-3 text-xs font-bold transition hover:-translate-y-0.5 hover:border-[hsl(var(--primary)/.5)]"
          >
            View care journey <ChevronRight size={15} />
          </Link>
        }
      />

      {/* Hero next-step banner */}
      <section
        className="animate-rise-1 relative overflow-hidden rounded-[24px] bg-[hsl(var(--sidebar))] px-6 py-7 text-[hsl(var(--sidebar-foreground))] shadow-[0_18px_45px_hsl(215_34%_18%/.14)] sm:px-9 sm:py-9"
        data-testid="card-next-step"
      >
        <div className="absolute -right-8 -top-16 size-64 rounded-full border-[28px] border-[hsl(var(--sidebar-primary)/.09)]" />
        <div className="absolute bottom-0 right-28 size-24 rounded-full bg-[hsl(var(--accent)/.08)] blur-2xl" />
        <div className="relative grid gap-8 lg:grid-cols-[1.15fr_.85fr] lg:items-end">
          <div>
            <div className="mb-5 flex items-center gap-2">
              <span className="grid size-8 place-items-center rounded-lg bg-[hsl(var(--sidebar-primary)/.16)] text-[hsl(var(--sidebar-primary))]">
                <HeartPulse size={17} />
              </span>
              <span className="eyebrow text-[hsl(var(--sidebar-primary))]">Your next step</span>
            </div>
            <h2 className="max-w-xl font-display text-[clamp(2rem,4vw,3.5rem)] font-extrabold leading-[.98] tracking-[-.06em]">
              {upcomingAppt
                ? `${upcomingAppt.department} appointment confirmed`
                : activeReferrals.length > 0
                  ? `Referral to ${activeReferrals[0].target_department} in progress`
                  : 'Book your first appointment'}
            </h2>
            <p className="mt-4 max-w-lg text-sm leading-6 text-[hsl(var(--sidebar-foreground)/.67)]">
              {upcomingAppt
                ? `${upcomingAppt.date} at ${upcomingAppt.time} with ${upcomingAppt.doctor_name}`
                : 'Use the care agent below or browse appointments to get started.'}
            </p>
            <Link
              href="/patient/appointments"
              data-testid="link-take-next-step"
              className="focus-ring mt-7 inline-flex items-center gap-2 rounded-xl bg-[hsl(var(--sidebar-primary))] px-4 py-3 text-xs font-bold text-[hsl(var(--sidebar-primary-foreground))] transition hover:-translate-y-0.5"
            >
              {upcomingAppt ? 'View appointment' : 'Explore appointments'} <ChevronRight size={15} />
            </Link>
          </div>
          <div className="rounded-2xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--sidebar-accent)/.6)] p-5">
            <p className="eyebrow text-[hsl(var(--sidebar-foreground)/.46)]">HealthFlow boundary</p>
            <p className="mt-3 text-sm leading-6 text-[hsl(var(--sidebar-foreground)/.72)]">
              Care navigation helps with logistics and preparation. It does not diagnose, prescribe,
              or replace your care team.
            </p>
          </div>
        </div>
      </section>

      {/* Agent + upcoming appointment */}
      <div className="grid gap-6 xl:grid-cols-[1.05fr_.95fr]">
        <div className="space-y-4">
          <AgentPanel
            title="What can we help you sort out?"
            label="Care Agent · navigation only"
            placeholder='Try "I need to book a diabetes follow-up"'
            pending={agentMut.isPending}
            response={agentResponse ? {
              message: agentResponse.message,
              // pathway may be an object {department, service, reason} — render as string
              pathway: agentResponse.pathway
                ? typeof agentResponse.pathway === 'string'
                  ? agentResponse.pathway
                  : [
                      agentResponse.pathway.department,
                      agentResponse.pathway.service,
                    ].filter(Boolean).join(' · ') || agentResponse.pathway.reason || undefined
                : undefined,
              // action may be an object {type, status} — render the type
              action: agentResponse.action
                ? typeof agentResponse.action === 'string'
                  ? agentResponse.action
                  : agentResponse.action.type?.replace(/_/g, ' ')
                : undefined,
              requires_human: agentResponse.requires_human
                ?? agentResponse.safety?.requires_human,
              breakdown: agentResponse.breakdown,
              source_label: agentResponse.source_label,
            } : undefined}
            safety="Care Agent navigation is not diagnosis or prescribing. A care team member handles clinical questions."
            onAsk={(message) => agentMut.mutate(message)}
          />

          {/* Available slots surfaced by the agent — book directly here */}
          {agentSlots.length > 0 && (
            <div className="surface rounded-2xl p-5 animate-rise" data-testid="section-agent-slots">
              <p className="eyebrow mb-1 text-[hsl(var(--primary))]">Available slots found</p>
              <p className="mb-4 text-xs text-[hsl(var(--muted-foreground))]">
                Click confirm on the slot you want — it books immediately.
              </p>

              {bookError && (
                <div className="mb-3 rounded-xl bg-[hsl(var(--destructive)/.1)] px-3 py-2 text-xs font-semibold text-[hsl(var(--destructive))]">
                  {bookError}
                </div>
              )}

              {bookedSlotId && (
                <div className="mb-3 flex items-center gap-2 rounded-xl bg-[hsl(164_47%_38%/.1)] px-3 py-2 text-xs font-bold text-[hsl(164_47%_25%)]">
                  <Check size={13} />
                  Appointment confirmed!{' '}
                  <button
                    type="button"
                    onClick={() => navigate('/patient/appointments')}
                    className="underline hover:no-underline"
                  >
                    View it
                  </button>
                </div>
              )}

              <div className="space-y-2">
                {agentSlots.map((slot, idx) => (
                  <div
                    key={slot.slot_id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[hsl(var(--border))] px-4 py-3"
                    data-testid={`agent-slot-${slot.slot_id}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold text-[hsl(var(--muted-foreground))]">
                          #{idx + 1}
                        </span>
                        <p className="text-xs font-bold">
                          {slot.department} — {slot.doctor_name}
                        </p>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2">
                        <p className="font-mono-ui text-[10px] text-[hsl(var(--muted-foreground))]">
                          {slot.date} · {slot.time} · {slot.organization_name}
                        </p>
                        {slot.doctor_rating && (
                          <StarDisplay rating={slot.doctor_rating} size={11} showNumber />
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={bookMut.isPending}
                      onClick={() => bookMut.mutate(slot.slot_id)}
                      data-testid={`button-book-slot-${slot.slot_id}`}
                      className="focus-ring inline-flex shrink-0 items-center gap-1 rounded-lg bg-[hsl(var(--foreground))] px-3 py-2 text-[11px] font-bold text-[hsl(var(--background))] disabled:opacity-50"
                    >
                      {bookMut.isPending && bookMut.variables === slot.slot_id
                        ? 'Booking…'
                        : 'Confirm'}
                      <Check size={11} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <section className="surface rounded-2xl p-6" data-testid="section-upcoming-appointment">
          <SectionHeading
            eyebrow="Coming up"
            title="Your next appointment"
            action={
              <Link href="/patient/appointments" data-testid="link-all-appointments" className="focus-ring text-xs font-bold text-[hsl(var(--primary))]">
                See all
              </Link>
            }
          />
          {upcomingAppt ? (
            <div className="mt-5 rounded-xl bg-[hsl(var(--muted)/.62)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex gap-3">
                  <div className="grid size-10 place-items-center rounded-xl bg-[hsl(var(--card))] text-[hsl(var(--primary))]">
                    <CalendarDays size={18} />
                  </div>
                  <div>
                    <p className="font-display text-lg font-extrabold">{upcomingAppt.department}</p>
                    <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
                      {upcomingAppt.doctor_name} · {upcomingAppt.organization_name}
                    </p>
                  </div>
                </div>
                <StatusPill status={upcomingAppt.status} />
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[hsl(var(--border))] pt-4">
                <div>
                  <p className="eyebrow mb-1">Date</p>
                  <p className="text-xs font-bold">{upcomingAppt.date}</p>
                </div>
                <div>
                  <p className="eyebrow mb-1">Time</p>
                  <p className="text-xs font-bold">{upcomingAppt.time}</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-5 rounded-xl bg-[hsl(var(--muted)/.62)] p-5 text-sm text-[hsl(var(--muted-foreground))]">
              No upcoming appointment found.{' '}
              <Link href="/patient/appointments" className="font-bold text-[hsl(var(--primary))]" data-testid="link-book-appointment">
                Explore available visits
              </Link>
            </div>
          )}

          {/* Active conditions */}
          {patient.conditions.length > 0 && (
            <div className="mt-4 border-t border-[hsl(var(--border))] pt-4">
              <p className="eyebrow mb-3">Active conditions</p>
              <div className="space-y-2">
                {patient.conditions.map((c) => (
                  <div key={c.condition} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold">{c.condition}</span>
                    <StatusPill status={c.status} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Care journey overview */}
      <section className="surface rounded-2xl p-6 sm:p-7" data-testid="section-journey-overview">
        <SectionHeading
          eyebrow="At a glance"
          title="Your care journey"
          action={
            <Link href="/patient/care" data-testid="link-open-journey" className="focus-ring inline-flex items-center gap-1 text-xs font-bold text-[hsl(var(--primary))]">
              Open full journey <ChevronRight size={14} />
            </Link>
          }
        />
        <div className="mt-6 max-w-2xl">
          {journeySteps.length > 0 ? (
            <Journey steps={journeySteps.slice(0, 5)} />
          ) : (
            <EmptyState title="Journey not yet started" detail="Book an appointment or create a referral to begin your care journey." icon={HeartPulse} />
          )}
        </div>
      </section>
    </div>
  );
}
