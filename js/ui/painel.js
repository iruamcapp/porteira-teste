// Tela inicial: abas, grade de quadros e o modo Editar (arrastar, redimensionar, trocar, arranjos, desfazer).
import { el } from './comum.js';
import { juntarDados, preencher, abrirQuadro } from './quadros.js';
import * as P from '../painel.js';
import { silosDe } from '../racao.js';
import { novoId } from '../estado.js';
import { hojeISO } from './hoje.js';
import { TESTE } from '../versao.js';

const LINHA = 84, VAO = 8, PASSO_Y = LINHA + VAO;
const CURVA = 'cubic-bezier(.2, .8, .2, 1)';
const BEIRA = 44; // px da beira em que a página rola sozinha no arrasto
const SEGURAR = 500; // ms para entrar no Editar segurando um quadro
const PEGAR = 200; // ms para pegar um quadro com o dedo, já no Editar (antes disso, o dedo rola a tela)
const ALCAS = [['c', 'de cima'], ['b', 'de baixo'], ['e', 'esquerda'], ['d', 'direita'], ['ce', ''], ['cd', ''], ['be', ''], ['bd', '']];

let tela = 'grade'; // 'grade' | 'editar' | 'catalogo'
let aba = 0;
let sel = null; // id do quadro escolhido no Editar
let folha = false; // Arranjos aberto
let trocando = null; // id do quadro que vai ser trocado no catálogo
let filtro = 'Todos';
let desfazer = []; // painéis anteriores (só enquanto edita)
let mostrar = null; // id do quadro recém-posto, para rolar até ele
let gesto = null; // arrastar ou redimensionar em curso
let cancelado = 0; // hora em que o sistema tomou o dedo no meio de um arrasto
let ignorarToque = 0; // depois de um arrasto, o "clique" que sobra não conta
let grade = null; // elemento da grade na tela

// Computador: 8 colunas (12 na tela bem larga), com arranjo separado do celular.
const PC = '(orientation: landscape) and (min-width: 1000px) and (min-height: 500px)';
const LARGO = '(min-width: 1700px)';
const cabe = (q) => Boolean(window.matchMedia?.(q).matches);
const colunasDaTela = () => (!cabe(PC) ? P.COLUNAS : cabe(LARGO) ? 12 : 8);
let larguraDesenhada = 0;
let alturaPe = 0; // maior altura das ferramentas nesta edição: se ela encolhesse, a página pularia
let C = P.COLUNAS; // colunas do desenho atual

const vibrar = (ms) => { if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.(ms); };
const reduz = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export const subtela = () => tela;
/** Está no meio de um gesto? (a tela não pode ser redesenhada por fora) */
export const mexendo = () => gesto !== null;
export function irParaSubtela(destino) {
  // O deslizar da borda (voltar do Android) pegou no meio de um arrasto: não era para sair do Editar.
  const noArrasto = tela === 'editar' && (gesto?.ativo || Date.now() - cancelado < 900);
  gesto?.cancelar();
  if (noArrasto && destino !== 'editar' && destino !== 'catalogo') { cancelado = 0; return false; }
  if (destino !== 'editar' && destino !== 'catalogo') { sel = null; folha = false; desfazer = []; }
  if (destino !== 'catalogo') trocando = null;
  tela = destino || 'grade';
  return true;
}

