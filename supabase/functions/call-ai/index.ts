import postgres from 'postgres';
import { cria, Erro } from './logica.js';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20 });
const trata = cria(sql, Deno.env.get('GEMINI_API_KEY'));
const ORIGENS = ['https://tbbv258.github.io', 'http://localhost:8091'];

Deno.serve(async (q: Request) => {
  const o = q.headers.get('origin') ?? '';
  const h: Record<string, string> = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'vary': 'origin' };
  if (ORIGENS.includes(o)) h['access-control-allow-origin'] = o;
  const sai = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: h });
  if (q.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...h, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' } });
  if (q.method !== 'POST' || (o && !ORIGENS.includes(o))) return sai({ erro: 'Pedido recusado.' }, 403);
  try {
    const t = await q.text();
    if (t.length > 120000) throw new Erro(413, 'Pedido demasiado grande.');
    let corpo; try { corpo = JSON.parse(t); } catch { throw new Erro(400, 'Pedido inválido.'); }
    const ip = (q.headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim();
    return sai(await trata(corpo, ip));
  } catch (e) {
    if (e instanceof Erro) return sai({ erro: e.message }, e.estado);
    console.error(e);
    return sai({ erro: 'O servidor teve um problema. Tente de novo.' }, 500);
  }
});
