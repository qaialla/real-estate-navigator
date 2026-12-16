// Prioridades de hoje: "o que este corretor precisa fazer agora para vender?"
// Tudo vem do banco, filtrado pela RLS para a imobiliária do usuário.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/")({ component: Prioridades });

const DIA = 86_400_000;
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

async function carregar() {
  const agora = Date.now();
  const inicioDia = new Date(); inicioDia.setHours(0, 0, 0, 0);
  const fimDia = new Date(inicioDia.getTime() + DIA);
  const conta = (q: PromiseLike<{ count: number | null }>) => Promise.resolve(q).then((r) => r.count ?? 0);
  const leads = () => supabase.from("leads").select("id", { count: "exact", head: true }).eq("opted_out", false);

  const [hoje, quentes, semContato, aguardandoCorretor, tarefas, visitas, negociacoes, oportunidades, atender] = await Promise.all([
    conta(leads().gte("created_at", inicioDia.toISOString())),
    conta(leads().in("temperature", ["quente", "hot"]).lt("last_interaction_at", new Date(agora - DIA).toISOString())),
    conta(leads().lt("last_interaction_at", new Date(agora - 7 * DIA).toISOString())),
    conta(leads().eq("ai_enabled", false).not("last_inbound_at", "is", null)),
    conta(supabase.from("tasks").select("id", { count: "exact", head: true }).eq("status", "pendente").lte("due_at", fimDia.toISOString())),
    conta(supabase.from("appointments").select("id", { count: "exact", head: true }).gte("starts_at", inicioDia.toISOString()).lt("starts_at", fimDia.toISOString())),
    conta(supabase.from("opportunities").select("id", { count: "exact", head: true }).gte("probability", 60)),
    // shortcut: soma no navegador até 1000 negociações; mover para uma view SQL quando passar disso
    supabase.from("opportunities").select("value").limit(1000),
    supabase.from("leads").select("id, name, score, temperature, temperature_reason, next_action").eq("opted_out", false)
      .in("temperature", ["quente", "hot"]).order("score", { ascending: false }).limit(5),
  ]);
  const vgv = (oportunidades.data ?? []).reduce((s, o) => s + Number(o.value ?? 0), 0);
  return { hoje, quentes, semContato, aguardandoCorretor, tarefas, visitas, negociacoes, vgv, atender: atender.data ?? [] };
}

function Prioridades() {
  const { data, isLoading, error } = useQuery({ queryKey: ["prioridades"], queryFn: carregar, refetchInterval: 60_000 });

  const cards = data && [
    { icone: "🔴", valor: data.quentes, texto: "leads quentes precisam de contato imediato", link: "/conversas" },
    { icone: "💬", valor: data.aguardandoCorretor, texto: "conversas aguardando o corretor", link: "/conversas" },
    { icone: "🟠", valor: data.tarefas, texto: "follow-ups e tarefas para hoje", link: null },
    { icone: "📅", valor: data.visitas, texto: "visitas agendadas hoje", link: null },
    { icone: "💰", valor: data.negociacoes, texto: "negociações com alta chance de fechar", link: null },
    { icone: "⚠️", valor: data.semContato, texto: "leads há mais de 7 dias sem contato", link: "/conversas" },
  ];

  return (
    <AppShell titulo="Prioridades de hoje">
      {isLoading && <p className="text-sm text-muted-foreground">Analisando sua carteira…</p>}
      {error && <p role="alert" className="text-sm text-destructive">Não foi possível carregar: {String(error)}</p>}
      {data && cards && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <Card><CardContent className="pt-6"><p className="text-sm text-muted-foreground">Leads recebidos hoje</p><p className="text-3xl font-semibold">{data.hoje}</p></CardContent></Card>
            <Card className="sm:col-span-2"><CardContent className="pt-6"><p className="text-sm text-muted-foreground">VGV em negociação</p><p className="text-3xl font-semibold text-primary">{reais(data.vgv)}</p></CardContent></Card>
          </div>

          <ul className="grid gap-3 sm:grid-cols-2">
            {cards.map((c) => (
              <li key={c.texto}>
                {c.link ? (
                  <Link to={c.link} className="flex items-center gap-4 rounded-lg border bg-background p-4 transition hover:border-primary/40 hover:shadow-sm">
                    <span aria-hidden className="text-2xl">{c.icone}</span>
                    <span><strong className="text-xl">{c.valor}</strong> <span className="text-muted-foreground">{c.texto}</span></span>
                  </Link>
                ) : (
                  <div className="flex items-center gap-4 rounded-lg border bg-background p-4">
                    <span aria-hidden className="text-2xl">{c.icone}</span>
                    <span><strong className="text-xl">{c.valor}</strong> <span className="text-muted-foreground">{c.texto}</span></span>
                  </div>
                )}
              </li>
            ))}
          </ul>

          <section aria-labelledby="atender">
            <h2 id="atender" className="mb-3 text-lg font-semibold">Atenda agora</h2>
            {data.atender.length === 0 && <p className="text-sm text-muted-foreground">Nenhum lead quente no momento.</p>}
            <ul className="divide-y rounded-lg border bg-background">
              {data.atender.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-3 p-4">
                  <Badge variant={l.temperature === "hot" ? "destructive" : "default"}>{l.temperature.toUpperCase()} · {l.score}</Badge>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{l.name}</p>
                    <p className="truncate text-sm text-muted-foreground">{l.temperature_reason ?? l.next_action}</p>
                  </div>
                  <Link to="/conversas" search={{ lead: l.id }} className="text-sm font-medium text-primary hover:underline">Abrir conversa</Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </AppShell>
  );
}
