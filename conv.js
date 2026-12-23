// Conversa em grupo por processo (jurídico da Vulp Air + pessoas do escritório responsável).
// - aba "Conversa" na ficha do processo;
// - tela "Conversas" com tudo o que tem mensagem nova ou cobrança em aberto;
// - "Mandar para o escritório": publicação, andamento, prazo ou custa vira mensagem, com data de retorno opcional;
// - aviso de mensagem nova no sistema (contador no menu, sino e aviso na tela). Sem e-mail.
// Depende de proto.js (window.VJP) e de VJ.conv (vj.js).
(() => {
  const { S, procs, list, esc, br, vazio, pode, toast, queue, modal, closeMod, externo } = window.VJP;
  const C = window.CONV = { msgs: [], lidas: {}, ate: '', ok: false, erro: '', filtro: 'novas', carregando: false };
  const byId = id => procs().find(p => p.id === id);
  const eu = () => S.me;
  const dataHora = t => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const diaTxt = t => { const d = new Date(t), h = new Date(); const ontem = new Date(h); ontem.setDate(h.getDate() - 1);
    return d.toDateString() === h.toDateString() ? 'Hoje' : d.toDateString() === ontem.toDateString() ? 'Ontem' : d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); };
  const hoje = () => new Date().toISOString().slice(0, 10);
  const nomeEsc = id => (window.VJP.ESC?.() || []).find(e => e.id === id)?.nome || '';
  // escreve quem tem "demandas" na matriz (admin, jurídico, escritório); o Visualizador só lê
  const podeEscrever = () => pode('demandas');

  // ---------- dados ----------
  function juntar(ms) {
    const m = new Map(C.msgs.map(x => [x.id, x]));
    ms.forEach(x => m.set(x.id, x));
    C.msgs = [...m.values()].sort((a, b) => a.at - b.at);
  }
  const msgsDe = pid => C.msgs.filter(m => m.proc === pid);
  const novasDe = pid => { const l = C.lidas[pid] || 0; return C.msgs.filter(m => m.proc === pid && m.at > l && m.by !== eu()).length; };
  const abertas = m => m.retorno && !m.resolvida;
  C.novas = () => C.msgs.filter(m => m.at > (C.lidas[m.proc] || 0) && m.by !== eu() && byId(m.proc)).length;
  C.novasDe = novasDe;
  C.cobrancas = () => C.msgs.filter(m => abertas(m) && byId(m.proc));

  async function carregar() {
    if (C.carregando || !window.VJ?.conv) return;
    C.carregando = true;
    try { const r = await VJ.conv.listar(); C.msgs = r.msgs; C.lidas = r.lidas; C.ate = r.ate; C.ok = true; C.erro = ''; }
    catch (e) { C.erro = e.message; console.error(e); }
    finally { C.carregando = false; queue(); }
  }
  // chega mensagem nova: atualiza a tela e avisa, se não for minha e eu não estiver com a conversa aberta
  function chegou(ms) {
    const antes = new Set(C.msgs.map(m => m.id));
    juntar(ms);
    const novas = ms.filter(m => !antes.has(m.id) && m.by !== eu());
    for (const m of novas.slice(-3)) {
      const p = byId(m.proc); if (!p) continue;
      if (S.open === m.proc && S.openTab === 'conversa' && document.visibilityState === 'visible') { marcarLida(m.proc); continue; }
      toast({ html: `<span class="tag hl">Mensagem</span> <b>${esc(m.nome)}</b>${m.org ? ' · ' + esc(m.org) : ''} em ${esc(p.numero)}` }, { label: 'Abrir', fn: () => abrir(m.proc) }, 'av');
    }
    queue();
  }
  async function puxar() {
    if (!C.ok) return carregar();
    try { const r = await VJ.conv.desde(C.ate); if (r.msgs.length) { C.ate = r.ate; chegou(r.msgs); } } catch (e) { console.warn('conversa', e.message); }
  }
  let lendo = {};
  function marcarLida(pid) {
    if (!novasDe(pid) && C.lidas[pid]) return;
    C.lidas[pid] = Date.now();
    clearTimeout(lendo[pid]); lendo[pid] = setTimeout(() => VJ.conv.lida(pid).catch(() => {}), 600);
  }
  function abrir(pid) { S.escOpen = null; S.open = pid; S.openTab = 'conversa'; window.VJP.renderDrawer(); document.body.style.overflow = 'hidden'; }
  C.abrir = abrir;

  // ---------- pedaços de tela ----------
  const REF = { publicacao: 'Publicação', andamento: 'Andamento', prazo: 'Prazo', custa: 'Custa' };
  function bolha(m) {
    const minha = m.by === eu();
    const atrasada = abertas(m) && m.retorno < hoje();
    const cob = m.retorno ? `<div class="cob ${m.resolvida ? 'ok' : atrasada ? 'err' : 'warn'}">${m.resolvida
      ? `Resolvido por ${esc(S.names[m.resolvidaPor] || 'alguém')} em ${dataHora(m.resolvida)}`
      : `Retorno até ${br(m.retorno)}${atrasada ? ' · atrasado' : ''}`}${podeEscrever() ? ` <button class="lnk" data-convres="${esc(m.id)}:${m.resolvida ? 0 : 1}">${m.resolvida ? 'Reabrir' : 'Marcar como resolvido'}</button>` : ''}</div>` : '';
    const ref = m.refTitulo ? `<div class="ref"><b>${esc(REF[m.tipo] || 'Item')} · ${esc(m.refTitulo)}</b>${m.refTexto ? `<span class="clip">${esc(m.refTexto)}</span>` : ''}</div>` : '';
    return `<div class="bub ${minha ? 'eu' : ''} ${m.org && m.org !== 'Vulp Air' ? 'ext' : ''}">${minha ? '' : `<span class="aut">${esc(m.nome || 'Alguém')}${m.org ? ` <i>${esc(m.org)}</i>` : ''}</span>`}${ref}${esc(m.texto)}${cob}<small>${new Date(m.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small></div>`;
  }
  function participantes(p) {
    const perfis = Object.entries(S.db.perfis || {});
    const vulp = perfis.filter(([, v]) => ['admin', 'juridico'].includes(v.papel)).map(([id]) => S.names[id]).filter(Boolean);
    const escp = p.esc ? perfis.filter(([, v]) => v.papel === 'escritorio' && v.esc === p.esc).map(([id]) => S.names[id]).filter(Boolean) : [];
    return { vulp, escp };
  }
  // aba "Conversa" da ficha do processo
  C.aba = p => {
    if (!C.ok) { carregar(); return `<section class="card">${C.erro ? vazio('Não deu para carregar a conversa', C.erro) : '<div class="skel" style="height:160px"></div>'}</section>`; }
    const ms = msgsDe(p.id); const { vulp, escp } = participantes(p);
    setTimeout(() => marcarLida(p.id), 0);
    let ult = ''; const corpo = ms.map(m => { const d = new Date(m.at).toDateString(); const sep = d !== ult ? `<div class="dia">${diaTxt(m.at)}</div>` : ''; ult = d; return sep + bolha(m); }).join('');
    const aviso = !p.esc ? `<div class="alert"><div><b>Processo sem escritório responsável.</b>Escolha o escritório no Resumo para que ele entre na conversa.</div></div>`
      : !escp.length ? `<div class="alert"><div><b>Ninguém do ${esc(nomeEsc(p.esc) || 'escritório')} tem acesso ainda.</b>As mensagens ficam guardadas e aparecem para eles no primeiro acesso. Convide em Escritórios › Pessoas.</div></div>` : '';
    const ab = ms.filter(abertas).length;
    return `${aviso}<section class="card conv">
      <div class="convhd"><div><b>Participantes</b><span class="sub">Vulp Air: ${esc(vulp.join(', ') || '–')}${p.esc ? ` · ${esc(nomeEsc(p.esc))}: ${esc(escp.join(', ') || 'ninguém com acesso')}` : ''}</span></div>${ab ? `<span class="tag warn">${ab} cobrança${ab > 1 ? 's' : ''} em aberto</span>` : ''}</div>
      <div class="chat" id="convlog">${corpo || '<p class="mini" style="margin:0">Nenhuma mensagem ainda. Escreva abaixo ou mande uma publicação, um andamento ou um prazo pela Linha do tempo.</p>'}</div>
      ${podeEscrever() ? `<form class="convform" data-convform="${esc(p.id)}"><textarea class="in" name="texto" required maxlength="4000" rows="2" placeholder="Escreva para ${S.db.perfis?.[eu()]?.papel === 'escritorio' ? 'o jurídico da Vulp Air' : 'o escritório'}… (Ctrl+Enter envia)"></textarea>
        <div class="convopts"><label class="mini">Pedir retorno até <input class="in" type="date" name="retorno" min="${hoje()}"></label><button class="btn p sm">Enviar</button></div></form>` : '<p class="mini" style="margin:10px 0 0">Seu perfil acompanha a conversa, sem escrever.</p>'}
    </section>`;
  };
  C.aposRender = () => { const l = document.getElementById('convlog'); if (l && !l.dataset.rolou) { l.scrollTop = l.scrollHeight; l.dataset.rolou = '1'; } };

  // Lista de conversas (tela Conversas e aba do escritório)
  C.lista = (o = {}) => {
    const porProc = new Map();
    C.msgs.forEach(m => { const p = byId(m.proc); if (!p || (o.esc && p.esc !== o.esc)) return; const x = porProc.get(m.proc) || { p, ult: null, n: 0, ab: 0, atr: 0 }; x.ult = m; x.n++; if (abertas(m)) { x.ab++; if (m.retorno < hoje()) x.atr++; } porProc.set(m.proc, x); });
    let L = [...porProc.values()].map(x => ({ ...x, novas: novasDe(x.p.id) }));
    if (o.filtro === 'novas') L = L.filter(x => x.novas); else if (o.filtro === 'cobrancas') L = L.filter(x => x.ab);
    L.sort((a, b) => (b.novas > 0) - (a.novas > 0) || b.atr - a.atr || b.ult.at - a.ult.at);
    if (!L.length) return vazio(o.filtro === 'novas' ? 'Nenhuma mensagem nova' : o.filtro === 'cobrancas' ? 'Nenhuma cobrança em aberto' : 'Nenhuma conversa ainda', 'As conversas começam na aba Conversa de cada processo.');
    return `<div class="list">${L.map(x => `<button class="item convit" data-convopen="${esc(x.p.id)}"><span class="av ${x.novas ? 'on' : ''}">${x.novas || ''}</span><div class="w"><b><span class="cnj">${esc(x.p.numero)}</span> · ${esc((x.p.parte || '').slice(0, 60))}</b><span class="sub"><b style="font-weight:600">${esc(x.ult.by === eu() ? 'Você' : x.ult.nome)}:</b> ${esc(x.ult.texto.slice(0, 140))}</span><span class="sub">${esc(nomeEsc(x.p.esc) || 'Sem escritório')} · ${dataHora(x.ult.at)} · ${x.n} mensage${x.n > 1 ? 'ns' : 'm'}</span></div>${x.atr ? `<span class="tag err">${x.atr} atrasada${x.atr > 1 ? 's' : ''}</span>` : x.ab ? `<span class="tag warn">${x.ab} em aberto</span>` : ''}</button>`).join('')}</div>`;
  };
  C.pagina = () => {
    if (!C.ok) carregar();
    const n = C.novas(), cb = C.cobrancas().length, f = C.filtro;
    const tab = (k, l, c) => `<button role="tab" aria-selected="${f === k}" data-convf="${k}">${l}<span class="c">${c}</span></button>`;
    const total = new Set(C.msgs.filter(m => byId(m.proc)).map(m => m.proc)).size;
    return `<div class="hd"><div><h1>Conversas</h1><p>Conversa em grupo de cada processo entre o jurídico da Vulp Air e o escritório responsável. Mensagens novas aparecem aqui e no sino.</p></div>${podeEscrever() ? '<div class="act"><button class="btn p" data-convnova>Nova conversa</button></div>' : ''}</div>
      <div class="tabsb" role="tablist">${tab('novas', 'Não lidas', n)}${tab('cobrancas', 'Cobranças em aberto', cb)}${tab('todas', 'Todas', total)}</div>
      <div class="card" style="padding:2px 20px">${C.ok ? C.lista({ filtro: f }) : '<div class="skel" style="height:120px;margin:16px 0"></div>'}</div>`;
  };
  // Avisos para o sino
  C.avisos = (viv = (t, l) => l, it = () => undefined) => {
    const A = []; const nv = viv('conv', C.msgs.filter(m => m.at > (C.lidas[m.proc] || 0) && m.by !== eu() && byId(m.proc))); const n = nv.length;
    if (n) A.push({ id: 'conv-' + n + '-' + (C.msgs[C.msgs.length - 1]?.id || ''), sev: 'warn', t: `${n} mensage${n > 1 ? 'ns' : 'm'} nova${n > 1 ? 's' : ''} nas conversas`, s: 'Entre o jurídico e os escritórios.', it: it('conv', nv), go: 'conversas', pf: 'novas' });
    const atr = viv('conv-atr', C.cobrancas().filter(m => m.retorno < hoje()));
    if (atr.length) A.push({ id: 'conv-atr-' + atr.map(m => m.id).sort().join('.'), sev: 'err', t: `${atr.length} cobrança${atr.length > 1 ? 's' : ''} sem retorno no prazo`, s: 'Passou a data de retorno combinada na conversa.', it: it('conv-atr', atr), go: 'conversas', pf: 'cobrancas' });
    return A;
  };

  // Botão "Mandar para o escritório"
  C.botao = (tipo, refId, pid, rot) => (rot = rot || (externo() ? 'Mandar para o jurídico' : 'Mandar para o escritório'), podeEscrever() && pid && byId(pid))
    ? `<button class="btn g sm" data-convenc="${esc(tipo)}|${esc(refId)}|${esc(pid)}">${rot}</button>` : '';
  const PERG = { publicacao: 'Viu esta publicação? Já providenciou?', andamento: 'Viu este andamento? Precisa de alguma providência?', prazo: 'Este prazo já foi cumprido?', custa: 'Esta custa já foi recolhida? Pode mandar o comprovante?' };
  const PERG_ESC = { publicacao: 'Sobre esta publicação: ', andamento: 'Sobre este andamento: ', prazo: 'Sobre este prazo: ', custa: 'Sobre esta custa: ' };
  function item(tipo, refId, pid) {
    const p = byId(pid);
    if (tipo === 'publicacao') { const x = list('pubs').find(z => z.id === refId); if (!x) return null;
      return { titulo: `${br(x.disp)} · ${x.tipo || 'Publicação'}${x.providencia ? ' · ' + x.providencia : ''}`, texto: (x.resumo ? x.resumo + '\n\n' : '') + (x.texto || '').slice(0, 1500) }; }
    if (tipo === 'prazo') { const z = list('prazos').find(q => q.id === refId); if (!z) return null; return { titulo: `${z.desc} · vence ${br(z.venc)}`, texto: '', retorno: z.venc }; }
    if (tipo === 'custa') { const c = window.VJP.custas().find(q => q.id === refId); if (!c) return null; return { titulo: `${c.descricao || 'Custa'} · ${window.VJP.brl(c.valor)} · ${c.status}`, texto: c.prazo ? 'Prazo fatal ' + br(c.prazo) : '', retorno: c.prazo || '' }; }
    if (tipo === 'andamento') { const [d, ...r] = String(refId).split('|'); return { titulo: `${br(d)} · ${r.join('|')}`, texto: '' }; }
    return p ? { titulo: p.numero, texto: '' } : null;
  }
  function abrirEnvio(tipo, refId, pid) {
    const it = item(tipo, refId, pid); const p = byId(pid);
    if (!it || !p) { toast('Não encontrei o item para mandar'); return; }
    const quem = externo() ? 'o jurídico da Vulp Air' : (nomeEsc(p.esc) || 'o escritório');
    modal(`Mandar para ${quem}`, `<form class="form" id="fConvEnc" data-tipo="${esc(tipo)}" data-ref="${esc(refId)}" data-proc="${esc(pid)}" style="grid-template-columns:1fr">
      <div class="ref"><b>${esc(REF[tipo] || 'Item')} · ${esc(it.titulo)}</b>${it.texto ? `<span class="clip" style="-webkit-line-clamp:6">${esc(it.texto)}</span>` : ''}</div>
      <p class="mini" style="margin:0">Vai para a conversa do processo <b>${esc(p.numero)}</b>${p.esc || externo() ? '' : ' (o processo ainda não tem escritório responsável: escolha no Resumo)'}.</p>
      <label class="f">Mensagem<textarea class="in" name="texto" required rows="3">${esc((externo() ? PERG_ESC : PERG)[tipo] || '')}</textarea></label>
      <label class="f">Pedir retorno até<input class="in" type="date" name="retorno" min="${hoje()}" value="${esc(it.retorno && it.retorno >= hoje() ? it.retorno : '')}"><span class="h">Fica como cobrança em aberto até alguém marcar como resolvida.</span></label>
      <button class="btn p">Enviar</button></form>`);
    C._enc = it;
  }

  // Nova conversa a partir da tela Conversas: escolhe o processo e escreve
  function abrirNova() {
    const L = procs().filter(p => !p.encerrado).sort((a, b) => String(a.numero).localeCompare(String(b.numero)));
    modal('Nova conversa', `<form class="form" id="fConvNova" style="grid-template-columns:1fr">
      <label class="f">Processo<input class="in" name="proc" list="dlConvProc" required placeholder="Número ou parte" autocomplete="off"><span class="h">${externo() ? 'Um dos processos do seu escritório.' : 'A mensagem vai para o escritório responsável pelo processo.'}</span></label>
      <datalist id="dlConvProc">${L.map(p => `<option value="${esc(p.numero)}">${esc((p.parte || '').slice(0, 60))}</option>`).join('')}</datalist>
      <label class="f">Mensagem<textarea class="in" name="texto" required rows="4" placeholder="Escreva para ${externo() ? 'o jurídico da Vulp Air' : 'o escritório'}"></textarea></label>
      <label class="f">Pedir retorno até<input class="in" type="date" name="retorno" min="${hoje()}"></label>
      <button class="btn p">Enviar</button></form>`);
  }
  async function enviar(o, botao) {
    if (botao) botao.disabled = true;
    try { const m = await VJ.conv.enviar(o); juntar([m]); C.lidas[o.proc] = Date.now(); VJ.conv.lida(o.proc).catch(() => {}); return true; }
    catch (e) { toast('Não foi possível enviar: ' + (e.message || e)); return false; }
    finally { if (botao) botao.disabled = false; }
  }

  // ---------- eventos ----------
  document.addEventListener('submit', async e => {
    const f = e.target;
    if (f.dataset.convform) {
      e.preventDefault(); const v = Object.fromEntries(new FormData(f)); if (!v.texto?.trim()) return;
      if (await enviar({ proc: f.dataset.convform, texto: v.texto.trim().slice(0, 4000), retorno: v.retorno || '' }, f.querySelector('button'))) {
        f.reset(); const l = document.getElementById('convlog'); if (l) delete l.dataset.rolou; queue(); window.VJP.renderDrawer(); C.aposRender();
      }
      return;
    }
    if (f.id === 'fConvNova') {
      e.preventDefault(); const v = Object.fromEntries(new FormData(f));
      const d = String(v.proc || '').replace(/\D/g, ''); const q = String(v.proc || '').trim().toLowerCase();
      const p = procs().find(x => d.length >= 7 && String(x.numero).split(' · ')[0].replace(/\D/g, '') === d) || procs().find(x => q && (x.parte || '').toLowerCase() === q);
      if (!p) { toast('Escolha um processo da lista'); return; }
      if (await enviar({ proc: p.id, texto: v.texto.trim().slice(0, 4000), retorno: v.retorno || '' }, f.querySelector('button'))) { closeMod(); abrir(p.id); queue(); }
      return;
    }
    if (f.id === 'fConvEnc') {
      e.preventDefault(); const v = Object.fromEntries(new FormData(f)); const it = C._enc || {};
      const ok = await enviar({ proc: f.dataset.proc, texto: v.texto.trim().slice(0, 4000), tipo: f.dataset.tipo, refId: f.dataset.ref, refTitulo: it.titulo, refTexto: (it.texto || '').slice(0, 2000), retorno: v.retorno || '' }, f.querySelector('button'));
      if (ok) { closeMod(); toast({ html: 'Enviado para a conversa do processo' }, { label: 'Ver conversa', fn: () => abrir(f.dataset.proc) }); queue(); }
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.matches('form[data-convform] textarea')) { e.preventDefault(); e.target.form.requestSubmit(); }
  });
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-convopen],[data-convf],[data-convenc],[data-convres],[data-convnova]'); if (!b) return;
    const d = b.dataset;
    if (b.hasAttribute('data-convnova')) { abrirNova(); return; }
    if (d.convopen) { abrir(d.convopen); return; }
    if (d.convf) { C.filtro = d.convf; queue(); return; }
    if (d.convenc) { e.stopPropagation(); const x = d.convenc.split('|'); abrirEnvio(x[0], x.slice(1, -1).join('|'), x[x.length - 1]); return; }   // o andamento leva '|' no meio
    if (d.convres) {
      const [id, sim] = d.convres.split(':'); b.disabled = true;
      try { juntar([await VJ.conv.resolver(id, sim === '1')]); queue(); window.VJP.renderDrawer(); } catch (er) { toast('Não foi possível: ' + er.message); }
    }
  });

  // ---------- início ----------
  window.addEventListener('vj:pronto', () => {
    carregar();
    VJ.conv.ouvir(m => chegou([m]));
    setInterval(puxar, 20000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') puxar(); });
  });
  // título da aba do navegador com o número de mensagens novas
  setInterval(() => { const n = C.ok ? C.novas() : 0; const t = 'Vulp Jus'; document.title = n ? `(${n}) ${t}` : t; }, 3000);
})();
