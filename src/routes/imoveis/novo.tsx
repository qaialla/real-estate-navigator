// Cadastro automático: o corretor cola os dados do imóvel e a IA preenche o cadastro.
import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { cadastrarImovelPorTexto } from "@/lib/vendas/vendas.functions";

export const Route = createFileRoute("/imoveis/novo")({ component: NovoImovel });

const EXEMPLO = "Casa em condomínio no Bavária, Gramado. 3 suítes, lareira, 2 vagas, 220 m² privativos, piscina aquecida. Venda R$ 2.450.000. Condomínio R$ 1.200.";

function NovoImovel() {
  const [texto, setTexto] = useState("");
  const cadastrar = useMutation({ mutationFn: (t: string) => cadastrarImovelPorTexto({ data: { texto: t } }) });

  function enviar(ev: FormEvent) {
    ev.preventDefault();
    cadastrar.mutate(texto);
  }

  return (
    <AppShell titulo="Cadastrar imóvel">
      <form onSubmit={enviar} className="max-w-2xl space-y-3 rounded-lg border bg-background p-6">
        <Label htmlFor="dados">Cole os dados do imóvel do jeito que você tem: mensagem, anúncio ou anotação.</Label>
        <Textarea id="dados" rows={8} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={EXEMPLO} />
        <p className="text-xs text-muted-foreground">A IA usa só o que está no texto. Sem preço, o cadastro não é feito.</p>
        {cadastrar.error && <p role="alert" className="text-sm text-destructive">{(cadastrar.error as Error).message}</p>}
        {cadastrar.data && (
          <p role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">
            Imóvel <strong>{cadastrar.data.code}</strong> cadastrado: {cadastrar.data.title} ·{" "}
            {Number(cadastrar.data.price).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })}.
            A IA já pode oferecê-lo aos clientes compatíveis.
          </p>
        )}
        <Button type="submit" disabled={cadastrar.isPending || texto.trim().length < 20}>
          {cadastrar.isPending ? "Lendo os dados…" : "Cadastrar com IA"}
        </Button>
      </form>
    </AppShell>
  );
}
