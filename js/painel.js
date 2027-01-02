// Painel de quadros: abas, tipos de quadro e a grade (4 colunas no celular; 8 ou 12 no computador). Só contas, sem tela.
// Um quadro é { id, k (tipo), x, y, w, h, silo? } em casinhas da grade. As funções devolvem uma lista nova.
// Regra da grade: a ordem da lista manda. Cada quadro ocupa o primeiro espaço livre, de cima para baixo, e nunca sobra buraco
// onde caberia um quadro. Mover é trocar a ordem: o quadro entra no lugar possível mais perto do dedo.
export const COLUNAS = 4;
const MAIOR = 4;
export const NOME_ABA_MAX = 14;

export const GRUPOS = ['Lote atual', 'Silos e ração', 'Financeiro', 'Resultados', 'Dia a dia'];
export const TIPOS = {
  lote: { nome: 'Resumo do lote', texto: 'Dia, aves vivas e mortalidade', grupo: 'Lote atual', min: [2, 1], ini: [4, 1] },
  peso: { nome: 'Peso x ideal', texto: 'Última pesagem contra a tabela', grupo: 'Lote atual', min: [2, 1], ini: [4, 2] },
  mort: { nome: 'Mortalidade', texto: '% do lote e mortes por dia', grupo: 'Lote atual', min: [1, 1], ini: [2, 1] },
  iep: { nome: 'IEP e conversão', texto: 'Estimados, do dia 21 em diante', grupo: 'Lote atual', min: [1, 1], ini: [2, 1] },
  silos: { nome: 'Silos', texto: 'Os 3 silos juntos', grupo: 'Silos e ração', min: [1, 1], ini: [4, 2] },
  silo: { nome: 'Um silo', texto: 'Você escolhe qual', grupo: 'Silos e ração', min: [1, 1], ini: [2, 2] },
  seca: { nome: 'Próximo silo a secar', texto: 'Qual silo e em quantas horas', grupo: 'Silos e ração', min: [1, 1], ini: [2, 1] },
  luz: { nome: 'Luz de hoje', texto: 'Hora que apaga e que acende', grupo: 'Lote atual', min: [1, 1], ini: [2, 1] },
  valor: { nome: 'Último lote em R$', texto: 'Valor do acerto e R$ por ave', grupo: 'Financeiro', min: [1, 1], ini: [2, 2] },
  medias: { nome: 'Médias dos lotes', texto: 'Valor, R$ por ave, IEP, conversão', grupo: 'Financeiro', min: [1, 1], ini: [2, 2] },
  evol: { nome: 'Evolução dos lotes', texto: 'Valor e IEP, lote a lote', grupo: 'Financeiro', min: [1, 1], ini: [4, 2] },
  porAve: { nome: 'R$ por ave', texto: 'Cada lote, com o melhor e o pior', grupo: 'Financeiro', min: [1, 1], ini: [4, 2] },
  porKg: { nome: 'R$ por kg entregue', texto: 'Valor do acerto pelo peso das aves', grupo: 'Financeiro', min: [1, 1], ini: [4, 1] },
  ultimo: { nome: 'Último e melhor IEP', texto: 'IEP, conversão e peso', grupo: 'Resultados', min: [2, 1], ini: [4, 2] },
  lancar: { nome: 'Lançar rápido', texto: 'Mortes, peso, ração e silos', grupo: 'Dia a dia', min: [1, 1], ini: [4, 1] },
  notas: { nome: 'Tarefas e notas', texto: 'O que falta fazer', grupo: 'Dia a dia', min: [1, 1], ini: [2, 2] },
  backup: { nome: 'Backup', texto: 'Há quantos dias mandou a cópia', grupo: 'Dia a dia', min: [1, 1], ini: [2, 1] },
};

/** Os quadros de dinheiro, no topo do arranjo Resultados. */
const FINANCEIROS = [['valor', 0, 0, 2, 2], ['medias', 2, 0, 2, 2], ['evol', 0, 2, 4, 2], ['porAve', 0, 4, 4, 2], ['porKg', 0, 6, 4, 1]];
const VERSAO = 2; // 2: ganhou os quadros financeiros

