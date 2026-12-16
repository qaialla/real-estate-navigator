// Cadastro automático de imóvel: o corretor manda os dados em texto livre,
// a IA extrai os campos e esta função valida tudo antes de gravar.

export const PROMPT_EXTRACAO_IMOVEL = `Extraia os dados do imóvel do texto do corretor. Use SOMENTE o que está escrito; o que não estiver no texto fica null. Não invente nada.
Responda SOMENTE com JSON válido:
{"title": "título curto e atraente", "description": "descrição fiel ao texto", "property_type": "apartamento|casa|cobertura|studio|terreno|sala comercial|chacara|outro", "purpose": "venda|locacao|temporada|venda_locacao", "price": 0, "condo_fee": null, "iptu": null, "address": null, "neighborhood": null, "city": null, "state": null, "total_area": null, "usable_area": null, "bedrooms": null, "suites": null, "bathrooms": null, "parking_spots": null, "features": []}`;

const TIPOS = ["apartamento", "casa", "cobertura", "studio", "terreno", "sala comercial", "chacara", "outro"];
const FINALIDADES = ["venda", "locacao", "temporada", "venda_locacao"] as const;

export type ImovelExtraido = {
  title: string;
  description: string | null;
  property_type: string;
  purpose: (typeof FINALIDADES)[number];
  price: number;
  condo_fee: number | null;
  iptu: number | null;
  address: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  total_area: number | null;
  usable_area: number | null;
  bedrooms: number | null;
  suites: number | null;
  bathrooms: number | null;
  parking_spots: number | null;
  features: string[];
};

const numero = (v: unknown, max: number): number | null => {
  const n = typeof v === "string" ? Number(v.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3})/g, "").replace(",", ".")) : Number(v);
  return v == null || !Number.isFinite(n) || n < 0 || n > max ? null : n;
};
const texto = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export function validarImovelExtraido(respostaIA: string): { ok: true; imovel: ImovelExtraido } | { ok: false; erro: string } {
  const inicio = respostaIA.indexOf("{");
  const fim = respostaIA.lastIndexOf("}");
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(respostaIA.slice(inicio, fim + 1)) as Record<string, unknown>;
  } catch {
    return { ok: false, erro: "A IA não devolveu um cadastro legível. Tente reenviar os dados." };
  }
  const title = texto(j["title"], 160);
  const price = numero(j["price"], 1_000_000_000);
  if (!title) return { ok: false, erro: "Faltou um título ou descrição do imóvel." };
  if (!price) return { ok: false, erro: "Não encontrei o preço do imóvel nos dados enviados." };

  const tipo = String(j["property_type"] ?? "").toLowerCase();
  const fin = String(j["purpose"] ?? "");
  const inteiro = (v: unknown) => {
    const n = numero(v, 100);
    return n == null ? null : Math.round(n);
  };
  return {
    ok: true,
    imovel: {
      title,
      description: texto(j["description"], 4000),
      property_type: TIPOS.includes(tipo) ? tipo : "outro",
      purpose: (FINALIDADES as readonly string[]).includes(fin) ? (fin as ImovelExtraido["purpose"]) : "venda",
      price,
      condo_fee: numero(j["condo_fee"], 1_000_000),
      iptu: numero(j["iptu"], 10_000_000),
      address: texto(j["address"], 200),
      neighborhood: texto(j["neighborhood"], 100),
      city: texto(j["city"], 100),
      state: texto(j["state"], 2)?.toUpperCase() ?? null,
      total_area: numero(j["total_area"], 1_000_000),
      usable_area: numero(j["usable_area"], 1_000_000),
      bedrooms: inteiro(j["bedrooms"]),
      suites: inteiro(j["suites"]),
      bathrooms: inteiro(j["bathrooms"]),
      parking_spots: inteiro(j["parking_spots"]),
      features: Array.isArray(j["features"])
        ? j["features"].filter((f): f is string => typeof f === "string").map((f) => f.slice(0, 60)).slice(0, 30)
        : [],
    },
  };
}
