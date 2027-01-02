// Desenho do silo (SVG). Parado, mostra o nível; para leitura, arrasta-se uma marca em cada parede.
import { el } from './comum.js';
import { MODELOS, medidas, raioEm, alturaMaxima, descreverAltura } from '../silo.js';

const K = 44; // pontos por metro: os três silos na mesma escala
const PADRAO = alturaMaxima(MODELOS[6]);
const PERNA = 44, TOPO = 24, LADO = 34;
const PASSO = 0.05;
const DEDO = 28; // raio de toque da bolinha, em px da tela (56 px de ponta a ponta)
let contador = 0;

/** Altura (m) do desenho para mostrar estes silos lado a lado na mesma escala. */
export const escalaDe = (lista) => Math.max(PADRAO, ...lista.map((x) => alturaMaxima(medidas(x))));
/** Largura dividida pela altura do desenho parado. */
export const proporcao = (x, alto) => (2 * medidas(x).raio * K + 8) / (alto * K + PERNA + TOPO);

/** `silo`: { modelo, aneis }. `alto`: escala em metros. `antes` { h1, h2 }: linha tracejada do nível de antes. */
function svg(silo, h1, h2, { estimado, editavel, alto: ALTO, antes }) {
  const CHAO = TOPO + ALTO * K + PERNA;
  const m = medidas(silo);
  const R = m.raio * K;
  const lado = editavel ? LADO : 4;
  const largura = 2 * R + 2 * lado;
  const cx = largura / 2;
  const boca = CHAO - PERNA;
  const Y = (z) => boca - z * K;
  const X = (z, sinal) => cx + sinal * raioEm(m, z) * K;
  const max = alturaMaxima(m), corpo = m.funil + m.anel * m.aneis;
  const paredes = (h, sinal) => [0, m.funil, corpo, max].filter((z) => z < h).concat(h).map((z) => `${X(z, sinal).toFixed(1)},${Y(z).toFixed(1)}`);
  const contorno = [...paredes(max, -1), ...paredes(max, 1).reverse()].join(' ');
  const padrao = `graos-${++contador}`;
  const cheio = h1 > 0.005 || h2 > 0.005;

  let o = `<svg viewBox="0 ${(CHAO - ALTO * K - PERNA - TOPO + 8).toFixed(0)} ${largura.toFixed(0)} ${(ALTO * K + PERNA + TOPO).toFixed(0)}" aria-hidden="${!editavel}">`
    + `<defs><pattern id="${padrao}" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" class="racao-fundo"/><circle cx="3" cy="3" r="1.4" class="racao-grao"/><circle cx="8" cy="7" r="1.4" class="racao-grao"/></pattern></defs>`;
  o += [-R + 5, R - 5].map((dx) => `<line x1="${cx + dx}" y1="${Y(m.funil)}" x2="${cx + dx}" y2="${CHAO}" class="perna"/>`).join('');
  o += `<polygon points="${contorno}" class="chapa"/>`;
  if (cheio) o += `<polygon points="${[...paredes(h1, -1), ...paredes(h2, 1).reverse()].join(' ')}" fill="url(#${padrao})" opacity="${estimado ? 0.75 : 1}"/>`;
  for (let k = 0; k <= m.aneis; k++) o += `<line x1="${cx - R}" y1="${Y(m.funil + k * m.anel)}" x2="${cx + R}" y2="${Y(m.funil + k * m.anel)}" class="anel"/>`;
  o += `<polygon points="${contorno}" class="contorno"/><rect x="${cx - m.boca * K - 2}" y="${boca}" width="${2 * m.boca * K + 4}" height="9" class="boca"/>`;
  if (cheio) o += `<line x1="${X(h1, -1)}" y1="${Y(h1)}" x2="${X(h2, 1)}" y2="${Y(h2)}" class="superficie${estimado ? ' estimada' : ''}"/>`;
  if (antes) o += `<line x1="${X(antes.h1, -1)}" y1="${Y(antes.h1)}" x2="${X(antes.h2, 1)}" y2="${Y(antes.h2)}" class="nivel-antes"/>`;
  if (editavel) {
    for (const [sinal, h, nome] of [[-1, h1, 'esquerda'], [1, h2, 'direita']]) {
      const x = cx + sinal * (R + 15);
      o += `<g role="slider" tabindex="0" data-lado="${sinal}" aria-label="Nível na parede ${nome}" aria-valuemin="0" aria-valuemax="${max.toFixed(2)}" aria-valuenow="${h.toFixed(2)}" aria-valuetext="${descreverAltura(m, h)}">`
        + `<line x1="${x}" y1="${Y(h)}" x2="${X(h, sinal)}" y2="${Y(h)}" class="guia"/><circle cx="${x}" cy="${Y(h)}" r="15" class="pega"/>`
        + `<path d="M${x - 6} ${Y(h) - 3.5}h12M${x - 6} ${Y(h) + 3.5}h12" class="pega-risco"/></g>`;
    }
  }
  return `${o}</svg>`;
}

/** Desenho parado, pequeno. */
export function miniSilo(silo, h1, h2, estimado, alto = escalaDe([silo])) {
  const caixa = el('div', { class: `silo-mini m${silo.modelo}` });
  caixa.innerHTML = svg(silo, h1, h2, { estimado, alto });
  return caixa;
}

