import { useEffect, useState, type FormEvent } from "react";
import Dashboard from "@/pages/Dashboard";

const DEFAULT_PASSWORD = "Commerce1520!";
const SESSION_KEY = "dashboard_unlocked";

function LoginScreen({
  error,
  onSubmit,
}: {
  error: string | null;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(29,78,216,0.18),_transparent_35%),linear-gradient(160deg,_#eff6ff_0%,_#f8fafc_45%,_#e2e8f0_100%)] px-6 py-10 text-slate-900">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-5xl items-center justify-center">
        <div className="grid w-full overflow-hidden rounded-[2rem] border border-white/60 bg-white/80 shadow-2xl shadow-slate-900/10 backdrop-blur md:grid-cols-[1.1fr_0.9fr]">
          <div className="hidden bg-slate-950 px-10 py-12 text-white md:block">
            <div className="max-w-sm space-y-6">
              <div className="inline-flex rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-blue-200">
                Espace commercial
              </div>
              <div className="space-y-3">
                <h1 className="text-4xl font-semibold leading-tight">
                  Acces protege au tableau de bord.
                </h1>
                <p className="text-sm leading-6 text-slate-300">
                  Saisis le mot de passe pour ouvrir l&apos;interface et
                  consulter les indicateurs commerciaux.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                  Protection
                </p>
                <p className="mt-2 text-sm text-slate-200">
                  Cette verification est stockee localement dans le navigateur
                  apres connexion.
                </p>
              </div>
            </div>
          </div>

          <div className="px-6 py-10 sm:px-10 sm:py-12">
            <div className="mx-auto flex max-w-md flex-col justify-center space-y-8">
              <div className="space-y-3">
                <p className="text-sm font-medium uppercase tracking-[0.2em] text-blue-700">
                  Authentification
                </p>
                <h2 className="text-3xl font-semibold tracking-tight text-slate-950">
                  Entrer le mot de passe
                </h2>
                <p className="text-sm leading-6 text-slate-600">
                  Le tableau de bord ne s&apos;affiche qu&apos;apres validation
                  du mot de passe.
                </p>
              </div>

              <form className="space-y-5" onSubmit={onSubmit}>
                <label className="block space-y-2">
                  <span className="text-sm font-medium text-slate-700">
                    Mot de passe
                  </span>
                  <input
                    autoFocus
                    name="password"
                    type="password"
                    placeholder="Mot de passe"
                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-base text-slate-950 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  />
                </label>

                {error ? (
                  <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {error}
                  </div>
                ) : null}

                <button
                  type="submit"
                  className="w-full rounded-2xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
                >
                  Acceder au dashboard
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function App() {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsUnlocked(window.sessionStorage.getItem(SESSION_KEY) === "true");
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password") ?? "");

    if (password === DEFAULT_PASSWORD) {
      window.sessionStorage.setItem(SESSION_KEY, "true");
      setIsUnlocked(true);
      setError(null);
      return;
    }

    setError("Mot de passe incorrect.");
  }

  function handleLogout() {
    window.sessionStorage.removeItem(SESSION_KEY);
    setIsUnlocked(false);
    setError(null);
  }

  if (!isUnlocked) {
    return <LoginScreen error={error} onSubmit={handleSubmit} />;
  }

  return (
    <div className="relative">
      <div className="fixed bottom-4 right-4 z-50">
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-full border border-slate-200 bg-white/95 px-4 py-2 text-sm font-medium text-slate-700 shadow-lg shadow-slate-900/10 backdrop-blur transition hover:bg-slate-100"
        >
          Se deconnecter
        </button>
      </div>
      <Dashboard />
    </div>
  );
}

export default App;
