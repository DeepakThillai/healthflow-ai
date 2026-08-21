// ─── Base ─────────────────────────────────────────────────────────────────────
const BASE = '/api';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = localStorage.getItem('hf_token');
  const res = await fetch(`${BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { detail?: string }).detail ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

function get<T>(path: string) {
  return () => request<T>(path);
}

function post<TBody, TResponse>(path: string, body: TBody): Promise<TResponse> {
  return request<TResponse>(path, { method: 'POST', body: JSON.stringify(body) });
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface AuthUser {
  user_id: string;
  email: string;
  name: string;
  patient_id: string;
  created_at: string;
}

export interface AuthStaff {
  staff_id: string;
  email: string;
  name: string;
  role: string;
  org_id: string | null;
  created_at: string;
}

export interface Condition {
  condition: string;
  department: string;
  status: 'active' | 'managed';
}

export interface CurrentCare {
  organization_id?: string;
  organization_name?: string;
  department?: string;
  doctor_id?: string;
  doctor_name?: string;
}

export interface Patient {
  patient_id: string;
  name: string;
  age: number;
  gender: string;
  conditions: Condition[];
  current_care: CurrentCare;
  appointments: string[];
}

export interface Appointment {
  slot_id: string;
  appointment_id: string | null;
  doctor_id: string;
  doctor_name: string;
  doctor_rating: number | null;   // rating of the doctor at time of booking
  patient_rating: number | null;  // star rating submitted by patient (1-5), null = not rated yet
  organization_id: string;
  organization_name: string;
  department: string;
  date: string;
  time: string;
  status: 'available' | 'confirmed' | 'completed' | 'cancelled';
  patient_id: string | null;
  referral_id: string | null;
}

export interface Referral {
  referral_id: string;
  patient_id: string;
  target_department: string;
  reason: string;
  status:
    | 'pending_specialist_assignment'
    | 'awaiting_documentation'
    | 'awaiting_patient_confirmation'
    | 'ready_for_scheduling'
    | 'scheduled'
    | 'completed';
  specialist_id: string | null;
  specialist_name: string | null;
  slot_id: string | null;
  appointment_id: string | null;
  documentation_notes: string | null;
  patient_confirmed_at: string | null;
  outcome_notes: string | null;
  organization_id: string;
  created_at: string | null | undefined;
  updated_at: string | null | undefined;
}

export interface Followup {
  followup_id: string;
  patient_id: string;
  appointment_id: string | null;
  assigned_to: string;
  due_date: string;
  status: 'pending' | 'completed';
  notes: string | null;
}

export interface HumanReviewTask {
  task_id: string;
  type: string;
  patient_id: string;
  request: string;
  reason: string;
  status: 'pending' | 'resolved';
  assigned_to: null;
  outcome: string | null;
}

export interface Doctor {
  doctor_id: string;
  name: string;
  specialization: string;
  department: string;
  organization_id: string;
  organization_name: string;
  appointment_duration_minutes: number;
  rating: number | null;
  total_ratings: number | null;
}

export interface Organization {
  organization_id: string;
  name: string;
  type: string;
  departments: string[];
  operating_hours: string;
}

export interface AgentRequest {
  message: string;
}

export interface AgentResponseAction {
  type: string;
  status: string;
}

export interface AgentResponsePathway {
  department?: string | null;
  service?: string | null;
  reason?: string | null;
}

export interface AgentResponseIntent {
  type?: string;
  confidence?: number;
}

export interface AgentResponse {
  success?: boolean;
  message: string;
  /** Intent classification from the pipeline */
  intent?: AgentResponseIntent | string;
  department?: string;
  /** Available slots returned when action is find_appointment */
  available_slots?: Appointment[];
  /** Legacy field — same as available_slots */
  slots?: Appointment[];
  /** Pathway object from decision engine */
  pathway?: AgentResponsePathway | string | null;
  /** Action object from orchestrator: {type, status} */
  action?: AgentResponseAction | string | null;
  requires_human?: boolean;
  breakdown?: string[];
  source_label?: string;
  /** Safety result from safety_engine */
  safety?: { status: string; requires_human: boolean; reason: string | null };
  /** Existing appointment if one is already confirmed */
  existing_appointment?: Record<string, string | null>;
}

export interface BookSlotRequest {
  slot_id: string;
}

export interface CreateReferralRequest {
  department: string;
  reason: string;
}

export interface OpsQueueSummary {
  counts: Record<string, number>;
  total_pending: number;
  summary: string;
}

export interface OpsDashboard {
  total_patients: number;
  total_appointments: number;
  confirmed_appointments: number;
  available_slots: number;
  pending_referrals: number;
  total_referrals: number;
  pending_reviews: number;
}

export interface ResolveTaskRequest {
  outcome: string;
}

export interface AssignSpecialistRequest {
  doctor_id: string;
}

export interface ApproveReferralRequest {
  notes?: string;
}

export interface ScheduleReferralRequest {
  slot_id: string;
}

export interface CompleteReferralRequest {
  notes?: string;
}

// ─── Auth endpoints ───────────────────────────────────────────────────────────
export const authApi = {
  patientSignin: (body: { email: string; password: string }) =>
    post<typeof body, { token: string; user: AuthUser }>('/auth/patient/signin', body),

  patientSignup: (body: { name: string; email: string; age: number; gender: string; password: string }) =>
    post<typeof body, { token: string; user: AuthUser }>('/auth/patient/signup', body),

  staffSignin: (body: { email: string; password: string }) =>
    post<typeof body, { token: string; staff: AuthStaff }>('/auth/staff/signin', body),

  staffSignup: (body: { name: string; email: string; password: string; registration_code: string; org_id?: string }) =>
    post<typeof body, { token: string; staff: AuthStaff }>('/auth/staff/signup', body),
};

// ─── Patient endpoints ────────────────────────────────────────────────────────
export const patientApi = {
  getProfile: get<Patient>('/patient/profile'),
  getAppointments: get<Appointment[]>('/patient/appointments'),
  getFollowups: get<Followup[]>('/patient/followups'),
  getReferrals: get<Referral[]>('/patient/referrals'),

  sendRequest: (body: AgentRequest) =>
    post<AgentRequest, AgentResponse>('/patient/request', body),

  bookSlot: (slot_id: string) =>
    post<Record<string, never>, { success: boolean; appointment: Appointment }>('/patient/book/' + slot_id, {}),

  createReferral: (body: CreateReferralRequest) =>
    post<CreateReferralRequest, Referral>('/patient/refer', body),

  rateAppointment: (slot_id: string, rating: number) =>
    post<{ rating: number }, { success: boolean; slot_id: string; patient_rating: number; doctor_new_rating: number; doctor_total_ratings: number }>(
      `/patient/appointments/${slot_id}/rate`,
      { rating },
    ),
};

// ─── Ops endpoints ────────────────────────────────────────────────────────────
export const opsApi = {
  getDashboard: get<OpsDashboard>('/ops/dashboard'),
  getQueue: get<OpsQueueSummary>('/ops/queue'),
  getReviews: get<HumanReviewTask[]>('/ops/reviews'),
  getPatients: get<Patient[]>('/ops/patients'),
  getPatient: (id: string) => () => request<Patient>(`/ops/patients/${id}`),
  getDoctors: get<Doctor[]>('/ops/doctors'),
  getSlots: (dept: string) => () => request<Appointment[]>(`/ops/slots/${encodeURIComponent(dept)}`),

  listAppointments: (apptStatus?: string) =>
    request<Appointment[]>(`/ops/appointments${apptStatus ? `?status=${apptStatus}` : ''}`),

  completeAppointment: (slot_id: string) =>
    post<Record<string, never>, { success: boolean; appointment: Appointment }>(`/ops/appointments/${slot_id}/complete`, {}),

  resolveReview: (task_id: string, body: ResolveTaskRequest) =>
    post<ResolveTaskRequest, { success: boolean }>(`/ops/reviews/${task_id}/resolve`, body),
};

// ─── Referral endpoints ───────────────────────────────────────────────────────
export const referralApi = {
  list: (status?: string) =>
    request<Referral[]>(`/referrals${status ? `?status=${status}` : ''}`),

  get: (ref_id: string) => () => request<Referral>(`/referrals/${ref_id}`),

  assign: (ref_id: string, body: AssignSpecialistRequest) =>
    post<AssignSpecialistRequest, Referral>(`/referrals/${ref_id}/assign`, body),

  approve: (ref_id: string, body: ApproveReferralRequest) =>
    post<ApproveReferralRequest, Referral>(`/referrals/${ref_id}/approve`, body),

  confirm: (ref_id: string) =>
    post<Record<string, never>, Referral>(`/referrals/${ref_id}/confirm`, {}),

  schedule: (ref_id: string, body: ScheduleReferralRequest) =>
    post<ScheduleReferralRequest, Referral>(`/referrals/${ref_id}/schedule`, body),

  complete: (ref_id: string, body: CompleteReferralRequest) =>
    post<CompleteReferralRequest, Referral>(`/referrals/${ref_id}/complete`, body),
};