export function desenhar(container, app) {
  if (tela === 'catalogo') {
    grade = null;
    document.getElementById('ferramentas').replaceChildren();
    document.body.classList.add('editando');
    document.body.classList.remove('na-grade');
    document.body.style.setProperty('--abas-altura', '0px');
    desenharCatalogo(container, app);
    return;
  }
  let painel = P.painelDe(app.estado);
  aba = Math.min(aba, painel.abas.length - 1);
  C = colunasDaTela();
  const editando = tela === 'editar';
  let quadros = P.quadrosDe(painel.abas[aba], C);
  // No Editar os quadros ficam sempre juntos, sem buracos (arranjo antigo é arrumado ao abrir).
  if (editando && !P.arrumado(quadros, C)) {
    quadros = P.arrumar(quadros, C);
    painel = P.mudarQuadros(painel, aba, () => quadros, C);
    app.alterar((e) => ({ ...e, painel }), false);
  }
  if (!quadros.some((q) => q.id === sel)) sel = null;
  const antes = medir();
  // Enquanto troca o miolo, a página guarda a altura: sem isso ela encolhe por um instante e a rolagem pula.
  const rolagem = window.scrollY;
  const presa = container.style.minHeight;
  if (!presa) container.style.minHeight = `${container.offsetHeight}px`;
  document.body.classList.toggle('editando', editando);
  document.body.classList.toggle('na-grade', editando); // antes de medir: no Editar a grade é mais estreita
  const d = juntarDados(app.estado);

  grade = el('div', { class: `q-grade${editando ? ' editar' : ''}` });
  const medida = el('div', { class: `painel-largura${C > P.COLUNAS ? ' pc' : ''}`, style: `--colunas:${C}` });
  container.replaceChildren(medida); // largura de verdade, antes de montar os quadros
  const larg = (medida.clientWidth - (C - 1) * VAO) / C;

  larguraDesenhada = medida.clientWidth;
  const nos = quadros.map((q) => montarQuadro(q, d, app, larg, editando));
  grade.append(...(editando ? casinhas(P.linhasDe(quadros) + 1, app) : []), ...nos);
  medida.replaceChildren(...[
    editando ? barraDeCima(app) : cabecalho(app, d),
    abas(painel, app, editando),
    editando ? nomeDaAba(painel, app) : null,
    !editando && TESTE && !app.estado.lotes.length && !app.estado.aberto ? convite(app) : null,
    grade,
    quadros.length ? null : el('p', { class: 'dica centro' }, editando ? 'Aba vazia. Toque em "+ Quadro" ou em "Arranjos".' : 'Aba vazia. Toque em Editar para pôr quadros.'),
  ].filter(Boolean));
  const pe = document.getElementById('ferramentas');
  pe.replaceChildren(...(editando ? [barraDeBaixo(painel, app)] : []));
  alturaPe = editando ? Math.max(alturaPe, pe.offsetHeight) : 0;
  if (editando) document.body.style.setProperty('--abas-altura', `${alturaPe}px`); else document.body.style.removeProperty('--abas-altura');
  if (!presa) container.style.minHeight = '';
  if (window.scrollY !== rolagem) window.scrollTo(0, rolagem);
  if (editando) ligarGestos(app, larg); else ligarSegurar(app);
  animar(antes);
  if (mostrar) {
    const novo = grade.querySelector(`[data-id="${CSS.escape(mostrar)}"]`);
    mostrar = null;
    novo?.scrollIntoView({ block: 'center' });
    if (!reduz()) novo?.animate?.([{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], { duration: 250, easing: CURVA });
  }
}

/** A janela mudou de tamanho (ou o celular virou): os quadros são desenhados para a largura nova. */
export function ajustarLargura(app) {
  const caixa = document.querySelector('.painel-largura');
  if (gesto || tela === 'catalogo' || !caixa || document.activeElement?.id === 'q-nome-aba') return;
  if (Math.abs(caixa.clientWidth - larguraDesenhada) > 1 || C !== colunasDaTela()) redesenhar(app);
}

/** Refaz só esta tela, guardando a rolagem. */
function redesenhar(app) {
  const y = window.scrollY;
  const foco = document.activeElement?.dataset?.foco;
  desenhar(document.getElementById('conteudo'), app);
  if (foco) document.querySelector(`[data-foco="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
  window.scrollTo(0, y);
}

/** Grava a mudança do painel. Com `volta`, dá para desfazer. */
function mudar(app, fn, volta = true) {
  const antes = P.painelDe(app.estado);
  const depois = fn(antes);
  if (depois === antes) return;
  if (volta) desfazer = [...desfazer.slice(-29), { painel: antes, aba }];
  app.alterar((e) => ({ ...e, painel: depois }), false);
}
const mudarAba = (app, fn, volta) => mudar(app, (p) => P.mudarQuadros(p, aba, fn, C), volta);

// ---------- Partes da tela ----------
const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
function cabecalho(app, d) {
  const hoje = d.agora;
  const titulo = d.aberto ? `${d.numero ? `Lote ${d.numero}` : 'Lote atual'}${app.estado.aviarios.length > 1 ? `, ${d.aviario}` : ''}` : 'Porteira';
  return el('div', { class: 'q-cabeca' },
    el('div', {}, el('h1', {}, titulo), el('p', {}, `${SEMANA[hoje.getDay()]}, ${hojeISO(hoje).slice(8)}/${hojeISO(hoje).slice(5, 7)}${d.s ? `, dia ${d.s.dia} do lote` : ''}`)),
    el('button', { type: 'button', 'data-foco': 'editar', onclick: () => entrarNoEditar(app, null) }, 'Editar'));
}

const convite = (app) => el('section', { class: 'card' },
  el('p', {}, el('strong', {}, 'Traga um backup para começar. '), 'No app principal toque em "Salvar no celular" e escolha aqui o arquivo. O app principal não muda.'),
  el('button', { type: 'button', class: 'primario largo', onclick: () => app.irPara('configuracoes') }, 'Ir para Trazer uma cópia'));

function abas(painel, app, editando) {
  const faixa = el('div', { class: 'q-abas', role: 'group', 'aria-label': 'Abas do painel' },
    painel.abas.map((a, i) => el('button', {
      type: 'button', 'aria-pressed': String(i === aba), 'data-foco': `aba-${i}`,
      onclick: () => {
        if (i === aba) return;
        const lado = i > aba ? 1 : -1;
        aba = i; sel = null;
        redesenhar(app);
        if (!reduz()) grade.animate?.([{ transform: `translateX(${28 * lado}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 230, easing: CURVA });
      },
    }, a.nome)),
    editando ? el('button', { type: 'button', class: 'nova', onclick: () => { mudar(app, P.criarAba); aba = P.painelDe(app.estado).abas.length - 1; sel = null; folha = false; redesenhar(app); } }, '+ Aba') : null);
  requestAnimationFrame(() => { const b = faixa.querySelector('[aria-pressed="true"]'); if (b) faixa.scrollLeft = b.offsetLeft - 60; });
  return faixa;
}

