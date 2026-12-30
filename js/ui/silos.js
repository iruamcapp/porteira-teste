// Aba Silos: situação dos três silos, ler o nível, "Chegou ração" e o teste do balde.
import { el, campo, confirmar, dataBR, diaLocal, formatarEnquantoDigita } from './comum.js';
import { miniSilo, editorNivel } from './desenho-silo.js';
import * as R from '../racao.js';
import { MODELOS, alturaPara, volume, capacidade, descreverAltura } from '../silo.js';
import { registrarEntrega, apagarEntrega, ehDoProximo } from '../andamento.js';
import { lerValor } from '../lancamento.js';
import { formatar } from '../numeros.js';
import { novoId } from '../estado.js';
import { hojeISO } from './hoje.js';

let tela = null; // null | 'ler' | 'chegou' | 'densidade'
let leitura = null; // { silo, niveis: { id: {h1,h2} }, mexidos: Set }
let entrega = null; // { data, itens, niveis, marcados }

export const subtela = () => tela ?? 'lista';
export function irParaSubtela(destino) {
  tela = destino === 'lista' ? null : destino;
  if (tela !== 'ler') leitura = null;
  if (tela !== 'chegou') entrega = null;
  return true;
}

/** Sai de uma tela de dentro (leitura, carga) para onde a pessoa estava antes. */
const concluir = (app) => { irParaSubtela('lista'); app.voltar('silos'); };

export const contexto = (estado) => ({ aberto: estado.aberto, fator: R.fatorDosLotes(estado.lotes) });
export const previsao = (estado, agora = new Date()) => ({ ...R.prever(R.silosDe(estado), contexto(estado), agora), sono: estado.sono });

export const toneladas = (kg) => `${formatar(kg / 1000, 1)} t`;
const nomeSilo = (x) => `${x.nome} (${x.modelo} pés)`;
export const alturas = (x) => (x.real && x.h1 != null ? [x.h1, x.h2] : (() => { const h = alturaPara(MODELOS[x.modelo], x.m3); return [h, h]; })());

/** Muda os silos guardados (cria na primeira vez). */
const gravar = (app, fn, redesenhar = true) => app.alterar((e) => ({ ...e, silos: fn(R.silosDe(e), contexto(e), e) }), redesenhar);

/** Linha da previsão do silo aberto, com o botão da agenda. Vazio se não há o que prever. */
export function linhaPrevisao(p, agora = new Date()) {
  const a = p.aberto;
  if (!a) return null;
  if (a.secou) {
    return el('p', { class: 'aviso-silo', role: 'status' }, el('strong', {}, `${a.silo.nome} deve ter secado.`), ' Confira e marque de qual estão comendo agora.');
  }
  const urgente = a.inicio - agora < 2 * 86400000;
  const lembrete = R.horaDoLembrete(a.inicio, p.sono, agora, a.fim);
  const quando = `${diaLocal(lembrete.toISOString()).slice(0, 5)} às ${String(lembrete.getHours()).padStart(2, '0')}:${String(lembrete.getMinutes()).padStart(2, '0')}`;
  return el('div', { class: `seca${urgente ? ' urgente' : ''}` },
    el('p', {}, el('strong', {}, `${a.silo.nome} ${R.textoFaixa(agora, a.inicio, a.fim)}`),
      el('span', {}, `estimado. Lembrete: ${quando}`)),
    el('a', { class: 'botao', href: R.linkAgenda(a.silo.nome, lembrete), target: '_blank', rel: 'noopener' }, 'Pôr na agenda'));
}

export function desenhar(container, app, opcoes = {}) {
  if (opcoes.tela) { irParaSubtela(opcoes.tela); leitura = null; entrega = null; } // entrada nova: nada de marcas antigas
  if (tela === 'ler') return desenharLeitura(container, app);
  if (tela === 'chegou') return desenharChegada(container, app);
  if (tela === 'densidade') return desenharDensidade(container, app);
  return desenharSituacao(container, app);
}

const topo = (app, titulo) => el('div', { class: 'topo' }, el('h1', {}, titulo),
  el('button', { type: 'button', class: 'pequeno', onclick: () => concluir(app) }, 'Voltar'));

const abrir = (app, qual) => () => app.irPara('silos', { tela: qual });

