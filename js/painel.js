// Painel de quadros: abas, tipos de quadro e a grade (4 colunas no celular; 8 ou 12 no computador). Só contas, sem tela.
// Um quadro é { id, k (tipo), x, y, w, h, silo? } em casinhas da grade. As funções devolvem uma lista nova.
// Regra da grade: o quadro mexido fica onde a pessoa pôs; quem estiver no lugar desce; nada sobe sozinho.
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
  ultimo: { nome: 'Último e melhor lote', texto: 'IEP, conversão e peso', grupo: 'Resultados', min: [2, 1], ini: [4, 2] },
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

/** O `fixo` não sai do lugar; os outros, de cima para baixo, descem até não encostar em ninguém. */
function assentar(quadros, fixo) {
  const postos = [fixo];
  const outros = quadros.filter((q) => q.id !== fixo.id).sort((a, b) => a.y - b.y || a.x - b.x);
  for (const q of outros) {
    const n = { ...q };
    for (let bate; (bate = postos.find((p) => sobrepoe(p, n)));) n.y = bate.y + bate.h;
    postos.push(n);
  }
  return quadros.map((q) => postos.find((p) => p.id === q.id));
}

const mexer = (quadros, id, fn) => {
  const q = quadros.find((x) => x.id === id);
  if (!q) return quadros;
  const novo = { ...q, ...fn(q) };
  return assentar(quadros.map((x) => (x.id === id ? novo : x)), novo);
};

export const mover = (quadros, id, x, y, colunas = COLUNAS) => mexer(quadros, id, (q) => ({ x: entre(x, 0, colunas - q.w), y: Math.max(0, y) }));

/** `modo`: lados c, b, e, d (cima, baixo, esquerda, direita) ou cantos ce, cd, be, bd. dx/dy em casinhas. */
export function redimensionar(quadros, id, modo, dx, dy, colunas = COLUNAS) {
  return mexer(quadros, id, (q) => {
    const [minW, minH] = TIPOS[q.k].min;
    const fimX = q.x + q.w, fimY = q.y + q.h;
    const r = { x: q.x, y: q.y, w: q.w, h: q.h };
    if (modo.includes('d')) r.w = entre(q.w + dx, minW, Math.min(MAIOR, colunas - q.x));
    if (modo.includes('e')) { r.w = entre(q.w - dx, minW, Math.min(MAIOR, fimX)); r.x = fimX - r.w; }
    if (modo.includes('b')) r.h = entre(q.h + dy, minH, MAIOR);
    if (modo.includes('c')) { r.h = entre(q.h - dy, minH, Math.min(MAIOR, fimY)); r.y = fimY - r.h; }
    return r;
  });
}

/** Botões de largura e altura. Sem espaço à direita, cresce para a esquerda. */
export const mudarTamanho = (quadros, id, dw, dh, colunas = COLUNAS) => mexer(quadros, id, (q) => {
  const [minW, minH] = TIPOS[q.k].min;
  const w = entre(q.w + dw, minW, MAIOR);
  return { w, h: entre(q.h + dh, minH, MAIOR), x: Math.min(q.x, colunas - w) };
});

export const tirar = (quadros, id) => quadros.filter((q) => q.id !== id);

export function duplicar(quadros, id, novoId) {
  const q = quadros.find((x) => x.id === id);
  if (!q) return quadros;
  const copia = { ...q, id: novoId, y: q.y + q.h };
  return assentar([...quadros, copia], copia);
}

export const cabeNaTroca = (q, tipo) => q.w >= TIPOS[tipo].min[0] && q.h >= TIPOS[tipo].min[1];

export const trocar = (quadros, id, tipo, silo = 's1') => quadros.map((q) => {
  if (q.id !== id || !cabeNaTroca(q, tipo)) return q;
  const { silo: antigo, ...resto } = q;
  return { ...resto, k: tipo, ...(tipo === 'silo' && { silo: antigo ?? silo }) };
});

export const escolherSilo = (quadros, id, silo) => quadros.map((q) => (q.id === id ? { ...q, silo } : q));

/** Quadro novo, embaixo de tudo. */
export function por(quadros, tipo, novoId, silo = 's1') {
  const [w, h] = TIPOS[tipo].ini;
  return [...quadros, { id: novoId, k: tipo, x: 0, y: linhasDe(quadros), w, h, ...(tipo === 'silo' && { silo }) }];
}

// ---------- Celular e computador ----------
export const COLUNAS_PC = [8, 12];

/** Põe os quadros lado a lado, na ordem em que estavam, cada um no primeiro espaço livre. */
export function arrumarLado(quadros, colunas) {
  const postos = [];
  for (const q of [...quadros].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const n = { ...q };
    procurar: for (n.y = 0; ; n.y++) for (n.x = 0; n.x + n.w <= colunas; n.x++) if (!postos.some((p) => sobrepoe(p, n))) break procurar;
    postos.push(n);
  }
  return postos;
}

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
  let bons = [];
  const ids = new Set();
  for (const q of lista) {
    if (!q || !Object.hasOwn(TIPOS, q.k) || !['x', 'y', 'w', 'h'].every((c) => Number.isInteger(q[c]))) continue;
    const [minW, minH] = TIPOS[q.k].min;
    const w = entre(q.w, minW, MAIOR), h = entre(q.h, minH, MAIOR);
    let id = typeof q.id === 'string' && q.id ? q.id : 'q';
    while (ids.has(id)) id += '+';
    ids.add(id);
    const bom = { id, k: q.k, x: entre(q.x, 0, colunas - w), y: entre(q.y, 0, 500), w, h, ...(q.k === 'silo' && { silo: typeof q.silo === 'string' ? q.silo : 's1' }) };
    bons = bons.some((x) => sobrepoe(x, bom)) ? assentar([...bons, bom], bons[0]) : [...bons, bom];
  }
  return bons;
}

export const painelDe = (estado) => estado.painel ?? painelInicial();
