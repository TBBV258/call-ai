/* Contas das empresas clientes: entrada, convites e o que cada empresa vê.
   A empresa sai sempre da sessão guardada no servidor, nunca do que a página envia. */
import { MES } from './empresas.js';

const VOLTAS = 600000, HORAS_SESSAO = 12, DIAS_CONVITE = 7, JANELA = 15, MAX_EMAIL = 8, MAX_ORIGEM = 30;
const b64 = b => btoa(String.fromCharCode(...b)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const bytes = t => Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const aleatorio = n => crypto.getRandomValues(new Uint8Array(n));
const sha = async t => b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))));

async function deriva(senha, sal, voltas) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: voltas }, k, 256));
}
async function cifra(senha) { const sal = aleatorio(16); return `pbkdf2$${VOLTAS}$${b64(sal)}$${b64(await deriva(senha, sal, VOLTAS))}`; }
/* sem conta, faz as mesmas contas, para o tempo de resposta não revelar que emails existem */
async function confere(senha, guardada) {
  const [, voltas, sal, certo] = (guardada ?? `pbkdf2$${VOLTAS}$${b64(new Uint8Array(16))}$${b64(new Uint8Array(32))}`).split('$');
  const a = await deriva(senha, bytes(sal), +voltas), b = bytes(certo);
  let dif = a.length ^ b.length; for (let i = 0; i < a.length; i++) dif |= a[i] ^ b[i];
  return dif === 0 && !!guardada;
}

