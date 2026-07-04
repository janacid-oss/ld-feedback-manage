import { GoogleSignInButton } from "../components/GoogleSignInButton";

export function Login() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="mb-1 text-lg font-semibold text-slate-900">L&D Feedback Manager</h1>
        <p className="mb-6 text-sm text-slate-500">Sign in with your company Google account.</p>
        <div className="flex justify-center">
          <GoogleSignInButton />
        </div>
      </div>
    </div>
  );
}
