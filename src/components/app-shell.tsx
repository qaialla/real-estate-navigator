// Layout das telas internas: menu, sessão e saída. Sem login, manda para /login.
import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

const MENU = [
  { to: "/", rotulo: "Prioridades de hoje" },
  { to: "/conversas", rotulo: "Conversas" },
  { to: "/imoveis/novo", rotulo: "Cadastrar imóvel" },
] as const;

export function AppShell({ titulo, children }: { titulo: string; children: ReactNode }) {
  const navigate = useNavigate();
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) navigate({ to: "/login" });
      else setPronto(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, sessao) => {
      if (!sessao) navigate({ to: "/login" });
    });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  if (!pronto) return <div className="p-8 text-sm text-muted-foreground">Carregando…</div>;

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <span className="font-serif text-xl tracking-wide">
            QP <span className="text-primary">Imob</span>
          </span>
          <nav aria-label="Menu principal" className="flex flex-wrap gap-1">
            {MENU.map((m) => (
              <Link
                key={m.to}
                to={m.to}
                className="rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
                activeProps={{ className: "bg-accent font-medium text-foreground" }}
                activeOptions={{ exact: true }}
              >
                {m.rotulo}
              </Link>
            ))}
          </nav>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => supabase.auth.signOut()}>
            Sair
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="mb-6 text-2xl font-semibold tracking-tight">{titulo}</h1>
        {children}
      </main>
    </div>
  );
}
