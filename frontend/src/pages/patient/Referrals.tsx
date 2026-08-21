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
import { patientApi, type Referral } from '@/lib/api';

const REFERRAL_STEPS: Record<string, string[]> = {
  pending_specialist_assignment: ['Referral created', 'Awaiting specialist', 'Documentation', 'Patient confirmation', 'Scheduling', 'Complete'],
  awaiting_documentation: ['Referral created', 'Specialist assigned', 'Awaiting documentation', 'Patient confirmation', 'Scheduling', 'Complete'],
  awaiting_patient_confirmation: ['Referral created', 'Specialist assigned', 'Documentation approved', 'Awaiting your confirmation', 'Scheduling', 'Complete'],
  ready_for_scheduling: ['Referral created', 'Specialist assigned', 'Documentation approved', 'Confirmed by you', 'Ready for scheduling', 'Complete'],
  scheduled: ['Referral created', 'Specialist assigned', 'Documentation approved', 'Confirmed by you', 'Appointment scheduled', 'Complete'],
  completed: ['Referral created', 'Specialist assigned', 'Documentation approved', 'Confirmed by you', 'Appointment attended', 'Completed'],
};

const STATUS_ORDER = [
  'pending_specialist_assignment',
  'awaiting_documentation',
  'awaiting_patient_confirmation',
  'ready_for_scheduling',
  'scheduled',
  'completed',
];

function ReferralDetail({ referral }: { referral: Referral }) {
  const idx = STATUS_ORDER.indexOf(referral.status);
  const steps = REFERRAL_STEPS[referral.status] ?? [];

  return (
    <div className="surface rounded-2xl p-5 sm:p-6 animate-rise" data-testid={`card-referral-${referral.referral_id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono-ui text-[10px] uppercase tracking-[.12em] text-[hsl(var(--muted-foreground))]">
            {referral.referral_id}
          </p>
          <h3 className="mt-1 font-display text-lg font-extrabold tracking-[-.03em]">
            {referral.target_department}
          </h3>
          <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">{referral.reason}</p>
        </div>
        <StatusPill status={referral.status} />
      </div>

      {/* Progress bar */}
      <div className="mt-5">
        <div className="mb-2 flex justify-between text-[10px] font-semibold text-[hsl(var(--muted-foreground))]">
          <span>Progress</span>
          <span>{idx + 1}/{steps.length}</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[hsl(var(--muted))]">
          <div
            className="h-full rounded-full bg-[hsl(var(--primary))] transition-all"
            style={{ width: `${Math.round(((idx + 1) / steps.length) * 100)}%` }}
          />
        </div>
        <div className="mt-4 flex gap-1.5 flex-wrap">
          {steps.map((step, i) => (
            <span
              key={step}
              className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[.06em] ${
                i < idx + 1
                  ? 'bg-[hsl(var(--primary)/.15)] text-[hsl(var(--primary))]'
                  : i === idx + 1
                    ? 'bg-[hsl(var(--accent)/.25)] text-[hsl(28_60%_32%)]'
                    : 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]'
              }`}
            >
              {step}
            </span>
          ))}
        </div>
      </div>

      {/* Detail grid */}
      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[hsl(var(--border))] pt-4 sm:grid-cols-3">
        {referral.specialist_name && (
          <div>
            <p className="eyebrow mb-1">Specialist</p>
            <p className="text-xs font-bold">{referral.specialist_name}</p>
          </div>
        )}
        {referral.patient_confirmed_at && (
          <div>
            <p className="eyebrow mb-1">Confirmed at</p>
            <p className="text-xs font-bold">{referral.patient_confirmed_at?.slice(0, 10) ?? '—'}</p>
          </div>
        )}
        {referral.appointment_id && (
          <div>
            <p className="eyebrow mb-1">Appointment ID</p>
            <p className="text-xs font-bold">{referral.appointment_id}</p>
          </div>
        )}
        <div>
          <p className="eyebrow mb-1">Created</p>
          <p className="text-xs font-bold">{referral.created_at?.slice(0, 10) ?? '—'}</p>
        </div>
        <div>
          <p className="eyebrow mb-1">Last updated</p>
          <p className="text-xs font-bold">{referral.updated_at?.slice(0, 10) ?? '—'}</p>
        </div>
      </div>

      {referral.documentation_notes && (
        <div className="mt-4 rounded-xl bg-[hsl(var(--muted)/.6)] px-4 py-3 text-xs text-[hsl(var(--foreground))]">
          <p className="eyebrow mb-1">Documentation notes</p>
          <p className="leading-5">{referral.documentation_notes}</p>
        </div>
      )}

      {referral.outcome_notes && (
        <div className="mt-3 rounded-xl bg-[hsl(164_47%_38%/.1)] px-4 py-3 text-xs text-[hsl(164_47%_28%)]">
          <p className="eyebrow mb-1 text-[hsl(164_47%_35%)]">Outcome</p>
          <p className="leading-5">{referral.outcome_notes}</p>
        </div>
      )}
    </div>
  );
}

