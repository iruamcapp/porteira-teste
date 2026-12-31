// Aba Notas: Anotações, Tarefas (com dia, hora e situação) e Compras.
import { el, campo, confirmar } from './comum.js';
import * as N from '../notas.js';
import { novoId } from '../estado.js';
import { hojeISO } from './hoje.js';

let qual = 'tarefas'; // 'texto' | 'tarefas' | 'compras'
const rascunho = { tarefa: '', dia: '', hora: '', compra: '', qtd: '' }; // não se perde ao trocar de aba

const SITUACAO = { pend: 'Pendente', feita: 'Feita', nao: 'Não deu' };
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export function desenhar(container, app) {
  const notas = N.notasDe(app.estado);
  const conta = { texto: 0, tarefas: N.pendentes(notas).length, compras: N.faltaComprar(notas).length };
  container.replaceChildren(el('h1', {}, 'Notas'),
    el('div', { class: 'segmentos tres', role: 'group', 'aria-label': 'O que mostrar' },
      [['texto', 'Anotações'], ['tarefas', 'Tarefas'], ['compras', 'Compras']].map(([k, nome]) => el('button', {
        type: 'button', 'aria-pressed': String(k === qual), onclick: () => { qual = k; desenhar(container, app); },
      }, nome, conta[k] ? el('span', { class: 'conta' }, ` ${conta[k]}`) : null))),
    { texto: anotacoes, tarefas, compras }[qual](app, notas));
}

const entrada = (id, chave, attrs = {}) => el('input', { type: 'text', id, autocomplete: 'off', value: rascunho[chave], oninput: (e) => { rascunho[chave] = e.target.value; }, ...attrs });
const noEnter = (fn) => (e) => { if (e.key === 'Enter') fn(); };

function anotacoes(app, { texto }) {
  return el('section', { class: 'card' }, el('label', { for: 'n-texto' }, 'Anotações'),
    el('textarea', { id: 'n-texto', rows: 14, value: texto, oninput: (e) => app.alterar((x) => N.escreverNotas(x, e.target.value), false) }),
    el('p', { class: 'dica' }, 'Fica salvo no celular enquanto escreve e vai junto no backup.'));
}

/** "hoje, 15:00", "amanhã", "sexta, 02/01". */
function textoQuando({ dia, hora }, hoje) {
  if (!dia) return '';
  const [a, m, d] = dia.split('-').map(Number);
  const dist = Math.round((new Date(a, m - 1, d) - new Date(...hoje.split('-').map((v, i) => (i === 1 ? v - 1 : Number(v))))) / 86400000);
  const nome = dist === 0 ? 'hoje' : dist === 1 ? 'amanhã' : dist === -1 ? 'ontem' : `${dist > 0 && dist < 7 ? `${SEMANA[new Date(a, m - 1, d).getDay()]}, ` : ''}${dia.slice(8)}/${dia.slice(5, 7)}`;
  return hora ? `${nome}, ${hora}` : nome;
}

