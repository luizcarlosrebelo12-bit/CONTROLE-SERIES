"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Midia, StatusSerie, STATUS_LABELS } from "@/lib/types";
import { buscarMidias, salvarMidia, excluirMidia } from "@/lib/midiasApi";
import { supabase, supabaseConfigurado } from "@/lib/supabaseClient";
import { SeriesCard } from "@/components/SeriesCard";
import { MediaForm } from "@/components/MediaForm";
import { Backup } from "@/components/Backup";
import { buscarSerie, buscarDetalhesSerie, calcularNovidade } from "@/lib/tmdb";
import {
  Clapperboard,
  RefreshCw,
  List,
  Cloud,
  CloudOff,
  CheckCheck,
  Eye,
  ChevronDown,
  AlertTriangle,
  Info,
} from "lucide-react";

// Marca que a limpeza dos dados antigos (salvos em cada navegador) já foi feita
const LIMPEZA_KEY = "controle-series:limpeza-v2";

// Ordem em que os grupos de status aparecem na lista e no contador
const ORDEM_STATUS: StatusSerie[] = [
  "assistindo",
  "aguardando_temporada",
  "pausado",
  "finalizado",
];

// Apaga, uma única vez por aparelho, o que ficou salvo no navegador.
// Daqui pra frente o banco é a única fonte da verdade.
function limparDadosAntigos() {
  try {
    if (window.localStorage.getItem(LIMPEZA_KEY)) return;
    Object.keys(window.localStorage)
      .filter((k) => k.startsWith("controle-series"))
      .forEach((k) => window.localStorage.removeItem(k));
    window.localStorage.setItem(LIMPEZA_KEY, "1");
  } catch {
    // navegador sem acesso ao localStorage: nada a limpar
  }
}

