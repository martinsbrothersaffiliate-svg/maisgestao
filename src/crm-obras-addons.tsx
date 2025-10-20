// src/crm-obras-addons.tsx
// ===================================================================
// Módulos internos: Compras, Estoque, Financeiro (tema dark CRMintegrado)
// Persistência: localStorage
// - OC Aprovada -> cria "Pagar" no Financeiro (origem = nº da OC)
// - OC Recebida -> dá entrada no Estoque (soma por item/unidade)
// - Financeiro com ROI, KPIs e filtro por período (calendário)
// - Integração com cadastro local de Fornecedores
// - Financeiro com suporte a deeplink vindo do Dashboard
// ===================================================================

import React, { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";

/* =================== Helpers / Persistência =================== */
const LS_ADDONS = {
  compras: "crm-obras:addons:compras",
  estoque: "crm-obras:addons:estoque",
  financeiro: "crm-obras:addons:financeiro",
};

const LS_APP = {
  obras: "crm-obras:obras",
  settings: "crm-obras:settings",
};

// chave do cadastro local de fornecedores (mesma usada no fornecedores.tsx)
const LS_FORNEC = "crm-obras:fornecedores";

const uid = () =>
  (crypto as any)?.randomUUID ? (crypto as any).randomUUID() : String(Date.now() + Math.random());

const load = <T,>(k: string, fb: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fb;
  } catch {
    return fb;
  }
};
const save = (k: string, v: any) => localStorage.setItem(k, JSON.stringify(v));
const nowISO = () => new Date().toISOString();
const todayYMD = () => new Date().toISOString().slice(0, 10);

const fmtBRL = (n: number) =>
  n.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/* =================== Tema / UI tokens (igual ao CRMintegrado) =================== */
const ui = {
  card:
    "rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-slate-100",
  subcard:
    "rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-slate-100",
  header: "text-sm font-semibold text-slate-200",
  label: "block text-[11px] font-medium text-slate-300 mb-1",
  input:
    "w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50",
  inputXs:
    "w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50",
  select:
    "w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50",
  selectXs:
    "w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50",
  btn:
    "rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-xs hover:bg-slate-800",
  btnGhost:
    "rounded-md border border-slate-700 bg-transparent text-slate-100 px-3 py-2 text-xs hover:bg-slate-800/50",
  btnAmber:
    "rounded-md border border-amber-500/60 bg-amber-600 text-white px-3 py-2 text-xs hover:bg-amber-500",
  chipGray:
    "inline-flex items-center gap-1 rounded-md px-2 py-1 bg-slate-800 text-slate-200 ring-1 ring-slate-700",
  tableHead:
    "px-3 py-2 text-left text-[12px] font-semibold text-slate-300 bg-slate-900/70 border-b border-slate-800",
};

const HeadCell: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => <th className={`${ui.tableHead} ${className || ""}`}>{children}</th>;

/* ===== Cores / estilos de gráfico (alinhados ao módulo Obras) ===== */
const CHART = {
  GOLD: "#f59e0b",
  BLUE: "#3b82f6",
  EMER: "#10b981",
  ROSE: "#f87171",
  GREEN: "#22c55e",
  CYAN: "#22d3ee",
  GRID: "#0f172a",
  TEXT: "#e2e8f0",
};
const tooltipStyle = {
  borderRadius: 6,
  border: "1px solid #0b1220",
  background: "#0b1220",
  color: CHART.TEXT,
  boxShadow: "0 6px 16px rgba(0,0,0,.35)",
  padding: 8,
} as const;

/* =================== Tipos =================== */
// Financeiro
export type LancFinanceiro = {
  id: string;
  tipo: "pagar" | "receber";
  descricao: string;
  valor: number;
  venceEm: string; // yyyy-mm-dd
  status: "Aberto" | "Pago" | "Recebido";
  origem?: string;
  criadoEm: string;
};

// Compras
type Unidade = "unid" | "kg" | "m" | "m²" | "m³" | "cx" | "pc";
type OCItem = {
  id: string;
  nome: string;
  qtd: number;
  un: Unidade;
  valor: number;
};

// status completo usado pelo app
type OCStatus = "Rascunho" | "Cotada" | "EmAprovacao" | "Aprovada" | "Recebida" | "Cancelada";

type OC = {
  id: string;
  numero: string;
  fornecedor: string;
  obraId: string;
  obraNome: string;
  data: string; // yyyy-mm-dd
  itens: OCItem[];
  total: number;
  status: OCStatus;
  criadoEm: string;
};

// Estoque
type EstMov = {
  id: string;
  data: string;
  obraId?: string;
  item: string;
  un: Unidade;
  qtd: number;
  origem?: string;
};

// fornecedor mínimo
type FornecedorMin = {
  id: string;
  nome: string;
  documento?: string;
  contato?: string;
  email?: string;
  categoria?: string;
};

