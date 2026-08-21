import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  Check,
  ChevronRight,
  EmptyState,
  ErrorState,
  LoadingState,
  PageIntro,
  SectionHeading,
  StatusPill,
} from '@/components/healthflow-ui';
import { opsApi, type Appointment } from '@/lib/api';

type Filter = 'confirmed' | 'completed' | 'all';

export default function OpsAppointments() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('confirmed');
  const [completing, setCompleting] = useState<string | null>(null);
  const [successId, setSuccessId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const appointmentsQ = useQuery({
    queryKey: ['ops-appointments', filter],
    queryFn: () =>
      filter === 'all'
        ? opsApi.listAppointments()
        : opsApi.listAppointments(filter),
  });

  const completeMut = useMutation({
    mutationFn: (slot_id: string) => opsApi.completeAppointment(slot_id),
    onSuccess: (_data, slot_id) => {
      queryClient.invalidateQueries({ queryKey: ['ops-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['ops-dashboard'] });
      setCompleting(null);
      setSuccessId(slot_id);
      setError(null);
      // Switch to show completed tab so the result is immediately visible
      setFilter('completed');
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Could not complete appointment.');
      setCompleting(null);
    },
  });

  const appointments: Appointment[] = appointmentsQ.data ?? [];

  const confirmedCount = appointmentsQ.data?.filter((a) => a.status === 'confirmed').length ?? 0;

  if (appointmentsQ.isLoading) {
    return (
      <>
        <PageIntro
          eyebrow="Team workspace · appointments"
          title="Appointment management."
          detail="View confirmed visits and mark them completed once the patient has attended."
        />
        <LoadingState />
      </>
    );
  }

  if (appointmentsQ.isError) {
    return <ErrorState onRetry={() => appointmentsQ.refetch()} />;
  }

  const filters: { key: Filter; label: string }[] = [
    { key: 'confirmed', label: 'Confirmed' },
    { key: 'completed', label: 'Completed' },
    { key: 'all', label: 'All' },
  ];

  return (
    <div className="space-y-8">
      <PageIntro
        eyebrow="Team workspace · appointments"
        title="Appointment management."
        detail="Confirmed visits are shown here. Once a patient attends, mark the appointment completed."
      />

      {/* Success banner */}
      {successId && (
        <div className="animate-rise flex items-center justify-between gap-4 rounded-2xl border border-[hsl(164_47%_38%/.25)] bg-[hsl(164_47%_38%/.1)] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="grid size-8 place-items-center rounded-full bg-[hsl(164_47%_38%/.2)] text-[hsl(164_47%_30%)]">
              <Check size={15} />
            </div>
            <p className="text-sm font-bold text-[hsl(164_47%_25%)]">
              Appointment marked as completed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSuccessId(null)}
            className="text-xs font-bold text-[hsl(164_47%_30%)] hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="animate-rise flex items-center justify-between gap-4 rounded-2xl border border-[hsl(var(--destructive)/.25)] bg-[hsl(var(--destructive)/.1)] px-5 py-4">
          <p className="text-xs font-semibold text-[hsl(var(--destructive))]">{error}</p>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-bold text-[hsl(var(--destructive))] hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* How it works callout */}
      {filter === 'confirmed' && confirmedCount > 0 && (
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--muted)/.4)] px-5 py-4">
          <p className="text-xs font-semibold">
            <span className="font-bold text-[hsl(var(--primary))]">{confirmedCount} confirmed</span>
            {' '}appointment{confirmedCount !== 1 ? 's' : ''} waiting.
            Click <span className="font-bold">"Mark completed"</span> once the patient has attended their visit.
            This updates the appointment record and the patient's care history.
          </p>
        </div>
      )}

      <section className="surface rounded-2xl p-5 sm:p-7" data-testid="section-ops-appointments">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <SectionHeading
            eyebrow="Visits"
            title={`${appointments.length} appointment${appointments.length !== 1 ? 's' : ''}`}
          />
          <div className="flex gap-1 rounded-xl bg-[hsl(var(--muted))] p-1" role="tablist">
            {filters.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => { setFilter(key); setSuccessId(null); setError(null); }}
                data-testid={`filter-${key}`}
                className={`focus-ring rounded-lg px-3 py-2 text-[11px] font-bold capitalize transition ${
                  filter === key
                    ? 'bg-[hsl(var(--card))] text-[hsl(var(--foreground))] shadow-sm'
                    : 'text-[hsl(var(--muted-foreground))]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {appointments.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              title="No appointments in this view"
              detail="Confirmed appointments will appear here once patients book slots."
              icon={CalendarDays}
            />
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {appointments.map((appt, idx) => {
              const isConfirmed = appt.status === 'confirmed';
              const isBeingCompleted = completing === appt.slot_id;

              return (
                <div
                  key={appt.slot_id}
                  className="flex flex-col gap-4 rounded-xl border border-[hsl(var(--border))] p-4 transition hover:border-[hsl(var(--primary)/.3)] sm:flex-row sm:items-center sm:justify-between"
                  style={{ animationDelay: `${idx * 30}ms` }}
                  data-testid={`row-appt-${appt.slot_id}`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`grid size-11 shrink-0 place-items-center rounded-xl ${
                      isConfirmed
                        ? 'bg-[hsl(199_45%_58%/.15)] text-[hsl(199_55%_31%)]'
                        : 'bg-[hsl(164_47%_38%/.12)] text-[hsl(164_47%_30%)]'
                    }`}>
                      <CalendarDays size={18} />
                    </div>
                    <div>
                      <p className="font-bold">{appt.department}</p>
                      <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
                        {appt.doctor_name} · {appt.organization_name}
                      </p>
                      <p className="mt-1.5 font-mono-ui text-[10px] tracking-[.03em] text-[hsl(var(--foreground)/.65)]">
                        {appt.date} at {appt.time}
                        {appt.patient_id && (
                          <span className="ml-2 text-[hsl(var(--muted-foreground))]">
                            · {appt.patient_id}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 sm:justify-end">
                    <StatusPill status={appt.status} />

                    {isConfirmed && (
                      <>
                        {isBeingCompleted ? (
                          /* Confirm step — shows after first click */
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setCompleting(null)}
                              className="focus-ring rounded-lg border border-[hsl(var(--border))] px-3 py-2 text-[11px] font-bold"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={completeMut.isPending}
                              onClick={() => completeMut.mutate(appt.slot_id)}
                              data-testid={`button-confirm-complete-${appt.slot_id}`}
                              className="focus-ring inline-flex items-center gap-1.5 rounded-lg bg-[hsl(164_47%_38%)] px-3 py-2 text-[11px] font-bold text-white disabled:opacity-55"
                            >
                              {completeMut.isPending ? 'Saving…' : 'Confirm visit done'}
                              <Check size={13} />
                            </button>
                          </div>
                        ) : (
                          /* First click — ask for confirmation */
                          <button
                            type="button"
                            onClick={() => { setCompleting(appt.slot_id); setError(null); }}
                            data-testid={`button-complete-${appt.slot_id}`}
                            className="focus-ring inline-flex items-center gap-1 rounded-lg border border-[hsl(var(--border))] px-3 py-2 text-[11px] font-bold hover:border-[hsl(164_47%_38%/.6)] hover:text-[hsl(164_47%_28%)] transition"
                          >
                            Mark completed <ChevronRight size={13} />
                          </button>
                        )}
                      </>
                    )}

                    {appt.appointment_id && (
                      <span className="font-mono-ui text-[9px] uppercase tracking-[.08em] text-[hsl(var(--muted-foreground))] hidden sm:block">
                        {appt.appointment_id}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
