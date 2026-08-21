import { useState } from 'react';
import { useLocation } from 'wouter';
import { HeartPulse, ShieldCheck, ArrowRight, Users, User } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { authApi } from '@/lib/api';

type Mode = 'choose' | 'patient-signin' | 'patient-signup' | 'ops-signin' | 'ops-signup';

export default function Landing() {
  const [mode, setMode] = useState<Mode>('choose');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { signInPatient, signInStaff } = useAuth();
  const [, navigate] = useLocation();

  // form fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('male');
  const [regCode, setRegCode] = useState('');
  const [orgId, setOrgId] = useState('');

  const reset = () => {
    setError('');
    setEmail('');
    setPassword('');
    setName('');
    setAge('');
    setGender('male');
    setRegCode('');
    setOrgId('');
  };

  const go = (m: Mode) => { reset(); setMode(m); };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'patient-signin') {
        const res = await authApi.patientSignin({ email, password });
        signInPatient(res.token, res.user);
        navigate('/patient');
      } else if (mode === 'patient-signup') {
        const res = await authApi.patientSignup({ name, email, age: Number(age), gender, password });
        signInPatient(res.token, res.user);
        navigate('/patient');
      } else if (mode === 'ops-signin') {
        const res = await authApi.staffSignin({ email, password });
        signInStaff(res.token, res.staff);
        navigate('/ops');
      } else if (mode === 'ops-signup') {
        const res = await authApi.staffSignup({ name, email, password, registration_code: regCode, org_id: orgId || undefined });
        signInStaff(res.token, res.staff);
        navigate('/ops');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  // ── Role chooser ───────────────────────────────────────────────────────────
  if (mode === 'choose') {
    return (
      <div className="min-h-screen page-grid flex flex-col items-center justify-center px-4 py-12">
        <div className="animate-rise w-full max-w-lg">
          {/* Brand */}
          <div className="mb-10 flex flex-col items-center gap-3 text-center">
            <div className="relative grid size-14 place-items-center rounded-[16px] bg-[hsl(var(--sidebar))] text-[hsl(var(--sidebar-primary))] shadow-[0_12px_30px_hsl(215_34%_18%/.18)]">
              <HeartPulse size={26} strokeWidth={2.2} />
              <span className="absolute -right-1 -top-1 size-3 rounded-full bg-[hsl(var(--accent))]" />
            </div>
            <div>
              <h1 className="font-display text-4xl font-extrabold tracking-[-.055em]">HealthFlow AI</h1>
              <p className="mt-2 text-sm text-[hsl(var(--muted-foreground))]">
                Intelligent healthcare navigation and operations
              </p>
            </div>
          </div>

          <div className="surface glass-line rounded-[24px] p-8">
            <p className="eyebrow mb-6 text-center">Who are you signing in as?</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => go('patient-signin')}
                data-testid="btn-choose-patient"
                className="focus-ring group flex flex-col gap-4 rounded-2xl border-2 border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 text-left transition hover:border-[hsl(var(--primary)/.5)] hover:-translate-y-0.5"
              >
                <div className="grid size-11 place-items-center rounded-xl bg-[hsl(var(--primary)/.1)] text-[hsl(var(--primary))]">
                  <User size={20} />
                </div>
                <div>
                  <p className="font-display text-lg font-extrabold">Patient</p>
                  <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
                    View appointments, referrals, and care journey
                  </p>
                </div>
                <ArrowRight size={16} className="text-[hsl(var(--muted-foreground))] transition group-hover:translate-x-1 group-hover:text-[hsl(var(--primary))]" />
              </button>

              <button
                type="button"
                onClick={() => go('ops-signin')}
                data-testid="btn-choose-ops"
                className="focus-ring group flex flex-col gap-4 rounded-2xl border-2 border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 text-left transition hover:border-[hsl(var(--primary)/.5)] hover:-translate-y-0.5"
              >
                <div className="grid size-11 place-items-center rounded-xl bg-[hsl(var(--accent)/.2)] text-[hsl(var(--accent-foreground))]">
                  <Users size={20} />
                </div>
                <div>
                  <p className="font-display text-lg font-extrabold">Operations staff</p>
                  <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
                    Manage referrals, reviews, and clinic flow
                  </p>
                </div>
                <ArrowRight size={16} className="text-[hsl(var(--muted-foreground))] transition group-hover:translate-x-1 group-hover:text-[hsl(var(--primary))]" />
              </button>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-[hsl(var(--muted-foreground))]">
            <ShieldCheck size={13} className="text-[hsl(var(--primary))]" />
            Clinical decisions remain with your care team
          </div>
        </div>
      </div>
    );
  }

  // ── Auth forms ─────────────────────────────────────────────────────────────
  const isPatient = mode.startsWith('patient');
  const isSignup = mode.endsWith('signup');

  const title = isPatient
    ? isSignup ? 'Create patient account' : 'Patient sign in'
    : isSignup ? 'Staff registration' : 'Operations sign in';

  const switchLabel = isSignup ? 'Already have an account?' : "Don't have an account?";
  const switchMode: Mode = isPatient
    ? isSignup ? 'patient-signin' : 'patient-signup'
    : isSignup ? 'ops-signin' : 'ops-signup';

  // Demo hint for patient sign-in
  const showDemo = mode === 'patient-signin';

  return (
    <div className="min-h-screen page-grid flex flex-col items-center justify-center px-4 py-12">
      <div className="animate-rise w-full max-w-md">
        {/* Back */}
        <button
          type="button"
          onClick={() => go('choose')}
          className="focus-ring mb-6 flex items-center gap-2 text-xs font-semibold text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
        >
          ← Back to role selection
        </button>

        <div className="surface glass-line rounded-[24px] p-8">
          <div className="mb-6 flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-[hsl(var(--sidebar))] text-[hsl(var(--sidebar-primary))]">
              <HeartPulse size={18} />
            </div>
            <div>
              <p className="eyebrow">{isPatient ? 'Patient space' : 'Team workspace'}</p>
              <h1 className="font-display text-xl font-extrabold tracking-[-.04em]">{title}</h1>
            </div>
          </div>

          {showDemo && (
            <div className="mb-5 rounded-xl bg-[hsl(var(--accent)/.2)] px-4 py-3 text-xs text-[hsl(var(--accent-foreground))]">
              <span className="font-bold">Demo:</span> use{' '}
              <code className="font-mono-ui">pat001@demo.healthcare</code> /{' '}
              <code className="font-mono-ui">demo1234</code>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl bg-[hsl(var(--destructive)/.1)] px-4 py-3 text-xs font-semibold text-[hsl(var(--destructive))]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignup && (
              <label className="block">
                <span className="eyebrow mb-2 block">Full name</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="focus-ring h-11 w-full rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 text-sm outline-none"
                />
              </label>
            )}

            <label className="block">
              <span className="eyebrow mb-2 block">Email address</span>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="focus-ring h-11 w-full rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 text-sm outline-none"
              />
            </label>

            {isSignup && isPatient && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="eyebrow mb-2 block">Age</span>
                  <input
                    required
                    type="number"
                    min={1}
                    max={120}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="35"
                    className="focus-ring h-11 w-full rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 text-sm outline-none"
                  />
                </label>
                <label className="block">
                  <span className="eyebrow mb-2 block">Gender</span>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="focus-ring h-11 w-full rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 text-sm outline-none"
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </label>
              </div>
            )}

            <label className="block">
              <span className="eyebrow mb-2 block">Password</span>
              <input
                required
                type="password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSignup ? 'Min 8 characters' : '••••••••'}
                className="focus-ring h-11 w-full rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 text-sm outline-none"
              />
            </label>

            {mode === 'ops-signup' && (
              <>
                <label className="block">
                  <span className="eyebrow mb-2 block">Registration code</span>
                  <input
                    required
                    value={regCode}
                    onChange={(e) => setRegCode(e.target.value)}
                    placeholder="ops-secret-2026"
                    className="focus-ring h-11 w-full rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 text-sm outline-none"
                  />
                </label>
                <label className="block">
                  <span className="eyebrow mb-2 block">Organisation ID (optional)</span>
                  <input
                    value={orgId}
                    onChange={(e) => setOrgId(e.target.value)}
                    placeholder="ORG-001"
                    className="focus-ring h-11 w-full rounded-xl border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-3 text-sm outline-none"
                  />
                </label>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              data-testid="btn-submit-auth"
              className="focus-ring mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[hsl(var(--primary))] px-4 py-3 text-sm font-bold text-[hsl(var(--primary-foreground))] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-55"
            >
              {loading ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}
              {!loading && <ArrowRight size={16} />}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[hsl(var(--muted-foreground))]">
            {switchLabel}{' '}
            <button
              type="button"
              onClick={() => go(switchMode)}
              className="font-bold text-[hsl(var(--primary))] hover:underline"
            >
              {isSignup ? 'Sign in' : 'Sign up'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