function cartaoDensidade(app, s) {
  const a = s.avisoDensidade;
  if (!a) return null;
  return el('section', { class: 'card faltando', role: 'status' },
    el('p', {}, el('strong', {}, `Ajustei a densidade do ${R.TIPOS[a.tipo]} de ${a.de} para ${a.para}.`)),
    el('div', { class: 'botoes' },
      el('button', { type: 'button', class: 'pequeno', onclick: () => gravar(app, (x) => R.desfazerDensidade(x, new Date())) }, 'Desfazer'),
      el('button', { type: 'button', class: 'pequeno primario', onclick: () => gravar(app, R.dispensarAviso) }, 'Está certo')));
}

// ---------- Situação ----------
function desenharSituacao(container, app) {
  const agora = new Date();
  const guardado = R.silosDe(app.estado);
  const p = previsao(app.estado, agora);
  const s = p.silos;
  const lidos = s.lista.some((x) => x.quando);

  const cartao = (x) => {
    const estaAberto = !p.parado && s.aberto === x.id;
    const [h1, h2] = alturas(x);
    return el('section', { class: `card silo${estaAberto ? ' aberto' : ''}` },
      miniSilo(x.modelo, h1, h2, !x.real),
      el('div', { class: 'info' },
        el('h2', {}, nomeSilo(x)),
        x.quando
          ? el('p', { class: 'toneladas' }, toneladas(R.kgDo(s, x)), x.real ? null : el('small', {}, ' estimado'))
          : el('p', { class: 'dica' }, 'Ainda sem leitura'),
        x.quando ? el('p', { class: 'dica' }, `${descreverAltura(MODELOS[x.modelo], (h1 + h2) / 2)}${x.lidoEm ? `. Lido em ${diaLocal(x.lidoEm).slice(0, 5)}` : ''}`) : null,
        el('label', { for: `tipo-${x.id}`, class: 'so-leitor' }, `Ração no ${x.nome}`),
        el('select', { id: `tipo-${x.id}`, onchange: (e) => gravar(app, (g) => R.mudarTipo(g, x.id, e.target.value, new Date())) },
          Object.entries(R.TIPOS).map(([v, r]) => el('option', { value: v, selected: v === x.tipo }, r))),
        estaAberto
          ? el('p', { class: 'marca-aberto' }, '● Estão comendo deste')
          : p.parado ? null : el('button', { type: 'button', class: 'pequeno', onclick: () => gravar(app, (g, ctx) => R.abrirSilo(g, x.id, ctx, new Date())) }, 'Abrir este')));
  };

  container.replaceChildren(...[
    el('h1', {}, 'Silos'),
    lidos ? el('p', { class: 'total-silos' }, el('strong', {}, toneladas(p.totalKg)), ' de ração',
      p.diasTotal ? el('span', {}, p.diasTotal < 1 ? 'dura menos de 1 dia' : `dura ${Math.floor(p.diasTotal)} ${Math.floor(p.diasTotal) === 1 ? 'dia' : 'dias'}`) : null)
      : el('p', { class: 'dica' }, 'Comece lendo o nível dos três silos.'),
    linhaPrevisao(p, agora),
    p.parado ? el('p', { class: 'aviso-silo' }, 'Aves carregadas: os silos estão parados. O que sobrou fica para o próximo lote.') : null,
    lidos && app.estado.aberto && !p.parado && !s.aberto ? el('p', { class: 'aviso-silo' }, 'Toque em "Abrir este" no silo de onde estão comendo.') : null,
    cartaoDensidade(app, s),
    el('div', { class: 'botoes acoes-silo' },
      el('button', { type: 'button', class: 'primario', onclick: abrir(app, 'ler') }, 'Ler silos'),
      el('button', { type: 'button', class: 'primario', onclick: abrir(app, 'chegou') }, 'Chegou ração')),
    el('div', { class: 'lista-silos' }, s.lista.map(cartao)),
    el('button', { type: 'button', class: 'largo', onclick: abrir(app, 'densidade') }, 'Calcular densidade'),
    guardado.desfazer ? el('button', {
      type: 'button', class: 'largo perigo separado',
      onclick: () => {
        if (!confirmar('Desfazer a última entrega de ração? Os silos voltam como estavam antes dela.')) return;
        app.alterar((e) => apagarEntrega({ ...e, silos: R.desfazerEntrega(R.silosDe(e), new Date()) }, R.silosDe(e).ultimaEntrega));
        app.avisar('Entrega desfeita.');
      },
    }, 'Desfazer a última entrega') : null,
  ].filter(Boolean));
}

