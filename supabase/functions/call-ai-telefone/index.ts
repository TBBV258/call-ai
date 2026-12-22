import postgres from 'postgres';
import { cria } from './telefone.js';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20 });
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };
Deno.serve(cria(sql, (Deno.env.get('GEMINI_API_KEY') ?? Deno.env.get('Gemini API Key'))?.trim(), {
  base: Deno.env.get('SUPABASE_URL') + '/functions/v1/call-ai-telefone', depois: (p: Promise<unknown>) => EdgeRuntime.waitUntil(p),
}));
