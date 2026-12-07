import { createClient } from "@supabase/supabase-js";

// 👇👇👇 COLE AQUI OS DADOS DO SEU PROJETO NOVO NO SUPABASE 👇👇👇
// Supabase > Project Settings > API
const SUPABASE_URL = "https://nhueefvklirvrwjouqjr.supabase.co/rest/v1/"; // ex: https://abcdxyz.supabase.co
const SUPABASE_ANON_KEY = "sb_publishable_xQRo-GDXhW2bqaNXM4p8dA_sJje5atX"; // a "anon / public", NUNCA a service_role
// 👆👆👆 É o único lugar onde você precisa mexer 👆👆👆

export const supabaseConfigurado = SUPABASE_URL.startsWith("https://");

export const supabase = supabaseConfigurado
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;