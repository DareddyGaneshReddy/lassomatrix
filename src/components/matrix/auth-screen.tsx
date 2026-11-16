import { useState } from "react";
import { BrainCircuit, Loader2 } from "lucide-react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";

const GoogleLogo = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
);

export function AuthScreen() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const res =
      mode === "in"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
    setBusy(false);
    if (res.error) return setError(res.error.message);
    if (mode === "up" && !res.data.session) setMessage("Check your email to confirm your account, then sign in.");
  };
  const social = async (provider: "google" | "lovable") => {
    setError("");
    const r = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
    if (r.error) setError(r.error.message);
  };
  return (
    <div className="auth-screen">
      <section className="connection-modal" aria-labelledby="auth-title">
        <span className="icon-tile"><BrainCircuit /></span>
        <h2 id="auth-title">{mode === "in" ? "Sign in to LASSO MATRIX" : "Create your account"}</h2>
        <p>Your datasets and results are saved privately to your account. Analysis runs in your browser.</p>
        <div className="auth-providers">
          <Button type="button" variant="outline" className="auth-google" onClick={() => social("google")}>
            <GoogleLogo /> Continue with Google
          </Button>
          <Button type="button" variant="outline" onClick={() => social("lovable")}>
            <LovableMark className="size-[18px]" /> Continue with Lovable
          </Button>
        </div>
        <div className="auth-divider"><span>or with email</span></div>
        <form onSubmit={submit} className="auth-form">
          <label className="field-label" htmlFor="auth-email">Email</label>
          <input id="auth-email" className="text-field" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="field-label" htmlFor="auth-password">Password</label>
          <input id="auth-password" className="text-field" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <div className="inline-error" role="alert">{error}</div>}
          {message && <div className="notice">{message}</div>}
          <Button className="w-full" type="submit" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            {mode === "in" ? "Sign in" : "Create account"}
          </Button>
        </form>
        <Button variant="link" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
        </Button>
      </section>
    </div>
  );
}
