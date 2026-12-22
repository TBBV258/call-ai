/* Empresas clientes: gestão no SuperAdmin e o que a página de chamada precisa de saber */
import { criaTeste, listaTeste } from './documentos.js';
import { limpa, propria } from './setores.js';

const PLANOS = ['Starter', 'Pro', 'Enterprise'], ESTADOS = ['ativa', 'teste', 'suspensa'];
export const MES = `date_trunc('month', now() at time zone 'Africa/Maputo') at time zone 'Africa/Maputo'`;

export function criaEmpresas(sql, autoriza, { Erro, UUID, agora }) {
  const inteiro = (v, min, max, erro) => { const n = Number(v); if (v === '' || v == null || !Number.isInteger(n) || n < min || n > max) throw new Erro(400, erro); return n; };

  async function empresasLista({ sessao }) {
    await autoriza(sessao);
    const usos = await sql`select empresa_id, count(*)::int as chamadas, coalesce(sum(extract(epoch from coalesce(fim, ultima) - inicio)), 0)::int as segundos,
      count(*) filter (where resumo->>'resultado' = 'Passada a uma pessoa')::int as passadas,
      count(*) filter (where resumo->>'resultado' is not null and resumo->>'resultado' <> 'Sem conversa')::int as conversas
      from call_ai.chamadas where inicio >= ${sql.unsafe(MES)} group by 1`;
    const zero = { chamadas: 0, segundos: 0, passadas: 0, conversas: 0 }, uso = id => { const { empresa_id: _, ...u } = usos.find(x => x.empresa_id === id) ?? { ...zero }; return u; };
    const l = await sql`select * from call_ai.empresas order by setor is not null, nome`;
    return { empresas: l.map(e => ({ ...e, uso: uso(e.id) })), outras: uso(null) };
  }

  async function empresaGuarda({ sessao, id, ...x }) {
    await autoriza(sessao);
    const e = {
      nome: limpa(x.nome, 60), telefone: limpa(x.telefone, 30), responsavel: limpa(x.responsavel, 120), plano: x.plano, estado: x.estado,
      minutos: inteiro(x.minutos, 1, 1e6, 'Indique os minutos por mês.'), preco: inteiro(x.preco, 0, 1e8, 'Indique o preço por mês, em meticais.'), oque: limpa(x.oque, 160), factos: limpa(x.factos, 1500),
    };
    if (!PLANOS.includes(e.plano) || !ESTADOS.includes(e.estado)) throw new Erro(400, 'Plano ou estado inválido.');
    let velha = null;
    if (id) { if (!UUID.test(id)) throw new Erro(400, 'Empresa inválida.'); [velha] = await sql`select setor, nome, oque from call_ai.empresas where id = ${id}`; if (!velha) throw new Erro(404, 'Esta empresa já não existe.'); }
    // nas de demonstração, o nome e o que o agente sabe estão no código
    if (velha?.setor) Object.assign(e, { nome: velha.nome, oque: velha.oque, factos: '' });
    else if (!propria(e)) throw new Erro(400, 'Escreva o nome da empresa e o que o agente deve saber sobre ela.');
    const [r] = id ? await sql`update call_ai.empresas set ${sql(e)} where id = ${id} returning id` : await sql`insert into call_ai.empresas ${sql(e)} returning id`;
    return r;
  }

  async function empresaEstado({ sessao, id, estado }) {
    await autoriza(sessao);
    if (!UUID.test(id ?? '') || !ESTADOS.includes(estado)) throw new Erro(400, 'Pedido inválido.');
    return { ok: (await sql`update call_ai.empresas set estado = ${estado} where id = ${id}`).count === 1 };
  }

  /* documentos fictícios para testar a consulta; `ligar` cria-os de novo ou desliga a consulta */
  async function empresaDocumentos({ sessao, id, ligar }) {
    await autoriza(sessao);
    if (!UUID.test(id ?? '')) throw new Erro(400, 'Pedido inválido.');
    return await sql.begin(async q => {
      const [e] = await q`select documentos from call_ai.empresas where id = ${id} for update`;
      if (!e) throw new Erro(404, 'Esta empresa já não existe.');
      if (typeof ligar === 'boolean') { if (ligar) await criaTeste(q, id, agora()); e.documentos = ligar ? 'teste' : null; await q`update call_ai.empresas set documentos = ${e.documentos} where id = ${id}`; }
      return { documentos: e.documentos, lista: e.documentos ? await listaTeste(q, id) : [] };
    });
  }

  /* público, para quem tem o endereço da empresa */
  async function empresaPublica({ id }) {
    const [e] = UUID.test(id ?? '') ? await sql`select nome, oque from call_ai.empresas where id = ${id} and setor is null and estado <> 'suspensa'` : [];
    if (!e) throw new Erro(404, 'Esta empresa não está disponível.');
    return e;
  }
  return { empresasLista, empresaGuarda, empresaEstado, empresaDocumentos, empresaPublica };
}

/* a empresa que vai atender, se existir, estiver ativa e tiver minutos */
export async function paraChamada(sql, Erro, UUID, { setor, id }) {
  if (setor === 'empresa' && !UUID.test(id ?? '')) throw new Erro(400, 'Empresa inválida.');
  const [e] = setor === 'empresa' ? await sql`select * from call_ai.empresas where id = ${id} and setor is null` : await sql`select * from call_ai.empresas where setor = ${setor ?? ''}`;
  if (!e) { if (setor === 'empresa') throw new Erro(404, 'Esta empresa não está disponível.'); return null; }
  if (e.estado === 'suspensa') throw new Erro(403, 'O atendimento desta empresa está suspenso.');
  const [u] = await sql`select coalesce(sum(extract(epoch from coalesce(fim, ultima) - inicio)), 0)::int as s from call_ai.chamadas where empresa_id = ${e.id} and inicio >= ${sql.unsafe(MES)}`;
  if (u.s >= e.minutos * 60) throw new Erro(429, 'Esta empresa já usou os minutos deste mês.');
  return e;
}
