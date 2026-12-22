/* Regras das chamadas online. `sql` é o cliente postgres.js. */
import Motor from './motor.js';
import { criaContas } from './contas.js';
import { criaEmpresas } from './empresas.js';
import { criaVoz } from './voz.js';

export class Erro extends Error { constructor(estado, texto) { super(texto); this.estado = estado; } }
const NOVO = '+258 86 555 0199';
const LIMITE = { origemHora: 30, diaTotal: 500, turnos: 80, texto: 500, diasGuardados: 30 };
/* O servidor corre em UTC; Moçambique é sempre UTC+2. */
const agora = () => new Date(Date.now() + 2 * 36e5);
const codigo = () => String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000);
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');

function vista(db) {
  return {
    pedidos: db.pedidos.map(p => ({ a: p.nome, b: Motor.mt(Motor.total(p.itens)), c: Motor.lista(p.itens), d: `${p.id}, ${p.estado}`, novo: p.novo })),
    visitas: db.visitas.map(v => ({ a: v.nome, b: Motor.hh(v.hora), c: Motor.SERV[v.serv][0], d: Motor.fdia(new Date(v.dia)), novo: v.novo })),
    retornos: db.retornos.map(r => ({ a: r.nome, b: r.tel, c: r.motivo, d: /URGENTE/.test(r.motivo) ? 'já' : 'próximo dia útil', novo: r.novo })),
    clientes: db.clientes.map(k => { const s = k.faturas.reduce((a, f) => a + f.v, 0); return { a: k.nome, b: s ? Motor.mt(s) : 'Em dia', c: k.tel, d: k.id, tel: k.tel }; }),
    novo: NOVO,
  };
}
const guardaS = S => ({ ...S, assuntos: [...S.assuntos] });
function retoma(e) {
  const c = Motor.call({ db: e.db, tel: e.tel, equipa: e.equipa, now: agora, code: codigo });
  Object.assign(c.S, e.S, { assuntos: new Set(e.S.assuntos) });
  return c;
}
const saida = (id, r, c, e) => ({
  id, diz: r.say, fala: Motor.falado(r.say), sms: r.events.filter(x => x.sms).map(x => x.sms), fim: r.end,
  sugestoes: r.end ? [] : c.sugestoes(), dados: vista(e.db), ...(r.end && { resumo: c.resumo() }),
});