function nomeDaAba(painel, app) {
  return el('div', { class: 'q-nome' }, el('label', { for: 'q-nome-aba' }, 'Nome desta aba'),
    el('input', {
      type: 'text', id: 'q-nome-aba', maxlength: P.NOME_ABA_MAX, autocomplete: 'off', value: painel.abas[aba].nome,
      onchange: (e) => { mudar(app, (p) => (p.abas[aba].nome === e.target.value.trim() ? p : P.renomearAba(p, aba, e.target.value))); redesenhar(app); },
      onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
    }));
}

const barraDeCima = (app) => el('div', { class: 'q-topo' },
  el('button', { type: 'button', 'aria-pressed': String(folha), 'data-foco': 'arranjos', onclick: () => { folha = !folha; sel = null; redesenhar(app); } }, 'Arranjos'),
  el('button', { type: 'button', onclick: () => abrirCatalogo(app, null) }, '+ Quadro'),
  el('button', { type: 'button', class: 'primario', onclick: () => sairDoEditar(app) }, 'Pronto'));

function voltarUm(app) {
  const u = desfazer.at(-1);
  if (!u) return;
  desfazer = desfazer.slice(0, -1);
  aba = u.aba;
  app.alterar((e) => ({ ...e, painel: u.painel }), false);
  redesenhar(app);
}

