const $ = i => document.getElementById(i), el = (t, txt, cls) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const SETORES = [
  ['restaurante', 'Restaurante', 'Restaurante Mafurra', 'Queria uma mesa para quatro, na sexta às oito da noite.', 'Reservas de mesa, horários e pedidos especiais.'],
  ['clinica', 'Clínica', 'Clínica Baobá', 'Quanto custa uma limpeza dentária? Tem vaga amanhã de manhã?', 'Consultas, preços e marcações.'],
  ['oficina', 'Oficina', 'Auto Zambeze', 'O meu carro não pega. Estou parado na Matola.', 'Revisões, avarias e reboque.'],
  ['distribuidora', 'Gás e água', 'Embondeiro', 'Quero duas botijas de gás para a Malhangalene.', 'Entregas de gás e água ao domicílio.'],
  ['hotel', 'Hotel', 'Hotel Maré Alta', 'Do you have a double room for this weekend?', 'Quartos, tarifas e reservas.'],
  ['propria', 'A sua empresa', 'A sua empresa', 'Pergunte o que um cliente seu perguntaria.', 'O agente atende com a informação que escrever.'],
];
let setor = SETORES[0], ch = null;
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

/* ---- ecrã ---- */
function escolhe(s) {
  setor = s; for (const b of $('setores').children) b.setAttribute('aria-pressed', b.dataset.s === s[0]);
  $('descricao').textContent = s[4]; $('dica').textContent = 'Microfone em espera. Prima "Ligar agora" para iniciar.';
  $('propria').hidden = s[0] !== 'propria'; $('empresa').textContent = s[2]; $('estado').textContent = 'Pronto para atender'; $('relogio').textContent = '0:00';
  const v = el('div', null, 'vazio'); v.append(el('b', 'Ligue e experimente dizer'), el('p', `“${s[3]}”`)); $('conversa').replaceChildren(v); document.querySelector('.fone').classList.add('parado');
  $('dados').replaceChildren(); $('registo').replaceChildren(); $('sem-dados').hidden = $('sem-registo').hidden = false; erro();
}
$('setores').append(...SETORES.map(s => { const b = el('button', s[1]); b.type = 'button'; b.dataset.s = s[0]; b.onclick = () => escolhe(s); return b; }));
function erro(t, simples) { $('erro').hidden = !t; $('erro').replaceChildren(t || ''); if (simples) { const a = el('a', 'Usar a versão simples'); a.href = 'simples.html'; $('erro').append(' ', a, '.'); } }
const rola = () => { $('conversa').scrollTop = 1e6; };
function capta(campo, valor) {
  campo = String(campo).trim().slice(0, 40); valor = String(valor).trim().slice(0, 160); if (!campo || !valor) return;
  $('sem-dados').hidden = true; const d = ch.dados.find(x => x.campo.toLowerCase() === campo.toLowerCase());
  const li = el('li'); li.append(el('span', campo), el('b', valor));
  if (d) { if (d.valor === valor) return; d.valor = valor; d.li.replaceWith(li); d.li = li; } else { ch.dados.push({ campo, valor, li }); $('dados').append(li); }
}
function regista(titulo, texto) { $('sem-registo').hidden = true; const li = el('li'); li.append(el('b', titulo), texto); $('registo').append(li); }

/* ---- uma chamada ---- */
class Chamada {
  constructor() { this.linhas = []; this.dados = []; this.abertas = {}; this.fontes = new Set(); this.prox = 0; this.presos = []; }
  t() { return this.t0 ? Math.round((Date.now() - this.t0) / 100) / 10 : 0; }
  estado(t) { if (!this.fim) $('estado').textContent = t; }