// ---------- Ler silos ----------
function desenharLeitura(container, app) {
  const s = previsao(app.estado).silos;
  leitura ??= {
    silo: s.lista.find((x) => !x.quando)?.id ?? s.aberto ?? s.lista[0].id,
    niveis: Object.fromEntries(s.lista.map((x) => { const [h1, h2] = alturas(x); return [x.id, { h1, h2 }]; })),
    mexidos: new Set(),
    comendo: s.aberto ?? '',
  };
  const x = R.acharSilo(s, leitura.silo);
  const valor = leitura.niveis[x.id];
  const resultado = el('p', { class: 'resultado-leitura', role: 'status' });
  const salvar = el('button', { type: 'button', class: 'primario largo' });
  const seletor = el('div', { class: 'segmentos tres', role: 'group', 'aria-label': 'Qual silo' });
  const certo = el('button', { type: 'button', class: 'largo', onclick: () => marcar() }, 'Está certo assim');

  function atualizar() {
    resultado.textContent = `${x.nome}: ${toneladas(volume(MODELOS[x.modelo], valor.h1, valor.h2) * s.densidade[x.tipo])} de ${R.TIPOS[x.tipo]}`;
    seletor.replaceChildren(...s.lista.map((y) => el('button', {
      type: 'button', 'aria-pressed': String(y.id === x.id),
      onclick: () => { leitura.silo = y.id; desenharLeitura(container, app); },
    }, `${leitura.mexidos.has(y.id) ? '✓ ' : ''}${y.nome}`)));
    const n = leitura.mexidos.size;
    salvar.textContent = n ? `Salvar leitura de ${n} ${n === 1 ? 'silo' : 'silos'}` : 'Salvar leitura';
    certo.hidden = leitura.mexidos.has(x.id);
  }
  function marcar() { leitura.mexidos.add(x.id); atualizar(); }

  salvar.addEventListener('click', () => {
    if (!leitura.mexidos.size) { app.avisar('Arraste a marca ou toque em "Está certo assim".'); return; }
    const agora = new Date();
    const { niveis, mexidos } = leitura;
    const { comendo } = leitura;
    gravar(app, (g, ctx) => {
      const lido = [...mexidos].reduce((acc, id) => R.registrarLeitura(acc, id, niveis[id].h1, niveis[id].h2, ctx, agora), g);
      return comendo ? R.abrirSilo(lido, comendo, ctx, agora) : lido;
    }, false);
    app.avisar('Leitura salva.');
    concluir(app);
  });

  atualizar();
  container.replaceChildren(topo(app, 'Ler silos'),
    el('p', { class: 'dica' }, 'Arraste a marca de cada parede até onde a ração encosta.'),
    seletor,
    el('section', { class: 'card' }, resultado, editorNivel(x.modelo, valor, marcar), certo),
    app.estado.aberto ? campo('De qual silo estão comendo?', el('select', { id: 'l-comendo', onchange: (e) => { leitura.comendo = e.target.value; } },
      el('option', { value: '' }, '—'), s.lista.map((y) => el('option', { value: y.id, selected: y.id === leitura.comendo }, nomeSilo(y))))) : '',
    salvar);
}

