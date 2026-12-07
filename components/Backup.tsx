"use client";

import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Midia } from "@/lib/types";
import { salvarMidia } from "@/lib/midiasApi";

interface Props {
  midias: Midia[];
  onImportado: () => void;
}

export function Backup({ midias, onImportado }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [importando, setImportando] = useState(false);

  function exportar() {
    const json = JSON.stringify(midias, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const data = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `backup-controle-midia-${data}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importar(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    setImportando(true);
    try {
      const lista = JSON.parse(await arquivo.text());
      if (!Array.isArray(lista) || lista.some((m) => !m || !m.id || !m.nome)) {
        throw new Error("Arquivo inválido");
      }
      await Promise.all((lista as Midia[]).map((m) => salvarMidia(m)));
      onImportado();
    } catch {
      alert("Não foi possível importar. Confira se é um backup válido.");
    } finally {
      setImportando(false);
    }
  }

  return (
    <div className="flex gap-2">
      <button
        onClick={exportar}
        disabled={midias.length === 0}
        className="flex-1 bg-white/5 border border-white/10 text-zinc-300 rounded-xl py-2.5 text-sm font-medium flex items-center justify-center gap-2 hover:bg-white/10 disabled:opacity-40"
      >
        <Download size={16} />
        Exportar backup
      </button>
      <button
        onClick={() => inputRef.current?.click()}
        disabled={importando}
        className="flex-1 bg-white/5 border border-white/10 text-zinc-300 rounded-xl py-2.5 text-sm font-medium flex items-center justify-center gap-2 hover:bg-white/10 disabled:opacity-40"
      >
        <Upload size={16} />
        {importando ? "Importando..." : "Importar backup"}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        onChange={importar}
        className="hidden"
      />
    </div>
  );
}