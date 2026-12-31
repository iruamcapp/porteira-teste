// Dinheiro dos lotes fechados. Só usa o que está no acerto: valor recebido, aves entregues, peso médio e o IEP da Aurora.
// R$ por ave e R$ por kg são divisões desses números; lote sem o valor fica de fora, nunca vira zero.
import { serie, resumo, ranking, valorDe } from './estatisticas.js';

const media = (nums) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);

/** Diferença em % entre os últimos lotes e os de antes: 3 contra 3; com menos de 6, o último contra o anterior. */
export function tendencia(valores) {
  if (valores.length < 2) return null;
  const n = valores.length >= 6 ? 3 : 1;
  const antes = media(valores.slice(-2 * n, -n)), agora = media(valores.slice(-n));
  if (!(antes > 0)) return null;
  const pct = ((agora - antes) / antes) * 100;
  return { pct, n, lado: Math.abs(pct) < 1 ? 0 : Math.sign(pct) };
}

export function dinheiroDos(lotes) {
  const valor = serie(lotes, 'valor');
  const ultimo = valor.at(-1)?.lote ?? null;
  const maisNovo = serie(lotes, 'pesoMedio').at(-1)?.lote ?? null;
  const de = (medida) => {
    const pontos = serie(lotes, medida), ordem = ranking(lotes, medida);
    return { pontos, media: media(pontos.map((p) => p.valor)), ultimo: ultimo && valorDe(ultimo, medida), melhor: ordem[0] ?? null, pior: ordem.length > 1 ? ordem.at(-1) : null };
  };
  const m = { valor: de('valor'), porAve: de('porAve'), porKg: de('porKg') };
  return {
    ...m,
    ultimo,
    /** Lote mais novo que o do quadro, ainda sem o valor lançado. */
    semValor: maisNovo && maisNovo !== ultimo && maisNovo.valorRecebido == null ? maisNovo : null,
    contraMedia: ultimo && valor.length > 1 && m.valor.media > 0 ? ((ultimo.valorRecebido - m.valor.media) / m.valor.media) * 100 : null,
    iep: serie(lotes, 'iep'),
    tendValor: tendencia(valor.map((p) => p.valor)),
    tendIep: tendencia(serie(lotes, 'iep').map((p) => p.valor)),
    medias: resumo(lotes),
  };
}