export default function Page() {
  const [midias, setMidias] = useState<Midia[]>([]);
  const [checando, setChecando] = useState(false);
  const [confirmandoTodas, setConfirmandoTodas] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  // Mensagem do resultado da checagem de novidades (some sozinha em 6s)
  const [aviso, setAviso] = useState<{ tipo: "ok" | "info" | "erro"; texto: string } | null>(null);
  const [editando, setEditando] = useState<Midia | null>(null);
  // Controla quais seções de status estão abertas. Começa só com
  // "assistindo" aberta; as outras vêm fechadas.
  const [gruposAbertos, setGruposAbertos] = useState<Record<string, boolean>>({
    assistindo: true,
  });

  function toggleGrupo(status: string) {
    setGruposAbertos((prev) => ({ ...prev, [status]: !prev[status] }));
  }

  // Busca a lista no banco. Usada ao abrir, ao voltar pra aba e no tempo real.
  const recarregar = useCallback(async () => {
    try {
      const dados = await buscarMidias();
      setMidias(dados);
      setErro(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setErro(
        msg.startsWith("Supabase não configurado")
          ? msg
          : "Não foi possível carregar do banco. Verifique a conexão."
      );
    }
  }, []);

  // Roda uma gravação no banco. Se falhar, recarrega o que está salvo de verdade
  // e avisa, em vez de mostrar uma mudança que não foi salva.
  async function executar(fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch {
      await recarregar();
      setErro("Não foi possível salvar essa alteração. Tente de novo.");
    }
  }

  useEffect(() => {
    limparDadosAntigos();
    recarregar().finally(() => setCarregando(false));

    // Ao voltar pra aba/janela (ex.: abriu o notebook), puxa a lista atualizada
    const aoVoltar = () => {
      if (document.visibilityState === "visible") recarregar();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);

    // Tempo real: se o outro aparelho mudar algo, atualiza aqui sozinho
    let canal: any = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (supabase) {
      canal = supabase
        .channel("midias-sync")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "midias" },
          () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => recarregar(), 400);
          }
        )
        .subscribe();
    }

    return () => {
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", aoVoltar);
      if (timer) clearTimeout(timer);
      if (canal && supabase) supabase.removeChannel(canal);
    };
  }, [recarregar]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  const stats = useMemo(() => {
    const series = midias.filter((m) => m.tipo === "serie").length;
    const filmes = midias.filter((m) => m.tipo === "filme").length;
    return { series, filmes };
  }, [midias]);

  // Agrupa as mídias por status, na ordem definida em ORDEM_STATUS,
  // e descarta grupos vazios (não mostra título de status sem itens)
  const gruposPorStatus = useMemo(() => {
    return ORDEM_STATUS.map((status) => ({
      status,
      label: STATUS_LABELS[status],
      itens: midias.filter((m) => m.status === status),
    })).filter((g) => g.itens.length > 0);
  }, [midias]);

  const assistindoAgora = useMemo(
    () => midias.filter((m) => m.status === "assistindo").length,
    [midias]
  );

  // Itens com novidade pendente (novo episódio/temporada)
  const novidadesPendentes = useMemo(
    () => midias.filter((m) => m.novidade),
    [midias]
  );

  async function handleAdd(nova: Midia) {
    setMidias((prev) => [nova, ...prev]);
    await executar(() => salvarMidia(nova));
  }

  async function handleDelete(id: string) {
    setMidias((prev) => prev.filter((m) => m.id !== id));
    await executar(() => excluirMidia(id));
  }

  async function handleUpdate(atualizada: Midia) {
    const comSync = {
      ...atualizada,
      ultimaTemporadaVista: atualizada.temporada,
      ultimoEpisodioVisto: atualizada.episodio,
    };
    setMidias((prev) => prev.map((m) => (m.id === comSync.id ? comSync : m)));
    setEditando(null);
    await executar(() => salvarMidia(comSync));
  }

  async function handleUpdateStatus(id: string, status: StatusSerie) {
    const alvo = midias.find((m) => m.id === id);
    if (!alvo) return;
    const atualizada = { ...alvo, status };
    setMidias((prev) => prev.map((m) => (m.id === id ? atualizada : m)));
    await executar(() => salvarMidia(atualizada));
  }

  async function handleMarcarVisto(id: string) {
    const alvo = midias.find((m) => m.id === id);
    if (!alvo) return;
    const atualizada = {
      ...alvo,
      temporada: alvo.ultimaTemporadaVista ?? alvo.temporada,
      episodio: alvo.ultimoEpisodioVisto ?? alvo.episodio,
      novidade: null,
    };
    setMidias((prev) => prev.map((m) => (m.id === id ? atualizada : m)));
    await executar(() => salvarMidia(atualizada));
  }

  // Confirma TODAS as novidades pendentes de uma vez só
  async function handleConfirmarTodasNovidades() {
    if (novidadesPendentes.length === 0) return;
    setConfirmandoTodas(true);
    try {
      const atualizadas = novidadesPendentes.map((m) => ({
        ...m,
        temporada: m.ultimaTemporadaVista ?? m.temporada,
        episodio: m.ultimoEpisodioVisto ?? m.episodio,
        novidade: null,
      }));

      setMidias((prev) =>
        prev.map((m) => atualizadas.find((a) => a.id === m.id) || m)
      );

      await executar(() =>
        Promise.all(atualizadas.map((m) => salvarMidia(m)))
      );
    } finally {
      setConfirmandoTodas(false);
    }
  }

  async function checarNovidades() {
    setChecando(true);
    setAviso(null);
    try {
      const series = midias.filter((m) => m.tipo === "serie");
      if (series.length === 0) {
        setAviso({ tipo: "info", texto: "Não há séries na lista para checar." });
        return;
      }

      let falhas = 0;
      let movidas = 0;

      const atualizadas = await Promise.all(
        series.map(async (m) => {
          try {
            let tmdbId = m.tmdbId;
            if (!tmdbId) {
              const resultados = await buscarSerie(m.nome);
              if (resultados.length === 0) return m;
              tmdbId = resultados[0].id;
            }
            const detalhes = await buscarDetalhesSerie(tmdbId);
            const { novidade, tmdbStatus } = calcularNovidade(m, detalhes);

            // Estava aguardando nova temporada e ela saiu: sobe direto pra "Assistindo"
            const sobeParaAssistindo =
              m.status === "aguardando_temporada" && novidade === "nova_temporada";
            if (sobeParaAssistindo) movidas++;

            return {
              ...m,
              tmdbId,
              novidade,
              tmdbStatus,
              status: sobeParaAssistindo ? ("assistindo" as StatusSerie) : m.status,
            };
          } catch {
            falhas++;
            return m;
          }
        })
      );

      setMidias((prev) =>
        prev.map((m) => atualizadas.find((a) => a.id === m.id) || m)
      );
      await executar(() =>
        Promise.all(atualizadas.map((m) => salvarMidia(m)))
      );

      // Mensagem de resultado
      if (falhas === series.length) {
        setAviso({
          tipo: "erro",
          texto:
            "Não foi possível acessar o TMDB. Sua internet ou a rede (ex.: rede de empresa) pode estar bloqueando.",
        });
        return;
      }

      const comNovidade = atualizadas.filter((m) => m.novidade).length;
      const sufixoFalhas =
        falhas > 0 ? ` (${falhas} não puderam ser checadas)` : "";

      if (comNovidade > 0 || movidas > 0) {
        const partes: string[] = [];
        if (comNovidade > 0) {
          partes.push(
            comNovidade === 1
              ? "1 série com novidade"
              : `${comNovidade} séries com novidades`
          );
        }
        if (movidas > 0) {
          partes.push(
            movidas === 1
              ? "1 voltou para Assistindo"
              : `${movidas} voltaram para Assistindo`
          );
        }
        setAviso({ tipo: "ok", texto: partes.join(" · ") + sufixoFalhas });
      } else {
        setAviso({
          tipo: "info",
          texto: "Não há atualizações ainda." + sufixoFalhas,
        });
      }
    } finally {
      setChecando(false);
    }
  }

  return (
    <main className="min-h-screen bg-base-bg pb-16">
      <div className="max-w-2xl mx-auto px-4 pt-12 flex flex-col items-center text-center">
        {/* Avatar com aura de brilho */}
        <div className="relative mb-5 flex items-center justify-center">
          <div
            aria-hidden
            className="absolute -inset-x-24 -inset-y-6 rounded-full bg-gradient-to-r from-accent-luiz/40 via-purple-500/20 to-accent-kaly/40 blur-3xl opacity-70"
          />
          <div className="relative w-40 h-40 rounded-full p-[3px] bg-gradient-to-br from-accent-luiz via-purple-400 to-accent-kaly shadow-2xl shadow-accent-luiz/20">
            <div className="relative w-full h-full rounded-full overflow-hidden bg-gradient-to-br from-accent-luiz/30 to-accent-kaly/30 flex items-center justify-center">
              <Clapperboard size={44} className="text-white/80" />
              <img
                src="/perfil.jpg"
                alt="Luiz e Kaly"
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
            </div>
          </div>
        </div>

        <h2 className="text-lg font-semibold tracking-tight">
          <span className="text-accent-luiz">Luiz</span>{" "}
          <span className="text-zinc-500">&</span>{" "}
          <span className="text-accent-kaly">Kaly</span>
        </h2>

        <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-accent-luiz/30 bg-accent-luiz/10 px-4 py-2 text-sm font-medium text-accent-luiz">
          <Clapperboard size={16} />
          Nossa biblioteca
        </div>

        <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight mt-4 text-balance">
          Controle de Mídia
        </h1>
        <p className="text-zinc-400 mt-2 text-pretty">
          Séries e filmes que assistimos juntos
        </p>

        <div className="grid grid-cols-3 gap-3 w-full mt-8">
          <div className="bg-base-card border border-base-border rounded-2xl py-5 transition-colors hover:border-accent-luiz/40">
            <div className="text-3xl font-extrabold text-accent-luiz">
              {stats.series}
            </div>
            <div className="text-xs text-zinc-400 mt-1">Séries</div>
          </div>
          <div className="bg-base-card border border-base-border rounded-2xl py-5 transition-colors hover:border-accent-kaly/40">
            <div className="text-3xl font-extrabold text-accent-kaly">
              {stats.filmes}
            </div>
            <div className="text-xs text-zinc-400 mt-1">Filmes</div>
          </div>
          <div className="bg-base-card border border-base-border rounded-2xl py-5 transition-colors hover:border-white/20">
            <div className="text-3xl font-extrabold flex items-center justify-center gap-1">
              <Eye size={22} className="text-green-400" />
              {assistindoAgora}
            </div>
            <div className="text-xs text-zinc-400 mt-1">Assistindo</div>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 mt-8 flex flex-col gap-4">
        {/* Aviso quando o banco não conecta ou algo não foi salvo */}
        {erro && (
          <div className="bg-red-500/10 border border-red-500/40 text-red-300 rounded-xl px-4 py-3 text-sm flex items-start gap-2">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <span className="flex-1 text-left">{erro}</span>
            <button
              onClick={() => recarregar()}
              className="underline font-medium shrink-0"
            >
              Tentar de novo
            </button>
          </div>
        )}

        <button
          onClick={checarNovidades}
          disabled={checando}
          className="bg-accent-luiz/15 border border-accent-luiz/40 text-accent-luiz rounded-xl py-3 font-semibold flex items-center justify-center gap-2 hover:bg-accent-luiz/25 disabled:opacity-50"
        >
          <RefreshCw size={18} className={checando ? "animate-spin" : ""} />
          {checando ? "Checando novidades..." : "Checar novos episódios/temporadas"}
        </button>

        {aviso && (
          <div
            className={`rounded-xl px-4 py-3 text-sm flex items-start gap-2 border ${
              aviso.tipo === "ok"
                ? "bg-green-500/10 border-green-500/40 text-green-300"
                : aviso.tipo === "erro"
                ? "bg-red-500/10 border-red-500/40 text-red-300"
                : "bg-white/5 border-white/10 text-zinc-300"
            }`}
          >
            {aviso.tipo === "ok" ? (
              <CheckCheck size={18} className="mt-0.5 shrink-0" />
            ) : aviso.tipo === "erro" ? (
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            ) : (
              <Info size={18} className="mt-0.5 shrink-0" />
            )}
            <span className="text-left">{aviso.texto}</span>
          </div>
        )}

        {/* Aparece só quando existe pelo menos 1 novidade pendente */}
        {novidadesPendentes.length > 0 && (
          <button
            onClick={handleConfirmarTodasNovidades}
            disabled={confirmandoTodas}
            className="bg-green-500/15 border border-green-500/40 text-green-400 rounded-xl py-3 font-semibold flex items-center justify-center gap-2 hover:bg-green-500/25 disabled:opacity-50"
          >
            <CheckCheck size={18} />
            {confirmandoTodas
              ? "Confirmando..."
              : `Confirmar todos (${novidadesPendentes.length})`}
          </button>
        )}

        <MediaForm
          modoEdicao={editando}
          onAdd={handleAdd}
          onUpdate={handleUpdate}
          onCancelEdit={() => setEditando(null)}
        />

        <div className="bg-base-card border border-base-border rounded-2xl p-4">
          <div className="flex items-center justify-between mb-4">
            <span className="font-semibold flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-accent-luiz/15 text-accent-luiz flex items-center justify-center">
                <List size={18} />
              </span>
              Minha Lista
            </span>
            <span className="text-xs bg-white/5 px-3 py-1 rounded-full text-zinc-400 border border-white/10">
              {midias.length} itens
            </span>
          </div>

          {carregando ? (
            <p className="text-zinc-500 text-sm text-center py-8">
              Carregando...
            </p>
          ) : midias.length === 0 ? (
            <p className="text-zinc-500 text-sm text-center py-8">
              Nenhuma série ou filme adicionado ainda.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {gruposPorStatus.map((grupo) => {
                const aberto = !!gruposAbertos[grupo.status];
                return (
                  <div key={grupo.status} className="flex flex-col">
                    <button
                      onClick={() => toggleGrupo(grupo.status)}
                      className="flex items-center gap-2 px-1 py-2 w-full text-left hover:opacity-80"
                    >
                      <ChevronDown
                        size={16}
                        className={`text-zinc-500 transition-transform ${
                          aberto ? "rotate-0" : "-rotate-90"
                        }`}
                      />
                      <span className="text-sm font-semibold text-zinc-300">
                        {grupo.label}
                      </span>
                      <span className="text-xs bg-white/5 px-2 py-0.5 rounded-full text-zinc-500 border border-white/10">
                        {grupo.itens.length}
                      </span>
                    </button>
                    {aberto && (
                      <div className="flex flex-col gap-3 mt-1">
                        {grupo.itens.map((m) => (
                          <SeriesCard
                            key={m.id}
                            midia={m}
                            onDelete={handleDelete}
                            onUpdateStatus={handleUpdateStatus}
                            onMarcarVisto={handleMarcarVisto}
                            onEdit={setEditando}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <Backup midias={midias} onImportado={recarregar} />

        <p className="text-center text-xs text-zinc-600 mt-2 flex items-center justify-center gap-1">
          {supabaseConfigurado && !erro ? (
            <>
              <Cloud size={14} /> Sincronizado na nuvem
            </>
          ) : (
            <>
              <CloudOff size={14} /> Sem conexão com o banco
            </>
          )}
        </p>
      </div>
    </main>
  );
}