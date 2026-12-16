// Caixa de conversas do WhatsApp: o corretor acompanha a IA, assume quando quiser
// e testa o atendimento simulando um cliente (sem WhatsApp conectado).
import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { enviarMensagemCorretor, simularMensagemCliente } from "@/lib/vendas/vendas.functions";

export const Route = createFileRoute("/conversas")({
  validateSearch: (s: Record<string, unknown>): { lead?: string } =>
    typeof s["lead"] === "string" ? { lead: s["lead"] } : {},
  component: Conversas,
});

type ItemLista = { id: string; name: string; temperature: string; score: number; ai_enabled: boolean; ultima: string | null };

async function carregarLista(): Promise<ItemLista[]> {
  const { data: msgs } = await supabase
    .from("whatsapp_messages")
    .select("lead_id, body, leads(id, name, temperature, score, ai_enabled)")
    .order("created_at", { ascending: false })
    .limit(300);
  const vistos = new Map<string, ItemLista>();
  for (const m of msgs ?? []) {
    const l = m.leads;
    if (l && !vistos.has(l.id)) vistos.set(l.id, { ...l, ultima: m.body });
  }
  if (vistos.size) return [...vistos.values()];
  // ainda sem conversas: mostra os leads mais quentes para começar um teste
  const { data: leads } = await supabase
    .from("leads").select("id, name, temperature, score, ai_enabled").not("whatsapp", "is", null)
    .eq("opted_out", false).order("score", { ascending: false }).limit(20);
  return (leads ?? []).map((l) => ({ ...l, ultima: null }));
}

const COR_AUTOR: Record<string, string> = {
  cliente: "bg-background border",
  ia: "bg-primary text-primary-foreground ml-auto",
  corretor: "bg-emerald-700 text-white ml-auto",
  sistema: "bg-muted text-muted-foreground ml-auto",
};
const NOME_AUTOR: Record<string, string> = { cliente: "Cliente", ia: "IA", corretor: "Corretor", sistema: "Sistema" };