export const ARRANJOS = {
  lote: { nome: 'Lote', texto: 'o dia a dia', quadros: [['lote', 0, 0, 4, 1], ['mort', 0, 1, 2, 1], ['iep', 2, 1, 2, 1], ['silos', 0, 2, 4, 2], ['peso', 0, 4, 4, 2], ['luz', 0, 6, 2, 1], ['backup', 2, 6, 2, 1]] },
  silos: { nome: 'Silos e ração', texto: 'cada silo', quadros: [['silo', 0, 0, 2, 3, 's1'], ['silo', 2, 0, 2, 3, 's2'], ['silo', 0, 3, 2, 2, 's3'], ['seca', 2, 3, 2, 2], ['luz', 0, 5, 4, 1], ['lancar', 0, 6, 4, 1]] },
  resultados: { nome: 'Resultados', texto: 'dinheiro, lotes e médias', quadros: [...FINANCEIROS, ['ultimo', 0, 7, 4, 2], ['iep', 0, 9, 2, 2], ['peso', 2, 9, 2, 2], ['mort', 0, 11, 4, 2]] },
  acao: { nome: 'Ação do dia', texto: 'o que fazer agora', quadros: [['lancar', 0, 0, 4, 1], ['notas', 0, 1, 2, 3], ['seca', 2, 1, 2, 1], ['mort', 2, 2, 2, 1], ['luz', 2, 3, 2, 1], ['backup', 0, 4, 2, 1], ['silos', 2, 4, 2, 1]] },
};

export const quadrosDoArranjo = (qual) => ARRANJOS[qual].quadros
  .map(([k, x, y, w, h, silo], i) => ({ id: `${qual}-${i + 1}`, k, x, y, w, h, ...(silo && { silo }) }));

export const painelInicial = () => ({
  v: VERSAO,
  abas: [['Lote', 'lote'], ['Resultados', 'resultados'], ['Ação', 'acao']].map(([nome, a]) => ({ nome, quadros: quadrosDoArranjo(a) })),
});

const entre = (n, a, b) => Math.min(b, Math.max(a, n));
export const sobrepoe = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const linhasDe = (quadros) => quadros.reduce((m, q) => Math.max(m, q.y + q.h), 0);

/** Põe os quadros na ordem da lista, cada um no primeiro espaço livre. */
export function encaixar(lista, colunas = COLUNAS) {
  const linhas = []; // casinhas ocupadas de cada linha, um bit por coluna
  return lista.map((q) => {
    const faixa = (1 << q.w) - 1;
    for (let y = 0; ; y++) {
      for (let x = 0; x + q.w <= colunas; x++) {
        let livre = true;
        for (let r = y; r < y + q.h && livre; r++) livre = !((linhas[r] ?? 0) & (faixa << x));
        if (!livre) continue;
        for (let r = y; r < y + q.h; r++) linhas[r] = (linhas[r] ?? 0) | (faixa << x);
        return q.x === x && q.y === y ? q : { ...q, x, y };
      }
    }
  });
}
const iguais = (a, b) => a.every((q, i) => q === b[i]);
const deCima = (quadros) => [...quadros].sort((a, b) => a.y - b.y || a.x - b.x);

/** Já está sem buracos? */
export const arrumado = (quadros, colunas = COLUNAS) => iguais(quadros, encaixar(quadros, colunas));
/** Tira os buracos, mantendo a ordem em que os quadros aparecem na tela. */
export const arrumar = (quadros, colunas = COLUNAS) => (arrumado(quadros, colunas) ? quadros : encaixar(deCima(quadros), colunas));

/**
 * Os jeitos de encaixar `novo` entre os outros, um para cada vez na fila. Com `junto`, também levando os vizinhos de linha:
 * sem isso, um quadro de meia largura não passaria para baixo de um largo (deixaria um buraco do lado do vizinho).
 */
function jeitos(quadros, novo, colunas, junto) {
  const todos = arrumar(quadros, colunas);
  const eu = todos.find((q) => q.id === novo.id);
  const vizinhos = junto ? todos.filter((q) => q !== eu && q.y < eu.y + eu.h && eu.y < q.y + q.h) : [];
  const grupos = [[novo], ...(vizinhos.length ? [[novo, ...vizinhos], [...vizinhos, novo]] : [])];
  return grupos.flatMap((grupo) => {
    const outros = todos.filter((q) => !grupo.some((g) => g.id === q.id));
    return Array.from({ length: outros.length + 1 }, (_, i) => {
      const lista = encaixar([...outros.slice(0, i), ...grupo, ...outros.slice(i)], colunas);
      return { lista, q: lista.find((q) => q.id === novo.id) };
    });
  });
}
const mudanca = (lista, antes) => lista.reduce((t, q) => { const a = antes.find((x) => x.id === q.id); return a ? t + Math.abs(a.x - q.x) + Math.abs(a.y - q.y) : t; }, 0);

/**
 * Encaixa `novo` o mais perto possível de (x, y). Empate: o jeito que menos mexe nos outros.
 * `atual`: como está no meio de um arrasto; só troca se o lugar novo for claramente mais perto (senão fica indo e voltando).
 */