function barraDeBaixo(painel, app) {
  const caixa = (...f) => el('div', { class: 'q-ferramentas', role: 'group', 'aria-label': 'Mexer no painel' }, ...f);
  const botaoDesfazer = () => el('button', { type: 'button', 'data-foco': 'desfazer', disabled: !desfazer.length, onclick: () => voltarUm(app) }, 'Desfazer');
  if (folha) {
    return caixa(el('p', {}, `Arrumar a aba "${painel.abas[aba].nome}" como:`),
      el('div', { class: 'fila-2' }, Object.entries(P.ARRANJOS).map(([k, a]) => el('button', {
        type: 'button',
        onclick: () => { mudarAba(app, () => (C > P.COLUNAS ? P.arrumarLado(P.quadrosDoArranjo(k), C) : P.quadrosDoArranjo(k))); folha = false; redesenhar(app); window.scrollTo(0, 0); app.avisar(`Aba arrumada: ${a.nome}. Dá para desfazer.`); },
      }, a.nome, el('small', {}, a.texto)))),
      el('div', { class: 'fila-2' }, botaoDesfazer(), el('button', { type: 'button', onclick: () => { folha = false; redesenhar(app); } }, 'Fechar')));
  }
  const q = P.quadrosDe(painel.abas[aba], C).find((x) => x.id === sel);
  if (!q) {
    return caixa(el('p', {}, 'Toque num quadro para mexer. Segure e arraste para mudar de lugar.'),
      el('div', { class: 'fila-2' }, botaoDesfazer(),
        el('button', {
          type: 'button', class: 'perigo', disabled: painel.abas.length < 2,
          onclick: () => { const { nome } = painel.abas[aba]; mudar(app, (p) => P.apagarAba(p, aba)); aba = Math.max(0, aba - 1); redesenhar(app); app.avisar(`Aba "${nome}" apagada. Dá para desfazer.`); },
        }, 'Apagar esta aba')));
  }
  const tipo = P.TIPOS[q.k];
  const tamanho = (nome, foco, dw, dh) => {
    const [novo] = P.mudarTamanho([{ ...q, x: 0, y: 0 }], q.id, dw, dh, C);
    return el('button', {
      type: 'button', 'aria-label': nome, 'data-foco': foco, disabled: novo.w === q.w && novo.h === q.h,
      onclick: () => { mudarAba(app, (l) => P.mudarTamanho(l, q.id, dw, dh, C)); redesenhar(app); },
    }, dw + dh > 0 ? '+' : '−');
  };
  return caixa(el('p', {}, `${tipo.nome}, ${q.w} x ${q.h}`),
    q.k === 'silo' ? el('div', { class: 'fila-3' }, silosDe(app.estado).lista.map((x) => el('button', {
      type: 'button', 'aria-pressed': String(x.id === q.silo), 'data-foco': `silo-${x.id}`,
      onclick: () => { mudarAba(app, (l) => P.escolherSilo(l, q.id, x.id)); redesenhar(app); },
    }, x.nome))) : null,
    el('div', { class: 'q-passos' },
      el('span', {}, 'Largura'), tamanho('Diminuir a largura', 'l-', -1, 0), tamanho('Aumentar a largura', 'l+', 1, 0),
      el('span', {}, 'Altura'), tamanho('Diminuir a altura', 'a-', 0, -1), tamanho('Aumentar a altura', 'a+', 0, 1)),
    el('div', { class: 'fila-4' },
      el('button', { type: 'button', onclick: () => abrirCatalogo(app, q.id) }, 'Trocar'),
      el('button', { type: 'button', onclick: () => { const id = novoId(); mudarAba(app, (l) => P.duplicar(l, q.id, id, C)); sel = id; mostrar = id; redesenhar(app); } }, 'Duplicar'),
      el('button', { type: 'button', class: 'perigo', onclick: () => { mudarAba(app, (l) => P.tirar(l, q.id, C)); sel = null; redesenhar(app); app.avisar(`${tipo.nome} saiu. Dá para desfazer.`); } }, 'Tirar'),
      botaoDesfazer()));
}

const lugar = (no, q) => { no.style.gridArea = `${q.y + 1} / ${q.x + 1} / span ${q.h} / span ${q.w}`; };

/** Casinhas vazias da grade. Com um quadro escolhido, tocar numa delas leva o quadro para lá. */
function casinhas(n, app) {
  return Array.from({ length: n * C }, (_, i) => {
    const x = i % C, y = Math.floor(i / C);
    const c = el('div', { class: 'casinha', onclick: () => {
      if (!sel || Date.now() < ignorarToque) return;
      mudarAba(app, (l) => P.mover(l, sel, x, y, C));
      redesenhar(app);
    } });
    lugar(c, { x, y, w: 1, h: 1 });
    return c;
  });
}

