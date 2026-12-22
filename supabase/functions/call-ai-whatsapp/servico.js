/* Entrada HTTP: avisos da Meta e pedidos da página da equipa. */
import { Erro } from './linha.js';
const ORIGENS = ['https://tbbv258.github.io', 'http://localhost:8091'];
export const servico = linha => async q => {
  const o = q.headers.get('origin') ?? '', h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'origin' };
  if (ORIGENS.includes(o)) h['access-control-allow-origin'] = o;
  const sai = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: h });
  if (q.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...h, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' } });
  try {
    if (q.method === 'GET') {
      const d = await linha.confirma(new URL(q.url).searchParams);
      return d === null ? sai({ erro: 'Pedido recusado.' }, 403) : new Response(d, { headers: { 'content-type': 'text/plain' } });
    }
    if (q.method !== 'POST' || (o && !ORIGENS.includes(o))) return sai({ erro: 'Pedido recusado.' }, 403);
    const b = new Uint8Array(await q.arrayBuffer());
    if (b.length > 500000) throw new Erro(413, 'Pedido demasiado grande.');
    const assinatura = q.headers.get('x-hub-signature-256');
    if (assinatura) { await linha.aviso(b, assinatura); return sai({ ok: true }); }
    let corpo; try { corpo = JSON.parse(new TextDecoder().decode(b)); } catch { throw new Erro(400, 'Pedido inválido.'); }
    return sai(await linha.trata(corpo));
  } catch (e) {
    if (e instanceof Erro) return sai({ erro: e.message }, e.estado);
    console.error(e);
    return sai({ erro: 'O servidor teve um problema. Tente de novo.' }, 500);
  }
};
