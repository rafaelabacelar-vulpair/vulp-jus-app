// Indicadores do jurídico (tela "Indicadores") e aba "Resultado" na ficha do processo.
// Depende das funções globais de proto.js (S, procs, list, esc, brl, mi, br, vazio, pode, toast, queue) e de VJ.fin (vj.js).
(() => {
  const { S, procs, list, esc, brl, mi, br, vazio, pode, toast, queue, render, custas, totais } = window.VJP;
  const UF_TR = {
    8: ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SE','SP','TO'],
    5: ['RJ','SP','MG','RS','BA','PE','CE','PA','PR','DF','AM','SC','PB','RO','SP','MA','ES','GO','AL','SE','RN','PI','MT','MS'],
  };
  const UFS = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'];
  const ESF = { civel: 'Cível', trabalhista: 'Trabalhista' };
  const ROT_REC = { acordo: 'Acordo', alvara: 'Alvará', penhora: 'Penhora', pagamento_direto: 'Pagamento direto', outro: 'Outro' };
  const ROT_PAG = { condenacao: 'Condenação', honorarios_sucumbencia: 'Honorários de sucumbência', deposito_recursal: 'Depósito recursal convertido', custas_finais: 'Custas finais', acordo: 'Acordo', outro: 'Outro' };
  const AJ = { recebida: 'Recebida', em_analise: 'Em análise', ajuizada: 'Ajuizada', acordo_extrajudicial: 'Acordo extrajudicial', descartada: 'Descartada' };

  const esfera = p => String(p.tribunal || '').startsWith('5.') ? 'trabalhista' : 'civel';
  const ufDe = p => p.uf || (() => { const [s, t] = String(p.tribunal || '').split('.').map(Number); return (UF_TR[s] || [])[t - 1] || ''; })();
  const causaDe = p => (p.causaPedir || '').trim() || p.assuntos?.[0]?.nome || 'Sem classificação';
  const op = (v, l) => l.map(([k, x]) => `<option value="${esc(k)}" ${v === k ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const soma = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);

  const F = window.IND = { dados: null, carregando: false, erro: '', ano: String(new Date().getFullYear()), esfera: '' };
  function carregar(forcar) {
    if (F.carregando || (F.dados && !forcar)) return;
    F.carregando = true;
    VJ.fin.listar().then(d => { F.dados = d; F.erro = ''; }).catch(e => { F.erro = e.message; })
      .finally(() => { F.carregando = false; queue(); });
  }
  const noAno = d => !F.ano || String(d || '').startsWith(F.ano);
  // Valor perdido de um processo (Vulp ré), como definido pelo jurídico em 14/12/2026:
  // condenação atualizada + custas pagas no processo (inclui recursos) + honorários de sucumbência e demais pagamentos.
  // Acordos ficam à parte. Lê o histórico: custas já cadastradas e condenação registrada na ficha.
  function perdaDe(p, pagsDoProc, custasDoProc) {
    const pagos = soma(pagsDoProc.filter(g => g.tipo !== 'acordo'), g => g.valor);
    const pagouCond = pagsDoProc.some(g => g.tipo === 'condenacao');
    const cond = !pagouCond && p.condenacao > 0 && (p.encerrado || p.transito) ? (p.v?.total || p.condenacao) : 0;
    const cus = soma(custasDoProc, c => c.valor);
    return { pagos, cond, cus, total: pagos + cond + cus };
  }
  const naEsfera = p => !F.esfera || esfera(p) === F.esfera;

  // ------------------------------------------------------------ tela Indicadores
  window.vInd = function vInd() {
    if (!F.dados) carregar();
    const anos = [...new Set([String(new Date().getFullYear()), ...(F.dados ? [...F.dados.rec.map(r => r.recebido_em), ...F.dados.pag.map(g => g.pago_em)] : []), ...list('dividas').map(d => d.recebida)]
      .map(d => String(d || '').slice(0, 4)).filter(Boolean))].sort().reverse();
    const filtros = `<div style="display:flex;gap:10px;flex-wrap:wrap"><select data-indano aria-label="Período">${op(F.ano, [['', 'Todo o período'], ...anos.map(a => [a, a])])}</select><select data-indesf aria-label="Esfera">${op(F.esfera, [['', 'Cível e trabalhista'], ['civel', 'Cível'], ['trabalhista', 'Trabalhista']])}</select></div>`;
    const topo = `<div class="hd"><div><h1>Indicadores</h1><p>Contingência passiva e ativa, ajuizamentos, valores recuperados e perdidos, causas de pedir e perda por estado.</p></div>${filtros}</div>`;
    if (F.erro) return topo + `<div class="card">${vazio('Não foi possível carregar os indicadores', esc(F.erro))}</div>`;
    if (!F.dados) return topo + `<div class="card">${vazio('Carregando indicadores', 'Só um instante.')}</div>`;

    const P = procs();
    const byId = Object.fromEntries(P.map(p => [p.id, p]));
    // apensos (execução provisória, recursos...) somam no processo principal
    const raiz = id => byId[id]?.principal && byId[byId[id].principal] ? byId[id].principal : id;
    // recebimento de acordo ainda sem processo: conta como cível até ser ligado
    const esfR = r => r.processo_id && byId[r.processo_id] ? esfera(byId[r.processo_id]) : 'civel';
    const rec = F.dados.rec.filter(r => noAno(r.recebido_em) && (r.processo_id ? byId[r.processo_id] && byId[r.processo_id].polo === 'ativo' : true) && (!F.esfera || esfR(r) === F.esfera));
    const pag = F.dados.pag.filter(g => noAno(g.pago_em) && byId[g.processo_id] && naEsfera(byId[g.processo_id]) && byId[g.processo_id].polo === 'passivo');
    const perdas = pag.filter(g => g.tipo !== 'acordo'), acordos = pag.filter(g => g.tipo === 'acordo');
    // parcelas de acordo pagas já chegam aqui como recebimentos (o banco cria um para cada parcela paga)
    // de quem é o dinheiro: a marcação do recebimento (herdada do acordo ou do processo). Cristina fica fora do balanço.
    const titR = r => r.titular || (byId[r.processo_id]?.marca ? 'cristina' : 'vulp');
    const recVulp = rec.filter(r => titR(r) === 'vulp'), recCed = rec.filter(r => titR(r) !== 'vulp');
    const div = list('dividas').filter(d => noAno(d.recebida));
    const aj = div.filter(d => d.aj === 'ajuizada');

    // 0. Contingência por posição (reunião de 16/12): a mesma classificação lida ao contrário conforme a Vulp é ré ou autora.
    const t = totais();
    const linhaC = (rot, expl, v, n, pf, aba, cor) => `<button class="item" style="width:100%;text-align:left;background:none;border:0;cursor:pointer" data-go="processos" data-aba="${aba}" data-pf="${pf}"><i style="width:10px;height:10px;border-radius:3px;background:${cor};flex:none"></i><div class="w"><b>${rot}</b><span class="sub">${expl}</span></div><span class="n" style="text-align:right"><span class="num">${mi(v)}</span><span class="sub">${n} processo${n === 1 ? '' : 's'}</span></span></button>`;
    const nP = k => P.filter(p => p.polo === 'passivo' && !p.encerrado && !p.principal && p.prog === k).length;
    const s0 = `<section class="sect"><h2>Contingência: passiva e ativa</h2>
      <p class="mini" style="margin:-4px 0 12px">Provável, possível e remoto querem dizer coisas opostas conforme a posição da Vulp. Ré: a chance de perder (é a provisão). Autora: a chance de receber. Processos encerrados e vinculados ficam fora; os vinculados contam no principal.</p>
      <div class="grid g12" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
        <div class="card"><h3>Passiva · Vulp ré <span class="mini" style="font-weight:400">o que pode sair</span></h3><div class="list">
          ${linhaC('Provável', 'chance alta de perda · entra na provisão', t.prov, nP('provavel'), 'prog:provavel', 'passivo', '#b42318')}
          ${linhaC('Possível', 'perda possível · divulgar em nota explicativa', t.poss, nP('possivel'), 'prog:possivel', 'passivo', '#e0a100')}
          ${linhaC('Remoto', 'grande chance de a Vulp ganhar · sem provisão', t.rem, nP('remoto'), 'prog:remoto', 'passivo', '#176b42')}
          ${linhaC('Sem prognóstico', 'a classificar', t.sem, t.semN, 'prog:sem', 'passivo', '#a9bcc3')}</div></div>
        <div class="card"><h3>Ativa · Vulp autora <span class="mini" style="font-weight:400">o que pode entrar</span></h3><div class="list">
          ${linhaC('Provável', 'recuperação total provável', t.aProv, t.aN.provavel, 'prog:provavel;tit:Vulp Air', 'ativo', '#176b42')}
          ${linhaC('Possível', '1 a 50% de chance de reverter', t.aPoss, t.aN.possivel, 'prog:possivel;tit:Vulp Air', 'ativo', '#e0a100')}
          ${linhaC('Remoto', 'recuperação improvável · grande chance de perder', t.aRem, t.aN.remoto, 'prog:remoto;tit:Vulp Air', 'ativo', '#a9bcc3')}
          ${linhaC('Sem classificação', 'a classificar', t.aSem, t.aSemN, 'prog:sem;tit:Vulp Air', 'ativo', '#d3dde1')}</div>
          <p class="mini" style="margin:8px 0 0">Sem os créditos da Cristina (${mi(t.recC)}), que ficam fora do balanço da Vulp.</p></div>
      </div></section>`;

    // 1. Recebidos para ajuizamento
    const podeDiv = pode('dividas') && !window.VJP.externo();   // a planilha de débitos é do financeiro/jurídico da Vulp Air
    const btnImp = podeDiv ? `<label class="btn p sm" style="cursor:pointer">Importar planilha de débitos<input type="file" accept=".xlsx,.xls" data-impdeb multiple hidden></label>` : '';
    const s1 = `<section class="sect"><div style="display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;margin:0 0 24px"><h2 style="margin:0">1. Recebidos do financeiro para ajuizamento</h2>${btnImp}</div>
      <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <div class="kpi" style="cursor:default"><span>Recebidos</span><b>${div.length}</b><small>${mi(soma(div, d => d.total || d.valor))} em débitos atualizados</small></div>
        <div class="kpi" style="cursor:default"><span>Em análise</span><b>${div.filter(d => d.aj === 'em_analise' || d.aj === 'recebida').length}</b><small>ainda sem decisão</small></div>
        <div class="kpi" style="cursor:default"><span>Ajuizados</span><b>${aj.length}</b><small>${div.length ? Math.round(aj.length / div.length * 100) : 0}% dos recebidos</small></div>
        <div class="kpi" style="cursor:default"><span>Acordo ou descarte</span><b>${div.filter(d => d.aj === 'acordo_extrajudicial' || d.aj === 'descartada').length}</b><small>resolvidos sem ação</small></div>
      </div>
      ${div.length ? `<div class="card" style="padding:0"><table><thead><tr><th>Recebido em</th><th>Cliente</th><th class="n">Principal</th><th class="n">Total do débito</th><th>Última atualização</th><th>Etapa</th></tr></thead><tbody>${div.sort((a, b) => String(b.recebida).localeCompare(String(a.recebida))).slice(0, 30).map(d => `<tr><td>${br(d.recebida)}</td><td><span class="ell">${esc(d.cliente)}</span><span class="sub">${esc([d.doc, d.filial].filter(Boolean).join(' · '))}</span></td><td class="n num">${mi(d.valor)}</td><td class="n num">${d.total ? mi(d.total) : '–'}</td><td>${d.calculo ? `cálculo de ${br(d.calculo)}` : '–'}${d.importacoes > 1 ? `<span class="sub">${d.importacoes} versões da planilha</span>` : ''}</td><td>${podeDiv ? `<select data-ajsel="${esc(d.id)}" aria-label="Etapa de ${esc(d.cliente)}">${op(d.aj, Object.entries(AJ))}</select>` : esc(AJ[d.aj] || d.aj)}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="card">${vazio('Nenhum envio do financeiro no período', 'Importe aqui a Planilha de Débitos que o financeiro envia. Cada cliente entra uma vez; reimportar a planilha atualizada só atualiza os valores.')}</div>`}</section>`;

    // 2. Valor recuperado
    const s2 = `<section class="sect"><h2>2. Valor recuperado (Vulp autora)</h2>
      <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        <div class="kpi inv" style="cursor:default"><span>Recuperado pela Vulp Air</span><b>${mi(soma(recVulp, r => r.valor))}</b><small>${new Set(recVulp.map(r => r.processo_id).filter(Boolean)).size} processos com recebimento${recVulp.some(r => !r.processo_id) ? ` · ${mi(soma(recVulp.filter(r => !r.processo_id), r => r.valor))} de acordos ainda sem processo` : ''}</small></div>
        <div class="kpi" style="cursor:default"><span>Cível · trabalhista</span><b style="font-size:20px">${mi(soma(recVulp.filter(r => esfR(r) === 'civel'), r => r.valor))} · ${mi(soma(recVulp.filter(r => esfR(r) === 'trabalhista'), r => r.valor))}</b><small>dinheiro efetivamente recebido</small></div>
        <div class="kpi" style="cursor:default"><span>Cristina (antiga dona)</span><b>${mi(soma(recCed, r => r.valor))}</b><small>recebido em processos e acordos dela: fora do balanço da Vulp</small></div>
      </div></section>`;

    // 3. Ranking da causa de pedir (Vulp ré)
    const rank = esf => {
      const g = {}; P.filter(p => p.polo === 'passivo' && !p.principal && esfera(p) === esf && causaDe(p) !== 'Sem classificação').forEach(p => { const c = causaDe(p); (g[c] ??= { n: 0, v: 0 }); g[c].n++; g[c].v += p.v?.total || 0; });
      const L = Object.entries(g).sort((a, b) => b[1].n - a[1].n || b[1].v - a[1].v).slice(0, 10); const mx = L[0]?.[1].n || 1;
      return `<div class="card" style="padding:0"><h3 style="padding:16px 20px 0">${ESF[esf]}</h3>${L.length ? `<table><thead><tr><th>Causa de pedir</th><th class="n">Processos</th><th class="n">Em risco</th></tr></thead><tbody>${L.map(([c, x]) => `<tr><td>${esc(c)}<div style="height:6px;border-radius:3px;background:#5adce8;margin-top:6px;width:${Math.max(4, Math.round(x.n / mx * 100))}%"></div></td><td class="n">${x.n}</td><td class="n num">${mi(x.v)}</td></tr>`).join('')}</tbody></table>` : vazio('Sem processos')}</div>`;
    };
    const semClass = P.filter(p => p.polo === 'passivo' && !p.principal && causaDe(p) === 'Sem classificação').length;
    const s3 = `<section class="sect"><h2>3. Ranking da causa de pedir (Vulp ré)</h2>
      <p class="mini" style="margin:-4px 0 10px">Vem dos assuntos que o tribunal registrou no DataJud. O jurídico pode ajustar na ficha do processo, aba Resultado.${semClass ? ` ${semClass} processo(s) ainda sem classificação: o robô completa ao passar pela carteira.` : ''}</p>
      <div class="grid g12" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">${(!F.esfera || F.esfera === 'trabalhista' ? rank('trabalhista') : '')}${(!F.esfera || F.esfera === 'civel' ? rank('civel') : '')}</div></section>`;

    // 4. Valor perdido
    const cus = custas().filter(c => c.paga && c.tipo !== 'deposito_recursal' && c.proc && byId[c.proc] && byId[c.proc].polo === 'passivo' && naEsfera(byId[c.proc]) && noAno(c.pagamento || c.data));
    const passivos = P.filter(p => p.polo === 'passivo' && !p.principal && naEsfera(p));
    const perdaProc = passivos.map(p => ({ p, ...perdaDe(p, perdas.concat(acordos).filter(g => raiz(g.processo_id) === p.id), cus.filter(c => raiz(c.proc) === p.id)) }))
      .map(x => (!F.ano || x.pagos || x.cus || (x.cond && String(x.p.transito || '').startsWith(F.ano))) ? x : { ...x, cond: 0, total: x.pagos + x.cus })
      .filter(x => x.total > 0);
    const tot = soma(perdaProc, x => x.total);
    const porEsf = e => soma(perdaProc.filter(x => esfera(x.p) === e), x => x.total);
    const s4 = `<section class="sect"><h2>4. Valor perdido</h2>
      <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        <div class="kpi inv" style="cursor:default"><span>Perdido</span><b>${mi(tot)}</b><small>${perdaProc.length} processos · condenação atualizada ${mi(soma(perdaProc, x => x.cond))} · custas ${mi(soma(perdaProc, x => x.cus))} · sucumbência e outros ${mi(soma(perdaProc, x => x.pagos))}</small></div>
        <div class="kpi" style="cursor:default"><span>Cível · trabalhista</span><b style="font-size:20px">${mi(porEsf('civel'))} · ${mi(porEsf('trabalhista'))}</b><small>por esfera</small></div>
        <div class="kpi" style="cursor:default"><span>Pago em acordos</span><b>${mi(soma(acordos, g => g.valor))}</b><small>fora do valor perdido</small></div>
      </div>
      <p class="mini">Soma a condenação atualizada (com os honorários de sucumbência informados em %), as custas pagas no processo e as dos processos vinculados. Depósito recursal fica fora: é abatido da condenação. As custas vêm das guias já cadastradas; a condenação, da ficha do processo quando ele está encerrado ou transitado.</p></section>`;

    // 5. Valor médio de perda por estado (só processos com perda)
    const porUf = {};
    perdaProc.forEach(x => { const u = ufDe(x.p) || '–'; const o = (porUf[u] ??= { n: 0, tot: 0 }); o.n++; o.tot += x.total; });
    const ufL = Object.entries(porUf).sort((a, b) => b[1].tot / b[1].n - a[1].tot / a[1].n);
    const s5 = `<section class="sect"><h2>5. Valor médio de perda por estado</h2>
      ${ufL.length ? `<div class="card" style="padding:0"><table><thead><tr><th>UF</th><th class="n">Processos com perda</th><th class="n">Total perdido</th><th class="n">Média por processo</th></tr></thead><tbody>${ufL.map(([u, x]) => `<tr><td><b>${esc(u)}</b></td><td class="n">${x.n}</td><td class="n num">${mi(x.tot)}</td><td class="n num"><b>${mi(x.tot / x.n)}</b></td></tr>`).join('')}</tbody></table></div>
      <p class="mini" style="margin-top:8px">Considera só os processos em que a Vulp pagou algum valor.</p>`
        : `<div class="card">${vazio('Ainda sem perdas no período', 'As custas pagas entram sozinhas; condenações e sucumbência são lançadas na ficha do processo, aba Resultado.')}</div>`}</section>`;

    return topo + s0 + s1 + s2 + s3 + s4 + s5;
  };

  // ------------------------------------------------------------ aba "Resultado" na ficha
  window.finHTML = function finHTML(p, ro) {
    if (!F.dados) { carregar(); return `<section class="card">${vazio('Carregando', 'Só um instante.')}</section>`; }
    const ativo = p.polo === 'ativo';
    const tab = ativo ? 'recebimentos' : 'pagamentos';
    const L = (ativo ? F.dados.rec : F.dados.pag).filter(x => x.processo_id === p.id);
    const pd = ativo ? null : perdaDe(p, L, custas().filter(c => c.paga && c.proc === p.id));
    const total = ativo ? soma(L, x => x.valor) : pd.total;
    const hoje = new Date().toISOString().slice(0, 10);
    const form = ro ? '' : `<section class="card"><h3>${ativo ? 'Lançar recebimento' : 'Lançar pagamento'}</h3><form class="form" id="fFin" data-tab="${tab}" data-proc="${esc(p.id)}">
      <label class="f">Data<input name="data" type="date" required value="${hoje}"></label>
      <label class="f">Valor (R$)<input name="valor" type="number" step="0.01" min="0.01" required></label>
      <label class="f">${ativo ? 'Origem' : 'Tipo'}<select name="tipo">${op(ativo ? 'alvara' : 'condenacao', Object.entries(ativo ? ROT_REC : ROT_PAG))}</select></label>
      <label class="f">Observação<input name="nota" placeholder="Ex.: guia, alvará, número do comprovante"></label>
      <button class="btn p">Lançar</button></form></section>`;
    const lista = `<section class="card" style="padding:2px 20px"><div class="list">${L.length ? L.map(x => `<div class="item"><div class="w"><b>${esc((ativo ? ROT_REC[x.origem] : ROT_PAG[x.tipo]) || '')}</b><span class="sub">${br(ativo ? x.recebido_em : x.pago_em)}${x.nota ? ' · ' + esc(x.nota) : ''}</span></div><span class="num">${brl(+x.valor)}</span>${ro ? '' : `<button class="btn t sm" data-findel="${tab}:${esc(x.id)}" aria-label="Apagar lançamento">Apagar</button>`}</div>`).join('') : vazio(ativo ? 'Nenhum recebimento lançado' : 'Nenhum pagamento lançado', ativo ? 'Lance cada valor efetivamente recebido.' : 'Lance aqui o que foi pago de condenação e de honorários de sucumbência. As custas pagas entram sozinhas, pela tela Custas.')}</div></section>`;
    const assuntos = (p.assuntos || []).map(a => a.nome);
    const classif = `<section class="card"><h3>Classificação para os indicadores</h3><form class="form" id="fClassif" data-proc="${esc(p.id)}"><fieldset ${ro ? 'disabled' : ''} style="display:contents">
      <label class="f">Causa de pedir<input name="causa" list="dlAssuntos" value="${esc(p.causaPedir || '')}" placeholder="${esc(assuntos[0] || 'Ex.: horas extras, negativação indevida')}"><datalist id="dlAssuntos">${assuntos.map(a => `<option value="${esc(a)}">`).join('')}</datalist></label>
      <label class="f">UF<select name="uf">${op(p.uf || '', [['', ufDe(p) ? `Automática (${ufDe(p)})` : 'Automática'], ...UFS.map(u => [u, u])])}</select></label>
      <label class="f">Trânsito em julgado<input name="transito" type="date" value="${esc(p.transito || '')}"></label>
      <label class="f" style="flex-direction:row;align-items:center;gap:8px"><input name="encerrado" type="checkbox" ${p.encerrado ? 'checked' : ''}> Processo encerrado</label>
      ${ro ? '' : '<button class="btn g">Salvar classificação</button>'}</fieldset></form>
      <p class="mini" style="margin:8px 0 0">${assuntos.length ? `Assuntos no DataJud: ${esc(assuntos.join('; '))}.` : 'O DataJud ainda não trouxe os assuntos deste processo.'} O trânsito em julgado é preenchido sozinho quando o tribunal registra o movimento.</p></section>`;
    const kpi = `<section class="kpi inv" style="cursor:default"><span>${ativo ? 'Recuperado' : 'Perdido'}</span><b style="font-size:28px;line-height:34px">${brl(total)}</b><small>${ativo ? `${L.length} lançamento(s)` : `condenação ${brl(pd.cond)} · custas pagas ${brl(pd.cus)} · lançamentos ${brl(pd.pagos)}`}</small></section>`;
    return kpi + form + lista + classif;
  };

  // ------------------------------------------------------------ importação da Planilha de Débitos
  let xlsxCarregando = null;
  const carregarXlsx = () => window.XLSX ? Promise.resolve() : (xlsxCarregando ??= new Promise((ok, erro) => {
    const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    sc.onload = ok; sc.onerror = () => erro(new Error('não foi possível carregar o leitor de planilhas')); document.head.appendChild(sc);
  }));
  const norm = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
  const dataISO = v => v instanceof Date ? new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
    : typeof v === 'number' ? new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10)
    : /^\d{2}\/\d{2}\/\d{4}$/.test(String(v || '').trim()) ? String(v).trim().split('/').reverse().join('-') : null;
  const numero = v => typeof v === 'number' ? v : (v == null || v === '' ? null : parseFloat(String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')));
  function lerPlanilhaDebitos(wb) {
    const nome = wb.SheetNames.find(n => norm(n).includes('ATUALIZACAO DE DEBITOS')) || wb.SheetNames.find(n => {
      const r = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true }); return r.some(l => l.some(c => norm(c) === 'TOTAL DO DEBITO'));
    });
    if (!nome) throw new Error('não encontrei a aba ATUALIZAÇÃO DE DÉBITOS');
    const L = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null });
    const campo = rot => { for (const l of L) { const i = l.findIndex(c => norm(c) === rot); if (i >= 0) for (let j = i + 1; j < l.length; j++) if (l[j] !== null && l[j] !== '') return l[j]; } return null; };
    const pct = v => { const n = numero(v); return n == null ? null : (Math.abs(n) <= 1 ? n * 100 : n); };
    const cab = L.findIndex(l => norm(l[0]) === 'ITEM' && l.some(c => norm(c) === 'VENCIMENTO'));
    const itens = [];
    if (cab >= 0) {
      const h = L[cab].map(norm), iv = h.indexOf('VENCIMENTO'), ival = h.findIndex(x => x.startsWith('VALOR NO VENC')), ih = h.indexOf('HISTORICO'), ic = h.findIndex(x => x.startsWith('COMPL'));
      for (const l of L.slice(cab + 1)) {
        if (typeof l[0] !== 'number') { if (itens.length) break; continue; }
        const venc = dataISO(l[iv]), valor = numero(l[ival]);
        if (venc && valor) itens.push({ vencimento: venc, valor, historico: l[ih] ?? null, documento: l[ic] ?? null });
      }
    }
    const d = {
      cliente: String(campo('CLIENTE') || '').trim(), documento: String(campo('CNPJ/CPF') || '').trim(), filial: String(campo('FILIAL / UNIDADE') || '').trim(),
      dataCalculo: dataISO(campo('DATA DO CALCULO')), indexador: String(campo('INDEXADOR CONTRATUAL') || '').trim().toUpperCase() || null,
      jurosAm: pct(campo('JUROS DE MORA A.M.')), multaPct: pct(campo('MULTA CONTRATUAL')), honorariosPct: pct(campo('HONORARIOS ADVOCATICIOS')),
      custas: numero(campo('CUSTAS JUDICIAIS')), principal: numero(campo('PRINCIPAL ORIGINAL')), total: numero(campo('TOTAL DO DEBITO')), itens,
    };
    d.dataBase = itens.map(i => i.vencimento).sort()[0] || d.dataCalculo;
    if (!d.cliente) throw new Error('a planilha não tem o nome do cliente');
    if (!(d.principal > 0)) d.principal = soma(itens, i => i.valor);
    if (!(d.principal > 0)) throw new Error('não encontrei o principal original nem os débitos');
    if (!d.dataBase) throw new Error('não encontrei as datas de vencimento');
    if (!['IPCA', 'IGP-DI', 'IGP-M', 'INPC', 'SELIC', 'TR'].includes(d.indexador)) d.indexador = null;
    return d;
  }
  document.addEventListener('change', async e => {
    const inp = e.target.closest('[data-impdeb]'); if (!inp || !inp.files.length) return;
    try {
      await carregarXlsx();
      const res = [];
      for (const f of inp.files) {
        try {
          const wb = XLSX.read(await f.arrayBuffer(), { cellDates: true });
          const d = lerPlanilhaDebitos(wb);
          const r = await VJ.fin.importarDebito(d);
          res.push(`${d.cliente}: ${r.atualizada ? 'atualizada' : 'recebida'}`);
        } catch (err) { res.push(`${f.name}: ${err.message}`); }
      }
      toast(res.join(' · ')); VJ.recarregar();
    } catch (err) { toast('Não foi possível importar: ' + err.message); }
    inp.value = '';
  });

  // ------------------------------------------------------------ eventos
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.matches('[data-indano]')) { F.ano = t.value; render(); return; }
    if (t.matches('[data-indesf]')) { F.esfera = t.value; render(); return; }
    if (t.matches('[data-ajsel]')) {
      try { await VJ.fin.ajuizamento(t.dataset.ajsel, { aj: t.value }); toast('Etapa atualizada'); VJ.recarregar(); }
      catch (err) { toast('Não foi possível salvar: ' + err.message); }
    }
  });
  document.addEventListener('submit', async e => {
    const f = e.target;
    if (f.id !== 'fFin' && f.id !== 'fClassif') return;
    e.preventDefault(); e.stopImmediatePropagation();
    const v = Object.fromEntries(new FormData(f));
    try {
      if (f.id === 'fFin') {
        const tab = f.dataset.tab, valor = Math.round(parseFloat(String(v.valor).replace(',', '.')) * 100) / 100;
        if (!(valor > 0)) { toast('Informe o valor'); return; }
        const o = tab === 'recebimentos'
          ? { processo_id: f.dataset.proc, recebido_em: v.data, valor, origem: v.tipo, nota: v.nota || null }
          : { processo_id: f.dataset.proc, pago_em: v.data, valor, tipo: v.tipo, nota: v.nota || null };
        await VJ.fin.inserir(tab, o); toast('Lançamento salvo'); f.reset(); carregar(true);
      } else {
        await VJ.fin.classificar(f.dataset.proc, { causa: v.causa || '', uf: v.uf || '', transito: v.transito || '', encerrado: v.encerrado === 'on' });
        toast('Classificação salva'); VJ.recarregar();
      }
    } catch (err) { toast('Não foi possível salvar: ' + err.message); }
  }, true);
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-findel]'); if (!b) return;
    const [tab, id] = b.dataset.findel.split(':');
    if (!confirm('Apagar este lançamento?')) return;
    try { await VJ.fin.apagar(tab, id); toast('Lançamento apagado'); carregar(true); }
    catch (err) { toast('Não foi possível apagar: ' + err.message); }
  });
  // os indicadores acompanham a atualização automática dos dados (a cada 2 minutos)
  setInterval(() => { if (F.dados && S?.dbOn) carregar(true); }, 120000);
})();
