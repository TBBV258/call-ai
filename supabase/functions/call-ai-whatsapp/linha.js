/* Linha do WhatsApp. A Meta avisa aqui que há uma chamada; a página da equipa vem buscá-la,
   atende por WebRTC no navegador e devolve a resposta, que segue para a Meta.
   O som nunca passa por este servidor. */
export class Erro extends Error { constructor(estado, texto) { super(texto); this.estado = estado; } }
const enc = new TextEncoder(), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function hmac(segredo, dados) {
  const k = await crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, dados));
}
const igual = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const TOCA = 40; // segundos em que ainda vale a pena atender; a Meta desiste entre 30 e 60

export function cria(sql, { token, segredo, graph = 'https://graph.facebook.com/v23.0' }, utilizador) {
  /* palavra que a Meta pede para confirmar o endereço; sai do segredo para não haver mais uma a guardar */
  const verificacao = async () => (await hmac(segredo, enc.encode('call-ai-verificacao'))).slice(0, 24);

  async function meta(caminho, corpo) {
    let r;
    try { r = await fetch(`${graph}/${caminho}`, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(corpo ?? {}), signal: AbortSignal.timeout(10000) }); }
    catch { throw new Erro(502, 'A Meta não respondeu. Tente de novo.'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = d.error ?? {}; console.error('meta', caminho.split('/')[1], r.status, e.code, e.message, JSON.stringify(e.error_data ?? ''));
      if (e.code === 190) throw new Erro(502, 'O token da Meta expirou ou está errado. Gere outro e guarde-o no Supabase.');
      throw new Erro(502, `A Meta recusou (${e.code ?? r.status}): ${String(e.error_data?.details ?? e.message ?? 'sem explicação').slice(0, 300)}`);
    }
    return d;
  }

  /* confirmação do endereço, feita uma vez pela Meta */
  async function confirma(q) {
    if (!segredo || q.get('hub.mode') !== 'subscribe' || !igual(q.get('hub.verify_token') ?? '', await verificacao())) return null;
    return q.get('hub.challenge') ?? '';
  }

  /* avisos da Meta; só contam se vierem assinados com o segredo da aplicação */
  async function aviso(bytes, assinatura) {
    if (!segredo || !igual(assinatura ?? '', 'sha256=' + await hmac(segredo, bytes))) throw new Erro(401, 'Assinatura inválida.');
    let corpo; try { corpo = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Erro(400, 'Pedido inválido.'); }
    const [linha] = await sql`select numero_id from call_ai.wa_linha`;
    for (const en of corpo.entry ?? []) for (const ch of en.changes ?? []) {
      const v = ch.value ?? {};
      if (ch.field !== 'calls' || v.metadata?.phone_number_id !== linha?.numero_id) continue;
      for (const c of v.calls ?? []) {
        if (!c.id) continue;
        if (c.event === 'connect' && c.session?.sdp_type === 'offer') {
          await sql`delete from call_ai.wa_chamadas where criada < now() - interval '1 day'`;
          await sql`insert into call_ai.wa_chamadas (id, de, nome, sdp) values (${c.id}, ${String(c.from ?? '').slice(0, 40)}, ${String(v.contacts?.[0]?.profile?.name ?? '').slice(0, 80)}, ${c.session.sdp}) on conflict (id) do nothing`;
        } else if (c.event === 'terminate') {
          // se o fim chegar antes do início, a linha fica já como terminada
          await sql`insert into call_ai.wa_chamadas (id, estado) values (${c.id}, 'terminada') on conflict (id) do update set estado = 'terminada', sdp = ''`;
        }
      }
      for (const e of v.errors ?? []) console.error('aviso da meta', e.code, e.title, e.message);
    }
  }

  async function autoriza(sessao) {
    const u = await utilizador(String(sessao ?? ''));
    if (!u) throw new Erro(401, 'A sessão expirou. Entre de novo.');
    const [a] = await sql`select 1 from call_ai.admins where user_id = ${u.id}`;
    if (!a) throw new Erro(403, 'Esta conta não tem acesso à linha.');
  }
  const linhaAtual = async () => { const [l] = await sql`select numero_id, conta_id from call_ai.wa_linha`; if (!l) throw new Erro(409, 'Falta configurar a linha.'); return l; };
  async function chamada(id) {
    const [c] = await sql`select * from call_ai.wa_chamadas where id = ${String(id ?? '')}`;
    if (!c) throw new Erro(404, 'Esta chamada não existe.');
    return c;
  }
  const acao = async (id, action, sdp) => meta(`${(await linhaAtual()).numero_id}/calls`, { messaging_product: 'whatsapp', call_id: id, action, ...(sdp && { session: { sdp_type: 'answer', sdp } }) });

  const acoes = {
    async estado() {
      const [l] = await sql`select numero_id, conta_id from call_ai.wa_linha`;
      return { token: !!token, segredo: !!segredo, linha: l ?? null, verificacao: segredo ? await verificacao() : null };
    },
    /* guarda os dois identificadores, liga os avisos à aplicação e ativa as chamadas no número */
    async ativar({ numero, conta }) {
      if (!token || !segredo) throw new Erro(409, 'Falta guardar os segredos no Supabase.');
      if (![numero, conta].every(x => /^\d{5,25}$/.test(x ?? ''))) throw new Erro(400, 'Os dois identificadores só têm algarismos.');
      await meta(`${conta}/subscribed_apps`);
      await meta(`${numero}/settings`, { calling: { status: 'ENABLED', call_icon_visibility: 'DEFAULT' } });
      await sql`insert into call_ai.wa_linha (numero_id, conta_id) values (${numero}, ${conta}) on conflict (unica) do update set numero_id = excluded.numero_id, conta_id = excluded.conta_id`;
      return { ok: true };
    },
    /* entrega cada chamada a uma só página */
    async espera() {
      const [c] = await sql`update call_ai.wa_chamadas set estado = 'apanhada' where id = (
        select id from call_ai.wa_chamadas where estado = 'toca' and criada > now() - make_interval(secs => ${TOCA}) order by criada limit 1 for update skip locked)
        and estado = 'toca' returning id, de, nome, sdp`;
      return { chamada: c ?? null };
    },
    async preparar({ id, sdp }) { await viva(id); await acao(id, 'pre_accept', resposta(sdp)); return { ok: true }; },
    async atender({ id, sdp }) {
      await viva(id); await acao(id, 'accept', resposta(sdp));
      await sql`update call_ai.wa_chamadas set estado = 'atendida', sdp = '' where id = ${id} and estado = 'apanhada'`;
      return { ok: true };
    },
    async situacao({ id }) { return { terminada: (await chamada(id)).estado === 'terminada' }; },
    async desligar({ id }) {
      const c = await chamada(id);
      if (c.estado === 'terminada') return { ok: true };
      await acao(id, c.estado === 'atendida' ? 'terminate' : 'reject');
      await sql`update call_ai.wa_chamadas set estado = 'terminada', sdp = '' where id = ${id}`;
      return { ok: true };
    },
  };
  const viva = async id => { if ((await chamada(id)).estado !== 'apanhada') throw new Erro(409, 'O cliente já desligou.'); };
  const resposta = s => { if (typeof s !== 'string' || !s.startsWith('v=0') || s.length > 20000) throw new Erro(400, 'Resposta de som inválida.'); return s; };

  const trata = async corpo => {
    const f = Object.hasOwn(acoes, corpo?.acao ?? '') && acoes[corpo.acao];
    if (!f) throw new Erro(400, 'Pedido inválido.');
    await autoriza(corpo.sessao);
    return await f(corpo);
  };
  return { confirma, aviso, trata };
}
