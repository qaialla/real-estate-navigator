// AI PROPERTY MATCH: cruza o perfil do cliente com os imóveis do banco.
// Regra absoluta: só sugere imóveis que existem e estão disponíveis (status "ativo").

export type PerfilCliente = {
  budget_min: number | null;
  budget_max: number | null;
  purpose: "compra" | "investimento" | "locacao" | "temporada";
  desired_region: string | null;
  desired_bedrooms: number | null;
  desired_features: string[] | null;
};

export type Imovel = {
  id: string;
  code: string;
  title: string;
  status: string;
  purpose: "venda" | "locacao" | "temporada" | "venda_locacao";
  price: number;
  neighborhood: string | null;
  city: string | null;
  bedrooms: number | null;
  features: string[] | null;
};

export type Match = {
  imovel: Imovel;
  percentual: number;
  atendidos: string[];
  naoAtendidos: string[];
};

const normaliza = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

function finalidadeCompativel(cliente: PerfilCliente["purpose"], imovel: Imovel["purpose"]) {
  if (cliente === "locacao") return imovel === "locacao" || imovel === "venda_locacao";
  if (cliente === "temporada") return imovel === "temporada";
  return imovel === "venda" || imovel === "venda_locacao"; // compra e investimento
}

export function avaliarImovel(cliente: PerfilCliente, imovel: Imovel): Match {
  const atendidos: string[] = [];
  const naoAtendidos: string[] = [];
  const marca = (ok: boolean, criterio: string) => (ok ? atendidos : naoAtendidos).push(criterio);

  marca(finalidadeCompativel(cliente.purpose, imovel.purpose), "finalidade");

  if (cliente.budget_max != null) {
    marca(imovel.price <= cliente.budget_max, "orçamento");
  }
  if (cliente.budget_min != null && imovel.price < cliente.budget_min * 0.7) {
    naoAtendidos.push("padrão abaixo do esperado");
  }
  if (cliente.desired_region) {
    const regiao = normaliza(cliente.desired_region);
    const local = normaliza(`${imovel.neighborhood ?? ""} ${imovel.city ?? ""}`);
    marca(local.includes(regiao), "região");
  }
  if (cliente.desired_bedrooms != null) {
    marca((imovel.bedrooms ?? 0) >= cliente.desired_bedrooms, "dormitórios");
  }
  const desejadas = (cliente.desired_features ?? []).map(normaliza);
  const temImovel = (imovel.features ?? []).map(normaliza);
  for (const f of desejadas) marca(temImovel.some((t) => t.includes(f) || f.includes(t)), f);

  const total = atendidos.length + naoAtendidos.length;
  const percentual = total === 0 ? 0 : Math.round((atendidos.length / total) * 100);
  return { imovel, percentual, atendidos, naoAtendidos };
}

export function melhoresImoveis(
  cliente: PerfilCliente,
  imoveis: Imovel[],
  limite = 3,
  jaEnviados: string[] = [],
): Match[] {
  return imoveis
    .filter((i) => i.status === "ativo" && !jaEnviados.includes(i.id))
    .map((i) => avaliarImovel(cliente, i))
    // finalidade e orçamento são eliminatórios: não oferecer imóvel fora do bolso ou do objetivo
    .filter((m) => !m.naoAtendidos.includes("finalidade") && !m.naoAtendidos.includes("orçamento"))
    .sort((a, b) => b.percentual - a.percentual || a.imovel.price - b.imovel.price)
    .slice(0, limite);
}
