/* Atende chamadas telefónicas por turnos: a Twilio ouve e fala, o Gemini decide o que dizer.
   Feito para a conta grátis da Twilio, que não deixa passar o som em tempo real, espera no máximo
   5 segundos por resposta e corta a chamada ao fim de 10 passos. */
import { criaVoz } from '../call-ai/voz.js';
import { paraChamada } from '../call-ai/empresas.js';
import { SETORES, instrucoes, ferramentas, iso, limpa } from '../call-ai/setores.js';

export class Erro extends Error { constructor(estado, texto) { super(texto); this.estado = estado; } }
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const agora = () => new Date(Date.now() + 2 * 36e5); // Moçambique é sempre UTC+2
const PRAZO = 3400, PASSOS = 8, POR_DIA = 60;
const MODELOS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'];
const VOZ = 'Polly.Ines-Neural'; // português de Portugal; não há voz moçambicana
const PISTAS = 'M-Pesa,e-Mola,meticais,Maputo,Matola,Polana,Sommerschield,Malhangalene,Costa do Sol,Xipamanine,Zimpeto,Machava,matapa,botija de gás,garrafão de água,reservar mesa,marcar consulta,limpeza dentária,revisão,reboque,quarto duplo';
const TELEFONE = `

NESTA CHAMADA
- O que escreves é lido em voz alta. Escreve só a fala, em texto simples, sem símbolos, listas nem emojis. No máximo duas frases curtas.
- Usa o português falado em Moçambique, com naturalidade e sem exagerar.
- O que o cliente diz chega transcrito e pode ter erros. Interpreta pelo sentido; se for importante e ambíguo, confirma.
- Nunca digas que vais ver ou verificar: chama logo a ferramenta, sem texto, e responde já com o resultado.
- Quando pedires o NUIT ou o código do SMS, diz que também pode marcar no teclado do telefone. Se vierem algarismos a menos, pede tudo de novo.
- A chamada é curta: junta perguntas simples numa só frase quando fizer sentido.`;
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const dia = d => { const x = new Date(d + 'T00:00:00Z'); return isNaN(x) ? '' : DIAS[x.getUTCDay()]; };
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const xml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const diz = t => `<Say voice="${VOZ}" language="pt-PT">${xml(t)}</Say>`;
const doc = x => `<?xml version="1.0" encoding="UTF-8"?><Response>${x}</Response>`;

