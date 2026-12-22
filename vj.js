// Vulp Jus: camada de dados (Supabase) e login.
// As telas são as do protótipo aprovado (proto.js); este arquivo troca a base de exemplo pelo banco real:
//  - carrega as tabelas do Supabase no formato que as telas usam;
//  - grava cada alteração na tabela certa (o banco decide o que cada papel pode fazer, via RLS);
//  - faz o login por código no e-mail + autenticador.
'use strict';
if (window.top !== window.self) { document.documentElement.innerHTML = ''; throw new Error('Vulp Jus não pode ser aberto dentro de outro site.'); }
(() => {
const CFG = window.VULP_JUS || {};
const ok = window.supabase && CFG.supabaseUrl && CFG.supabaseKey && !String(CFG.supabaseKey).startsWith('COLE_');
const sb = ok ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }) : null;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dig = s => String(s ?? '').replace(/\D/g, '');
const isUuid = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s));
const dia = s => s ? String(s).slice(0, 10) : '';
const ms = s => s ? new Date(s).getTime() : 0;
const nul = v => (v === '' || v === undefined) ? null : v;
const num = v => (v === '' || v == null) ? null : Number(v);
// Último andamento: sem links soltos e no máximo ~700 caracteres (o texto inteiro fica na publicação).
const encurtar = t => { const x = String(t || '').replace(/^Inteiro teor:.*$/gim, '').replace(/https?:\/\/\S+/g, '').replace(/\n{2,}/g, '\n').trim(); return x.length > 700 ? x.slice(0, 700).replace(/\s+\S*$/, '') + '…' : x; };
// Texto vindo do Astrea/DJEN às vezes traz HTML: vira texto limpo, uma informação por linha.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function limpar(t) {
  if (!t) return '';
  return String(t)
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCharCode(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m))
    .replace(/\|?\s*comunicacao_id:\s*\d+\s*\|?/gi, '')
    .replace(/\s+(Parte:|Advogado:|Classe:|Conteúdo:|Inteiro teor:|Órgão:|Processo:|Data de disponibilização:|Tipo de comunicação:|Meio:)/g, '\n$1')
    .split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');
}

// ---------- mapeamentos banco <-> telas ----------
// Etapas como na planilha do financeiro: Solicitada (formulário) → Pendente → Lançado no Bimer → Pago.
const ST_CUSTA = { solicitada: 'Solicitada', a_pagar: 'Pendente', lancada_bimer: 'Lançado no Bimer', paga: 'Pago', a_reembolsar: 'A reembolsar', cancelada: 'Cancelada' };
const ST_CUSTA_R = Object.fromEntries(Object.entries(ST_CUSTA).map(([k, v]) => [v, k]));
const ORIG_CUSTA = { gestao_planilha: 'Gestão de custas', formulario: 'Formulário', planilha: 'Planilha do financeiro', sistema: 'Sistema', escritorio: 'Escritório' };
const ST_PUB = { revisar: 'revisar', confirmada: 'confirmada', sem_prazo: 'semprazo', descartada: 'descartada' };
const ST_PUB_R = { revisar: 'revisar', confirmada: 'confirmada', semprazo: 'sem_prazo', descartada: 'descartada' };
const ST_AC = { proposta: 'proposta', aprovada_diretoria: 'aprovado', aceita: 'aceito', recusada: 'recusado', cumprida: 'cumprido', descumprida: 'descumprido' };
const ST_AC_R = Object.fromEntries(Object.entries(ST_AC).map(([k, v]) => [v, k]));

