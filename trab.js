// Importação do relatório mensal dos processos trabalhistas (escritório do Dr. José Luiz).
// O relatório é a fonte da verdade dos trabalhistas: reclamante, risco, valor postulado, valor da condenação e fase.
// Mostra o que vai mudar antes de gravar; só grava quando a pessoa confirma.
{
  const { esc, brl, toast, modal, closeMod, procs } = window.VJP;
  let xlsxCarregando = null;
  const carregarXlsx = () => window.XLSX ? Promise.resolve() : (xlsxCarregando ??= new Promise((ok, erro) => {
    const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    sc.onload = ok; sc.onerror = () => erro(new Error('não foi possível carregar o leitor de planilhas')); document.head.appendChild(sc);
  }));
  const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  const dig = v => String(v ?? '').replace(/\D/g, '');
  const fmtCnj = d => `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16)}`;
  const dataISO = v => v instanceof Date ? new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
    : /^\d{2}\/\d{2}\/\d{4}$/.test(String(v || '').trim()) ? String(v).trim().split('/').reverse().join('-') : null;
  // "R$74.090,19\nR$33.718,12\nR$107.808,31" -> 107808.31 (o maior valor é o total)
  const dinheiro = v => {
    if (typeof v === 'number') return v;
    const ns = (String(v ?? '').match(/\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}/g) || []).map(x => +x.replace(/\./g, '').replace(',', '.'));
    if (ns.length) return Math.max(...ns);
    const n = parseFloat(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : null;
  };
  const RISCO = { PROVAVEL: 'provavel', POSSIVEL: 'possivel', REMOTO: 'remoto', REMOTA: 'remoto' };
  const ROT = { provavel: 'Provável', possivel: 'Possível', remoto: 'Remoto', '': 'Sem risco' };
  const nomeLimpo = v => String(v ?? '').split(/\n+/).map(x => x.replace(/^\s*\([ivx]+\)\s*/i, '').trim()).filter(Boolean).join('; ').replace(/\s+/g, ' ');
  const faseLimpa = v => String(v ?? '').replace(/\s*\n\s*/g, ' ').replace(/^[.\s-]+/, '').replace(/\s+/g, ' ').trim().slice(0, 300);
  // "RT - 0012091-88...\nExec. Prov. - 0010645-06..." -> tipo de cada número pelo rótulo que vem antes dele na linha
  function tipoDoRotulo(txt, numFmt) {
    const linha = String(txt ?? '').split(/\n/).find(l => dig(l).includes(dig(numFmt))) || '';
    const rot = norm(linha.slice(0, Math.max(0, linha.search(/\d{7}/))));
    if (/EXEC.*PROV/.test(rot)) return 'execucao_provisoria';
    if (/CUMPR/.test(rot)) return 'cumprimento_sentenca';
    if (/EXEC/.test(rot)) return 'execucao';
    if (/AGRAV|\bAI\b|AIRR/.test(rot)) return 'agravo';
    if (/EMBARG/.test(rot)) return 'embargos';
    if (/RECURS|\bRO\b|\bRR\b|\bROT\b/.test(rot)) return 'recurso';
    if (/INCID/.test(rot)) return 'incidente';
    return 'outro';
  }
  const VINC = { execucao_provisoria: 'Execução provisória', execucao: 'Execução', cumprimento_sentenca: 'Cumprimento de sentença', recurso: 'Recurso', agravo: 'Agravo de instrumento', embargos: 'Embargos', incidente: 'Incidente', outro: 'Processo vinculado' };
  const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  // "relatório_dos_processos_novembro26.xlsx" -> último dia de novembro de 2026
  function dataDoNome(nome) {
    const n = norm(nome).toLowerCase();
    const i = MESES.findIndex(m => n.includes(m)); if (i < 0) return new Date().toISOString().slice(0, 10);
    const a = n.slice(n.indexOf(MESES[i]) + MESES[i].length).match(/^\D*(\d{2,4})/);
    const ano = a ? (a[1].length === 2 ? 2000 + +a[1] : +a[1]) : new Date().getFullYear();
    return new Date(Date.UTC(ano, i + 1, 0)).toISOString().slice(0, 10);
  }

  function lerRelatorio(wb) {
    const linhas = [];
    for (const nome of wb.SheetNames) {
      const L = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null });
      const cab = L.findIndex(l => l.some(c => norm(c) === 'RECLAMANTE') && l.some(c => norm(c) === 'PROCESSO'));
      if (cab < 0) continue;
      const h = L[cab].map(norm), col = f => h.findIndex(f);
      const C = {
        rte: col(x => x === 'RECLAMANTE'), proc: col(x => x === 'PROCESSO'), post: col(x => x.startsWith('VALOR POSTULADO')),
        cond: col(x => x.startsWith('VALOR CONDENACAO') || x.startsWith('VALOR SENTENCA')), risco: col(x => x === 'RISCO'),
        fase: col(x => x.startsWith('FASE')), dist: col(x => x.startsWith('DATA DISTRIBUICAO')), vara: col(x => x === 'VARA'), comarca: col(x => x === 'COMARCA'), terc: col(x => x.startsWith('EMPRESA 3')),
      };
      const encerradosAba = norm(nome).includes('ENCERR');
      for (const l of L.slice(cab + 1)) {
        const proc = l[C.proc], rte = l[C.rte];
        if (!proc && !rte) continue;
        const numeros = [...new Set((String(proc ?? '').match(/\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}/g) || []).map(dig))];
        const risco = norm(l[C.risco]);
        const fase = faseLimpa(l[C.fase]);
        const vara = l[C.vara] != null && l[C.vara] !== '' ? (typeof l[C.vara] === 'number' ? `${l[C.vara]}ª Vara do Trabalho` : String(l[C.vara]).trim()) : '';
        const terc = String(l[C.terc] ?? '').replace(/\s+/g, ' ').trim();
        const recTipo = !terc ? null : /^EMPREGADO PROPRIO/.test(norm(terc)) ? 'proprio' : 'terceiro';
        linhas.push({
          recTipo, terceira: recTipo === 'terceiro' ? terc : null,
          aba: nome, numeros, original: String(proc ?? '').replace(/\s+/g, ' ').trim(), original0: String(proc ?? ''), reclamante: nomeLimpo(rte),
          risco: RISCO[risco] ?? null, quitado: risco === 'QUITADO', postulado: dinheiro(l[C.post]), condenacao: dinheiro(l[C.cond]),
          fase, encerrado: encerradosAba || risco === 'QUITADO',
          distribuicao: dataISO(l[C.dist]), vara: [vara, String(l[C.comarca] ?? '').trim()].filter(Boolean).join(' · '),
        });
      }
    }
    if (!linhas.length) throw new Error('não encontrei as colunas RECLAMANTE e PROCESSO');
    return linhas;
  }

  // Compara com o que está no sistema e monta só as mudanças.
  function planejar(linhas, dataBase) {
    const porNum = new Map();
    for (const p of procs()) { const d = dig(String(p.numero).split(' · ')[0]); if (!porNum.has(d)) porNum.set(d, p); }
    const mud = [], novos = [], semNumero = [], fora = [];
    for (const r of linhas) {
      if (!r.numeros.length) { semNumero.push(r); continue; }
      let idPrincipal = null, numPrincipal = '';
      r.numeros.forEach((n, i) => {
        const p = porNum.get(n), principal = i === 0;
        const tipo = principal ? null : tipoDoRotulo(r.original0, fmtCnj(n));
        if (!p) {
          if (r.encerrado || n.length !== 20) fora.push({ ...r, numero: fmtCnj(n) });
          else {
            const id = crypto.randomUUID();
            novos.push({
            numero: fmtCnj(n), r, vinculo: principal ? '' : `${VINC[tipo]} de ${numPrincipal}`, patch: {
              id, numero_cnj: fmtCnj(n), ...(principal || !idPrincipal ? {} : { principal_id: idPrincipal, vinculo: tipo }), parte_contraria: r.reclamante || null, polo: 'passivo', prognostico: r.risco, acao: 'Reclamação trabalhista',
              valor_causa: principal ? r.postulado || null : null, valor_condenacao: principal && r.condenacao > 0 ? r.condenacao : null,
              data_base_condenacao: principal && r.condenacao > 0 ? dataBase : null, data_base: r.distribuicao, distribuido_em: r.distribuicao,
              fase: r.fase || null, vara: r.vara || null, reclamante_tipo: r.recTipo, empresa_terceira: r.terceira,
            },
            });
            if (principal) { idPrincipal = id; numPrincipal = fmtCnj(n); }
          }
          return;
        }
        if (principal) { idPrincipal = p.id; numPrincipal = String(p.numero).split(' · ')[0]; }
        else if (idPrincipal && p.principal !== idPrincipal) { /* vínculo marcado abaixo */ }
        const patch = {}, itens = [];
        if (r.reclamante && norm(r.reclamante) !== norm(p.parte)) { patch.parte_contraria = r.reclamante; itens.push(['Reclamante', p.parte || '–', r.reclamante]); }
        if (p.polo !== 'passivo') { Object.assign(patch, { polo: 'passivo', chance_recuperacao: null }); itens.push(['Polo', p.polo === 'ativo' ? 'Vulp Air autora' : p.polo === 'interessado' ? 'Vulp Air interessada' : 'A revisar', 'Vulp Air ré']); }
        if (r.risco && (r.risco !== p.prog || p.progAuto || p.polo !== 'passivo')) { Object.assign(patch, { prognostico: r.risco, prognostico_por_regra: false }); itens.push(['Risco', ROT[p.prog || ''], ROT[r.risco]]); }
        if (principal) {
          const causa = p.causaCorr || p.causa || 0;
          if (r.postulado > 0 && Math.abs(r.postulado - causa) >= 0.01) { Object.assign(patch, { valor_causa: r.postulado, valor_causa_corrigido: null }); itens.push(['Valor postulado', brl(causa), brl(r.postulado)]); }
          const cond = r.condenacao > 0 ? r.condenacao : 0;
          if (Math.abs(cond - (p.condenacao || 0)) >= 0.01) { Object.assign(patch, { valor_condenacao: cond || null, data_base_condenacao: cond ? dataBase : null }); itens.push(['Condenação', brl(p.condenacao || 0), brl(cond)]); }
          if (r.fase && norm(r.fase) !== norm(p.obs)) { patch.fase = r.fase; itens.push(['Fase', p.obs || '–', r.fase]); }
        }
        if (!principal && idPrincipal && p.principal !== idPrincipal) { Object.assign(patch, { principal_id: idPrincipal, vinculo: tipo }); itens.push(['Vínculo', p.principal ? 'Outro processo' : 'Sem vínculo', `${VINC[tipo]} de ${numPrincipal}`]); }
        if (r.recTipo && (r.recTipo !== p.recTipo || (r.terceira || '') !== (p.terceira || ''))) {
          Object.assign(patch, { reclamante_tipo: r.recTipo, empresa_terceira: r.terceira });
          const rot = (t, e) => t === 'proprio' ? 'Empregado próprio' : t === 'terceiro' ? `Empregado de ${e || 'prestador'} (Vulp subsidiária)` : 'Não informado';
          itens.push(['Reclamante é', rot(p.recTipo, p.terceira), rot(r.recTipo, r.terceira)]);
        }
        if (r.encerrado !== !!p.encerrado) { patch.encerrado = r.encerrado; itens.push(['Situação', p.encerrado ? 'Encerrado' : 'Em andamento', r.encerrado ? 'Encerrado' : 'Em andamento']); }
        if (itens.length) mud.push({ id: p.id, numero: p.numero, patch: { ...patch, a_revisar: false }, itens });
      });
    }
    return { mud, novos, semNumero, fora };
  }

  function mostrar(plano, nomeArq, dataBase, linhas) {
    const { mud, novos, semNumero, fora } = plano;
    const tab = mud.map(m => `<tr><td style="white-space:nowrap;vertical-align:top"><span class="cnj">${esc(m.numero)}</span></td><td>${m.itens.map(([k, a, b]) =>
      `<div style="margin:0 0 4px"><b>${esc(k)}:</b> <span style="color:var(--muted);text-decoration:line-through">${esc(a)}</span> → ${esc(b)}</div>`).join('')}</td></tr>`).join('');
    const lst = (t, a, f) => a.length ? `<details style="margin-top:12px"><summary><b>${t}</b> (${a.length})</summary><ul style="margin:8px 0 0;padding-left:18px;font-size:13.5px">${a.map(x => `<li>${f(x)}</li>`).join('')}</ul></details>` : '';
    modal('Relatório trabalhista', `
      <p style="margin:0 0 6px">${esc(nomeArq)}: ${linhas.length} linhas lidas. <b>${mud.length}</b> processo${mud.length === 1 ? '' : 's'} com mudança${novos.length ? `, <b>${novos.length}</b> novo${novos.length === 1 ? '' : 's'}` : ''}.</p>
      <label class="f" style="max-width:260px;margin:10px 0 14px">Data-base dos valores do relatório<input type="date" id="trabData" value="${esc(dataBase)}"></label>
      ${mud.length ? `<div style="max-height:42vh;overflow:auto;border:1px solid var(--line);border-radius:12px"><table><thead><tr><th>Processo</th><th>O que muda</th></tr></thead><tbody>${tab}</tbody></table></div>` : '<p>Nada a mudar nos processos que já estão no sistema.</p>'}
      ${lst('Processos que serão criados', novos, x => `<span class="cnj">${esc(x.numero)}</span> · ${esc(x.r.reclamante)} · ${esc(x.vinculo || ROT[x.r.risco || ''])}`)}
      ${lst('Encerrados que não estão no sistema (não serão criados)', fora, x => `<span class="cnj">${esc(x.numero)}</span> · ${esc(x.reclamante)}`)}
      ${lst('Linhas sem número de processo (ignoradas)', semNumero, x => `${esc(x.original)} · ${esc(x.reclamante)}`)}
      <p class="mini" style="margin:14px 0 0">Valor postulado vira o valor da causa; a condenação passa a ser a base da provisão, com a data-base acima. Processos encerrados saem da provisão.</p>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:18px"><button class="btn g" data-modclose>Cancelar</button>
      <button class="btn p" id="trabAplicar" ${mud.length + novos.length ? '' : 'disabled'}>Aplicar ${mud.length + novos.length} alteraç${mud.length + novos.length === 1 ? 'ão' : 'ões'}</button></div>`);
    document.querySelector('#modal .mod').style.width = 'min(860px,94vw)';
    const data = document.getElementById('trabData');
    data.addEventListener('change', () => { const p2 = planejar(linhas, data.value || dataBase); mostrar(p2, nomeArq, data.value || dataBase, linhas); });
    document.getElementById('trabAplicar').addEventListener('click', async ev => {
      ev.currentTarget.disabled = true; ev.currentTarget.textContent = 'Gravando…';
      try {
        const r = await VJ.trab.aplicar([...novos, ...mud]);
        closeMod();
        toast(`${r.atualizados} processo${r.atualizados === 1 ? '' : 's'} atualizado${r.atualizados === 1 ? '' : 's'}${r.criados ? `, ${r.criados} criado${r.criados === 1 ? '' : 's'}` : ''}${r.erros.length ? ` · ${r.erros.length} com erro: ${r.erros[0]}` : ''}`);
        VJ.recarregar();
      } catch (err) { toast('Não foi possível gravar: ' + err.message); ev.currentTarget.disabled = false; }
    });
  }

  function abrir(wb, nome) {
    const linhas = lerRelatorio(wb), dataBase = dataDoNome(nome);
    mostrar(planejar(linhas, dataBase), nome, dataBase, linhas);
  }
  document.addEventListener('change', async e => {
    const inp = e.target.closest('[data-imptrab]'); if (!inp || !inp.files.length) return;
    const f = inp.files[0]; inp.value = '';
    try {
      await carregarXlsx();
      abrir(XLSX.read(await f.arrayBuffer(), { cellDates: true }), f.name);
    } catch (err) { toast('Não foi possível ler o relatório: ' + err.message); }
  });
  window.VJT = { lerRelatorio, planejar, dataDoNome, abrir };
}