function aproximar(quadros, novo, x, y, colunas, { atual = null, serve = () => true, junto = false } = {}) {
  const antes = atual ?? quadros;
  const longe = (q) => Math.hypot(q.x - x, q.y - y);
  let melhor = null;
  for (const j of jeitos(quadros, novo, colunas, junto)) {
    if (!serve(j.q)) continue;
    const d = longe(j.q);
    if (melhor && d > melhor.d + 0.001) continue;
    const m = mudanca(j.lista, antes);
    if (!melhor || d < melhor.d - 0.001 || m < melhor.m) melhor = { lista: j.lista, d, m };
  }
  if (!melhor) return quadros;
  const eu = atual?.find((q) => q.id === novo.id);
  return eu && longe(eu) < melhor.d + 0.25 ? atual : melhor.lista;
}

/** Leva o quadro para perto de (x, y), em casinhas (pode ser quebrado, no meio do arrasto). */
export function mover(quadros, id, x, y, colunas = COLUNAS, atual = null) {
  const q = quadros.find((a) => a.id === id);
  return q ? aproximar(quadros, q, entre(x, 0, colunas - q.w), Math.max(0, y), colunas, { atual, junto: true }) : quadros;
}

/** Um passo pelas setas do teclado: o lugar possível mais perto naquela direção. */
export function passo(quadros, id, dx, dy, colunas = COLUNAS) {
  const q = quadros.find((a) => a.id === id);
  return q ? aproximar(quadros, q, q.x + dx, q.y + dy, colunas, { junto: true, serve: (n) => (dx ? (n.x - q.x) * dx > 0 : (n.y - q.y) * dy > 0) }) : quadros;
}

const comTamanho = (quadros, q, w, h, x, colunas) => (w === q.w && h === q.h ? quadros : aproximar(quadros, { ...q, w, h }, x, q.y, colunas));

/** `modo`: lados c, b, e, d (cima, baixo, esquerda, direita) ou cantos ce, cd, be, bd. dx/dy em casinhas. */
export function redimensionar(quadros, id, modo, dx, dy, colunas = COLUNAS) {
  const q = quadros.find((a) => a.id === id);
  if (!q) return quadros;
  const [minW, minH] = TIPOS[q.k].min;
  let { x, w, h } = q;
  if (modo.includes('d')) w = entre(q.w + dx, minW, Math.min(MAIOR, colunas - q.x));
  if (modo.includes('e')) { w = entre(q.w - dx, minW, Math.min(MAIOR, q.x + q.w)); x = q.x + q.w - w; }
  if (modo.includes('b')) h = entre(q.h + dy, minH, MAIOR);
  if (modo.includes('c')) h = entre(q.h - dy, minH, MAIOR);
  return comTamanho(quadros, q, w, h, x, colunas);
}

/** Botões de largura e altura. Sem espaço à direita, cresce para a esquerda. */
export function mudarTamanho(quadros, id, dw, dh, colunas = COLUNAS) {
  const q = quadros.find((a) => a.id === id);
  if (!q) return quadros;
  const [minW, minH] = TIPOS[q.k].min;
  const w = entre(q.w + dw, minW, MAIOR);
  return comTamanho(quadros, q, w, entre(q.h + dh, minH, MAIOR), Math.min(q.x, colunas - w), colunas);
}

export const tirar = (quadros, id, colunas = COLUNAS) => encaixar(arrumar(quadros, colunas).filter((q) => q.id !== id), colunas);

export function duplicar(quadros, id, novoId, colunas = COLUNAS) {
  const lista = arrumar(quadros, colunas);
  return encaixar(lista.flatMap((q) => (q.id === id ? [q, { ...q, id: novoId }] : [q])), colunas);
}

export const cabeNaTroca = (q, tipo) => q.w >= TIPOS[tipo].min[0] && q.h >= TIPOS[tipo].min[1];

export const trocar = (quadros, id, tipo, silo = 's1') => quadros.map((q) => {
  if (q.id !== id || !cabeNaTroca(q, tipo)) return q;
  const { silo: antigo, ...resto } = q;
  return { ...resto, k: tipo, ...(tipo === 'silo' && { silo: antigo ?? silo }) };
});

export const escolherSilo = (quadros, id, silo) => quadros.map((q) => (q.id === id ? { ...q, silo } : q));

/** Quadro novo: no primeiro espaço onde couber, ou embaixo de tudo. */
export function por(quadros, tipo, novoId, silo = 's1', colunas = COLUNAS) {
  const [w, h] = TIPOS[tipo].ini;
  return encaixar([...arrumar(quadros, colunas), { id: novoId, k: tipo, x: 0, y: 0, w, h, ...(tipo === 'silo' && { silo }) }], colunas);
}