function Conversas() {
  const { lead: leadParam } = Route.useSearch();
  const lista = useQuery({ queryKey: ["conversas"], queryFn: carregarLista, refetchInterval: 8000 });
  const leadId = leadParam ?? lista.data?.[0]?.id;

  return (
    <AppShell titulo="Conversas">
      <div className="grid gap-4 md:grid-cols-[280px_1fr]">
        <nav aria-label="Clientes" className="max-h-[70vh] overflow-y-auto rounded-lg border bg-background">
          {lista.isLoading && <p className="p-4 text-sm text-muted-foreground">Carregando…</p>}
          {lista.data?.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nenhum lead com WhatsApp ainda.</p>}
          <ul className="divide-y">
            {lista.data?.map((l) => (
              <li key={l.id}>
                <Link to="/conversas" search={{ lead: l.id }}
                  className={cn("block p-3 hover:bg-accent", l.id === leadId && "bg-accent")}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{l.name}</span>
                    <span className="text-xs text-muted-foreground">{l.score}</span>
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {l.ai_enabled ? "IA atendendo" : "Corretor no controle"}{l.ultima ? ` · ${l.ultima}` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {leadId ? <Conversa key={leadId} leadId={leadId} /> : null}
      </div>
    </AppShell>
  );
}

function Conversa({ leadId }: { leadId: string }) {
  const qc = useQueryClient();
  const [modo, setModo] = useState<"corretor" | "simular">("simular");
  const [texto, setTexto] = useState("");

  const lead = useQuery({
    queryKey: ["lead", leadId],
    queryFn: async () => (await supabase.from("leads")
      .select("id, name, whatsapp, score, temperature, temperature_reason, ai_enabled, ai_summary, opted_out")
      .eq("id", leadId).single()).data,
    refetchInterval: 8000,
  });
  const mensagens = useQuery({
    queryKey: ["mensagens", leadId],
    queryFn: async () => (await supabase.from("whatsapp_messages")
      .select("id, author, body, status, created_at").eq("lead_id", leadId).order("created_at")).data ?? [],
    refetchInterval: 4000,
  });
  const atualizar = () => {
    for (const k of [["lead", leadId], ["mensagens", leadId], ["conversas"]]) qc.invalidateQueries({ queryKey: k });
  };

  const alternarIA = useMutation({
    mutationFn: async (ligar: boolean) => {
      const { error } = await supabase.from("leads").update({ ai_enabled: ligar }).eq("id", leadId);
      if (error) throw error;
    },
    onSuccess: atualizar,
  });
  const enviar = useMutation({
    mutationFn: async (t: string) => {
      if (modo === "corretor") await enviarMensagemCorretor({ data: { leadId, texto: t } });
      else await simularMensagemCliente({ data: { leadId, texto: t } });
    },
    onSuccess: () => { setTexto(""); atualizar(); },
  });

  function aoEnviar(ev: FormEvent) {
    ev.preventDefault();
    if (texto.trim()) enviar.mutate(texto);
  }

  const l = lead.data;
  if (!l) return <p className="text-sm text-muted-foreground">Carregando conversa…</p>;

  return (
    <section aria-label={`Conversa com ${l.name}`} className="flex min-h-[70vh] flex-col rounded-lg border bg-background">
      <header className="flex flex-wrap items-center gap-2 border-b p-4">
        <div className="mr-auto">
          <p className="font-semibold">{l.name}</p>
          <p className="text-xs text-muted-foreground">{l.whatsapp}</p>
        </div>
        <Badge variant={l.temperature === "hot" ? "destructive" : "secondary"}>{l.temperature.toUpperCase()} · {l.score}</Badge>
        {l.opted_out && <Badge variant="outline">Não quer mensagens</Badge>}
        <Button size="sm" variant={l.ai_enabled ? "default" : "outline"} disabled={alternarIA.isPending}
          onClick={() => alternarIA.mutate(!l.ai_enabled)}>
          {l.ai_enabled ? "Assumir conversa" : "Devolver para a IA"}
        </Button>
      </header>

      {l.ai_summary && (
        <details className="border-b bg-muted/40 px-4 py-2 text-sm">
          <summary className="cursor-pointer font-medium">Memória da IA sobre o cliente</summary>
          <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{l.ai_summary}</p>
          {l.temperature_reason && <p className="mt-2 text-xs">Temperatura: {l.temperature_reason}</p>}
        </details>
      )}

      <ol className="flex flex-1 flex-col gap-2 overflow-y-auto p-4" aria-live="polite">
        {mensagens.data?.length === 0 && (
          <li className="m-auto max-w-sm text-center text-sm text-muted-foreground">
            Sem mensagens. Use “Simular cliente” para testar como a IA atende este lead.
          </li>
        )}
        {mensagens.data?.map((m) => (
          <li key={m.id} className={cn("max-w-[80%] rounded-lg px-3 py-2 text-sm", COR_AUTOR[m.author])}>
            <p className="whitespace-pre-wrap">{m.body}</p>
            <p className="mt-1 text-[11px] opacity-70">
              {NOME_AUTOR[m.author]} · {new Date(m.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
              {m.status === "simulada" && " · simulada"}{m.status === "falhou" && " · falhou"}
            </p>
          </li>
        ))}
      </ol>

      <form onSubmit={aoEnviar} className="space-y-2 border-t p-4">
        <div role="radiogroup" aria-label="Quem escreve" className="flex gap-2 text-sm">
          {(["simular", "corretor"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={modo === m} onClick={() => setModo(m)}
              className={cn("rounded-md border px-3 py-1", modo === m && "border-primary bg-primary/10 font-medium")}>
              {m === "simular" ? "Simular cliente (teste da IA)" : "Responder como corretor"}
            </button>
          ))}
        </div>
        <label htmlFor="mensagem" className="sr-only">Mensagem</label>
        <Textarea id="mensagem" rows={2} value={texto} onChange={(e) => setTexto(e.target.value)}
          placeholder={modo === "simular" ? "Ex.: Oi! Quero investir em Gramado, até 1 milhão." : "Sua resposta ao cliente"} />
        {enviar.error && <p role="alert" className="text-sm text-destructive">{(enviar.error as Error).message}</p>}
        <Button type="submit" disabled={enviar.isPending || !texto.trim()}>
          {enviar.isPending ? (modo === "simular" ? "IA respondendo…" : "Enviando…") : "Enviar"}
        </Button>
      </form>
    </section>
  );
}
