import { Route, Switch, Redirect, useLocation } from 'wouter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/lib/auth-context';
import { AppShell } from '@/components/healthflow-ui';
import { Toaster } from '@/components/ui/toaster';
import { ErrorBoundary } from '@/components/error-boundary';

// Pages
import Landing from '@/pages/auth/Landing';
import PatientHome from '@/pages/patient/Home';
import PatientAppointments from '@/pages/patient/Appointments';
import PatientReferrals from '@/pages/patient/Referrals';
import CareJourney from '@/pages/patient/CareJourney';
import OpsDashboard from '@/pages/ops/Dashboard';
import OpsReferralQueue from '@/pages/ops/ReferralQueue';
import OpsHumanReview from '@/pages/ops/HumanReview';
import OpsPatients from '@/pages/ops/Patients';
import OpsAppointments from '@/pages/ops/Appointments';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 30, // 30s
      retry: 1,
    },
  },
});

// ─── Guard wrappers ───────────────────────────────────────────────────────────
function PatientGuard({ children }: { children: React.ReactNode }) {
  const { session, signOut } = useAuth();
  const [, navigate] = useLocation();

  if (!session) return <Redirect to="/" />;
  if (session.mode !== 'patient') return <Redirect to="/ops" />;

  const handleSignOut = () => {
    signOut();
    queryClient.clear();
    navigate('/');
  };

  return (
    <AppShell
      mode="patient"
      userName={session.user?.name ?? 'Patient'}
      patientId={session.user?.patient_id}
      onSignOut={handleSignOut}
    >
      {children}
    </AppShell>
  );
}

function OpsGuard({ children }: { children: React.ReactNode }) {
  const { session, signOut } = useAuth();
  const [, navigate] = useLocation();

  if (!session) return <Redirect to="/" />;
  if (session.mode !== 'ops') return <Redirect to="/patient" />;

  const handleSignOut = () => {
    signOut();
    queryClient.clear();
    navigate('/');
  };

  return (
    <AppShell
      mode="ops"
      userName={session.staff?.name ?? 'Ops'}
      onSignOut={handleSignOut}
    >
      {children}
    </AppShell>
  );
}

function AuthRedirect() {
  const { session } = useAuth();
  const [location] = useLocation();
  if (!session) return null; // stay on landing
  if (session.mode === 'patient') return <Redirect to="/patient" />;
  if (session.mode === 'ops') return <Redirect to="/ops" />;
  return null;
}

// ─── Router ───────────────────────────────────────────────────────────────────
function AppRoutes() {
  return (
    <Switch>
      {/* Landing / auth */}
      <Route path="/">
        <AuthRedirect />
        <Landing />
      </Route>

      {/* Patient space */}
      <Route path="/patient">
        <PatientGuard><PatientHome /></PatientGuard>
      </Route>
      <Route path="/patient/appointments">
        <PatientGuard><PatientAppointments /></PatientGuard>
      </Route>
      <Route path="/patient/referrals">
        <PatientGuard><PatientReferrals /></PatientGuard>
      </Route>
      <Route path="/patient/care">
        <PatientGuard><CareJourney /></PatientGuard>
      </Route>

      {/* Ops workspace */}
      <Route path="/ops">
        <OpsGuard><OpsDashboard /></OpsGuard>
      </Route>
      <Route path="/ops/referrals">
        <OpsGuard><OpsReferralQueue /></OpsGuard>
      </Route>
      <Route path="/ops/appointments">
        <OpsGuard><OpsAppointments /></OpsGuard>
      </Route>
      <Route path="/ops/reviews">
        <OpsGuard><OpsHumanReview /></OpsGuard>
      </Route>
      <Route path="/ops/patients">
        <OpsGuard><OpsPatients /></OpsGuard>
      </Route>

      {/* 404 fallback */}
      <Route>
        <Redirect to="/" />
      </Route>
    </Switch>
  );
}

// ─── Root ─────────────────────────────────────────────────────────────────────
export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AppRoutes />
          <Toaster />
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