// ---------- Celular e computador ----------
export const COLUNAS_PC = [8, 12];

/** Põe os quadros lado a lado, na ordem em que estavam, cada um no primeiro espaço livre. */
export const arrumarLado = (quadros, colunas) => encaixar(deCima(quadros), colunas);

/** Os quadros da aba nesta largura. O computador tem arranjo próprio (`pc`); até mexer nele, copia o do celular lado a lado. */
export function quadrosDe(aba, colunas = COLUNAS) {
  if (colunas === COLUNAS) return aba.quadros;
  const outro = COLUNAS_PC.map((c) => aba.pc?.[c]).find(Boolean);
  return aba.pc?.[colunas] ?? arrumarLado(outro ?? aba.quadros, colunas);
}

// ---------- Abas ----------
export const mudarQuadros = (painel, i, fn, colunas = COLUNAS) => ({
  ...painel,
  abas: painel.abas.map((a, j) => {
    if (j !== i) return a;
    const novos = fn(quadrosDe(a, colunas));
    return colunas === COLUNAS ? { ...a, quadros: novos } : { ...a, pc: { ...a.pc, [colunas]: novos } };
  }),
});
export const criarAba = (painel) => ({ ...painel, abas: [...painel.abas, { nome: `Aba ${painel.abas.length + 1}`, quadros: [] }] });
export function renomearAba(painel, i, nome) {
  const limpo = nome.trim().slice(0, NOME_ABA_MAX).trim();
  return limpo ? { ...painel, abas: painel.abas.map((a, j) => (j === i ? { ...a, nome: limpo } : a)) } : painel;
}
export const apagarAba = (painel, i) => (painel.abas.length < 2 ? painel : { ...painel, abas: painel.abas.filter((_, j) => j !== i) });

/** Confere o painel guardado (ou vindo de um backup): conserta o que dá e larga o que não conhece. Null se não há painel. */
export function limparPainel(p) {
  if (!Array.isArray(p?.abas)) return null;
  const abas = p.abas.filter((a) => a && typeof a.nome === 'string' && Array.isArray(a.quadros)).map((a) => {
    const pc = Object.fromEntries(COLUNAS_PC.filter((c) => Array.isArray(a.pc?.[c])).map((c) => [c, limparQuadros(a.pc[c], c)]));
    return { nome: a.nome.trim().slice(0, NOME_ABA_MAX) || 'Aba', quadros: limparQuadros(a.quadros, COLUNAS), ...(Object.keys(pc).length && { pc }) };
  });
  if (!abas.length) return null;
  return { v: VERSAO, abas: p.v >= VERSAO ? abas : comFinanceiros(abas) };
}

/** Painel guardado antes dos quadros financeiros: eles entram uma vez só, embaixo do que a pessoa já tinha na aba Resultados. */
function comFinanceiros(abas) {
  const i = abas.findIndex((a) => a.nome === 'Resultados');
  if (i < 0) return abas;
  const juntar = (quadros) => {
    const y0 = linhasDe(quadros), ja = new Set(quadros.map((q) => q.k));
    return [...quadros, ...FINANCEIROS.filter(([k]) => !ja.has(k)).map(([k, x, y, w, h]) => ({ id: `fin-${k}`, k, x, y: y0 + y, w, h }))];
  };
  return abas.map((a, j) => (j !== i ? a : {
    ...a, quadros: juntar(a.quadros), ...(a.pc && { pc: Object.fromEntries(Object.entries(a.pc).map(([c, l]) => [c, juntar(l)])) }),
  }));
}

function limparQuadros(lista, colunas) {
  const bons = [];
  const ids = new Set();
  for (const q of lista) {
    if (!q || !Object.hasOwn(TIPOS, q.k) || !['x', 'y', 'w', 'h'].every((c) => Number.isInteger(q[c]))) continue;
    const [minW, minH] = TIPOS[q.k].min;
    const w = entre(q.w, minW, MAIOR), h = entre(q.h, minH, MAIOR);
    let id = typeof q.id === 'string' && q.id ? q.id : 'q';
    while (ids.has(id)) id += '+';
    ids.add(id);
    const bom = { id, k: q.k, x: entre(q.x, 0, colunas - w), y: entre(q.y, 0, 500), w, h, ...(q.k === 'silo' && { silo: typeof q.silo === 'string' ? q.silo : 's1' }) };
    bons.push(bom);
  }
  return bons.some((a, i) => bons.some((b, j) => i < j && sobrepoe(a, b))) ? encaixar(bons, colunas) : bons;
}

export const painelDe = (estado) => estado.painel ?? painelInicial();
