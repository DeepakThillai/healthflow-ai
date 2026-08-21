import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  Check,
  ChevronRight,
  EmptyState,
  ErrorState,
  HeartPulse,
  LoadingState,
  PageIntro,
  SectionHeading,
  StatusPill,
} from '@/components/healthflow-ui';
import { patientApi, type Appointment } from '@/lib/api';

type Filter = 'all' | 'confirmed' | 'completed';

export default function PatientAppointments() {
  const queryClient = useQueryClient();

  const appointmentsQ = useQuery({
    queryKey: ['patient-appointments'],
    queryFn: patientApi.getAppointments,
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [bookedId, setBookedId] = useState<string | null>(null);
  const [bookError, setBookError] = useState<string | null>(null);

  const bookMut = useMutation({
    mutationFn: (slot_id: string) => patientApi.bookSlot(slot_id),
    onSuccess: (_data, slot_id) => {
      queryClient.invalidateQueries({ queryKey: ['patient-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['patient-profile'] });
      setSelectedId(null);
      setBookedId(slot_id);
      setBookError(null);
      setFilter('confirmed');
    },
    onError: (err) => {
      setBookError(err instanceof Error ? err.message : 'Could not book this slot. Please try again.');
      setSelectedId(null);
    },
  });

  const appointments: Appointment[] = useMemo(() => {
    const data = appointmentsQ.data ?? [];
    if (filter === 'all') return data;
    return data.filter((a) => a.status === filter);
  }, [appointmentsQ.data, filter]);

  const selected = appointmentsQ.data?.find((a) => a.slot_id === selectedId);

  if (appointmentsQ.isLoading) {
    return (
      <>
        <PageIntro
          eyebrow="Your care · scheduling"
          title="Your booked appointments."
          detail="All your confirmed and completed visits in one place."
        />
        <LoadingState />
      </>
    );
  }

  if (appointmentsQ.isError) {
    return <ErrorState onRetry={() => appointmentsQ.refetch()} />;
  }

  const all = appointmentsQ.data ?? [];
  const confirmedCount = all.filter((a) => a.status === 'confirmed').length;
  const completedCount = all.filter((a) => a.status === 'completed').length;

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: all.length },
    { key: 'confirmed', label: 'Confirmed', count: confirmedCount },
    { key: 'completed', label: 'Completed', count: completedCount },
  ];

  return (
    <div className="space-y-8">
      <PageIntro
        eyebrow="Your care · scheduling"
        title="Your booked appointments."
        detail="Confirmed and completed visits. To find a new slot, use the Care Agent on your overview."
        action={
          <Link
            href="/patient"
            data-testid="link-go-to-agent"
            className="focus-ring inline-flex items-center gap-2 rounded-xl bg-[hsl(var(--foreground))] px-4 py-3 text-xs font-bold text-[hsl(var(--background))] transition hover:-translate-y-0.5"
          >
            Book via Care Agent <ChevronRight size={15} />
          </Link>
        }
      />

      {/* Success banner */}
      {bookedId && (
        <div
          className="animate-rise flex items-center justify-between gap-4 rounded-2xl border border-[hsl(164_47%_38%/.25)] bg-[hsl(164_47%_38%/.1)] px-5 py-4"
          data-testid="banner-booking-success"
        >
          <div className="flex items-center gap-3">
            <div className="grid size-8 place-items-center rounded-full bg-[hsl(164_47%_38%/.2)] text-[hsl(164_47%_30%)]">
              <Check size={15} />
            </div>
            <div>
              <p className="text-sm font-bold text-[hsl(164_47%_25%)]">Appointment confirmed!</p>
              <p className="text-xs text-[hsl(164_47%_35%)]">
                Your slot has been booked and appears below.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBookedId(null)}
            className="text-xs font-bold text-[hsl(164_47%_30%)] hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Error banner */}
      {bookError && (
        <div
          className="animate-rise flex items-center justify-between gap-4 rounded-2xl border border-[hsl(var(--destructive)/.25)] bg-[hsl(var(--destructive)/.1)] px-5 py-4"
          data-testid="banner-booking-error"
        >
          <p className="text-xs font-semibold text-[hsl(var(--destructive))]">{bookError}</p>
          <button
            type="button"
            onClick={() => setBookError(null)}
            className="text-xs font-bold text-[hsl(var(--destructive))] hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Confirm panel — shown when patient clicks "Book" from the agent slots */}
      {selected && (
        <section
          className="animate-rise relative overflow-hidden rounded-2xl bg-[hsl(var(--primary))] p-6 text-[hsl(var(--primary-foreground))] sm:p-7"
          data-testid="panel-confirm-appointment"
        >
          <div className="absolute -right-8 -top-10 size-40 rounded-full border-[18px] border-[hsl(var(--primary-foreground)/.09)]" />
          <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div>
              <p className="eyebrow text-[hsl(var(--primary-foreground)/.62)]">Ready to confirm?</p>
              <h2 className="mt-2 font-display text-2xl font-extrabold tracking-[-.04em]">
                {selected.department} with {selected.doctor_name}
              </h2>
              <p className="mt-2 text-sm text-[hsl(var(--primary-foreground)/.75)]">
                {selected.date} · {selected.time} · {selected.organization_name}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                data-testid="button-cancel-confirmation"
                className="focus-ring rounded-xl border border-[hsl(var(--primary-foreground)/.25)] px-4 py-3 text-xs font-bold hover:bg-[hsl(var(--primary-foreground)/.08)]"
              >
                Not yet
              </button>
              <button
                type="button"
                disabled={bookMut.isPending}
                onClick={() => bookMut.mutate(selected.slot_id)}
                data-testid="button-confirm-appointment"
                className="focus-ring inline-flex items-center gap-2 rounded-xl bg-[hsl(var(--card))] px-4 py-3 text-xs font-bold text-[hsl(var(--primary))] disabled:opacity-60"
              >
                {bookMut.isPending ? 'Confirming…' : 'Confirm appointment'}
                <Check size={15} />
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="surface rounded-2xl p-5 sm:p-7" data-testid="section-appointment-list">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <SectionHeading
            eyebrow="Your visits"
            title="Appointment history"
          />
          {/* Filter tabs — only confirmed / completed, no "available" */}
          <div
            className="flex gap-1 rounded-xl bg-[hsl(var(--muted))] p-1"
            role="tablist"
            aria-label="Appointment filters"
          >
            {filters.map(({ key, label, count }) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                data-testid={`button-filter-${key}`}
                className={`focus-ring flex items-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-bold capitalize transition ${
                  filter === key
                    ? 'bg-[hsl(var(--card))] text-[hsl(var(--foreground))] shadow-sm'
                    : 'text-[hsl(var(--muted-foreground))]'
                }`}
              >
                {label}
                {count > 0 && (
                  <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                    filter === key
                      ? 'bg-[hsl(var(--primary)/.15)] text-[hsl(var(--primary))]'
                      : 'bg-[hsl(var(--border))] text-[hsl(var(--muted-foreground))]'
                  }`}>
                    {count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {appointments.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              title="No appointments yet"
              detail="Tell the Care Agent what you need — it will find the right slot and you confirm it here."
              icon={HeartPulse}
            />
            <div className="mt-5 text-center">
              <Link
                href="/patient"
                data-testid="link-empty-go-agent"
                className="focus-ring inline-flex items-center gap-2 rounded-xl bg-[hsl(var(--foreground))] px-5 py-3 text-xs font-bold text-[hsl(var(--background))] transition hover:-translate-y-0.5"
              >
                Go to Care Agent <ChevronRight size={14} />
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {appointments.map((appt, index) => (
              <div
                key={appt.slot_id}
                className="animate-rise flex flex-col gap-4 rounded-xl border border-[hsl(var(--border))] p-4 transition hover:border-[hsl(var(--primary)/.35)] sm:flex-row sm:items-center sm:justify-between"
                style={{ animationDelay: `${index * 40}ms` }}
                data-testid={`row-appointment-${appt.slot_id}`}
              >
                <div className="flex items-center gap-3">
                  <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-[hsl(var(--muted))] text-[hsl(var(--primary))]">
                    <CalendarDays size={18} />
                  </div>
                  <div>
                    <p className="font-bold">{appt.department}</p>
                    <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
                      {appt.doctor_name} · {appt.organization_name}
                    </p>
                    <p className="mt-2 font-mono-ui text-[10px] tracking-[.02em] text-[hsl(var(--foreground)/.7)]">
                      {appt.date}{' '}
                      <span className="text-[hsl(var(--muted-foreground))]">at</span>{' '}
                      {appt.time}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <StatusPill status={appt.status} />
                  {appt.appointment_id && (
                    <span className="font-mono-ui text-[9px] uppercase tracking-[.08em] text-[hsl(var(--muted-foreground))]">
                      {appt.appointment_id}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