  async liga() {
    // o som tem de ser aberto no toque, senão alguns telemóveis bloqueiam-no
    this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.ctx.resume();
    this.saida = this.ctx.createAnalyser(); this.saida.fftSize = 256; this.saida.connect(this.ctx.destination);
    this.estado('A ligar…');
    const micro = this.microfone().catch(e => { this.semMicro = e.name; });
    const p = await pede('abrir', { setor: setor[0], ...(setor[0] === 'empresa' && { id: setor[5] }), ...(setor[0] === 'propria' && { empresa: { nome: $('p-nome').value, oque: $('p-oque').value, factos: $('p-factos').value } }) });
    this.id = p.id; $('empresa').textContent = p.empresa; if (p.documentos) regista('Para testar documentos', 'Pergunte pela factura 12, com o NUIT 900 000 121. O código aparece aqui.'); await micro;
    if (this.semMicro) erro(this.semMicro === 'NotAllowedError' ? 'O microfone não está autorizado. Autorize-o junto ao endereço da página e ligue de novo, ou continue por escrito.' : 'Não consegui usar o microfone. Continue por escrito ou ligue outro.');
    if (this.fim) return;
    await new Promise((ok, ko) => {
      const w = this.ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(p.passe)}`);
      w.binaryType = 'arraybuffer'; const lento = setTimeout(() => ko(new Error('O serviço de voz demorou demasiado. Tente de novo.')), 12000);
      w.onopen = () => this.envia({ setup: { model: 'models/' + p.modelo } });
      // as mensagens são tratadas por ordem
      w.onmessage = e => { const m = JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data)); if (m.setupComplete) { clearTimeout(lento); ok(); } else this.recebe(m); };
      w.onclose = e => { clearTimeout(lento); console.warn('voz', e.code, e.reason); ko(new Error(/quota|limit|exhaust/i.test(e.reason) ? 'O limite grátis de voz de hoje acabou.' : 'A ligação de voz caiu.')); if (this.pronta && !this.fim) this.desliga('A ligação de voz caiu.'); };
    });
    this.pronta = true; this.t0 = Date.now(); this.estado('A atender…');
    this.tique = setInterval(() => { $('relogio').textContent = mmss(this.t()); if (this.t() > p.minutos * 60) this.desliga('A demonstração chegou ao limite de ' + p.minutos + ' minutos.'); }, 500);
    this.envia({ realtimeInput: { text: '[A chamada começou. Cumprimenta o cliente.]' } });
  }
  async microfone() {
    if (!navigator.mediaDevices) throw Object.assign(new Error(), { name: 'NotFoundError' });
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (this.fim) return s.getTracks().forEach(t => t.stop());
    this.mic = s; await this.ctx.audioWorklet.addModule('captura.js');
    const o = this.ctx.createMediaStreamSource(s), n = new AudioWorkletNode(this.ctx, 'captura', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    this.entrada = this.ctx.createAnalyser(); this.entrada.fftSize = 256; o.connect(this.entrada); o.connect(n);
    n.port.onmessage = e => { if (!this.pronta || this.fim) return; const b = new Uint8Array(e.data); let x = ''; for (let i = 0; i < b.length; i++) x += String.fromCharCode(b[i]); this.envia({ realtimeInput: { audio: { data: btoa(x), mimeType: 'audio/pcm;rate=16000' } } }); };
  }
  envia(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  recebe(m) {
    if (this.fim) return;
    if (m.toolCall) this.ferramentas(m.toolCall.functionCalls || []);
    const c = m.serverContent; if (!c) return;
    if (c.interrupted) { this.cala(); delete this.abertas.Agente; }
    if (c.inputTranscription?.text) this.diz('Cliente', c.inputTranscription.text);
    if (c.outputTranscription?.text) this.diz('Agente', c.outputTranscription.text);
    for (const p of c.modelTurn?.parts || []) if (p.inlineData?.data) { this.falou = true; this.toca(p.inlineData); }
    if (c.turnComplete) { this.solta(); this.abertas = {}; this.guarda(); this.verifica(); }
  }
  solta() {
    if (this.presos.length) this.envia({ toolResponse: { functionResponses: this.presos.map(x => ({ ...x, scheduling: this.falou || this.trata ? 'SILENT' : 'WHEN_IDLE' })) } });
    this.presos = []; this.falou = this.trata = false;
  }
  /* junta os pedaços da transcrição na mesma fala */
  diz(quem, texto) {
    let l = this.abertas[quem];
    if (!l) { if (!texto.trim()) return; if (quem === 'Cliente') delete this.abertas.Agente; l = this.abertas[quem] = { quem, texto: '', t: this.t(), p: el('p', '', quem === 'Cliente' ? 'c' : 'a') }; this.linhas.push(l); if (this.linhas.length === 1) $('conversa').replaceChildren(); $('conversa').append(l.p); }
    l.texto = (l.texto + texto).replace(/<[^>]*>|\{[^{}]*\}/g, ' ').replace(/\s+/g, ' ').trimStart(); l.p.textContent = l.texto.replace(/[<{][^>}]*$/, ''); l.p.hidden = !l.p.textContent.trim(); rola();
  }
  toca({ data, mimeType }) {
    const s = atob(data), n = s.length >> 1, taxa = +(/rate=(\d+)/.exec(mimeType || '')?.[1] || 24000), b = this.ctx.createBuffer(1, n, taxa), x = b.getChannelData(0);
    for (let i = 0; i < n; i++) { const v = s.charCodeAt(i * 2) | s.charCodeAt(i * 2 + 1) << 8; x[i] = (v > 32767 ? v - 65536 : v) / 32768; }
    const f = this.ctx.createBufferSource(); f.buffer = b; f.connect(this.saida); this.prox = Math.max(this.prox, this.ctx.currentTime + 0.06); f.start(this.prox); this.prox += b.duration;
    this.fontes.add(f); this.estado('A falar'); f.onended = () => { this.fontes.delete(f); this.verifica(); };
  }
  cala() { for (const f of this.fontes) { f.onended = null; try { f.stop(); } catch {} } this.fontes.clear(); this.prox = 0; this.estado('A ouvir'); }
  verifica() { if (this.fontes.size || this.fim) return; this.estado('A ouvir'); if (this.acaba) setTimeout(() => { if (!this.fontes.size) this.desliga(); }, 700); }
  async ferramentas(fs) {
    // só anotou dados: responde no fim do turno, para o agente continuar a falar se ficou calado
    const so = fs.every(f => f.name === 'captar'); if (!so) this.trata = true;
    const r = (await Promise.all(fs.map(async f => {
      const a = f.args || {}; let response = { ok: true }, extra = {};
      if (f.name === 'captar') { capta(a.campo, a.valor); extra = { scheduling: 'SILENT' }; if (so) { this.presos.push({ id: f.id, name: f.name, response }); return null; } }
      else if (f.name === 'terminar_chamada') { this.acaba = true; if (this.falou) extra = { scheduling: 'SILENT' }; setTimeout(() => this.verifica(), 4000); }
      else if (f.name === 'passar_a_pessoa') { this.passou = String(a.motivo || 'Pedido do cliente').slice(0, 200); this.acaba = true; if (this.falou) extra = { scheduling: 'SILENT' }; setTimeout(() => this.verifica(), 4000); }
      else {
        this.estado({ ver_vagas: 'A ver a agenda', consultar_documento: 'A procurar o documento', confirmar_codigo: 'A confirmar o código' }[f.name] || 'A registar');
        try { response = await pede('ferramenta', { id: this.id, nome: f.name, args: a }); } catch { response = { erro: 'o sistema não respondeu; oferece-te para anotar um recado' }; }
        if (f.name === 'consultar_documento' && response.codigo_enviado) pede('smsTeste', { id: this.id }).then(x => { if (x.sms && !this.fim) regista('SMS para o cliente (simulado)', x.sms); }).catch(() => {});
        if (response.frase) regista('Documento ' + response.numero, response.frase);
        else if (response.ok) regista({ marcacao: 'Marcação', pedido: 'Pedido', avaria: 'Avaria', recado: 'Recado' }[response.tipo] + ' ' + response.numero, response.resumo);
      }
      return { id: f.id, name: f.name, response, ...extra };
    }))).filter(Boolean);
    if (!this.fim && r.length) this.envia({ toolResponse: { functionResponses: r } });
  }
  escreve(t) { this.cala(); this.abertas = {}; this.diz('Cliente', t); this.abertas = {}; this.envia({ realtimeInput: { text: t } }); }
  corpo() { return { id: this.id, linhas: this.linhas.map(({ quem, texto, t }) => ({ quem, texto, t })), dados: this.dados.map(({ campo, valor }) => ({ campo, valor })) }; }
  guarda() { if (this.id && !this.fim) pede('guardar', this.corpo()).catch(() => {}); }
  async desliga(razao) {
    if (this.fim) return; this.fim = true; clearInterval(this.tique); this.cala(); this.ws?.close(); this.mic?.getTracks().forEach(t => t.stop()); this.ctx?.close().catch(() => {});
    if (razao) erro(razao);
    if (ch === this) { ch = null; botoes(false); $('estado').textContent = 'Chamada terminada'; }
    if (!this.id) return;
    if (this.linhas.length) { $('conversa').append(el('p', this.passou ? 'A chamada passou para uma pessoa da equipa (simulado).' : 'Chamada terminada', 's')); rola(); }
    const sem = $('sem-registo'); if (this.linhas.length) { sem.hidden = false; sem.textContent = 'A preparar o resumo…'; }
    try { const { resumo } = await pede('fechar', { ...this.corpo(), passou: !!this.passou, motivo: this.passou }); if (!ch) { sem.hidden = true; sem.textContent = 'O pedido registado e o resumo da chamada.'; if (resumo.texto) regista('Resumo', resumo.texto); if (resumo.resultado === 'Sem conversa' && !resumo.texto) sem.hidden = false; } }
    catch { sem.textContent = 'Não consegui guardar o resumo desta chamada.'; }
  }
}
function botoes(v) { if (v) document.querySelector('.fone').classList.remove('parado'); $('ligar-bt').lastElementChild.textContent = v ? 'Desligar' : 'Ligar agora'; $('ligar-bt').firstElementChild.textContent = v ? 'call_end' : 'call'; $('ligar-bt').className = v ? 'bt cai' : 'bt'; $('dica').textContent = v ? 'Fale normalmente. Pode interromper o agente.' : 'Chamada terminada. Prima "Ligar agora" para outra.'; $('escreve').hidden = !v; $('lema').hidden = v; for (const b of $('setores').children) b.disabled = v; for (const i of $('propria').elements) i.disabled = v; }
$('ligar-bt').onclick = async () => {
  if (ch) return ch.desliga();
  if (setor[0] === 'propria' && ($('p-nome').value.trim().length < 2 || $('p-factos').value.trim().length < 10)) return erro('Escreva o nome da empresa e o que o agente deve saber sobre ela.');
  escolhe(setor); if (innerWidth < 900) document.querySelector('.fone').scrollIntoView({ block: 'start' }); const c = ch = new Chamada(); botoes(true);
  try { await c.liga(); } catch (e) { if (!c.fim) { await c.desliga(); erro(e.message, true); $('estado').textContent = 'Pronto para atender'; } }
};
$('escreve').onsubmit = e => { e.preventDefault(); const t = $('texto').value.trim(); if (t && ch?.pronta) { $('texto').value = ''; ch.escreve(t); } };
$('propria').onsubmit = e => e.preventDefault();
addEventListener('pagehide', () => { if (ch?.id) { const c = ch; pede('fechar', { ...c.corpo(), passou: !!c.passou, motivo: c.passou }).catch(() => {}); } });

/* ---- onda: a voz do agente a azul claro, a do cliente a índigo ---- */
const tela = $('onda').getContext('2d'), nivel = a => { if (!a) return 0; const b = new Uint8Array(a.fftSize); a.getByteTimeDomainData(b); let m = 0; for (const v of b) m = Math.max(m, Math.abs(v - 128)); return m / 128; };
const barras = Array(16).fill(0);
(function desenha() {
  const s = nivel(ch?.saida), n = Math.max(s, nivel(ch?.entrada)); barras.push(n); barras.shift();
  tela.clearRect(0, 0, 184, 72); tela.fillStyle = s > 0.02 ? '#0099ff' : '#1f12bb';
  barras.forEach((v, i) => { const h = 5 + Math.min(1, v * 1.6) * 62; tela.beginPath(); tela.roundRect ? tela.roundRect(i * 11.5, 36 - h / 2, 6, h, 3) : tela.rect(i * 11.5, 36 - h / 2, 6, h); tela.fill(); });
  setTimeout(() => requestAnimationFrame(desenha), ch ? 45 : 250);
})();
escolhe(setor);
/* endereço próprio de uma empresa cliente: ./?e=<id> */
const cliente = new URLSearchParams(location.search).get('e');
if (cliente) pede('empresaPublica', { id: cliente }).then(e => {
  const s = ['empresa', e.nome, e.nome, 'Pergunte o que um cliente perguntaria.', e.oque, cliente], b = el('button', e.nome); b.type = 'button'; b.dataset.s = 'empresa'; b.onclick = () => escolhe(s);
  $('chama').textContent = 'Ligue para ' + e.nome;
  if (!ch) { $('setores').prepend(b); escolhe(s); }
}).catch(e => erro(e.message));
