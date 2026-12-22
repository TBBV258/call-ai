/* Consulta de faturas, VDs e recibos, só de leitura. O modelo de voz nunca decide quem pode ver:
   número e NUIT têm de bater certo na empresa da chamada, e depois é preciso o código enviado
   por SMS ao telefone que a empresa tem registado para esse cliente. */
import { iso } from './setores.js';

const TIPOS = { FATURA: 'factura', VD: 'venda a dinheiro', RECIBO: 'recibo' };
const LIMITE = { falhas: 4, codigosChamada: 3, codigosHora: 10, tentativas: 3, validade: 5, repete: 60 };
const CONSUMIDOR_FINAL = '999999999'; // NUIT que a Walaka usa quando a venda não tem cliente identificado
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const digitos = t => String(t ?? '').replace(/\D/g, '');
const novoCodigo = () => String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
const dinheiro = (v, moeda) => { const [i, d] = Number(v).toFixed(2).split('.'); return i.replace(/\B(?=(\d{3})+$)/g, '.') + (d === '00' ? '' : ',' + d) + ' ' + (moeda === 'MZN' ? 'MT' : moeda); };
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const data = d => { const [a, m, x] = d.split('-').map(Number); return `${x} de ${MESES[m - 1]} de ${a}`; };

/* "A/FACT-2026-00012", "FACT 2026 12", "202600012" ou só "12": sequência e, se vierem, ano e série */
export function partes(numero) {
  const t = String(numero ?? '').toUpperCase().slice(0, 60), g = t.match(/\d+/g);
  if (!g) return null;
  let seq = g.at(-1), ano = g.length > 1 && /^20\d\d$/.test(g.at(-2)) ? g.at(-2) : null;
  if (g.length === 1 && /^20\d{7}$/.test(seq)) { ano = seq.slice(0, 4); seq = seq.slice(4); }
  if (seq.length > 9) return null;
  return { seq: Number(seq), ano, serie: /^\s*([A-Z0-9][A-Z0-9._-]*)\//.exec(t)?.[1] ?? null };
}
const bate = (p, numero) => { const d = partes(numero); return d.seq === p.seq && (!p.ano || d.ano === p.ano) && (!p.serie || d.serie === p.serie); };

/* De onde vêm os documentos. Uma ligação à Walaka só tem de dar a mesma função:
   procura(q, empresaId, { tipo, nuit }) -> { telefone, docs: [{ tipo, numero, emissao, vencimento, total, pago, moeda, estado }] } ou null */
const FONTES = {
  teste: {
    simulada: true,
    async procura(q, empresa, { tipo, nuit }) {
      const [c] = await q`select id, telefone from call_ai.teste_clientes where empresa_id = ${empresa} and nuit = ${nuit}`;
      if (!c) return null;
      const docs = await q`select tipo, numero, emissao::text, vencimento::text, total::float8, pago::float8, moeda, estado from call_ai.teste_documentos
        where empresa_id = ${empresa} and cliente_id = ${c.id} and tipo = ${tipo} order by emissao desc`;
      return { telefone: c.telefone, docs };
    },
  },
};

/* o estado que se diz ao cliente, a partir do estado e dos valores da Walaka */
export function descreve(d, hoje) {
  const falta = Math.max(0, d.total - d.pago), v = x => dinheiro(x, d.moeda), nome = TIPOS[d.tipo], base = { documento: nome, numero: d.numero, emitido_em: data(d.emissao), valor: v(d.total) };
  if (/^(cancel|anulad|void)/.test(d.estado)) return { ...base, estado: 'cancelado', frase: `O documento está cancelado. Tinha sido emitido a ${data(d.emissao)}, no valor de ${v(d.total)}.` };
  if (d.tipo === 'RECIBO') return { ...base, estado: 'emitido', frase: `O recibo foi emitido a ${data(d.emissao)}, no valor de ${v(d.total)}.` };
  if (d.tipo === 'VD') return { ...base, estado: 'pago', frase: `A venda a dinheiro é de ${data(d.emissao)}, no valor de ${v(d.total)}, e está paga.` };
  if (d.estado === 'paid' || falta < 0.01) return { ...base, estado: 'paga', frase: `A factura está paga. Foi emitida a ${data(d.emissao)}, no valor de ${v(d.total)}.` };
  const vencida = d.estado === 'overdue' || (d.vencimento && d.vencimento < hoje), prazo = d.vencimento ? data(d.vencimento) : null;
  return {
    ...base, estado: vencida ? 'vencida' : d.pago > 0 ? 'paga em parte' : 'por pagar', em_falta: v(falta), ...(prazo && { vence_em: prazo }),
    frase: `${d.pago > 0 ? `A factura é de ${v(d.total)}. Já foram pagos ${v(d.pago)} e faltam ${v(falta)}.` : `A factura está por pagar, no valor de ${v(d.total)}.`}${prazo ? vencida ? ` O prazo terminou a ${prazo}.` : ` O prazo é ${prazo}.` : ''}`,
  };
}

const PESSOA = 'Oferece-te para passar a uma pessoa ou anotar um recado.';
const NAO = { erro: `não há nenhum documento com esses dados. Não digas qual deles está errado. Confirma com o cliente o tipo, o número e o NUIT, algarismo a algarismo, e tenta outra vez` };

export function criaDocumentos(sql, { agora }) {
  const regista = (q, l, resultado, { tipo = '', numero = '' } = {}) => q`insert into call_ai.consultas (chamada, empresa_id, tipo, numero, resultado) values (${l.id}, ${l.empresa_id}, ${tipo}, ${String(numero).slice(0, 60)}, ${resultado})`;
  /* a empresa vem sempre da chamada, nunca do que o modelo pede */
  const fonte = async (q, l) => { const [e] = l.empresa_id ? await q`select nome, documentos from call_ai.empresas where id = ${l.empresa_id}` : []; return e?.documentos ? { nome: e.nome, ...FONTES[e.documentos] } : null; };
  async function acha(q, f, l, { tipo, numero, nuit }) {
    const r = await f.procura(q, l.empresa_id, { tipo, nuit }), p = partes(numero);
    const docs = (r?.docs ?? []).filter(d => !/^(draft|rascunho)/.test(d.estado) && bate(p, d.numero));
    return docs.length ? { telefone: r.telefone, docs } : null;
  }
  async function responde(q, l, pedido, docs) {
    if (docs.length > 1) return { erro: 'há mais do que um documento com esse número; pede o ano e a série, como estão no documento' };
    await regista(q, l, 'respondida', { ...pedido, numero: docs[0].numero });
    return { ok: true, ...descreve(docs[0], iso(agora())) };
  }
  /* um pedido de cada vez por chamada: dois ao mesmo tempo não passam por cima dos limites */
  const naVez = (l, faz) => sql.begin(async q => {
    await q`select 1 from call_ai.chamadas where id = ${l.id} for update`;
    const f = await fonte(q, l); return f ? faz(q, f) : { erro: `esta empresa não tem consulta de documentos. ${PESSOA}` };
  });

  const consultar = (l, a) => naVez(l, async (q, f) => {
    const tipo = String(a.tipo ?? '').toUpperCase(), nuit = digitos(a.nuit), numero = String(a.numero ?? '').trim().slice(0, 60);
    if (!Object.hasOwn(TIPOS, tipo) || !partes(numero)) return { erro: 'falta o tipo ou o número do documento' };
    if (nuit.length !== 9) return { erro: 'o NUIT tem 9 algarismos; pede-o de novo' };
    const pedido = { tipo, numero, nuit };
    const [n] = await q`select count(*)::int as falhas from call_ai.consultas where chamada = ${l.id} and resultado = 'nao_encontrado'`;
    if (n.falhas >= LIMITE.falhas) { await regista(q, l, 'bloqueada', pedido); return { erro: `demasiadas tentativas nesta chamada. ${PESSOA}` }; }
    if (nuit === CONSUMIDOR_FINAL) { await regista(q, l, 'sem_identidade', pedido); return { erro: `esse NUIT é o de consumidor final, por isso não dá para confirmar quem é o cliente. ${PESSOA}` }; }
    const r = await acha(q, f, l, pedido);
    if (!r) { await regista(q, l, 'nao_encontrado', pedido); return NAO; }
    const cod = await q`select *, expira > now() as vale, criado > now() - make_interval(secs => ${LIMITE.repete}) as recente from call_ai.codigos where chamada = ${l.id} order by id desc`;
    if (cod.some(c => c.confirmado && c.nuit === nuit)) return responde(q, l, pedido, r.docs);
    const tel = digitos(r.telefone);
    if (tel.length < 9) { await regista(q, l, 'sem_telefone', pedido); return { erro: `a empresa não tem o telemóvel deste cliente, por isso não dá para confirmar a identidade. ${PESSOA}` }; }
    const enviado = { codigo_enviado: true, telefone_termina_em: tel.slice(-2), nota: 'Ainda não sabes o estado do documento. Pede ao cliente o código de 6 algarismos que recebeu por SMS e chama confirmar_codigo.' };
    const u = cod[0];
    if (u && !u.confirmado && u.nuit === nuit && u.vale && u.recente && u.tentativas < LIMITE.tentativas) { await q`update call_ai.codigos set pedido = ${q.json(pedido)} where id = ${u.id}`; return enviado; }
    const [h] = await q`select count(*)::int as n from call_ai.codigos where empresa_id = ${l.empresa_id} and nuit = ${nuit} and criado > now() - interval '1 hour'`;
    if (cod.length >= LIMITE.codigosChamada || h.n >= LIMITE.codigosHora) { await regista(q, l, 'bloqueada', pedido); return { erro: `já foram enviados demasiados códigos. ${PESSOA}` }; }
    if (!f.simulada) return { erro: `o envio de SMS ainda não está ligado. ${PESSOA}` };
    const c = novoCodigo(), sms = `${f.nome}: o seu código é ${c}. Diga-o só na chamada que está a fazer. Vale ${LIMITE.validade} minutos.`;
    await q`insert into call_ai.codigos (chamada, empresa_id, nuit, pedido, codigo_sha256, sms, expira)
      values (${l.id}, ${l.empresa_id}, ${nuit}, ${q.json(pedido)}, ${await sha(l.id + c)}, ${sms}, now() + make_interval(mins => ${LIMITE.validade}))`;
    await regista(q, l, 'codigo_enviado', pedido);
    return enviado;
  });

  const confirmar = (l, a) => naVez(l, async (q, f) => {
    const c = digitos(a.codigo);
    if (c.length !== 6) return { erro: 'o código tem 6 algarismos; pede-o de novo' };
    const [u] = await q`select *, expira > now() as vale from call_ai.codigos where chamada = ${l.id} order by id desc limit 1`;
    if (!u) return { erro: 'ainda não foi enviado nenhum código; chama primeiro consultar_documento' };
    if (!u.confirmado) {
      if (!u.vale) return { erro: 'o código passou do prazo; chama consultar_documento para enviar outro' };
      if (u.tentativas >= LIMITE.tentativas) return { erro: `o código foi bloqueado por tentativas a mais. ${PESSOA}` };
      const certo = await sha(l.id + c) === u.codigo_sha256;
      await q`update call_ai.codigos set tentativas = tentativas + 1, confirmado = ${certo} where id = ${u.id}`;
      if (!certo) { await regista(q, l, 'codigo_errado', u.pedido); const r = LIMITE.tentativas - u.tentativas - 1; return { erro: r ? `código errado; ${r === 1 ? 'resta 1 tentativa' : `restam ${r} tentativas`}` : `código errado e sem mais tentativas. ${PESSOA}` }; }
    }
    const r = await acha(q, f, l, u.pedido);
    return r ? responde(q, l, u.pedido, r.docs) : NAO;
  });

  /* o SMS de teste aparece na página de quem liga; vai à parte, para nunca passar pelo modelo */
  const smsTeste = async id => (await sql`select c.sms from call_ai.codigos c join call_ai.empresas e on e.id = c.empresa_id where c.chamada = ${id} and not c.confirmado and c.expira > now() and e.documentos = 'teste' order by c.id desc limit 1`)[0]?.sms ?? null;
  return { consultar, confirmar, smsTeste };
}

/* Clientes e documentos fictícios. O primeiro documento é o exemplo mostrado na página de chamada. */
const CLIENTES = [
  ['Celeste Macuácua', '900000121', '+258 84 555 0142', [
    ['FATURA', 12, -20, 10, 12450, 5000, 'partially_paid'], ['FATURA', 15, -3, 27, 3200, 0, 'pending'], ['FATURA', 11, -40, -10, 890, 0, 'cancelled'], ['RECIBO', 7, -12, null, 5000, 5000, 'issued']]],
  ['Papelaria Mbeu, Lda', '900000237', '+258 86 555 0118', [
    ['FATURA', 13, -45, -15, 27800, 27800, 'paid'], ['FATURA', 14, -38, -8, 8640.5, 0, 'pending'], ['VD', 31, -5, null, 1150, 1150, 'issued']]],
  ['Armando Sitoe', '900000344', '', [['FATURA', 16, -2, 28, 4500, 0, 'pending']]],
];
export async function criaTeste(q, empresa, agora) {
  const dia = n => iso(new Date(+agora + n * 864e5)), P = { FATURA: 'FACT', VD: 'VD', RECIBO: 'REC' };
  await q`delete from call_ai.teste_clientes where empresa_id = ${empresa}`;
  for (const [nome, nuit, telefone, docs] of CLIENTES) {
    const [c] = await q`insert into call_ai.teste_clientes (empresa_id, nome, nuit, telefone) values (${empresa}, ${nome}, ${nuit}, ${telefone}) returning id`;
    for (const [tipo, seq, de, ate, total, pago, estado] of docs) await q`insert into call_ai.teste_documentos ${q({
      empresa_id: empresa, cliente_id: c.id, tipo, numero: `A/${P[tipo]}-${dia(de).slice(0, 4)}-${String(seq).padStart(5, '0')}`, emissao: dia(de), vencimento: ate == null ? null : dia(ate), total, pago, estado })}`;
  }
}
export const listaTeste = (q, empresa) => q`select c.nome, c.nuit, c.telefone, d.tipo, d.numero, d.emissao::text, d.vencimento::text, d.total::float8, d.pago::float8, d.moeda, d.estado
  from call_ai.teste_documentos d join call_ai.teste_clientes c on c.id = d.cliente_id where d.empresa_id = ${empresa} order by c.id, d.id`;
