{
const $=i=>document.getElementById(i),Rec=window.SpeechRecognition||window.webkitSpeechRecognition,syn=window.speechSynthesis;
let c=null,fimR=null,t0=0,tick=0,rec=null,mic=!!Rec,modo='',log=[],turno=0,vozes=[],aLigar=false;
const li=(r,novo)=>{const e=document.createElement('li');if(novo)e.className='new';r.forEach((x,i)=>{const n=document.createElement(i<2?'b':'span');n.textContent=x;e.append(n)});return e};
const item=r=>li([r.a,r.b,r.c,r.d],r.novo);
function desenha(d){
 $('orders').replaceChildren(...d.pedidos.map(item));$('visits').replaceChildren(...d.visitas.map(item));$('clients').replaceChildren(...d.clientes.map(item));
 $('cbs').hidden=!d.retornos.length;$('backs').replaceChildren(...d.retornos.map(item));
 if(!$('who').options.length)$('who').replaceChildren(...d.clientes.map(k=>new Option(k.a,k.tel)),new Option('Número novo, sem registo',d.novo))}
function linha(cls,txt){const p=document.createElement('p');p.className=cls;p.textContent=txt;$('log').append(p);$('log').scrollTop=1e6;return p}
const ESTADOS={speaking:'A Nália está a falar',listening:'A ouvir…',thinking:'A pensar…',waiting:'À espera da sua resposta','':'Pronta para atender'};
function estado(m){modo=m;$('phone').className=m;$('state').textContent=ESTADOS[m];$('cut').hidden=m!=='speaking'}
function sugere(l){$('chips').replaceChildren(...l.map(s=>{const b=document.createElement('button');b.textContent=s;b.onclick=()=>recebe(s);return b}))}
/* voz */
function carregaVozes(){
 if(!syn)return;
 vozes=syn.getVoices().filter(v=>/^pt/i.test(v.lang)).sort((a,b)=>/pt.PT/i.test(b.lang)-/pt.PT/i.test(a.lang));
 const o=vozes.map((v,i)=>new Option(`${v.name.replace(/Microsoft |Google /,'').split(' - ')[0]} (${/BR/i.test(v.lang)?'Brasil':'Portugal'})`,i));
 const era=$('voice').value;$('voice').replaceChildren(...o,new Option('Sem voz, só texto','x'));if([...$('voice').options].some(x=>x.value===era&&era))$('voice').value=era;
}
carregaVozes();if(syn){syn.onvoiceschanged=carregaVozes}
setTimeout(()=>{if(!vozes.length){carregaVozes();if(!vozes.length)$('msg').textContent='Este navegador não tem voz portuguesa. A Nália responde por texto. Experimente o Chrome ou o Edge.'}},2500);
function fala(txt,id){return new Promise(ok=>{
 const v=vozes[$('voice').value];
 if(!syn||!v){setTimeout(ok,500);return}
 syn.cancel();
 const partes=txt.match(/[^.!?]+[.!?]*/g).map(s=>s.trim()).filter(Boolean);let i=0;
 const prox=()=>{if(id!==turno||i>=partes.length)return ok();
  const s=partes[i++],u=new SpeechSynthesisUtterance(s);u.voice=v;u.lang=v.lang;let foi=false;
  const seg=()=>{if(!foi){foi=true;clearTimeout(g);prox()}};
  const g=setTimeout(()=>{syn.cancel();seg()},4000+s.length*130);
  u.onend=u.onerror=seg;window._u=u;syn.speak(u)};
 prox()})}
function paraMic(){const r=rec;rec=null;if(r){r.onresult=r.onend=r.onerror=null;try{r.abort()}catch{}}document.querySelector('#log .live')?.remove()}
function escuta(id){
 if(!mic){estado('waiting');return}
 const r=rec=new Rec();r.lang='pt-PT';r.interimResults=true;r.continuous=false;let final='',viva=null,erro='';
 r.onresult=e=>{let t='';for(const x of e.results)t+=x[0].transcript;final=t;viva=viva||linha('c live','');viva.textContent=t;$('log').scrollTop=1e6};
 r.onerror=e=>{erro=e.error};
 r.onend=()=>{if(rec!==r||id!==turno)return;rec=null;viva?.remove();
  if(final.trim())return recebe(final.trim());
  if(erro&&erro!=='no-speech'&&erro!=='aborted'){mic=false;estado('waiting');
   $('msg').textContent=erro==='network'?'O serviço de voz do navegador não respondeu. Continue por escrito ou com as sugestões.':erro==='audio-capture'?'Não encontrei um microfone. Continue por escrito ou com as sugestões.':'O microfone não está autorizado aqui. Continue por escrito, ou abra esta página no Chrome ou no Edge, autorize o microfone e ligue de novo.';return}
  pergunta('silencio')};
 try{r.start();estado('listening')}catch{mic=false;estado('waiting')}}
async function responde(r){
 const id=++turno;fimR=r.fim?r:null;
 for(const s of r.sms)linha('sms',s+' (SMS simulada)');
 desenha(r.dados);linha('a',r.diz);log.push(['Nália',r.diz]);estado('speaking');sugere(r.sugestoes);
 await fala(r.fala,id);
 if(id!==turno||!c)return;
 if(fimR){if(r.fim==='Passada a uma pessoa')linha('s','A chamada passou para Dércio, da equipa (simulado).');return termina(r.resumo)}
 escuta(id)}
/* envia um turno ao servidor; se entretanto a chamada acabou, a resposta é ignorada */
async function pergunta(acao,x={}){
 const id=++turno,de=c;estado('thinking');$('chips').replaceChildren();
 try{const r=await pede(acao,{id:c,...x});if(id===turno&&c===de)responde(r)}
 catch(e){if(id!==turno||c!==de)return;$('msg').textContent=e.message;if([404,409,429].includes(e.estado))return termina(null);estado('waiting');sugere(x.texto?[x.texto]:[])}}
function recebe(t){if(!c||fimR||modo==='thinking')return;paraMic();syn?.cancel();$('msg').textContent='';linha('c',t);log.push(['Cliente',t]);pergunta('dizer',{texto:t})}
const dur=()=>{const s=Math.floor((Date.now()-t0)/1e3);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
async function liga(){
 if(aLigar)return;aLigar=true;$('go').disabled=true;estado('thinking');
 $('msg').textContent='';$('log').replaceChildren();$('sum').hidden=true;log=[];mic=!!Rec;fimR=null;
 if(!Rec)$('msg').textContent='Este navegador não reconhece voz. Escreva ou use as sugestões, ou abra no Chrome ou no Edge.';
 if(!vozes.length)$('msg').textContent+=' Este navegador não tem voz portuguesa, por isso a Nália responde por texto.';
 /* alguns telemóveis só deixam falar se a voz começar no toque */
 if(syn){const u=new SpeechSynthesisUtterance(' ');u.volume=0;syn.speak(u)}
 try{const r=await pede('iniciar',{tel:$('who').value,equipa:$('team').value==='1'});
  c=r.id;t0=Date.now();tick=setInterval(()=>$('clock').textContent=dur(),500);ativo(true);responde(r)}
 catch(e){estado('');$('msg').textContent=e.message}
 aLigar=false;$('go').disabled=false}
function ativo(v){$('go').textContent=v?'Desligar':'Ligar';$('go').className=v?'on':'';for(const i of['text','send'])$(i).disabled=!v;for(const i of['who','team'])$(i).disabled=v}
function termina(r){
 turno++;paraMic();syn?.cancel();clearInterval(tick);const d=dur();c=null;fimR=null;
 linha('s','Chamada terminada, '+d);estado('');$('chips').replaceChildren();ativo(false);if(r)resumo(r,d)}
async function desliga(){
 if(!c)return;const id=c,f=fimR;termina(f?.resumo);if(f)return;
 try{const r=await pede('desligar',{id});if(!c){resumo(r.resumo,$('clock').textContent);desenha(r.dados)}}catch{}}
function resumo(r,d){
 const L=[['Resultado',r.resultado],['Cliente',`${r.quem}, ${r.tel}`],['Assunto',r.assunto],['Identidade',r.identidade],['O que foi feito',r.feito.join('. ')||'Nada foi registado'],['Passo seguinte',r.seguinte],['Duração',d]];
 const h=document.createElement('h3'),dl=document.createElement('dl'),w=document.createElement('div'),b=document.createElement('button');
 h.textContent='Resumo da chamada';for(const[a,x]of L){const p=document.createElement('dt'),q=document.createElement('dd');p.textContent=a;q.textContent=x;dl.append(p,q)}
 b.textContent='Copiar resumo e conversa';b.onclick=async()=>{const t=L.map(x=>x.join(': ')).join('\n')+'\n\n'+log.map(x=>x.join(': ')).join('\n');try{await navigator.clipboard.writeText(t);b.textContent='Copiado'}catch{b.textContent='Não foi possível copiar'}};
 w.append(b);$('sum').replaceChildren(h,dl,w);$('sum').hidden=false}
$('go').onclick=()=>c?desliga():liga();
$('cut').onclick=()=>{const id=++turno;syn?.cancel();if(fimR)return desliga();escuta(id)};
$('type').onsubmit=e=>{e.preventDefault();const t=$('text').value.trim();if(t&&c&&!fimR&&modo!=='thinking'){$('text').value='';recebe(t)}};
addEventListener('pagehide',()=>{syn?.cancel();if(c&&!fimR)pede('desligar',{id:c}).catch(()=>{})});
pede('dados').then(desenha).catch(e=>$('msg').textContent=e.message);
}