/* `base` é o endereço público desta função; `depois` corre trabalho sem atrasar a resposta */
export function cria(sql, chave, { base, depois, api = 'https://generativelanguage.googleapis.com/v1beta', prazo = PRAZO, abandono = 75000 }) {
  const voz = criaVoz(sql, chave, { Erro, UUID, agora, origemDe: async () => 'telefone' });
  const semIA = criaVoz(sql, undefined, { Erro, UUID, agora, origemDe: async () => 'telefone' });
  const pergunta = (k, id, n, texto) => doc(`<Gather input="dtmf speech" finishOnKey="#" language="pt-PT" speechModel="experimental_conversations" speechTimeout="1" timeout="6" actionOnEmptyResult="true" method="POST" hints="${xml(PISTAS)}" action="${xml(`${base}?k=${k}&id=${id}&n=${n}`)}">${diz(texto)}</Gather>`);
  const adeus = t => doc(diz(t) + '<Hangup/>');

  /* a Twilio não avisa quando o cliente desliga a meio: se a conversa não avançar, fecha-se aqui, com resumo.
     A duração conta só até à última fala, para não gastar minutos da empresa. */
  async function fechaParada(id, passo) {
    const [l] = await sql`select linhas, ultima from call_ai.chamadas where id = ${id} and turnos = ${passo} and fim is null`;
    if (!l) return;
    // sem IA: numa conversa a meio, ela chegou a dar por confirmada uma reserva que não foi feita
    const { resumo } = await semIA.fechar({ id, linhas: l.linhas, dados: [] }), falas = l.linhas.filter(x => x.quem === 'Cliente').map(x => `"${x.texto}"`);
    if (falas.length && !resumo.feito.length) Object.assign(resumo, { resultado: 'Desligada pelo cliente', texto: limpa(`O cliente desligou antes do fim e nada ficou registado. Disse: ${falas.join('; ')}.`, 500) });
    await sql`update call_ai.chamadas set resumo = ${sql.json(resumo)}, fim = ${l.ultima}, ultima = ${l.ultima} where id = ${id}`;
  }
  const vigia = (id, passo) => depois(new Promise(r => setTimeout(r, abandono)).then(() => fechaParada(id, passo)).catch(x => console.error('parada', x.message)));
  /* rede de segurança, se o servidor tiver parado antes de fechar alguma */
  const limpaParadas = async () => { for (const l of await sql`select id, turnos from call_ai.chamadas where origem = 'telefone' and fim is null and ultima < now() - make_interval(secs => ${abandono / 1000 + 30}) and inicio > now() - interval '14 minutes'`) await fechaParada(l.id, l.turnos); };

  async function modelo(m, corpo, ms) {
    const r = await fetch(`${api}/models/${m}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chave }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(ms) });
    if (!r.ok) { await r.body?.cancel(); throw new Error(`${m} ${r.status}`); }
    const c = (await r.json()).candidates?.[0]?.content;
    if (!c?.parts?.some(p => p.functionCall || p.text?.trim())) throw new Error(m + ' vazio');
    return c;
  }
  /* se o primeiro modelo demorar ou falhar, o segundo entra em paralelo */
  async function pensa(corpo, ate) {
    const resta = () => ate - Date.now();
    if (resta() < 300) throw new Error('sem tempo');
    const um = modelo(MODELOS[0], corpo, resta());
    const dois = Promise.race([um.then(() => new Promise(() => {}), () => {}), new Promise(r => setTimeout(r, Math.min(700, resta() / 2)))]).then(() => modelo(MODELOS[1], corpo, Math.max(1, resta())));
    dois.catch(() => {});
    return await Promise.any([um, dois]);
  }

  async function comeca(k, setor, tel, ouvido, ate) {
    const s = Object.hasOwn(SETORES, setor) ? SETORES[setor] : null;
    if (!s) throw new Erro(400, 'Setor inválido.');
    const empresa = await paraChamada(sql, Erro, UUID, { setor });
    const [{ n }] = await sql`select count(*)::int as n from call_ai.chamadas where origem = 'telefone' and inicio > now() - interval '1 day'`;
    if (n >= POR_DIA) return adeus('Já houve muitas chamadas de teste hoje. Tente amanhã.');
    const h = agora().getUTCHours(), ola = `${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}, ${s.nome}, fala o assistente virtual. Em que posso ajudar?`;
    const estado = { historia: [{ role: 'user', parts: [{ text: '[A chamada começou.]' }] }, { role: 'model', parts: [{ text: ola }] }], vazios: 0, passo: 0 };
    const linhas = [{ quem: 'Agente', texto: ola, t: 0 }];
    const [c] = await sql`insert into call_ai.chamadas (origem, setor, empresa, empresa_id, tel, estado, linhas) values ('telefone', ${setor}, ${s.nome}, ${empresa?.id ?? null}, ${tel}, ${sql.json(estado)}, ${sql.json(linhas)}) returning id`;
    vigia(c.id, 0); depois(limpaParadas().catch(x => console.error('paradas', x.message)));
    // com a saudação já dita por um TwiML colado na Twilio, a chamada chega aqui com a primeira fala do cliente
    return ouvido ? turno(k, c.id, 1, ouvido, ate) : pergunta(k, c.id, 1, ola);
  }

  async function turno(k, id, n, ouvido, ate) {
    if (!UUID.test(id)) throw new Erro(400, 'Chamada inválida.');
    const [l] = await sql`select *, extract(epoch from now() - inicio)::float8 as seg from call_ai.chamadas where id = ${id} and origem = 'telefone' and inicio > now() - interval '15 minutes'`;
    if (!l) throw new Erro(404, 'Esta chamada não existe.');
    const [emp] = l.empresa_id ? await sql`select documentos from call_ai.empresas where id = ${l.empresa_id}` : [];
    const e = l.estado, linhas = l.linhas, s = { ...SETORES[l.setor], documentos: !!emp?.documentos }, t = Math.round(l.seg * 10) / 10;
    if (n <= e.passo && e.resposta) return e.resposta; // a Twilio repetiu o pedido
    if (l.fim) return adeus('Esta chamada já terminou. Pode ligar de novo. Obrigado.');
    let fala, fim = null, espera = false;
    const repete = !ouvido && e.pendente; if (repete) ouvido = e.pendente;
    e.pendente = null;
    if (!ouvido) {
      e.vazios++;
      if (e.vazios >= 3 || n > PASSOS) { fala = 'Não estou a ouvir. Pode ligar de novo quando quiser. Obrigado.'; fim = {}; }
      else fala = 'Desculpe, não ouvi. Pode repetir, por favor?';
    } else {
      e.vazios = 0; if (!repete) linhas.push({ quem: 'Cliente', texto: ouvido, t });
      e.historia.push({ role: 'user', parts: [{ text: ouvido }] });
      const nota = n >= PASSOS - 1 ? '\n- A chamada está quase no limite de tempo: conclui já e despede-te.' : '';
      const instr = instrucoes(s, agora()).split('\n').filter(x => !x.includes('captar')).join('\n') + TELEFONE + `\n- Nas ferramentas, copia a data do CALENDÁRIO, com o ano. Hoje é ${iso(agora())}.` + nota;
      const tools = ferramentas(s).map(x => ({ functionDeclarations: x.functionDeclarations.filter(f => f.name !== 'captar').map(({ behavior: _, ...f }) => f) }));
      const inicio = e.historia.length;
      try {
        for (let volta = 0; volta < 4 && !fala; volta++) {
          const c = await pensa({ systemInstruction: { parts: [{ text: instr }] }, contents: e.historia, tools, generationConfig: { temperature: 0.4, maxOutputTokens: 300 } }, ate);
          e.historia.push(c);
          const texto = limpa(c.parts.filter(p => p.text && !p.thought).map(p => p.text).join('').replace(/[*_#`]|\{[^{}]*\}|<[^<>]*>/g, ' '), 600), pedidos = c.parts.filter(p => p.functionCall).map(p => p.functionCall);
          if (!pedidos.length) { if (!texto) throw new Error('resposta sem fala'); fala = texto; break; }
          const respostas = [];
          for (const f of pedidos) {
            let r = { ok: true };
            if (f.name === 'terminar_chamada') { fim = {}; fala ||= texto || 'Obrigado pela sua chamada. Até breve.'; }
            else if (f.name === 'passar_a_pessoa') { fim = { passou: true, motivo: limpa(f.args?.motivo, 200) }; fala = texto || 'Vou passar o seu pedido a uma pessoa da equipa, que o contacta. Obrigado.'; }
            else {
              // o modelo às vezes troca o ano: não se marca nem se responde sobre um dia que já passou
              const data = f.args?.data, hoje = iso(agora());
              r = data && data < hoje ? { erro: `${data} já passou. Hoje é ${dia(hoje)}, ${hoje}. Copia a data certa do CALENDÁRIO e chama outra vez.` } : await voz.ferramenta({ id, nome: f.name, args: f.args });
              if (data && !r.erro) r = { ...r, dia: dia(data) };
              // com o registo feito, responde logo: não se arrisca o prazo depois de gravar
              if (r.ok && f.name === 'registar') fala = `Já está registado, com o número ${[...r.numero].join(', ')}. Posso ajudar em mais alguma coisa?`;
            }
            respostas.push({ functionResponse: { ...(f.id && { id: f.id }), name: f.name, response: r } });
          }
          e.historia.push({ role: 'user', parts: respostas });
          if (fala) e.historia.push({ role: 'model', parts: [{ text: fala }] });
        }
      } catch (x) { console.error('turno', x.errors?.map(y => y.message).join('; ') || x.message); }
      // sem resposta a tempo: ganha uns segundos e volta a pensar na mesma frase
      if (!fala && !repete && n < PASSOS) { e.historia.length = inicio - 1; e.pendente = ouvido; fala = 'Só um momento, por favor.'; espera = true; }
      if (!fala) { e.historia.length = inicio; e.historia.push({ role: 'model', parts: [{ text: 'Desculpe, pode repetir?' }] }); fala = 'Desculpe, não percebi bem. Pode repetir, por favor?'; }
      if (!fim && n > PASSOS) { fala = fala.replace(/\s*Posso ajudar em mais alguma coisa\?/, '') + ' A chamada de teste chegou ao limite. Obrigado e até breve.'; fim = {}; }
    }
    linhas.push({ quem: 'Agente', texto: fala, t: Math.round((l.seg + (Date.now() - ate + prazo) / 1000) * 10) / 10 });
    e.passo = n; e.resposta = fim ? adeus(fala) : espera ? doc(diz(fala) + `<Redirect method="POST">${xml(`${base}?k=${k}&id=${id}&n=${n + 1}`)}</Redirect>`) : pergunta(k, id, n + 1, fala);
    await sql`update call_ai.chamadas set estado = ${sql.json(e)}, linhas = ${sql.json(linhas)}, turnos = ${n}, ultima = now() where id = ${id}`;
    if (fim) depois(voz.fechar({ id, linhas, dados: [], ...fim }).catch(x => console.error('fechar', x.message)));
    else vigia(id, n);
    return e.resposta;
  }

  return async q => {
    const u = new URL(q.url), p = i => u.searchParams.get(i) ?? '', sai = (x, status = 200) => new Response(x, { status, headers: { 'content-type': 'text/xml; charset=utf-8', 'cache-control': 'no-store' } });
    const ate = Date.now() + prazo;
    try {
      if (!['POST', 'GET'].includes(q.method)) throw new Erro(405, 'Pedido recusado.');
      const k = p('k'), [l] = await sql`select chave_sha256 from call_ai.tel_linha`;
      if (!/^[\w-]{20,80}$/.test(k) || !l || await sha(k) !== l.chave_sha256) throw new Erro(403, 'Pedido recusado.');
      const corpo = q.method === 'POST' ? await q.text() : '';
      if (corpo.length > 50000) throw new Erro(413, 'Pedido demasiado grande.');
      const f = new URLSearchParams(corpo || u.search), n = Number(p('n'));
      if (!p('id')) return sai(await comeca(k, p('s') || 'restaurante', limpa(/^outbound/.test(f.get('Direction') ?? '') ? f.get('To') : f.get('From'), 30), limpa(f.get('Digits') || f.get('SpeechResult'), 500), ate));
      if (!Number.isInteger(n) || n < 1 || n > 20) throw new Erro(400, 'Pedido inválido.');
      return sai(await turno(k, p('id'), n, limpa(f.get('Digits') || f.get('SpeechResult'), 500), ate));
    } catch (e) {
      if (e instanceof Erro && e.estado !== 429) return sai(doc('<Reject/>'), e.estado);
      console.error(e);
      return sai(adeus(e instanceof Erro ? e.message : 'O sistema teve um problema. Tente mais tarde, por favor.'));
    }
  };
}