export function criaContas(sql, autoriza, { Erro, UUID, origemDe }) {
  const TOKEN = /^[\w-]{43}$/;
  const emailDe = v => { const e = String(v ?? '').trim().toLowerCase(); if (e.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Erro(400, 'Escreva um email válido.'); return e; };
  const senhaDe = v => { const s = String(v ?? ''); if (s.length < 10 || s.length > 200) throw new Erro(400, 'A palavra-passe precisa de pelo menos 10 caracteres.'); return s; };

  async function abreSessao(q, conta) {
    const t = b64(aleatorio(32));
    await q`delete from call_ai.sessoes where expira < now()`;
    await q`insert into call_ai.sessoes (token_sha256, conta_id, expira) values (${await sha(t)}, ${conta.id}, now() + make_interval(hours => ${HORAS_SESSAO}))`;
    await q`update call_ai.contas set ultima_entrada = now() where id = ${conta.id}`;
    return { sessao: t, email: conta.email };
  }
  async function daSessao(sessao) {
    const [c] = TOKEN.test(sessao ?? '') ? await sql`select k.id, k.email, k.empresa_id, e.nome, e.minutos from call_ai.sessoes s
      join call_ai.contas k on k.id = s.conta_id join call_ai.empresas e on e.id = k.empresa_id where s.token_sha256 = ${await sha(sessao)} and s.expira > now()` : [];
    if (!c) throw new Erro(401, 'A sessão expirou. Entre de novo.');
    return c;
  }

  async function contaEntra({ email, senha }, ip) {
    const e = emailDe(email), s = String(senha ?? '').slice(0, 200), quem = await sha(e), origem = await origemDe(ip);
    await sql`delete from call_ai.entradas_falhadas where quando < now() - interval '1 day'`;
    // conta-se a tentativa antes de a verificar, para que muitas ao mesmo tempo não escapem ao limite
    const [{ id }] = await sql`insert into call_ai.entradas_falhadas (email_sha256, origem) values (${quem}, ${origem}) returning id`;
    const [n] = await sql`select count(*) filter (where email_sha256 = ${quem})::int as email, count(*) filter (where origem = ${origem})::int as origem
      from call_ai.entradas_falhadas where quando > now() - make_interval(mins => ${JANELA})`;
    if (n.email > MAX_EMAIL || n.origem > MAX_ORIGEM) throw new Erro(429, `Demasiadas tentativas. Espere ${JANELA} minutos.`);
    const [c] = await sql`select id, email, senha from call_ai.contas where email = ${e}`;
    if (!await confere(s, c?.senha)) throw new Erro(401, 'Email ou palavra-passe errados.');
    await sql`delete from call_ai.entradas_falhadas where id = ${id}`;
    return await abreSessao(sql, c);
  }

  const doConvite = async (q, convite) => {
    const [c] = TOKEN.test(convite ?? '') ? await q`select k.id, k.email, e.nome from call_ai.contas k join call_ai.empresas e on e.id = k.empresa_id
      where k.convite_sha256 = ${await sha(convite)} and k.convite_expira > now() for update of k` : [];
    if (!c) throw new Erro(404, 'Este link expirou ou já foi usado. Peça outro à Walaka.');
    return c;
  };
  const contaConvite = async ({ convite }) => { const { email, nome } = await doConvite(sql, convite); return { email, empresa: nome }; };
  async function contaAtiva({ convite, senha }) {
    const s = senhaDe(senha); await doConvite(sql, convite);
    const nova = await cifra(s);
    return await sql.begin(async q => {
      const c = await doConvite(q, convite);
      await q`update call_ai.contas set senha = ${nova}, convite_sha256 = null, convite_expira = null where id = ${c.id}`;
      await q`delete from call_ai.sessoes where conta_id = ${c.id}`;
      return await abreSessao(q, c);
    });
  }
  const contaSai = async ({ sessao }) => { if (TOKEN.test(sessao ?? '')) await sql`delete from call_ai.sessoes where token_sha256 = ${await sha(sessao)}`; return { ok: true }; };

  async function contaChamadas({ sessao }) {
    const c = await daSessao(sessao), id = c.empresa_id;
    const chamadas = await sql`select c.id, c.inicio, c.tel, c.empresa, c.dados, c.resumo, c.linhas, (c.fim is null and c.ultima > now() - interval '2 minutes') as aberta,
      round(extract(epoch from coalesce(c.fim, c.ultima) - c.inicio))::int as duracao,
      (select coalesce(json_agg(json_build_object('tipo', r.tipo, 'numero', r.numero, 'criado', r.criado, 'propria', r.chamada = c.id, 'dados', r.dados - 'chamadas') order by r.id), '[]')
        from call_ai.registos r join call_ai.chamadas o on o.id = r.chamada where o.empresa_id = ${id} and (r.chamada = c.id or r.dados->'chamadas' ? c.id::text)) as registos,
      (select coalesce(json_agg(json_build_object('tipo', q.tipo, 'numero', q.numero, 'resultado', q.resultado) order by q.id), '[]') from call_ai.consultas q where q.chamada = c.id and q.empresa_id = ${id}) as consultas
      from call_ai.chamadas c where c.empresa_id = ${id} order by c.inicio desc limit 400`;
    const [u] = await sql`select coalesce(sum(extract(epoch from coalesce(fim, ultima) - inicio)), 0)::int as s from call_ai.chamadas where empresa_id = ${id} and inicio >= ${sql.unsafe(MES)}`;
    return { empresa: c.nome, email: c.email, minutos: c.minutos, usados: Math.ceil(u.s / 60), chamadas };
  }

  /* SuperAdmin: quem entra em cada empresa. O link só se vê uma vez; na base de dados fica o resumo dele */
  const novoLink = async (q, id) => {
    const t = b64(aleatorio(32));
    await q`update call_ai.contas set convite_sha256 = ${await sha(t)}, convite_expira = now() + make_interval(days => ${DIAS_CONVITE}) where id = ${id}`;
    return t;
  };
  async function acessosLista({ sessao, empresa }) {
    await autoriza(sessao);
    if (!UUID.test(empresa ?? '')) throw new Erro(400, 'Empresa inválida.');
    return await sql`select id, email, senha is not null as ativa, ultima_entrada, convite_expira > now() as convite from call_ai.contas where empresa_id = ${empresa} order by email`;
  }
  async function acessoCria({ sessao, empresa, email }) {
    await autoriza(sessao);
    const e = emailDe(email);
    if (!UUID.test(empresa ?? '')) throw new Erro(400, 'Empresa inválida.');
    return await sql.begin(async q => {
      if (!(await q`select 1 from call_ai.empresas where id = ${empresa}`).length) throw new Erro(404, 'Esta empresa já não existe.');
      const [c] = await q`insert into call_ai.contas (empresa_id, email) values (${empresa}, ${e}) on conflict (email) do nothing returning id`;
      if (!c) throw new Erro(409, 'Este email já tem acesso, nesta ou noutra empresa.');
      return { convite: await novoLink(q, c.id) };
    });
  }
  const daConta = async (sessao, id) => { await autoriza(sessao); if (!UUID.test(id ?? '')) throw new Erro(400, 'Acesso inválido.'); };
  /* a palavra-passe antiga serve até a pessoa escolher outra */
  async function acessoLink({ sessao, id }) {
    await daConta(sessao, id);
    if (!(await sql`select 1 from call_ai.contas where id = ${id}`).length) throw new Erro(404, 'Este acesso já não existe.');
    return { convite: await novoLink(sql, id) };
  }
  async function acessoApaga({ sessao, id }) { await daConta(sessao, id); return { ok: (await sql`delete from call_ai.contas where id = ${id}`).count === 1 }; }

  return { contaEntra, contaConvite, contaAtiva, contaSai, contaChamadas, acessosLista, acessoCria, acessoLink, acessoApaga };
}