function procDoBanco(r) {
  const seg = r.segmento, tr = r.tribunal;
  const progBase = r.polo === 'ativo' ? (r.chance_recuperacao || '') : (r.prognostico_por_regra ? '' : (r.prognostico || ''));
  return {
    id: r.id, numero: r.numero_cnj + (r.incidente ? ' · ' + r.incidente : ''), parte: limpar(r.parte_contraria), papel: r.papel_origem || '',
    polo: r.polo || 'revisar', acao: r.acao || r.classe || '', classe: r.classe || '', distribuicao: dia(r.distribuido_em), obs: limpar(r.fase).replace(/^fase\s*:\s*/i, '').replace(/^./, c => c.toUpperCase()),
    indice: r.indice || '', original: +r.valor_original || 0, envolvido: +r.valor_envolvido || 0, provisaoAstrea: +r.valor_debito_multa || 0,
    causa: +r.valor_causa || 0, causaCorr: +r.valor_causa_corrigido || 0, condenacao: +r.valor_condenacao || 0, condData: dia(r.data_base_condenacao),
    baseData: dia(r.data_base) || dia(r.distribuido_em), resultado: r.resultado || '',
    ultData: dia(r.ultimo_andamento_em), ultDesc: encurtar(limpar(r.ultimo_andamento)), url: r.url_tribunal || '', vara: r.vara || '', foro: r.foro || '',
    sigla: r.tribunal_sigla || '', tribunal: seg != null && tr != null ? `${seg}.${String(tr).padStart(2, '0')}` : '', ano: r.ano_distribuicao || +String(r.numero_cnj || '').slice(11, 15) || '',
    marca: r.titular === 'cristina' ? 'cristina' : '', classificacao: r.classificacao_origem || '', prognosticoAstrea: progBase,
    esc: r.escritorio_id || '', jurosAm: +r.juros_am || 0, multaPct: +r.multa_pct || 0, nota: r.nota || '', novo: r.a_revisar && r.origem === 'publicacao', criado: r.criado_em || '',
    seg: seg ?? null, uf: r.uf || '', assuntos: Array.isArray(r.assuntos) ? r.assuntos : [], causaPedir: r.causa_pedir || '', transito: dia(r.transito_em_julgado_em), encerrado: !!r.encerrado,
    principal: r.principal_id || '', vinculo: r.vinculo || '',
    honorPct: +r.honorarios_sucumbencia_pct || 0, recTipo: r.reclamante_tipo || '', terceira: r.empresa_terceira || '', doc: r.documento_parte || '',
  };
}
const PROC_W = {
  polo: v => ({ polo: v || 'revisar' }),
  prognostico: v => ({ prognostico: nul(v), prognostico_por_regra: false }),
  chance: v => ({ chance_recuperacao: nul(v) }),
  titular: v => ({ titular: !v || v === 'Vulp Air' ? 'vulp' : 'cristina' }),
  esc: v => ({ escritorio_id: nul(v) }),
  nota: v => ({ nota: nul(v) }),
  indice: v => ({ indice: nul(v) }),
  jurosAm: v => ({ juros_am: +v || 0 }),
  multaPct: v => ({ multa_pct: +v || 0 }),
  condenacao: v => ({ valor_condenacao: num(v) }),
  causa: v => ({ valor_causa: num(v), valor_causa_corrigido: null }),
  principal: v => ({ principal_id: nul(v) }),
  honorPct: v => ({ honorarios_sucumbencia_pct: v === '' || v == null || +v === 0 ? null : +v }),
  recTipo: v => ({ reclamante_tipo: nul(v) }),
  terceira: v => ({ empresa_terceira: nul(v) }),
  vinculo: v => ({ vinculo: nul(v) }),
  condData: v => ({ data_base_condenacao: nul(v) }),
  parte: v => ({ parte_contraria: nul(v) }),
  acao: v => ({ acao: nul(v) }),
  vara: v => ({ vara: nul(v) }),
};
const pubDoBanco = r => ({
  id: r.id, numero: r.numero_cnj || '', tribunal: r.tribunal_sigla || '', orgao: r.orgao || '', disp: dia(r.disponibilizada_em),
  partes: r.destinatarios || '', tipo: r.tipo_ato || r.tipo_comunicacao || '', providencia: r.providencia || '', dias: r.prazo_dias || 0,
  cont: r.contagem || 'uteis', urgencia: r.urgente ? 'alta' : 'normal', resumo: r.resumo || '', texto: limpar(r.texto),
  status: ST_PUB[r.status] || 'revisar', criado: ms(r.criado_em), proc: r.processo_id || '', link: r.link || '',
  ciencia: ms(r.ciencia_em), cienciaPor: r.ciencia_por || '',
});
const prazoDoBanco = r => ({
  id: r.id, proc: r.processo_id, numero: r.processos?.numero_cnj || '', desc: r.descricao, venc: dia(r.vencimento), disp: dia(r.disponibilizada_em),
  status: r.status === 'cumprido' ? 'cumprido' : r.status, origem: r.publicacao_id ? 'publicação' : 'manual', pub: r.publicacao_id || '',
  esc: r.escritorio_id || '', cumpridoEm: ms(r.cumprido_em),
});
const escDoBanco = r => ({
  id: r.id, nome: r.nome, contato: r.contato || '', telefone: r.telefones || '', email: (r.emails || []).join(' '), atuacao: r.atuacao || '',
  local: r.local || '', site: r.site || '', tipo: r.tipo || '', inicio: dia(r.inicio_parceria), nda: !!r.possui_nda, ativo: r.ativo !== false, pasta: r.pasta_drive || '',
});
const ESC_W = {
  nome: v => ({ nome: v }), contato: v => ({ contato: nul(v) }), telefone: v => ({ telefones: nul(v) }),
  email: v => ({ emails: String(v || '').split(/[\s,;]+/).filter(x => x.includes('@')) }), atuacao: v => ({ atuacao: nul(v) }),
  local: v => ({ local: nul(v) }), site: v => ({ site: nul(v) }), tipo: v => ({ tipo: v || 'Escritório de advocacia' }),
  inicio: v => ({ inicio_parceria: nul(v) }), nda: v => ({ possui_nda: !!v }), ativo: v => ({ ativo: !!v }), pasta: v => ({ pasta_drive: nul(v) }),
};
const custaDoBanco = r => ({
  id: r.id, data: dia(r.pago_em) || dia(r.criado_em), numero: r.numero_cnj || '', parte: r.parte || '', descricao: r.descricao || '',
  valor: +r.valor || 0, prazo: dia(r.prazo_fatal), status: ST_CUSTA[r.status] || 'Solicitada', guia: r.guia_path || '', comprovante: r.comprovante_path || '',
  obs: '', pagamento: dia(r.pago_em), origem: ORIG_CUSTA[r.origem] || r.origem || 'Sistema', esc: r.escritorio_id || '',
  proc: r.processo_id || '', paga: r.status === 'paga', tipo: r.tipo || 'custa',
  planilha: !!r.planilha_gestao_id, naGestao: !!r.planilha_gestao_id, doForm: !!r.planilha_form_id, obsFin: r.observacao || '',
});
const demDoBanco = r => ({ id: r.id, proc: r.processo_id, esc: r.escritorio_id, assunto: r.assunto, msg: r.mensagem, prazo: dia(r.responder_ate), status: r.status, resposta: r.resposta || '', at: ms(r.criado_em), by: r.criado_por || '' });
// faixa da POL-142: 1 a 5 no banco, 0 a 4 na tela
const acordoDoBanco = r => ({ id: r.id, proc: r.processo_id || '', faixa: r.faixa == null ? null : r.faixa - 1, base: +r.valor_base, desc: +r.desconto_pct, parc: r.parcelas, total: +r.valor_total, fora: r.fora_da_alcada, status: ST_AC[r.status] || r.status, aprovadoPor: r.aprovado_por || '', aprovadoEm: ms(r.aprovado_em), at: ms(r.criado_em), by: r.criado_por || '',
  forma: r.forma_pagamento || (r.parcelas > 1 ? 'parcelado' : 'a_vista'), entrada: r.valor_entrada == null ? 0 : +r.valor_entrada, entradaVenc: dia(r.entrada_vencimento),
  titular: r.titular || 'vulp', outros: Array.isArray(r.outros_processos) ? r.outros_processos : [], dia: r.dia_vencimento || null, ultVenc: dia(r.ultimo_vencimento), origem: r.origem || 'sistema', devedor: r.devedor || '', docDev: r.documento || '', nota: r.nota || '', chave: r.chave || '' });
const parcDoBanco = r => ({ id: r.id, ac: r.acordo_id, n: r.numero, venc: dia(r.vencimento), valor: +r.valor, pago: dia(r.pago_em), valorPago: r.valor_pago == null ? null : +r.valor_pago });
const dividaDoBanco = r => ({ id: r.id, cliente: r.cliente, doc: r.documento || '', contrato: r.contrato || '', valor: +r.valor_original, base: dia(r.data_base), indice: r.indice || '', juros: +r.juros_am || 0, multa: +r.multa_pct || 0, regra: r.regra_origem, situacao: r.situacao, proc: r.processo_id || '', recebida: dia(r.recebida_em) || dia(r.criado_em), aj: r.status_ajuizamento || 'recebida', ajuizada: dia(r.ajuizada_em),
  filial: r.filial || '', calculo: dia(r.data_calculo), total: +r.total_debito || 0, itens: Array.isArray(r.itens) ? r.itens.length : 0, importacoes: r.importacoes || 0 });

