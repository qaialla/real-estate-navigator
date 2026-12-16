import { useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/login")({ component: Login });

function Login() {
  const navigate = useNavigate();
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const form = new FormData(ev.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("senha"));
    setErro("");
    setEnviando(true);
    const { error } =
      modo === "entrar"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { data: { full_name: String(form.get("nome")) } } });
    if (!error) {
      // primeiro acesso: cria o perfil do corretor vinculado à imobiliária
      const { error: erroPerfil } = await supabase.rpc("ensure_profile", { _full_name: String(form.get("nome") ?? "") });
      if (!erroPerfil) return navigate({ to: "/" });
      setErro("Conta criada. Confirme seu e-mail e entre novamente.");
    } else {
      setErro(error.message === "Invalid login credentials" ? "E-mail ou senha incorretos." : error.message);
    }
    setEnviando(false);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <p className="font-serif text-2xl">QP <span className="text-primary">Imob</span></p>
          <CardTitle className="text-base font-normal text-muted-foreground">
            {modo === "entrar" ? "Entre para ver suas prioridades de hoje" : "Crie sua conta de corretor"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={enviar} className="space-y-4">
            {modo === "criar" && (
              <div className="space-y-1.5">
                <Label htmlFor="nome">Nome</Label>
                <Input id="nome" name="nome" required autoComplete="name" />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">E-mail</Label>
              <Input id="email" name="email" type="email" required autoComplete="email" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="senha">Senha</Label>
              <Input id="senha" name="senha" type="password" required minLength={8}
                autoComplete={modo === "entrar" ? "current-password" : "new-password"} />
            </div>
            {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
            <Button type="submit" className="w-full" disabled={enviando}>
              {enviando ? "Aguarde…" : modo === "entrar" ? "Entrar" : "Criar conta"}
            </Button>
            <button type="button" className="w-full text-sm text-muted-foreground underline-offset-4 hover:underline"
              onClick={() => setModo(modo === "entrar" ? "criar" : "entrar")}>
              {modo === "entrar" ? "Ainda não tem conta? Criar conta" : "Já tenho conta"}
            </button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