function montarQuadro(q, d, app, larg, editando) {
  const miolo = el('div', { inert: editando });
  preencher(miolo, q, d, app, larg);
  const nome = `${P.TIPOS[q.k].nome}${q.k === 'silo' ? `, ${silosDe(app.estado).lista.find((x) => x.id === q.silo)?.nome ?? ''}` : ''}`;
  const botao = el('button', {
    type: 'button', class: 'q-abrir', 'data-foco': `q-${q.id}`,
    'aria-label': editando ? `${nome}, ${q.w} por ${q.h}. Mexer; as setas mudam de lugar` : `Abrir ${nome}`,
    'aria-pressed': editando ? String(q.id === sel) : null,
    onclick: () => {
      if (Date.now() < ignorarToque) return;
      if (!editando) { abrirQuadro(q, app); return; }
      sel = sel === q.id ? null : q.id;
      folha = false;
      redesenhar(app);
    },
    onkeydown: (e) => {
      const passo = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!editando || !passo) return;
      e.preventDefault();
      sel = q.id;
      mudarAba(app, (l) => P.passo(l, q.id, passo[0], passo[1], C));
      redesenhar(app);
    },
  });
  const no = el('section', { class: `quadro${editando && q.id === sel ? ' escolhido' : ''}`, 'data-id': q.id }, miolo, botao,
    editando && q.id === sel ? ALCAS.map(([m]) => el('span', { class: `alca a-${m}`, 'data-alca': m, 'aria-hidden': 'true' })) : null);
  lugar(no, q);
  return no;
}

// ---------- Movimento suave ----------
const nosDaGrade = () => (grade?.isConnected ? [...grade.querySelectorAll('.quadro')] : []);
const medir = () => new Map(nosDaGrade().map((n) => [n.dataset.id, n.getBoundingClientRect()]));

/** Cada quadro desliza do lugar de antes para o novo (sem esticar o desenho). `menos`: o que está no dedo. */
function animar(antes, menos) {
  if (reduz() || !antes.size) return;
  const nos = nosDaGrade().filter((n) => n.dataset.id !== menos && n.animate && antes.has(n.dataset.id));
  for (const n of nos) n.getAnimations().forEach((x) => x.cancel());
  const depois = nos.map((n) => n.getBoundingClientRect());
  nos.forEach((n, i) => {
    const a = antes.get(n.dataset.id), b = depois[i];
    const dx = a.left - b.left, dy = a.top - b.top;
    if (Math.abs(dx) + Math.abs(dy) < 1) return;
    n.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 220, easing: CURVA });
  });
}

// ---------- Entrar e sair ----------
function entrarNoEditar(app, id) {
  tela = 'editar'; sel = id; folha = false; desfazer = [];
  app.irPara('painel');
}
function sairDoEditar(app) {
  irParaSubtela('grade');
  app.voltar('painel');
}

