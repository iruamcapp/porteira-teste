// Ajudantes de interface usados pelas três abas.
import { formatar, mascaraMilhar, posicaoCursor, converterPontoDigitado } from '../numeros.js';

const PROPRIEDADES = new Set(['value', 'checked', 'selected', 'disabled', 'hidden']);

/** Cria um elemento: el('button', { class: 'x', onclick: fn }, 'Texto', outroElemento). */
export function el(tag, attrs = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (PROPRIEDADES.has(k)) n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...filhos.flat(Infinity).filter((f) => f != null && f !== false));
  return n;
}

/** Bloco de formulário: rótulo, campo, dica opcional e espaço para a mensagem de erro do campo. */
export function campo(rotulo, entrada, { opcional = false, dica, erro } = {}) {
  if (erro && entrada.id) entrada.setAttribute('aria-describedby', `${entrada.id}-erro`);
  return el('div', { class: 'campo' },
    el('label', { for: entrada.id }, rotulo, opcional ? el('span', { class: 'opcional' }, ' (opcional)') : null),
    entrada,
    dica ? el('p', { class: 'dica' }, dica) : null,
    erro ? el('p', { class: 'erro', 'data-erro': erro, id: entrada.id ? `${entrada.id}-erro` : null }) : null);
}

/** Mostra (ou limpa) a mensagem de erro de um campo e marca o campo como inválido para o leitor de tela. */
export function mostrarErro(p, mensagem) {
  p.textContent = mensagem;
  p.closest('.campo')?.querySelector('input, select, textarea')?.setAttribute('aria-invalid', mensagem ? 'true' : 'false');
}

export const confirmar = (mensagem) => window.confirm(mensagem);

/** kg sem casas quando é inteiro, com 2 casas quando tem fração. */
export const kg = (n) => `${formatar(n, Number.isInteger(n) ? 0 : 2)} kg`;

/** "2026-10-01" → "01/10/2026" (sem passar por Date, para não mudar o dia por fuso horário). */
export function dataBR(iso) {
  const [a, m, d] = String(iso ?? '').slice(0, 10).split('-');
  return a && m && d ? `${d}/${m}/${a}` : '';
}

/** Data e hora local de um instante ISO, só a data. */
export const diaLocal = (instanteISO) => new Date(instanteISO).toLocaleDateString('pt-BR');

export function blocoIep(iep, comparacao) {
  return el('div', { class: 'iep' },
    el('div', { class: 'iep-rotulo' }, 'IEP estimado'),
    el('div', { class: 'iep-valor' }, formatar(iep, 0)),
    comparacao ? el('div', { class: `selo n-${comparacao.nivel}` }, comparacao.nome) : null);
}

export function indices(r) {
  const itens = [
    ['Viabilidade', `${formatar(r.viabilidade, 2)} %`],
    ['Mortalidade', `${formatar(r.mortalidade, 2)} %`],
    ['Aves entregues', formatar(r.entregues, 0)],
    ['Peso médio', `${formatar(r.pesoMedio, 3)} kg`],
    ['Conversão alimentar', formatar(r.ca, 3)],
    ['Ganho médio diário', `${formatar(r.gmd, 1)} g/dia`],
  ];
  return el('div', { class: 'indices' }, itens.map(([k, v]) => el('div', { class: 'indice' }, el('span', {}, k), el('strong', {}, v))));
}

// ---------- Movimento leve das telas (sem biblioteca); com "reduzir movimento", só aparece/some ----------
const reduzMovimento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const SAIDA = 'cubic-bezier(0.23, 1, 0.32, 1)';

/** "Mais detalhes" abre e fecha deslizando. O conteúdo fica num .miolo dentro do <details>. */
export function revelar(det) {
  const miolo = det.querySelector('.miolo');
  det.querySelector('summary').addEventListener('click', (e) => {
    if (!miolo.animate) return;
    e.preventDefault();
    const abrir = !det.open;
    if (abrir) det.open = true;
    const altura = `${miolo.scrollHeight}px`;
    const quadros = reduzMovimento()
      ? [{ opacity: abrir ? 0 : 1 }, { opacity: abrir ? 1 : 0 }]
      : [{ height: abrir ? '0px' : altura, opacity: abrir ? 0 : 1 }, { height: abrir ? altura : '0px', opacity: abrir ? 1 : 0 }];
    const anim = miolo.animate(quadros, { duration: abrir ? 250 : 200, easing: SAIDA });
    anim.onfinish = () => { if (!abrir) det.open = false; };
  });
}

/** Destaque rápido num item (ex.: o lote que acabou de ser salvo). */
export function piscar(elemento) {
  elemento.animate?.([{ backgroundColor: 'var(--destaque)' }, { backgroundColor: 'var(--card)' }], { duration: 900, easing: 'ease-out', delay: 150, fill: 'backwards' });
}

/** Some com um cartão suavemente e depois chama `depois`. */
export function recolher(elemento, depois) {
  if (!elemento.animate) { depois(); return; }
  const h = `${elemento.offsetHeight}px`;
  const quadros = reduzMovimento()
    ? [{ opacity: 1 }, { opacity: 0 }]
    : [{ opacity: 1, height: h }, { opacity: 0, height: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: '0px' }];
  elemento.style.overflow = 'hidden';
  // Não depende só do fim da animação (pode atrasar com a tela em segundo plano): no máximo 300 ms.
  let feito = false;
  const terminar = () => { if (!feito) { feito = true; depois(); } };
  elemento.animate(quadros, { duration: 250, easing: SAIDA, fill: 'forwards' }).onfinish = terminar;
  setTimeout(terminar, 300);
}

/** Formata o campo com pontos de milhar enquanto a pessoa digita, sem o cursor pular. Devolve o texto novo. */
export function formatarEnquantoDigita(input, casas, evento) {
  if (casas > 0 && evento) {
    const trocado = converterPontoDigitado(input.value, input.selectionStart ?? input.value.length, evento.inputType, evento.data);
    if (trocado !== input.value) {
      const p = input.selectionStart;
      input.value = trocado;
      try { input.setSelectionRange(p, p); } catch { /* campo sem cursor */ }
    }
  }
  const ate = input.selectionStart ?? input.value.length;
  const contaveis = casas > 0 ? /[\d,]/g : /\d/g;
  const antes = (input.value.slice(0, ate).match(contaveis) ?? []).length;
  const novo = mascaraMilhar(input.value, casas);
  if (novo !== input.value) {
    input.value = novo;
    const p = posicaoCursor(novo, antes);
    try { input.setSelectionRange(p, p); } catch { /* campo sem cursor */ }
  }
  return novo;
}