/**
 * Editor do nível. `valor` é { h1, h2 } e é alterado no lugar; `aoMudar` é chamado a cada ajuste.
 */
export function editorNivel(silo, valor, aoMudar, { antes = null, vazio = true, estimado = false } = {}) {
  const m = medidas(silo);
  const max = alturaMaxima(m);
  const CHAO = TOPO + max * K + PERNA;
  let mexeu = false;
  const palco = el('div', { class: 'palco-silo' });
  const textos = [el('p', {}), el('p', {})];
  function desenhar() {
    palco.innerHTML = svg(silo, valor.h1, valor.h2, { editavel: true, alto: max, antes, estimado: estimado && !mexeu });
    [valor.h1, valor.h2].forEach((h, i) => {
      const onde = h < m.funil ? 'no funil' : descreverAltura(m, h).replace(/^./, (c) => c.toLowerCase());
      textos[i].replaceChildren(...(h <= 0.005 ? ['vazio'] : [el('b', {}, `${Math.round(h * 100)} cm do fundo`), ` ${onde}`]));
    });
  }
  function mudar(sinal, h) {
    valor[sinal < 0 ? 'h1' : 'h2'] = Math.round(Math.min(max, Math.max(0, h)) * 100) / 100;
    mexeu = true;
    desenhar();
    aoMudar();
  }

  // Só a bolinha azul mexe no nível. Tocar no silo ou do lado não muda nada, e ali a página rola normalmente.
  let arrastando = null; // { sinal, dy }: dy guarda onde o dedo pegou na bolinha, para ela não pular
  const bolinha = (ev) => {
    let achada = null;
    for (const c of palco.querySelectorAll('.pega')) {
      const r = c.getBoundingClientRect();
      const dy = ev.clientY - (r.top + r.height / 2);
      const d = Math.hypot(ev.clientX - (r.left + r.width / 2), dy);
      if (d <= Math.max(DEDO, r.width / 2) && (!achada || d < achada.d)) achada = { d, dy, sinal: Number(c.closest('[data-lado]').dataset.lado) };
    }
    return achada;
  };
  const alturaDe = (clientY) => {
    const s = palco.querySelector('svg');
    const p = s.createSVGPoint();
    p.y = clientY;
    return (CHAO - PERNA - p.matrixTransform(s.getScreenCTM().inverse()).y) / K;
  };
  palco.addEventListener('pointerdown', (ev) => {
    if (arrastando || ev.button) return;
    const b = bolinha(ev);
    if (!b) return;
    arrastando = { ...b, ponteiro: ev.pointerId, y0: ev.clientY };
    palco.setPointerCapture(ev.pointerId);
    if (ev.pointerType === 'mouse') ev.preventDefault();
  });
  // Com o dedo na bolinha a página não rola; fora dela, rola.
  palco.addEventListener('touchstart', (ev) => { if (arrastando) ev.preventDefault(); }, { passive: false });
  palco.addEventListener('pointermove', (ev) => {
    if (!arrastando || ev.pointerId !== arrastando.ponteiro) return;
    if (!arrastando.andou && Math.abs(ev.clientY - arrastando.y0) < 4) return; // só encostar não muda
    arrastando.andou = true;
    mudar(arrastando.sinal, alturaDe(ev.clientY - arrastando.dy));
  });
  const soltar = (ev) => { if (ev.pointerId === arrastando?.ponteiro) arrastando = null; };
  palco.addEventListener('pointerup', soltar);
  palco.addEventListener('pointercancel', soltar);
  palco.addEventListener('keydown', (ev) => {
    const sinal = Number(ev.target.closest('[data-lado]')?.dataset.lado);
    const d = { ArrowUp: PASSO, ArrowRight: PASSO, ArrowDown: -PASSO, ArrowLeft: -PASSO }[ev.key];
    if (!sinal || d == null) return;
    ev.preventDefault();
    mudar(sinal, valor[sinal < 0 ? 'h1' : 'h2'] + d);
    palco.querySelector(`[data-lado="${sinal}"]`).focus();
  });

  const lado = (sinal, nome, texto) => {
    const chave = sinal < 0 ? 'h1' : 'h2';
    return el('div', { class: 'lado' }, el('strong', {}, nome), texto,
      el('div', { class: 'botoes' },
        el('button', { type: 'button', 'aria-label': `Baixar 5 cm, parede ${nome.toLowerCase()}`, onclick: () => mudar(sinal, valor[chave] - PASSO) }, '▼'),
        el('button', { type: 'button', 'aria-label': `Subir 5 cm, parede ${nome.toLowerCase()}`, onclick: () => mudar(sinal, valor[chave] + PASSO) }, '▲')));
  };
  desenhar();
  return el('div', { class: 'editor-nivel' }, palco,
    el('div', { class: 'lados' }, lado(-1, 'Esquerda', textos[0]), lado(1, 'Direita', textos[1])),
    vazio ? el('button', { type: 'button', class: 'largo', onclick: () => { valor.h1 = 0; mudar(1, 0); } }, 'Silo vazio') : null);
}
