/* entrada das empresas clientes, com conta própria; não usa as contas do Supabase Auth */
let sessao = JSON.parse(sessionStorage.getItem('conta') || 'null'), convite = null;
const equipa = (acao, x) => pede(acao, { sessao: sessao?.t, ...x });
const entrou = r => { sessao = { t: r.sessao, email: r.email }; sessionStorage.setItem('conta', JSON.stringify(sessao)); $('entrar').reset(); $('nova').reset(); };
function sair() {
  if (sessao) pede('contaSai', { sessao: sessao.t }).catch(() => {});
  sessao = null; sessionStorage.removeItem('conta'); $('senha').value = ''; mostra(false); limpa();
}
const envia = (form, faz) => { $(form).onsubmit = async e => { e.preventDefault(); $('msg').textContent = ''; const b = $(form).querySelector('button'); b.disabled = true; try { await faz(); } catch (f) { $('msg').textContent = f.message; } b.disabled = false; }; };
const troca = nova => { $('entrar').hidden = nova; $('nova').hidden = !nova; };
envia('entrar', async () => { entrou(await pede('contaEntra', { email: $('email').value.trim(), senha: $('senha').value })); await carrega(); });
envia('nova', async () => {
  if ($('nova1').value !== $('nova2').value) throw new Error('As duas palavras-passe não são iguais.');
  entrou(await pede('contaAtiva', { convite, senha: $('nova1').value })); convite = null; troca(false); await carrega();
});
$('sair').onclick = sair;
$('esqueci').onclick = () => { $('aviso').textContent = 'Peça à Walaka um link novo para escolher outra palavra-passe.'; };
/* o link de convite traz o código depois do #, que o navegador não envia a nenhum servidor */
async function arranca() {
  mostra(false);
  convite = new URLSearchParams(location.hash.slice(1)).get('convite');
  if (!convite) { if (sessao) carrega(); return; }
  history.replaceState(null, '', location.pathname);
  try { const c = await pede('contaConvite', { convite }); if (sessao) sair(); $('nova-para').textContent = `Conta de ${c.empresa}, com o email ${c.email}.`; $('nova-email').value = c.email; troca(true); $('nova1').focus(); }
  catch (e) { convite = null; $('msg').textContent = e.message; }
}
addEventListener('hashchange', () => { if (location.hash.includes('convite=')) arranca(); });