function tarefas(app, notas) {
  const d = new Date();
  const agora = { dia: hojeISO(d), hora: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` };
  const adicionar = () => {
    if (!rascunho.tarefa.trim()) { app.avisar('Escreva o que fazer.'); document.getElementById('n-nova')?.focus(); return; }
    const nova = { ...rascunho };
    Object.assign(rascunho, { tarefa: '', dia: '', hora: '' });
    // Só a hora, sem o dia: é hoje.
    app.alterar((e) => N.adicionarTarefa(e, novoId(), nova.tarefa, { dia: nova.dia || (nova.hora ? agora.dia : ''), hora: nova.hora }));
    document.getElementById('n-nova')?.focus();
  };
  const linha = (t) => {
    const s = N.situacaoTarefa(t), quando = textoQuando(t, agora.dia), tarde = N.atrasada(t, agora);
    return el('li', { class: `tarefa ${s}` },
      el('button', {
        type: 'button', class: `situacao ${s}`, 'data-foco': `t-${t.id}`, 'aria-label': `${t.texto}: ${SITUACAO[s]}. Tocar para mudar`,
        onclick: () => { app.alterar((e) => N.girarTarefa(e, t.id)); document.querySelector(`[data-foco="t-${CSS.escape(t.id)}"]`)?.focus({ preventScroll: true }); },
      }, SITUACAO[s]),
      el('div', {}, el('span', { class: 'o-que' }, t.texto), quando ? el('small', { class: tarde ? 'atrasada' : '' }, tarde ? `${quando}, atrasada` : quando) : null),
      el('button', { type: 'button', class: 'pequeno apagar', 'aria-label': `Apagar a tarefa ${t.texto}`, onclick: () => app.alterar((e) => N.apagarTarefa(e, t.id)) }, 'Apagar'));
  };
  const lista = N.emOrdem(notas.tarefas);
  return el('div', {},
    el('section', { class: 'card' }, el('h2', {}, 'Tarefas'),
      lista.length ? el('ul', { class: 'tarefas' }, lista.map(linha)) : el('p', { class: 'dica' }, 'Nenhuma tarefa ainda.'),
      lista.length ? el('p', { class: 'dica' }, 'Toque em "Pendente" para marcar Feita. Toque de novo para "Não deu".') : null),
    el('section', { class: 'card' }, el('h2', {}, 'Nova tarefa'),
      campo('O que fazer', entrada('n-nova', 'tarefa', { maxlength: 80, placeholder: 'Ex.: Regular bebedouros', onkeydown: noEnter(adicionar) })),
      el('div', { class: 'duas' }, campo('Dia', entrada('n-dia', 'dia', { type: 'date' }), { opcional: true }), campo('Hora', entrada('n-hora', 'hora', { type: 'time' }), { opcional: true })),
      el('button', { type: 'button', class: 'primario largo', onclick: adicionar }, 'Adicionar')));
}

function compras(app, notas) {
  const adicionar = () => {
    if (!rascunho.compra.trim()) { app.avisar('Escreva o que comprar.'); document.getElementById('n-compra')?.focus(); return; }
    const { compra, qtd } = rascunho;
    Object.assign(rascunho, { compra: '', qtd: '' });
    app.alterar((e) => N.adicionarCompra(e, novoId(), compra, qtd));
    document.getElementById('n-compra')?.focus();
  };
  const ordem = [...N.faltaComprar(notas), ...notas.compras.filter((c) => c.ok)];
  return el('div', {},
    el('section', { class: 'card' }, el('h2', {}, 'Compras'),
      ordem.length ? el('ul', { class: 'tarefas' }, ordem.map((c) => el('li', { class: c.ok ? 'feita' : '' },
        el('label', {}, el('input', { type: 'checkbox', checked: c.ok, onchange: () => app.alterar((e) => N.alternarCompra(e, c.id)) }), el('span', {}, c.texto, c.qtd ? el('small', {}, c.qtd) : null)),
        el('button', { type: 'button', class: 'pequeno apagar', 'aria-label': `Apagar ${c.texto}`, onclick: () => app.alterar((e) => N.apagarCompra(e, c.id)) }, 'Apagar'))))
        : el('p', { class: 'dica' }, 'Nada na lista.'),
      notas.compras.some((c) => c.ok) ? el('button', {
        type: 'button', class: 'largo', onclick: () => { if (confirmar('Tirar da lista tudo o que já foi comprado?')) app.alterar(N.tirarCompradas); },
      }, 'Tirar os comprados') : null),
    el('section', { class: 'card' }, el('h2', {}, 'Novo item'),
      el('div', { class: 'item-qtd' }, campo('Item', entrada('n-compra', 'compra', { maxlength: 60, placeholder: 'Ex.: Cal', onkeydown: noEnter(adicionar) })),
        campo('Quantidade', entrada('n-qtd', 'qtd', { maxlength: 20, placeholder: '10 sacos', onkeydown: noEnter(adicionar) }))),
      el('button', { type: 'button', class: 'primario largo', onclick: adicionar }, 'Adicionar')));
}
