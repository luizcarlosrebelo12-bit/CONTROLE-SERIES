import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabaseClient";

// Evita que a Vercel guarde o resultado em cache: cada chamada vai de verdade ao banco
export const dynamic = "force-dynamic";

// Chamada automaticamente 1x por dia pelo Cron da Vercel (veja vercel.json)
// para o Supabase gratuito não pausar o projeto por inatividade.
export async function GET() {
  if (!supabase) {
    return NextResponse.json(
      { ok: false, erro: "Supabase não configurado" },
      { status: 500 }
    );
  }
  const { error } = await supabase.from("midias").select("id").limit(1);
  if (error) {
    return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, em: new Date().toISOString() });
}