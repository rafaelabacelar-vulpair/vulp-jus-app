// Importação do histórico de acordos (planilha "Recuperação de crédito judicial" do jurídico).
// Uma aba por ano (2024, 2025, 2026...): razão social, CNPJ/CPF, forma, dia de vencimento,
// último vencimento e o valor pago em cada mês. A planilha não tem número de processo, então cada
// acordo é ligado ao processo pela parte contrária (CNPJ/CPF ou nome), com escolha manual na prévia.
// Sem processo encontrado, o acordo entra assim mesmo e é ligado depois (reunião de 16/12).
// Execução, embargos e outros números do mesmo caso podem ser informados: viram vinculados do processo do acordo.
// Mostra tudo antes de gravar; só grava quando a pessoa confirma.
{
  const VJP = window.VJP || {};
  const { esc, brl, br, toast, modal, closeMod, procs } = VJP;
  let xlsxCarregando = null;
  const carregarXlsx = () => window.XLSX ? Promise.resolve() : (xlsxCarregando ??= new Promise((ok, erro) => {
    const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    sc.onload = ok; sc.onerror = () => erro(new Error('não foi possível carregar o leitor de planilhas')); document.head.appendChild(sc);
  }));
  const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  const dig = v => String(v ?? '').replace(/\D/g, '');
  const MESES = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
  const iso = (a, m, d) => `${a}-${String(m).padStart(2, '0')}-${String(Math.min(d, new Date(Date.UTC(a, m, 0)).getUTCDate())).padStart(2, '0')}`;
  const hojeISO = () => { const d = new Date(); return iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); };

  // "R$ 1.384,45", "23.000,00", "900", 1013.9 -> número; "x", "", "X" -> null
  function valor(v) {
    if (typeof v === 'number') return v > 0 ? Math.round(v * 100) / 100 : null;
    const s = String(v ?? '').trim();
    if (!s || !/\d/.test(s)) return null;
    const m = s.match(/\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?/);
    if (!m) return null;
    const n = +m[0].replace(/\./g, '').replace(',', '.');
    return n > 0 ? Math.round(n * 100) / 100 : null;
  }
  // Date, "16.01.2026", "15/6/2026", "25/08" (ano da aba) -> 'aaaa-mm-dd'
  function data(v, anoAba) {
    if (v instanceof Date && !isNaN(v)) { const d = new Date(v.getTime() + 12 * 3600e3); return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
    const m = String(v ?? '').trim().match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?$/);
    if (!m) return null;
    const a = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : anoAba;
    return +m[2] >= 1 && +m[2] <= 12 ? iso(a, +m[2], +m[1]) : null;
  }
  // "07.302.425/0001-02 // 209.719.313-72" -> ['07302425000102', '20971931372']
  const documentos = v => (String(v ?? '').match(/\d[\d./-]{9,}\d/g) || []).map(dig).filter(d => d.length === 11 || d.length === 14);
  const fmtDoc = d => d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  const nomeLimpo = v => String(v ?? '').replace(/\s+/g, ' ').replace(/[\s-]+$/, '').trim();
  const chaveDe = nome => norm(nome).replace(/[^A-Z0-9]+/g, ' ').trim();

  // Lê todas as abas de ano e junta as linhas do mesmo devedor (o acordo atravessa os anos).
  function lerPlanilha(wb) {
    const porChave = new Map();
    for (const aba of wb.SheetNames) {
      const ano = +(String(aba).match(/^\s*(20\d{2})\s*$/) || [])[1];
      if (!ano) continue;                                         // "Recuperação mensal" é resumo, não entra
      const L = XLSX.utils.sheet_to_json(wb.Sheets[aba], { header: 1, raw: true, defval: null });
      const cab = L.findIndex(l => l.some(c => norm(c) === 'RAZAO SOCIAL'));
      if (cab < 0) continue;
      const h = L[cab].map(norm), col = f => h.findIndex(f);
      const C = { nome: col(x => x === 'RAZAO SOCIAL'), doc: col(x => x.startsWith('CNPJ')), forma: col(x => x.startsWith('FORMA')),
        dia: col(x => x.startsWith('DIA DE VENC')), ult: col(x => x.startsWith('VENC')), uf: col(x => x === 'REGIONAL') };
      const meses = MESES.map(m => col(x => x === m));
      for (const l of L.slice(cab + 1)) {
        const nome = nomeLimpo(l[C.nome]);
        if (!nome || /^ACUMULADO/i.test(norm(nome))) continue;
        const chave = chaveDe(nome);
        const a = porChave.get(chave) || { chave, devedor: nome, docs: [], uf: '', forma: '', dia: null, ultimo: null, pagos: [], anos: [] };
        for (const d of C.doc >= 0 ? documentos(l[C.doc]) : []) if (!a.docs.includes(d)) a.docs.push(d);
        const f = C.forma >= 0 ? norm(l[C.forma]) : '';
        if (f.startsWith('PARCEL')) a.forma = 'parcelado'; else if (f.startsWith('A VISTA') && !a.forma) a.forma = 'a_vista';
        const dia = C.dia >= 0 ? parseInt(l[C.dia], 10) : NaN; if (dia >= 1 && dia <= 31) a.dia = dia;
        const ult = C.ult >= 0 ? data(l[C.ult], ano) : null; if (ult && (!a.ultimo || ano >= a.anoUlt)) { a.ultimo = ult; a.anoUlt = ano; }
        if (C.uf >= 0 && /^[A-Z]{2}$/.test(norm(l[C.uf]))) a.uf = norm(l[C.uf]);
        meses.forEach((c, i) => {
          const v = c >= 0 ? valor(l[c]) : null;
          if (v) a.pagos.push({ mes: iso(ano, i + 1, 1).slice(0, 7), valor: v });
        });
        if (!a.anos.includes(ano)) a.anos.push(ano);
        porChave.set(chave, a);
      }
    }
    const acordos = [...porChave.values()].filter(a => a.pagos.length);
    if (!acordos.length) throw new Error('não encontrei abas de ano (2024, 2025, 2026) com a coluna "Razão social"');
    for (const a of acordos) {
      a.pagos.sort((x, y) => x.mes.localeCompare(y.mes));
      if (!a.forma) a.forma = a.pagos.length > 1 ? 'parcelado' : 'a_vista';
    }
    return acordos;
  }

  // Parcelas: as pagas (uma por mês com valor) e, nos parcelados que ainda não acabaram,
  // as que faltam até o último vencimento, com o valor da última parcela paga.
  function parcelas(a, hoje = hojeISO()) {
    const dia = a.dia || 1;
    const P = a.pagos.map(p => { const [y, m] = p.mes.split('-').map(Number); const d = iso(y, m, dia); return { vencimento: d, valor: p.valor, pago_em: d }; });
    const projetadas = [];
    if (a.forma === 'parcelado' && a.ultimo && a.ultimo >= hoje.slice(0, 7) + '-01') {
      const ult = a.pagos[a.pagos.length - 1];
      let [y, m] = ult.mes.split('-').map(Number);
      const [yu, mu] = a.ultimo.split('-').map(Number);
      for (let i = 0; i < 120; i++) {
        m++; if (m > 12) { m = 1; y++; }
        if (y * 12 + m > yu * 12 + mu) break;
        projetadas.push({ vencimento: iso(y, m, a.dia || +a.ultimo.slice(8)), valor: ult.valor, pago_em: null });
      }
    }
    return [...P, ...projetadas].map((p, i) => ({ numero: i + 1, ...p }));
  }
  const SEM = '__sem';   // importar sem processo, para ligar depois
  const situacao = (a, ps) => ps.some(p => !p.pago_em) ? 'aceita' : 'cumprida';

  // Candidatos: processos com a Vulp autora (ou polo a revisar), pelo CNPJ/CPF e depois pelo nome.
  const VAZIAS = new Set(['LTDA', 'ME', 'EPP', 'EIRELI', 'SA', 'S', 'A', 'E', 'DE', 'DA', 'DO', 'DAS', 'DOS', 'OUTRO', 'OUTROS', 'OUTRA', 'CIA', 'X', 'EM', 'RECUPERACAO', 'JUDICIAL', 'MASSA', 'FALIDA']);
  // palavras comuns a muitos nomes: contam na proporção, mas sozinhas não ligam um acordo a um processo
  const COMUNS = new Set(['SERVICOS', 'SERVICO', 'MEDICOS', 'MEDICO', 'MEDICA', 'HOTEL', 'HOTELARIA', 'HOTELEIRA', 'HOTEIS', 'POUSADA', 'GESTAO', 'COMERCIO',
    'INDUSTRIA', 'LOGISTICA', 'HOSPITAL', 'HOSPITALAR', 'CLINICA', 'SOCIEDADE', 'CIVIL', 'INSTITUTO', 'ASSOCIACAO', 'FUNDACAO', 'CENTRO', 'SAUDE',
    'BRASIL', 'BRASILEIRA', 'BRASILEIRO', 'PARTICIPACOES', 'EMPREENDIMENTOS', 'ADMINISTRACAO', 'INTERNACIONAL', 'LAVANDERIA', 'RADIOLOGIA',
    'INFANTIL', 'APART', 'TIME', 'SHARING', 'HAMBURGUERIA', 'GOURMET', 'PUB', 'NOVO', 'NOVA', 'SAO', 'SANTA', 'SANTO', 'GRUPO', 'SILVA', 'SOUZA', 'SANTOS']);
  const palavras = s => chaveDe(s).split(' ').filter(w => w.length >= 2 && !VAZIAS.has(w));
  function candidatos(a, lista) {
    const pa = palavras(a.devedor);
    return lista.filter(p => p.polo !== 'passivo' && p.polo !== 'interessado').map(p => {
      const doc = dig(p.doc);
      let nota = 0, motivo = '';
      if (doc && a.docs.includes(doc)) { nota = 100; motivo = 'CNPJ/CPF'; }
      else if (doc && a.docs.some(d => d.length === 14 && doc.length === 14 && d.slice(0, 8) === doc.slice(0, 8))) { nota = 90; motivo = 'CNPJ (outra filial)'; }
      else {
        const pp = new Set(palavras(p.parte));
        if (pa.length && pp.size) {
          const iguais = pa.filter(w => pp.has(w));
          const r = iguais.length / Math.min(pa.length, pp.size);
          if (iguais.some(w => !COMUNS.has(w) && w.length >= 4) && r >= 0.5) { nota = Math.round(50 + 30 * r); motivo = 'nome'; }
        }
      }
      return nota ? { p, nota: nota + (p.polo === 'ativo' ? 2 : 0) + (p.principal ? -5 : 0), motivo } : null;
    }).filter(Boolean).sort((x, y) => y.nota - x.nota || String(x.p.numero).localeCompare(String(y.p.numero))).slice(0, 6);
  }

  // ja: chave -> processo do acordo já importado (reimportar mantém o processo escolhido da outra vez)
  function planejar(acordos, lista, hoje = hojeISO(), ja = new Map()) {
    return acordos.map(a => {
      const ps = parcelas(a, hoje), cand = candidatos(a, lista);
      const ant = ja.get(a.chave), pAnt = ant && lista.find(p => p.id === ant);
      if (pAnt) { const i = cand.findIndex(c => c.p.id === ant); if (i >= 0) cand.splice(i, 1); cand.unshift({ p: pAnt, nota: 999, motivo: 'importado antes' }); }
      const pago = ps.filter(p => p.pago_em).reduce((s, p) => s + p.valor, 0);
      const aberto = ps.filter(p => !p.pago_em).reduce((s, p) => s + p.valor, 0);
      const forte = cand[0] && (cand[0].nota >= 90 || (cand.length === 1 || cand[0].nota - cand[1].nota >= 10));
      return { a, ps, cand, pago, aberto, status: situacao(a, ps), escolha: pAnt ? ant : forte ? cand[0].p.id : SEM, ja: !!pAnt };
    });
  }

  function item(pl, procId, outros = []) {
    const a = pl.a;
    return {
      chave: a.chave, processo_id: procId === SEM ? null : procId, outros: procId === SEM ? [] : outros.filter(o => o !== procId), devedor: a.devedor, documento: a.docs.map(fmtDoc).join(' / '), forma: a.forma,
      dia_vencimento: a.dia || '', ultimo_vencimento: a.ultimo || '', status: pl.status,
      nota: `Planilha de recuperação de crédito (${a.anos.sort().join(', ')})${pl.ps.some(p => !p.pago_em) ? '. Parcelas a vencer estimadas pelo valor da última paga.' : ''}`,
      parcelas: pl.ps,
    };
  }

  function mostrar(plano, nomeArq) {
    const porNum = new Map(procs().map(p => [String(p.numero).split(' · ')[0].replace(/\D/g, ''), p]));
    const tot = plano.reduce((s, x) => s + x.pago, 0);
    const linha = (x, i) => {
      const a = x.a, nPag = x.ps.filter(p => p.pago_em).length, nAb = x.ps.length - nPag;
      const opts = x.cand.map(c => `<option value="${esc(c.p.id)}" ${x.escolha === c.p.id ? 'selected' : ''}>${esc(String(c.p.numero).split(' · ')[0])} · ${esc((c.p.parte || '').slice(0, 40))} (${esc(c.motivo)})</option>`).join('');
      return `<tr data-acdi="${i}"><td style="vertical-align:top;min-width:220px"><b>${esc(a.devedor)}</b><span class="sub">${esc(a.docs.map(fmtDoc).join(' / ') || 'sem CNPJ/CPF')}${a.uf ? ' · ' + esc(a.uf) : ''}</span></td>
        <td style="vertical-align:top;white-space:nowrap">${a.forma === 'parcelado' ? 'Parcelado' : 'À vista'}<span class="sub">${nPag} paga${nPag === 1 ? '' : 's'}${nAb ? ` · ${nAb} a vencer` : ''}${a.ultimo ? ` · até ${br(a.ultimo)}` : ''}</span></td>
        <td class="n" style="vertical-align:top;white-space:nowrap"><span class="num">${brl(x.pago)}</span>${x.aberto ? `<span class="sub">+ ${brl(x.aberto)} a receber</span>` : ''}</td>
        <td style="vertical-align:top">${x.status === 'cumprida' ? '<span class="tag ok">Cumprido</span>' : '<span class="tag ln">Em dia</span>'}${x.ja ? '<span class="sub">já no sistema</span>' : ''}</td>
        <td style="vertical-align:top;min-width:260px"><select class="in" data-acdproc="${i}" style="height:32px;font-size:13px;width:100%"><option value="${SEM}" ${x.escolha === SEM ? 'selected' : ''}>${x.cand.length ? 'Sem processo por enquanto' : 'Nenhum encontrado: importar sem processo'}</option>${opts}<option value="__num">Informar o número…</option><option value="">Não importar</option></select>
          <input class="in" data-acdnum="${i}" placeholder="0000000-00.0000.0.00.0000" style="display:none;height:32px;font-size:13px;width:100%;margin-top:6px">
          <input class="in" data-acdout="${i}" placeholder="Outros processos do caso (execução, embargos)" title="Números separados por vírgula. Ficam vinculados ao processo do acordo, que conta uma vez nos indicadores." style="${x.escolha === SEM ? 'display:none;' : ''}height:32px;font-size:13px;width:100%;margin-top:6px"></td></tr>`;
    };
    modal('Planilha de acordos', `
      <p style="margin:0 0 6px">${esc(nomeArq)}: <b>${plano.length}</b> acordos, <b>${brl(tot)}</b> recebidos ao todo${plano.some(x => x.ja) ? ` · ${plano.filter(x => x.ja).length} já estão no sistema e serão atualizados` : ''}.</p>
      <p class="mini" style="margin:0 0 12px">A planilha não tem o número do processo. Confira o processo de cada acordo: o sistema sugere pelo CNPJ/CPF ou pelo nome da parte contrária. Sem processo, o acordo entra assim mesmo e o recebido conta no valor recuperado; depois é só ligar o processo em Dívidas e acordos. Execução e embargos do mesmo caso: informe os números no campo de baixo.</p>
      <div style="max-height:52vh;overflow:auto;border:1px solid var(--line);border-radius:12px"><table><thead><tr><th>Devedor</th><th>Forma</th><th class="n">Recebido</th><th>Situação</th><th>Processo</th></tr></thead><tbody>${plano.map(linha).join('')}</tbody></table></div>
      <p class="mini" style="margin:14px 0 0">Cada mês com valor vira uma parcela paga, no dia de vencimento do acordo (dia 1 quando a planilha não traz o dia), e entra no valor recuperado. Nos parcelados que ainda não acabaram, as parcelas que faltam até o último vencimento entram a vencer, com o valor da última paga. Acordo cumprido encerra o processo, que continua no sistema com o histórico. Importar de novo atualiza os mesmos acordos, sem duplicar.</p>
      <div style="display:flex;gap:10px;justify-content:flex-end;align-items:center;margin-top:18px"><span class="mini" id="acdCont"></span><button class="btn g" data-modclose>Cancelar</button>
      <button class="btn p" id="acdAplicar">Importar</button></div>`);
    document.querySelector('#modal .mod').style.width = 'min(1080px,96vw)';
    const escolhido = i => {
      const s = document.querySelector(`[data-acdproc="${i}"]`).value;
      if (s !== '__num') return s;
      const d = dig(document.querySelector(`[data-acdnum="${i}"]`).value);
      return porNum.get(d)?.id || '';
    };
    // outros números do mesmo caso: só os que estão no sistema
    const outrosDe = i => {
      const t = document.querySelector(`[data-acdout="${i}"]`)?.value || '';
      const ds = (t.match(/[\d.\-]{15,}/g) || []).map(dig).filter(d => d.length === 20);
      return { ids: [...new Set(ds.map(d => porNum.get(d)?.id).filter(Boolean))], faltam: ds.filter(d => !porNum.get(d)).length };
    };
    const contar = () => {
      const sel = plano.map((_, i) => escolhido(i)).filter(Boolean);
      const n = sel.length, sem = sel.filter(x => x === SEM).length;
      const faltam = plano.reduce((t, _, i) => t + outrosDe(i).faltam, 0);
      document.getElementById('acdCont').textContent = `${n - sem} com processo${sem ? ` · ${sem} sem processo` : ''}${faltam ? ` · ${faltam} número(s) do caso fora do sistema` : ''}`;
      const b = document.getElementById('acdAplicar'); b.disabled = !n; b.textContent = `Importar ${n} acordo${n === 1 ? '' : 's'}`;
    };
    document.querySelectorAll('[data-acdproc]').forEach(s => s.addEventListener('change', () => {
      const inp = document.querySelector(`[data-acdnum="${s.dataset.acdproc}"]`); inp.style.display = s.value === '__num' ? '' : 'none'; if (s.value === '__num') inp.focus();
      document.querySelector(`[data-acdout="${s.dataset.acdproc}"]`).style.display = s.value === SEM || !s.value ? 'none' : '';
      contar();
    }));
    document.querySelectorAll('[data-acdout]').forEach(inp => inp.addEventListener('input', contar));
    document.querySelectorAll('[data-acdnum]').forEach(inp => inp.addEventListener('input', () => {
      const d = dig(inp.value), ok = porNum.get(d);
      inp.style.borderColor = !d ? '' : ok ? 'var(--ok, #2e7d32)' : 'var(--err)';
      inp.title = ok ? `${ok.numero} · ${ok.parte || ''}` : d.length === 20 ? 'Processo não está no sistema. Cadastre em Processos > Novo processo.' : '';
      contar();
    }));
    contar();
    document.getElementById('acdAplicar').addEventListener('click', async ev => {
      const itens = plano.map((x, i) => [x, escolhido(i), i]).filter(([, id]) => id).map(([x, id, i]) => item(x, id, outrosDe(i).ids));
      if (!itens.length) return;
      ev.currentTarget.disabled = true; ev.currentTarget.textContent = 'Gravando…';
      try {
        const r = await VJ.acordos.importar(itens);
        closeMod();
        toast(`${r.criados} acordo${r.criados === 1 ? '' : 's'} importado${r.criados === 1 ? '' : 's'}${r.atualizados ? `, ${r.atualizados} atualizado${r.atualizados === 1 ? '' : 's'}` : ''} · ${r.parcelas} parcelas${r.sem_processo ? ` · ${r.sem_processo} sem processo` : ''}${r.vinculados ? ` · ${r.vinculados} processo(s) vinculado(s)` : ''}`);
        VJ.recarregar();
      } catch (err) { toast('Não foi possível gravar: ' + err.message); ev.currentTarget.disabled = false; contar(); }
    });
  }

  function abrir(wb, nome) {
    const ja = new Map(VJP.list('acordos').filter(a => a.chave).map(a => [a.chave, a.proc]));
    mostrar(planejar(lerPlanilha(wb), procs(), hojeISO(), ja), nome);
  }
  if (typeof document !== 'undefined') document.addEventListener('change', async e => {
    const inp = e.target.closest('[data-impacd]'); if (!inp || !inp.files.length) return;
    const f = inp.files[0]; inp.value = '';
    try {
      await carregarXlsx();
      abrir(XLSX.read(await f.arrayBuffer(), { cellDates: true }), f.name);
    } catch (err) { toast('Não foi possível ler a planilha: ' + err.message); }
  });
  window.VJA = { lerPlanilha, parcelas, candidatos, planejar, item, valor, data, documentos, abrir, SEM };
}
