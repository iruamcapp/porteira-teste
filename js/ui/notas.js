// Aba Notas (básica): tarefas com quadradinho e um bloco de anotações.
import { el } from './comum.js';
import { notasDe, adicionarTarefa, alternarTarefa, apagarTarefa, escreverNotas } from '../notas.js';
import { novoId } from '../estado.js';

export function desenhar(container, app) {
  const { tarefas, texto } = notasDe(app.estado);
  const nova = el('input', { type: 'text', id: 'n-nova', maxlength: 80, autocomplete: 'off', placeholder: 'Ex.: Regular bebedouros' });
  const adicionar = () => {
    if (!nova.value.trim()) { app.avisar('Escreva o que fazer.'); nova.focus(); return; }
    app.alterar((e) => adicionarTarefa(e, novoId(), nova.value));
    document.getElementById('n-nova')?.focus();
  };
  nova.addEventListener('keydown', (e) => { if (e.key === 'Enter') adicionar(); });
  const ordem = [...tarefas.filter((t) => !t.feita), ...tarefas.filter((t) => t.feita)];
  container.replaceChildren(el('h1', {}, 'Notas'),
    el('section', { class: 'card' }, el('h2', {}, 'Tarefas'),
      ordem.length ? el('ul', { class: 'tarefas' }, ordem.map((t) => el('li', { class: t.feita ? 'feita' : '' },
        el('label', {}, el('input', { type: 'checkbox', checked: t.feita, onchange: () => app.alterar((e) => alternarTarefa(e, t.id)) }), el('span', {}, t.texto)),
        el('button', { type: 'button', class: 'pequeno', 'aria-label': `Apagar a tarefa ${t.texto}`, onclick: () => app.alterar((e) => apagarTarefa(e, t.id)) }, 'Apagar'))))
        : el('p', { class: 'dica' }, 'Nenhuma tarefa ainda.'),
      el('label', { for: 'n-nova', class: 'separado' }, 'Nova tarefa'),
      el('div', { class: 'linha-add' }, nova, el('button', { type: 'button', class: 'primario', onclick: adicionar }, 'Adicionar'))),
    el('section', { class: 'card' }, el('label', { for: 'n-texto' }, 'Anotações'),
      el('textarea', { id: 'n-texto', rows: 9, value: texto, oninput: (e) => app.alterar((x) => escreverNotas(x, e.target.value), false) }),
      el('p', { class: 'dica' }, 'Fica salvo no celular enquanto escreve e vai junto no backup.')));
}