// ---------- Chegou ração ----------
function desenharChegada(container, app) {
  const s = previsao(app.estado).silos;
  entrega ??= { data: hojeISO(), itens: [{ tipo: 'FR1', silo: s.lista.find((x) => x.id !== s.aberto)?.id ?? 's2', kg: '' }], niveis: {}, marcados: {}, mexidos: {} };
  const redesenhar = () => desenharChegada(container, app);
  const total = el('p', { class: 'total' });
  const destinos = el('div');
  const erro = el('p', { class: 'erro', role: 'alert' });

  const itensValidos = () => entrega.itens.map((i) => ({ siloId: i.silo, tipo: i.tipo, kg: lerValor(i.kg) })).filter((i) => i.kg > 0);
  const atualizarTotal = () => {
    total.replaceChildren(el('span', {}, 'Total da nota'), el('span', {}, `${formatar(itensValidos().reduce((t, i) => t + i.kg, 0), 0)} kg`));
  };

  function calculado(x) {
    const meus = itensValidos().filter((i) => i.siloId === x.id);
    const kg = meus.reduce((t, i) => t + i.kg, 0);
    const tipo = meus[0]?.tipo ?? x.tipo;
    const antes = entrega.mexidos[`${x.id}-antes`] ? volume(MODELOS[x.modelo], entrega.niveis[x.id].antes.h1, entrega.niveis[x.id].antes.h2) : R.kgDo(s, x) / s.densidade[tipo];
    const m3 = Math.min(capacidade(MODELOS[x.modelo]), antes + kg / s.densidade[tipo]);
    return alturaPara(MODELOS[x.modelo], m3);
  }

  function bloco(x, momento, rotulo) {
    const chave = `${x.id}-${momento}`;
    const marcado = Boolean(entrega.marcados[chave]);
    const caixa = el('input', {
      type: 'checkbox', id: `c-${chave}`, checked: marcado,
      onchange: (e) => {
        entrega.marcados[chave] = e.target.checked;
        if (e.target.checked) {
          const h = momento === 'antes' ? alturaPara(MODELOS[x.modelo], x.m3) : calculado(x);
          (entrega.niveis[x.id] ??= {})[momento] = { h1: h, h2: h };
        }
        delete entrega.mexidos[chave];
        redesenharDestinos();
      },
    });
    return [el('label', { class: 'opcao', for: `c-${chave}` }, caixa, el('span', {}, rotulo)),
      marcado ? editorNivel(x.modelo, entrega.niveis[x.id][momento], () => { entrega.mexidos[chave] = true; }) : null,
      marcado ? el('p', { class: 'dica' }, 'Arraste até onde a ração está. Sem arrastar, vale a conta do app.') : null];
  }

  function redesenharDestinos() {
    const ids = [...new Set(entrega.itens.map((i) => i.silo))];
    destinos.replaceChildren(...ids.map((id) => {
      const x = R.acharSilo(s, id);
      return el('section', { class: 'card' },
        el('h2', {}, nomeSilo(x)),
        el('p', { class: 'dica' }, x.quando ? `Antes da carga: ${toneladas(R.kgDo(s, x))}${x.real ? '' : ' (estimado)'}` : 'Ainda sem leitura: conta como vazio.'),
        ...bloco(x, 'antes', 'Marcar o nível de antes').filter(Boolean),
        ...bloco(x, 'depois', 'Marcar o nível de depois (ensina a densidade)').filter(Boolean));
    }));
  }

  const linhas = entrega.itens.map((item, i) => el('div', { class: 'item-carga' },
    el('div', { class: 'grade' },
      campo('Ração', el('select', { id: `e-tipo-${i}`, onchange: (e) => { item.tipo = e.target.value; } },
        Object.entries(R.TIPOS).map(([v, r]) => el('option', { value: v, selected: v === item.tipo }, r)))),
      campo('Silo', el('select', { id: `e-silo-${i}`, onchange: (e) => { item.silo = e.target.value; redesenharDestinos(); } },
        s.lista.map((x) => el('option', { value: x.id, selected: x.id === item.silo }, nomeSilo(x)))))),
    campo('kg', el('input', {
      type: 'text', id: `e-kg-${i}`, inputmode: 'numeric', autocomplete: 'off', placeholder: 'Ex.: 14.000', value: item.kg,
      oninput: (e) => { item.kg = formatarEnquantoDigita(e.target, 0, e); atualizarTotal(); },
    })),
    entrega.itens.length > 1 ? el('button', { type: 'button', class: 'pequeno perigo', onclick: () => { entrega.itens.splice(i, 1); redesenhar(); } }, 'Tirar') : null));

  function salvar() {
    const itens = itensValidos();
    if (itens.length !== entrega.itens.length) { erro.textContent = 'Digite os kg de cada linha.'; return; }
    if (!entrega.data || entrega.data > hojeISO()) { erro.textContent = 'Escolha a data da entrega (não pode ser no futuro).'; return; }
    const niveis = {};
    for (const id of new Set(itens.map((i) => i.siloId))) {
      for (const momento of ['antes', 'depois']) if (entrega.marcados[`${id}-${momento}`] && entrega.mexidos[`${id}-${momento}`]) (niveis[id] ??= {})[momento] = entrega.niveis[id][momento];
    }
    const agora = new Date();
    const registro = { id: novoId(), data: entrega.data, kg: itens.reduce((t, i) => t + i.kg, 0), itens: itens.map((i) => ({ silo: i.siloId, tipo: i.tipo, kg: i.kg })) };
    let excesso = [];
    let doProximo = false;
    app.alterar((e) => {
      const r = R.chegouRacao(R.silosDe(e), { itens, niveis }, contexto(e), agora);
      excesso = r.excesso;
      const novo = registrarEntrega({ ...e, silos: { ...r.silos, ultimaEntrega: registro.id } }, registro);
      doProximo = Boolean(novo.aberto && ehDoProximo(novo.aberto, registro));
      return novo;
    }, false);
    app.avisar(doProximo ? 'Ração registrada para o próximo lote.' : 'Ração registrada.');
    if (excesso.length) window.alert(`Pela conta, a ração não caberia no ${excesso.join(' e no ')}. Leia os silos para acertar.`);
    concluir(app);
  }

  redesenharDestinos();
  atualizarTotal();
  container.replaceChildren(topo(app, 'Chegou ração'),
    el('section', { class: 'card' },
      campo('Data da entrega', el('input', { type: 'date', id: 'e-data', value: entrega.data, max: hojeISO(), oninput: (e) => { entrega.data = e.target.value; } })),
      linhas,
      el('button', {
        type: 'button', class: 'largo',
        onclick: () => { entrega.itens.push({ tipo: entrega.itens.at(-1).tipo, silo: s.lista.find((x) => !entrega.itens.some((i) => i.silo === x.id))?.id ?? 's1', kg: '' }); redesenhar(); },
      }, 'Outro tipo ou outro silo'),
      total),
    destinos, erro,
    el('button', { type: 'button', class: 'primario largo', onclick: salvar }, 'Salvar entrega'));
}