export function cria(sql, chave, utilizador = async () => null) {
  let sal = null;
  const origemDe = async ip => { sal ??= (await sql`select sal from call_ai.acesso`)[0]?.sal ?? ''; return (await sha(sal + ip)).slice(0, 32); };

  async function iniciar({ tel, equipa }, ip) {
    const origem = await origemDe(ip);
    const [n] = await sql`select count(*) filter (where origem = ${origem} and inicio > now() - interval '1 hour')::int as hora, count(*)::int as dia
      from call_ai.chamadas where inicio > now() - interval '1 day'`;
    if (n.hora >= LIMITE.origemHora || n.dia >= LIMITE.diaTotal) throw new Erro(429, 'Já houve muitas chamadas. Tente mais tarde.');
    await sql`delete from call_ai.chamadas where inicio < now() - make_interval(days => ${LIMITE.diasGuardados})`;
    const db = Motor.seed(agora()), num = db.clientes.some(c => c.tel === tel) ? tel : NOVO;
    const e = { db, tel: num, equipa: equipa !== false }, c = Motor.call({ ...e, now: agora, code: codigo }), r = c.atende();
    e.S = guardaS(c.S);
    const linhas = [{ quem: 'Agente', texto: r.say, t: 0 }];
    const [x] = await sql`insert into call_ai.chamadas (tel, origem, estado, linhas, resumo)
      values (${num}, ${origem}, ${sql.json(e)}, ${sql.json(linhas)}, ${sql.json(c.resumo())}) returning id`;
    return saida(x.id, r, c, e);
  }

  /* um turno de cada vez por chamada: a linha fica bloqueada até ao fim */
  const turno = (id, faz) => {
    if (!UUID.test(id ?? '')) throw new Erro(400, 'Chamada inválida.');
    return sql.begin(async tx => {
      const [l] = await tx`select *, extract(epoch from now() - inicio)::float8 as seg from call_ai.chamadas where id = ${id} for update`;
      if (!l) throw new Erro(404, 'Esta chamada não existe.');
      if (l.fim) throw new Erro(409, 'Esta chamada já terminou.');
      if (l.turnos >= LIMITE.turnos) throw new Erro(429, 'Esta chamada ficou demasiado longa.');
      const e = l.estado, antes = [e.db.pedidos.length, e.db.visitas.length, e.db.retornos.length], c = retoma(e);
      const { r, disse } = faz(c);
      const t = Math.round(l.seg * 10) / 10, linhas = l.linhas;
      if (disse) linhas.push({ quem: 'Cliente', texto: disse, t });
      if (r) linhas.push({ quem: 'Agente', texto: r.say, t });
      const novos = [['pedido', 'pedidos', 0], ['visita', 'visitas', 1], ['retorno', 'retornos', 2]].filter(([, k, i]) => e.db[k].length > antes[i]);
      for (const [tipo, k] of novos) {
        const x = e.db[k].find(y => y.novo && !y.guardado); x.guardado = 1;
        let numero = null;
        if (tipo !== 'retorno') {
          numero = String((await tx`select nextval(${tipo === 'pedido' ? 'call_ai.num_pedido' : 'call_ai.num_visita'}::regclass) as n`)[0].n);
          // o guião numera por chamada; aqui troca-se pelo número único
          const velho = x.id, troca = s => s.replaceAll(velho, numero); x.id = numero;
          r.say = troca(r.say); linhas.at(-1).texto = r.say; c.S.feitos = c.S.feitos.map((f, i, a) => i === a.length - 1 ? troca(f) : f);
        }
        await tx`insert into call_ai.registos (chamada, tipo, numero, dados) values (${id}, ${tipo}, ${numero}, ${tx.json(x)})`;
      }
      e.S = guardaS(c.S);
      const fim = !r || !!r.end, resumo = c.resumo();
      await tx`update call_ai.chamadas set estado = ${tx.json(e)}, linhas = ${tx.json(linhas)}, resumo = ${tx.json(resumo)},
        turnos = turnos + 1, ultima = now(), fim = ${fim ? tx`now()` : null} where id = ${id}`;
      return r ? saida(id, r, c, e) : { id, fim: resumo.resultado, resumo, dados: vista(e.db) };
    });
  };

  /* a conta é a do Supabase Auth; só entra quem está em call_ai.admins */
  async function autoriza(sessao) {
    const u = await utilizador(String(sessao ?? ''));
    if (!u) throw new Erro(401, 'A sessão expirou. Entre de novo.');
    const [a] = await sql`select papel from call_ai.admins where user_id = ${u.id}`;
    if (!a) throw new Erro(403, 'Esta conta não tem acesso à área da equipa.');
    return a;
  }

  const acoes = {
    ...criaVoz(sql, chave, { Erro, UUID, agora, origemDe }),
    ...criaEmpresas(sql, autoriza, { Erro, UUID, agora }),
    ...criaContas(sql, autoriza, { Erro, UUID, origemDe }),
    dados: () => vista(Motor.seed(agora())),
    iniciar,
    dizer: ({ id, texto }) => {
      const t = String(texto ?? '').trim().slice(0, LIMITE.texto);
      if (!t) throw new Erro(400, 'Falta o texto.');
      return turno(id, c => ({ disse: t, r: c.ouve(t) }));
    },
    silencio: ({ id }) => turno(id, c => ({ r: c.silencio() })),
    desligar: ({ id }) => turno(id, () => ({})),
    equipaLista: async ({ sessao }) => {
      await autoriza(sessao);
      return await sql`select id, inicio, tel, setor, empresa, empresa_id, dados, resumo, linhas, (fim is null and ultima > now() - interval '2 minutes') as aberta,
        round(extract(epoch from coalesce(fim, ultima) - inicio))::int as duracao,
        (select coalesce(json_agg(json_build_object('tipo', r.tipo, 'numero', r.numero, 'dados', r.dados) order by r.id), '[]') from call_ai.registos r where r.chamada = c.id or r.dados->'chamadas' ? c.id::text) as registos,
        (select coalesce(json_agg(json_build_object('tipo', q.tipo, 'numero', q.numero, 'resultado', q.resultado) order by q.id), '[]') from call_ai.consultas q where q.chamada = c.id) as consultas,
        (select k.sms from call_ai.codigos k where k.chamada = c.id and not k.confirmado and k.expira > now() order by k.id desc limit 1) as sms
        from call_ai.chamadas c order by inicio desc limit 400`;
    },
    equipaApaga: async ({ sessao, id }) => {
      await autoriza(sessao);
      if (!UUID.test(id ?? '')) throw new Erro(400, 'Chamada inválida.');
      return { ok: (await sql`delete from call_ai.chamadas where id = ${id}`).count === 1 };
    },
  };
  return async (corpo, ip) => {
    const f = Object.hasOwn(acoes, corpo?.acao ?? '') && acoes[corpo.acao];
    if (!f) throw new Erro(400, 'Pedido inválido.');
    return await f(corpo, ip);
  };
}
