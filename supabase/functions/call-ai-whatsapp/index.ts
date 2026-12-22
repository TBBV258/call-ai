import postgres from 'postgres';
import { cria } from './linha.js';
import { servico } from './servico.js';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20 });
const utilizador = async (t: string) => {
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(t)) return null;
  const r = await fetch(Deno.env.get('SUPABASE_URL') + '/auth/v1/user', { headers: { authorization: 'Bearer ' + t, apikey: Deno.env.get('SUPABASE_ANON_KEY')! }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) { await r.body?.cancel(); return null; }
  const u = await r.json();
  return u.id && u.email_confirmed_at ? { id: u.id } : null;
};
Deno.serve(servico(cria(sql, { token: Deno.env.get('WHATSAPP_TOKEN')?.trim(), segredo: Deno.env.get('WHATSAPP_APP_SECRET')?.trim() }, utilizador)));
