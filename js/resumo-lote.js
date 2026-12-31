// Números do "Resumo completo" de um lote fechado: posição, valor por ave, vazio antes e a comparação com a média.
import { diasEntre, indicadores } from './lancamento.js';
import { ranking, resumo } from './estatisticas.js';

/** Dias entre o carregamento do lote anterior do mesmo aviário e o alojamento deste; null se não dá para saber. */
export function vazioAntes(lotes, lote) {
  if (!lote.dataAlojamento) return null;
  const anteriores = lotes.filter((l) => l.id !== lote.id && l.aviarioId === lote.aviarioId && l.dataCarregamento && l.dataCarregamento <= lote.dataAlojamento);
  if (!anteriores.length) return null;
  const ultimo = anteriores.reduce((a, b) => (b.dataCarregamento > a.dataCarregamento ? b : a));
  const dias = diasEntre(ultimo.dataCarregamento, lote.dataAlojamento);
  // Mais de 60 dias: deve faltar um lote no meio, não é vazio.
  return dias >= 0 && dias <= 60 ? dias : null;
}

export function resumoDoLote(lotes, lote) {
  const i = indicadores(lote);
  const ordem = ranking(lotes, 'iep'); // só lotes com o IEP da Aurora
  const pos = ordem.findIndex((l) => l.id === lote.id) + 1;
  const m = resumo(lotes);
  const comparar = (nome, valor, media, casas, menorEhMelhor, sufixo = '') => (valor == null || media == null || lotes.length < 2 ? null : {
    nome, valor, media, casas, sufixo,
    // Diferença que some no arredondamento não conta como melhor nem pior.
    lado: valor.toFixed(casas) === media.toFixed(casas) ? 0 : (valor < media) === menorEhMelhor ? 1 : -1,
  });
  return {
    ...i,
    posicao: pos || null,
    de: ordem.length,
    valorPorAve: lote.valorRecebido == null ? null : lote.valorRecebido / lote.entregues,
    vazio: vazioAntes(lotes, lote),
    medias: [
      i.iepCalculado || ordem.length < 2 ? null : comparar('IEP', i.iep, m.iepMedio, 0, false),
      comparar('Conversão', i.ca, m.caMedia, 3, true),
      comparar('Mortalidade', i.mortalidade, m.mortalidadeMedia, 1, true, ' %'),
      comparar('Valor recebido', lote.valorRecebido, m.mediaRecebido, 0, false),
    ].filter(Boolean),
  };
}
