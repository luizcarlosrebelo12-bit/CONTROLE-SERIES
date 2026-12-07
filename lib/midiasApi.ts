import { Midia } from "./types";
import { supabase, supabaseConfigurado } from "./supabaseClient";

const TABLE = "midias";

// O banco é a ÚNICA fonte da verdade: nada é guardado no navegador.
// Se o banco falhar, as funções lançam erro e a tela avisa.

function exigirBanco() {
  if (!supabaseConfigurado || !supabase) {
    throw new Error(
      "Supabase não configurado. Cole a URL e a chave em lib/supabaseClient.ts."
    );
  }
  return supabase;
}

function paraLinha(m: Midia) {
  return {
    id: m.id,
    nome: m.nome,
    tipo: m.tipo,
    pessoa: m.pessoa,
    temporada: m.temporada,
    episodio: m.episodio,
    minutos: m.minutos,
    status: m.status,
    tmdb_id: m.tmdbId ?? null,
    ultima_temporada_vista: m.ultimaTemporadaVista ?? null,
    ultimo_episodio_visto: m.ultimoEpisodioVisto ?? null,
    novidade: m.novidade ?? null,
    tmdb_status: m.tmdbStatus ?? null,
  };
}

function daLinha(r: any): Midia {
  return {
    id: r.id,
    nome: r.nome,
    tipo: r.tipo,
    pessoa: r.pessoa,
    temporada: r.temporada,
    episodio: r.episodio,
    minutos: r.minutos,
    status: r.status ?? "assistindo",
    tmdbId: r.tmdb_id ?? undefined,
    ultimaTemporadaVista: r.ultima_temporada_vista ?? undefined,
    ultimoEpisodioVisto: r.ultimo_episodio_visto ?? undefined,
    novidade: r.novidade ?? null,
    tmdbStatus: r.tmdb_status ?? undefined,
    criadoEm: r.criado_em ?? undefined,
  };
}

export async function buscarMidias(): Promise<Midia[]> {
  const db = exigirBanco();
  const { data, error } = await db
    .from(TABLE)
    .select("*")
    .order("criado_em", { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map(daLinha);
}

export async function salvarMidia(m: Midia): Promise<void> {
  const db = exigirBanco();
  const { error } = await db.from(TABLE).upsert(paraLinha(m));
  if (error) throw new Error(error.message);
}

export async function excluirMidia(id: string): Promise<void> {
  const db = exigirBanco();
  const { error } = await db.from(TABLE).delete().eq("id", id);
  if (error) throw new Error(error.message);
}