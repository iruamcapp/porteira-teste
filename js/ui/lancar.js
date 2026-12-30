// Botão + da barra: o que dá para lançar.
import { el } from './comum.js';
import { situacaoAberto, pesagensPendentes } from '../andamento.js';
import { hojeISO } from './hoje.js';

export const linhaMenu = (titulo, texto, ir) => el('button', { type: 'button', class: 'linha-menu', onclick: ir },
  el('span', {}, el('b', {}, titulo), el('small', {}, texto)), el('span', { class: 'seta', 'aria-hidden': 'true' }, '›'));

export function desenhar(container, app) {
  const { aberto } = app.estado;
  const s = aberto ? situacaoAberto(aberto, hojeISO()) : null;
  const semPeso = aberto ? pesagensPendentes(aberto, s.idade) : [];
  container.replaceChildren(el('h1', {}, 'Lançar'), ...[
    aberto ? linhaMenu('Mortalidade', s.mortesHoje == null ? 'hoje ainda não lançou' : `${s.mortesHoje} hoje`, () => app.abrirNoLote('mortes'))
      : linhaMenu('Iniciar novo lote', 'data, aves e linhagem', () => app.abrirNoLote('iniciar')),
    aberto ? linhaMenu('Peso', semPeso.length ? `falta a pesagem de ${semPeso.join(', ')} dias` : 'pesagens de 7 a 35 dias', () => app.abrirNoLote('peso')) : null,
    linhaMenu('Chegou ração', 'pelos kg da nota', () => app.irPara('silos', { tela: 'chegou' })),
    linhaMenu('Ler silos', 'o nível nas duas paredes', () => app.irPara('silos', { tela: 'ler' })),
    linhaMenu('Tarefa ou anotação', 'para não esquecer', () => app.irPara('notas')),
    linhaMenu('Lote já fechado', 'digitar o acerto', () => app.irPara('lotes', { lancar: true })),
  ].filter(Boolean));
}
