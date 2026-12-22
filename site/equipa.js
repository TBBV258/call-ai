const $ = i => document.getElementById(i), cria = (t, txt) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; return e; };
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
let cod = sessionStorage.getItem('equipa') || '';
const quando = d => new Date(d).toLocaleString('pt-PT', { timeZone: 'Africa/Maputo', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
function texto(c) {
  const q = c.resumo;
  return [`Chamada de ${quando(c.inicio)}, duração ${mmss(c.duracao)}`, `Cliente: ${q.quem}, ${q.tel}`, `Resultado: ${q.resultado}`, `Assunto: ${q.assunto}`, `Identidade: ${q.identidade}`, `O que foi feito: ${q.feito.join('. ') || 'Nada foi registado'}`, `Passo seguinte: ${q.seguinte}`, '', ...c.linhas.map(l => `[${mmss(l.t)}] ${l.quem}: ${l.texto}`)].join('\r\n');
}
function chamada(c) {
  const e = cria('li'), h = cria('div'), b = cria('div'), v = cria('button', 'Ver transcrição'), d = cria('button', 'Descarregar'), x = cria('button', 'Apagar'), q = c.resumo;
  h.className = 'cab'; b.className = 'bt'; h.append(cria('b', q.quem), cria('span', `${quando(c.inicio)}, ${mmss(c.duracao)}`));
  let tr = null, certeza = false;
  v.onclick = () => { if (tr) { tr.remove(); tr = null; v.textContent = 'Ver transcrição'; return; } tr = cria('div'); tr.className = 'tr'; for (const l of c.linhas) { const p = cria('p'); p.append(cria('b', `${mmss(l.t)} ${l.quem}: `), l.texto); tr.append(p); } e.append(tr); v.textContent = 'Fechar'; };
  d.onclick = () => { const a = cria('a'), u = URL.createObjectURL(new Blob(['\ufeff' + texto(c)], { type: 'text/plain' })); a.href = u; a.download = `chamada-${c.inicio.slice(0, 16).replace(/\D/g, '')}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  x.onclick = async () => { if (!certeza) { certeza = true; x.textContent = 'Apagar mesmo?'; setTimeout(() => { certeza = false; x.textContent = 'Apagar'; }, 3000); return; } try { await pede('equipaApaga', { codigo: cod, id: c.id }); e.remove(); } catch (f) { $('msg').textContent = f.message; } };
  b.append(v, d, x); e.append(h, cria('span', `${c.aberta ? 'A decorrer' : q.resultado}. ${q.assunto}.`), ...(q.feito.length ? [cria('p', q.feito.join('. '))] : []), b); return e;
}
async function carrega() {
  $('msg').textContent = '';
  try {
    const l = await pede('equipaLista', { codigo: cod }); sessionStorage.setItem('equipa', cod);
    $('entrar').hidden = true; $('lista').hidden = false; $('calls').replaceChildren(...(l.length ? l.map(chamada) : [cria('li', 'Ainda não há chamadas.')]));
  } catch (e) { if (e.estado === 401) sair(); $('msg').textContent = e.message; }
}
function sair() { cod = ''; sessionStorage.removeItem('equipa'); $('entrar').hidden = false; $('lista').hidden = true; $('calls').replaceChildren(); $('cod').value = ''; }
$('entrar').onsubmit = e => { e.preventDefault(); cod = $('cod').value.trim(); carrega(); };
$('atualiza').onclick = carrega; $('sair').onclick = sair;
if (cod) carrega();