const CAMPO = { principal_id: 'Processo principal', vinculo: 'Tipo de vínculo', status: 'Situação', tipo_ato: 'Tipo de ato', tipo_comunicacao: 'Tipo de comunicação', resumo: 'Resumo', urgente: 'Urgente', conferir: 'Conferir', motivo_conferir: 'Motivo da conferência', texto: 'Texto', link: 'Link', processo_id: 'Processo', publicacao_id: 'Publicação', parte_contraria: 'Parte contrária', a_revisar: 'A revisar', encerrado: 'Encerrado', valor_causa: 'Valor da causa', recurso: 'Recurso', acao: 'Ação', chave: 'Parâmetro', usado_em: 'Usado em', expira_em: 'Expira em', numero_cnj: 'Processo', orgao: 'Órgão', destinatarios: 'Destinatários', empresa_cnpj: 'CNPJ', capturada_por: 'Capturada por', fase: 'Fase', classe: 'Classe', vara: 'Vara', polo: 'Polo', prognostico: 'Prognóstico', prognostico_por_regra: 'Prognóstico pela regra', chance_recuperacao: 'Chance de recuperação', escritorio_id: 'Escritório', nota: 'Anotação', indice: 'Índice', juros_am: 'Juros (% a.m.)', multa_pct: 'Multa (%)', valor_condenacao: 'Condenação', data_base_condenacao: 'Data-base', titular: 'Titular do crédito', descricao: 'Descrição', vencimento: 'Vencimento', revisada_por: 'Revisada por', revisada_em: 'Revisada em', cumprido_por: 'Cumprido por', cumprido_em: 'Cumprido em', papel: 'Perfil', ativo: 'Ativo', prazo_dias: 'Prazo (dias)', contagem: 'Contagem', disponibilizada_em: 'Disponibilizada', providencia: 'Providência', valor: 'Valor', pago_em: 'Pago em', prazo_fatal: 'Prazo fatal', mensagem: 'Mensagem', assunto: 'Assunto', resposta: 'Resposta', nome: 'Nome', email: 'E-mail', emails: 'E-mails', acesso: 'Acesso', causa_pedir: 'Causa de pedir', uf: 'UF', transito_em_julgado_em: 'Trânsito em julgado', recebido_em: 'Recebido em', status_ajuizamento: 'Ajuizamento', ajuizada_em: 'Ajuizada em', tipo: 'Tipo', origem: 'Origem' };
const VALOR = { revisar: 'a revisar', confirmada: 'confirmada (prazo criado)', sem_prazo: 'sem prazo', descartada: 'descartada', aberto: 'aberto', cumprido: 'cumprido', cancelado: 'cancelado', ativo: 'Vulp autora', passivo: 'Vulp ré', interessado: 'Vulp terceira interessada', provavel: 'provável', possivel: 'possível', remoto: 'remoto', vulp: 'Vulp Air', cristina: 'Cristina', a_pagar: 'a pagar', paga: 'paga', solicitada: 'solicitada', admin: 'Administrador', juridico: 'Jurídico', escritorio: 'Escritório', leitura: 'Visualizador', uteis: 'dias úteis', corridos: 'dias corridos', true: 'sim', false: 'não' };
let NOMES_UID = {}, NOMES_ESC = {};
function resumoLinha(o) { return ['numero_cnj', 'descricao', 'nome', 'email', 'providencia', 'assunto', 'chave'].filter(k => o[k]).map(k => `${CAMPO[k] || ({ numero_cnj: 'Processo', chave: 'Parâmetro' })[k] || k}: ${o[k]}`).join(' · ').slice(0, 300); }
function valorLegivel(k, v) {
  if (v === null || v === undefined || v === '') return 'vazio';
  if (k === 'escritorio_id') return NOMES_ESC[v] || 'outro escritório';
  if (/_por$/.test(k)) return NOMES_UID[v] || 'alguém';
  if (/(_id|^id|hash)$/.test(k) && typeof v === 'string' && v.length > 20) return 'vinculado';
  if (k === 'texto' && typeof v === 'string') return v.length > 60 ? v.slice(0, 60) + '…' : v;
  if (/_em$|^vencimento$|^prazo_fatal$|^data_base/.test(k) && typeof v === 'string') { const d = v.slice(0, 10).split('-'); return d.length === 3 ? `${d[2]}/${d[1]}/${d[0]}` : v; }
  if (typeof v === 'number' && /valor|condenacao/.test(k)) return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  return VALOR[String(v)] ?? (typeof v === 'object' ? JSON.stringify(v) : String(v));
}
const COL_PROTO = { processos: 'proc', publicacoes: 'pubs', prazos: 'prazos', demandas: 'dem', mensagens: 'msgs', custas: 'cust', escritorios: 'esc', pessoas_escritorio: 'pessoas', acordos: 'acordos', acordo_parcelas: 'parc', dividas: 'dividas', perfis: 'perfis', parametros: 'cfg', fechamentos: 'fech' };
const TABELA = { indices_mensais: 'índice', processos: 'processo', publicacoes: 'publicação', prazos: 'prazo', demandas: 'demanda', mensagens: 'mensagem', custas: 'custa', acordos: 'acordo', acordo_parcelas: 'parcela', dividas: 'dívida', escritorios: 'escritório', parametros: 'configuração', fechamentos: 'fechamento', perfis: 'acesso', convites: 'convite', pessoas_escritorio: 'pessoa do escritório', feriados: 'feriado', permissoes: 'permissão', recebimentos: 'recebimento', pagamentos: 'pagamento' };
// ---------- carga ----------
let ME = null, INTERNO = true, CONVITES = [];
const knownIds = {};
async function todos(q) { const { data, error } = await q; if (error) throw error; return data || []; }
async function paginado(tabela, sel, ordem) {
  const out = []; for (let i = 0; ; i += 1000) {
    const d = await todos(sb.from(tabela).select(sel).order(ordem).range(i, i + 999)); out.push(...d); if (d.length < 1000) return out;
  }
}
async function carregar() {
  const opc = q => q.then(r => r, () => ({ data: [] }));
  const [procs, pubs, prazos, escs, custas, dems, msgs, acs, parcs, divs, fechs, perfis, idx, aud, pessoas, cfg, convs] = await Promise.all([
    paginado('processos', '*', 'numero_cnj'),   // o banco (RLS) entrega ao escritório só os processos dele
    paginado('publicacoes', 'id,numero_cnj,tribunal_sigla,orgao,disponibilizada_em,destinatarios,tipo_ato,tipo_comunicacao,providencia,prazo_dias,contagem,urgente,resumo,texto,status,criado_em,processo_id,link,ciencia_em,ciencia_por', 'disponibilizada_em'),
    paginado('prazos', '*, processos(numero_cnj)', 'vencimento'),
    todos(sb.from('escritorios').select('*').order('nome')),
    paginado('custas', '*', 'criado_em'),
    todos(sb.from('demandas').select('*')),
    todos(sb.from('mensagens').select('*').order('criado_em')),
    todos(sb.from('acordos').select('*')),
    todos(sb.from('acordo_parcelas').select('*')),
    todos(sb.from('dividas').select('*')),
    INTERNO ? todos(sb.from('fechamentos').select('*')) : [],
    todos(sb.from('perfis').select('id,nome,email,papel,escritorio_id,ativo,criado_em')),
    paginado('indices_mensais', 'indice,mes,variacao_pct', 'mes'),
    INTERNO ? Promise.all([
      opc(sb.from('auditoria').select('*').not('usuario_id', 'is', null).order('em', { ascending: false }).limit(500)),
      opc(sb.from('auditoria').select('*').is('usuario_id', null).order('em', { ascending: false }).limit(200)),
    ]).then(([a, b]) => [...(a.data || []), ...(b.data || [])]) : [],
    opc(sb.from('pessoas_escritorio').select('*')).then(r => r.data || []),
    opc(sb.from('parametros').select('chave,valor').eq('chave', 'honorarios_sucumbencia_pct')).then(r => r.data || []),
    ME?.papel === 'admin' ? opc(sb.from('convites').select('*').is('usado_em', null)).then(r => r.data || []) : [],
  ]);
  CONVITES = convs;
  const byObj = (arr, f) => Object.fromEntries(arr.map(r => { const o = f(r); return [o.id, o]; }));
  const idxObj = {}; idx.forEach(r => { (idxObj[r.indice] ||= { serie: {} }).serie[dia(r.mes).slice(0, 7)] = +r.variacao_pct; });
  const perfisAtivos = perfis.filter(p => p.ativo);
  const emailsAtivos = new Set(perfisAtivos.map(p => p.email));
  NOMES_UID = Object.fromEntries(perfis.map(p => [p.id, p.nome])); NOMES_ESC = Object.fromEntries(escs.map(e => [e.id, e.nome]));
  const names = { robo: 'Robô (automático)', ...Object.fromEntries(perfis.map(p => [p.id, p.nome])) };
  const db = {
    proc: {}, cust: {}, esc: {},
    pubs: byObj(pubs, pubDoBanco), prazos: byObj(prazos, prazoDoBanco), dem: byObj(dems, demDoBanco),
    msgs: byObj(msgs, r => ({ id: r.id, dem: r.demanda_id, texto: r.texto, by: r.autor_id, papel: perfis.find(p => p.id === r.autor_id)?.papel || '', at: ms(r.criado_em) })),
    acordos: byObj(acs, acordoDoBanco), parc: byObj(parcs, parcDoBanco), dividas: byObj(divs, dividaDoBanco),
    fech: Object.fromEntries(fechs.map(f => [dia(f.mes).slice(0, 7), { prov: +f.provavel, poss: +f.possivel, rem: +f.remoto, sem: +f.sem_prognostico, recV: +f.a_recuperar_vulp, recC: +f.a_recuperar_cristina, sucumb: +f.risco_sucumbencia, ativo: f.detalhes?.ativo || null, at: ms(f.fechado_em), by: f.fechado_por }])),
    perfis: Object.fromEntries(perfisAtivos.map(p => [p.id, { papel: p.papel, esc: p.escritorio_id || '', at: ms(p.criado_em) }])),
    idx: idxObj,
    audit: Object.fromEntries(aud.map(a => { const ac = String(a.acao).toLowerCase(); const camposMudados = ac === 'update' ? Object.keys(a.depois || {}).filter(k => k !== 'id') : [];
      return [String(a.id), { at: ms(a.em), by: a.usuario_id || 'robo', papel: a.usuario_id ? (a.papel || '') : '', col: COL_PROTO[a.tabela] || (TABELA[a.tabela] ? TABELA[a.tabela][0].toUpperCase() + TABELA[a.tabela].slice(1) : a.tabela), id: a.registro_id,
        label: `${ac === 'insert' ? 'Criou' : ac === 'delete' ? 'Apagou' : 'Alterou'} ${TABELA[a.tabela] || a.tabela.replace(/_/g, ' ')}${camposMudados.length ? ': ' + camposMudados.map(k => (CAMPO[k] || k).toLowerCase()).join(', ') : ''}`,
        det: ac === 'update' ? camposMudados.map(k => `${CAMPO[k] || k}: ${valorLegivel(k, a.antes?.[k])} → ${valorLegivel(k, a.depois?.[k])}`).join(' · ').slice(0, 300) : resumoLinha(a.depois || a.antes || {}) }]; })),
    pessoas: byObj(pessoas, r => ({ id: r.id, esc: r.escritorio_id, nome: r.nome, email: r.email || '', funcao: r.funcao || '', acesso: r.acesso === 'convidado' && emailsAtivos.has(r.email) ? 'ativo' : r.acesso, expira: dia(r.expira), convidadoEm: ms(r.convidado_em), removido: r.removido })),
    cfg: cfg.length ? { geral: { honor: Number(cfg[0].valor) } } : {},
  };
  for (const [col, ids] of Object.entries({ proc: procs, cust: custas, esc: escs, pubs, prazos, dem: dems, msgs, acordos: acs, parc: parcs, dividas: divs, pessoas }))
    knownIds[col] = new Set(ids.map(r => r.id));
  knownIds.fech = new Set(Object.keys(db.fech));
  return { proc: procs.map(procDoBanco), cust: custas.map(custaDoBanco), esc: escs.map(escDoBanco), db, names };
}