/* =================== Compras =================== */
export function Compras() {
  /* Bases / LS */
  const obras = load<any[]>(LS_APP.obras, []);
  const obraOpts = obras.map((o) => ({ id: o.id, nome: o.nome }));

  const [ocs, setOCs] = useState<OC[]>(load<OC[]>(LS_ADDONS.compras, []));
  useEffect(() => save(LS_ADDONS.compras, ocs), [ocs]);

  const [fin, setFin] = useState<LancFinanceiro[]>(load<LancFinanceiro[]>(LS_ADDONS.financeiro, []));
  const [movs, setMovs] = useState<EstMov[]>(load<EstMov[]>(LS_ADDONS.estoque, []));
  useEffect(() => save(LS_ADDONS.financeiro, fin), [fin]);
  useEffect(() => save(LS_ADDONS.estoque, movs), [movs]);

  const [fornecs, setFornecs] = useState<FornecedorMin[]>(load<FornecedorMin[]>(LS_FORNEC, []));
  useEffect(() => save(LS_FORNEC, fornecs), [fornecs]);

  /* Abas */
  const [tab, setTab] = useState<"forn" | "oc" | "lista">("oc");

  /* KPIs */
  const sum = (arr: OC[], f: (o: OC) => boolean) =>
    arr.filter(f).reduce((a, o) => a + (o.total || 0), 0);
  const kpi = {
    cotadas: { qtd: ocs.filter((o) => o.status === "Cotada").length, total: sum(ocs, (o) => o.status === "Cotada") },
    aprovando: { qtd: ocs.filter((o) => o.status === "EmAprovacao").length, total: sum(ocs, (o) => o.status === "EmAprovacao") },
    aprovadas: { qtd: ocs.filter((o) => o.status === "Aprovada").length, total: sum(ocs, (o) => o.status === "Aprovada") },
    recebidas: { qtd: ocs.filter((o) => o.status === "Recebida").length, total: sum(ocs, (o) => o.status === "Recebida") },
  };

  const KpiCard = ({ title, value }: { title: string; value: string }) => (
    <div className={ui.subcard}>
      <div className="text-xs font-medium text-slate-300">{title}</div>
      <div className="mt-1 text-xl font-semibold text-slate-100">{value}</div>
    </div>
  );

  /* Fornecedores (cadastro simples) */
  const [fForm, setFForm] = useState<FornecedorMin>({
    id: "",
    nome: "",
    documento: "",
    contato: "",
    email: "",
    categoria: "",
  });
  const salvarF = (e: React.FormEvent) => {
    e.preventDefault();
    const nome = (fForm.nome || "").trim();
    if (!nome) return alert("Informe o nome do fornecedor.");
    if (fForm.id) {
      setFornecs((arr) => arr.map((f) => (f.id === fForm.id ? { ...f, ...fForm, nome } : f)));
    } else {
      setFornecs((arr) => [
        {
          id: uid(),
          nome,
          documento: fForm.documento || "",
          contato: fForm.contato || "",
          email: fForm.email || "",
          categoria: fForm.categoria || "",
        },
        ...arr,
      ]);
    }
    setFForm({ id: "", nome: "", documento: "", contato: "", email: "", categoria: "" });
  };
  const editarF = (f: FornecedorMin) => setFForm(f);
  const removerF = (id: string) =>
    confirm("Remover fornecedor?") && setFornecs((arr) => arr.filter((f) => f.id !== id));

  /* Form OC + edição */
  const [editId, setEditId] = useState<string | null>(null);

  const [fornId, setFornId] = useState<string>("");
  const [obraId, setObraId] = useState<string>(obraOpts[0]?.id || "");
  const [data, setData] = useState<string>(todayYMD());

  const UNIDADES: Unidade[] = ["unid", "kg", "m", "m²", "m³", "cx", "pc"];

  const [itens, setItens] = useState<OCItem[]>([]);
  const [itNome, setItNome] = useState("");
  const [itQtd, setItQtd] = useState<number>(0);
  const [itUn, setItUn] = useState<Unidade>("unid");
  const [itVal, setItVal] = useState<number>(0);

  const totalParcial = itens.reduce((a, i) => a + i.qtd * i.valor, 0);

  const addItem = () => {
    const nome = itNome.trim();
    if (!nome) return alert("Informe o Insumo.");
    if (itQtd <= 0) return alert("Quantidade deve ser maior que zero.");
    if (itVal < 0) return alert("Valor não pode ser negativo.");
    const valor = Number(Number(itVal).toFixed(2));
    const qtd = Number(itQtd);
    setItens((arr) => [{ id: uid(), nome, qtd, un: itUn, valor }, ...arr]);
    setItNome("");
    setItQtd(0);
    setItVal(0);
    setItUn("unid");
  };
  const delItem = (id: string) => setItens((arr) => arr.filter((i) => i.id !== id));

  const onItemKeyDown: React.KeyboardEventHandler<HTMLInputElement | HTMLSelectElement> = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addItem();
    }
  };

  const resetForm = () => {
    setEditId(null);
    setFornId("");
    setObraId(obraOpts[0]?.id || "");
    setData(todayYMD());
    setItens([]);
    setItNome("");
    setItQtd(0);
    setItVal(0);
    setItUn("unid");
  };

  const criarNumero = (n: number) => `OC-${new Date().getFullYear()}-${String(n).padStart(4, "0")}`;

  const salvarOC = () => {
    if (!fornId) return alert("Escolha o fornecedor.");
    if (!obraId) return alert("Escolha a obra.");
    if (itens.length === 0) return alert("Adicione pelo menos um item.");

    const fornNome = fornecs.find((f) => f.id === fornId)?.nome || "(Fornecedor)";
    if (!editId) {
      const numero = criarNumero(ocs.length + 1);
      const nova: OC = {
        id: uid(),
        numero,
        fornecedor: fornNome,
        obraId,
        obraNome: obraOpts.find((o) => o.id === obraId)?.nome || "-",
        data,
        itens,
        total: totalParcial,
        status: "Cotada",
        criadoEm: nowISO(),
      };
      setOCs((arr) => [nova, ...arr]);
      resetForm();
      setTab("lista");
    } else {
      const atual = ocs.find((o) => o.id === editId);
      if (!atual) return;
      if (atual.status === "Recebida" || atual.status === "Cancelada")
        return alert("Esta OC não pode ser editada.");

      const atualizada: OC = {
        ...atual,
        fornecedor: fornNome,
        obraId,
        obraNome: obraOpts.find((o) => o.id === obraId)?.nome || "-",
        data,
        itens,
        total: totalParcial,
      };
      setOCs((arr) => arr.map((o) => (o.id === editId ? atualizada : o)));

      // se estava aprovada, atualiza o "A Pagar" vinculado
      if (atual.status === "Aprovada") {
        setFin((arr) =>
          arr.map((l) =>
            l.tipo === "pagar" && (l.origem?.includes(atual.numero) || l.descricao.includes(atual.numero))
              ? { ...l, valor: totalParcial }
              : l
          )
        );
      }
      resetForm();
      setTab("lista");
    }
  };

  const editarOC = (oc: OC) => {
    if (oc.status === "Recebida" || oc.status === "Cancelada")
      return alert("OC Recebida/Cancelada não pode ser editada.");
    setEditId(oc.id);
    const f = fornecs.find((f) => f.nome === oc.fornecedor);
    setFornId(f?.id || "");
    setObraId(oc.obraId);
    setData(oc.data);
    setItens(oc.itens);
    setTab("oc");
  };

  /* Ações de status */
  const setStatus = (id: string, s: OCStatus) => setOCs((arr) => arr.map((oc) => (oc.id === id ? { ...oc, status: s } : oc)));

  const enviarParaAprovacao = (oc: OC) => {
    if (oc.status !== "Cotada") return;
    setStatus(oc.id, "EmAprovacao");
  };

  const aprovarOC = (oc: OC) => {
    if (oc.status !== "EmAprovacao") return;
    // cria A Pagar se ainda não existir
    const ja = fin.some(
      (l) => l.tipo === "pagar" && (l.origem?.includes(oc.numero) || l.descricao.includes(oc.numero))
    );
    if (!ja) {
      setFin((arr) => [
        {
          id: uid(),
          tipo: "pagar",
          descricao: `OC ${oc.numero} · ${oc.fornecedor}`,
          valor: oc.total,
          venceEm: todayYMD(),
          status: "Aberto",
          origem: `OC ${oc.numero} · ${oc.obraNome}`,
          criadoEm: nowISO(),
        },
        ...arr,
      ]);
    }
    setStatus(oc.id, "Aprovada");
  };

  const reprovarOC = (oc: OC) => {
    if (oc.status !== "EmAprovacao") return;
    setFin((arr) => arr.filter((l) => !(l.tipo === "pagar" && l.origem?.includes(oc.numero))));
    setStatus(oc.id, "Cotada");
  };

  const receberOC = (oc: OC) => {
    if (oc.status !== "Aprovada") return alert("A OC precisa estar Aprovada.");
    const entradas: EstMov[] = oc.itens.map((i) => ({
      id: uid(),
      data: nowISO(),
      obraId: oc.obraId,
      item: i.nome,
      un: i.un,
      qtd: i.qtd,
      origem: `OC ${oc.numero}`,
    }));
    setMovs((arr) => [...entradas, ...arr]);
    setStatus(oc.id, "Recebida");
  };

  const cancelarOC = (oc: OC) => {
    if (oc.status === "Recebida") return alert("Não é possível cancelar uma OC já recebida.");
    if (!confirm(`Cancelar ${oc.numero}?`)) return;
    setFin((arr) => arr.filter((l) => !(l.tipo === "pagar" && l.origem?.includes(oc.numero))));
    setStatus(oc.id, "Cancelada");
  };

  const removerOC = (id: string) => {
    const oc = ocs.find((o) => o.id === id);
    if (!oc) return;
    if (!confirm(`Remover ${oc.numero}?`)) return;
    setFin((arr) => arr.filter((l) => !(l.tipo === "pagar" && l.origem?.includes(oc.numero))));
    setMovs((arr) => arr.filter((m) => !(m.origem && m.origem.includes(oc.numero))));
    setOCs((arr) => arr.filter((o) => o.id !== id));
  };

  const duplicarOC = (oc: OC) => {
    const numero = criarNumero(ocs.length + 1);
    const clone: OC = {
      ...oc,
      id: uid(),
      numero,
      status: "Rascunho",
      criadoEm: nowISO(),
    };
    setOCs((arr) => [clone, ...arr]);
  };

  /* Filtro “Ordens” */
  const [filtroForn, setFiltroForn] = useState<string>("");
  const ocsFiltradas = useMemo(
    () => (filtroForn ? ocs.filter((o) => o.fornecedor === filtroForn) : ocs),
    [ocs, filtroForn]
  );

  /* Render */
  return (
    <div className="space-y-4">
      {/* KPIs topo */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard title="Cotadas" value={`${kpi.cotadas.qtd} • R$ ${fmtBRL(kpi.cotadas.total)}`} />
        <KpiCard title="Em aprovação" value={`${kpi.aprovando.qtd} • R$ ${fmtBRL(kpi.aprovando.total)}`} />
        <KpiCard title="Aprovadas" value={`${kpi.aprovadas.qtd} • R$ ${fmtBRL(kpi.aprovadas.total)}`} />
        <KpiCard title="Recebidas" value={`${kpi.recebidas.qtd} • R$ ${fmtBRL(kpi.recebidas.total)}`} />
      </div>

      {/* Abas */}
      <div className="flex gap-2">
        <button
          onClick={() => setTab("forn")}
          className={`${tab === "forn" ? ui.btnAmber : ui.btn}`}
        >
          Fornecedores
        </button>
        <button onClick={() => setTab("oc")} className={`${tab === "oc" ? ui.btnAmber : ui.btn}`}>
          Nova OC
        </button>
        <button
          onClick={() => setTab("lista")}
          className={`${tab === "lista" ? ui.btnAmber : ui.btn}`}
        >
          Ordens
        </button>
      </div>

      {/* Fornecedores */}
      {tab === "forn" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className={ui.card}>
            <div className={ui.header}>{fForm.id ? "Editar fornecedor" : "Novo fornecedor"}</div>
            <form onSubmit={salvarF} className="grid gap-2 mt-2">
              <div>
                <label className={ui.label}>Nome *</label>
                <input className={ui.input} value={fForm.nome} onChange={(e) => setFForm({ ...fForm, nome: e.target.value })} />
              </div>
              <div>
                <label className={ui.label}>Documento</label>
                <input className={ui.input} value={fForm.documento || ""} onChange={(e) => setFForm({ ...fForm, documento: e.target.value })} />
              </div>
              <div>
                <label className={ui.label}>Contato</label>
                <input className={ui.input} value={fForm.contato || ""} onChange={(e) => setFForm({ ...fForm, contato: e.target.value })} />
              </div>
              <div>
                <label className={ui.label}>E-mail</label>
                <input className={ui.input} value={fForm.email || ""} onChange={(e) => setFForm({ ...fForm, email: e.target.value })} />
              </div>
              <div>
                <label className={ui.label}>Categoria</label>
                <input className={ui.input} value={fForm.categoria || ""} onChange={(e) => setFForm({ ...fForm, categoria: e.target.value })} />
              </div>
              <button className={ui.btnAmber}>Salvar</button>
            </form>
          </div>

          <div className="lg:col-span-2">
            <div className={ui.card}>
              <div className={ui.header}>Fornecedores</div>
              <div className="mt-2">
                {fornecs.length === 0 ? (
                  <div className="text-xs text-slate-400">Nenhum fornecedor cadastrado.</div>
                ) : (
                  <div className="space-y-2">
                    {fornecs.map((f) => (
                      <div key={f.id} className={ui.subcard}>
                        <div className="flex items-center justify-between">
                          <div className="text-sm">{f.nome}</div>
                          <div className="flex gap-2">
                            <button className={ui.btn} onClick={() => editarF(f)}>
                              Editar
                            </button>
                            <button className={ui.btn} onClick={() => removerF(f.id)}>
                              Remover
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Nova OC */}
      {tab === "oc" && (
        <div className={ui.card}>
          {editId && (
            <div className="rounded-md border border-amber-700/40 bg-amber-900/20 px-3 py-2 text-sm text-amber-200">
              Editando a OC selecionada. Para criar uma nova, clique em “Ordens” e depois “Nova OC”.
            </div>
          )}

          <div className="grid gap-3 mt-3">
            <div className="grid gap-1">
              <label className={ui.label}>Fornecedor *</label>
              <select className={ui.select} value={fornId} onChange={(e) => setFornId(e.target.value)}>
                <option value="">Selecione…</option>
                {fornecs.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome}
                  </option>
                ))}
              </select>
              {fornecs.length === 0 && (
                <div className="text-[11px] text-slate-400">Cadastre fornecedores na aba ao lado.</div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid gap-1">
                <label className={ui.label}>Obra *</label>
                <select className={ui.select} value={obraId} onChange={(e) => setObraId(e.target.value)}>
                  {obraOpts.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1">
                <label className={ui.label}>Data</label>
                <input type="date" className={ui.input} value={data} onChange={(e) => setData(e.target.value)} />
              </div>
            </div>

            {/* Itens */}
            <div className="rounded-md border border-slate-800 overflow-hidden">
              <div className="px-3 py-2 text-xs text-slate-300 font-medium bg-slate-900/60 border-b border-slate-800">
                Insumos desta OC — preencha <b>Insumo</b>, <b>Unidade</b>, <b>Quantidade</b> e <b>Valor unit. (R$)</b>
              </div>

              <table className="w-full">
                <thead>
                  <tr>
                    <HeadCell>Insumo</HeadCell>
                    <HeadCell>Unidade</HeadCell>
                    <HeadCell>Quantidade</HeadCell>
                    <HeadCell>Valor unit. (R$)</HeadCell>
                    <HeadCell>Subtotal</HeadCell>
                    <HeadCell>Ações</HeadCell>
                  </tr>
                </thead>
                <tbody>
                  {itens.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-3 text-[12px] text-slate-400">
                        Nenhum insumo adicionado.
                      </td>
                    </tr>
                  ) : (
                    itens.map((i, idx) => (
                      <tr key={i.id} className={idx % 2 ? "bg-slate-900/40" : ""}>
                        <td className="px-3 py-2 text-sm text-slate-200">{i.nome}</td>
                        <td className="px-3 py-2 text-sm text-slate-200">{i.un}</td>
                        <td className="px-3 py-2 text-sm text-slate-200">{i.qtd}</td>
                        <td className="px-3 py-2 text-sm text-slate-200">R$ {fmtBRL(i.valor)}</td>
                        <td className="px-3 py-2 text-sm font-medium text-amber-300">
                          R$ {fmtBRL(i.qtd * i.valor)}
                        </td>
                        <td className="px-3 py-2">
                          <button className={ui.btn} onClick={() => delItem(i.id)}>
                            Remover
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                  {itens.length > 0 && (
                    <tr className="bg-slate-900/40">
                      <td colSpan={6} className="px-3 py-2 text-[12px] text-slate-300">
                        Subtotal • Insumos: {itens.length} —{" "}
                        <b className="ml-1 text-slate-100">R$ {fmtBRL(totalParcial)}</b>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Linha de inserção */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 bg-slate-900/50 border-t border-slate-800">
                <div className="sm:col-span-5 grid gap-1">
                  <label className={ui.label}>Insumo *</label>
                  <input
                    className={ui.input}
                    placeholder="Ex.: Cimento CP-II"
                    value={itNome}
                    onChange={(e) => setItNome(e.target.value)}
                    onKeyDown={onItemKeyDown}
                  />
                </div>

                <div className="sm:col-span-2 grid gap-1">
                  <label className={ui.label}>Unidade</label>
                  <select
                    className={ui.select}
                    value={itUn}
                    onChange={(e) => setItUn(e.target.value as Unidade)}
                    onKeyDown={onItemKeyDown}
                  >
                    {UNIDADES.map((u) => (
                      <option key={u}>{u}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2 grid gap-1">
                  <label className={ui.label}>Quantidade</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    className={ui.input}
                    value={itQtd || 0}
                    onChange={(e) => setItQtd(Number(e.target.value || 0))}
                    onKeyDown={onItemKeyDown}
                  />
                </div>

                <div className="sm:col-span-2 grid gap-1">
                  <label className={ui.label}>Valor unit. (R$)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    className={ui.input}
                    value={itVal || 0}
                    onChange={(e) => setItVal(Number(e.target.value || 0))}
                    onKeyDown={onItemKeyDown}
                  />
                </div>

                <div className="sm:col-span-1 flex items-end">
                  <button onClick={addItem} className={ui.btn}>
                    Adicionar
                  </button>
                </div>
              </div>

              {/* Total band */}
              <div className="bg-amber-600/90 text-white px-3 py-2 flex items-center justify-between">
                <div className="text-sm font-medium">Total</div>
                <div className="text-sm font-bold">R$ {fmtBRL(totalParcial)}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button onClick={salvarOC} className={ui.btnAmber}>
                {editId ? "Salvar alterações" : "Criar OC"}
              </button>
              {editId && (
                <button onClick={resetForm} className={ui.btn}>
                  Cancelar edição
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Ordens (lista) */}
      {tab === "lista" && (
        <div className={ui.card}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-300">Filtrar por fornecedor:</span>
            <select className={ui.select + " w-auto"} value={filtroForn} onChange={(e) => setFiltroForn(e.target.value)}>
              <option value="">Todos</option>
              {Array.from(new Set(ocs.map((o) => o.fornecedor)))
                .sort()
                .map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
            </select>
            <div className="ml-auto">
              <button onClick={() => setTab("oc")} className={ui.btn}>
                Nova OC
              </button>
            </div>
          </div>

          {ocsFiltradas.length === 0 ? (
            <div className="text-xs text-slate-400">Nenhuma OC.</div>
          ) : (
            <div className="overflow-x-auto rounded-md">
              <table className="w-full rounded-lg overflow-hidden">
                <thead>
                  <tr>
                    <HeadCell>Nº</HeadCell>
                    <HeadCell>Fornecedor</HeadCell>
                    <HeadCell>Obra</HeadCell>
                    <HeadCell>Data</HeadCell>
                    <HeadCell>Itens</HeadCell>
                    <HeadCell>Total</HeadCell>
                    <HeadCell>Status</HeadCell>
                    <HeadCell className="">Ações</HeadCell>
                  </tr>
                </thead>
                <tbody>
                  {ocsFiltradas.map((oc, idx) => (
                    <tr key={oc.id} className={idx % 2 ? "bg-slate-900/40" : ""}>
                      <td className="px-3 py-2 text-sm text-slate-200">{oc.numero}</td>
                      <td className="px-3 py-2 text-sm text-slate-200">{oc.fornecedor}</td>
                      <td className="px-3 py-2 text-sm text-slate-200">{oc.obraNome}</td>
                      <td className="px-3 py-2 text-sm text-slate-200">
                        {new Date(oc.data).toLocaleDateString("pt-BR")}
                      </td>
                      <td className="px-3 py-2 text-sm text-slate-200">{oc.itens.length}</td>
                      <td className="px-3 py-2 text-sm font-semibold text-amber-300">
                        R$ {fmtBRL(oc.total)}
                      </td>
                      <td className="px-3 py-2 text-[12px]">
                        <span
                          className={
                            oc.status === "Cotada"
                              ? "inline-flex px-2 py-0.5 rounded-full bg-sky-900/30 text-sky-300 ring-1 ring-sky-800/40"
                              : oc.status === "EmAprovacao"
                              ? "inline-flex px-2 py-0.5 rounded-full bg-amber-900/30 text-amber-300 ring-1 ring-amber-800/40"
                              : oc.status === "Aprovada"
                              ? "inline-flex px-2 py-0.5 rounded-full bg-violet-900/30 text-violet-300 ring-1 ring-violet-800/40"
                              : oc.status === "Recebida"
                              ? "inline-flex px-2 py-0.5 rounded-full bg-emerald-900/30 text-emerald-300 ring-1 ring-emerald-800/40"
                              : "inline-flex px-2 py-0.5 rounded-full bg-slate-900/30 text-slate-300 ring-1 ring-slate-800/40"
                          }
                        >
                          {oc.status === "EmAprovacao" ? "Em aprovação" : oc.status}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1.5">
                          <button title="Editar OC" onClick={() => editarOC(oc)} className={ui.btn}>
                            Editar
                          </button>

                          {oc.status === "Cotada" && (
                            <button onClick={() => enviarParaAprovacao(oc)} className={ui.btn}>
                              Enviar p/ aprovação
                            </button>
                          )}
                          {oc.status === "EmAprovacao" && (
                            <>
                              <button onClick={() => aprovarOC(oc)} className={ui.btn}>
                                Aprovar
                              </button>
                              <button onClick={() => reprovarOC(oc)} className={ui.btn}>
                                Reprovar
                              </button>
                            </>
                          )}
                          {oc.status === "Aprovada" && (
                            <button onClick={() => receberOC(oc)} className={ui.btn}>
                              Receber
                            </button>
                          )}
                          {oc.status !== "Recebida" && oc.status !== "Cancelada" && (
                            <button onClick={() => cancelarOC(oc)} className={ui.btn}>
                              Cancelar
                            </button>
                          )}
                          <button onClick={() => duplicarOC(oc)} className={ui.btn}>
                            Duplicar
                          </button>
                          <button onClick={() => removerOC(oc.id)} className={ui.btn}>
                            Remover
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* =================== Estoque =================== */
export function Estoque() {
  const [movs, setMovs] = useState<EstMov[]>(load<EstMov[]>(LS_ADDONS.estoque, []));
  useEffect(() => save(LS_ADDONS.estoque, movs), [movs]);

  // Saneamento: remove movimentos órfãos (ligados a OCs apagadas)
  const ocNumFrom = (s?: string | null) => {
    if (!s) return null;
    const m = s.match(/OC\s+([0-9]{4}-[0-9]{4,})/i);
    return m ? m[1] : null;
  };
  useEffect(() => {
    const ocsAtuais = load<OC[]>(LS_ADDONS.compras, []);
    const vivos = new Set(ocsAtuais.map((o) => o.numero));
    const sane = movs.filter((m) => {
      if (!m.origem?.startsWith("OC ")) return true;
      const num = ocNumFrom(m.origem);
      if (num) return vivos.has(num);
      for (const n of vivos) if (m.origem.includes(n)) return true;
      return false;
    });
    if (sane.length !== movs.length) setMovs(sane);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Consolidação por item/un
  const pos = useMemo(() => {
    const map = new Map<string, { item: string; un: Unidade; qtd: number }>();
    for (const m of movs) {
      const k = `${m.item}__${m.un}`;
      const cur = map.get(k) || { item: m.item, un: m.un, qtd: 0 };
      cur.qtd += m.qtd;
      map.set(k, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.item.localeCompare(b.item));
  }, [movs]);

  // KPIs
  const totalItens = pos.length;
  const totalQtd = pos.reduce((a, p) => a + p.qtd, 0);
  const ult7 = movs.filter((m) => Date.now() - new Date(m.data).getTime() <= 7 * 86400000).length;

  const KpiCard = ({ title, value }: { title: string; value: string }) => (
    <div className={ui.subcard}>
      <div className="text-xs font-medium text-slate-300">{title}</div>
      <div className="mt-1 text-xl font-semibold text-slate-100">{value}</div>
    </div>
  );

  const [busca, setBusca] = useState("");
  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return pos;
    return pos.filter((p) => p.item.toLowerCase().includes(q) || p.un.toLowerCase().includes(q));
  }, [pos, busca]);

  // remover posição (apaga TODAS as movimentações desse item/un)
  const removerPos = (item: string, un: Unidade) => {
    if (!confirm(`Remover ${item} (${un}) do estoque?`)) return;
    setMovs((arr) => arr.filter((m) => !(m.item === item && m.un === un)));
  };

  return (
    <div className="space-y-4">
      {/* KPIs topo */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <KpiCard title="Itens distintos" value={`${totalItens}`} />
        <KpiCard title="Quantidade total" value={`${totalQtd}`} />
        <KpiCard title="Movs. 7 dias" value={`${ult7}`} />
      </div>

      {/* Posição de estoque */}
      <div className={ui.card}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className={ui.header}>Posição de estoque (consolidado)</div>
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Filtrar item ou unidade…"
            className={ui.inputXs + " w-64"}
          />
        </div>

        {filtrados.length === 0 ? (
          <div className="text-xs text-slate-400">Sem itens.</div>
        ) : (
          <div className="overflow-x-auto rounded-md">
            <table className="w-full">
              <thead>
                <tr>
                  <HeadCell>Item</HeadCell>
                  <HeadCell>Unidade</HeadCell>
                  <HeadCell>Quantidade</HeadCell>
                  <HeadCell>Ações</HeadCell>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((p, i) => (
                  <tr key={`${p.item}-${p.un}`} className={i % 2 ? "bg-slate-900/40" : ""}>
                    <td className="px-3 py-2 text-sm text-slate-200">{p.item}</td>
                    <td className="px-3 py-2 text-sm text-slate-200">{p.un}</td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center rounded-full bg-emerald-900/30 text-emerald-300 ring-1 ring-emerald-800/40 px-2 py-0.5 text-[12px]">
                        {p.qtd}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <button onClick={() => removerPos(p.item, p.un)} className={ui.btn}>
                        Remover
                      </button>
                    </td>
                  </tr>
                ))}
                {/* Total band */}
                <tr className="bg-slate-900/70 text-slate-100">
                  <td className="px-3 py-2 text-sm font-medium">Total</td>
                  <td className="px-3 py-2" />
                  <td className="px-3 py-2 text-sm font-bold">{totalQtd}</td>
                  <td className="px-3 py-2" />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Últimos movimentos */}
      <div className={ui.card}>
        <div className={ui.header + " mb-2"}>Movimentações (últimas)</div>
        {movs.length === 0 ? (
          <div className="text-xs text-slate-400">Sem movimentos.</div>
        ) : (
          <div className="overflow-x-auto rounded-md">
            <table className="w-full">
              <thead>
                <tr>
                  <HeadCell>Data</HeadCell>
                  <HeadCell>Item</HeadCell>
                  <HeadCell>Un</HeadCell>
                  <HeadCell>Quantidade</HeadCell>
                  <HeadCell>Origem</HeadCell>
                </tr>
              </thead>
              <tbody>
                {movs.slice(0, 50).map((m, i) => (
                  <tr key={m.id} className={i % 2 ? "bg-slate-900/40" : ""}>
                    <td className="px-3 py-2 text-sm text-slate-200">
                      {new Date(m.data).toLocaleDateString("pt-BR")}
                    </td>
                    <td className="px-3 py-2 text-sm font-medium text-slate-100">{m.item}</td>
                    <td className="px-3 py-2 text-sm text-slate-200">{m.un}</td>
                    <td className="px-3 py-2 text-sm text-slate-200">+{m.qtd}</td>
                    <td className="px-3 py-2 text-[12px] text-slate-400">{m.origem || "—"}</td>
                  </tr>
                ))}
                <tr className="bg-slate-900/70 text-slate-100">
                  <td className="px-3 py-2 text-sm font-medium" colSpan={3}>
                    Total exibido
                  </td>
                  <td className="px-3 py-2 text-sm font-bold">
                    +{movs.slice(0, 50).reduce((a, m) => a + m.qtd, 0)}
                  </td>
                  <td className="px-3 py-2" />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* =================== Financeiro =================== */
export function Financeiro() {
  const [fin, setFin] = useState<LancFinanceiro[]>(load<LancFinanceiro[]>(LS_ADDONS.financeiro, []));
  useEffect(() => save(LS_ADDONS.financeiro, fin), [fin]);

  const somar = (arr: LancFinanceiro[], f: (l: LancFinanceiro) => boolean) =>
    arr.filter(f).reduce((acc, l) => acc + (l.valor || 0), 0);

  // ROI
  const LS_INVEST = "crm-obras-addons:invest-marketing";
  const [invest, setInvest] = useState<number>(load<number>(LS_INVEST, 0));
  useEffect(() => save(LS_INVEST, invest), [invest]);

  // Filtro por período
  type ViewKind = "todos" | "recebidos" | "pagos";
  type Preset = "hoje" | "semana" | "mes" | "custom";

  const [view, setView] = useState<ViewKind>("todos");
  const [preset, setPreset] = useState<Preset>("mes");
  const [refDate, setRefDate] = useState<string>(todayYMD());
  const [startDate, setStartDate] = useState<string>(todayYMD());
  const [endDate, setEndDate] = useState<string>(todayYMD());

  // Deeplink recebido do Dashboard
  useEffect(() => {
    try {
      const raw = localStorage.getItem("crm-obras:addons:financeiro:deeplink");
      if (!raw) return;
      const d = JSON.parse(raw);
      if (!d.ts || Date.now() - d.ts > 180000) return;

      if (d.preset) setPreset(d.preset as Preset);
      if (d.view) setView(d.view as ViewKind);
      if (d.start) {
        setStartDate(d.start);
        setPreset("custom");
      }
      if (d.end) {
        setEndDate(d.end);
        setPreset("custom");
      }
      if (d.preset && d.preset !== "custom") setRefDate(todayYMD());

      localStorage.removeItem("crm-obras:addons:financeiro:deeplink");
    } catch {}
  }, []);

  // KPIs globais
  const faturamentoBruto = somar(fin, (l) => l.tipo === "receber");
  const aReceber = somar(fin, (l) => l.tipo === "receber" && l.status !== "Recebido");
  const aPagar = somar(fin, (l) => l.tipo === "pagar" && l.status !== "Pago");
  const recebidos = somar(fin, (l) => l.tipo === "receber" && l.status === "Recebido");
  const pagos = somar(fin, (l) => l.tipo === "pagar" && l.status === "Pago");
  const lucro = recebidos - pagos;
  const saldoProjetado = recebidos + aReceber - (pagos + aPagar);
  const roi = invest > 0 ? (lucro / invest) * 100 : 0;

  const range = useMemo(() => {
    let start: Date, end: Date;
    if (preset !== "custom") {
      const base = new Date(refDate + "T00:00:00");
      if (preset === "hoje") {
        start = new Date(base);
        start.setHours(0, 0, 0, 0);
        end = new Date(base);
        end.setHours(23, 59, 59, 999);
      } else if (preset === "semana") {
        const mondayIdx = (base.getDay() + 6) % 7;
        start = new Date(base);
        start.setDate(base.getDate() - mondayIdx);
        start.setHours(0, 0, 0, 0);
        end = new Date(start);
        end.setDate(start.getDate() + 6);
        end.setHours(23, 59, 59, 999);
      } else {
        start = new Date(base);
        start.setDate(1);
        start.setHours(0, 0, 0, 0);
        end = new Date(start);
        end.setMonth(start.getMonth() + 1, 0);
        end.setHours(23, 59, 59, 999);
      }
    } else {
      start = new Date((startDate || todayYMD()) + "T00:00:00");
      end = new Date((endDate || startDate || todayYMD()) + "T23:59:59");
      if (end.getTime() < start.getTime()) {
        const t = start;
        start = end;
        end = t;
      }
    }
    return { start, end };
  }, [preset, refDate, startDate, endDate]);

  const inRange = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= range.start.getTime() && t <= range.end.getTime();
  };

  // Considera vencimento OU criação para aparecer no período
  const finPeriodo = fin.filter((l) => inRange(l.venceEm) || inRange(l.criadoEm));

  const finPeriodoFiltrado =
    view === "recebidos"
      ? finPeriodo.filter((l) => l.tipo === "receber" && l.status === "Recebido")
      : view === "pagos"
      ? finPeriodo.filter((l) => l.tipo === "pagar" && l.status === "Pago")
      : finPeriodo;

  const periodoRecebidos = somar(finPeriodo, (l) => l.tipo === "receber" && l.status === "Recebido");
  const periodoPagos = somar(finPeriodo, (l) => l.tipo === "pagar" && l.status === "Pago");
  const periodoAbertoReceber = somar(finPeriodo, (l) => l.tipo === "receber" && l.status !== "Recebido");
  const periodoAbertoPagar = somar(finPeriodo, (l) => l.tipo === "pagar" && l.status !== "Pago");
  const periodoLucro = periodoRecebidos - periodoPagos;

  // CRUD rápido
  const [tipo, setTipo] = useState<"pagar" | "receber">("pagar");
  const [desc, setDesc] = useState("");
  const [valor, setValor] = useState<number>(0);
  const [vence, setVence] = useState<string>(todayYMD());

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!desc.trim() || !valor) return alert("Descrição e valor são obrigatórios.");
    const novo: LancFinanceiro = {
      id: uid(),
      tipo,
      descricao: desc.trim(),
      valor,
      venceEm: vence,
      status: "Aberto",
      criadoEm: nowISO(),
    };
    setFin((arr) => [novo, ...arr]);
    setDesc("");
    setValor(0);
    setVence(todayYMD());
  };

  const setStatus = (id: string, status: "Aberto" | "Pago" | "Recebido") =>
    setFin((arr) => arr.map((l) => (l.id === id ? { ...l, status } : l)));
  const remove = (id: string) =>
    confirm("Remover lançamento?") && setFin((arr) => arr.filter((l) => l.id !== id));

  const ordenados = [...finPeriodoFiltrado].sort((a, b) => {
    const rank = (l: LancFinanceiro) => (l.status === "Aberto" ? 0 : 1);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    return new Date(a.venceEm).getTime() - new Date(b.venceEm).getTime();
  });

  const Kpi = ({ title, value, hint }: { title: string; value: string; hint?: string }) => (
    <div className={ui.subcard}>
      <div className="text-[11px] text-slate-300">{title}</div>
      <div className="mt-1 text-xl font-semibold text-slate-100">{value}</div>
      {hint ? <div className="mt-1 text-[10px] text-slate-400">{hint}</div> : null}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* KPIs topo */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Kpi title="Faturamento bruto" value={`R$ ${fmtBRL(faturamentoBruto)}`} />
        <Kpi title="Lucro (realizado)" value={`R$ ${fmtBRL(lucro)}`} />
        <Kpi title="ROI (%)" value={invest > 0 ? `${roi.toFixed(1)} %` : "—"} hint="(Lucro ÷ Investimento) × 100" />
        <Kpi title="A pagar" value={`R$ ${fmtBRL(aPagar)}`} />
        <Kpi title="A receber" value={`R$ ${fmtBRL(aReceber)}`} />
        <Kpi title="Saldo projetado" value={`R$ ${fmtBRL(saldoProjetado)}`} />
      </div>

      {/* Investimento para ROI */}
      <div className={ui.card}>
        <div className={ui.header}>Investimento em marketing (ROI)</div>
        <input
          type="number"
          min={0}
          value={invest}
          onChange={(e) => setInvest(Number(e.target.value || 0))}
          className={ui.input + " mt-2"}
          placeholder="Ex.: 5000"
        />
      </div>

      {/* GRÁFICOS */}
      <div className={ui.card}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Barras */}
          <div className={ui.subcard}>
            <div className="text-sm font-semibold text-slate-200 mb-3">Pagos vs Recebidos</div>
            <ResponsiveContainer width="100%" height={250}>
              <BarChart
                data={[
                  { name: "Recebidos", valor: periodoRecebidos },
                  { name: "Pagos", valor: periodoPagos },
                ]}
                margin={{ top: 12, right: 16, bottom: 8, left: 8 }}
              >
                <CartesianGrid stroke={CHART.GRID} />
                <XAxis dataKey="name" stroke={CHART.TEXT} axisLine={false} tickLine={false} />
                <YAxis stroke={CHART.TEXT} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="valor" fill={CHART.EMER} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Pizza */}
          <div className={ui.subcard}>
            <div className="text-sm font-semibold text-slate-200 mb-3">Composição do saldo</div>
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Tooltip contentStyle={tooltipStyle} />
                <Pie
                  data={[
                    { name: "Recebidos", value: periodoRecebidos },
                    { name: "A receber", value: periodoAbertoReceber },
                    { name: "Pagos", value: periodoPagos },
                    { name: "A pagar", value: periodoAbertoPagar },
                  ]}
                  dataKey="value"
                  nameKey="name"
                  outerRadius={100}
                  label
                >
                  <Cell fill={CHART.EMER} />
                  <Cell fill={CHART.GREEN} />
                  <Cell fill={CHART.ROSE} />
                  <Cell fill={CHART.GOLD} />
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Filtro por período */}
      <div className={ui.card}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-300">Período:</span>
            {(["hoje", "semana", "mes"] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPreset(p)}
                className={`${ui.btn} ${preset === p ? "border-amber-500/60 bg-amber-600 text-white" : ""}`}
              >
                {p === "hoje" ? "Hoje" : p === "semana" ? "Semana" : "Mês"}
              </button>
            ))}
            <button
              onClick={() => setPreset("custom")}
              className={`${ui.btn} ${preset === "custom" ? "border-amber-500/60 bg-amber-600 text-white" : ""}`}
              title="Selecionar intervalo livre"
            >
              Intervalo…
            </button>
          </div>

          {preset !== "custom" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:w-[380px]">
              <div className="grid gap-1">
                <label className={ui.label}>
                  {preset === "hoje" ? "Data" : preset === "semana" ? "Qualquer dia da semana" : "Qualquer dia do mês"}
                </label>
                <input type="date" value={refDate} onChange={(e) => setRefDate(e.target.value)} className={ui.input} />
              </div>
              <div className="grid gap-1">
                <label className={ui.label}>Visão</label>
                <select value={view} onChange={(e) => setView(e.target.value as ViewKind)} className={ui.select}>
                  <option value="todos">Todos</option>
                  <option value="recebidos">Apenas Recebidos</option>
                  <option value="pagos">Apenas Pagos</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:w-[520px]">
              <div className="grid gap-1">
                <label className={ui.label}>Início</label>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={ui.input} />
              </div>
              <div className="grid gap-1">
                <label className={ui.label}>Fim</label>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={ui.input} />
              </div>
              <div className="grid gap-1">
                <label className={ui.label}>Visão</label>
                <select value={view} onChange={(e) => setView(e.target.value as ViewKind)} className={ui.select}>
                  <option value="todos">Todos</option>
                  <option value="recebidos">Apenas Recebidos</option>
                  <option value="pagos">Apenas Pagos</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Resumo período */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-3">
          <div className={ui.subcard}>
            <div className="text-[11px] text-slate-300">Recebidos</div>
            <div className="text-xl font-bold text-slate-100">R$ {fmtBRL(periodoRecebidos)}</div>
          </div>
          <div className={ui.subcard}>
            <div className="text-[11px] text-slate-300">Pagos</div>
            <div className="text-xl font-bold text-slate-100">R$ {fmtBRL(periodoPagos)}</div>
          </div>
          <div className={ui.subcard}>
            <div className="text-[11px] text-slate-300">A receber</div>
            <div className="text-xl font-bold text-slate-100">R$ {fmtBRL(periodoAbertoReceber)}</div>
          </div>
          <div className={ui.subcard}>
            <div className="text-[11px] text-slate-300">A pagar</div>
            <div className="text-xl font-bold text-slate-100">R$ {fmtBRL(periodoAbertoPagar)}</div>
          </div>
          <div className={ui.subcard}>
            <div className="text-[11px] text-slate-300">Lucro</div>
            <div className={`text-xl font-bold ${periodoLucro >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
              R$ {fmtBRL(periodoLucro)}
            </div>
          </div>
        </div>
      </div>

      {/* Novo lançamento */}
      <form onSubmit={add} className={ui.card}>
        <div className={ui.header}>Novo lançamento</div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mt-2">
          <select value={tipo} onChange={(e) => setTipo(e.target.value as any)} className={ui.select}>
            <option value="pagar">Pagar</option>
            <option value="receber">Receber</option>
          </select>
          <input placeholder="Descrição *" value={desc} onChange={(e) => setDesc(e.target.value)} className={ui.input} />
          <input
            type="number"
            min={0}
            value={valor || ""}
            onChange={(e) => setValor(Number(e.target.value || 0))}
            className={ui.input}
            placeholder="Valor (R$)"
          />
          <input type="date" value={vence} onChange={(e) => setVence(e.target.value)} className={ui.input} />
        </div>
        <button className={`${ui.btnAmber} mt-3 w-full sm:w-auto`}>Adicionar</button>
      </form>

      {/* Lista no período */}
      <div className={ui.card}>
        <div className={ui.header + " mb-2"}>Lançamentos no período</div>

        {ordenados.length === 0 ? (
          <div className="text-xs text-slate-400">Nenhum lançamento neste período/visão.</div>
        ) : (
          <div className="overflow-x-auto rounded-md">
            <table className="w-full">
              <thead>
                <tr>
                  <HeadCell>Tipo</HeadCell>
                  <HeadCell>Descrição</HeadCell>
                  <HeadCell>Valor</HeadCell>
                  <HeadCell>Vencimento</HeadCell>
                  <HeadCell>Status</HeadCell>
                  <HeadCell>Ações</HeadCell>
                </tr>
              </thead>
              <tbody>
                {ordenados.map((l, i) => (
                  <tr key={l.id} className={i % 2 ? "bg-slate-900/40" : ""}>
                    <td className="px-3 py-2 text-sm">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] ${
                          l.tipo === "pagar"
                            ? "bg-rose-900/30 text-rose-300 ring-1 ring-rose-800/40"
                            : "bg-emerald-900/30 text-emerald-300 ring-1 ring-emerald-800/40"
                        }`}
                      >
                        {l.tipo === "pagar" ? "Pagar" : "Receber"}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-sm text-slate-200">{l.descricao}</td>
                    <td className="px-3 py-2 text-sm font-semibold text-amber-300">R$ {fmtBRL(l.valor)}</td>
                    <td className="px-3 py-2 text-sm text-slate-200">
                      {new Date(l.venceEm).toLocaleDateString("pt-BR")}
                    </td>
                    <td className="px-3 py-2">
                      <select
                        value={l.status}
                        onChange={(e) => setStatus(l.id, e.target.value as "Aberto" | "Pago" | "Recebido")}
                        className={ui.selectXs + " w-auto"}
                      >
                        {l.tipo === "pagar" ? (
                          <>
                            <option>Aberto</option>
                            <option>Pago</option>
                          </>
                        ) : (
                          <>
                            <option>Aberto</option>
                            <option>Recebido</option>
                          </>
                        )}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <button className={ui.btn} onClick={() => remove(l.id)}>
                        Remover
                      </button>
                    </td>
                  </tr>
                ))}
                {/* Total linha */}
                <tr className="bg-slate-900/70 text-slate-100">
                  <td className="px-3 py-2 text-sm font-medium" colSpan={2}>
                    Totais do período
                  </td>
                  <td className="px-3 py-2 text-sm font-bold">R$ {fmtBRL(periodoRecebidos - periodoPagos)}</td>
                  <td className="px-3 py-2" />
                  <td className="px-3 py-2" />
                  <td className="px-3 py-2" />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