// ---------- Calcular densidade (teste do balde) ----------
function desenharDensidade(container, app) {
  const s = R.silosDe(app.estado);
  const resultado = el('p', { class: 'resultado-leitura', role: 'status' });
  const numero = (id, value = '') => el('input', { type: 'text', id, inputmode: 'decimal', autocomplete: 'off', value, oninput: () => calcular() });
  const tipo = el('select', { id: 'd-tipo' }, Object.entries(R.TIPOS).map(([v, r]) => el('option', { value: v }, r)));
  const litros = numero('d-litros', '20'), peso = numero('d-peso'), recipiente = numero('d-recipiente');
  const valor = () => R.densidadeBalde(lerValor(litros.value), lerValor(peso.value), lerValor(recipiente.value || '0'));
  function calcular() {
    const d = valor();
    resultado.textContent = Number.isFinite(d) ? `${formatar(d, 0)} kg/m³` : '';
  }
  const medidas = Object.entries(R.TIPOS).map(([t, rotulo]) => {
    const minhas = s.balde.filter((b) => b.tipo === t);
    const media = Math.round(minhas.reduce((a, b) => a + b.densidade, 0) / minhas.length);
    return el('section', { class: 'card' },
      el('h2', {}, `${rotulo}: usando ${s.densidade[t]} kg/m³`),
      minhas.length ? el('ul', { class: 'fila' }, minhas.map((b) => el('li', {},
        el('span', {}, `${dataBR(b.data)}: ${formatar(b.densidade, 0)} kg/m³ (${formatar(b.litros, 0)} L)`),
        el('button', { type: 'button', class: 'pequeno perigo', onclick: () => gravar(app, (g) => R.apagarBalde(g, b.quando, new Date())) }, 'Apagar'))))
        : el('p', { class: 'dica' }, 'Nenhuma medição.'),
      minhas.length && media !== s.densidade[t] ? el('button', {
        type: 'button', class: 'largo', onclick: () => gravar(app, (g) => R.usarDensidade(g, t, media, new Date())),
      }, `Passar a usar ${media} kg/m³`) : null);
  });
  container.replaceChildren(...[topo(app, 'Calcular densidade'),
    cartaoDensidade(app, s),
    el('section', { class: 'card' },
      el('p', { class: 'dica' }, 'Encha um balde com a ração solta, sem socar, e pese. Balde maior erra menos. No silo a ração fica um pouco mais apertada (3 a 5 % a mais).'),
      campo('Ração', tipo), campo('Litros do balde', litros), campo('Peso do balde cheio (kg)', peso), campo('Peso do balde vazio (kg)', recipiente),
      resultado,
      el('button', {
        type: 'button', class: 'primario largo',
        onclick: () => {
          const d = valor();
          if (!(d >= 400 && d <= 900)) { app.avisar('Confira os litros e os pesos.'); return; }
          const agora = new Date();
          gravar(app, (g) => R.guardarBalde(g, { tipo: tipo.value, litros: lerValor(litros.value), densidade: d, data: hojeISO(), quando: agora.toISOString() }, agora));
          app.avisar('Medição guardada.');
        },
      }, 'Guardar medição')),
    ...medidas].filter(Boolean));
}