// ---------- gravação ----------
const agora = () => new Date().toISOString();
const dtIso = v => v ? (typeof v === 'number' ? new Date(v).toISOString() : v) : null;
async function upd(tabela, id, linha) { if (!Object.keys(linha).length) return; const { error } = await sb.from(tabela).update(linha).eq('id', id); if (error) throw error; }
async function ins(tabela, linha) { const { error } = await sb.from(tabela).insert(linha); if (error) throw error; }
function mapa(patch, M) { const o = {}; for (const [k, v] of Object.entries(patch)) if (M[k]) Object.assign(o, M[k](v)); return o; }
async function procIdPorNumero(numero) {
  const n = String(numero || '').split(' · ')[0];
  const { data } = await sb.from('processos').select('id').eq('numero_cnj', n).order('incidente').limit(1);
  return data?.[0]?.id || null;
}

const GRAVA = {
  async proc(id, p, novo) {
    if (!isUuid(id) || (novo && !knownIds.proc?.has(id))) {
      const numero = String(p.numero || '').split(' · ')[0];
      const { error } = await sb.from('processos').insert({ numero_cnj: numero, parte_contraria: nul(p.parte), acao: nul(p.acao), polo: 'revisar', origem: 'publicacao', a_revisar: true });
      if (error && !/duplicate/i.test(error.message)) throw error; VJ.recarregar(); return;
    }
    await upd('processos', id, mapa(p, PROC_W));
  },
  async pubs(id, p, novo) {
    if (novo && !knownIds.pubs?.has(id)) return ins('publicacoes', { id, fonte: 'manual', hash: id, numero_cnj: nul(p.numero), tribunal_sigla: nul(p.tribunal), orgao: nul(p.orgao), disponibilizada_em: p.disp, destinatarios: nul(p.partes), tipo_ato: nul(p.tipo), providencia: nul(p.providencia), prazo_dias: p.dias || null, contagem: p.cont || 'uteis', urgente: p.urgencia === 'alta', resumo: nul(p.resumo), texto: p.texto || '(texto não guardado)', status: ST_PUB_R[p.status] || 'revisar' });
    const l = {};
    if ('status' in p) { l.status = ST_PUB_R[p.status] || 'revisar'; if (l.status === 'revisar') { l.revisada_por = null; l.revisada_em = null; } else { l.revisada_por = ME.id; l.revisada_em = agora(); } }
    if ('disp' in p) l.disponibilizada_em = p.disp; if ('dias' in p) l.prazo_dias = +p.dias || null; if ('cont' in p) l.contagem = p.cont;
    if ('providencia' in p) l.providencia = p.providencia; if ('tipo' in p) l.tipo_ato = p.tipo;
    // ciência do escritório: o banco grava quem e quando (só o escritório do processo consegue)
    if ('ciencia' in p) l.ciencia_em = p.ciencia ? agora() : null;
    await upd('publicacoes', id, l);
  },
  async prazos(id, p, novo) {
    if (novo && !knownIds.prazos?.has(id)) {
      const proc = isUuid(p.proc) ? p.proc : await procIdPorNumero(p.numero);
      if (!proc) throw new Error('Processo não encontrado para o prazo');
      return ins('prazos', { id, processo_id: proc, descricao: p.desc || 'Prazo', vencimento: p.venc, disponibilizada_em: nul(p.disp), status: p.status === 'cumprido' ? 'cumprido' : 'aberto', publicacao_id: isUuid(p.pub) ? p.pub : null, escritorio_id: isUuid(p.esc) ? p.esc : null, criado_por: ME.id });
    }
    const l = {};
    if ('status' in p) { l.status = ['aberto', 'cumprido', 'cancelado'].includes(p.status) ? p.status : 'aberto'; if (l.status === 'cumprido') { l.cumprido_em = dtIso(p.cumpridoEm) || agora(); l.cumprido_por = ME.id; } else { l.cumprido_em = null; l.cumprido_por = null; } }
    if ('venc' in p) l.vencimento = p.venc; if ('desc' in p) l.descricao = p.desc; if ('esc' in p) l.escritorio_id = isUuid(p.esc) ? p.esc : null;
    await upd('prazos', id, l);
  },
  async esc(id, p, novo) {
    if (novo && !knownIds.esc?.has(id)) return ins('escritorios', { id, ...mapa({ tipo: '', ...p }, ESC_W) });
    await upd('escritorios', id, mapa(p, ESC_W));
  },
  async cust(id, p, novo) {
    if (p.excluida) { const { error } = await sb.from('custas').delete().eq('id', id); if (error) throw error; return; }
    const l = {};
    if ('numero' in p) { l.numero_cnj = nul(p.numero); l.processo_id = p.numero ? await procIdPorNumero(p.numero) : null; }
    if ('parte' in p) l.parte = nul(p.parte); if ('descricao' in p) l.descricao = p.descricao || 'Custa'; if ('valor' in p) l.valor = +p.valor || 0;
    if ('prazo' in p) l.prazo_fatal = nul(p.prazo); if ('guia' in p) l.guia_path = nul(p.guia); if ('comprovante' in p) l.comprovante_path = nul(p.comprovante);
    if ('status' in p) l.status = ST_CUSTA_R[p.status] || 'solicitada'; if ('pagamento' in p) l.pago_em = nul(p.pagamento);
    if ('esc' in p) l.escritorio_id = isUuid(p.esc) ? p.esc : null;
    if ('tipo' in p) l.tipo = p.tipo === 'deposito_recursal' ? 'deposito_recursal' : 'custa';
    if (novo && !knownIds.cust?.has(id)) return ins('custas', { id, descricao: 'Custa', valor: 0, origem: p.origem === 'Escritório' ? 'escritorio' : 'sistema', solicitado_por: ME.id, ...l });
    await upd('custas', id, l);
  },
  async dem(id, p, novo) {
    const l = {};
    if ('proc' in p) l.processo_id = p.proc; if ('esc' in p) l.escritorio_id = p.esc; if ('assunto' in p) l.assunto = p.assunto; if ('msg' in p) l.mensagem = p.msg;
    if ('prazo' in p) l.responder_ate = nul(p.prazo); if ('status' in p) l.status = p.status; if ('resposta' in p) l.resposta = p.resposta;
    if (novo && !knownIds.dem?.has(id)) return ins('demandas', { id, criado_por: ME.id, ...l });
    await upd('demandas', id, l);
  },
  async msgs(id, p, novo) { if (novo && !knownIds.msgs?.has(id)) return ins('mensagens', { id, demanda_id: p.dem, texto: p.texto }); },
  async acordos(id, p, novo) {
    const l = {};
    if ('proc' in p) l.processo_id = isUuid(p.proc) ? p.proc : null; if ('faixa' in p) l.faixa = p.faixa == null || p.faixa === '' ? null : +p.faixa + 1;
    if ('base' in p) l.valor_base = p.base; if ('desc' in p) l.desconto_pct = p.desc;
    if ('forma' in p) l.forma_pagamento = ['a_vista', 'entrada_parcelado', 'parcelado'].includes(p.forma) ? p.forma : null;
    if ('entrada' in p) l.valor_entrada = +p.entrada > 0 ? +p.entrada : null; if ('entradaVenc' in p) l.entrada_vencimento = nul(p.entradaVenc);
    if ('titular' in p) l.titular = p.titular === 'cristina' ? 'cristina' : 'vulp';
    if ('parc' in p) l.parcelas = p.parc; if ('total' in p) l.valor_total = p.total; if ('fora' in p) l.fora_da_alcada = !!p.fora;
    if ('status' in p) l.status = ST_AC_R[p.status] || 'proposta'; if ('aprovadoPor' in p) l.aprovado_por = nul(p.aprovadoPor); if ('aprovadoEm' in p) l.aprovado_em = dtIso(p.aprovadoEm);
    if (novo && !knownIds.acordos?.has(id)) return ins('acordos', { id, criado_por: ME.id, ...l });
    await upd('acordos', id, l);
  },
  async parc(id, p, novo) {
    if (novo && !knownIds.parc?.has(id)) return ins('acordo_parcelas', { id, acordo_id: p.ac, numero: p.n, vencimento: p.venc, valor: p.valor });
    const l = {}; if ('pago' in p) l.pago_em = nul(p.pago); if ('venc' in p) l.vencimento = p.venc; if ('valor' in p) l.valor = p.valor;
    await upd('acordo_parcelas', id, l);
  },
  async dividas(id, p, novo) {
    const l = {};
    if ('cliente' in p) l.cliente = p.cliente; if ('doc' in p) l.documento = nul(p.doc); if ('contrato' in p) l.contrato = nul(p.contrato);
    if ('valor' in p) l.valor_original = +p.valor || 0; if ('base' in p) l.data_base = p.base; if ('indice' in p) l.indice = nul(p.indice);
    if ('juros' in p) l.juros_am = +p.juros || 0; if ('multa' in p) l.multa_pct = +p.multa || 0;
    if ('regra' in p) l.regra_origem = ['contrato', 'sentenca', 'a_definir'].includes(p.regra) ? p.regra : 'a_definir';
    if ('situacao' in p) l.situacao = p.situacao; if ('proc' in p) l.processo_id = isUuid(p.proc) ? p.proc : null;
    if (novo && !knownIds.dividas?.has(id)) return ins('dividas', { id, ...l });
    await upd('dividas', id, l);
  },
  async fech(id, p) {
    const { error } = await sb.from('fechamentos').upsert({ mes: id + '-01', provavel: p.prov, possivel: p.poss, remoto: p.rem, sem_prognostico: p.sem, a_recuperar_vulp: p.recV, a_recuperar_cristina: p.recC, risco_sucumbencia: p.sucumb, detalhes: p.ativo ? { ativo: p.ativo } : null, fechado_por: ME.id, fechado_em: agora() });
    if (error) throw error;
  },
  async cfg(id, p) {
    if ('honor' in p) { const { error } = await sb.from('parametros').upsert({ chave: 'honorarios_sucumbencia_pct', valor: +p.honor || 0, atualizado_em: agora() }); if (error) throw error; }
  },
  async perfis(id, p) {
    const l = {}; if ('papel' in p) l.papel = p.papel; if ('esc' in p) l.escritorio_id = isUuid(p.esc) ? p.esc : null;
    await upd('perfis', id, l);
  },
  async pessoas(id, p, novo, atual) {
    const d = { ...atual, ...p };
    const linha = { escritorio_id: d.esc, nome: d.nome || '', email: nul((d.email || '').toLowerCase()), funcao: nul(d.funcao), acesso: d.acesso || 'sem', expira: nul(d.expira), convidado_em: dtIso(d.convidadoEm), removido: !!d.removido };
    if (isUuid(id) && knownIds.pessoas?.has(id)) await upd('pessoas_escritorio', id, linha);
    else { const { error } = await sb.from('pessoas_escritorio').insert(isUuid(id) ? { id, ...linha } : linha); if (error) throw error; }
    if ('acesso' in p && linha.email) {
      if (p.acesso === 'convidado') {
        const { error } = await sb.from('convites').upsert({ email: linha.email, nome: linha.nome || null, papel: 'escritorio', escritorio_id: linha.escritorio_id, expira_em: new Date(Date.now() + 7 * 864e5).toISOString(), usado_em: null, enviado_em: null, criado_por: ME.id });
        if (error) throw error;
      } else if (p.acesso === 'revogado' || p.acesso === 'sem') {
        await sb.from('convites').delete().eq('email', linha.email).is('usado_em', null);
        if (p.acesso === 'revogado') await sb.from('perfis').update({ ativo: false }).eq('email', linha.email).neq('id', ME.id);
      }
    }
    if (!isUuid(id) || !knownIds.pessoas?.has(id)) VJ.recarregar();
  },
};
const APAGA = {
  async perfis(id) { await upd('perfis', id, { ativo: false }); },
  async prazos(id) { const { error } = await sb.from('prazos').delete().eq('id', id); if (error) throw error; },
  async dem(id) { const { error } = await sb.from('demandas').delete().eq('id', id); if (error) throw error; },
  async dividas(id) { const { error } = await sb.from('dividas').delete().eq('id', id); if (error) throw error; },
};
// "DB" no formato que as telas esperam: DB.doc('colecao/id').set|update|delete
function db(S) {
  return {
    doc(path) {
      const [col, id] = path.split('/');
      const run = async (fn) => { if (col === 'audit') return; try { await fn(); } catch (e) { console.error(col, id, e); throw e; } };
      return {
        set: patch => run(() => GRAVA[col]?.(id, patch, true, {})),
        update: patch => run(() => GRAVA[col]?.(id, patch, false, S.db[col]?.[id] || {})),
        delete: () => run(() => APAGA[col]?.(id)),
      };
    },
  };
}
async function andamentos(id) {
  const { data } = await sb.from('andamentos').select('ocorrido_em,nome,complemento').eq('processo_id', id).order('ocorrido_em', { ascending: false }).limit(300);
  return (data || []).map(a => ({ d: dia(a.ocorrido_em), nome: a.nome, comp: a.complemento || '' }));
}
async function convidar(v) {
  const { error } = await sb.from('convites').upsert({ email: v.email.trim().toLowerCase(), nome: v.nome || null, papel: v.papel, escritorio_id: v.papel === 'escritorio' ? (v.esc || null) : null, expira_em: new Date(Date.now() + 7 * 864e5).toISOString(), usado_em: null, enviado_em: null, criado_por: ME.id });
  if (error) throw error;
}
async function cancelarConvite(email) { const { error } = await sb.from('convites').delete().eq('email', email); if (error) throw error; }

