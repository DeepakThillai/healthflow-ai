import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
  EmptyState,
  ErrorState,
  Inbox,
  LoadingState,
  PageIntro,
  SectionHeading,
  StatusPill,
} from '@/components/healthflow-ui';
import { referralApi, opsApi, type Referral } from '@/lib/api';

type FilterStatus = 'all' | Referral['status'];

const STATUS_OPTIONS: { key: FilterStatus; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pending_specialist_assignment', label: 'Pending assign' },
  { key: 'awaiting_documentation', label: 'Awaiting docs' },
  { key: 'awaiting_patient_confirmation', label: 'Patient confirm' },
  { key: 'ready_for_scheduling', label: 'Ready to schedule' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'completed', label: 'Completed' },
];

// ─── Action Panel ─────────────────────────────────────────────────────────────
function ActionPanel({ referral, onClose }: { referral: Referral; onClose: () => void }) {
  const queryClient = useQueryClient();
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['referral-list'] });
    queryClient.invalidateQueries({ queryKey: ['ops-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['ops-queue'] });
    onClose();
  };

  const [doctorId, setDoctorId] = useState('');
  const [notes, setNotes] = useState('');
  const [slotId, setSlotId] = useState('');
  const [outcome, setOutcome] = useState('');
  const [error, setError] = useState('');

  const assignMut = useMutation({
    mutationFn: () => referralApi.assign(referral.referral_id, { doctor_id: doctorId }),
    onSuccess: invalidate,
    onError: (e) => setError(e instanceof Error ? e.message : 'Error'),
  });
  const approveMut = useMutation({
    mutationFn: () => referralApi.approve(referral.referral_id, { notes: notes || undefined }),
    onSuccess: invalidate,
    onError: (e) => setError(e instanceof Error ? e.message : 'Error'),
  });
  const confirmMut = useMutation({
    mutationFn: () => referralApi.confirm(referral.referral_id),
    onSuccess: invalidate,
    onError: (e) => setError(e instanceof Error ? e.message : 'Error'),
  });
  const scheduleMut = useMutation({
    mutationFn: () => referralApi.schedule(referral.referral_id, { slot_id: slotId }),
    onSuccess: invalidate,
    onError: (e) => setError(e instanceof Error ? e.message : 'Error'),
  });
  const completeMut = useMutation({
    mutationFn: () => referralApi.complete(referral.referral_id, { notes: outcome || undefined }),
    onSuccess: invalidate,
    onError: (e) => setError(e instanceof Error ? e.message : 'Error'),
  });

  // Available slots for the target department
  const slotsQ = useQuery({
    queryKey: ['ops-slots', referral.target_department],
    queryFn: opsApi.getSlots(referral.target_department),
    enabled: referral.status === 'ready_for_scheduling',
  });

  // Doctors for the department
  const doctorsQ = useQuery({
    queryKey: ['ops-doctors'],
    queryFn: opsApi.getDoctors,
    enabled: referral.status === 'pending_specialist_assignment',
  });

  const deptDoctors = (doctorsQ.data ?? []).filter((d) => d.department === referral.target_department);
  const availableSlots = (slotsQ.data ?? []).filter((s) => s.status === 'available');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--foreground)/.35)] p-4"
      data-testid="modal-referral-action"
    >
      <div className="surface w-full max-w-lg rounded-2xl p-6 shadow-2xl animate-rise overflow-y-auto max-h-[90vh]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono-ui text-[10px] uppercase tracking-[.1em] text-[hsl(var(--muted-foreground))]">
              {referral.referral_id}
            </p>
            <h2 className="mt-1 font-display text-xl font-extrabold tracking-[-.04em]">
              {referral.target_department}
            </h2>
            <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">{referral.reason}</p>
          </div>
          <StatusPill status={referral.status} />
        </div>

        {error && (
          <div className="mt-3 rounded-xl bg-[hsl(var(--destructive)/.1)] px-4 py-3 text-xs font-semibold text-[hsl(var(--destructive))]">
            {error}
          </div>
        )}

        <div className="mt-5 space-y-4">
          {/* Step 1 — assign specialist */}
          {referral.status === 'pending_specialist_assignment' && (
            <>
              <label className="block">
                <span className="eyebrow mb-2 block">Assign specialist</span>
                {doctorsQ.isLoading ? (
                  <div className="h-11 animate-pulse rounded-xl bg-[hsl(var(--muted))]" />
                ) : (
                  <select
                    value={doctorId}
                    onChange={(e) => setDoctorId(e.target.value)}
                    data-testid="select-assign-doctor"
                    className="focus-ring h-11 w-full rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 text-sm outline-none"
                  >
                    <option value="">— Select doctor —</option>
                    {deptDoctors.map((d) => (
                      <option key={d.doctor_id} value={d.doctor_id}>
                        {d.name} · {d.organization_name}
                      </option>
                    ))}
                  </select>
                )}
              </label>
              <button
                type="button"
                disabled={!doctorId || assignMut.isPending}
                onClick={() => assignMut.mutate()}
                data-testid="button-assign-specialist"
                className="focus-ring w-full rounded-xl bg-[hsl(var(--primary))] py-3 text-xs font-bold text-[hsl(var(--primary-foreground))] disabled:opacity-55"
              >
                {assignMut.isPending ? 'Assigning…' : 'Assign specialist'}
              </button>
            </>
          )}

          {/* Step 2 — approve documentation */}
          {referral.status === 'awaiting_documentation' && (
            <>
              <label className="block">
                <span className="eyebrow mb-2 block">Documentation notes</span>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Add documentation notes (optional)"
                  data-testid="textarea-approve-notes"
                  className="focus-ring w-full resize-none rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 py-2.5 text-sm outline-none"
                />
              </label>
              <button
                type="button"
                disabled={approveMut.isPending}
                onClick={() => approveMut.mutate()}
                data-testid="button-approve-docs"
                className="focus-ring w-full rounded-xl bg-[hsl(var(--primary))] py-3 text-xs font-bold text-[hsl(var(--primary-foreground))] disabled:opacity-55"
              >
                {approveMut.isPending ? 'Approving…' : 'Approve documentation'}
              </button>
            </>
          )}

          {/* Step 3 — confirm patient */}
          {referral.status === 'awaiting_patient_confirmation' && (
            <>
              <p className="rounded-xl bg-[hsl(var(--muted)/.7)] px-4 py-3 text-xs leading-5">
                Mark that the patient has been informed and has confirmed. Specialist:{' '}
                <span className="font-bold">{referral.specialist_name ?? 'TBD'}</span>.
              </p>
              <button
                type="button"
                disabled={confirmMut.isPending}
                onClick={() => confirmMut.mutate()}
                data-testid="button-confirm-patient"
                className="focus-ring w-full rounded-xl bg-[hsl(var(--primary))] py-3 text-xs font-bold text-[hsl(var(--primary-foreground))] disabled:opacity-55"
              >
                {confirmMut.isPending ? 'Confirming…' : 'Confirm patient'}
              </button>
            </>
          )}

          {/* Step 4 — schedule */}
          {referral.status === 'ready_for_scheduling' && (
            <>
              <label className="block">
                <span className="eyebrow mb-2 block">Select a slot</span>
                {slotsQ.isLoading ? (
                  <div className="h-11 animate-pulse rounded-xl bg-[hsl(var(--muted))]" />
                ) : availableSlots.length === 0 ? (
                  <p className="rounded-xl bg-[hsl(var(--destructive)/.07)] px-4 py-3 text-xs text-[hsl(var(--destructive))]">
                    No available slots for {referral.target_department}.
                  </p>
                ) : (
                  <select
                    value={slotId}
                    onChange={(e) => setSlotId(e.target.value)}
                    data-testid="select-schedule-slot"
                    className="focus-ring h-11 w-full rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 text-sm outline-none"
                  >
                    <option value="">— Select slot —</option>
                    {availableSlots.map((s) => (
                      <option key={s.slot_id} value={s.slot_id}>
                        {s.slot_id} · {s.date} {s.time} · {s.doctor_name}
                      </option>
                    ))}
                  </select>
                )}
              </label>
              <button
                type="button"
                disabled={!slotId || scheduleMut.isPending || availableSlots.length === 0}
                onClick={() => scheduleMut.mutate()}
                data-testid="button-schedule-referral"
                className="focus-ring w-full rounded-xl bg-[hsl(var(--primary))] py-3 text-xs font-bold text-[hsl(var(--primary-foreground))] disabled:opacity-55"
              >
                {scheduleMut.isPending ? 'Scheduling…' : 'Schedule appointment'}
              </button>
            </>
          )}

          {/* Step 5 — complete */}
          {referral.status === 'scheduled' && (
            <>
              <label className="block">
                <span className="eyebrow mb-2 block">Outcome notes</span>
                <textarea
                  rows={3}
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  placeholder="Visit outcome (optional)"
                  data-testid="textarea-complete-notes"
                  className="focus-ring w-full resize-none rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 py-2.5 text-sm outline-none"
                />
              </label>
              <button
                type="button"
                disabled={completeMut.isPending}
                onClick={() => completeMut.mutate()}
                data-testid="button-complete-referral"
                className="focus-ring w-full rounded-xl bg-[hsl(var(--primary))] py-3 text-xs font-bold text-[hsl(var(--primary-foreground))] disabled:opacity-55"
              >
                {completeMut.isPending ? 'Completing…' : 'Complete referral'}
              </button>
            </>
          )}

          {referral.status === 'completed' && (
            <div className="rounded-xl bg-[hsl(164_47%_38%/.12)] px-4 py-3 text-xs font-semibold text-[hsl(164_47%_28%)]">
              This referral is completed. No further actions needed.
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          data-testid="button-close-action-panel"
          className="focus-ring mt-5 w-full rounded-xl border border-[hsl(var(--border))] py-3 text-xs font-bold"
        >
          Close
        </button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function OpsReferralQueue() {
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [selected, setSelected] = useState<Referral | null>(null);

  const referralsQ = useQuery({
    queryKey: ['referral-list', filter],
    queryFn: () => referralApi.list(filter !== 'all' ? filter : undefined),
  });

  if (referralsQ.isLoading) {
    return (
      <>
        <PageIntro eyebrow="Team workspace · referrals" title="The full referral queue." detail="Advance every referral through the 6-step lifecycle, one action at a time." />
        <LoadingState />
      </>
    );
  }

  if (referralsQ.isError) {
    return <ErrorState onRetry={() => referralsQ.refetch()} />;
  }

  const referrals = referralsQ.data ?? [];

  return (
    <>
      {selected && (
        <ActionPanel referral={selected} onClose={() => setSelected(null)} />
      )}

      <div className="space-y-8">
        <PageIntro
          eyebrow="Team workspace · referrals"
          title="The full referral queue."
          detail="Assign, approve, confirm, schedule, and complete referrals. Every change writes to the database."
        />

        <section className="surface rounded-2xl p-5 sm:p-7" data-testid="section-referral-queue">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <SectionHeading eyebrow="All referrals" title={`${referrals.length} referral${referrals.length !== 1 ? 's' : ''}`} />
            <div className="flex flex-wrap gap-1 rounded-xl bg-[hsl(var(--muted))] p-1">
              {STATUS_OPTIONS.slice(0, 4).map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  data-testid={`filter-${key}`}
                  className={`focus-ring rounded-lg px-3 py-2 text-[10px] font-bold capitalize transition ${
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
          <div className="mt-2 flex flex-wrap gap-1 px-1">
            {STATUS_OPTIONS.slice(4).map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                data-testid={`filter-${key}`}
                className={`focus-ring rounded-lg px-3 py-2 text-[10px] font-bold capitalize transition ${
                  filter === key
                    ? 'bg-[hsl(var(--card))] text-[hsl(var(--foreground))] shadow-sm'
                    : 'text-[hsl(var(--muted-foreground))]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {referrals.length === 0 ? (
            <div className="mt-6">
              <EmptyState title="No referrals in this view" detail="Change the filter above or check back later." icon={Inbox} />
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              {referrals.map((r, idx) => {
                const canAct = r.status !== 'completed';
                return (
                  <div
                    key={r.referral_id}
                    className="flex flex-col gap-4 rounded-xl border border-[hsl(var(--border))] p-4 sm:flex-row sm:items-center sm:justify-between"
                    style={{ animationDelay: `${idx * 30}ms` }}
                    data-testid={`row-referral-${r.referral_id}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-ui text-[10px] font-bold uppercase tracking-[.1em] text-[hsl(var(--muted-foreground))]">
                          {r.referral_id}
                        </span>
                        <StatusPill status={r.status} />
                      </div>
                      <p className="mt-1 font-bold">{r.target_department}</p>
                      <p className="mt-0.5 text-xs text-[hsl(var(--muted-foreground))]">
                        {r.patient_id} · {r.reason.length > 60 ? r.reason.slice(0, 60) + '…' : r.reason}
                      </p>
                      {r.specialist_name && (
                        <p className="mt-1 text-[10px] font-semibold text-[hsl(var(--foreground)/.65)]">
                          Specialist: {r.specialist_name}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-[hsl(var(--muted-foreground))]">
                        {r.updated_at?.slice(0, 10) ?? '—'}
                      </span>
                      {canAct && (
                        <button
                          type="button"
                          onClick={() => setSelected(r)}
                          data-testid={`button-action-${r.referral_id}`}
                          className="focus-ring inline-flex items-center gap-1 rounded-lg bg-[hsl(var(--foreground))] px-3 py-2 text-[11px] font-bold text-[hsl(var(--background))]"
                        >
                          Take action <ChevronRight size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
