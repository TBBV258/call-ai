/* Endereços e chave pública do Supabase. Não são segredo. */
window.CALL_AI = { api: 'https://eiqrxtbqrfzxoqanqanv.supabase.co/functions/v1/call-ai', auth: 'https://eiqrxtbqrfzxoqanqanv.supabase.co/auth/v1', chave: 'sb_publishable_C15kRoXZiqTyXW1q9tW0Kg_WJLNjoTV' };
if (location.hostname === 'localhost') Object.assign(window.CALL_AI, { api: 'http://localhost:8092', auth: 'http://localhost:8093/auth/v1' });
window.pede = async (acao, x = {}) => {
  let r; try { r = await fetch(window.CALL_AI.api, { method: 'POST', body: JSON.stringify({ acao, ...x }), keepalive: acao === 'desligar' }); }
  catch { throw new Error('Sem ligação ao servidor. Confirme a internet e tente de novo.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.erro || 'O servidor não respondeu.'), { estado: r.status });
  return d;
};