// ---------- login ----------
const L = { etapa: 'email', email: '', erro: '', fator: null, qr: '', segredo: '' };
const ARTE = `<svg viewBox="0 0 520 640" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><clipPath id="lgsl"><rect x="0" y="0" width="300" height="420" rx="40"/></clipPath></defs>
  <rect x="0" y="0" width="300" height="420" rx="40" fill="#07384d"/><g clip-path="url(#lgsl)" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round">
  <path d="M0 300a120 120 0 0 1 120 120"/><path d="M0 220a200 200 0 0 1 200 200"/><path d="M0 140a280 280 0 0 1 280 280"/><path d="M0 60a360 360 0 0 1 360 360"/></g>
  <rect x="324" y="40" width="120" height="380" rx="60" fill="#5adce8"/><circle cx="484" cy="110" r="36" fill="#e046ca"/>
  <rect x="324" y="444" width="196" height="196" rx="36" fill="#dceb15"/><rect x="0" y="444" width="300" height="196" rx="36" fill="#e6f8fa"/></svg>`;
const LOGO = document.querySelector('.side .logo svg')?.outerHTML || '';
function telaLogin() {
  const el = document.getElementById('entrar'); document.body.classList.remove('logado'); el.hidden = false;
  const corpo = !ok ? `<h1>Configuração incompleta</h1><p>Preencha <b>config.js</b> com o endereço do Supabase e a chave publicável.</p>` : ({
    email: `<p class="eb">Acesso</p><h1>Entrar no Vulp Jus</h1><p class="lead">Informe o seu e-mail. Enviamos um código de acesso.</p>
      <form id="fl" class="lgf"><label class="f">E-mail<input type="email" name="email" autocomplete="email" required value="${esc(L.email)}" autofocus></label>
      <button class="btn p">Enviar código</button></form><p class="mini">Já recebeu um código? <button class="lnk" data-a="tenho">Digitar o código</button></p>`,
    codigo: `<p class="eb">Passo 1 de 2</p><h1>Digite o código</h1><p class="lead">Enviamos um código de 8 dígitos para <b>${esc(L.email)}</b>. Ele vale por 10 minutos.</p>
      <form id="fl" class="lgf">${L.email ? '' : '<label class="f">E-mail<input type="email" name="email" required></label>'}<label class="f">Código<input class="code" name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required autofocus></label>
      <button class="btn p">Continuar</button></form><p class="mini"><button class="lnk" data-a="voltar">Usar outro e-mail ou pedir novo código</button></p>`,
    cadastrar: `<p class="eb">Passo 2 de 2 · primeiro acesso</p><h1>Cadastre o autenticador</h1><p class="lead">No Google Authenticator ou Microsoft Authenticator, toque em <b>+</b> e leia o QR code.</p>
      <div class="qr"><img alt="QR code do autenticador" src="${esc(L.qr)}"></div>
      <details class="mini"><summary>Sem câmera? Ver o código para digitar</summary><code class="secret">${esc(L.segredo)}</code><span>Não compartilhe este código com ninguém.</span></details>
      <form id="fl" class="lgf"><label class="f">Código de 6 dígitos do aplicativo<input class="code" name="totp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label><button class="btn p">Confirmar</button></form>`,
    verificar: `<p class="eb">Passo 2 de 2</p><h1>Código do autenticador</h1><p class="lead">Abra o aplicativo autenticador e digite o código de 6 dígitos do Vulp Jus.</p>
      <form id="fl" class="lgf"><label class="f">Código<input class="code" name="totp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required autofocus></label><button class="btn p">Entrar</button></form>
      <p class="mini"><button class="lnk" data-a="sair">Sair</button></p>`,
    carregando: `<p class="eb">Entrando</p><h1>Carregando a carteira…</h1><div class="skel" style="height:120px"></div>`,
  }[L.etapa]);
  el.innerHTML = `<div class="lgw"><section class="lgc"><a class="logo">${LOGO}<div><b>Vulp Jus</b><small>Contencioso Vulp Air</small></div></a>
    <div class="lgb">${L.erro ? `<div class="alert warn" role="alert"><div><b>Não deu certo</b>${esc(L.erro)}</div></div>` : ''}${corpo}</div>
    <p class="mini lgr">Acesso só por convite, com código no e-mail e autenticador.</p></section>
    <aside class="lga">${ARTE}</aside></div>`;
  const f = document.getElementById('fl');
  f?.addEventListener('submit', async ev => {
    ev.preventDefault(); const b = f.querySelector('button'); b.disabled = true; L.erro = '';
    try { await passo(Object.fromEntries(new FormData(f))); } catch (e) { L.erro = traduz(e); telaLogin(); }
  });
  el.querySelector('[data-a=voltar]')?.addEventListener('click', () => { L.etapa = 'email'; L.erro = ''; telaLogin(); });
  el.querySelector('[data-a=tenho]')?.addEventListener('click', () => { L.email = (el.querySelector('input[name=email]')?.value || '').trim().toLowerCase(); L.etapa = 'codigo'; L.erro = ''; telaLogin(); });
  el.querySelector('[data-a=sair]')?.addEventListener('click', sair);
}
function traduz(e) {
  const m = e?.message || String(e);
  if (/restrito|convite/i.test(m)) return 'Este e-mail não tem acesso. Peça um convite ao jurídico da Vulp Air.';
  if (/rate|security purposes|seconds/i.test(m)) return 'Por segurança, só dá para pedir um código novo a cada 60 segundos. Espere um pouco e tente de novo.';
  if (/expired|invalid|token/i.test(m) && L.etapa === 'codigo') return 'Código inválido ou expirado. Confira ou peça um novo.';
  if (/totp|code|invalid/i.test(m)) return 'Código do autenticador incorreto. Confira se o relógio do celular está certo e tente de novo.';
  if (/permission denied/i.test(m)) return 'O banco recusou o acesso (' + m + '). Fale com o administrador do sistema.';
  return m;
}
async function passo(v) {
  if (L.etapa === 'email') {
    L.email = String(v.email || '').trim().toLowerCase();
    const { error } = await sb.auth.signInWithOtp({ email: L.email, options: { shouldCreateUser: true } }); if (error) throw error;
    L.etapa = 'codigo'; return telaLogin();
  }
  if (L.etapa === 'codigo') {
    if (v.email) L.email = String(v.email).trim().toLowerCase();
    const { error } = await sb.auth.verifyOtp({ email: L.email, token: String(v.codigo).trim(), type: 'email' }); if (error) throw error;
    return segundoFator();
  }
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: L.fator, code: String(v.totp).trim() }); if (error) throw error;
  return entrar();
}
async function segundoFator() {
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === 'aal2') return entrar();
  const { data: fs, error } = await sb.auth.mfa.listFactors(); if (error) throw error;
  const v = (fs?.totp || []).find(f => f.status === 'verified');
  if (v) { L.fator = v.id; L.etapa = 'verificar'; L.erro = ''; return telaLogin(); }
  for (const f of (fs?.all || []).filter(f => f.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
  const { data, error: e2 } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Vulp Jus', issuer: 'Vulp Jus' }); if (e2) throw e2;
  L.fator = data.id; L.qr = data.totp.qr_code; L.segredo = data.totp.secret; L.etapa = 'cadastrar'; L.erro = ''; telaLogin();
}
async function entrar() {
  L.etapa = 'carregando'; telaLogin();
  const { data: { user } } = await sb.auth.getUser();
  const { data: p, error } = await sb.from('perfis').select('*').eq('id', user.id).maybeSingle();
  if (error) throw error;
  if (!p || !p.ativo) { await sb.auth.signOut(); L.etapa = 'email'; throw new Error(!p ? 'Seu acesso ainda não foi liberado. Fale com o jurídico da Vulp Air.' : 'Seu acesso está desativado. Fale com o jurídico da Vulp Air.'); }
  ME = p; INTERNO = p.papel !== 'escritorio';
  sb.rpc('registrar_acesso').then(() => {}, () => {});
  const dados = await carregar();
  document.getElementById('entrar').hidden = true; document.body.classList.add('logado');
  window.VJ_iniciar?.(dados, p);
}
async function sair() { try { await sb.auth.signOut(); } catch (_) {} location.hash = ''; location.reload(); }

let recarregando = null;
// Indicadores: recebimentos (polo ativo), pagamentos (polo passivo) e classificação dos processos.
const fin = {
  async listar() {
    const [rec, pag] = await Promise.all([
      todos(sb.from('recebimentos').select('*').order('recebido_em', { ascending: false })),
      todos(sb.from('pagamentos').select('*').order('pago_em', { ascending: false })),
    ]);
    return { rec, pag };
  },
  async inserir(tabela, o) {
    if (!['recebimentos', 'pagamentos'].includes(tabela)) throw new Error('tabela inválida');
    const { error } = await sb.from(tabela).insert(o); if (error) throw error;
  },
  async apagar(tabela, id) {
    if (!['recebimentos', 'pagamentos'].includes(tabela)) throw new Error('tabela inválida');
    const { error } = await sb.from(tabela).delete().eq('id', id); if (error) throw error;
  },
  async classificar(id, o) {
    const l = {};
    if ('causa' in o) l.causa_pedir = nul(o.causa);
    if ('uf' in o) l.uf = /^[A-Z]{2}$/.test(o.uf || '') ? o.uf : null;
    if ('transito' in o) l.transito_em_julgado_em = nul(o.transito);
    if ('encerrado' in o) l.encerrado = !!o.encerrado;
    const { error } = await sb.from('processos').update(l).eq('id', id); if (error) throw error;
  },
  // Planilha de Débitos do financeiro: um cliente por arquivo. Mesmo CPF/CNPJ = atualização da mesma dívida.
  async importarDebito(d) {
    const doc = String(d.documento || '').replace(/\D/g, '');
    const { data: ex, error: e1 } = await sb.from('dividas').select('id, documento, importacoes');
    if (e1) throw e1;
    const atual = doc ? (ex || []).find(x => String(x.documento || '').replace(/\D/g, '') === doc) : null;
    const l = {
      cliente: d.cliente, documento: d.documento || null, filial: d.filial || null, valor_original: d.principal,
      data_base: d.dataBase, regra_origem: 'contrato', indice: d.indexador || null, juros_am: d.jurosAm || 0, multa_pct: d.multaPct || 0,
      honorarios_pct: d.honorariosPct ?? null, custas_previstas: d.custas ?? null, total_debito: d.total ?? null,
      valor_atualizado: d.total ?? null, valor_atualizado_em: new Date().toISOString(), data_calculo: d.dataCalculo || null,
      itens: d.itens, importada_em: new Date().toISOString(), origem: 'financeiro',
    };
    if (atual) {
      const { error } = await sb.from('dividas').update({ ...l, importacoes: (atual.importacoes || 0) + 1 }).eq('id', atual.id);
      if (error) throw error; return { atualizada: true };
    }
    const { error } = await sb.from('dividas').insert({ ...l, importacoes: 1, recebida_em: new Date().toISOString().slice(0, 10), status_ajuizamento: 'recebida' });
    if (error) throw error; return { atualizada: false };
  },
  async ajuizamento(id, o) {
    const l = { status_ajuizamento: o.aj };
    if (o.aj === 'ajuizada') l.ajuizada_em = o.ajuizada || new Date().toISOString().slice(0, 10);
    const { error } = await sb.from('dividas').update(l).eq('id', id); if (error) throw error;
  },
};
// Relatório mensal dos trabalhistas (escritório do Dr. José): atualiza reclamante, risco, valores e fase.
const trab = {
  async aplicar(itens) {
    let atualizados = 0, criados = 0; const erros = [];
    for (const it of itens) {
      const r = it.id ? await sb.from('processos').update(it.patch).eq('id', it.id)
        : await sb.from('processos').insert({ ...it.patch, origem: 'relatorio_trabalhista' });
      if (r.error) erros.push(`${it.numero}: ${r.error.message}`); else if (it.id) atualizados++; else criados++;
    }
    return { atualizados, criados, erros };
  },
};
// Histórico de acordos (planilha de recuperação de crédito): grava acordos e parcelas de uma vez.
// Reimportar atualiza os mesmos acordos; parcela paga vira recebimento e acordo cumprido encerra o processo (no banco).
const acordos = {
  async importar(itens) {
    const { data, error } = await sb.rpc('importar_acordos', { itens });
    if (error) throw error;
    return data;
  },
};
// Cadastro manual pelo número CNJ (processo que os robôs não trouxeram). Tribunal e ano saem do número;
// andamentos e parte contrária chegam depois pelo DataJud e pelo DJEN.
async function novoProcesso(o) {
  const d = String(o.numero || '').replace(/\D/g, '');
  if (d.length !== 20) throw new Error('o número CNJ tem 20 dígitos (0000000-00.0000.0.00.0000)');
  const numero = `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16)}`;
  const id = crypto.randomUUID();
  const { error } = await sb.from('processos').insert({ id, numero_cnj: numero, tribunal_sigla: o.sigla || null, polo: o.polo || 'revisar',
    parte_contraria: nul(o.parte), acao: nul(o.acao), escritorio_id: isUuid(o.esc) ? o.esc : null, origem: 'manual', a_revisar: false });
  if (error) throw error;
  return id;
}
// Conversa em grupo de cada processo (jurídico + escritório). Aviso de mensagem nova pelo próprio sistema.
const msgDoBanco = r => ({ id: r.id, proc: r.processo_id, texto: r.texto, by: r.autor_id || '', nome: r.autor_nome || '', org: r.autor_org || '', at: ms(r.criado_em),
  tipo: r.tipo || 'texto', refId: r.ref_id || '', refTitulo: r.ref_titulo || '', refTexto: r.ref_texto || '', retorno: dia(r.retorno_ate),
  resolvida: ms(r.resolvida_em), resolvidaPor: r.resolvida_por || '', upd: r.atualizado_em });
const conv = {
  async listar() {
    const [m, l] = await Promise.all([paginado('mensagens', '*', 'criado_em'), todos(sb.from('conversas_lidas').select('processo_id,lido_em'))]);
    return { msgs: m.map(msgDoBanco), lidas: Object.fromEntries(l.map(x => [x.processo_id, ms(x.lido_em)])), ate: m.reduce((a, x) => (x.atualizado_em > a ? x.atualizado_em : a), '') };
  },
  async desde(ate) {
    const d = await todos(sb.from('mensagens').select('*').gt('atualizado_em', ate || '1970-01-01').order('atualizado_em').limit(500));
    return { msgs: d.map(msgDoBanco), ate: d.length ? d[d.length - 1].atualizado_em : ate };
  },
  async enviar(o) {
    const { data, error } = await sb.from('mensagens').insert({ processo_id: o.proc, texto: o.texto, tipo: o.tipo || 'texto', ref_id: nul(o.refId),
      ref_titulo: nul(o.refTitulo), ref_texto: nul(o.refTexto), retorno_ate: nul(o.retorno) }).select('*').single();
    if (error) throw error; return msgDoBanco(data);
  },
  async resolver(id, sim) {
    const { data, error } = await sb.from('mensagens').update({ resolvida_em: sim ? agora() : null }).eq('id', id).select('*').single();
    if (error) throw error; return msgDoBanco(data);
  },
  async lida(proc) { await sb.from('conversas_lidas').upsert({ perfil_id: ME.id, processo_id: proc, lido_em: agora() }); },
  // Mensagem nova chega na hora (Realtime); se o Realtime não estiver ligado no projeto, a tela consulta a cada 20 segundos.
  ouvir(fn) {
    try { return sb.channel('mensagens').on('postgres_changes', { event: '*', schema: 'public', table: 'mensagens' }, p => p.new && fn(msgDoBanco(p.new))).subscribe(); }
    catch (_) { return null; }
  },
};
const VJ = window.VJ = {
  sb, db, andamentos, convidar, cancelarConvite, sair, fin, trab, novoProcesso, acordos, conv,
  get me() { return ME; }, get convites() { return CONVITES; },
  recarregar() { if (!recarregando) recarregando = new Promise(r => setTimeout(r, 400)).then(carregar).then(d => window.VJ_atualizar?.(d)).catch(e => console.error(e)).finally(() => { recarregando = null; }); return recarregando; },
};
document.addEventListener('DOMContentLoaded', async () => {
  if (!ok) return telaLogin();
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return telaLogin();
    await segundoFator();
  } catch (e) { L.erro = traduz(e); L.etapa = L.etapa === 'carregando' ? 'email' : L.etapa; telaLogin(); }
});
})();
