import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ClipboardCheck,
  EmptyState,
  ErrorState,
  LoadingState,
  PageIntro,
  SectionHeading,
  StatusPill,
} from '@/components/healthflow-ui';
import { opsApi, type HumanReviewTask } from '@/lib/api';

function ReviewCard({ task, onResolve }: { task: HumanReviewTask; onResolve: (id: string, outcome: string) => void }) {
  const [outcome, setOutcome] = useState('');
  const [open, setOpen] = useState(false);
  const isPending = task.status === 'pending';

  return (
    <div
      className="surface rounded-2xl p-5 sm:p-6 animate-rise"
      data-testid={`card-review-${task.task_id}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-ui text-[10px] font-bold uppercase tracking-[.1em] text-[hsl(var(--muted-foreground))]">
              {task.task_id}
            </span>
            <StatusPill status={task.status} tone={isPending ? 'amber' : 'green'} />
            <span className="rounded-full bg-[hsl(var(--muted))] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[.06em]">
              {task.type}
            </span>
          </div>
          <p className="mt-2 text-xs font-semibold text-[hsl(var(--muted-foreground))]">Patient: {task.patient_id}</p>

          <div className="mt-4 rounded-xl bg-[hsl(var(--muted)/.5)] px-4 py-3">
            <p className="eyebrow mb-1.5">Patient request</p>
            <p className="text-xs leading-5">"{task.request}"</p>
          </div>

          <div className="mt-3 rounded-xl border border-[hsl(3_64%_52%/.2)] bg-[hsl(3_64%_52%/.07)] px-4 py-3">
            <p className="eyebrow mb-1.5 text-[hsl(3_64%_42%)]">Escalation reason</p>
            <p className="text-xs leading-5 text-[hsl(3_64%_35%)]">{task.reason}</p>
          </div>

          {task.outcome && (
            <div className="mt-3 rounded-xl bg-[hsl(164_47%_38%/.1)] px-4 py-3">
              <p className="eyebrow mb-1.5 text-[hsl(164_47%_35%)]">Resolution</p>
              <p className="text-xs leading-5 text-[hsl(164_47%_28%)]">{task.outcome}</p>
            </div>
          )}
        </div>

        {isPending && (
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setOpen((p) => !p)}
              data-testid={`button-resolve-toggle-${task.task_id}`}
              className="focus-ring inline-flex items-center gap-2 rounded-xl bg-[hsl(var(--foreground))] px-4 py-2.5 text-xs font-bold text-[hsl(var(--background))] hover:opacity-85"
            >
              {open ? 'Cancel' : 'Resolve'}
            </button>
          </div>
        )}
      </div>

      {open && isPending && (
        <div className="mt-5 animate-rise border-t border-[hsl(var(--border))] pt-5">
          <label className="block">
            <span className="eyebrow mb-2 block">Resolution outcome</span>
            <textarea
              rows={3}
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              placeholder="Describe what action was taken (e.g. 'Reviewed, booked manually by ops team')"
              data-testid={`textarea-outcome-${task.task_id}`}
              className="focus-ring w-full resize-none rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 py-2.5 text-sm outline-none"
            />
          </label>
          <button
            type="button"
            disabled={!outcome.trim()}
            onClick={() => { onResolve(task.task_id, outcome); setOpen(false); }}
            data-testid={`button-confirm-resolve-${task.task_id}`}
            className="focus-ring mt-3 w-full rounded-xl bg-[hsl(var(--primary))] py-3 text-xs font-bold text-[hsl(var(--primary-foreground))] disabled:opacity-55"
          >
            Submit resolution
          </button>
        </div>
      )}
    </div>
  );
}

export default function OpsHumanReview() {
  const queryClient = useQueryClient();
  const [showResolved, setShowResolved] = useState(false);

  const reviewsQ = useQuery({
    queryKey: ['ops-reviews'],
    queryFn: opsApi.getReviews,
  });

  const resolveMut = useMutation({
    mutationFn: ({ id, outcome }: { id: string; outcome: string }) =>
      opsApi.resolveReview(id, { outcome }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ops-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['ops-dashboard'] });
    },
  });

  if (reviewsQ.isLoading) {
    return (
      <>
        <PageIntro eyebrow="Team workspace · reviews" title="Human review queue." detail="Patient escalations that the AI agent flagged for human assessment." />
        <LoadingState />
      </>
    );
  }

  if (reviewsQ.isError) {
    return <ErrorState onRetry={() => reviewsQ.refetch()} />;
  }

  const all = reviewsQ.data ?? [];
  const pending = all.filter((t) => t.status === 'pending');
  const resolved = all.filter((t) => t.status === 'resolved');
  const shown = showResolved ? all : pending;

  return (
    <div className="space-y-8">
      <PageIntro
        eyebrow="Team workspace · reviews"
        title="Human review queue."
        detail="These requests were escalated by the Care Agent because they require clinical or operational judgment."
      />

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 animate-rise">
        <div className="surface glass-line rounded-2xl p-5">
          <p className="eyebrow">Pending</p>
          <p className="mt-4 font-display text-3xl font-extrabold tracking-[-.05em] text-[hsl(28_60%_32%)]">{pending.length}</p>
          <p className="mt-1 text-[11px] text-[hsl(var(--muted-foreground))]">Awaiting resolution</p>
        </div>
        <div className="surface glass-line rounded-2xl p-5">
          <p className="eyebrow">Resolved</p>
          <p className="mt-4 font-display text-3xl font-extrabold tracking-[-.05em] text-[hsl(164_47%_30%)]">{resolved.length}</p>
          <p className="mt-1 text-[11px] text-[hsl(var(--muted-foreground))]">Completed reviews</p>
        </div>
        <div className="surface glass-line rounded-2xl p-5 col-span-2 sm:col-span-1">
          <p className="eyebrow">Total escalations</p>
          <p className="mt-4 font-display text-3xl font-extrabold tracking-[-.05em]">{all.length}</p>
          <p className="mt-1 text-[11px] text-[hsl(var(--muted-foreground))]">All time</p>
        </div>
      </div>

      <section className="space-y-4" data-testid="section-review-list">
        <div className="flex items-center justify-between">
          <SectionHeading
            eyebrow={showResolved ? 'All reviews' : 'Pending only'}
            title={`${shown.length} escalation${shown.length !== 1 ? 's' : ''}`}
          />
          {resolved.length > 0 && (
            <button
              type="button"
              onClick={() => setShowResolved((p) => !p)}
              data-testid="button-toggle-resolved"
              className="focus-ring text-xs font-bold text-[hsl(var(--primary))]"
            >
              {showResolved ? 'Show pending only' : `Show all (${all.length})`}
            </button>
          )}
        </div>

        {shown.length === 0 ? (
          <EmptyState
            title="All clear"
            detail="No pending review tasks. Your patients' Care Agent escalations will appear here."
            icon={ClipboardCheck}
          />
        ) : (
          <div className="space-y-4">
            {shown.map((task) => (
              <ReviewCard
                key={task.task_id}
                task={task}
                onResolve={(id, outcome) => resolveMut.mutate({ id, outcome })}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
