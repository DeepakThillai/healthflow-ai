import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronRight,
  EmptyState,
  ErrorState,
  LoadingState,
  PageIntro,
  SectionHeading,
  StatusPill,
  Users,
} from '@/components/healthflow-ui';
import { opsApi, type Patient } from '@/lib/api';

function PatientDetail({ patient, onClose }: { patient: Patient; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--foreground)/.35)] p-4" data-testid="modal-patient-detail">
      <div className="surface w-full max-w-lg rounded-2xl p-6 shadow-2xl animate-rise overflow-y-auto max-h-[90vh]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono-ui text-[10px] uppercase tracking-[.1em] text-[hsl(var(--muted-foreground))]">
              {patient.patient_id}
            </p>
            <h2 className="mt-1 font-display text-xl font-extrabold tracking-[-.04em]">{patient.name}</h2>
            <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
              Age {patient.age} · {patient.gender}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="button-close-patient"
            className="focus-ring rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-xs font-bold"
          >
            Close
          </button>
        </div>

        {/* Conditions */}
        <div className="mt-5">
          <p className="eyebrow mb-3">Conditions</p>
          {patient.conditions.length === 0 ? (
            <p className="text-xs text-[hsl(var(--muted-foreground))]">No conditions recorded.</p>
          ) : (
            <div className="space-y-2">
              {patient.conditions.map((c) => (
                <div
                  key={c.condition}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[hsl(var(--border))] px-4 py-3"
                >
                  <div>
                    <p className="text-xs font-bold">{c.condition}</p>
                    <p className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{c.department}</p>
                  </div>
                  <StatusPill status={c.status} tone={c.status === 'active' ? 'amber' : 'green'} />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Current care */}
        {patient.current_care.department && (
          <div className="mt-5">
            <p className="eyebrow mb-3">Current care</p>
            <div className="rounded-xl bg-[hsl(var(--muted)/.6)] px-4 py-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="eyebrow mb-1">Doctor</p>
                  <p className="font-bold">{patient.current_care.doctor_name}</p>
                </div>
                <div>
                  <p className="eyebrow mb-1">Department</p>
                  <p className="font-bold">{patient.current_care.department}</p>
                </div>
                <div className="col-span-2">
                  <p className="eyebrow mb-1">Organisation</p>
                  <p className="font-bold">{patient.current_care.organization_name}</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Appointments count */}
        <div className="mt-5">
          <p className="eyebrow mb-3">Appointment history</p>
          <div className="rounded-xl bg-[hsl(var(--muted)/.6)] px-4 py-3 text-xs">
            <p className="font-bold">{patient.appointments.length} appointment{patient.appointments.length !== 1 ? 's' : ''} linked</p>
            {patient.appointments.length > 0 && (
              <p className="mt-1 font-mono-ui text-[10px] text-[hsl(var(--muted-foreground))]">
                {patient.appointments.slice(0, 3).join(', ')}{patient.appointments.length > 3 ? ` … +${patient.appointments.length - 3}` : ''}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OpsPatients() {
  const patientsQ = useQuery({ queryKey: ['ops-patients'], queryFn: opsApi.getPatients });
  const [selected, setSelected] = useState<Patient | null>(null);
  const [search, setSearch] = useState('');

  if (patientsQ.isLoading) {
    return (
      <>
        <PageIntro eyebrow="Team workspace · patients" title="Patient roster." detail="Every registered patient and their care status." />
        <LoadingState />
      </>
    );
  }

  if (patientsQ.isError) {
    return <ErrorState onRetry={() => patientsQ.refetch()} />;
  }

  const all = patientsQ.data ?? [];
  const filtered = search.trim()
    ? all.filter(
        (p) =>
          p.name.toLowerCase().includes(search.toLowerCase()) ||
          p.patient_id.toLowerCase().includes(search.toLowerCase()) ||
          p.conditions.some((c) => c.condition.toLowerCase().includes(search.toLowerCase())),
      )
    : all;

  return (
    <>
      {selected && <PatientDetail patient={selected} onClose={() => setSelected(null)} />}

      <div className="space-y-8">
        <PageIntro
          eyebrow="Team workspace · patients"
          title="Patient roster."
          detail={`${all.length} patients registered. Search by name, ID, or condition.`}
        />

        <section className="surface rounded-2xl p-5 sm:p-7" data-testid="section-patients-list">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <SectionHeading eyebrow="All patients" title={`${filtered.length} patient${filtered.length !== 1 ? 's' : ''}`} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, ID, or condition…"
              data-testid="input-search-patients"
              className="focus-ring h-10 w-full rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 text-sm outline-none sm:w-72"
            />
          </div>

          {filtered.length === 0 ? (
            <div className="mt-6">
              <EmptyState title="No patients found" detail="Try a different search term." icon={Users} />
            </div>
          ) : (
            <div className="mt-6 overflow-x-auto">
              <table className="w-full text-xs" aria-label="Patient roster">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {['Patient ID', 'Name', 'Age', 'Conditions', 'Department', 'Details'].map((h) => (
                      <th key={h} className="eyebrow px-3 py-3 text-left font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((p, i) => (
                    <tr
                      key={p.patient_id}
                      className="border-b border-[hsl(var(--border)/.5)] hover:bg-[hsl(var(--muted)/.4)]"
                      style={{ animationDelay: `${i * 20}ms` }}
                      data-testid={`row-patient-${p.patient_id}`}
                    >
                      <td className="px-3 py-3 font-mono-ui font-bold">{p.patient_id}</td>
                      <td className="px-3 py-3 font-semibold">{p.name}</td>
                      <td className="px-3 py-3 text-[hsl(var(--muted-foreground))]">{p.age}</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          {p.conditions.length === 0 ? (
                            <span className="text-[hsl(var(--muted-foreground))]">—</span>
                          ) : (
                            p.conditions.map((c) => (
                              <StatusPill key={c.condition} status={c.status} tone={c.status === 'active' ? 'amber' : 'green'} />
                            ))
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        {p.current_care.department ?? <span className="text-[hsl(var(--muted-foreground))]">—</span>}
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => setSelected(p)}
                          data-testid={`button-view-patient-${p.patient_id}`}
                          className="focus-ring inline-flex items-center gap-1 rounded-lg border border-[hsl(var(--border))] px-2.5 py-1.5 text-[10px] font-bold hover:border-[hsl(var(--primary)/.5)]"
                        >
                          View <ChevronRight size={11} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
