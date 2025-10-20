import { useState } from "react";
import CRMintegrado from "./CRMintegrado"; // ajuste o caminho/nome se necessário

export default function App() {
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      {/* HEADER */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto max-w-7xl flex items-center gap-3 px-4 py-3">
          {/* Mobile: botão do menu */}
          <button
            onClick={() => setOpen(true)}
            className="lg:hidden rounded-lg border border-slate-200 px-3 py-2 text-sm"
            aria-label="Abrir menu"
          >
            ☰
          </button>
          <div className="font-semibold text-slate-800">CRM de Obras</div>
          <div className="ml-auto text-sm text-slate-500">Bem-vindo</div>
        </div>
      </header>

      {/* SIDEBAR – fixa no desktop; drawer no mobile */}
      {/* Overlay (mobile) */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        className={[
          "fixed inset-y-0 left-0 z-50 w-64 bg-blue-600 text-white",
          "transform transition-transform duration-200",
          open ? "translate-x-0" : "-translate-x-full",
          "lg:translate-x-0", // desktop sempre visível
        ].join(" ")}
        role="dialog"
        aria-modal="true"
      >
        {/* WRAPPER COM SCROLL (ESSENCIAL) */}
        <div
          className="
            h-[100dvh] max-h-[100dvh]
            overflow-y-auto overscroll-contain
            [-webkit-overflow-scrolling:touch]
            pb-[calc(16px+env(safe-area-inset-bottom))]
          "
        >
          {/* Cabeçalho da sidebar */}
          <div className="flex items-center justify-between p-3">
            <div className="font-semibold">Menu</div>
            <button
              onClick={() => setOpen(false)}
              className="grid h-8 w-8 place-items-center rounded-md bg-white/10 lg:hidden"
              aria-label="Fechar menu"
            >
              ✕
            </button>
          </div>

          {/* LISTA – grupo de cima */}
          <nav className="flex min-h-full flex-col">
            <div className="flex flex-col gap-1 p-3">
              {[
                "Painel",
                "Leads",
                "Oportunidades",
                "Obras",
                "Documentos",
                "Compras",
                "Estoque",
                "Financeiro",
              ].map((item) => (
                <a
                  key={item}
                  href="#"
                  className="rounded-md px-3 py-2 text-sm hover:bg-white/10"
                  onClick={() => setOpen(false)}
                >
                  {item}
                </a>
              ))}
            </div>

            {/* LISTA – grupo de baixo (sempre visível ao rolar) */}
            <div className="mt-auto flex flex-col gap-1 p-3 border-t border-white/10">
              {["Relatórios", "Configurações"].map((item) => (
                <a
                  key={item}
                  href="#"
                  className="rounded-md px-3 py-2 text-sm hover:bg-white/10"
                  onClick={() => setOpen(false)}
                >
                  {item}
                </a>
              ))}
            </div>
          </nav>
        </div>
      </aside>

      {/* CONTEÚDO */}
      <main className="mx-auto max-w-7xl px-4 py-6 lg:pl-64">
        <CRMintegrado />
      </main>
    </div>
  );
}