// ─── Create-referral form ─────────────────────────────────────────────────────
const DEPARTMENTS = ['General Medicine', 'Cardiology', 'Endocrinology', 'Neurology'];

function CreateReferralForm({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [dept, setDept] = useState(DEPARTMENTS[0]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const mut = useMutation({
    mutationFn: () => patientApi.createReferral({ department: dept, reason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patient-referrals'] });
      onClose();
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'Something went wrong'),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--foreground)/.35)] p-4" data-testid="modal-create-referral">
      <div className="surface w-full max-w-md rounded-2xl p-6 shadow-2xl animate-rise">
        <h2 className="font-display text-xl font-extrabold tracking-[-.04em]">Request a referral</h2>
        <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
          Your care team will assign a specialist and guide you through the next steps.
        </p>

        {error && (
          <div className="mt-3 rounded-xl bg-[hsl(var(--destructive)/.1)] px-4 py-3 text-xs font-semibold text-[hsl(var(--destructive))]">
            {error}
          </div>
        )}

        <div className="mt-5 space-y-4">
          <label className="block">
            <span className="eyebrow mb-2 block">Department</span>
            <select
              value={dept}
              onChange={(e) => setDept(e.target.value)}
              data-testid="select-referral-dept"
              className="focus-ring h-11 w-full rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 text-sm outline-none"
            >
              {DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="eyebrow mb-2 block">Reason</span>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Briefly describe why you need a referral"
              data-testid="textarea-referral-reason"
              className="focus-ring w-full resize-none rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 py-2.5 text-sm outline-none"
            />
          </label>
        </div>

        <div className="mt-5 flex gap-2 justify-end">
          <button
            type="button"
            onClick={onClose}
            data-testid="button-cancel-referral"
            className="focus-ring rounded-xl border border-[hsl(var(--border))] px-4 py-2.5 text-xs font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!reason.trim() || mut.isPending}
            onClick={() => mut.mutate()}
            data-testid="button-submit-referral"
            className="focus-ring inline-flex items-center gap-2 rounded-xl bg-[hsl(var(--primary))] px-4 py-2.5 text-xs font-bold text-[hsl(var(--primary-foreground))] disabled:opacity-55"
          >
            {mut.isPending ? 'Creating…' : 'Create referral'} <ChevronRight size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function PatientReferrals() {
  const referralsQ = useQuery({
    queryKey: ['patient-referrals'],
    queryFn: patientApi.getReferrals,
  });

  const [showCreate, setShowCreate] = useState(false);
  const [filterDone, setFilterDone] = useState(false);

  if (referralsQ.isLoading) {
    return (
      <>
        <PageIntro eyebrow="Your care · referrals" title="Referrals, step by step." detail="Track every stage of your specialist referral in one clear view." />
        <LoadingState />
      </>
    );
  }

  if (referralsQ.isError) {
    return <ErrorState onRetry={() => referralsQ.refetch()} />;
  }

  const all = referralsQ.data ?? [];
  const shown = filterDone ? all : all.filter((r) => r.status !== 'completed');
  const completed = all.filter((r) => r.status === 'completed');

  return (
    <>
      {showCreate && <CreateReferralForm onClose={() => setShowCreate(false)} />}

      <div className="space-y-8">
        <PageIntro
          eyebrow="Your care · referrals"
          title="Referrals, step by step."
          detail="Track every stage of your specialist referral and see what comes next."
          action={
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              data-testid="button-new-referral"
              className="focus-ring inline-flex items-center gap-2 rounded-xl bg-[hsl(var(--foreground))] px-4 py-3 text-xs font-bold text-[hsl(var(--background))] transition hover:-translate-y-0.5"
            >
              Request referral <ChevronRight size={15} />
            </button>
          }
        />

        {all.length === 0 ? (
          <EmptyState
            title="No referrals yet"
            detail="When your care team creates a referral, it will appear here. You can also request one above."
            icon={Inbox}
          />
        ) : (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <SectionHeading eyebrow="Active" title={`${shown.length} referral${shown.length !== 1 ? 's' : ''} in progress`} />
              {completed.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterDone((p) => !p)}
                  data-testid="button-toggle-completed"
                  className="focus-ring text-xs font-bold text-[hsl(var(--primary))]"
                >
                  {filterDone ? 'Hide completed' : `Show ${completed.length} completed`}
                </button>
              )}
            </div>

            {shown.length === 0 && !filterDone && (
              <div className="rounded-xl bg-[hsl(var(--muted)/.6)] p-5 text-xs text-[hsl(var(--muted-foreground))]">
                No active referrals. Toggle to see completed ones.
              </div>
            )}

            <div className="space-y-4">
              {shown.map((r) => <ReferralDetail key={r.referral_id} referral={r} />)}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