/** Fora do Editar: segurar o dedo num quadro abre o Editar com ele escolhido. */
function ligarSegurar(app) {
  let espera = null, x0 = 0, y0 = 0, pegou = false;
  const parar = () => { clearTimeout(espera); espera = null; };
  const g = grade;
  g.addEventListener('pointerdown', (ev) => {
    parar();
    const no = ev.target.closest('.quadro');
    if (!no || ev.button || ev.target.closest('.q-acao')) return;
    x0 = ev.clientX; y0 = ev.clientY;
    espera = setTimeout(() => {
      if (!g.isConnected) return;
      ignorarToque = Date.now() + 700;
      vibrar(15);
      pegou = ev.pointerType === 'touch';
      const { id } = no.dataset;
      const topo = no.getBoundingClientRect().top;
      entrarNoEditar(app, id);
      const novo = grade.querySelector(`[data-id="${CSS.escape(id)}"]`);
      if (!novo) return;
      window.scrollBy(0, novo.getBoundingClientRect().top - topo); // o quadro continua embaixo do dedo
      novo.dispatchEvent(new CustomEvent('continuar', { bubbles: true, detail: { ponteiro: ev.pointerId, x: x0, y: y0 } }));
    }, SEGURAR);
  });
  g.addEventListener('pointermove', (ev) => { if (espera && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) parar(); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) g.addEventListener(t, parar);
  // O dedo que abriu o Editar segue arrastando o quadro: a página não pode rolar com ele.
  g.addEventListener('touchmove', (ev) => { if (pegou) ev.preventDefault(); }, { passive: false });
  g.addEventListener('contextmenu', (ev) => { if (ev.target.closest('.quadro') && !ev.target.closest('a')) ev.preventDefault(); });
}

// ---------- Arrastar e redimensionar ----------
/**
 * O quadro segue o dedo e os outros abrem espaço, sempre sem buracos. A conta parte de como estava ao começar o gesto:
 * passar por cima de um quadro não bagunça nada. Durante o gesto os nós da grade são os mesmos; só mudam de lugar.
 */
function ligarGestos(app, larg) {
  const g = grade;
  const passoX = larg + VAO;
  const quadrosAgora = () => P.quadrosDe(P.painelDe(app.estado).abas[aba], C);

  g.addEventListener('pointerdown', (ev) => {
    if (gesto || ev.button) return;
    const no = ev.target.closest('.quadro');
    if (!no) return;
    const id = no.dataset.id;
    const modo = ev.target.closest('[data-alca]')?.dataset.alca ?? null;
    const base = quadrosAgora();
    const q = base.find((x) => x.id === id);
    const r = no.getBoundingClientRect();
    gesto = { id, modo, base, q, no, atual: base, ativo: false, x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, rol0: window.scrollY, dx: ev.clientX - r.left, dy: ev.clientY - r.top, ponteiro: ev.pointerId, cancelar };
    // Mouse, alça ou quadro já escolhido: pega na hora. Com o dedo num quadro solto, espera um pouco (senão não dava para rolar).
    if (modo) comecar();
    else if (ev.pointerType === 'touch' && id !== sel) gesto.espera = setTimeout(comecar, PEGAR);
    else gesto.livre = true;
  });

  // Segurou o quadro fora do Editar: o mesmo dedo já sai arrastando, sem soltar e pegar de novo.
  g.addEventListener('continuar', (ev) => {
    const no = ev.target, { ponteiro, x, y } = ev.detail, base = quadrosAgora(), r = no.getBoundingClientRect();
    if (gesto) return;
    const dentro = (v, max) => Math.min(max - 12, Math.max(12, v));
    gesto = { id: no.dataset.id, modo: null, base, q: base.find((a) => a.id === no.dataset.id), no, atual: base, ativo: false, x0: x, y0: y, x, y, rol0: window.scrollY, dx: dentro(x - r.left, r.width), dy: dentro(y - r.top, r.height), ponteiro, cancelar };
    comecar();
    if (!g.hasPointerCapture(ponteiro)) { cancelar(); }
  });

  function comecar() {
    if (!gesto || gesto.ativo) return;
    gesto.ativo = true;
    try { g.setPointerCapture(gesto.ponteiro); } catch { /* o dedo já saiu */ }
    gesto.no.getAnimations?.().forEach((x) => x.cancel());
    gesto.no.classList.add('no-dedo');
    g.classList.add('mexendo');
    if (!gesto.modo && gesto.espera) vibrar(10);
    gesto.quadroDaTela = requestAnimationFrame(rolarNaBeira);
  }

  /** A página só rola sozinha com o dedo perto da beira, e só depois de ele ter ido para aquele lado. Mais perto, mais rápido. */
  function rolarNaBeira() {
    if (!gesto) return;
    gesto.quadroDaTela = requestAnimationFrame(rolarNaBeira);
    if (!gesto.andou) return;
    const cima = (document.querySelector('.q-topo')?.getBoundingClientRect().bottom ?? 0) + BEIRA;
    const pe = document.querySelector('.q-ferramentas')?.getBoundingClientRect();
    const baixo = (pe && pe.top > 0 ? pe.top : window.innerHeight) - BEIRA; // deitado, as ferramentas ficam do lado
    const fora = gesto.y < cima ? gesto.y - cima : gesto.y > baixo ? gesto.y - baixo : 0;
    if (!fora) { gesto.solto = true; return; }
    if (!gesto.solto && (gesto.y - gesto.y0) * fora < 0) return;
    if (!gesto.solto && Math.abs(gesto.y - gesto.y0) < 16) return;
    const y = window.scrollY;
    window.scrollBy(0, Math.sign(fora) * Math.ceil(Math.min(1, Math.abs(fora) / BEIRA) * 9));
    if (window.scrollY !== y) seguir();
  }

  function seguir() {
    const { modo, base, id, q } = gesto;
    const rg = g.getBoundingClientRect();
    let novo;
    if (modo) {
      const dx = Math.round((gesto.x - gesto.x0) / passoX), dy = Math.round((gesto.y - gesto.y0 + window.scrollY - gesto.rol0) / PASSO_Y);
      novo = P.redimensionar(base, id, modo, dx, dy, C);
    } else {
      novo = P.mover(base, id, (gesto.x - gesto.dx - rg.left) / passoX, (gesto.y - gesto.dy - rg.top) / PASSO_Y, C, gesto.atual);
    }
    const agora = novo.find((x) => x.id === id), era = gesto.atual.find((x) => x.id === id);
    if (novo !== gesto.atual && novo.some((n) => { const a = gesto.atual.find((x) => x.id === n.id); return ['x', 'y', 'w', 'h'].some((k) => n[k] !== a[k]); })) {
      const antes = medir();
      gesto.atual = novo;
      completarCasinhas(novo);
      for (const n of nosDaGrade()) lugar(n, novo.find((x) => x.id === n.dataset.id));
      if (agora.w !== era.w || agora.h !== era.h) {
        gesto.dados ??= juntarDados(app.estado);
        preencher(gesto.no.querySelector('.miolo'), agora, gesto.dados, app, larg);
        gesto.no.dataset.tamanho = `${agora.w} x ${agora.h}`;
      }
      animar(antes, modo ? null : id);
    }
    if (!modo) {
      // O quadro acompanha o dedo; a casinha de destino fica marcada embaixo.
      const cx = agora.x * passoX, cy = agora.y * PASSO_Y;
      gesto.no.style.transform = `translate(${gesto.x - gesto.dx - rg.left - cx}px, ${gesto.y - gesto.dy - rg.top - cy}px)`;
      marcarDestino(agora);
    }
  }

  function marcarDestino(q) {
    let alvo = g.querySelector('.destino');
    if (!alvo) { alvo = el('div', { class: 'destino' }); g.prepend(alvo); }
    lugar(alvo, q);
  }
  function completarCasinhas(quadros) {
    const tem = g.querySelectorAll('.casinha').length / C, quer = P.linhasDe(quadros) + 1;
    if (quer > tem) g.prepend(...casinhas(quer, app).slice(tem * C));
  }

  function mexeu(ev) {
    if (!gesto || ev.pointerId !== gesto.ponteiro) return;
    gesto.x = ev.clientX; gesto.y = ev.clientY;
    const longe = Math.hypot(gesto.x - gesto.x0, gesto.y - gesto.y0) > 6;
    if (!gesto.ativo) {
      if (!longe) return;
      const delado = Math.abs(gesto.x - gesto.x0) > Math.abs(gesto.y - gesto.y0); // de lado a página não rola: já é arrasto
      if (!gesto.livre && !delado) { largar(); return; } // está rolando a tela
      comecar();
    }
    if (longe) gesto.andou = true;
    if (gesto.andou) seguir();
  }

  function largar() {
    if (!gesto) return null;
    const fim = gesto;
    clearTimeout(fim.espera);
    cancelAnimationFrame(fim.quadroDaTela);
    g.classList.remove('mexendo');
    gesto = null;
    return fim;
  }
  /** Solta sem mudar nada (ligação chegando, gesto de voltar). */
  function cancelar() {
    const fim = largar();
    if (fim?.ativo && g.isConnected) { grade = g; redesenhar(app); }
  }

  g.addEventListener('pointermove', mexeu);
  g.addEventListener('pointerup', (ev) => {
    if (!gesto || ev.pointerId !== gesto.ponteiro) return;
    const fim = largar();
    if (!fim.ativo) return; // foi só um toque: o botão do quadro cuida
    ignorarToque = Date.now() + 350;
    sel = fim.id;
    folha = false;
    if (fim.atual !== fim.base) mudarAba(app, () => fim.atual);
    redesenhar(app);
  });
  g.addEventListener('pointercancel', (ev) => { if (gesto && ev.pointerId === gesto.ponteiro) { if (gesto.ativo) cancelado = Date.now(); cancelar(); } });
  // Com o quadro no dedo, a página não rola junto.
  g.addEventListener('touchmove', (ev) => { if (gesto?.ativo) ev.preventDefault(); }, { passive: false });
  g.addEventListener('contextmenu', (ev) => ev.preventDefault());
}

// ---------- Catálogo (+ Quadro e Trocar) ----------
function abrirCatalogo(app, id) {
  trocando = id; filtro = 'Todos'; folha = false;
  tela = 'catalogo';
  app.irPara('painel');
}
function fecharCatalogo(app) {
  irParaSubtela('editar');
  app.voltar('painel');
}

function desenharCatalogo(container, app) {
  const painel = P.painelDe(app.estado);
  const alvo = P.quadrosDe(painel.abas[aba], C).find((q) => q.id === trocando) ?? null;
  const d = juntarDados(app.estado);
  const aberto = d.p.silos.aberto ?? 's1';
  const medida = el('div', { class: 'painel-largura' });
  container.replaceChildren(medida);
  const larg = Math.min(120, (medida.clientWidth - 3 * VAO) / P.COLUNAS);

  const cartao = ([k, t]) => {
    const cabe = !alvo || P.cabeNaTroca(alvo, k);
    const miolo = el('div', { inert: true });
    preencher(miolo, { id: k, k, x: 0, y: 0, w: 2, h: 1, silo: aberto }, d, app, larg);
    return el('button', {
      type: 'button', class: 'q-opcao', disabled: !cabe || alvo?.k === k,
      onclick: () => {
        if (alvo) { mudarAba(app, (l) => P.trocar(l, alvo.id, k, aberto)); sel = alvo.id; }
        else { const id = novoId(); mudarAba(app, (l) => P.por(l, k, id, aberto, C)); sel = id; mostrar = id; }
        fecharCatalogo(app);
      },
    }, el('span', { class: 'previa', style: `width:${2 * larg + VAO}px` }, miolo),
    el('span', { class: 'sobre' }, el('b', {}, t.nome), el('span', {}, !cabe ? `Precisa de ${t.min[0]} de largura` : alvo?.k === k ? 'É o que está agora' : t.texto),
      cabe && alvo?.k !== k ? el('em', {}, alvo ? 'Trocar por este' : 'Pôr no painel') : null));
  };

  const lista = el('div');
  const filtros = el('div', { class: 'q-abas filtro-fixo', role: 'group', 'aria-label': 'Mostrar grupo' });
  const listar = () => {
    filtros.replaceChildren(...['Todos', ...P.GRUPOS].map((n) => el('button', { type: 'button', 'aria-pressed': String(n === filtro), onclick: () => { filtro = n; listar(); window.scrollTo(0, 0); } }, n)));
    lista.replaceChildren(...P.GRUPOS.filter((n) => filtro === 'Todos' || n === filtro).flatMap((n) => [el('h2', {}, n), ...Object.entries(P.TIPOS).filter(([, t]) => t.grupo === n).map(cartao)]));
  };
  listar();
  medida.append(
    el('div', { class: 'topo' }, el('h1', {}, alvo ? 'Trocar quadro' : 'Pôr um quadro'), el('button', { type: 'button', class: 'pequeno', onclick: () => fecharCatalogo(app) }, 'Voltar')),
    el('p', { class: 'dica' }, alvo ? 'O novo fica no mesmo lugar e no mesmo tamanho.' : 'Pode pôr o mesmo quadro mais de uma vez.'),
    filtros, lista);
}
