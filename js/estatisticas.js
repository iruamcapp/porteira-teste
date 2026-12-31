// Contas das estatísticas: resumo, ano a ano, ranking, comparação e lotes faltando na sequência.
// O IEP das estatísticas é só o da Aurora; lote sem ele fica fora das médias e do ranking de IEP.
import { indicadores } from './lancamento.js';

export const MEDIDAS = {
  valor: { rotulo: 'Valor recebido', menorEhMelhor: false },
  porAve: { rotulo: 'R$ por ave entregue', menorEhMelhor: false },
  porKg: { rotulo: 'R$ por kg entregue', menorEhMelhor: false },
  iep: { rotulo: 'IEP', menorEhMelhor: false },
  ca: { rotulo: 'Conversão alimentar', menorEhMelhor: true },
  mortalidade: { rotulo: 'Mortalidade', menorEhMelhor: true },
  pesoMedio: { rotulo: 'Peso médio', menorEhMelhor: false },
  idade: { rotulo: 'Idade', menorEhMelhor: true },
};

const dataDoLote = (l) => l.dataCarregamento || l.lancadoEm.slice(0, 10);

export const anoDoLote = (lote) => Number(dataDoLote(lote).slice(0, 4));

export const filtrar = (lotes, { aviario, ano }) => lotes.filter((l) =>
  (aviario === 'todos' || l.aviarioId === aviario) && (ano === 'todos' || anoDoLote(l) === Number(ano)));

export const anosDisponiveis = (lotes) => [...new Set(lotes.map(anoDoLote))].sort((a, b) => a - b);

export function valorDe(lote, medida) {
  switch (medida) {
    case 'valor': return lote.valorRecebido;
    // Divisões dos números do acerto.
    case 'porAve': return lote.valorRecebido == null ? null : lote.valorRecebido / lote.entregues;
    case 'porKg': return lote.valorRecebido == null ? null : lote.valorRecebido / (lote.entregues * lote.pesoMedio);
    case 'pesoMedio': return lote.pesoMedio;
    case 'idade': return lote.idade;
    // Só o IEP oficial (o da Aurora): o calculado pelo app é estimativa e não se mistura.
    case 'iep': return lote.extras?.iepAurora ?? null;
    default: return indicadores(lote)[medida];
  }
}

const media = (nums) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);
const valores = (lotes, medida) => lotes.map((l) => valorDe(l, medida)).filter((v) => v != null);

export function resumo(lotes) {
  const recebidos = valores(lotes, 'valor');
  return {
    n: lotes.length,
    totalRecebido: recebidos.reduce((a, b) => a + b, 0),
    mediaRecebido: media(recebidos),
    porAveMedio: media(valores(lotes, 'porAve')),
    porKgMedio: media(valores(lotes, 'porKg')),
    iepMedio: media(valores(lotes, 'iep')),
    caMedia: media(valores(lotes, 'ca')),
    mortalidadeMedia: media(valores(lotes, 'mortalidade')),
  };
}

export const porAno = (lotes, anoAtual) => anosDisponiveis(lotes).map((ano) => ({
  ano,
  ...resumo(lotes.filter((l) => anoDoLote(l) === ano)),
  emAndamento: ano === anoAtual,
}));

const emOrdem = (a, b) => dataDoLote(a).localeCompare(dataDoLote(b)) || (a.numero ?? 0) - (b.numero ?? 0);

export const serie = (lotes, medida) => [...lotes].sort(emOrdem)
  .map((lote) => ({ lote, valor: valorDe(lote, medida) }))
  .filter((p) => p.valor != null);

/** Do melhor para o pior. */
export const ranking = (lotes, medida) => serie(lotes, medida)
  .sort((a, b) => (MEDIDAS[medida].menorEhMelhor ? a.valor - b.valor : b.valor - a.valor))
  .map((p) => p.lote);

/** Como b ficou em relação a a, medida por medida. */
export const comparar = (a, b) => Object.entries(MEDIDAS).map(([medida, { menorEhMelhor }]) => {
  const va = valorDe(a, medida), vb = valorDe(b, medida);
  const tem = va != null && vb != null;
  const diferenca = tem ? vb - va : null;
  const melhorou = !tem || Math.abs(diferenca) < 1e-9 ? null : (diferenca < 0) === menorEhMelhor;
  return { medida, a: va, b: vb, diferenca, melhorou };
});

/** Números ausentes entre o menor e o maior lote do aviário, sem os marcados "não existe". */
export function lotesFaltando(lotes, naoExistem, aviarioId) {
  const nums = new Set(lotes.filter((l) => l.aviarioId === aviarioId && l.numero != null).map((l) => l.numero));
  if (nums.size < 2) return [];
  const ignorar = new Set(naoExistem[aviarioId] ?? []);
  const faltam = [];
  for (let n = Math.min(...nums) + 1; n < Math.max(...nums); n++) if (!nums.has(n) && !ignorar.has(n)) faltam.push(n);
  return faltam;
}
