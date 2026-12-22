/* Endereço da função no Supabase. Não é segredo. */
window.CALL_AI = { api: 'https://eiqrxtbqrfzxoqanqanv.supabase.co/functions/v1/call-ai' };
if (location.hostname === 'localhost') window.CALL_AI.api = 'http://localhost:8092';
window.pede = async (acao, x = {}) => {
  let r; try { r = await fetch(window.CALL_AI.api, { method: 'POST', body: JSON.stringify({ acao, ...x }), keepalive: acao === 'desligar' }); }
  catch { throw new Error('Sem ligação ao servidor. Confirme a internet e tente de novo.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.erro || 'O servidor não respondeu.'), { estado: r.status });
  return d;
};
