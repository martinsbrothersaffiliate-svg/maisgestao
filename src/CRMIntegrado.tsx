 import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ResponsiveContainer,
  PieChart, Pie, Cell, Label, Legend, Tooltip,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, LabelList, ReferenceLine,
} from "recharts";
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  useLocation,
  useNavigate,
} from "react-router-dom";

// === ADDONS (NOVOS MÓDULOS) ===
import { Compras, Estoque, Financeiro } from "./crm-obras-addons";

// === LOGO OFICIAL (coloque o arquivo em src/assets/Alarcon-Dalbone-logo.png) ===
import logoAD from "./assets/Alarcon-Dalbone-logo.png";

/* ===================== Tipos / Constantes / Helpers ===================== */
type KPIType = "positive" | "negative" | "neutral";

type Origem = "Site" | "WhatsApp" | "Indicação" | "Feira" | "Outro";
type LeadStage = "Novo" | "Qualificado" | "Proposta" | "Ganho" | "Perdido";
type Lead = {
  id: string;
  nome: string;
  origem: Origem;
  telefone?: string;
  email?: string;
  observacoes?: string;
  etapa: LeadStage;
  criadoEm: string;
};

type OportunidadeStage =
  | "Qualificação"
  | "Proposta"
  | "Negociação"
  | "Ganha"
  | "Perdida";
type Oportunidade = {
  id: string;
  titulo: string;
  cliente: string;
  leadId?: string;
  valor?: number;
  etapa: OportunidadeStage;
  criadoEm: string;
  engenheiro?: string;
  endereco?: string;
  prazo?: string; // yyyy-mm-dd
};

type ObraStatus = "Mobilização" | "Execução" | "Vistoria" | "Entrega";
type ChecklistItem = { id: string; texto: string; done: boolean };
type ChecklistGroup = { id: string; titulo: string; itens: ChecklistItem[] };
type Diario = { id: string; data: string; texto: string };

type Obra = {
  id: string;
  nome: string;
  endereco: string;
  engenheiro: string;
  prazo: string;
  status: ObraStatus;
  checklist: ChecklistGroup[];
  diario: Diario[];
  oppId?: string;
};

type TicketStatus = "Aberto" | "Em andamento" | "Resolvido";
type Ticket = {
  id: string;
  obra?: string;
  titulo: string;
  categoria:
    | "Estrutural"
    | "Acabamento"
    | "Instalações"
    | "Documentação"
    | "Outro";
  prioridade: "Baixa" | "Média" | "Alta";
  status: TicketStatus;
  slaHoras: number;
  criadoEm: string;
  venceEm: string;
};

type Documento = {
  id: string;
  nome: string;
  tipo:
    | "Contrato"
    | "Proposta"
    | "Licença"
    | "Nota Fiscal"
    | "Medição"
    | "Laudo"
    | "Outro";
  obra?: string;
  base64?: string;
  criadoEm: string;
};

type Settings = { empresa: string; moeda: string; slaPadraoHoras: number };

/* === Perfil para o header === */
type UserProfile = {
  name: string;
  role?: string;
  email?: string;
  photoURL?: string;
};

const ETAPAS_LEAD: LeadStage[] = ["Novo", "Qualificado", "Proposta", "Ganho", "Perdido"];
const ORIGENS: Origem[] = ["Site", "WhatsApp", "Indicação", "Feira", "Outro"];
const ETAPAS_OPP: OportunidadeStage[] = ["Qualificação", "Proposta", "Negociação", "Ganha", "Perdida"];
const STATUS_OBRA: ObraStatus[] = ["Mobilização", "Execução", "Vistoria", "Entrega"];

const LS = {
  leads: "crm-obras:leads",
  opps: "crm-obras:opps",
  obras: "crm-obras:obras",
  tickets: "crm-obras:tickets",
  docs: "crm-obras:docs",
  settings: "crm-obras:settings",
  selObra: "crm-obras:sel-obra",
  user: "crm-obras:user",
};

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
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");
const nowISO = () => new Date().toISOString();
const todayYMD = () => new Date().toISOString().slice(0, 10);
const timeLeft = (venceEmISO: string) => {
  const ms = new Date(venceEmISO).getTime() - Date.now();
  const neg = ms < 0;
  const abs = Math.abs(ms);
  const h = Math.floor(abs / 36e5);
  const m = Math.floor((abs % 36e5) / 6e4);
  return (neg ? "-" : "") + `${h}h ${m}m`;
};
const csvEscape = (s: any) => `"${String(s ?? "").replace(/"/g, '""')}"`;

/* ===================== CSV helper ===================== */
function parseCSV(txt: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (inQ) {
      if (ch === '"') {
        if (txt[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQ = false;
      } else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ",") {
        row.push(cur);
        cur = "";
      } else if (ch === "\n") {
        row.push(cur);
        rows.push(row);
        row = [];
        cur = "";
      } else if (ch !== "\r") cur += ch;
    }
  }
  row.push(cur);
  rows.push(row);
  return rows.filter((r) => r.some((c) => c.trim()));
}

/* ===================== Checklist helpers ===================== */
const defaultChecklist = (): ChecklistGroup[] => [
  { id: uid(), titulo: "Fundação", itens: [] },
  { id: uid(), titulo: "Estrutura", itens: [] },
  { id: uid(), titulo: "Instalações", itens: [] },
  { id: uid(), titulo: "Acabamento", itens: [] },
];

function migrateObrasShape(raw: any[]): Obra[] {
  return (raw as any[]).map((o: any) => {
    if (Array.isArray(o.checklist) && o.checklist.length && o.checklist[0]?.texto && !o.checklist[0]?.itens) {
      const geral: ChecklistGroup = {
        id: uid(),
        titulo: "Geral",
        itens: o.checklist.map((c: any) => ({ id: uid(), texto: c.texto, done: !!c.done })),
      };
      return { ...o, checklist: [geral, ...defaultChecklist()] } as Obra;
    }
    return o as Obra;
  });
}

/* ===================== Sidebar + BottomNav ===================== */
function useTitle() {
  const { pathname } = useLocation();
  if (pathname === "/") return "Seu acompanhamento";
  const map: Record<string, string> = {
    "/leads": "Leads",
    "/oportunidades": "Oportunidades",
    "/obras": "Obras",
    "/documentos": "Documentos",
    "/relatorios": "Relatórios",
    "/configuracoes": "Configurações",
    "/compras": "Compras",
    "/estoque": "Estoque",
    "/financeiro": "Financeiro",
  };
  return map[pathname] ?? "CRM Obras";
}

/* Ícones */
const IcUsers = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
    <path d="M23 21v-2a4 4 0 0 0-3-3.9"/><path d="M16 3.1a4 4 0 0 1 0 7.8"/>
  </svg>
);
const IcCrane = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 21h18M6 21V7h10l-2-3H6"/><rect x="14" y="7" width="4" height="7"/>
  </svg>
);
const IcBox = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 8v8l-9 5-9-5V8l9-5 9 5z"/><path d="M3.3 7.3 12 12l8.7-4.7"/>
  </svg>
);
const IcMoney = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="9"/><path d="M8 12h5a2 2 0 1 1 0 4h-2a2 2 0 1 1 0-4"/><path d="M12 7v2M12 15v2"/>
  </svg>
);
const IcCog = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3"/>
    <path d="M19.4 15a1.7 1.7 0 0 0 .4 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.4 1.7 1.7 0 0 0-1 1.6 2 2 0 1 1-4 0 1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.8.4l-.1.1A2 2 0 1 1 3.9 17l.1-.1a1.7 1.7 0  0 0 .4-1.8 1.7 1.7 0 0 0-1.6-1 2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.4-1.8l-.1-.1A2 2 0 1 1 20.1 6.6l-.1.1a1.7 1.7 0 0 0-.4 1.8c.2.5.5.8 1 1a2 2 0 1 1 0 4c-.5.2-.8.5-1 1z"/>
  </svg>
);

/* ===================== LOGO oficial ===================== */
function LogoAD({ className = "" }: { className?: string }) {
  return (
    <img
      src={logoAD}
      alt="Alarcon & Dalbone"
      className={`block select-none ${className}`}
      decoding="async"
      loading="eager"
      draggable={false}
      style={{ objectFit: "contain", imageRendering: "crisp-edges", WebkitImageRendering: "optimize-contrast" }}
    />
  );
}

/* ===================== Sidebar (SideDock) — LOGO central e gap menor ===================== */
function SideDock({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mounted, setMounted] = React.useState(open);
  const [show, setShow] = React.useState(open);

  React.useEffect(() => {
    if (open) {
      setMounted(true);
      requestAnimationFrame(() => setShow(true));
    } else {
      setShow(false);
      const t = setTimeout(() => setMounted(false), 300);
      return () => clearTimeout(t);
    }
  }, [open]);

  if (!mounted) return null;

  const DOCK_WIDTH = "w-56";
  const ITEM_GAP = "gap-3";

  type Item = { to: string; label: string; icon: React.ReactNode };
  const items: Item[] = [
    { to: "/", label: "Painel", icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 10.5 12 3l9 7.5"/><path d="M5 10v10h14V10"/>
      </svg>
    )},
    { to: "/leads", label: "Cadastro de Clientes", icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
        <path d="M23 21v-2a4 4 0 0 0-3-3.9"/><path d="M16 3.1a4 4 0 0 1 0 7.8"/>
      </svg>
    )},
    { to: "/oportunidades", label: "Oportunidades", icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 12h18"/><path d="M3 6h18"/><path d="M3 18h18"/>
      </svg>
    )},
    { to: "/obras", label: "Obras", icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 21h18M6 21V7h10l-2-3H6"/><rect x="14" y="7" width="4" height="7"/>
      </svg>
    )},
    { to: "/documentos", label: "Documentos", icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0  0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>
      </svg>
    )},
    { to: "/compras", label: "Compras", icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 6h15l-1.5 9H7.5L6 6z"/><path d="M6 6 5 3H3"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>
      </svg>
    )},
    { to: "/estoque", label: "Estoque", icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 8v8l-9 5-9-5V8l9-5 9 5z"/><path d="M3.3 7.3 12 12l8.7-4.7"/>
      </svg>
    )},
    { to: "/financeiro", label: "Finanças", icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9"/><path d="M8 12h5a2 2 0 1 1 0 4h-2a2 2 0 1 1 0-4"/><path d="M12 7v2M12 15v2"/>
      </svg>
    )},
    { to: "/relatorios", label: "Relatórios", icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 3v18h18"/><path d="M7 15v3"/><path d="M11 10v8"/><path d="M15 7v11"/>
      </svg>
    )},
    { to: "/configuracoes", label: "Configurações", icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3"/>
        <path d="M19.4 15a1.7 1.7 0 0 0 .4 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.4 1.7 1.7 0 0 0-1 1.6 2 2 0 1 1-4 0 1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.8.4l-.1.1A2 2 0 1 1 3.9 17l.1-.1a1.7 1.7 0  0 0 .4-1.8 1.7 1.7 0 0 0-1.6-1 2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.6-1 1.7 1.7 0  0 0-.4-1.8l-.1-.1A2 2 0 1 1 20.1 6.6l-.1.1a1.7 1.7 0 0 0-.4 1.8c.2.5.5.8 1 1a2 2 0 1 1 0 4c-.5.2-.8.5-1 1z"/>
      </svg>
    )},
  ];

  const chip =
    "h-9 w-9 grid place-items-center rounded-xl bg-gradient-to-br from-orange-600 via-orange-500 to-amber-400 border border-orange-400/50 text-white shadow hover:from-orange-500 hover:via-orange-500 hover:to-amber-300 transition";

  return createPortal(
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        className={
          "fixed inset-0 z-[9997] bg-black/60 transition-opacity duration-300 " +
          (show ? "opacity-100" : "opacity-0 pointer-events-none")
        }
      />

      {/* Placa */}
      <div
        className={
          `fixed left-0 top-0 bottom-0 ${DOCK_WIDTH} z-[9998]
           bg-slate-950 border-r border-slate-800/80 shadow-2xl
           transform transition-transform duration-300 ` +
          (show ? "translate-x-0" : "-translate-x-full")
        }
      />

      {/* Conteúdo */}
      <aside
        className={
          `fixed left-0 top-0 bottom-0 z-[9999] ${DOCK_WIDTH}
           text-slate-100 flex flex-col bg-slate-950/95 backdrop-blur
           transform transition-transform duration-300 ` +
          (show ? "translate-x-0" : "-translate-x-full")
        }
        role="dialog"
        aria-modal="true"
      >
        {/* LOGO centralizada (gap bem curto) */}
        <div className="px-2 pt-2">
          <NavLink to="/" onClick={onClose} aria-label="Ir para o painel" className="block">
            <div className="flex items-center justify-center">
              {/* ajuste fino do tamanho aqui */}
              <LogoAD className="w-[10.5rem] md:w-[11rem] h-auto mx-auto" />
            </div>
          </NavLink>
        </div>

        {/* Botão recolher (coladinho na logo) */}
        <div className="px-2 pt-1 pb-2">
          <button
            onClick={onClose}
            aria-label="Recolher"
            title="Recolher"
            className="mx-auto flex h-7 w-7 items-center justify-center rounded-full
                       bg-gradient-to-br from-orange-600 to-amber-400
                       text-white shadow hover:scale-105 active:scale-95 transition"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 18l-6-6 6-6"/>
            </svg>
          </button>
        </div>

        {/* Itens */}
        <nav className={`mt-0 grid content-start ${ITEM_GAP} px-3`}>
          {items.map((it) => (
            <NavLink
              key={it.to}
              to={it.to}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center ${ITEM_GAP} group rounded-lg px-1 py-1
                 hover:bg-white/5 active:bg-white/10 transition` +
                (isActive ? " bg-white/10" : "")
              }
            >
              <div className={chip}>{it.icon}</div>
              <span className="text-[12px] tracking-wide">{it.label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
    </>,
    document.body
  );
}

/* ============= Helper avatar ============= */
function avatarUrl(u?: UserProfile): string | null {
  if (!u) return null;
  if (u.photoURL) return u.photoURL;
  if (u.email) return `https://unavatar.io/${encodeURIComponent(u.email)}?fallback=false`;
  return null;
}

/* ===================== HEADER ===================== */
function Header() {
  const [open, setOpen] = useState(false);
  const title = useTitle();
  const nav = useNavigate();

  const user = load<UserProfile>(LS.user, { name: "Usuário", role: "Colaborador", email: "" });
  const img = avatarUrl(user);
  const initials =
    (user?.name || "U").split(" ").slice(0, 2).map((s) => s[0]?.toUpperCase()).join("") || "U";

  useEffect(() => {
    if (open) document.body.classList.add("overflow-hidden");
    else document.body.classList.remove("overflow-hidden");
    return () => document.body.classList.remove("overflow-hidden");
  }, [open]);

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 bg-[#0b0e12]">
      <div
        className="relative h-20 w-full rounded-2xl text-white shadow-[0_4px_20px_rgba(0,0,0,.35)] border border-white/10 overflow-hidden"
        style={{
          background:
            "linear-gradient(90deg, #0f2037 0%, #122746 12%, #1b2e4f 20%, #3d3a52 32%, #7a432e 44%, #a75420 58%, #cb6817 74%, #e18412 87%, #f3a61b 100%)",
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,.03)",
        }}
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(80% 100% at 100% 50%, rgba(255,255,255,.10) 0%, rgba(255,255,255,0) 60%)",
          }}
        />

        <div className="relative z-10 h-full px-4 flex items-center">
          <button
            onClick={() => setOpen(true)}
            className="mr-3 h-9 w-9 grid place-items-center rounded-md bg-black/30 border border-white/15 hover:bg-black/40 transition"
            title="Menu"
            aria-label="Abrir menu"
          >
            ☰
          </button>

          <div className="flex-1 min-w-0">
            <div className="text-[20px] sm:text-[22px] font-semibold drop-shadow-[0_1px_0_rgba(0,0,0,.35)] leading-6 truncate">
              {title}
            </div>
            <div className="mt-0.5 text-[12px] text-white/90 flex items-center gap-2 drop-shadow-[0_1px_0_rgba(0,0,0,.35)]">
              <span className="opacity-90">›</span>
              <span className="truncate">Proposon</span>
            </div>
          </div>

          <div className="ml-3 flex items-center gap-3">
            <button
              onClick={() => nav("/documentos")}
              className="grid place-items-center h-7 w-7 rounded-md bg-black/25 border border-white/12 hover:bg-black/35 transition shadow-sm"
              title="Documentos"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="14" rx="2" /><path d="M3 10h18" />
              </svg>
            </button>

            <div className="h-6 w-px bg-white/25" />

            <div className="text-right leading-tight">
              <div className="text-[14px] font-semibold drop-shadow-[0_1px_0_rgba(0,0,0,.35)]">
                {user.name}
              </div>
              <div className="text-[12px] text-white/85">{user.role || "Colaborador"}</div>
            </div>

            <div className="relative">
              {img ? (
                <img
                  src={img}
                  alt={user.name}
                  className="h-9 w-9 rounded-full object-cover ring-2 ring-white/30 shadow-md"
                  onError={(e) => {
                    (e.currentTarget.style as any).display = "none";
                    const sib = e.currentTarget.nextElementSibling as HTMLElement | null;
                    if (sib) sib.style.display = "grid";
                  }}
                />
              ) : null}
              <div
                className="hidden h-9 w-9 rounded-full place-items-center text-sm font-semibold
                           bg-black/30 border border-white/20 shadow-md"
                style={{ display: img ? "none" : "grid" }}
                aria-hidden={!!img}
                title={user.email || ""}
              >
                {initials}
              </div>
            </div>

            <button
              onClick={() => nav("/configuracoes")}
              className="grid place-items-center h-7 w-7 rounded-md bg-black/25 border border-white/12 hover:bg-black/35 transition shadow-sm"
              title="Configurações"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .4 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.4 1.7 1.7 0 0 0-1 1.6 2 2 0 1 1-4 0 1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.8.4l-.1.1A2 2 0 1 1 3.9 17l.1-.1a1.7 1.7 0 0 0 .4-1.8 1.7 1.7 0 0 0-1.6-1 2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.4-1.8l-.1-.1A2 2 0 1 1 20.1 6.6l-.1.1a1.7 1.7 0 0 0-.4 1.8c.2.5.5.8 1 1a2 2 0  1 1 0 4c-.5.2-.8.5-1 1z" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <SideDock open={open} onClose={() => setOpen(false)} />
    </header>
  );
}

