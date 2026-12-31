// Aba Mais: as telas que não estão na barra de baixo.
import { el } from './comum.js';
import { linhaMenu } from './lancar.js';

export function desenhar(container, app) {
  const { aberto } = app.estado;
  container.replaceChildren(el('h1', {}, 'Mais'),
    linhaMenu('Estatísticas', 'quanto recebeu, gráficos, ano a ano e ranking', () => app.irPara('estatisticas')),
    linhaMenu('Silos', 'nível, ração que chegou e densidade', () => app.irPara('silos', { tela: 'lista' })),
    linhaMenu(aberto ? 'Lote atual' : 'Iniciar novo lote', aberto ? 'dia a dia, pesagens e luz' : 'data, aves e linhagem', () => app.abrirNoLote(aberto ? 'lote' : 'iniciar')),
    linhaMenu('Calculadora de IEP', 'faz a conta na hora', () => app.irPara('calculadora')),
    linhaMenu('Ajustes', 'aparência, aviários, luz e backup', () => app.irPara('configuracoes')));
}