/* ===================== BOTTOM NAV (mobile) ===================== */
function BottomNav() {
  const items: Array<{ to: string; label: string; icon: React.ReactNode }> = [];
  return (
    <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-slate-950/95 border-t border-slate-800 backdrop-blur">
      <nav className="grid grid-cols-5">
        {items.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            className={({ isActive }) =>
              `h-12 flex flex-col items-center justify-center text-[11px] ${
                isActive ? "text-white" : "text-slate-400"
              }`
            }
          >
            <span className="text-base leading-none">{it.icon}</span>
            <span className="leading-none mt-0.5">{it.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

/* ===================== UI utilitários ===================== */
function DashKPICard({
  title,
  value,
  change,
  type,
}: {
  title: string;
  value: string;
  change: string;
  type: KPIType;
}) {
  const color =
    type === "positive"
      ? "text-emerald-400"
      : type === "negative"
      ? "text-red-400"
      : "text-slate-400";
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-slate-100">
      <div className="text-xs text-slate-400">{title}</div>
      <div className="mt-1 text-xl font-bold leading-none text-white">{value}</div>
      <div className={`mt-1 text-[11px] ${color}`}>{change}</div>
    </div>
  );
}
const KPICard = DashKPICard;

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-slate-100">
    <div className="font-semibold text-sm mb-2 text-slate-200">{title}</div>
    {children}
  </div>
);

// EXPORTS (layout)
export { Header, BottomNav, Section, KPICard };

/* ===================== DASHBOARD (tema dark: preto + laranja em degradê) ===================== */
function Dashboard() {
  // ===== router
  const nav = useNavigate?.() || ((path: string) => (window.location.href = path));

  // ===== dados do app (já existentes)
  const leads = load<Lead[]>(LS.leads, []);
  const opps = load<Oportunidade[]>(LS.opps, []);
  const obras = migrateObrasShape(load<any[]>(LS.obras, []));
  const tickets = load<Ticket[]>(LS.tickets, []);
  const docs = load<Documento[]>(LS.docs, []);
  const settings = load<Settings>(LS.settings, {
    empresa: "CRM Obras",
    moeda: "R$",
    slaPadraoHoras: 24,
    npsMedio: 8.7,
  });

  // ===== dados do Financeiro (addons)
  const LS_ADDONS = {
    financeiro: "crm-obras:addons:financeiro",
  };
  type LancFinanceiro = {
    id: string;
    tipo: "pagar" | "receber";
    descricao: string;
    valor: number;
    venceEm: string; // yyyy-mm-dd
    status: "Aberto" | "Pago" | "Recebido";
    origem?: string;
    criadoEm: string;
  };
  const fin = load<LancFinanceiro[]>(LS_ADDONS.financeiro, []);

  // ===== helpers
  const daysBetween = (a: Date, b: Date) => Math.floor((a.getTime() - b.getTime()) / 86400000);
  const hBetween = (a: Date, b: Date) => Math.floor((a.getTime() - b.getTime()) / 36e5);
  const last30 = new Date(Date.now() - 30 * 86400000);
  const timeFmt = (iso: string) =>
    new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const fmtBRL = (n: number) =>
    (n ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  // ===== DEEPLINK p/ Financeiro
  const goFinanceiro = (opts: {
    preset?: "hoje" | "semana" | "mes" | "custom";
    view?: "todos" | "recebidos" | "pagos";
    start?: string;
    end?: string;
    focus?: string;
  }) => {
    localStorage.setItem(
      "crm-obras:addons:financeiro:deeplink",
      JSON.stringify({ ts: Date.now(), ...opts })
    );
    nav("/addons/financeiro");
  };

  // ===== KPIs (mesma lógica que já usava)
  const obrasAtivas = obras.filter((o) => o.status !== "Entrega");
  const obrasNoPrazo = obrasAtivas.filter((o) => new Date(o.prazo).getTime() >= Date.now()).length;
  const pctObrasNoPrazo = obrasAtivas.length
    ? Math.round((obrasNoPrazo / obrasAtivas.length) * 100)
    : 0;

  const leads30 = leads.filter((l) => new Date(l.criadoEm) >= last30);
  const leads30Ganho = leads30.filter((l) => l.etapa === "Ganho");
  const taxaConv = leads30.length ? Math.round((leads30Ganho.length / leads30.length) * 100) : 0;

  const t30 = tickets.filter((t) => new Date(t.criadoEm) >= last30);
  const resolvidos30 = t30.filter((t) => t.status === "Resolvido");
  const slaCumprido =
    resolvidos30.length === 0
      ? 0
      : Math.round(
          (resolvidos30.filter((t) => new Date(t.criadoEm) <= new Date(t.venceEm)).length /
            resolvidos30.length) *
            100
        );

  const temSLAEstourado = (obraId: string) =>
    tickets.some(
      (t) =>
        t.obra === obraId && new Date(t.venceEm).getTime() < Date.now() && t.status !== "Resolvido"
    );
  const obrasEmRisco = obras.filter(
    (o) => new Date(o.prazo).getTime() < Date.now() || temSLAEstourado(o.id)
  );

  const nps = settings.npsMedio ?? null;

  // ===== Alertas
  type Alerta = {
    id: string;
    tipo: "danger" | "warn";
    titulo: string;
    sub: string;
    acao?: { label: string; to: string };
  };
  const alertas: Alerta[] = [];
  obras.forEach((o) => {
    const ult = o.diario[0]?.data ? new Date(o.diario[0].data) : null;
    const dias = ult ? daysBetween(new Date(), ult) : 999;
    if (dias >= 3) {
      alertas.push({
        id: `sem-diario-${o.id}`,
        tipo: "warn",
        titulo: `${o.nome} — Sem diário há ${dias} dias`,
        sub: `Engenheiro: ${o.engenheiro || "—"}`,
        acao: { label: "Ver Obra", to: "/obras" },
      });
    }
  });
  const urg = tickets
    .filter((t) => t.status !== "Resolvido")
    .map((t) => ({ t, rest: new Date(t.venceEm).getTime() - Date.now() }))
    .filter((x) => x.rest <= 2 * 3600 * 1000)
    .sort((a, b) => a.rest - b.rest)[0];
  if (urg) {
    const obraNome = obras.find((o) => o.id === urg.t.obra)?.nome || "—";
    alertas.push({
      id: `sla-${urg.t.id}`,
      tipo: "danger",
      titulo: `Ticket "${urg.t.titulo}" — SLA em ${timeLeft(urg.t.venceEm)}`,
      sub: `Obra: ${obraNome}`,
      acao: { label: "Resolver", to: "/tickets" },
    });
  }
  const temLicenca = (obraId: string) =>
    docs.some((d) => d.obra === obraId && (d.tipo === "Licença" || /art/i.test(d.nome)));
  const semArt = obras.find((o) => !temLicenca(o.id));
  if (semArt) {
    alertas.push({
      id: `doc-${semArt.id}`,
      tipo: "warn",
      titulo: `Documento ART/ Licença pendente — ${semArt.nome}`,
      sub: `Vencimento: Hoje`,
      acao: { label: "Upload", to: "/documentos" },
    });
  }

  // ======= FINANCEIRO → séries para os gráficos do dashboard =======
  const ym = (d: Date) => d.toISOString().slice(0, 7); // yyyy-mm
  const addMonths = (date: Date, m: number) => {
    const d = new Date(date);
    d.setMonth(d.getMonth() + m);
    return d;
  };
  const last6 = Array.from({ length: 6 })
    .map((_, i) => ym(addMonths(new Date(), i - 5)))
    .sort();

  const byYM = new Map<string, { recebidos: number; pagos: number }>();
  last6.forEach((k) => byYM.set(k, { recebidos: 0, pagos: 0 }));
  fin.forEach((l) => {
    const k = ym(new Date(l.criadoEm || l.venceEm));
    if (!byYM.has(k)) return;
    if (l.tipo === "receber" && l.status === "Recebido") byYM.get(k)!.recebidos += l.valor || 0;
    if (l.tipo === "pagar" && l.status === "Pago") byYM.get(k)!.pagos += l.valor || 0;
  });
  const serieMensal = [...byYM.entries()].map(([k, v]) => ({
    mes: k,
    recebidos: v.recebidos,
    pagos: v.pagos,
    lucro: v.recebidos - v.pagos,
  }));

  const ymNow = ym(new Date());
  const doMes = fin.filter((l) => ym(new Date(l.criadoEm || l.venceEm)) === ymNow);
  const mesRecebidos = doMes
    .filter((l) => l.tipo === "receber" && l.status === "Recebido")
    .reduce((a, b) => a + (b.valor || 0), 0);
  const mesPagos = doMes
    .filter((l) => l.tipo === "pagar" && l.status === "Pago")
    .reduce((a, b) => a + (b.valor || 0), 0);
  const mesAbertoReceber = doMes
    .filter((l) => l.tipo === "receber" && l.status !== "Recebido")
    .reduce((a, b) => a + (b.valor || 0), 0);
  const mesAbertoPagar = doMes
    .filter((l) => l.tipo === "pagar" && l.status !== "Pago")
    .reduce((a, b) => a + (b.valor || 0), 0);

  // ====== UI: ícones (inalterado)
  const IconTarget = ({ className = "" }) => (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="2" fill="currentColor" />
    </svg>
  );
  const IconTrend = ({ className = "" }) => (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 17l6-6 4 4 7-7" /><path d="M14 7h7v7" />
    </svg>
  );
  const IconClipboard = ({ className = "" }) => (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="6" y="4" width="12" height="16" rx="2" /><path d="M9 4V3a1 1 0 011-1h4a1 1 0 011 1v1" />
    </svg>
  );
  const IconClock = ({ className = "" }) => (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" />
    </svg>
  );
  const IconStar = ({ className = "" }) => (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M12 17.3l-5.4 3.1 1.4-6.1-4.7-4.1 6.2-.5L12 4l2.5 5.7 6.2.5-4.7 4.1 1.4 6.1z" />
    </svg>
  );
  const IconShieldCheck = ({ className = "" }) => (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 3l7 4v5c0 5-3.5 8-7 9-3.5-1-7-4-7-9V7l7-4z" /><path d="M9 12l2 2 4-4" />
    </svg>
  );

  function KpiCardIcon({
    title,
    value,
    hint,
    icon,
    tone = "orange",
    onClick,
  }: {
    title: string;
    value: React.ReactNode;
    hint?: string;
    icon: React.ReactNode;
    tone?: "orange" | "amber" | "slate" | "emerald";
    onClick?: () => void;
  }) {
    // novo mapa de tons para tema dark
    const map = {
      orange: { bg: "bg-orange-500/15", dot: "text-orange-400", ring: "ring-orange-500/15" },
      amber: { bg: "bg-amber-400/15", dot: "text-amber-300", ring: "ring-amber-400/15" },
      slate: { bg: "bg-slate-400/10", dot: "text-slate-300", ring: "ring-slate-400/10" },
      emerald: { bg: "bg-emerald-400/15", dot: "text-emerald-300", ring: "ring-emerald-400/15" },
    }[tone];

    return (
      <button
        type="button"
        onClick={onClick}
        className="text-left rounded-xl border border-slate-800 bg-slate-900/80 p-3 hover:shadow-md hover:shadow-black/20 transition-shadow"
        title={typeof value === "string" ? value : undefined}
      >
        <div className="flex items-center justify-between">
          <div className="text-[12px] text-slate-300">{title}</div>
          <div className={`h-8 w-8 ${map.bg} ${map.ring} ring-4 rounded-lg flex items-center justify-center`}>
            <div className={`${map.dot}`}>{icon}</div>
          </div>
        </div>
        <div className="mt-1 text-2xl font-semibold text-slate-100">{value}</div>
        {hint && <div className="mt-1 text-[11px] text-slate-400">{hint}</div>}
      </button>
    );
  }

  // ===== Recharts (dinâmico)
  const [R, setR] = React.useState<any>(null);
  useEffect(() => {
    let cancelled = false;
    import("recharts")
      .then((m) => !cancelled && setR(m))
      .catch(() => !cancelled && setR(null));
    return () => {
      cancelled = true;
    };
  }, []);

  const Dot = ({ c }: { c: string }) => <span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />;
  const Chip = ({ children }: { children: React.ReactNode }) => (
    <span className="inline-flex items-center rounded-full bg-slate-700/60 px-2 py-1 text-[11px] text-slate-200 print:bg-transparent">
      {children}
    </span>
  );

  // ====== Exportar PDF
  const exportarPDF = () => window.print();

  /* ----------------------------------- UI ----------------------------------- */
  return (
    <div className="space-y-4 sm:space-y-6 bg-[#0b0e12] text-slate-100">
{/* HERO dark com degradê laranja (aba superior) */}
<div
        className="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-r from-orange-600 via-orange-500 to-amber-400 text-white shadow-[0_0_0_1px_rgba(255,255,255,0.02)_inset]"
        style={{
          backgroundImage:
            "linear-gradient(90deg, rgba(234,88,12,0.95) 0%, rgba(245,158,11,0.92) 50%, rgba(251,191,36,0.90) 100%), url(/img/hero-obra.jpg)",
          backgroundBlendMode: "multiply",
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div className="relative z-10 p-5 flex items-start gap-3">
          <div className="flex-1">
            <div className="text-lg sm:text-xl font-semibold drop-shadow-[0_1px_0_rgba(0,0,0,0.35)]">
              Bem-vindo ao {settings.empresa || "CRM Obras"}
            </div>
            <div className="text-white/90 text-sm drop-shadow-[0_1px_0_rgba(0,0,0,0.35)]">
              Gerencie seus projetos de construção com eficiência
            </div>
            <div className="mt-3 flex gap-2 print:hidden">
              <NavLink
                to="/leads"
                className="rounded-md bg-black/70 hover:bg-black/80 text-white px-3 py-2 text-sm font-medium border border-white/10 backdrop-blur"
              >
                ＋ Novo Lead
              </NavLink>
              <NavLink
                to="/oportunidades"
                className="rounded-md bg-white/15 hover:bg-white/25 text-white px-3 py-2 text-sm font-medium border border-white/20 backdrop-blur"
              >
                ＋ Nova Obra
              </NavLink>
            </div>
          </div>
          <button
            onClick={exportarPDF}
            className="ml-auto h-9 px-3 rounded-md bg-black/70 hover:bg-black/80 text-white text-sm font-medium border border-white/10 shadow-sm print:hidden"
            title="Exportar PDF"
          >
            ⤓ Exportar PDF
          </button>
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(255,255,255,.16),transparent_40%)]" />
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiCardIcon
          title="Leads no Mês"
          value={leads30.length}
          hint="Últimos 30 dias"
          tone="orange"
          icon={<IconTarget className="h-4 w-4" />}
          onClick={() => goFinanceiro({ preset: "mes", view: "todos", focus: "leads" })}
        />
        <KpiCardIcon
          title="Taxa de Conversão"
          value={`${taxaConv}%`}
          hint="Lead → Oportunidade"
          tone="emerald"
          icon={<IconTrend className="h-4 w-4" />}
          onClick={() => goFinanceiro({ preset: "mes", view: "recebidos", focus: "taxa-conversao" })}
        />
        <KpiCardIcon
          title="Obras Ativas"
          value={obrasAtivas.length}
          hint="Em execução"
          tone="slate"
          icon={<IconClipboard className="h-4 w-4" />}
          onClick={() => goFinanceiro({ preset: "mes", view: "todos", focus: "obras" })}
        />
        <KpiCardIcon
          title="SLA Cumprido"
          value={`${slaCumprido}%`}
          hint="Tickets no prazo"
          tone="emerald"
          icon={<IconClock className="h-4 w-4" />}
          onClick={() => goFinanceiro({ preset: "mes", view: "todos", focus: "sla" })}
        />
        <KpiCardIcon
          title="NPS Médio"
          value={nps == null ? "—" : nps.toFixed(1)}
          hint="Satisfação do cliente"
          tone="amber"
          icon={<IconStar className="h-4 w-4" />}
          onClick={() => goFinanceiro({ preset: "mes", view: "recebidos", focus: "nps" })}
        />
        <KpiCardIcon
          title="% Obras no prazo"
          value={
            <span
              className={`${
                pctObrasNoPrazo >= 80
                  ? "text-emerald-400"
                  : pctObrasNoPrazo >= 60
                  ? "text-amber-300"
                  : "text-red-400"
              }`}
            >
              {pctObrasNoPrazo}%
            </span>
          }
          hint={`${obrasNoPrazo}/${obrasAtivas.length} ativas`}
          tone="amber"
          icon={<IconShieldCheck className="h-4 w-4" />}
          onClick={() => goFinanceiro({ preset: "mes", view: "todos", focus: "prazo" })}
        />
      </div>

      {/* Alertas + Próximas */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div className="font-semibold text-sm mb-2 text-slate-200">Alertas Importantes</div>
          <div className="space-y-2">
            {alertas.length === 0 ? (
              <div className="text-xs text-slate-400">Sem alertas no momento.</div>
            ) : (
              alertas.map((a) => (
                <div
                  key={a.id}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                    a.tipo === "danger"
                      ? "bg-red-500/10 border-red-500/30 text-red-200"
                      : "bg-amber-500/10 border-amber-400/30 text-amber-200"
                  }`}
                >
                  <div>
                    <div className="font-medium">{a.titulo}</div>
                    <div className="text-[11px] opacity-80">{a.sub}</div>
                  </div>
                  {a.acao && (
                    <NavLink
                      to={a.acao.to}
                      className="rounded-full bg-black/40 hover:bg-black/60 px-3 py-1 text-xs border border-white/10 text-white print:hidden"
                    >
                      {a.acao.label}
                    </NavLink>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div className="font-semibold text-sm mb-2 text-slate-200">Próximas Atividades</div>
          <div className="space-y-2">
            {tickets
              .filter((t) => t.status !== "Resolvido")
              .map((t) => ({ ...t, due: new Date(t.venceEm).getTime() }))
              .sort((a, b) => a.due - b.due)
              .slice(0, 4)
              .map((t) => {
                const obraNome = obras.find((o) => o.id === t.obra)?.nome || "—";
                const cor =
                  t.prioridade === "Alta" ? "#f87171" : t.prioridade === "Média" ? "#f59e0b" : "#34d399";
                return (
                  <div key={t.id} className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <Dot c={cor} />
                      <div className="flex-1">
                        <div className="text-sm text-slate-100">{t.titulo}</div>
                        <div className="text-[11px] text-slate-400">
                          {obraNome} — {timeFmt(t.venceEm)}
                        </div>
                      </div>
                      <Chip>{timeLeft(t.venceEm)}</Chip>
                    </div>
                  </div>
                );
              })}
          </div>
          <NavLink
            to="/tickets"
            className="mt-2 inline-flex w-full justify-center rounded-md border border-slate-800 bg-slate-900/70 hover:bg-slate-900 px-3 py-2 text-sm text-slate-100 print:hidden"
          >
            Ver Agenda Completa
          </NavLink>
        </div>
      </div>

      {/* ===== Gráficos Financeiros ===== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Área Recebidos x Pagos (últimos 6 meses) */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between">
            <div className="font-semibold text-sm text-slate-200">Receita x Despesa (6 meses)</div>
            <button
              className="text-xs rounded-md border border-slate-700 bg-black/40 hover:bg-black/60 text-slate-100 px-2 py-1"
              onClick={() => goFinanceiro({ preset: "mes", view: "todos", focus: "area-6m" })}
            >
              Ver no Financeiro
            </button>
          </div>
          {!R ? (
            <div className="text-[12px] text-slate-400 mt-2">
              Instale <code>recharts</code> para ver os gráficos.
            </div>
          ) : (
            <R.ResponsiveContainer width="100%" height={220}>
              <R.AreaChart data={serieMensal} onClick={() => goFinanceiro({ preset: "mes", view: "todos", focus: "area-6m" })}>
                <defs>
                  <linearGradient id="g-rec" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="5%" stopColor="hsl(27,96%,54%)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="hsl(27,96%,54%)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="g-pag" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="5%" stopColor="hsl(215,20%,65%)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="hsl(215,20%,65%)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <R.CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <R.XAxis dataKey="mes" stroke="#cbd5e1" />
                <R.YAxis tickFormatter={(v: any) => (v / 1000).toFixed(0) + "k"} stroke="#cbd5e1" />
                <R.Tooltip
                  contentStyle={{ background: "#0b0e12", border: "1px solid #334155", color: "#e5e7eb" }}
                  formatter={(v: any) => fmtBRL(Number(v))}
                />
                <R.Area type="monotone" dataKey="recebidos" name="Recebidos" stroke="hsl(27,96%,54%)" fill="url(#g-rec)" />
                <R.Area type="monotone" dataKey="pagos" name="Pagos" stroke="#94a3b8" fill="url(#g-pag)" />
                <R.ReferenceLine y={0} stroke="#334155" />
              </R.AreaChart>
            </R.ResponsiveContainer>
          )}
        </div>

        {/* Barras mês corrente */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between">
            <div className="font-semibold text-sm text-slate-200">Mês atual — Pagos vs Recebidos</div>
            <button
              className="text-xs rounded-md border border-slate-700 bg-black/40 hover:bg-black/60 text-slate-100 px-2 py-1"
              onClick={() => goFinanceiro({ preset: "mes", view: "todos", focus: "barras-mes" })}
            >
              Ver no Financeiro
            </button>
          </div>
          {!R ? (
            <div className="text-[12px] text-slate-400 mt-2">
              Instale <code>recharts</code> para ver os gráficos.
            </div>
          ) : (
            <R.ResponsiveContainer width="100%" height={220}>
              <R.BarChart
                data={[
                  { nome: "Recebidos", valor: mesRecebidos },
                  { nome: "Pagos", valor: mesPagos },
                ]}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                onClick={() => goFinanceiro({ preset: "mes", view: "todos", focus: "barras-mes" })}
              >
                <R.CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <R.XAxis dataKey="nome" stroke="#cbd5e1" />
                <R.YAxis tickFormatter={(v: any) => (v / 1000).toFixed(0) + "k"} stroke="#cbd5e1" />
                <R.Tooltip
                  contentStyle={{ background: "#0b0e12", border: "1px solid #334155", color: "#e5e7eb" }}
                  formatter={(v: any) => fmtBRL(Number(v))}
                />
                <R.Bar dataKey="valor" radius={[8, 8, 0, 0]} fill="hsl(27,96%,54%)" />
              </R.BarChart>
            </R.ResponsiveContainer>
          )}
        </div>

        {/* Pizza composição do saldo do mês */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between">
            <div className="font-semibold text-sm text-slate-200">Composição do saldo (mês)</div>
            <button
              className="text-xs rounded-md border border-slate-700 bg-black/40 hover:bg-black/60 text-slate-100 px-2 py-1"
              onClick={() => goFinanceiro({ preset: "mes", view: "todos", focus: "pizza-mes" })}
            >
              Ver no Financeiro
            </button>
          </div>
          {!R ? (
            <div className="text-[12px] text-slate-400 mt-2">Instale <code>recharts</code> para ver os gráficos.</div>
          ) : (
            <R.ResponsiveContainer width="100%" height={220}>
              <R.PieChart onClick={() => goFinanceiro({ preset: "mes", view: "todos", focus: "pizza-mes" })}>
                <R.Tooltip
                  contentStyle={{ background: "#0b0e12", border: "1px solid #334155", color: "#e5e7eb" }}
                  formatter={(v: any) => fmtBRL(Number(v))}
                />
                <R.Pie
                  data={[
                    { name: "Recebidos", value: mesRecebidos },
                    { name: "A receber", value: mesAbertoReceber },
                    { name: "Pagos", value: mesPagos },
                    { name: "A pagar", value: mesAbertoPagar },
                  ]}
                  dataKey="value"
                  nameKey="name"
                  outerRadius={90}
                  innerRadius={58}
                  label
                >
                  <R.Cell fill="hsl(27,96%,54%)" />
                  <R.Cell fill="hsl(43,96%,56%)" />
                  <R.Cell fill="#94a3b8" />
                  <R.Cell fill="#475569" />
                </R.Pie>
              </R.PieChart>
            </R.ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Atividades Recentes */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <div className="font-semibold text-sm mb-2 text-slate-200">Atividades Recentes</div>
        <ul className="divide-y divide-slate-800">
          {[
            ...leads.map((l) => ({
              id: `lead-${l.id}`,
              texto: `Lead cadastrado — ${l.nome}`,
              horas: hBetween(new Date(), new Date(l.criadoEm)),
            })),
            ...tickets.map((t) => ({
              id: `tk-${t.id}`,
              texto: `${t.status === "Resolvido" ? "Ticket resolvido" : "Ticket criado"} — ${t.titulo}`,
              horas: hBetween(new Date(), new Date(t.criadoEm)),
            })),
            ...docs.map((d) => ({
              id: `doc-${d.id}`,
              texto: `Documento ${d.tipo} — ${d.nome} (upload)`,
              horas: hBetween(new Date(), new Date(d.criadoEm)),
            })),
            ...obras
              .filter((o) => o.diario.length)
              .map((o) => ({
                id: `diario-${o.id}-${o.diario[0].id}`,
                texto: `Diário de obra — ${o.nome}`,
                horas: hBetween(new Date(), new Date(o.diario[0].data)),
              })),
          ]
            .sort((a, b) => a.horas - b.horas)
            .slice(0, 8)
            .map((r) => (
              <li key={r.id} className="py-2 flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                  <span className="text-slate-100">{r.texto}</span>
                </div>
                <span className="text-[11px] text-slate-400">{r.horas}h atrás</span>
              </li>
            ))}
        </ul>
      </div>
    </div>
  );
}

/* ===================== LEADS (Dark + harmonia visual + bordas por coluna) ===================== */
function Leads() {
  const nav = useNavigate();
  const [leads, setLeads] = useState<Lead[]>(load<Lead[]>(LS.leads, []));
  const [busca, setBusca] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [arrastandoId, setArrastandoId] = useState<string | null>(null);

  useEffect(() => save(LS.leads, leads), [leads]);

  // Colunas do Kanban
  const COLUMNS: { key: LeadStage; title: string }[] = [
    { key: "Novo",        title: "Entrada de Leads" },
    { key: "Qualificado", title: "Qualificação" },
    { key: "Proposta",    title: "Follow Up de Proposta" },
    { key: "Ganho",       title: "Ganho" },
    { key: "Perdido",     title: "Perdido" },
  ];

  // Paleta por coluna (apenas acento nas bordas dos cards)
  const THEME: Record<
    LeadStage,
    { border: string; glow: string; chipBg: string; chipText: string }
  > = {
    Novo:        { border: "border-cyan-400/60",    glow: "shadow-[0_0_0_1px_rgba(34,211,238,0.25)]",  chipBg: "bg-cyan-500/10",    chipText: "text-cyan-300" },
    Qualificado: { border: "border-amber-400/70",   glow: "shadow-[0_0_0_1px_rgba(251,191,36,0.25)]",  chipBg: "bg-amber-500/10",   chipText: "text-amber-300" },
    Proposta:    { border: "border-violet-400/70",  glow: "shadow-[0_0_0_1px_rgba(167,139,250,0.25)]", chipBg: "bg-violet-500/10",  chipText: "text-violet-300" },
    Ganho:       { border: "border-emerald-400/70", glow: "shadow-[0_0_0_1px_rgba(52,211,153,0.28)]",  chipBg: "bg-emerald-500/10", chipText: "text-emerald-300" },
    Perdido:     { border: "border-rose-400/60",    glow: "shadow-[0_0_0_1px_rgba(251,113,133,0.25)]", chipBg: "bg-rose-500/10",    chipText: "text-rose-300" },
  };

  // ====== Formulário ======
  const [form, setForm] = useState<Omit<Lead, "id" | "criadoEm">>({
    nome: "",
    origem: "Site",
    telefone: "",
    email: "",
    observacoes: "",
    etapa: "Novo",
  });

  const onChange = (
    e:
      | React.ChangeEvent<HTMLInputElement>
      | React.ChangeEvent<HTMLSelectElement>
      | React.ChangeEvent<HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target as any;
    setForm((f) => ({ ...f, [name]: value }));
  };

  const reset = () =>
    setForm({
      nome: "",
      origem: "Site",
      telefone: "",
      email: "",
      observacoes: "",
      etapa: "Novo",
    });

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nome.trim()) return alert("Informe o nome.");
    setLeads((arr) => [{ id: uid(), ...form, criadoEm: nowISO() }, ...arr]);
    reset();
  };

  // ====== Etapa -> cria Oportunidade em "Ganho" ======
  const setEtapa = (id: string, etapa: LeadStage) => {
    setLeads((arr) => {
      const lead = arr.find((l) => l.id === id);
      const next = arr.map((l) => (l.id === id ? { ...l, etapa } : l));

      if (lead && etapa === "Ganho") {
        const oppsAtual = load<Oportunidade[]>(LS.opps, []);
        const existente = oppsAtual.find((o) => o.leadId === lead.id);

        let editId: string;
        if (existente) {
          editId = existente.id;
        } else {
          const novaOpp: Oportunidade = {
            id: uid(),
            titulo: lead.nome,
            cliente: lead.nome,
            leadId: lead.id,
            etapa: "Qualificação",
            criadoEm: nowISO(),
          };
          save(LS.opps, [novaOpp, ...oppsAtual]);
          editId = novaOpp.id;
        }

        try { localStorage.setItem("opps_editId", editId); } catch {}
        const qs = new URLSearchParams({ editId }).toString();
        setTimeout(() => nav(`/oportunidades?${qs}`, { state: { editId } }), 0);
      }

      return next;
    });
  };

  const remove = (id: string) =>
    confirm("Remover?") && setLeads((arr) => arr.filter((l) => l.id !== id));

  // ====== Filtro por busca ======
  const leadsFiltrados = useMemo(() => {
    if (!busca.trim()) return leads;
    const q = busca.toLowerCase();
    return leads.filter(
      (l) =>
        l.nome.toLowerCase().includes(q) ||
        (l.email || "").toLowerCase().includes(q) ||
        (l.telefone || "").toLowerCase().includes(q)
    );
  }, [leads, busca]);

  const porColuna = (etapa: LeadStage) => leadsFiltrados.filter((l) => l.etapa === etapa);

  // ====== Drag & Drop ======
  const onDragStart = (e: React.DragEvent, id: string) => {
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.effectAllowed = "move";
    setArrastandoId(id);
  };
  const onDragEnd = () => setArrastandoId(null);
  const onDragOverColumn = (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; };
  const onDropInColumn = (e: React.DragEvent, etapaDestino: LeadStage) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain");
    if (!id) return;
    setEtapa(id, etapaDestino);
    setArrastandoId(null);
  };

  // ====== CSV utilidades ======
  const csvHeaders = ["nome","origem","telefone","email","observacoes","etapa","criadoEm"];
  const exportCSV = () => {
    const lines = leadsFiltrados.map((l) =>
      [l.nome,l.origem,l.telefone||"",l.email||"", (l.observacoes||"").replace(/\n/g," "), l.etapa, l.criadoEm]
        .map(csvEscape).join(",")
    );
    const csv = [csvHeaders.map(csvEscape).join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "leads.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const importCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const txt = await f.text();
    const rows = parseCSV(txt);
    const hdr = rows.shift()?.map((h) => h.trim().toLowerCase()) || [];
    const idx = (n: string) => hdr.indexOf(n);
    const nov: Lead[] = [];
    for (const r of rows) {
      const nome = r[idx("nome")] || "";
      if (!nome.trim()) continue;
      const origem = (ORIGENS as string[]).includes(r[idx("origem")] || "")
        ? (r[idx("origem")] as Origem)
        : "Outro";
      const etapa = (["Novo","Qualificado","Proposta","Ganho","Perdido"] as string[]).includes(r[idx("etapa")] || "")
        ? (r[idx("etapa")] as LeadStage)
        : "Novo";
      const telefone = r[idx("telefone")] || "";
      const email = r[idx("email")] || "";
      const observacoes = r[idx("observacoes")] || "";
      const criadoEm = r[idx("criadoem")] || nowISO();
      nov.push({
        id: uid(),
        nome,
        origem,
        telefone,
        email,
        observacoes,
        etapa,
        criadoEm,
      });
    }
    setLeads((arr) => [...nov, ...arr]);
    e.target.value = "";
  };

  const exemplos = () => {
    setLeads((arr) => [
      {
        id: uid(),
        nome: "Guilherme",
        origem: "Site",
        telefone: "(31) 98888-2222",
        email: "guilherme@exemplo.com",
        observacoes: "Orçamento obra de casa",
        etapa: "Qualificado",
        criadoEm: nowISO(),
      },
      ...arr,
    ]);
  };

  const limpar = () => confirm("Remover todos?") && setLeads([]);

  // ====== Ações utilitárias ======
  const DEFAULT_DDI = "55";
  const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");
  const toE164 = (raw: string) => {
    if (!raw) return "";
    const digits = onlyDigits(raw);
    if (/^\+/.test(raw)) return `+${digits}`;
    if (digits.length === 11 || digits.length === 10) return `+${DEFAULT_DDI}${digits}`;
    if (digits.length >= 12) return `+${digits}`;
    return `+${DEFAULT_DDI}${digits}`;
  };
  const openNew = (url: string) => window.open(url, "_blank", "noopener,noreferrer");
  const waLink = (telefone?: string, texto?: string) => {
    const e164 = toE164(telefone || "");
    return e164 ? `https://wa.me/${e164}?text=${encodeURIComponent(texto || "")}` : "";
  };
  const telLink = (telefone?: string) => {
    const digits = onlyDigits(telefone || "");
    return digits ? `tel:${digits}` : "";
  };
  const mailtoLink = (email?: string, subject?: string, body?: string) => {
    if (!email) return "";
    const s = encodeURIComponent(subject || ""), b = encodeURIComponent(body || "");
    return `mailto:${email}?subject=${s}&body=${b}`;
  };
  const gcalCreateLink = (title: string, details: string) => {
    const start = new Date(Date.now() + 60 * 60 * 1000);
    const end = new Date(start.getTime() + 30 * 60 * 1000);
    const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    const params = new URLSearchParams({ action: "TEMPLATE", text: title, details, dates: `${fmt(start)}/${fmt(end)}` });
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  };
  const safeClick = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); e.preventDefault(); fn(); };

  const Icons = {
    WhatsApp: (p:any)=>(
      <svg viewBox="0 0 24 24" {...p}><path fill="currentColor" d="M20.52 3.48A11.86 11.86 0 0 0 12.04 0C5.44 0 .12 5.32.12 11.92c0 2.1.56 4.16 1.62 5.97L0 24l6.29-1.64a11.85 11.85 0 0 0 5.75 1.48h.01c6.6 0 11.92-5.32 11.92-11.92 0-3.18-1.24-6.17-3.45-8.44Zm-8.48 18.5h-.01a9.86 9.86 0 0 1-5.02-1.37l-.36-.21-3.73.97.99-3.64-.24-.37a9.89 9.89 0 0 1-1.53-5.34c0-5.46 4.45-9.9 9.91-9.9 2.64 0 5.12 1.03 6.99 2.9a9.81 9.81 0 0 1 2.92 7c0 5.46-4.45 9.9-9.92 9.9Zm5.66-7.42c-.31-.16-1.86-.92-2.15-1.03-.29-.11-.5-.16-.71.16-.2.31-.81 1.03-1 1.24-.18.2-.37.23-.68.08-.31-.16-1.33-.49-2.53-1.56-.93-.83-1.56-1.86-1.74-2.17-.18-.31-.02-.48.14-.64.14-.14.31-.37.46-.56.16-.19.2-.33.31-.54.1-.2.06-.39-.02-.55-.08-.16-.71-1.72-.98-2.35-.26-.63-.52-.54-.71-.55h-.6c-.2 0-.52.08-.79.39-.27.31-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.16.2 2.1 3.2 5.09 4.49.71.31 1.27.49 1.7.63.71.23 1.35.2 1.86.12.57-.08 1.86-.76 2.13-1.5.26-.74.26-1.38.18-1.5-.08-.12-.29-.2-.6-.36Z"/></svg>
    ),
    Phone: (p:any)=>(
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...p}>
        <path strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"
          d="M22 16.92v2a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 3.08 4.18 2 2 0 0 1 5.06 2h2a2 2 0 0 1 2 1.72c.12.89.32 1.76.6 2.6.18.56 0 1.18-.45 1.56L8 9a16 16 0 0 0 7 7l1.12-1.21c.38-.45 1-.63 1.56-.45.84.28 1.71.48 2.6.6A2 2 0 0 1 22 16.92z" />
      </svg>
    ),
    Mail: (p:any)=>(
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...p}>
        <path strokeWidth="1.6" d="M4 6h16a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2z"/>
        <path strokeWidth="1.6" d="M22 8l-9.2 6a2 2 0 01-1.6 0L2 8"/>
      </svg>
    ),
    Calendar: (p:any)=>(
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...p}>
        <rect x="3" y="4" width="18" height="18" rx="4" ry="4" strokeWidth="1.6"/>
        <path d="M16 2v4M8 2v4M3 10h18" strokeWidth="1.6"/>
      </svg>
    ),
  };

  // ========= Classes compartilhadas (harmonia) =========
  const inputCls =
    "w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 " +
    "placeholder:text-slate-500 px-3 py-2 text-sm focus:outline-none " +
    "focus:ring-1 focus:ring-amber-500/60";
  const labelCls = "block text-[13px] font-medium text-white/90 mb-1";

  // ===================== UI =====================
  return (
    <div className="space-y-4">
      {/* Ações topo */}
      <div className="flex flex-wrap gap-2 items-center">
        <button onClick={exportCSV} className="rounded-lg border border-slate-700 bg-slate-900 text-slate-100 px-3 py-1.5 text-xs hover:bg-slate-800">Exportar CSV</button>
        <button onClick={() => fileRef.current?.click()} className="rounded-lg border border-slate-700 bg-slate-900 text-slate-100 px-3 py-1.5 text-xs hover:bg-slate-800">Importar CSV</button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={importCSV} />
        <button onClick={exemplos} className="rounded-lg border border-slate-700 bg-slate-900 text-slate-100 px-3 py-1.5 text-xs hover:bg-slate-800">Exemplos</button>
        <button onClick={limpar} className="rounded-lg border border-slate-700 bg-slate-900 text-slate-100 px-3 py-1.5 text-xs hover:bg-slate-800">Limpar</button>
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, telefone ou e-mail..."
          className={"ml-auto flex-1 min-w-[220px] " + inputCls}
        />
      </div>

      {/* Formulário (labels acima, alinhados e limpos) */}
      <form onSubmit={add} className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 shadow-[0_10px_30px_rgba(2,6,23,0.25)]">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <div className="md:col-span-2">
            <label htmlFor="lead-nome" className={labelCls}>Nome *</label>
            <input id="lead-nome" name="nome" value={form.nome} onChange={onChange} required className={inputCls}/>
          </div>

          <div>
            <label htmlFor="lead-origem" className={labelCls}>Origem</label>
            <select id="lead-origem" name="origem" value={form.origem} onChange={onChange} className={inputCls}>
              {ORIGENS.map((o) => <option key={o}>{o}</option>)}
            </select>
          </div>

          <div>
            <label htmlFor="lead-telefone" className={labelCls}>Telefone</label>
            <input id="lead-telefone" name="telefone" value={form.telefone} onChange={onChange} className={inputCls}/>
          </div>

          <div>
            <label htmlFor="lead-email" className={labelCls}>E-mail</label>
            <input id="lead-email" name="email" type="email" value={form.email} onChange={onChange} className={inputCls}/>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="lead-obs" className={labelCls}>Observações</label>
            <input id="lead-obs" name="observacoes" value={form.observacoes} onChange={onChange} className={inputCls}/>
          </div>

          <div>
            <label htmlFor="lead-etapa" className={labelCls}>Etapa inicial</label>
            <select id="lead-etapa" name="etapa" value={form.etapa} onChange={onChange} className={inputCls}>
              {COLUMNS.map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button className="rounded-lg px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-orange-600 to-amber-500 hover:brightness-110">
              Adicionar
            </button>
            <button type="button" onClick={reset} className="rounded-lg border border-slate-700 px-4 py-2 text-sm bg-slate-900 text-slate-100 hover:bg-slate-800">
              Limpar
            </button>
          </div>
        </div>
      </form>

      {/* KANBAN 5 colunas */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        {COLUMNS.map((col) => {
          const itens = porColuna(col.key);
          const t = THEME[col.key];

          return (
            <div
              key={col.key}
              onDragOver={onDragOverColumn}
              onDrop={(e) => onDropInColumn(e, col.key)}
              className="rounded-2xl border border-slate-800 bg-slate-950/60 p-2 flex flex-col min-h-[360px] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
            >
              {/* Cabeçalho da coluna (tipografia maior e clara) */}
              <div className="flex items-center justify-between mb-2 px-1">
                <div className="text-[16px] font-semibold text-white tracking-wide">{col.title}</div>
                <div className="text-[11px] px-1.5 py-0.5 rounded-md bg-white/5 text-slate-300 border border-white/10">{itens.length}</div>
              </div>

              {/* Cards */}
              <div className="space-y-2">
                {itens.length === 0 ? (
                  <div className="text-[11px] text-slate-500 italic py-8 text-center">Solte leads aqui</div>
                ) : (
                  itens.map((l) => (
                    <div
                      key={l.id}
                      draggable
                      onDragStart={(e) => onDragStart(e, l.id)}
                      onDragEnd={onDragEnd}
                      className={`rounded-2xl bg-slate-900/85 text-slate-100 p-3 ring-1 ring-black/30 border-2 ${t.border} ${t.glow} ${arrastandoId === l.id ? "opacity-60" : ""}`}
                      style={{ boxShadow: "0 10px 28px rgba(2,6,23,0.35)" }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-full bg-slate-800 ring-1 ring-slate-700 grid place-items-center text-sm font-semibold">
                            {(l.nome || "?").slice(0,1).toUpperCase()}
                          </div>
                          <div className="leading-tight">
                            <div className="text-[15px] font-bold leading-5">{l.nome}</div>
                            <div className="text-[11px] text-slate-400">{fmtDate(l.criadoEm)}</div>
                          </div>
                        </div>
                      </div>

                      {l.observacoes?.trim() && (
                        <div className="mt-2">
                          <span className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-medium ${t.chipBg} ${t.chipText}`}>
                            {l.observacoes.trim()}
                          </span>
                        </div>
                      )}

                      {/* Ações */}
                      <div className="mt-3 flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <button
                            title="Abrir WhatsApp"
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={safeClick(() => {
                              const url = waLink(l.telefone, `Olá ${l.nome}, tudo bem?`);
                              if (!url) return alert("Telefone inválido para WhatsApp.");
                              openNew(url);
                            })}
                            className="p-1.5 rounded-md hover:bg-slate-800 text-[#25D366]"
                          >
                            <Icons.WhatsApp className="h-4 w-4" />
                          </button>

                          <a
                            title="Ligar"
                            href={telLink(l.telefone) || undefined}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => { if (!telLink(l.telefone)) { e.preventDefault(); alert("Telefone inválido."); } }}
                            className="p-1.5 rounded-md hover:bg-slate-800 text-slate-300"
                          >
                            <Icons.Phone className="h-4 w-4" />
                          </a>

                          <a
                            title="Enviar e-mail"
                            href={
                              mailtoLink(
                                l.email,
                                `Proposta | ${l.nome}`,
                                `Olá ${l.nome},\n\nSegue nosso contato sobre sua proposta.\n\nAtt`
                              ) || undefined
                            }
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => { if (!l.email) { e.preventDefault(); alert("E-mail não informado."); } }}
                            className="p-1.5 rounded-md hover:bg-slate-800 text-slate-300"
                          >
                            <Icons.Mail className="h-4 w-4" />
                          </a>

                          <button
                            title="Agendar no Google Calendar"
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={safeClick(() => {
                              const url = gcalCreateLink(
                                `Follow-up: ${l.nome}`,
                                `Contato: ${l.telefone || "-"} • ${l.email || "-"}\nEtapa: ${l.etapa}\n${l.observacoes || ""}`
                              );
                              openNew(url);
                            })}
                            className="p-1.5 rounded-md hover:bg-slate-800 text-slate-300"
                          >
                            <Icons.Calendar className="h-4 w-4" />
                          </button>
                        </div>

                        <span className="inline-flex px-1.5 py-0.5 rounded-md text-[10px] bg-slate-800 text-slate-300 border border-slate-700">0/1</span>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-2">
                      {l.etapa !== "Ganho" ? (
  <button
    onClick={() => setEtapa(l.id, "Ganho")}
    className="rounded-xl border-2 border-orange-500 text-orange-400 font-medium py-2 text-[13px] hover:bg-orange-500/10"
  >
    Marcar como Ganho
  </button>
) : <div />}

                        <button
                          onClick={() => remove(l.id)}
                          className="rounded-xl text-white font-medium py-2 text-[13px] bg-gradient-to-r from-orange-600 to-amber-500 hover:brightness-110"
                        >
                          Remover
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ===================== TABS (visual dark + laranja) ===================== */
function TabsBar({
  items,
  value,
  onChange,
}: {
  items: string[];
  value: string;
  onChange: (v: any) => void;
}) {
  return (
    <div className="flex gap-2 overflow-x-auto py-1">
      {items.map((e) => (
        <button
          key={e}
          onClick={() => onChange(e)}
          className={
            "h-9 px-4 rounded-full text-xs font-medium flex-shrink-0 transition " +
            (value === e
              ? "bg-gradient-to-r from-orange-600 to-amber-500 text-white shadow border-0"
              : "bg-slate-800/60 text-slate-300 border border-slate-700 hover:bg-slate-700/60")
          }
        >
          {e}
        </button>
      ))}
    </div>
  );
}

/* ===================== OPORTUNIDADES (visual ajustado de labels) ===================== */
function Oportunidades() {
  const nav = useNavigate();
  const location = useLocation() as any;

  const [opps, setOpps] = useState<Oportunidade[]>(load<Oportunidade[]>(LS.opps, []));
  const moeda = load<Settings>(LS.settings, { empresa:"", moeda:"R$", slaPadraoHoras:24 }).moeda;
  const [sel, setSel] = useState<OportunidadeStage>("Qualificação");
  const leads = load<Lead[]>(LS.leads, []);
  const [editId, setEditId] = useState<string | null>(location?.state?.editId ?? null);

  useEffect(()=>save(LS.opps, opps),[opps]);
  useEffect(()=>{ if (location?.state?.editId) setEditId(location.state.editId); },[location?.state]);

  const [form, setForm] = useState<Omit<Oportunidade,"id"|"criadoEm">>({
    titulo:"", cliente:"", etapa:"Qualificação", engenheiro:"", endereco:"", prazo: todayYMD(),
  });

  const onChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setForm((f)=>({ ...f, [name]: name==="valor" && value ? Number(value) : (name==="valor" ? undefined : value) } as any));
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.titulo.trim()) return alert("Informe o título.");
    setOpps((arr)=>[{ id:uid(), ...form, criadoEm:nowISO() }, ...arr ]);
    setForm({ titulo:"", cliente:"", etapa:"Qualificação", engenheiro:"", endereco:"", prazo: todayYMD() });
  };

  const setEtapa = (id: string, etapa: OportunidadeStage) => {
    setOpps((arr) => {
      const opp = arr.find(o => o.id === id);
      const next = arr.map(o => o.id === id ? { ...o, etapa } : o);
      if (opp && etapa === "Ganha") {
        const obrasAtuais = migrateObrasShape(load<any[]>(LS.obras, []));
        const existente = obrasAtuais.find(ob => ob.oppId === opp.id);
        if (existente) {
          localStorage.setItem(LS.selObra, existente.id);
          setTimeout(() => nav("/obras"), 0);
        } else {
          const novaObra: Obra = {
            id: uid(),
            nome: opp.titulo || "Obra",
            engenheiro: opp.engenheiro || "",
            endereco: opp.endereco || "",
            prazo: opp.prazo || todayYMD(),
            status: "Mobilização",
            checklist: defaultChecklist(),
            diario: [],
            oppId: opp.id,
          };
          save(LS.obras, [novaObra, ...obrasAtuais]);
          localStorage.setItem(LS.selObra, novaObra.id);
          alert("Oportunidade ganha — Obra criada.");
          setTimeout(() => nav("/obras"), 0);
        }
      }
      return next;
    });
  };

  const removerOpp = (id: string) => {
    if (!confirm("Remover esta oportunidade?")) return;
    setOpps(arr => arr.filter(o => o.id !== id));
    if (editId === id) setEditId(null);
  };

  const somaSel = opps.filter(o=>o.etapa===sel).reduce((a,b)=>a+(b.valor||0),0);
  const visiveis = opps.filter(o=>o.etapa===sel);

  const oppEmEdicao = editId ? opps.find(o=>o.id===editId) ?? null : null;
  const salvarEdicao = (upd: Oportunidade) => {
    setOpps(arr => arr.map(o => o.id===upd.id ? upd : o));
    setEditId(null);
  };

  const lbl = "block text-[12px] leading-none font-semibold text-white/95 tracking-wide mb-1";

  return (
    <div className="space-y-4">
      {/* Cadastro rápido */}
      <form className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-slate-100" onSubmit={add}>
        <div className="grid gap-3">
          <div>
            <label className={lbl}>Título *</label>
            <input
              name="titulo" value={form.titulo} onChange={onChange}
              className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className={lbl}>Cliente (opcional, será definido ao vincular o Lead)</label>
              <input
                name="cliente" value={form.cliente} onChange={onChange}
                className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
              />
            </div>
            <div>
              <label className={lbl}>Valor</label>
              <input
                name="valor" type="number" min={0} value={form.valor ?? ""} onChange={onChange}
                className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
              />
            </div>
          </div>

          <div>
            <label className={lbl}>Endereço (opcional)</label>
            <input
              name="endereco" value={form.endereco} onChange={onChange}
              className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className={lbl}>Engenheiro (opcional)</label>
              <input
                name="engenheiro" value={form.engenheiro} onChange={onChange}
                className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
              />
            </div>
            <div>
              <label className={lbl}>Prazo</label>
              <input
                name="prazo" type="date" value={form.prazo} onChange={onChange}
                className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
              />
            </div>
          </div>

          <div>
            <label className={lbl}>Etapa</label>
            <select
              name="etapa" value={form.etapa} onChange={onChange}
              className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
            >
              {ETAPAS_OPP.map(e => <option key={e}>{e}</option>)}
            </select>
          </div>

          <button type="submit"
                  className="mt-1 inline-flex items-center justify-center rounded-md bg-gradient-to-r from-orange-600 to-amber-500 text-white px-4 py-2 text-sm font-medium shadow hover:brightness-110">
            Adicionar
          </button>
        </div>
      </form>

      <TabsBar items={ETAPAS_OPP} value={sel} onChange={setSel}/>
      <div className="text-[11px] text-slate-400">Total em {sel}: {moeda} {somaSel.toLocaleString("pt-BR")}</div>

      <div className="space-y-2">
        {visiveis.length===0 ? (
          <div className="text-xs text-slate-400 text-center">Sem cards nesta etapa.</div>
        ) : visiveis.map(o=>(
          <div key={o.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-slate-100">
            <div className="flex items-start justify-between">
              <div className="font-semibold text-slate-100">{o.titulo}</div>
              <div className="text-[11px] text-slate-400">{fmtDate(o.criadoEm)}</div>
            </div>
            <div className="text-xs text-slate-300 mt-1">Cliente: {o.cliente||"-"}</div>
            <div className="text-xs text-slate-300">Valor: {o.valor ? `${moeda} ${o.valor.toLocaleString("pt-BR")}` : "-"}</div>
            <div className="text-xs text-slate-300 mt-1">Endereço: {o.endereco || "-"}</div>
            <div className="text-xs text-slate-300">Eng.: {o.engenheiro || "-"}</div>
            <div className="text-xs text-slate-300">Prazo: {o.prazo || "-"}</div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                value={o.etapa}
                onChange={(e)=>setEtapa(o.id, e.target.value as OportunidadeStage)}
                className="rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
              >
                {ETAPAS_OPP.map(e=><option key={e}>{e}</option>)}
              </select>

              <button onClick={()=>setEditId(o.id)} className="rounded-md border border-slate-700 bg-slate-900 text-slate-200 px-2 py-1 text-xs hover:bg-slate-800">
                Editar
              </button>
              <button onClick={()=>removerOpp(o.id)} className="rounded-md border border-slate-700 bg-slate-900 text-slate-200 px-2 py-1 text-xs hover:bg-slate-800">
                Remover
              </button>
            </div>
          </div>
        ))}
      </div>

      <OppEditor open={!!oppEmEdicao} opp={oppEmEdicao} leads={leads} onClose={()=>setEditId(null)} onSave={salvarEdicao}/>
    </div>
  );
}

/* ===== Editor de Oportunidade (labels mais visíveis) ===== */
function OppEditor({
  open, opp, leads, onClose, onSave
}: {
  open: boolean;
  opp: Oportunidade | null;
  leads: Lead[];
  onClose: () => void;
  onSave: (o: Oportunidade) => void;
}) {
  const [draft, setDraft] = useState<Oportunidade | null>(opp);
  useEffect(()=>setDraft(opp),[opp]);
  if (!open || !draft) return null;

  const set = (k: keyof Oportunidade, v: any) => setDraft({ ...draft, [k]: v });
  const onSelectLead = (leadId: string) => {
    const lead = leads.find(l=>l.id===leadId);
    if (!lead) return;
    setDraft({ ...draft, leadId, cliente: lead.nome });
  };

  const lbl = "block text-[12px] leading-none font-semibold text-white/95 tracking-wide mb-1";

  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="absolute bottom-0 left-0 right-0 rounded-t-2xl border-t border-slate-800 bg-slate-900 p-4 text-slate-100">
        <div className="text-sm font-semibold mb-3">Editar oportunidade</div>

        <div className="grid gap-2">
          <div>
            <label className={lbl}>Título *</label>
            <input
              value={draft.titulo}
              onChange={(e)=>set("titulo", e.target.value)}
              className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
            />
          </div>

          <div>
            <label className={lbl}>Vincular a um lead…</label>
            <select
              value={draft.leadId || ""}
              onChange={(e)=>onSelectLead(e.target.value)}
              className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
            >
              <option value="">—</option>
              {leads.map(l=><option key={l.id} value={l.id}>{l.nome}</option>)}
            </select>
          </div>

          <div className="text-xs text-slate-300">
            Cliente: <span className="font-medium text-slate-100">{draft.cliente || "-"}</span>
          </div>

          <div>
            <label className={lbl}>Valor do contrato</label>
            <input
              value={draft.valor ?? ""}
              onChange={(e)=>set("valor", Number(e.target.value||0))}
              type="number" min={0}
              className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
            />
          </div>

          <div>
            <label className={lbl}>Endereço / Localidade</label>
            <input
              value={draft.endereco || ""}
              onChange={(e)=>set("endereco", e.target.value)}
              className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div>
              <label className={lbl}>Engenheiro</label>
              <input
                value={draft.engenheiro || ""} onChange={(e)=>set("engenheiro", e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
              />
            </div>
            <div>
              <label className={lbl}>Prazo</label>
              <input
                value={draft.prazo || todayYMD()} onChange={(e)=>set("prazo", e.target.value)} type="date"
                className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
              />
            </div>
          </div>

          <div>
            <label className={lbl}>Etapa</label>
            <select
              value={draft.etapa}
              onChange={(e)=>set("etapa", e.target.value as OportunidadeStage)}
              className="w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/70 focus:border-orange-500/60"
            >
              {ETAPAS_OPP.map(e=><option key={e}>{e}</option>)}
            </select>
          </div>
        </div>

        <div className="flex gap-2 mt-4">
          <button
            onClick={()=>{ onSave(draft!); }}
            className="flex-1 rounded-md bg-gradient-to-r from-orange-600 to-amber-500 text-white px-4 py-2 text-sm font-medium shadow hover:brightness-110"
          >
            Salvar
          </button>
          <button
            onClick={onClose}
            className="flex-1 rounded-md border border-slate-700 bg-slate-900 text-slate-200 px-4 py-2 text-sm hover:bg-slate-800"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

function Obras() {
  // ====================== ESTADO ORIGINAL ======================
  const [obras, setObras] = useState<Obra[]>(migrateObrasShape(load<any[]>(LS.obras, [])));
  const [sel, setSel] = useState<string | null>(null);
  const [novoItem, setNovoItem] = useState<Record<string, string>>({});
  const [diarioFiltroData, setDiarioFiltroData] = useState<string>("");
  const [editandoDiario, setEditandoDiario] = useState<{ id: string; texto: string } | null>(null);
  const docsAll = load<Documento[]>(LS.docs, []);

  // ======== ESTILO (tema escuro + laranja) ========
  const ui = {
    card:        "rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-slate-100",
    subcard:     "rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-slate-100",
    header:      "text-sm font-semibold text-slate-200",
    label:       "block text-[11px] font-medium text-slate-300 mb-1",
    input:       "w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50",
    inputXs:     "w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50",
    select:      "w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50",
    selectXs:    "w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50",
    btn:         "rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-xs hover:bg-slate-800",
    btnGhost:    "rounded-md border border-slate-700 bg-transparent text-slate-100 px-3 py-2 text-xs hover:bg-slate-800/50",
    btnAmber:    "rounded-md border border-amber-500/60 bg-amber-600 text-white px-3 py-2 text-xs hover:bg-amber-500",
    chipGray:    "inline-flex items-center gap-1 rounded-md px-2 py-1 bg-slate-800 text-slate-200 ring-1 ring-slate-700",
    chipGreen:   "inline-flex items-center gap-1 rounded-md px-2 py-1 bg-emerald-700/20 text-emerald-300 ring-1 ring-emerald-700/40",
    tabActive:   "px-3 py-2 text-sm rounded-t-md border-b-2 border-amber-500 text-slate-100",
    tabIdle:     "px-3 py-2 text-sm rounded-t-md border-b-2 border-transparent text-slate-400 hover:text-slate-200",
    tableHead:   "grid grid-cols-12 border-b border-slate-800 bg-slate-900/70 text-xs font-medium text-slate-300",
    tableRow:    "grid grid-cols-12 border-t border-slate-800 text-sm text-slate-200 items-center",
    gridBadge:   "text-[10px] rounded-full bg-slate-800 px-1.5 py-0.5 text-slate-300",
  };

  // grupos do checklist (colapsar/expandir)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const keyCG = (obraId: string, grupoId: string) => `${obraId}:${grupoId}`;
  const isCollapsed = (obraId: string, grupoId: string) => !!collapsed[keyCG(obraId, grupoId)];
  const toggleGroup = (obraId: string, grupoId: string) =>
    setCollapsed((m) => ({ ...m, [keyCG(obraId, grupoId)]: !m[keyCG(obraId, grupoId)] }));

  // colapso por seção (checklist/diário/docs)
  const [sectionCollapsed, setSectionCollapsed] = useState<Record<string, boolean>>({});
  type SecKey = "chk" | "diario" | "docs";
  const secKey = (obraId: string, sec: SecKey) => `${obraId}::${sec}`;
  const isSectionCollapsed = (obraId: string, sec: SecKey) => !!sectionCollapsed[secKey(obraId, sec)];
  const toggleSection = (obraId: string, sec: SecKey) =>
    setSectionCollapsed((m) => ({ ...m, [secKey(obraId, sec)]: !m[secKey(obraId, sec)] }));

  useEffect(() => save(LS.obras, obras), [obras]);

  // foco automático na obra recém-criada
  useEffect(() => {
    const wanted = localStorage.getItem(LS.selObra);
    if (wanted) {
      setSel(wanted);
      localStorage.removeItem(LS.selObra);
    }
  }, []);

  /* === Checklist itens === */
  const toggleCheck = (obraId: string, grupoId: string, itemId: string) =>
    setObras((arr) =>
      arr.map((o) => {
        if (o.id !== obraId) return o;
        return {
          ...o,
          checklist: o.checklist.map((g) => {
            if (g.id !== grupoId) return g;
            return { ...g, itens: g.itens.map((i) => (i.id === itemId ? { ...i, done: !i.done } : i)) };
          }),
        };
      })
    );

  const addSubitem = (obraId: string, grupoId: string) => {
    const texto = (novoItem[grupoId] || "").trim();
    if (!texto) return;
    setObras((arr) =>
      arr.map((o) => {
        if (o.id !== obraId) return o;
        return {
          ...o,
          checklist: o.checklist.map((g) => {
            if (g.id !== grupoId) return g;
            return { ...g, itens: [{ id: uid(), texto, done: false }, ...g.itens] };
          }),
        };
      })
    );
    setNovoItem((s) => ({ ...s, [grupoId]: "" }));
  };

  const removeSubitem = (obraId: string, grupoId: string, itemId: string) =>
    setObras((arr) =>
      arr.map((o) => {
        if (o.id !== obraId) return o;
        return {
          ...o,
          checklist: o.checklist.map((g) => {
            if (g.id !== grupoId) return g;
            return { ...g, itens: g.itens.filter((i) => i.id !== itemId) };
          }),
        };
      })
    );

  /* === Diário === */
  const addDiario = (obraId: string, texto: string) => {
    if (!texto.trim()) return;
    setObras((arr) =>
      arr.map((o) => (o.id === obraId ? { ...o, diario: [{ id: uid(), data: nowISO(), texto }, ...o.diario] } : o))
    );
  };
  const iniciarEdicaoDiario = (id: string, texto: string) => setEditandoDiario({ id, texto });
  const salvarEdicaoDiario = (obraId: string) => {
    if (!editandoDiario) return;
    setObras((arr) =>
      arr.map((o) => {
        if (o.id !== obraId) return o;
        return { ...o, diario: o.diario.map((d) => (d.id === editandoDiario.id ? { ...d, texto: editandoDiario.texto } : d)) };
      })
    );
    setEditandoDiario(null);
  };
  const cancelarEdicaoDiario = () => setEditandoDiario(null);
  const removerDiario = (obraId: string, dId: string) =>
    confirm("Remover registro do diário?") &&
    setObras((arr) => arr.map((o) => (o.id === obraId ? { ...o, diario: o.diario.filter((d) => d.id !== dId) } : o)));

  /* === Cabeçalho da obra === */
  const setStatus = (obraId: string, status: ObraStatus) =>
    setObras((arr) => arr.map((o) => (o.id === obraId ? { ...o, status } : o)));
  const removeObra = (obraId: string) => confirm("Remover obra?") && setObras((arr) => arr.filter((o) => o.id !== obraId));

  const diarioFiltrado = (o: Obra) => {
    if (!diarioFiltroData) return o.diario;
    return o.diario.filter((d) => d.data.slice(0, 10) === diarioFiltroData);
  };

  // ====================== ABAS POR OBRA ======================
  type ObraTabKey =
    | "orcamento"
    | "proposta"
    | "cronofisico"
    | "cronograma"
    | "arquivos"
    | "checklist"
    | "diario"
    | "relatorios"
    | "parametros";
  const [tabByObra, setTabByObra] = useState<Record<string, ObraTabKey>>({});
  const getTab = (obraId: string): ObraTabKey => tabByObra[obraId] ?? "orcamento";
  const setTab = (obraId: string, t: ObraTabKey) => setTabByObra((m) => ({ ...m, [obraId]: t }));

  // ====================== MODELO ORÇAMENTO ======================
  type OrcLinha = {
    id: string;
    descricao: string;
    unidade?: string;
    qtde: number;
    custoUnit: number;
    bdiPct: number;
    autoQtdeFromArea?: boolean;
  };
  type OrcGrupo = { id: string; titulo: string; linhas: OrcLinha[] };
  type Orcamento = { baseRef?: string; editavel?: boolean; grupos: OrcGrupo[] };

  // helpers locais
  const _fmtMoeda = (n?: number) => (n ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const _fmtNumber = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(n);

  // cria um seed visual do orçamento a partir do checklist
  const ensureSeedOrcamento = (o: any): Orcamento => {
    if (o.orcamento?.grupos?.length) return o.orcamento;
    const grupos: OrcGrupo[] = (o.checklist || []).map((g: any) => ({
      id: g.id,
      titulo: g.titulo,
      linhas: (g.itens || []).slice(0, 3).map((i: any) => ({
        id: i.id,
        descricao: i.texto,
        unidade: "un",
        qtde: 1,
        custoUnit: 0,
        bdiPct: 60,
      })),
    }));
    return { baseRef: "SINAPI RJ 01/2025", editavel: true, grupos };
  };

  // ====================== COMPONENTES ======================
  const Chip = ({ label, color }: { label: string; color?: "green" | "gray" }) => {
    const cn = color === "green" ? ui.chipGreen : ui.chipGray;
    return (
      <span className={cn}>
        <span className={`size-1.5 rounded-full ${color === "green" ? "bg-emerald-400" : "bg-slate-500"}`} />
        {label}
      </span>
    );
  };

  const ObraHeader = ({ obra, docsCount = 0 }: { obra: Obra & { orcamento?: Orcamento; areaM2?: number }; docsCount?: number }) => {
    return (
      <div className={ui.subcard}>
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <span className="hover:underline">Obras / Orçamentos</span>
          <span>›</span>
          <span className="font-medium text-slate-100 truncate">{obra.nome}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <Chip label={`Status: ${obra.status}`} color="green" />
          <Chip label={`Cliente: ${obra.cliente ?? "-"}`} />
          <Chip label={`Base ${obra.orcamento?.baseRef ?? "—"}`} />
          <Chip label={`Arquivos: ${docsCount}`} />
          <Chip label={`Área: ${obra.areaM2 ? `${_fmtNumber(obra.areaM2)} m²` : "—"}`} />
        </div>
      </div>
    );
  };

  const ObraTabs = ({
    obraId, tab, setTab, arquivosCount = 0,
  }: {
    obraId: string;
    tab: ObraTabKey;
    setTab: (t: ObraTabKey) => void;
    arquivosCount?: number;
  }) => {
    const tabs: { key: ObraTabKey; label: string; badge?: number }[] = [
      { key: "orcamento",  label: "Orçamento" },
      { key: "proposta",   label: "Proposta" },
      { key: "cronofisico",label: "Cronograma Físico-Financeiro" },
      { key: "cronograma", label: "Cronograma" },
      { key: "arquivos",   label: "Arquivos", badge: arquivosCount },
      { key: "checklist",  label: "Checklist" },
      { key: "diario",     label: "Diário" },
      { key: "relatorios", label: "Relatórios" },
      { key: "parametros", label: "Parâmetros" },
    ];
    return (
      <div className="mt-3 overflow-x-auto">
        <div className="flex min-w-max gap-1">
          {tabs.map((t) => (
            <button
              key={`${obraId}:${t.key}`}
              onClick={() => setTab(t.key)}
              className={tab === t.key ? ui.tabActive : ui.tabIdle}
            >
              <span className="inline-flex items-center gap-2">
                {t.label}
                {t.badge ? <span className={ui.gridBadge}>{t.badge}</span> : null}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  };

  // ====================== EXPORTAÇÕES (inalterado) ======================
  const exportarCSV = (orc: Orcamento, nomeObra: string) => {
    const rows = [["Etapa", "Descrição", "Un.", "Qtde", "Custo Unitário", "Custo Direto", "BDI (%)", "Preço (c/ BDI)"]];
    orc.grupos.forEach((g) =>
      g.linhas.forEach((l) => {
        const custo = l.qtde * l.custoUnit;
        const preco = custo * (1 + (l.bdiPct || 0) / 100);
        rows.push([g.titulo, l.descricao, l.unidade || "un", String(l.qtde), l.custoUnit.toString().replace(".", ","), custo.toString().replace(".", ","), (l.bdiPct || 0).toString().replace(".", ","), preco.toString().replace(".", ",")]);
      })
    );
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${nomeObra}-orcamento.csv`;
    a.click();
  };

  const exportarPDF = async (orc: Orcamento, nomeObra: string) => {
    const hasJsPDF = (window as any).jsPDF;
    if (!hasJsPDF) { window.print(); return; }
    // @ts-ignore
    const doc = new (window as any).jsPDF({ unit: "pt", format: "a4" });
    doc.setFontSize(12);
    doc.text(`Orçamento - ${nomeObra}`, 40, 40);
    let y = 70;
    orc.grupos.forEach((g) => {
      doc.setFont(undefined, "bold"); doc.text(g.titulo, 40, y); y += 18;
      doc.setFont(undefined, "normal");
      g.linhas.forEach((l) => {
        const custo = l.qtde * l.custoUnit, preco = custo * (1 + (l.bdiPct || 0) / 100);
        const line = `${l.descricao}  •  ${l.unidade || "un"}  •  Qtde: ${_fmtNumber(l.qtde)}  •  C.Unit: ${_fmtMoeda(l.custoUnit)}  •  Direto: ${_fmtMoeda(custo)}  •  BDI: ${(l.bdiPct || 0).toFixed(2)}%  •  Preço: ${_fmtMoeda(preco)}`;
        const split = doc.splitTextToSize(line, 515); doc.text(split, 40, y); y += split.length * 14 + 6;
        if (y > 760) { doc.addPage(); y = 40; }
      });
      y += 6;
    });
    doc.save(`${nomeObra}-orcamento.pdf`);
  };

  // ====================== ORÇAMENTO: TABELA ======================
  const UNIDADES = ["un", "m", "m²", "m³", "kg", "h", "km", "pc"];

  const ResumoItem = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
    <div className="flex items-center gap-2">
      <span className="text-xs text-slate-400">{label}</span>
      <span className={`rounded-md px-2 py-1 ${strong ? "bg-amber-600 text-white" : "bg-slate-800 text-slate-200"}`}>{value}</span>
    </div>
  );

  // Linha (com unidade em <select> e lixeira ao fim)
  const LinhaRow = ({
    l, onDelete, onEditDescricao, onChangeUnidade, onChangeQtde, onChangeCusto, onChangeBDI, areaM2, onToggleAutoQtde,
  }: {
    l: OrcLinha;
    onDelete?: () => void;
    onEditDescricao?: (novo: string) => void;
    onChangeUnidade?: (un: string) => void;
    onChangeQtde?: (v: number) => void;
    onChangeCusto?: (v: number) => void;
    onChangeBDI?: (v: number) => void;
    areaM2?: number;
    onToggleAutoQtde?: (v: boolean) => void;
  }) => {
    const custoDireto = l.qtde * l.custoUnit;
    const precoBDI = custoDireto * (1 + (l.bdiPct || 0) / 100);
    const [editing, setEditing] = useState(false);
    const [txt, setTxt] = useState(l.descricao);

    useEffect(() => { if (l.autoQtdeFromArea && typeof areaM2 === "number") onChangeQtde?.(areaM2); }, [l.autoQtdeFromArea, areaM2]);

    return (
      <div className={ui.tableRow}>
        {/* Descrição */}
        <div className="col-span-4 px-3 py-2">
          {editing ? (
            <div className="flex items-center gap-2">
              <input className={ui.inputXs} value={txt} onChange={(e) => setTxt(e.target.value)} autoFocus />
              <button className={`${ui.btnAmber}`} onClick={() => { const v = txt.trim(); if (v) onEditDescricao?.(v); setEditing(false); }}>
                Salvar
              </button>
              <button className={ui.btn} onClick={() => { setTxt(l.descricao); setEditing(false); }}>
                Cancelar
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span>{l.descricao}</span>
              <button className={ui.btn} onClick={() => setEditing(true)} title="Editar descrição">Editar</button>
            </div>
          )}
        </div>

        {/* Unidade */}
        <div className="col-span-1 px-3 py-2">
          <label className="sr-only">Unidade</label>
          <select className={ui.selectXs} value={l.unidade || "un"} onChange={(e) => onChangeUnidade?.(e.target.value)}>
            {UNIDADES.map((u) => (<option key={u}>{u}</option>))}
          </select>
        </div>

        {/* Custo Unitário */}
        <div className="col-span-2 px-3 py-2">
          <label className="sr-only">Custo Unitário</label>
          <input type="number" min={0} step="0.01" className={`${ui.inputXs} text-right`} value={l.custoUnit} onChange={(e) => onChangeCusto?.(Number(e.target.value))}/>
        </div>

        {/* Custo Direto */}
        <div className="col-span-1 px-3 py-2 text-right">{_fmtMoeda(custoDireto)}</div>

        {/* BDI % */}
        <div className="col-span-1 px-3 py-2">
          <label className="sr-only">BDI (%)</label>
          <input type="number" min={0} max={100} step="0.01" className={`${ui.inputXs} text-right`} value={l.bdiPct} onChange={(e) => onChangeBDI?.(Number(e.target.value))}/>
        </div>

        {/* Preço + lixeira */}
        <div className="col-span-2 px-3 py-2 flex items-center justify-between gap-2">
          <div className="ml-auto text-right font-medium text-amber-400">{_fmtMoeda(precoBDI)}</div>
          <button onClick={onDelete} className="inline-flex items-center gap-1 rounded-md border border-rose-700 px-2 py-1 text-xs text-rose-300 hover:bg-rose-900/20" title="Excluir item">
            Excluir
          </button>
        </div>
      </div>
    );
  };

  // Tabela de orçamento
  const OrcamentoTable = ({
    obra, orc, onInsertGrupo, onSaveLinha, onUpdateAllBDI, onDeleteLinha, onRenameGrupo, onRenameLinhaDesc, onPatchLinha, onExportCSV, onExportPDF,
  }: {
    obra: Obra & { areaM2?: number };
    orc: Orcamento;
    onInsertGrupo?: () => void;
    onSaveLinha?: (grupoId: string, linha: OrcLinha) => void;
    onUpdateAllBDI?: (pct: number) => void;
    onDeleteLinha?: (grupoId: string, linhaId: string) => void;
    onRenameGrupo?: (grupoId: string, titulo: string) => void;
    onRenameLinhaDesc?: (grupoId: string, linhaId: string, novo: string) => void;
    onPatchLinha?: (grupoId: string, linhaId: string, patch: Partial<OrcLinha>) => void;
    onExportCSV?: () => void;
    onExportPDF?: () => void;
  }) => {
    const [grpCollapsed, setGrpCollapsed] = useState<Record<string, boolean>>({});
    const _isCol = (gid: string) => !!grpCollapsed[gid];
    const _toggle = (gid: string) => setGrpCollapsed((m) => ({ ...m, [gid]: !m[gid] }));

    type Draft = { descricao: string; qtde: string; custoUnit: string; bdiPct: string; open: boolean; unidade: string; autoQtde: boolean };
    const [draftByGroup, setDraftByGroup] = useState<Record<string, Draft>>({});

    const [editingGroup, setEditingGroup] = useState<Record<string, { open: boolean; text: string }>>({});
    const [bdiPadrao, setBdiPadrao] = useState<number>(60);

    const abrirDraft = (gid: string) =>
      setDraftByGroup((m) => ({
        ...m,
        [gid]:
          m[gid] && m[gid].open
            ? m[gid]
            : { descricao: "", qtde: obra.areaM2 ? String(obra.areaM2) : "1", custoUnit: "", bdiPct: String(bdiPadrao), unidade: "un", open: true, autoQtde: !!obra.areaM2 },
      }));
    const fecharDraft = (gid: string) =>
      setDraftByGroup((m) => ({ ...m, [gid]: { ...(m[gid] || { descricao: "", qtde: "", custoUnit: "", bdiPct: "", unidade: "un", autoQtde: false }), open: false } }));

    const salvarDraft = (gid: string) => {
      const d = draftByGroup[gid];
      if (!d || !d.open) return;
      const descricao = d.descricao.trim();
      const qtde = Number((d.qtde || "0").replace(",", "."));
      const custoUnit = Number((d.custoUnit || "0").replace(",", "."));
      const bdiPct = Number((d.bdiPct || String(bdiPadrao)).replace(",", "."));
      if (!descricao || !qtde || qtde <= 0) return;
      const linha: OrcLinha = { id: uid(), descricao, unidade: d.unidade, qtde, custoUnit, bdiPct, autoQtdeFromArea: d.autoQtde };
      onSaveLinha?.(gid, linha);
      fecharDraft(gid);
    };

    const resumo = useMemo(() => {
      let custoTotal = 0, bdiSoma = 0, preco = 0, linhas = 0;
      orc.grupos.forEach((g) =>
        g.linhas.forEach((l) => {
          const custo = l.qtde * l.custoUnit;
          const precoLinha = custo * (1 + (l.bdiPct || 0) / 100);
          custoTotal += custo; preco += precoLinha; bdiSoma += l.bdiPct || 0; linhas++;
        })
      );
      return { custoTotal, bdi: linhas ? bdiSoma / linhas : 0, preco, lucro: preco - custoTotal };
    }, [orc]);

    return (
      <div className="relative">
        {/* head */}
        <div className="rounded-t-lg border border-slate-800 bg-slate-900/50">
          <div className={ui.tableHead}>
            <div className="col-span-4 px-3 py-2">Descrição</div>
            <div className="col-span-1 px-3 py-2">Un.</div>
            <div className="col-span-1 px-3 py-2 text-right">Qtde</div>
            <div className="col-span-2 px-3 py-2 text-right">Custo Unitário</div>
            <div className="col-span-1 px-3 py-2 text-right">Custo Direto</div>
            <div className="col-span-1 px-3 py-2 text-right">BDI (%)</div>
            <div className="col-span-2 px-3 py-2 text-right">Preço (BDI)</div>
          </div>

          {orc.grupos.map((g, idx) => {
            const totalDireto = g.linhas.reduce((acc, l) => acc + l.qtde * l.custoUnit, 0);
            const totalPreco = g.linhas.reduce((acc, l) => acc + l.qtde * l.custoUnit * (1 + (l.bdiPct || 0) / 100), 0);
            const draft = draftByGroup[g.id];
            const eg = editingGroup[g.id];

            return (
              <div key={g.id} className="border-b border-slate-800">
                {/* header do grupo */}
                <div className="grid grid-cols-12 items-center bg-slate-950/50">
                  <div className="col-span-4 flex items-center gap-2 px-3 py-2">
                    <button onClick={() => _toggle(g.id)} className="text-slate-400 hover:text-slate-100" aria-expanded={!_isCol(g.id)} aria-controls={`grupo-${g.id}`} title={_isCol(g.id) ? "Abrir" : "Minimizar"}>
                      {_isCol(g.id) ? "▸" : "▾"}
                    </button>

                    {eg?.open ? (
                      <div className="flex items-center gap-2 w-full">
                        <span className="text-slate-500">{idx + 1}</span>
                        <input className={ui.inputXs} value={eg.text} onChange={(e) => setEditingGroup((m) => ({ ...m, [g.id]: { open: true, text: e.target.value } }))} autoFocus />
                        <button className={ui.btnAmber} onClick={() => { const t = (eg.text || "").trim(); if (t) onRenameGrupo?.(g.id, t); setEditingGroup((m) => ({ ...m, [g.id]: { open: false, text: "" } })); }}>
                          Salvar
                        </button>
                        <button className={ui.btn} onClick={() => setEditingGroup((m) => ({ ...m, [g.id]: { open: false, text: "" } }))}>
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="font-medium text-slate-100">
                          {idx + 1} {g.titulo}
                        </span>
                        <button className={`${ui.btn} ml-2`} onClick={() => setEditingGroup((m) => ({ ...m, [g.id]: { open: true, text: g.titulo } }))} title="Renomear etapa">
                          Editar
                        </button>
                      </>
                    )}
                  </div>
                  <div className="col-span-1" />
                  <div className="col-span-1" />
                  <div className="col-span-2" />
                  <div className="col-span-1 px-3 py-2 text-right text-slate-200">{_fmtMoeda(totalDireto)}</div>
                  <div className="col-span-1" />
                  <div className="col-span-2 px-3 py-2 text-right font-semibold text-amber-400">{_fmtMoeda(totalPreco)}</div>
                </div>

                {/* linhas */}
                {!_isCol(g.id) && (
                  <div id={`grupo-${g.id}`} className="bg-slate-900/40">
                    {g.linhas.length === 0 ? (
                      <div className="px-3 py-2 text-[11px] text-slate-400">Sem itens.</div>
                    ) : (
                      g.linhas.map((l) => (
                        <LinhaRow
                          key={l.id}
                          l={l}
                          areaM2={(obra as any).areaM2}
                          onDelete={() => onDeleteLinha?.(g.id, l.id)}
                          onEditDescricao={(novo) => onRenameLinhaDesc?.(g.id, l.id, novo)}
                          onChangeUnidade={(un) => onPatchLinha?.(g.id, l.id, { unidade: un })}
                          onChangeQtde={(v) => onPatchLinha?.(g.id, l.id, { qtde: v })}
                          onChangeCusto={(v) => onPatchLinha?.(g.id, l.id, { custoUnit: v })}
                          onChangeBDI={(v) => onPatchLinha?.(g.id, l.id, { bdiPct: v })}
                          onToggleAutoQtde={(v) => onPatchLinha?.(g.id, l.id, { autoQtdeFromArea: v })}
                        />
                      ))
                    )}

                    {/* Form inline para novo item */}
                    {draft?.open ? (
                      <div className="grid grid-cols-12 border-t border-slate-800 bg-slate-900/60 text-sm">
                        <div className="col-span-4 px-3 py-2">
                          <label className={ui.label}>Descrição do item</label>
                          <input className={ui.inputXs} placeholder="Ex.: Alvenaria" value={draft.descricao} onChange={(e) => setDraftByGroup((m) => ({ ...m, [g.id]: { ...draft, descricao: e.target.value } }))}/>
                        </div>
                        <div className="col-span-1 px-3 py-2">
                          <label className={ui.label}>Unidade</label>
                          <select className={ui.selectXs} value={draft.unidade} onChange={(e) => setDraftByGroup((m) => ({ ...m, [g.id]: { ...draft, unidade: e.target.value } }))}>
                            {UNIDADES.map((u) => (<option key={u}>{u}</option>))}
                          </select>
                        </div>
                        <div className="col-span-1 px-3 py-2">
                          <label className={ui.label}>Quantidade</label>
                          <input type="number" min={0} step="0.01" disabled={draft.autoQtde} className={`${ui.inputXs} text-right`} value={draft.qtde} onChange={(e) => setDraftByGroup((m) => ({ ...m, [g.id]: { ...draft, qtde: e.target.value } }))}/>
                          <label className="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                            <input type="checkbox" checked={draft.autoQtde} onChange={(e) =>
                              setDraftByGroup((m) => ({ ...m, [g.id]: { ...draft, autoQtde: e.target.checked, qtde: e.target.checked && (obra.areaM2 ?? 0) ? String(obra.areaM2) : draft.qtde } }))
                            }/>
                            usar área (m²)
                          </label>
                        </div>
                        <div className="col-span-2 px-3 py-2">
                          <label className={ui.label}>Custo unitário</label>
                          <input type="number" min={0} step="0.01" className={`${ui.inputXs} text-right`} placeholder="0,00" value={draft.custoUnit} onChange={(e) => setDraftByGroup((m) => ({ ...m, [g.id]: { ...draft, custoUnit: e.target.value } }))}/>
                        </div>
                        <div className="col-span-1 px-3 py-2 text-right opacity-60 self-center">—</div>
                        <div className="col-span-1 px-3 py-2">
                          <label className={ui.label}>BDI (%)</label>
                          <input type="number" min={0} max={100} step="0.01" className={`${ui.inputXs} text-right`} value={draft.bdiPct} onChange={(e) => setDraftByGroup((m) => ({ ...m, [g.id]: { ...draft, bdiPct: e.target.value } }))}/>
                        </div>
                        <div className="col-span-2 px-3 py-2 flex justify-end gap-2">
                          <button onClick={() => salvarDraft(g.id)} className={ui.btnAmber}>Salvar</button>
                          <button onClick={() => fecharDraft(g.id)} className={ui.btn}>Cancelar</button>
                        </div>
                      </div>
                    ) : null}

                    <div className="px-3 py-2">
                      <button onClick={() => abrirDraft(g.id)} className={ui.btn}>+ Inserir item</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* barra inferior */}
        <div className="sticky bottom-0 mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
          <button onClick={onInsertGrupo} className={ui.btnAmber}>+ Inserir Etapa</button>

          <div className="ml-auto flex flex-wrap items-center gap-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">BDI padrão (%)</span>
              <input type="number" min={0} max={100} step="0.01" className={`${ui.inputXs} w-24 text-right`} value={bdiPadrao} onChange={(e) => setBdiPadrao(Number(e.target.value))}/>
              <button onClick={() => onUpdateAllBDI?.(bdiPadrao)} className={ui.btn} title="Aplicar este BDI para todas as linhas">Aplicar a todas</button>
            </div>

            <ResumoItem label="Custo direto" value={_fmtMoeda(resumo.custoTotal)} />
            <ResumoItem label="BDI médio" value={`${resumo.bdi.toFixed(2)}%`} />
            <ResumoItem label="Preço total" value={_fmtMoeda(resumo.preco)} strong />
            <ResumoItem label="Lucro (aprox.)" value={_fmtMoeda(resumo.lucro)} />

            <button onClick={onExportCSV} className={`${ui.btn}`}>Exportar CSV</button>
            <button onClick={onExportPDF} className={`${ui.btn}`}>Exportar PDF</button>
          </div>
        </div>
      </div>
    );
  };

  // ==== RELATÓRIOS (tema escuro + laranja usando recharts) ====
  const Relatorios = ({ orc, obra }: { orc: Orcamento; obra: Obra }) => {
    const fmtBRL = (n: number) => (n ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const fmtK = (n: number) => (n >= 1000 ? `R$ ${(n / 1000).toFixed(1)}k` : fmtBRL(n));
    const truncate = (s: string, max = 30) => (s?.length > max ? s.slice(0, max - 1) + "…" : s || "—");

    const GOLD  = "#f59e0b";
    const BLUE  = "#3b82f6";
    const CYAN  = "#22d3ee";
    const GREEN = "#22c55e";
    const INDIGO= "#6366f1";
    const TEAL  = "#14b8a6";
    const PURP  = "#8b5cf6";
    const STEEL = "#4a6fa5";
    const GRID  = "#0f172a";
    const TEXT  = "#e2e8f0";
    const PALETTE = [CYAN, GOLD, GREEN, PURP, TEAL, INDIGO, STEEL];

    const kpis = React.useMemo(() => {
      let direto = 0, preco = 0;
      (orc?.grupos ?? []).forEach((g) =>
        (g?.linhas ?? []).forEach((l) => {
          const d = (l?.qtde ?? 0) * (l?.custoUnit ?? 0);
          direto += d;
          preco  += d * (1 + (l?.bdiPct ?? 0) / 100);
        })
      );
      const bdiValor = preco - direto;
      const bdiPct = direto ? (bdiValor / direto) * 100 : 0;
      return { direto, preco, bdiValor, bdiPct };
    }, [orc]);

    const gruposBase = React.useMemo(() => {
      return (orc?.grupos ?? []).map((g: any, idx: number) => {
        const id = g?.id ?? String(idx);
        const value = (g?.linhas ?? []).reduce((acc: number, l: any) => {
          const d = (l?.qtde ?? 0) * (l?.custoUnit ?? 0);
          return acc + d * (1 + (l?.bdiPct ?? 0) / 100);
        }, 0);
        return { id, name: g?.titulo || "—", value };
      });
    }, [orc]);

    const colorMap = React.useMemo(() => {
      const m = new Map<string, string>();
      gruposBase.forEach((gb, idx) => m.set(gb.id, PALETTE[idx % PALETTE.length]));
      return m;
    }, [gruposBase]);

    const porEtapa = React.useMemo(() => [...gruposBase].sort((a, b) => b.value - a.value), [gruposBase]);

    const itensData = React.useMemo(() => {
      const arr: { gid: string; name: string; value: number }[] = [];
      (orc?.grupos ?? []).forEach((g: any, gi: number) => {
        const gid = g?.id ?? String(gi);
        (g?.linhas ?? []).forEach((l: any) => {
          const value = (l?.qtde ?? 0) * (l?.custoUnit ?? 0) * (1 + (l?.bdiPct ?? 0) / 100);
          arr.push({ gid, name: l?.descricao || "—", value });
        });
      });
      return arr.sort((a, b) => b.value - a.value).slice(0, 10).reverse();
    }, [orc]);

    const hasData =
      (kpis.preco ?? 0) > 0 ||
      porEtapa.some((x) => (x.value ?? 0) > 0) ||
      itensData.some((x) => (x.value ?? 0) > 0);

    const Card = ({ title, value }: { title: string; value: string }) => (
      <div className="rounded-lg border border-slate-800 bg-slate-900/60">
        <div className="border-b border-slate-800 px-3 py-2 text-xs font-medium text-slate-300">{title}</div>
        <div className="px-3 py-3 text-xl font-semibold text-slate-100">{value}</div>
      </div>
    );

    const tooltipStyle = {
      borderRadius: 6,
      border: "1px solid #0b1220",
      background: "#0b1220",
      color: TEXT,
      boxShadow: "0 6px 16px rgba(0,0,0,.35)",
      padding: 8,
    } as const;

    return (
      <div className="space-y-4">
        {/* KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card title="Preço total" value={fmtBRL(kpis.preco)} />
          <Card title="Custo direto" value={fmtBRL(kpis.direto)} />
          <Card title="BDI (valor)" value={fmtBRL(kpis.bdiValor)} />
          <Card title="BDI (%)" value={`${kpis.bdiPct.toFixed(2)}%`} />
        </div>

        {!hasData ? (
          <div className="rounded border border-slate-800 bg-slate-900/40 text-slate-300 px-3 py-2 text-sm">
            Sem dados suficientes para os gráficos.
          </div>
        ) : (
          <>
            {/* Linha 1: Donut + Top itens */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* Donut por etapa */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/60">
                <div className="border-b border-slate-800 px-3 py-2 text-sm font-medium text-slate-200">
                  Preço por etapa
                </div>
                <div className="h-[340px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
                      {/* trilha */}
                      <Pie
                        data={[{ name: "track", value: porEtapa.reduce((s, x) => s + x.value, 0) }]}
                        dataKey="value"
                        innerRadius={72}
                        outerRadius={98}
                        isAnimationActive={false}
                        stroke="none"
                        fill="#0b1220"
                      />
                      {/* anel colorido */}
                      <Pie
                        data={porEtapa}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={72}
                        outerRadius={98}
                        startAngle={90}
                        endAngle={-270}
                        stroke="#0b1220"
                        strokeWidth={2}
                        paddingAngle={1}
                      >
                        {porEtapa.map((d) => (
                          <Cell key={d.id} fill={colorMap.get(d.id) || CYAN} />
                        ))}
                        <Label
                          value={fmtBRL(kpis.preco)}
                          position="center"
                          style={{ fill: TEXT, fontSize: 18, fontWeight: 700 }}
                        />
                      </Pie>

                      {/* rótulos externos */}
                      <Pie
                        data={porEtapa}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={106}
                        outerRadius={106}
                        isAnimationActive={false}
                        labelLine
                        label={(p: any) => `${truncate(p.name, 18)} • ${fmtK(Number(p.value))}`}
                        fill="transparent"
                      />
                      <Legend
                        verticalAlign="middle"
                        align="right"
                        layout="vertical"
                        wrapperStyle={{ paddingLeft: 8, fontSize: 12, color: TEXT }}
                        iconType="circle"
                      />
                      <Tooltip formatter={(v: any) => fmtBRL(Number(v))} contentStyle={tooltipStyle} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Top itens por preço */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/60">
                <div className="border-b border-slate-800 px-3 py-2 text-sm font-medium text-slate-200">
                  Top itens por preço
                </div>
                <div className="h-[380px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={itensData} layout="vertical" margin={{ top: 12, right: 18, bottom: 8, left: 16 }} barCategoryGap={8}>
                      <CartesianGrid stroke={GRID} />
                      <XAxis type="number" tickFormatter={(v: any) => fmtK(Number(v))} stroke={TEXT} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" tickFormatter={(v: any) => truncate(String(v), 28)} width={160} stroke={TEXT} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(v: any) => fmtBRL(Number(v))} contentStyle={tooltipStyle} />
                      <Bar dataKey="value" name="Preço (c/ BDI)" radius={[6, 6, 6, 6]}>
                        {itensData.map((d, i) => <Cell key={i} fill={colorMap.get(d.gid) || CYAN} />)}
                        <LabelList dataKey="value" position="insideRight" formatter={(v: any) => fmtBRL(Number(v))} className="text-[10px] fill-white" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Linha 2: Waterfall (Direto azul + BDI laranja) */}
            <div className="rounded-lg border border-slate-800 bg-slate-900/60">
              <div className="border-b border-slate-800 px-3 py-2 text-sm font-medium text-slate-200">
                Direto → BDI → Preço
              </div>
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={[{ name: "Total", Direto: kpis.direto, BDI: kpis.bdiValor }]} margin={{ top: 12, right: 16, bottom: 8, left: 16 }}>
                    <CartesianGrid stroke={GRID} />
                    <XAxis dataKey="name" stroke={TEXT} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(v: any) => fmtBRL(Number(v))} stroke={TEXT} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v: any) => fmtBRL(Number(v))} contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12, color: TEXT }} />
                    <Bar dataKey="Direto" stackId="a" fill={BLUE} radius={[6, 6, 0, 0]} />
                    <Bar dataKey="BDI"    stackId="a" fill={GOLD} radius={[6, 6, 0, 0]} />
                    <ReferenceLine
                      y={kpis.preco}
                      stroke="#94a3b8"
                      strokeDasharray="6 4"
                      label={{ value: `Preço: ${fmtBRL(kpis.preco)}`, position: "top", fill: "#cbd5e1" }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </>
        )}
      </div>
    );
  };

  const ChecklistSectionBlock = ({ obra }: { obra: Obra }) => {
    const grupos = Array.isArray((obra as any).checklist) ? (obra as any).checklist : [];
    return (
      <div>
        <div className="flex items-center justify-between mb-1">
          <div className={ui.header}>Checklist por disciplina</div>
          <div className="flex gap-2">
            <button onClick={() => (isSectionCollapsed(obra.id, "chk") ? toggleSection(obra.id, "chk") : void 0)} disabled={!isSectionCollapsed(obra.id, "chk")} className={`${ui.btn} ${!isSectionCollapsed(obra.id, "chk") ? "opacity-50 cursor-not-allowed" : ""}`}>
              Abrir
            </button>
            <button onClick={() => (!isSectionCollapsed(obra.id, "chk") ? toggleSection(obra.id, "chk") : void 0)} disabled={isSectionCollapsed(obra.id, "chk")} className={`${ui.btn} ${isSectionCollapsed(obra.id, "chk") ? "opacity-50 cursor-not-allowed" : ""}`}>
              Minimizar
            </button>
          </div>
        </div>

        {!isSectionCollapsed(obra.id, "chk") && (
          <div className="space-y-3">
            {grupos.length === 0 ? (
              <div className="rounded border border-slate-800 p-3 text-[12px] text-slate-300 bg-slate-900/40">
                Sem grupos de checklist nesta obra.
                <div className="text-[11px] text-slate-400 mt-1">
                  Dica: os grupos do orçamento são usados como base inicial.
                </div>
              </div>
            ) : (
              grupos.map((g: any) => (
                <div key={g.id} className={ui.subcard}>
                  <div className="p-2 flex items-center justify-between">
                    <div className="text-xs font-semibold text-slate-200">{g.titulo}</div>
                    <button onClick={() => toggleGroup(obra.id, g.id)} className={ui.btn} aria-expanded={!isCollapsed(obra.id, g.id)}>
                      {isCollapsed(obra.id, g.id) ? "Abrir" : "Minimizar"}
                    </button>
                  </div>

                  {!isCollapsed(obra.id, g.id) && (
                    <div className="p-2 border-t border-slate-800">
                      <ul className="space-y-1">
                        {Array.isArray(g.itens) && g.itens.length > 0 ? (
                          g.itens.map((i: any) => (
                            <li key={i.id} className="flex items-center justify-between gap-2 text-sm">
                              <label className="flex items-center gap-2">
                                <input type="checkbox" checked={!!i.done} onChange={() => toggleCheck(obra.id, g.id, i.id)} />
                                <span className={i.done ? "line-through text-slate-500" : ""}>{i.texto}</span>
                              </label>
                              <button onClick={() => removeSubitem(obra.id, g.id, i.id)} className={ui.btn}>Remover</button>
                            </li>
                          ))
                        ) : (
                          <li className="text-[11px] text-slate-500">Sem itens.</li>
                        )}
                      </ul>

                      <div className="mt-2 flex gap-2">
                        <div className="flex-1">
                          <label className={ui.label}>Novo item</label>
                          <input value={novoItem[g.id] || ""} onChange={(e) => setNovoItem((s) => ({ ...s, [g.id]: e.target.value }))} placeholder={`Novo item em ${g.titulo}`} className={ui.input}/>
                        </div>
                        <div className="self-end">
                          <button onClick={() => addSubitem(obra.id, g.id)} className={ui.btnAmber}>Adicionar</button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    );
  };

  const DiarioSectionBlock = ({ obra }: { obra: Obra }) => (
    <div>
      <div className="flex items-center justify-between">
        <div className={ui.header}>Diário de obra</div>
        <div className="flex items-center gap-2">
          <button onClick={() => (isSectionCollapsed(obra.id, "diario") ? toggleSection(obra.id, "diario") : void 0)} disabled={!isSectionCollapsed(obra.id, "diario")} className={`${ui.btn} ${!isSectionCollapsed(obra.id, "diario") ? "opacity-50 cursor-not-allowed" : ""}`}>
            Abrir
          </button>
          <button onClick={() => (!isSectionCollapsed(obra.id, "diario") ? toggleSection(obra.id, "diario") : void 0)} disabled={isSectionCollapsed(obra.id, "diario")} className={`${ui.btn} ${isSectionCollapsed(obra.id, "diario") ? "opacity-50 cursor-not-allowed" : ""}`}>
            Minimizar
          </button>
          <div>
            <label className={ui.label}>Filtrar por data</label>
            <input type="date" value={diarioFiltroData} onChange={(e) => setDiarioFiltroData(e.target.value)} className={ui.inputXs} />
          </div>
        </div>
      </div>

      {!isSectionCollapsed(obra.id, "diario") && (
        <>
          <div className="mt-2 flex gap-2">
            <div className="flex-1">
              <label className={ui.label}>Novo registro</label>
              <input placeholder="Digite e pressione Enter…" className={ui.input} onKeyDown={(e) => {
                const target = e.target as HTMLInputElement;
                if (e.key === "Enter") { e.preventDefault(); addDiario(obra.id, target.value); target.value = ""; }
              }}/>
            </div>
            <div className="self-end">
              <button className={ui.btnAmber} onClick={(e) => {
                const box = (e.currentTarget.parentElement?.previousSibling as HTMLDivElement)?.querySelector("input") as HTMLInputElement;
                if (box) { addDiario(obra.id, box.value); box.value = ""; }
              }}>
                Adicionar
              </button>
            </div>
          </div>

          <ul className="mt-2 space-y-2">
            {diarioFiltrado(obra).length === 0 ? (
              <li className="text-[11px] text-slate-500">Sem registros.</li>
            ) : (
              diarioFiltrado(obra).map((d) => (
                <li key={d.id} className={ui.subcard}>
                  <div className="flex items-center justify-between">
                    <div className="text-[11px] text-slate-400">{fmtDate(d.data)}</div>
                    <div className="flex gap-2">
                      {editandoDiario?.id === d.id ? (
                        <>
                          <button className={ui.btnAmber} onClick={() => salvarEdicaoDiario(obra.id)}>Salvar</button>
                          <button className={ui.btn} onClick={cancelarEdicaoDiario}>Cancelar</button>
                        </>
                      ) : (
                        <>
                          <button className={ui.btn} onClick={() => iniciarEdicaoDiario(d.id, d.texto)}>Editar</button>
                          <button className={ui.btn} onClick={() => removerDiario(obra.id, d.id)}>Excluir</button>
                        </>
                      )}
                    </div>
                  </div>
                  {editandoDiario?.id === d.id ? (
                    <textarea className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 text-slate-100 px-3 py-2 text-sm" value={editandoDiario.texto} onChange={(e) => setEditandoDiario({ id: d.id, texto: e.target.value })} rows={3}/>
                  ) : (
                    <div className="mt-2 text-sm text-slate-200 whitespace-pre-wrap">{d.texto}</div>
                  )}
                </li>
              ))
            )}
          </ul>
        </>
      )}
    </div>
  );

  const DocumentosSectionBlock = ({ obra }: { obra: Obra }) => (
    <div>
      <div className="flex items-center justify-between mb-1">
        <div className={ui.header}>
          Documentos da obra <span className="text-slate-400 text-[11px]">({docsAll.filter((d) => d.obra === obra.id).length})</span>
        </div>
        <div className="flex gap-2">
          <button onClick={() => (isSectionCollapsed(obra.id, "docs") ? toggleSection(obra.id, "docs") : void 0)} disabled={!isSectionCollapsed(obra.id, "docs")} className={`${ui.btn} ${!isSectionCollapsed(obra.id, "docs") ? "opacity-50 cursor-not-allowed" : ""}`}>
            Abrir
          </button>
          <button onClick={() => (!isSectionCollapsed(obra.id, "docs") ? toggleSection(obra.id, "docs") : void 0)} disabled={isSectionCollapsed(obra.id, "docs")} className={`${ui.btn} ${isSectionCollapsed(obra.id, "docs") ? "opacity-50 cursor-not-allowed" : ""}`}>
            Minimizar
          </button>
          <NavLink to="/documentos" className={ui.btn} onClick={() => localStorage.setItem(LS.selObra, obra.id)}>
            Gerenciar
          </NavLink>
        </div>
      </div>

      {!isSectionCollapsed(obra.id, "docs") && (
        <div className="space-y-2">
          {docsAll.filter((d) => d.obra === obra.id).length === 0 ? (
            <div className="text-[11px] text-slate-500">Sem documentos anexados a esta obra.</div>
          ) : (
            docsAll
              .filter((d) => d.obra === obra.id)
              .map((d) => (
                <div key={d.id} className={ui.subcard}>
                  <div className="flex items-center justify-between">
                    <div className="text-sm">{d.nome}</div>
                    <div className="text-[11px] text-slate-400">{fmtDate(d.criadoEm)}</div>
                  </div>
                  <div className="text-[11px] text-slate-400">Tipo: {d.tipo}</div>
                </div>
              ))
          )}
        </div>
      )}
    </div>
  );

  // ====================== RENDER ======================
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {obras.length === 0 ? (
          <div className="text-xs text-slate-400 text-center">
            Nenhuma obra ainda. As obras são criadas quando a Oportunidade é marcada como <b className="text-slate-200">Ganha</b>.
          </div>
        ) : (
          obras.map((o) => {
            const docsCount = docsAll.filter((d) => d.obra === o.id).length;
            const orc: Orcamento = ensureSeedOrcamento(o as any);

            return (
              <div key={o.id} className={ui.card}>
                <div className="flex items-start justify-between">
                  <div className="font-medium text-slate-100">{o.nome}</div>
                  <div className="text-[11px] text-slate-400">{fmtDate(o.prazo)}</div>
                </div>
                <div className="text-xs text-slate-400 mt-1">End.: {o.endereco || "-"}</div>
                <div className="text-xs text-slate-400">Eng.: {o.engenheiro || "-"}</div>

                <div className="mt-2 flex items-center gap-2">
                  <div>
                    <label className={ui.label}>Status</label>
                    <select value={o.status} onChange={(e) => setStatus(o.id, e.target.value as ObraStatus)} className={ui.selectXs}>
                      {STATUS_OBRA.map((s) => (<option key={s}>{s}</option>))}
                    </select>
                  </div>

                  <button onClick={() => setSel(o.id)} disabled={sel === o.id} className={`${ui.btn} ${sel === o.id ? "opacity-50 cursor-not-allowed" : ""}`}>
                    Abrir
                  </button>
                  <button onClick={() => (sel === o.id ? setSel(null) : void 0)} disabled={sel !== o.id} className={`${ui.btn} ${sel !== o.id ? "opacity-50 cursor-not-allowed" : ""}`}>
                    Minimizar
                  </button>

                  <button onClick={() => removeObra(o.id)} className={ui.btn}>Remover</button>
                </div>

                {sel === o.id && (
                  <div className="mt-3 border-t border-slate-800 pt-3 space-y-4">
                    {/* Header */}
                    <ObraHeader obra={{ ...(o as any), orcamento: orc }} docsCount={docsCount} />

                    {/* Abas */}
                    <ObraTabs obraId={o.id} tab={getTab(o.id)} setTab={(t) => setTab(o.id, t)} arquivosCount={docsCount} />

                    {/* Conteúdo da aba ativa */}
                    <div className={ui.subcard}>
                      {getTab(o.id) === "orcamento" && (
                        <OrcamentoTable
                          obra={o as any}
                          orc={orc}
                          onInsertGrupo={() => {
                            const novoGrupo: OrcGrupo = { id: uid(), titulo: `Novo Grupo ${orc.grupos.length + 1}`, linhas: [] };
                            setObras((arr) =>
                              arr.map((ox) =>
                                ox.id === o.id
                                  ? ({ ...(ox as any), orcamento: { ...(orc as any), grupos: [...orc.grupos, novoGrupo] } } as any)
                                  : ox
                              )
                            );
                          }}
                          onSaveLinha={(gid, linha) => {
                            setObras((arr) =>
                              arr.map((ox) => {
                                if (ox.id !== o.id) return ox;
                                const cur: Orcamento = ensureSeedOrcamento(ox as any);
                                return {
                                  ...(ox as any),
                                  orcamento: {
                                    ...cur,
                                    grupos: cur.grupos.map((g) => (g.id === gid ? { ...g, linhas: [...g.linhas, linha] } : g)),
                                  },
                                } as any;
                              })
                            );
                          }}
                          onUpdateAllBDI={(pct) => {
                            setObras((arr) =>
                              arr.map((ox) => {
                                if (ox.id !== o.id) return ox;
                                const cur: Orcamento = ensureSeedOrcamento(ox as any);
                                return {
                                  ...(ox as any),
                                  orcamento: {
                                    ...cur,
                                    grupos: cur.grupos.map((g) => ({ ...g, linhas: g.linhas.map((l) => ({ ...l, bdiPct: pct })) })),
                                  },
                                } as any;
                              })
                            );
                          }}
                          onDeleteLinha={(gid, linhaId) => {
                            setObras((arr) =>
                              arr.map((ox) => {
                                if (ox.id !== o.id) return ox;
                                const cur: Orcamento = ensureSeedOrcamento(ox as any);
                                return {
                                  ...(ox as any),
                                  orcamento: {
                                    ...cur,
                                    grupos: cur.grupos.map((g) => (g.id === gid ? { ...g, linhas: g.linhas.filter((l) => l.id !== linhaId) } : g)),
                                  },
                                } as any;
                              })
                            );
                          }}
                          onRenameGrupo={(gid, titulo) => {
                            setObras((arr) =>
                              arr.map((ox) => {
                                if (ox.id !== o.id) return ox;
                                const cur: Orcamento = ensureSeedOrcamento(ox as any);
                                return {
                                  ...(ox as any),
                                  orcamento: {
                                    ...cur,
                                    grupos: cur.grupos.map((g) => (g.id === gid ? { ...g, titulo } : g)),
                                  },
                                } as any;
                              })
                            );
                          }}
                          onRenameLinhaDesc={(gid, linhaId, novo) => {
                            setObras((arr) =>
                              arr.map((ox) => {
                                if (ox.id !== o.id) return ox;
                                const cur: Orcamento = ensureSeedOrcamento(ox as any);
                                return {
                                  ...(ox as any),
                                  orcamento: {
                                    ...cur,
                                    grupos: cur.grupos.map((g) => (g.id === gid ? { ...g, linhas: g.linhas.map((l) => (l.id === linhaId ? { ...l, descricao: novo } : l)) } : g)),
                                  },
                                } as any;
                              })
                            );
                          }}
                          onPatchLinha={(gid, linhaId, patch) => {
                            setObras((arr) =>
                              arr.map((ox) => {
                                if (ox.id !== o.id) return ox;
                                const cur: Orcamento = ensureSeedOrcamento(ox as any);
                                return {
                                  ...(ox as any),
                                  orcamento: {
                                    ...cur,
                                    grupos: cur.grupos.map((g) => (g.id === gid ? { ...g, linhas: g.linhas.map((l) => (l.id === linhaId ? { ...l, ...patch } : l)) } : g)),
                                  },
                                } as any;
                              })
                            );
                          }}
                          onExportCSV={() => exportarCSV(orc, o.nome)}
                          onExportPDF={() => exportarPDF(orc, o.nome)}
                        />
                      )}

                      {getTab(o.id) === "checklist" && <ChecklistSectionBlock obra={o} />}

                      {getTab(o.id) === "diario" && <DiarioSectionBlock obra={o} />}

                      {getTab(o.id) === "arquivos" && <DocumentosSectionBlock obra={o} />}

                      {getTab(o.id) === "proposta" && <div className="text-sm text-slate-300">Proposta — (em construção)</div>}

                      {getTab(o.id) === "cronofisico" && (
                        <div className="text-sm text-slate-300">Cronograma Físico-Financeiro — (em construção)</div>
                      )}

                      {getTab(o.id) === "cronograma" && <div className="text-sm text-slate-300">Cronograma — (em construção)</div>}

                      {getTab(o.id) === "relatorios" && <Relatorios orc={orc} obra={o} />}

                      {getTab(o.id) === "parametros" && (
                        <div className="space-y-3">
                          <div className="text-sm font-medium text-slate-100">Parâmetros da Obra</div>
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <div className={ui.subcard}>
                              <label className={ui.label}>Área construída (m²)</label>
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                className={ui.input}
                                value={(o as any).areaM2 || 0}
                                onChange={(e) => setObras((arr) => arr.map((ox) => (ox.id === o.id ? ({ ...(ox as any), areaM2: Number(e.target.value) } as any) : ox)))}
                              />
                              <p className="mt-2 text-[11px] text-slate-400">
                                Itens marcados com “usar área (m²)” terão a quantidade atualizada automaticamente.
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

/* ===================== TICKETS (simples) ===================== */
function Tickets() {
  const settings = load<Settings>(LS.settings, {
    empresa: "",
    moeda: "R$",
    slaPadraoHoras: 24,
  });
  const [tickets, setTickets] = useState<Ticket[]>(
    load<Ticket[]>(LS.tickets, [])
  );
  const obras = load<Obra[]>(LS.obras, []);
  useEffect(() => save(LS.tickets, tickets), [tickets]);

  const [form, setForm] = useState<Omit<Ticket, "id" | "criadoEm" | "venceEm">>({
    obra: "",
    titulo: "",
    categoria: "Outro",
    prioridade: "Média",
    status: "Aberto",
    slaHoras: settings.slaPadraoHoras,
  });

  const onChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: name === "slaHoras" ? Number(value) : value } as any));
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.titulo.trim()) return;
    const venceEm = new Date(Date.now() + form.slaHoras * 3600 * 1000).toISOString();
    setTickets((arr) => [
      { id: uid(), ...form, criadoEm: nowISO(), venceEm },
      ...arr,
    ]);
    setForm({
      obra: "",
      titulo: "",
      categoria: "Outro",
      prioridade: "Média",
      status: "Aberto",
      slaHoras: settings.slaPadraoHoras,
    });
  };

  const setStatus = (id: string, status: TicketStatus) =>
    setTickets((arr) => arr.map((t) => (t.id === id ? { ...t, status } : t)));
  const remove = (id: string) =>
    confirm("Remover ticket?") &&
    setTickets((arr) => arr.filter((t) => t.id !== id));

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="rounded-lg border p-3 grid gap-3 bg-white">
        <input
          name="titulo"
          value={form.titulo}
          onChange={onChange}
          placeholder="Título *"
          className="rounded-md border px-3 py-2 text-sm"
        />
        <div className="grid grid-cols-2 gap-3">
          <select
            name="obra"
            value={form.obra}
            onChange={onChange}
            className="rounded-md border px-3 py-2 text-sm bg-white"
          >
            <option value="">(sem obra)</option>
            {obras.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome}
              </option>
            ))}
          </select>
          <select
            name="categoria"
            value={form.categoria}
            onChange={onChange}
            className="rounded-md border px-3 py-2 text-sm bg-white"
          >
            <option>Estrutural</option>
            <option>Acabamento</option>
            <option>Instalações</option>
            <option>Documentação</option>
            <option>Outro</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <select
            name="prioridade"
            value={form.prioridade}
            onChange={onChange}
            className="rounded-md border px-3 py-2 text-sm bg-white"
          >
            <option>Baixa</option>
            <option>Média</option>
            <option>Alta</option>
          </select>
          <input
            name="slaHoras"
            type="number"
            min={1}
            value={form.slaHoras}
            onChange={onChange}
            className="rounded-md border px-3 py-2 text-sm"
          />
        </div>
        <button className="rounded-md bg-black text-white px-4 py-2 text-sm">
          Adicionar
        </button>
      </form>

      <div className="space-y-2">
        {tickets.length === 0 ? (
          <div className="text-xs text-gray-500 text-center">
            Nenhum ticket.
          </div>
        ) : (
          tickets.map((t) => (
            <div key={t.id} className="rounded-lg border bg-white p-3">
              <div className="flex items-start justify-between">
                <div className="font-medium">{t.titulo}</div>
                <div className="text-[11px] text-gray-500">
                  vence em {timeLeft(t.venceEm)}
                </div>
              </div>
              <div className="text-xs text-gray-600 mt-1">
                Obra: {obras.find((o) => o.id === t.obra)?.nome || "-"}
              </div>
              <div className="text-xs text-gray-600">
                Cat.: {t.categoria} • Pri.: {t.prioridade}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <select
                  value={t.status}
                  onChange={(e) => setStatus(t.id, e.target.value as TicketStatus)}
                  className="rounded-md border px-2 py-1 text-xs bg-white"
                >
                  <option>Aberto</option>
                  <option>Em andamento</option>
                  <option>Resolvido</option>
                </select>
                <button
                  onClick={() => remove(t.id)}
                  className="rounded-md border px-2 py-1 text-xs bg-white"
                >
                  Remover
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function Documentos() {
  const nav = useNavigate();

  // ======== Estado base (persistência) ========
  const [docs, setDocs] = useState<Documento[]>(load<Documento[]>(LS.docs, []));
  const obras = load<Obra[]>(LS.obras, []);
  useEffect(() => save(LS.docs, docs), [docs]);

  // ======== IndexedDB (BLOBs) ========
  let _dbRef: IDBDatabase | null = null;
  const openDB = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
      if (_dbRef) return resolve(_dbRef);
      const req = indexedDB.open("crm-obras-files", 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("files")) db.createObjectStore("files");
      };
      req.onsuccess = () => {
        _dbRef = req.result;
        resolve(_dbRef);
      };
      req.onerror = () => reject(req.error);
    });

  const idbPutFile = async (id: string, blob: Blob) =>
    new Promise<void>(async (resolve, reject) => {
      const db = await openDB();
      const tx = db.transaction("files", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.objectStore("files").put(blob, id);
    });
  const idbGetFile = async (id: string) =>
    new Promise<Blob | null>(async (resolve, reject) => {
      const db = await openDB();
      const tx = db.transaction("files", "readonly");
      const req = tx.objectStore("files").get(id);
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => reject(req.error);
    });
  const idbDeleteFile = async (id: string) =>
    new Promise<void>(async (resolve, reject) => {
      const db = await openDB();
      const tx = db.transaction("files", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.objectStore("files").delete(id);
    });

  // ======== Form (sem “nome”: usa nome do arquivo) ========
  const [form, setForm] = useState<{ tipo: Documento["tipo"]; obra: string }>({
    tipo: "Outro",
    obra: obras[0]?.id || "",
  });
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    if (obras.length > 0 && !form.obra) {
      setForm((f) => ({ ...f, obra: obras[0].id }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obras.length]);

  const onChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value as any }));
  };
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setFile(f);
  };

  // Dropzone handlers
  const onDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) setFile(f);
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.obra) return alert("Selecione a obra.");
    if (!file) return alert("Anexe um arquivo.");

    const id = uid();
    try {
      await idbPutFile(id, file);
    } catch (err) {
      console.error(err);
      alert("Falha ao salvar o arquivo no dispositivo.");
      return;
    }

    const novo: Documento = {
      id,
      nome: file.name,
      tipo: form.tipo,
      obra: form.obra,
      criadoEm: nowISO(),
      base64: undefined,
    };
    setDocs((arr) => [novo, ...arr]);
    setFile(null);
  };

  const remove = async (id: string) => {
    if (!confirm("Remover documento?")) return;
    try {
      await idbDeleteFile(id);
    } finally {
      setDocs((arr) => arr.filter((d) => d.id !== id));
    }
  };

  const baixar = async (doc: Documento) => {
    const blob = await idbGetFile(doc.id);
    if (!blob) {
      alert("Arquivo não encontrado (pode ter sido limpo do navegador).");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = doc.nome || "arquivo";
    a.click();
    URL.revokeObjectURL(url);
  };

  const verNaObra = (obraId: string) => {
    localStorage.setItem(LS.selObra, obraId);
    nav("/obras");
  };

  // ======== Filtros ========
  const [obraFiltro, setObraFiltro] = useState<string>("Todas");
  const [tipoFiltro, setTipoFiltro] = useState<string>("Todos");
  const filtrados = docs.filter((d) => {
    const obraOk = obraFiltro === "Todas" || d.obra === obraFiltro;
    const tipoOk = tipoFiltro === "Todos" || d.tipo === tipoFiltro;
    return obraOk && tipoOk;
  });

  // ======== UI helpers ========
  const tipoBadge = (t: Documento["tipo"]) => {
    const base =
      "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border";
    switch (t) {
      case "Contrato":
      case "Proposta":
        return `${base} border-amber-400/40 text-amber-300 bg-amber-400/10`;
      case "Licença":
        return `${base} border-emerald-400/40 text-emerald-300 bg-emerald-400/10`;
      case "Nota Fiscal":
        return `${base} border-sky-400/40 text-sky-300 bg-sky-400/10`;
      case "Medição":
        return `${base} border-fuchsia-400/40 text-fuchsia-300 bg-fuchsia-400/10`;
      case "Laudo":
        return `${base} border-violet-400/40 text-violet-300 bg-violet-400/10`;
      default:
        return `${base} border-slate-400/30 text-slate-300 bg-slate-400/10`;
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 text-slate-100">
      {/* FORM */}
      <form
        onSubmit={add}
        className="rounded-xl border border-slate-800 bg-slate-900/60 backdrop-blur p-3 sm:p-4"
      >
        <div className="grid gap-3">
          {/* Dropzone + input */}
          <div>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              className={
                "flex w-full items-center justify-between gap-3 rounded-lg border p-3 transition " +
                (dragOver
                  ? "border-orange-400 bg-orange-500/10"
                  : "border-slate-700 bg-slate-900")
              }
            >
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-lg grid place-items-center ring-4 ring-orange-500/15 bg-gradient-to-br from-orange-600 to-amber-400 text-white">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 5v14" />
                    <path d="M5 12h14" />
                  </svg>
                </div>
                <div className="text-sm">
                  <div className="font-medium">
                    {file ? file.name : "Anexar documento *"}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Arraste e solte aqui ou clique no botão ao lado
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {file && (
                  <span className="text-[11px] text-slate-300">
                    {Math.round(file.size / 1024)} KB
                  </span>
                )}
                <label className="cursor-pointer inline-flex items-center rounded-md border border-orange-500/40 bg-orange-500/15 px-3 py-2 text-sm font-medium text-orange-200 hover:bg-orange-500/25">
                  Escolher arquivo
                  <input
                    type="file"
                    onChange={onFile}
                    className="hidden"
                  />
                </label>
              </div>
            </label>
          </div>

          {/* Linha de selects */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="text-[11px] text-slate-400">Tipo</div>
              <select
                name="tipo"
                value={form.tipo}
                onChange={onChange}
                className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/50"
              >
                <option>Contrato</option>
                <option>Proposta</option>
                <option>Licença</option>
                <option>Nota Fiscal</option>
                <option>Medição</option>
                <option>Laudo</option>
                <option>Outro</option>
              </select>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Obra *</div>
              <select
                name="obra"
                value={form.obra}
                onChange={onChange}
                required
                className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/50"
              >
                {obras.length === 0 ? (
                  <option value="">
                    (Cadastre uma obra marcando uma Oportunidade como “Ganha”)
                  </option>
                ) : (
                  obras.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.nome}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="pt-1">
            <button
              className="inline-flex items-center gap-2 rounded-md border border-orange-500/40 bg-gradient-to-br from-orange-600 to-amber-400 px-4 py-2 text-sm font-semibold text-white shadow hover:brightness-110 active:brightness-95"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 5v14" />
                <path d="M5 12h14" />
              </svg>
              Adicionar
            </button>
          </div>
        </div>
      </form>

      {/* FILTROS */}
      <div className="flex flex-wrap gap-2">
        <select
          value={obraFiltro}
          onChange={(e) => setObraFiltro(e.target.value)}
          className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
        >
          <option value="Todas">Todas as obras</option>
          {obras.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </select>
        <select
          value={tipoFiltro}
          onChange={(e) => setTipoFiltro(e.target.value)}
          className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
        >
          <option>Todos</option>
          <option>Contrato</option>
          <option>Proposta</option>
          <option>Licença</option>
          <option>Nota Fiscal</option>
          <option>Medição</option>
          <option>Laudo</option>
          <option>Outro</option>
        </select>
      </div>

      {/* LISTA */}
      <div className="space-y-2">
        {filtrados.length === 0 ? (
          <div className="text-xs text-slate-400 text-center py-8">
            Sem documentos.
          </div>
        ) : (
          filtrados.map((d) => {
            const obraNome = obras.find((o) => o.id === d.obra)?.nome || "—";
            return (
              <div
                key={d.id}
                className="rounded-lg border border-slate-800 bg-slate-900/70 p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <div className={tipoBadge(d.tipo)}>{d.tipo}</div>
                      <div className="text-[11px] text-slate-400">
                        {fmtDate(d.criadoEm)}
                      </div>
                    </div>
                    <div className="mt-1 font-medium text-slate-100 truncate">
                      {d.nome}
                    </div>
                    <div className="text-xs text-slate-400">
                      Obra: <span className="text-slate-200">{obraNome}</span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      onClick={() => baixar(d)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-black/30 px-3 py-1.5 text-xs text-slate-100 hover:bg-black/40"
                    >
                      ⭳ Baixar
                    </button>
                    <button
                      onClick={() => verNaObra(d.obra || "")}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-black/30 px-3 py-1.5 text-xs text-slate-100 hover:bg-black/40 disabled:opacity-50"
                      disabled={!d.obra}
                    >
                      Ver na obra
                    </button>
                    <button
                      onClick={() => remove(d.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs text-red-200 hover:bg-red-500/20"
                    >
                      Remover
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

/* ===================== CONFIGURAÇÕES ===================== */
function Configuracoes() {
  const [settings, setSettings] = useState<Settings>(
    load<Settings>(LS.settings, { empresa: "Minha Construtora", moeda: "R$", slaPadraoHoras: 24 })
  );
  useEffect(() => save(LS.settings, settings), [settings]);

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setSettings((s) => ({
      ...s,
      [name]: name === "slaPadraoHoras" ? Number(value) : value,
    }) as any);
  };

  const limparTudo = () => {
    if (!confirm("Apagar todos os dados locais?")) return;
    Object.values(LS).forEach((k) => localStorage.removeItem(k));
    location.reload();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-3 bg-white grid gap-3">
        <input
          name="empresa"
          value={settings.empresa}
          onChange={onChange}
          placeholder="Nome da empresa"
          className="rounded-md border px-3 py-2 text-sm"
        />
        <input
          name="moeda"
          value={settings.moeda}
          onChange={onChange}
          placeholder="Moeda (ex.: R$)"
          className="rounded-md border px-3 py-2 text-sm"
        />
        <input
          name="slaPadraoHoras"
          type="number"
          min={1}
          value={settings.slaPadraoHoras}
          onChange={onChange}
          placeholder="SLA padrão (horas)"
          className="rounded-md border px-3 py-2 text-sm"
        />
        <div className="flex gap-2">
          <span className="text-xs text-gray-500">
            As alterações são salvas automaticamente.
          </span>
          <div className="flex-1" />
          <button
            onClick={limparTudo}
            className="rounded-md border px-3 py-2 text-xs bg-white"
          >
            Limpar dados
          </button>
        </div>
      </div>

      <Section title="Atalhos">
        <div className="text-xs text-gray-600 space-y-2">
          <div>• Marque um Lead como <b>Ganho</b> → cria (ou abre) uma Oportunidade vinculada.</div>
          <div>• Marque uma Oportunidade como <b>Ganha</b> → cria (ou abre) a Obra vinculada.</div>
        </div>
      </Section>
    </div>
  );
}

function Relatorios() {
  const obras = load<Obra[]>(LS.obras, []);
  const tickets = load<Ticket[]>(LS.tickets, []);
  const docs = load<Documento[]>(LS.docs, []);
  const engs = Array.from(new Set(obras.map((o) => o.engenheiro).filter(Boolean)));

  const [engFiltro, setEngFiltro] = useState<string>("Todos");
  const [obraFiltro, setObraFiltro] = useState<string>("Todas");

  const obrasFiltradasBase = obras.filter((o) =>
    engFiltro === "Todos" ? true : (o.engenheiro || "") === engFiltro
  );
  const obrasFiltradas =
    obraFiltro === "Todas" ? obrasFiltradasBase : obrasFiltradasBase.filter((o) => o.id === obraFiltro);

  const ticketsPorObra = (obraId: string) => tickets.filter((t) => t.obra === obraId);
  const docsPorObra = (obraId: string) => docs.filter((d) => d.obra === obraId);
  const diffDias = (a: Date, b: Date) => Math.floor((a.getTime() - b.getTime()) / 86400000);

  const calcProgresso = (o: Obra) => {
    const total = o.checklist.reduce((acc, g) => acc + g.itens.length, 0);
    const done = o.checklist.reduce((acc, g) => acc + g.itens.filter((i) => i.done).length, 0);
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    return { total, done, pct, pendentes: total - done };
    };
  const diarios7d = (o: Obra) =>
    o.diario.filter((d) => diffDias(new Date(), new Date(d.data)) <= 7).length;

  const agingHorasAberto = (obraId: string) => {
    const abertos = ticketsPorObra(obraId).filter((t) => t.status !== "Resolvido");
    if (abertos.length === 0) return 0;
    const now = Date.now();
    const soma = abertos.reduce((acc, t) => acc + (now - new Date(t.criadoEm).getTime()), 0);
    return Math.round(soma / abertos.length / 36e5); // horas
  };
  const slaEstourado = (obraId: string) =>
    ticketsPorObra(obraId).filter((t) => new Date(t.venceEm).getTime() - Date.now() < 0).length;

  // KPIs agregados
  const agregados = obrasFiltradas.reduce(
    (acc, o) => {
      const { total, done } = calcProgresso(o);
      acc.obras += 1;
      acc.itensTotal += total;
      acc.itensDone += done;
      if (new Date(o.prazo).getTime() < Date.now()) acc.atrasadas += 1;

      const tks = ticketsPorObra(o.id);
      acc.tkAbertos += tks.filter((t) => t.status === "Aberto").length;
      acc.tkAndamento += tks.filter((t) => t.status === "Em andamento").length;
      acc.tkResolv += tks.filter((t) => t.status === "Resolvido").length;
      acc.tkSLA += slaEstourado(o.id);

      acc.docs += docsPorObra(o.id).length;
      return acc;
    },
    {
      obras: 0,
      itensTotal: 0,
      itensDone: 0,
      atrasadas: 0,
      tkAbertos: 0,
      tkAndamento: 0,
      tkResolv: 0,
      tkSLA: 0,
      docs: 0,
    }
  );
  const progressoMedio =
    agregados.itensTotal === 0 ? 0 : Math.round((agregados.itensDone / agregados.itensTotal) * 100);

  return (
    <div className="space-y-4">
      {/* Filtros */}
      <div className="flex gap-2">
        <select
          value={engFiltro}
          onChange={(e) => {
            setEngFiltro(e.target.value);
            setObraFiltro("Todas");
          }}
          className="rounded-md border px-3 py-2 text-sm bg-white"
        >
          <option>Todos</option>
          {engs.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>

        <select
          value={obraFiltro}
          onChange={(e) => setObraFiltro(e.target.value)}
          className="rounded-md border px-3 py-2 text-sm bg-white"
        >
          <option value="Todas">Todas as obras</option>
          {obrasFiltradasBase.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </select>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3">
        <KPICard title="Obras" value={`${agregados.obras}`} change="" type="neutral" />
        <KPICard title="Progresso médio" value={`${progressoMedio}%`} change="" type="positive" />
        <KPICard title="Obras atrasadas" value={`${agregados.atrasadas}`} change="" type={agregados.atrasadas ? "negative" : "positive"} />
        <KPICard title="Tickets abertos" value={`${agregados.tkAbertos}`} change={`${agregados.tkAndamento} em andamento`} type="neutral" />
        <KPICard title="Tickets resolvidos" value={`${agregados.tkResolv}`} change="" type="positive" />
        <KPICard title="Tickets com SLA estourado" value={`${agregados.tkSLA}`} change="" type={agregados.tkSLA ? "negative" : "positive"} />
        <KPICard title="Documentos anexados" value={`${agregados.docs}`} change="" type="neutral" />
      </div>

      {/* Tabela por obra */}
      <div className="rounded-lg border bg-white p-3">
        <div className="font-semibold text-sm mb-2">Resumo por obra</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-gray-600">
              <tr className="border-b">
                <th className="text-left py-2 pr-3">Obra</th>
                <th className="text-left py-2 pr-3">Eng.</th>
                <th className="text-left py-2 pr-3">Progresso</th>
                <th className="text-left py-2 pr-3">Pendentes</th>
                <th className="text-left py-2 pr-3">Prazo</th>
                <th className="text-left py-2 pr-3">Dias p/ prazo</th>
                <th className="text-left py-2 pr-3">Tickets (A/And/R)</th>
                <th className="text-left py-2 pr-3">SLA estourado</th>
                <th className="text-left py-2 pr-3">Aging aberto (h)</th>
                <th className="text-left py-2 pr-3">Diário (7d)</th>
                <th className="text-left py-2 pr-3">Docs</th>
              </tr>
            </thead>
            <tbody>
              {obrasFiltradas.length === 0 ? (
                <tr>
                  <td className="py-3 text-center text-gray-500" colSpan={11}>
                    Nenhuma obra no filtro selecionado.
                  </td>
                </tr>
              ) : (
                obrasFiltradas.map((o) => {
                  const total = o.checklist.reduce((a,g)=>a+g.itens.length,0);
                  const done = o.checklist.reduce((a,g)=>a+g.itens.filter(i=>i.done).length,0);
                  const pct = total===0?0:Math.round((done/total)*100);
                  const pendentes = total-done;
                  const dias = diffDias(new Date(o.prazo), new Date());
                  const tks = ticketsPorObra(o.id);
                  const a = tks.filter((t) => t.status === "Aberto").length;
                  const and = tks.filter((t) => t.status === "Em andamento").length;
                  const r = tks.filter((t) => t.status === "Resolvido").length;
                  const sla = slaEstourado(o.id);
                  const aging = agingHorasAberto(o.id);
                  const d7 = diarios7d(o);
                  const dcount = docsPorObra(o.id).length;

                  return (
                    <tr key={o.id} className="border-b">
                      <td className="py-2 pr-3">{o.nome}</td>
                      <td className="py-2 pr-3">{o.engenheiro || "-"}</td>
                      <td className="py-2 pr-3">{pct}% ({done}/{total})</td>
                      <td className="py-2 pr-3">{pendentes}</td>
                      <td className="py-2 pr-3">{fmtDate(o.prazo)}</td>
                      <td className={`py-2 pr-3 ${dias < 0 ? "text-red-600" : ""}`}>{dias}</td>
                      <td className="py-2 pr-3">{a}/{and}/{r}</td>
                      <td className={`py-2 pr-3 ${sla ? "text-red-600" : ""}`}>{sla}</td>
                      <td className="py-2 pr-3">{aging}</td>
                      <td className="py-2 pr-3">{d7}</td>
                      <td className="py-2 pr-3">{dcount}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
/* ===================== Compras / Estoque / Financeiro ===================== */
type CompraStatus = "Solicitado" | "Cotando" | "Aprovado" | "Pedido" | "Recebido";
type Compra = {
  id: string;
  obra?: string;
  item: string;
  quantidade: number;
  fornecedor?: string;
  status: CompraStatus;
  criadoEm: string;
};

type EstoqueItem = {
  id: string;
  obra?: string; // se vazio, considere "Depósito"
  item: string;
  unidade: string;
  quantidade: number;
  criadoEm: string;
};

type LancStatus = "Aberto" | "Pago";
type LancTipo = "Pagar" | "Receber";
type Lancamento = {
  id: string;
  tipo: LancTipo;
  obra?: string;
  descricao: string;
  valor: number;
  vencimento: string; // yyyy-mm-dd
  status: LancStatus;
  criadoEm: string;
};

const LS_ADDONS = {
  compras: "crm-obras:compras",
  estoque: "crm-obras:estoque",
  fin: "crm-obras:fin",
};

/* ===================== APP ROOT ===================== */
/* ===================== APP ROOT ===================== */
function AppShell() {
  // ===== Theme (light/dark) com persistência
  const THEME_KEY = "crm-obras:ui-theme";
  const prefersDark = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;

  const getInitialTheme = (): "light" | "dark" => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
    return prefersDark ? "dark" : "light";
  };

  const [theme, setTheme] = useState<"light" | "dark">(getInitialTheme());

  useEffect(() => {
    localStorage.setItem(THEME_KEY, theme);
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
      document.body.classList.add("bg-gray-950");
      document.body.classList.remove("bg-gray-50");
    } else {
      root.classList.remove("dark");
      document.body.classList.remove("bg-gray-950");
      document.body.classList.add("bg-gray-50");
    }
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  return (
    <BrowserRouter>
      {/* ===== Estilos de impressão (Exportar PDF) ===== */}
      <style>{`
        @media print {
          @page { margin: 16mm; }
          html, body { background: #fff !important; }
          header, .print\\:hidden, .md\\:hidden, .fixed.bottom-0 { display: none !important; }
          main { padding: 0 !important; }
          .rounded-2xl, .rounded-xl, .rounded-lg, .rounded-md { border-radius: 8px !important; }
          .border { border-color: #e5e7eb !important; }
        }
      `}</style>

      <div className={`h-screen flex flex-col ${theme === "dark" ? "bg-gray-950 text-gray-100" : "bg-gray-50"}`}>
        <Header onToggleTheme={toggleTheme} isDark={theme === "dark"} />
        <main className={`flex-1 overflow-y-auto p-3 ${theme === "dark" ? "bg-gray-950" : ""}`}>
          <Routes>
            {/* Rotas já existentes */}
            <Route path="/" element={<Dashboard />} />
            <Route path="/leads" element={<Leads />} />
            <Route path="/oportunidades" element={<Oportunidades />} />
            <Route path="/obras" element={<Obras />} />
            <Route path="/documentos" element={<Documentos />} />
            <Route path="/tickets" element={<Tickets />} />
            <Route path="/relatorios" element={<Relatorios />} />
            <Route path="/configuracoes" element={<Configuracoes />} />

            {/* Novos módulos (add-ons) */}
            <Route path="/compras" element={<Compras />} />
            <Route path="/estoque" element={<Estoque />} />
            <Route path="/financeiro" element={<Financeiro />} />
          </Routes>
        </main>
        <BottomNav />
      </div>
    </BrowserRouter>
  );
}

export default AppShell;