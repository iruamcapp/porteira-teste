// Aba Silos: situação dos três, a tela de cada um, ler o nível, "Chegou ração", editar os silos e a densidade.
import { el, campo, confirmar, dataBR, diaLocal, formatarEnquantoDigita } from './comum.js';
import { miniSilo, editorNivel, escalaDe } from './desenho-silo.js';
import * as R from '../racao.js';
import { ANEIS_MAX, descreverAltura, medidas, alturaPara, volume, capacidade } from '../silo.js';
import { registrarEntrega, apagarEntrega, ehDoProximo } from '../andamento.js';
import { lerValor } from '../lancamento.js';
import { formatar } from '../numeros.js';
import { novoId } from '../estado.js';
import { hojeISO } from './hoje.js';

let tela = null; // null | 'um' | 'ler' | 'chegou' | 'editar' | 'densidade'
let ficha = null; // tela de um silo: { id, nivel, mexeu, secou }
let medida = null; // Calcular densidade: { jeito, ... }
let leitura = null; // { silo, niveis: { id: {h1,h2} }, mexidos: Set }
let entrega = null; // { data, itens, antes, jeitos, baldes, depois }

export const subtela = () => tela ?? 'lista';
export function irParaSubtela(destino) {
  tela = destino === 'lista' ? null : destino;
  if (tela !== 'ler') leitura = null;
  if (tela !== 'chegou') entrega = null;
  if (tela !== 'densidade') medida = null;
  if (ficha) ficha.mexeu = false;
  return true;
}

/** Sai de uma tela de dentro (leitura, carga) para onde a pessoa estava antes. */
const concluir = (app) => { irParaSubtela('lista'); app.voltar('silos'); };

export const contexto = (estado) => ({ aberto: estado.aberto, fator: R.fatorDosLotes(estado.lotes) });
export const previsao = (estado, agora = new Date()) => ({ ...R.prever(R.silosDe(estado), contexto(estado), agora), sono: estado.sono });

export const toneladas = (kg) => `${formatar(kg / 1000, 1)} t`;
const nomeSilo = (x) => `${x.nome} (${x.modelo} pés)`;
const nAneis = (x) => { const n = medidas(x).aneis; return `${n} ${n === 1 ? 'anel' : 'anéis'}`; };
const cheio = (s, x) => Math.min(100, (R.kgDo(s, x) / R.cabeKg(s, x)) * 100);
export const alturas = (x) => (x.real && x.h1 != null ? [x.h1, x.h2] : (() => { const h = alturaPara(medidas(x), x.m3); return [h, h]; })());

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

/** Diz se o nível está parado por causa do escuro, ou se falta o programa de luz (aí o app conta dia e noite). */
function avisoDaLuz(app, agora) {
  const l = R.luzAgora(contexto(app.estado), agora);
  if (l?.apagada) return el('p', { class: 'dica luz-silo', role: 'status' }, `Luz apagada até ${l.acende}: as aves não comem e o nível fica parado.`);
  if (!l?.semPrograma) return null;
  return el('div', { class: 'aviso-silo' }, el('p', { style: 'margin:0 0 8px' }, el('strong', {}, 'Falta o programa de luz de hoje.'), ' Sem ele, o nível baixa também de madrugada.'),
    el('button', { type: 'button', class: 'largo', onclick: () => app.abrirNoLote('luz') }, 'Montar o programa de luz'));
}

export function desenhar(container, app, opcoes = {}) {
  if (opcoes.tela) { // entrada nova: nada de marcas antigas
    irParaSubtela(opcoes.tela);
    leitura = null; entrega = null; medida = null;
    if (opcoes.tela === 'um') ficha = { id: opcoes.silo };
  }
  if (tela === 'um') return desenharUm(container, app);
  if (tela === 'editar') return desenharEditar(container, app, opcoes.silo);
  if (tela === 'ler') return desenharLeitura(container, app);
  if (tela === 'chegou') return desenharChegada(container, app, opcoes.silo);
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

  const escala = escalaDe(s.lista);
  const cartao = (x, i) => {
    const estaAberto = !p.parado && s.aberto === x.id;
    const [h1, h2] = alturas(x);
    return el('button', { type: 'button', class: `card silo${estaAberto ? ' aberto' : ''}`, onclick: () => app.irPara('silos', { tela: 'um', silo: x.id }) },
      miniSilo(x, h1, h2, !x.real, escala),
      el('span', { class: 'info' },
        el('span', { class: 'nome-silo' }, el('i', { class: 'cracha', 'aria-hidden': 'true' }, String(i + 1)), el('b', {}, x.nome)),
        estaAberto ? el('span', { class: 'marca-aberto' }, 'Estão comendo deste') : null,
        x.quando
          ? el('span', { class: 'toneladas' }, `${formatar(R.kgDo(s, x), 0)} kg`, x.real ? null : el('small', {}, ' estimado'))
          : el('span', { class: 'dica' }, 'Ainda sem leitura'),
        el('span', { class: 'dica' }, `${R.TIPOS[x.tipo]}, ${x.quando ? `${formatar(cheio(s, x), 0)}% cheio, ` : ''}cabe ${toneladas(R.cabeKg(s, x))}`),
        el('span', { class: 'dica' }, `${x.modelo} pés, ${nAneis(x)}${x.lidoEm ? `. Lido em ${diaLocal(x.lidoEm).slice(0, 5)}` : ''}`),
        x.quando ? el('span', { class: 'dica' }, `Nível: ${descreverAltura(medidas(x), (h1 + h2) / 2)}`) : null),
      el('span', { class: 'seta', 'aria-hidden': 'true' }, '›'));
  };

  container.replaceChildren(...[
    el('div', { class: 'topo' }, el('h1', {}, 'Silos'), el('button', { type: 'button', class: 'pequeno', onclick: abrir(app, 'editar') }, 'Editar silos')),
    lidos ? el('p', { class: 'total-silos' }, el('strong', {}, toneladas(p.totalKg)), ' de ração',
      p.diasTotal ? el('span', {}, p.diasTotal < 1 ? 'dura menos de 1 dia' : `dura ${R.diasQueDura(agora, p.diasTotal)} ${R.diasQueDura(agora, p.diasTotal) === 1 ? 'dia' : 'dias'}`) : null)
      : el('p', { class: 'dica' }, 'Comece lendo o nível dos três silos.'),
    linhaPrevisao(p, agora),
    lidos && s.aberto ? avisoDaLuz(app, agora) : null,
    p.parado ? el('p', { class: 'aviso-silo' }, 'Aves carregadas: os silos estão parados. O que sobrou fica para o próximo lote.') : null,
    lidos && app.estado.aberto && !p.parado && !s.aberto ? el('p', { class: 'aviso-silo' }, 'Marque abaixo de qual silo estão comendo.') : null,
    cartaoDensidade(app, s),
    el('div', { class: 'botoes acoes-silo' },
      el('button', { type: 'button', class: 'primario', onclick: abrir(app, 'ler') }, 'Ler silos'),
      el('button', { type: 'button', class: 'primario', onclick: abrir(app, 'chegou') }, 'Chegou ração')),
    lidos && app.estado.aberto && !p.parado ? el('div', { class: 'comendo-de' }, el('span', { class: 'rotulo' }, 'Abrir (de qual estão comendo)'),
      el('div', { class: 'segmentos tres', role: 'group', 'aria-label': 'De qual silo estão comendo' }, s.lista.map((x) => el('button', {
        type: 'button', 'aria-pressed': String(s.aberto === x.id),
        onclick: () => { if (s.aberto !== x.id) { gravar(app, (g, ctx) => R.abrirSilo(g, x.id, ctx, new Date())); app.avisar(`${x.nome} aberto.`); } },
      }, x.nome)))) : null,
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
    resultado.textContent = `${x.nome}: ${toneladas(volume(medidas(x), valor.h1, valor.h2) * s.densidade[x.tipo])} de ${R.TIPOS[x.tipo]}`;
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
    el('p', { class: 'dica' }, 'Arraste a bolinha azul de cada parede até onde a ração encosta.'),
    seletor,
    el('section', { class: 'card' }, resultado, editorNivel(x, valor, marcar), certo),
    app.estado.aberto ? campo('De qual silo estão comendo?', el('select', { id: 'l-comendo', onchange: (e) => { leitura.comendo = e.target.value; } },
      el('option', { value: '' }, '—'), s.lista.map((y) => el('option', { value: y.id, selected: y.id === leitura.comendo }, nomeSilo(y))))) : '',
    salvar);
}

// ---------- Chegou ração ----------
/** Silo cortado, mostrando a medida da tampa até o alto do monte. */
function desenhoDaTampa() {
  const caixa = el('div', { class: 'desenho-tampa' });
  caixa.innerHTML = '<svg viewBox="0 0 250 176" role="img" aria-label="Silo cortado: a medida vai da tampa de cima até o alto do monte de ração.">'
    + '<path d="M20 106L65 86L110 106V112L74 160H56L20 112Z" class="racao-fundo"/><path d="M20 106L65 86L110 106" class="superficie"/>'
    + '<path d="M58 12L20 32V112L56 160H74L110 112V32L72 12Z" class="contorno"/>'
    + '<path d="M65 12V86" class="reta"/>'
    + '<path d="M124 12V86M118 12H130M118 86H130" class="medida"/>'
    + '<text x="138" y="16">tampa</text><text x="138" y="48" class="forte">meça este</text><text x="138" y="65" class="forte">pedaço</text><text x="138" y="91">alto do monte</text></svg>';
  return caixa;
}

function desenharChegada(container, app, preferido) {
  const s = previsao(app.estado).silos;
  entrega ??= { data: hojeISO(), itens: [{ tipo: preferido ? R.acharSilo(s, preferido)?.tipo ?? 'FR1' : 'FR1', silo: preferido ?? s.lista.find((x) => x.id !== s.aberto)?.id ?? 's2', kg: '' }], jeitos: {}, baldes: {}, antes: {}, depois: {} };
  const redesenhar = () => desenharChegada(container, app);
  const total = el('p', { class: 'total' });
  const destinos = el('div');
  const jeitos = el('div');
  let contas = []; // refazem os resultados das medições enquanto ele digita
  const erro = el('p', { class: 'erro', role: 'alert' });

  const itensValidos = () => entrega.itens.map((i) => ({ siloId: i.silo, tipo: i.tipo, kg: lerValor(i.kg) })).filter((i) => i.kg > 0);
  const atualizarTotal = () => {
    contas.forEach((f) => f());
    total.replaceChildren(el('span', {}, 'Total da nota'), el('span', {}, `${formatar(itensValidos().reduce((t, i) => t + i.kg, 0), 0)} kg`));
  };

  const kgNo = (x) => itensValidos().filter((i) => i.siloId === x.id).reduce((t, i) => t + i.kg, 0);
  const tipoNo = (x) => entrega.itens.find((i) => i.silo === x.id)?.tipo ?? x.tipo;
  const umTipoSo = (x) => new Set(entrega.itens.filter((i) => i.silo === x.id).map((i) => i.tipo)).size === 1;

  // ----- Antes da carga: a conta do app, vazio, os kg que ele sabe ou o nível no desenho
  const antesDe = (x) => (entrega.antes[x.id] ??= { como: x.real && x.m3 < 0.05 ? 'vazio' : 'app', kg: '', nivel: null, mexeu: false });
  const kgAntes = (x) => {
    const a = antesDe(x);
    return a.como === 'vazio' ? 0 : a.como === 'kg' ? lerValor(a.kg) || 0
      : a.como === 'desenho' && a.mexeu ? volume(medidas(x), a.nivel.h1, a.nivel.h2) * s.densidade[x.tipo] : R.kgDo(s, x);
  };
  /** Nível que a conta dá depois da carga, de onde começa o desenho. */
  const calculado = (x) => alturaPara(medidas(x), Math.min(capacidade(medidas(x)), (kgAntes(x) + kgNo(x)) / s.densidade[tipoNo(x)]));

  function parteAntes(x) {
    const a = antesDe(x);
    if (a.como === 'desenho' && !a.mexeu) { const h = alturaPara(medidas(x), x.m3); a.nivel = { h1: h, h2: h }; }
    const conta = x.quando ? `Pela conta do app, tinha ${formatar(R.kgDo(s, x), 0)} kg${x.real ? '' : ' (estimado)'}.` : 'Este silo ainda não teve leitura: o app conta como vazio.';
    return el('section', { class: 'card antes-da-carga' },
      el('h2', {}, nomeSilo(x)),
      escolha('Antes da carga, tinha ração?', a, 'como', [['app', 'Conta do app'], ['vazio', 'Estava vazio'], ['kg', 'Sei os kg'], ['desenho', 'Marcar no desenho']], `antes-${x.id}`),
      a.como === 'app' ? el('p', { class: 'dica' }, conta) : null,
      a.como === 'kg' ? campo('Quantos kg tinha antes da carga', el('input', { type: 'text', id: `a-kg-${x.id}`, inputmode: 'numeric', autocomplete: 'off', placeholder: 'Ex.: 2.500', value: a.kg, oninput: (e) => { a.kg = formatarEnquantoDigita(e.target, 0, e); contas.forEach((f) => f()); } }), { dica: conta }) : null,
      a.como === 'desenho' ? el('p', { class: 'dica' }, `Arraste a bolinha azul até onde a ração estava. ${conta}`) : null,
      a.como === 'desenho' ? editorNivel(x, a.nivel, () => { a.mexeu = true; contas.forEach((f) => f()); }, { vazio: false, estimado: !a.mexeu }) : null);
  }

  // ----- Medir a densidade: balde, nível, os dois ou nenhum
  const baldeDe = (tipo) => (entrega.baldes[tipo] ??= { litros: '10', vazio: '', pesos: ['', '', ''] });
  const contaBalde = (tipo) => { const b = baldeDe(tipo); return R.mediaDosBaldes(lerValor(b.litros), b.pesos.map(lerValor), lerValor(b.vazio || '0')); };
  const depoisDe = (x) => (entrega.depois[x.id] ??= { como: 'desenho', nivel: null, mexeu: false, cm: '' });
  /** O nível de depois, marcado no desenho ou medido da tampa: { m3, h1, h2, problema }. */
  const contaNivel = (x) => {
    const c = depoisDe(x);
    if (c.como === 'desenho') return c.mexeu ? { ...c.nivel, m3: volume(medidas(x), c.nivel.h1, c.nivel.h2), problema: '' } : { m3: NaN, problema: 'arraste a bolinha azul do desenho até o nível de depois da carga.' };
    const n = R.nivelPelaTampa(x, lerValor(c.cm) / 100);
    return { m3: n.m3, h1: n.h, h2: n.h, problema: n.problema };
  };
  const valeNaHora = (x) => antesDe(x).como === 'vazio' && umTipoSo(x);
  const idsDaCarga = () => [...new Set(entrega.itens.map((i) => i.silo))];
  const tiposDaCarga = () => [...new Set(entrega.itens.map((i) => i.tipo))];
  /** O que vai para `chegouRacao`, só com o que já está completo. */
  function medicoes(itens) {
    const niveis = {}, baldes = {}, sobras = {};
    for (const id of new Set(itens.map((i) => i.siloId))) {
      const x = R.acharSilo(s, id), a = antesDe(x);
      if (a.como === 'vazio') sobras[id] = 0;
      if (a.como === 'kg' && lerValor(a.kg) >= 0) sobras[id] = lerValor(a.kg);
      if (a.como === 'desenho' && a.mexeu) (niveis[id] ??= {}).antes = { ...a.nivel };
      if (!entrega.jeitos.nivel) continue;
      const n = contaNivel(x);
      if (!n.problema) Object.assign(niveis[id] ??= {}, { depois: { h1: n.h1, h2: n.h2 }, tampa: depoisDe(x).como === 'tampa' });
    }
    if (entrega.jeitos.balde) for (const t of new Set(itens.map((i) => i.tipo))) {
      const m = contaBalde(t);
      if (m.baldes) baldes[t] = { litros: lerValor(baldeDe(t).litros), densidade: m.densidade, baldes: m.baldes };
    }
    return { itens, niveis, baldes, sobras };
  }
  /** Falta alguma coisa no que ele escolheu? */
  function faltaNasMedicoes(itens) {
    for (const id of new Set(itens.map((i) => i.siloId))) {
      const x = R.acharSilo(s, id), a = antesDe(x), cabe = R.cabeKg(s, x);
      if (a.como === 'kg' && !(lerValor(a.kg) >= 0)) return `${x.nome}: digite quantos kg tinha antes da carga.`;
      if (a.como === 'kg' && lerValor(a.kg) > cabe * 1.05) return `${x.nome}: ${a.kg} kg antes da carga não cabem nele (uns ${formatar(cabe, 0)} kg). Confira.`;
      if (a.como === 'desenho' && !a.mexeu) return `${x.nome}: arraste a bolinha azul até o nível de antes da carga, ou escolha "Conta do app".`;
    }
    if (entrega.jeitos.balde) for (const t of new Set(itens.map((i) => i.tipo))) {
      const m = contaBalde(t);
      if (!m.baldes) return `Balde do ${R.TIPOS[t]}: digite os litros e o peso de pelo menos um balde, ou desmarque o balde.`;
      if (!R.densidadeNormal(m.densidade)) return `Balde do ${R.TIPOS[t]}: deu ${formatar(m.densidade, 0)} kg/m³, fora do normal (550 a 850). Confira os litros e os pesos.`;
    }
    if (entrega.jeitos.nivel) for (const id of new Set(itens.map((i) => i.siloId))) {
      const x = R.acharSilo(s, id), n = contaNivel(x);
      if (n.problema) return `${x.nome}: ${n.problema}`;
      const d = kgNo(x) / n.m3;
      if (valeNaHora(x) && !R.densidadeNormal(d)) return `Nível no ${x.nome}: deu ${formatar(d, 0)} kg/m³, fora do normal (550 a 850). Confira o nível, os kg e se ele estava mesmo vazio.`;
    }
    return '';
  }

  const numero = (id, dono, chave, mais = {}) => el('input', { type: 'text', id, inputmode: 'decimal', autocomplete: 'off', value: dono[chave], ...mais, oninput: (e) => { dono[chave] = e.target.value; contas.forEach((f) => f()); } });
  const escolha = (rotulo, dono, chave, opcoes, nome = chave) => el('div', { class: 'campo' }, el('span', { class: 'rotulo' }, rotulo),
    el('div', { class: 'segmentos', role: 'group', 'aria-label': rotulo }, opcoes.map(([k, texto]) => el('button', {
      type: 'button', 'aria-pressed': String(dono[chave] === k), 'data-escolha': `${nome}-${k}`, onclick: () => { dono[chave] = k; redesenharDestinos(); },
    }, texto))));
  const aoVivo = (f) => { const p = el('p', { class: 'resultado-leitura', role: 'status' }); contas.push(() => p.replaceChildren(...f())); return p; };
  const jeito = (k, rotulo, dica) => el('label', { class: 'opcao', for: `e-jeito-${k}` },
    el('input', { type: 'checkbox', id: `e-jeito-${k}`, checked: Boolean(entrega.jeitos[k]), onchange: (e) => { entrega.jeitos[k] = e.target.checked; redesenharDestinos(); } }),
    el('span', {}, el('strong', {}, rotulo), el('span', { class: 'dica' }, dica)));
  const passos = (...lista) => el('ol', { class: 'passos-medir' }, lista.map((t) => el('li', {}, t)));

  function parteBalde(tipo) {
    const b = baldeDe(tipo);
    return el('div', { class: 'medir' },
      el('h3', {}, `Balde: ${R.TIPOS[tipo]}`),
      el('div', { class: 'duas' }, campo('Litros do balde', numero(`b-litros-${tipo}`, b, 'litros')), campo('Balde vazio (kg)', numero(`b-vazio-${tipo}`, b, 'vazio', { placeholder: 'Ex.: 0,5' }))),
      el('div', { class: 'tres-baldes' }, b.pesos.map((_, i) => campo(`${i + 1}º cheio (kg)`, numero(`b-peso-${tipo}-${i}`, b.pesos, i, { placeholder: i < 2 ? 'Ex.: 7,1' : 'se quiser' })))),
      aoVivo(() => {
        const m = contaBalde(tipo);
        if (!m.baldes) return [];
        const aviso = m.espalhou > 5 ? 'Os baldes deram bem diferentes. Confira os pesos.' : m.baldes < 2 ? 'Com 2 ou 3 baldes erra menos.' : `média de ${m.baldes} baldes`;
        return [`${formatar(m.densidade, 0)} kg/m³`, el('small', {}, aviso)];
      }));
  }

  function parteNivel(x) {
    const c = depoisDe(x), desenho = c.como === 'desenho';
    if (!c.mexeu) { const h = calculado(x); c.nivel = { h1: h, h2: h }; }
    return el('div', { class: 'medir' },
      el('h3', {}, `${nomeSilo(x)}, depois da carga`),
      escolha('Como você quer informar o nível?', c, 'como', [['desenho', 'No desenho'], ['tampa', 'Da tampa até o monte']], `depois-${x.id}`),
      ...(desenho ? [
        el('p', { class: 'dica' }, 'A ração faz um monte. Arraste a bolinha azul até onde ela ficaria se estivesse plana, mais ou menos. Por exemplo, no 3º anel.'),
        editorNivel(x, c.nivel, () => { c.mexeu = true; contas.forEach((f) => f()); }, { vazio: false, estimado: !c.mexeu }),
      ] : [
        desenhoDaTampa(),
        campo('Da tampa até o alto do monte (cm)', numero(`k-cm-${x.id}`, c, 'cm', { placeholder: 'Ex.: 250' }), { dica: 'O app já desconta o monte na conta.' }),
        el('p', { class: 'aviso-caixa' }, 'Suba pela escada com proteção e com alguém junto. Nunca entre no silo.'),
      ]),
      aoVivo(() => {
        const n = contaNivel(x), kg = kgNo(x);
        if (desenho ? !c.mexeu : c.cm === '') return [];
        if (n.problema) return [el('small', {}, n.problema.replace(/^./, (l) => l.toUpperCase()))];
        const m3 = el('small', {}, `${formatar(n.m3, 1)} m³ de ração no silo`);
        return valeNaHora(x) && kg > 0 ? [`${formatar(kg / n.m3, 0)} kg/m³`, m3] : [m3];
      }),
      valeNaHora(x) ? null : el('p', { class: 'dica' }, 'Como o silo não estava marcado como vazio, este nível ensina o app aos poucos, sem mudar na hora.'));
  }

  /** Com os dois jeitos: o valor combinado, ou o aviso de que não batem. */
  function parteJuntos() {
    const p = el('div', { role: 'status' });
    contas.push(() => p.replaceChildren(...Object.entries(R.densidadesDaCarga(s, medicoes(itensValidos()))).filter(([, d]) => d.balde && d.nivel).map(([t, d]) => (d.diferenca > R.DIFERENCA_MAX
      ? el('p', { class: 'aviso-caixa' }, `${R.TIPOS[t]}: o balde e o nível deram ${formatar(d.diferenca, 0)}% de diferença. É muito: meça de novo um dos dois.`)
      : el('p', { class: 'total' }, el('span', {}, `${R.TIPOS[t]}, os dois juntos`), el('span', {}, `${d.valor} kg/m³`))))));
    return p;
  }

  function desenharJeitos() {
    const { balde, nivel } = entrega.jeitos;
    jeitos.replaceChildren(el('section', { class: 'card medir-densidade' },
      el('h2', {}, 'Medir a densidade (se quiser)'),
      el('p', { class: 'dica' }, 'Quanto pesa cada m³ desta ração. Escolha um jeito, os dois ou nenhum. Sem medir, o app continua com o valor que já usa.'),
      jeito('balde', 'Pelo balde', 'Pesar 2 ou 3 baldes. Vale na hora.'),
      balde ? el('div', {}, passos('Use um balde com os litros marcados, como 10 L, e pese o balde vazio.', 'Encha de ração solta, sem socar nem bater, e passe uma régua na borda.', 'Pese. Repita com ração de outro ponto da carga.'), tiposDaCarga().map(parteBalde)) : null,
      jeito('nivel', 'Pelo nível no silo, depois da carga', 'Marcar no desenho ou medir da tampa até o monte. Se o silo estava vazio antes, vale na hora.'),
      nivel ? el('div', {}, idsDaCarga().map((id) => parteNivel(R.acharSilo(s, id)))) : null,
      balde && nivel ? parteJuntos() : null));
  }

  function redesenharDestinos() {
    contas = [];
    destinos.replaceChildren(...idsDaCarga().map((id) => parteAntes(R.acharSilo(s, id))));
    desenharJeitos();
    contas.forEach((f) => f());
  }

  const linhas = entrega.itens.map((item, i) => el('div', { class: 'item-carga' },
    el('div', { class: 'grade' },
      campo('Ração', el('select', { id: `e-tipo-${i}`, onchange: (e) => { item.tipo = e.target.value; redesenharDestinos(); } },
        Object.entries(R.TIPOS).map(([v, r]) => el('option', { value: v, selected: v === item.tipo }, r)))),
      campo('Silo', el('select', { id: `e-silo-${i}`, onchange: (e) => { item.silo = e.target.value; redesenharDestinos(); } },
        s.lista.map((x) => el('option', { value: x.id, selected: x.id === item.silo }, nomeSilo(x)))))),
    campo('kg', el('input', {
      type: 'text', id: `e-kg-${i}`, inputmode: 'numeric', autocomplete: 'off', placeholder: 'Ex.: 14.000', value: item.kg,
      oninput: (e) => { item.kg = formatarEnquantoDigita(e.target, 0, e); atualizarTotal(); },
    })),
    entrega.itens.length > 1 ? el('button', { type: 'button', class: 'pequeno perigo', onclick: () => { entrega.itens.splice(i, 1); redesenhar(); } }, 'Tirar') : null));

  function salvar() {
    if (!entrega) return; // segundo toque no botão
    const itens = itensValidos();
    if (itens.length !== entrega.itens.length) { erro.textContent = 'Digite os kg de cada linha.'; return; }
    if (!entrega.data || entrega.data > hojeISO()) { erro.textContent = 'Escolha a data da entrega (não pode ser no futuro).'; return; }
    const estranhos = itens.filter((i) => i.kg < 500 || i.kg > 40000);
    if (estranhos.length && !confirmar(`${estranhos.map((i) => `${formatar(i.kg, 0)} kg`).join(' e ')}: confira. O número é em kg, não em toneladas.\n\nSalvar assim mesmo?`)) return;
    const falta = faltaNasMedicoes(itens);
    if (falta) { erro.textContent = falta; return; }
    const carga = medicoes(itens);
    for (const [t, d] of Object.entries(R.densidadesDaCarga(s, carga))) {
      const pergunta = d.diferenca > R.DIFERENCA_MAX ? `${R.TIPOS[t]}: o balde e o nível deram ${formatar(d.diferenca, 0)}% de diferença. O melhor é medir de novo.\n\nSalvar com o meio-termo, ${d.valor} kg/m³?`
        : Math.abs(d.valor / s.densidade[t] - 1) > 0.1 ? `${R.TIPOS[t]}: deu ${d.valor} kg/m³, e o app usava ${s.densidade[t]}. É bem diferente: confira a medida.\n\nUsar ${d.valor} assim mesmo?` : '';
      if (pergunta && !confirmar(pergunta)) return;
    }
    const agora = new Date();
    const registro = { id: novoId(), data: entrega.data, kg: itens.reduce((t, i) => t + i.kg, 0), itens: itens.map((i) => ({ silo: i.siloId, tipo: i.tipo, kg: i.kg })) };
    let excesso = [];
    let doProximo = false;
    app.alterar((e) => {
      const r = R.chegouRacao(R.silosDe(e), carga, contexto(e), agora);
      excesso = r.excesso;
      const novo = registrarEntrega({ ...e, silos: { ...r.silos, ultimaEntrega: registro.id } }, registro);
      doProximo = Boolean(novo.aberto && ehDoProximo(novo.aberto, registro));
      return novo;
    }, false);
    app.avisar(doProximo ? 'Ração registrada para o próximo lote.' : 'Ração registrada.');
    if (excesso.length) window.alert(`Pela conta, a ração não caberia no ${excesso.join(' e no ')}. Leia os silos para acertar.`);
    concluir(app);
  }

  // Mexeu em alguma coisa: a mensagem de erro antiga sai da tela.
  for (const parte of [destinos, jeitos]) for (const ev of ['input', 'click', 'pointerdown']) parte.addEventListener(ev, () => { erro.textContent = ''; });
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
    destinos, jeitos, erro,
    el('button', { type: 'button', class: 'primario largo', onclick: salvar }, 'Salvar entrega'));
}

// ---------- Um silo ----------
function desenharUm(container, app) {
  const agora = new Date();
  const p = previsao(app.estado, agora);
  const s = p.silos;
  const x = R.acharSilo(s, ficha?.id) ?? R.acharSilo(s, s.aberto) ?? s.lista[0];
  if (ficha?.id !== x.id || !ficha.mexeu) { const [h1, h2] = alturas(x); ficha = { id: x.id, nivel: { h1, h2 }, mexeu: false, secou: ficha?.secou }; }
  const { nivel } = ficha;
  const comLote = Boolean(app.estado.aberto) && !p.parado;
  const estaAberto = !p.parado && s.aberto === x.id;
  const redesenhar = () => desenharUm(container, app);

  const kg = el('strong', {});
  const detalhe = el('span', {});
  const mostrar = (m3) => {
    const agoraKg = m3 * s.densidade[x.tipo], cabe = R.cabeKg(s, x);
    kg.textContent = `${formatar(agoraKg, 0)} kg`;
    detalhe.textContent = `${R.TIPOS[x.tipo]}, ${formatar(Math.min(100, (agoraKg / cabe) * 100), 0)}% cheio, cabe ${toneladas(cabe)}`;
  };
  const m3Atual = () => (ficha.mexeu ? volume(medidas(x), nivel.h1, nivel.h2) : x.m3);
  const salvar = el('button', {
    type: 'button', class: 'primario largo',
    onclick: () => {
      const { h1, h2 } = nivel;
      ficha.mexeu = false;
      gravar(app, (g, ctx) => R.registrarLeitura(g, x.id, h1, h2, ctx, new Date()));
      app.avisar('Leitura salva.');
    },
  }, 'Salvar leitura');
  const certo = el('button', { type: 'button', class: 'largo', onclick: () => marcar() }, 'Está certo assim');
  const ver = el('button', { type: 'button', class: 'largo', onclick: () => { palco.scrollIntoView({ block: 'start' }); baixar(); } }, 'Ver baixar nas próximas 48 h');
  const temDescida = estaAberto && comLote && x.quando && x.m3 > 0;
  const atualizar = () => { mostrar(m3Atual()); salvar.hidden = !ficha.mexeu; certo.hidden = ficha.mexeu; ver.hidden = ficha.mexeu || !temDescida; };
  function marcar() { ficha.mexeu = true; atualizar(); }

  const palco = el('div', {}, editorNivel(x, nivel, marcar, { estimado: !x.real }));

  /** Animação da previsão: 48 h em 4 segundos. Só mostra; não grava nada. */
  function baixar() {
    const pontos = R.descida(s, contexto(app.estado), agora);
    if (!pontos.length) return;
    const quadro = el('div', { class: 'palco-parado' });
    const quando = el('strong', {}), estado = el('span', {});
    const m = medidas(x), escala = escalaDe([x]);
    const pintar = (i) => {
      const q = pontos[i], h = alturaPara(m, q.m3);
      quadro.replaceChildren(miniSilo(x, h, h, true, escala));
      quando.textContent = `${q.quando.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })}, ${String(q.quando.getHours()).padStart(2, '0')}:${String(q.quando.getMinutes()).padStart(2, '0')}`;
      estado.textContent = q.m3 <= 0.01 ? 'seco' : q.parado ? 'escuro, parado' : 'comendo';
      mostrar(q.m3);
    };
    const fim = pontos.length - 1;
    palco.replaceChildren(quadro, el('p', { class: 'relogio-silo', role: 'status' }, quando, estado),
      el('p', { class: 'dica' }, 'Previsão pelo consumo do lote. Não muda nada no app.'),
      el('button', { type: 'button', class: 'largo', onclick: redesenhar }, 'Voltar para agora'));
    ver.hidden = true; certo.hidden = true; tipos.inert = true;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { pintar(fim); return; }
    let t0 = null;
    const passo = (t) => {
      if (!quadro.isConnected) return;
      t0 ??= t;
      const i = Math.min(fim, Math.floor(((t - t0) / 4000) * fim));
      pintar(i);
      if (i < fim) requestAnimationFrame(passo);
    };
    pintar(0);
    requestAnimationFrame(passo);
  }

  const tipos = el('div', { class: 'segmentos quatro', role: 'group', 'aria-label': `Ração no ${x.nome}` }, Object.entries(R.TIPOS).map(([v, r]) => el('button', {
    type: 'button', 'aria-pressed': String(v === x.tipo), onclick: () => gravar(app, (g) => R.mudarTipo(g, x.id, v, new Date())),
  }, v === 'PRE' ? 'Pré' : r)));

  const secou = () => {
    if (!confirmar(`Marcar o ${x.nome} como vazio agora?`)) return;
    ficha = { id: x.id, mexeu: false, secou: comLote && estaAberto ? x.id : null };
    gravar(app, (g, ctx) => R.secouSilo(g, x.id, ctx, new Date()));
    app.avisar(`${x.nome} marcado como vazio.`);
  };
  const proximo = ficha.secou && comLote && !s.aberto ? el('section', { class: 'card faltando', role: 'status' },
    el('p', {}, el('strong', {}, 'De qual silo estão comendo agora?')),
    el('div', { class: 'botoes' }, s.lista.filter((y) => y.id !== ficha.secou).map((y) => el('button', {
      type: 'button', class: 'primario',
      onclick: () => { ficha = { id: y.id }; gravar(app, (g, ctx) => R.abrirSilo(g, y.id, ctx, new Date())); app.avisar(`${y.nome} aberto.`); },
    }, y.quando ? `${y.nome}, ${toneladas(R.kgDo(s, y))}` : y.nome)))) : null;

  atualizar();
  container.replaceChildren(...[topo(app, x.nome),
    el('div', { class: 'segmentos tres', role: 'group', 'aria-label': 'Qual silo' }, s.lista.map((y) => el('button', {
      type: 'button', 'aria-pressed': String(y.id === x.id),
      onclick: () => {
        if (y.id === x.id || (ficha.mexeu && !confirmar(`Sair sem salvar o nível do ${x.nome}?`))) return;
        ficha = { id: y.id };
        redesenhar();
      },
    }, y.nome))),
    proximo,
    el('section', { class: 'card um-silo' },
      el('p', { class: 'total-silos' }, kg, detalhe, el('small', {}, `${x.modelo} pés, ${nAneis(x)}${!x.quando ? '. Ainda sem leitura' : x.real ? '' : '. Nível estimado'}`)),
      palco, certo, salvar, ver),
    el('section', { class: 'card' }, el('h2', {}, 'Ração que está nele'), tipos,
      comLote ? el('label', { class: 'opcao chave', for: 'u-aberto' },
        el('input', {
          type: 'checkbox', id: 'u-aberto', role: 'switch', checked: estaAberto,
          onchange: (e) => gravar(app, (g, ctx) => (e.target.checked ? R.abrirSilo(g, x.id, ctx, new Date()) : R.largarSilo(g, ctx, new Date()))),
        }), el('span', {}, el('strong', {}, 'Este é o aberto'), el('span', { class: 'dica' }, 'É dele que as aves estão comendo'))) : null),
    estaAberto ? linhaPrevisao(p, agora) : null,
    estaAberto && x.quando ? avisoDaLuz(app, agora) : null,
    el('div', { class: 'botoes acoes-silo' },
      el('button', { type: 'button', onclick: () => app.irPara('silos', { tela: 'chegou', silo: x.id }) }, 'Chegou ração'),
      el('button', { type: 'button', onclick: secou }, 'Secou')),
    el('button', { type: 'button', class: 'largo', onclick: () => app.irPara('silos', { tela: 'editar', silo: x.id }) }, 'Editar este silo'),
  ].filter(Boolean));
}

// ---------- Editar silos ----------
function desenharEditar(container, app, destacar) {
  const s = previsao(app.estado).silos;
  const escala = escalaDe(s.lista);
  const cartao = (x, i) => {
    const [h1, h2] = alturas(x);
    const mover = (passo, texto, seta, foco) => el('button', {
      type: 'button', class: 'pequeno', 'aria-label': `${texto} o ${x.nome}`, 'data-foco': foco, disabled: i + passo < 0 || i + passo >= s.lista.length,
      onclick: () => { gravar(app, (g) => R.moverSilo(g, x.id, passo, new Date())); (document.querySelector(`[data-foco="${foco}"]:not(:disabled)`) ?? document.getElementById(`s-nome-${x.id}`))?.focus(); },
    }, seta);
    const nome = el('input', {
      type: 'text', id: `s-nome-${x.id}`, maxlength: R.NOME_SILO_MAX, autocomplete: 'off', value: R.nomeProprio(x), placeholder: `Silo ${i + 1}`,
      onchange: (e) => gravar(app, (g) => R.renomearSilo(g, x.id, e.target.value, new Date())),
    });
    const fab = el('input', {
      type: 'text', id: `s-fab-${x.id}`, inputmode: 'decimal', autocomplete: 'off', value: x.fabT ? formatar(x.fabT, 1) : '', placeholder: 'Ex.: 18',
      onchange: (e) => {
        const v = e.target.value.trim() ? lerValor(e.target.value) : 0;
        if (!(v >= 0 && v <= 60)) { app.avisar('Digite as toneladas, por exemplo 18.'); e.target.value = x.fabT ? formatar(x.fabT, 1) : ''; return; }
        gravar(app, (g) => R.mudarFabricante(g, x.id, v, new Date()));
      },
    });
    const m = medidas(x);
    const aneis = (passo) => el('button', {
      type: 'button', 'aria-label': `${passo > 0 ? 'Mais' : 'Menos'} um anel no ${x.nome}`, 'data-foco': `an${passo}-${x.id}`, disabled: m.aneis + passo < 1 || m.aneis + passo > ANEIS_MAX,
      onclick: () => { gravar(app, (g, ctx) => R.mudarMedidas(g, x.id, { aneis: m.aneis + passo }, ctx, new Date())); document.querySelector(`[data-foco="an${passo}-${x.id}"]`)?.focus(); },
    }, passo > 0 ? '+' : '−');
    return el('section', { class: 'card editar-silo', 'data-silo': x.id },
      el('div', { class: 'cabeca-silo' }, el('i', { class: 'cracha', 'aria-hidden': 'true' }, String(i + 1)), el('h2', {}, x.nome), mover(-1, 'Subir', '▲', `sobe-${x.id}`), mover(1, 'Descer', '▼', `desce-${x.id}`)),
      el('div', { class: 'silo-lado' }, miniSilo(x, h1, h2, !x.real, escala),
        el('div', {},
          campo('Nome', nome, { opcional: true }),
          el('div', { class: 'campo' }, el('span', { class: 'rotulo' }, 'Tamanho'), el('div', { class: 'segmentos', role: 'group', 'aria-label': `Tamanho do ${x.nome}` }, [4, 6].map((pes) => el('button', {
            type: 'button', 'aria-pressed': String(x.modelo === pes),
            onclick: () => { if (x.modelo !== pes) gravar(app, (g, ctx) => R.mudarMedidas(g, x.id, { modelo: pes, aneis: undefined }, ctx, new Date())); },
          }, `${pes} pés`)))),
          el('div', { class: 'campo' }, el('span', { class: 'rotulo' }, 'Anéis'), el('div', { class: 'passos-aneis' }, aneis(-1), el('output', {}, String(m.aneis)), aneis(1))))),
      el('p', { class: 'dica' }, `Pela medida cabe ${formatar(capacidade(m), 1)} m³, uns ${toneladas(capacidade(m) * s.densidade[x.tipo])} de ${R.TIPOS[x.tipo]}.`),
      campo('Capacidade do fabricante (t)', fab, { opcional: true, dica: 'Se preencher, é ela que vale em "cabe" e em "% cheio".' }));
  };
  container.replaceChildren(topo(app, 'Editar silos'),
    el('p', { class: 'dica sub-topo' }, 'O de cima é o Silo 1. Cada mudança já fica salva.'),
    el('div', { class: 'lista-editar' }, s.lista.map(cartao)));
  if (destacar) container.querySelector(`[data-silo="${destacar}"]`)?.scrollIntoView({ block: 'start' });
}

// ---------- Calcular densidade ----------
const comecarMedida = (s, siloId) => {
  // Parte da última carga registrada: já se sabe os kg e, se foi marcado, o nível de antes.
  const comCarga = s.lista.filter((x) => x.carga).sort((a, b) => (b.carga.quando > a.carga.quando ? 1 : -1))[0];
  const x = R.acharSilo(s, siloId) ?? comCarga ?? s.lista[0];
  const c = x.carga;
  const [h1, h2] = alturas(x);
  return {
    jeito: medida?.jeito ?? 'balde', balde: medida?.balde ?? { tipo: x.tipo, litros: '20', peso: '', recipiente: '' },
    silo: x.id, tipo: c?.tipo ?? x.tipo, kg: c ? formatar(c.kg, 0) : '', depois: { h1, h2 }, mexeu: x.real,
    antes: c?.vazio ? 'vazio' : c?.antes ? 'nivel' : '', nivelAntes: c?.antes ?? { h1: 0, h2: 0 },
  };
};

function desenharDensidade(container, app) {
  const s = previsao(app.estado).silos;
  medida ??= comecarMedida(s);
  const redesenhar = () => { const y = window.scrollY; desenharDensidade(container, app); window.scrollTo(0, y); };
  const partes = medida.jeito === 'balde' ? peloBalde(app, s) : peloNivel(app, s, redesenhar);
  container.replaceChildren(...[topo(app, 'Calcular densidade'),
    cartaoDensidade(app, s),
    el('div', { class: 'segmentos na-pagina', role: 'group', 'aria-label': 'Jeito de medir' }, [['balde', 'Pelo balde'], ['nivel', 'Pelo nível do silo']].map(([k, nome]) => el('button', {
      type: 'button', 'aria-pressed': String(medida.jeito === k), onclick: () => { medida.jeito = k; redesenhar(); },
    }, nome))),
    partes, emUso(app, s)].filter(Boolean));
}

/** Medição muito fora do esperado: melhor refazer. Devolve false se ele preferiu não guardar. */
function aceitar(s, tipo, d, jeito) {
  const fora = R.foraDoEsperado(s, tipo, d, jeito);
  return fora <= 10 || confirmar(`Deu ${formatar(d, 0)} kg/m³, ${formatar(fora, 0)}% diferente do esperado para o ${R.TIPOS[tipo]}. O melhor é medir de novo.\n\nGuardar assim mesmo?`);
}
const opcoesTipo = (atual) => Object.entries(R.TIPOS).map(([v, r]) => el('option', { value: v, selected: v === atual }, r));

function peloBalde(app, s) {
  const b = medida.balde;
  const resultado = el('p', { class: 'resultado-leitura', role: 'status' });
  const numero = (id, chave) => el('input', { type: 'text', id, inputmode: 'decimal', autocomplete: 'off', value: b[chave], oninput: (e) => { b[chave] = e.target.value; calcular(); } });
  const tipo = el('select', { id: 'd-tipo', onchange: (e) => { b.tipo = e.target.value; } }, opcoesTipo(b.tipo));
  const valor = () => R.densidadeBalde(lerValor(b.litros), lerValor(b.peso), lerValor(b.recipiente || '0'));
  const calcular = () => { const d = valor(); resultado.textContent = Number.isFinite(d) ? `${formatar(d, 0)} kg/m³` : ''; };
  calcular();
  return el('section', { class: 'card' },
    el('p', { class: 'dica' }, 'Encha um balde com a ração solta, sem socar, e pese. Balde maior erra menos. No silo a ração fica um pouco mais apertada: 3 a 5% a mais.'),
    campo('Ração', tipo), campo('Litros do balde', numero('d-litros', 'litros')), campo('Peso do balde cheio (kg)', numero('d-peso', 'peso')), campo('Peso do balde vazio (kg)', numero('d-recipiente', 'recipiente')),
    resultado,
    el('button', {
      type: 'button', class: 'primario largo',
      onclick: () => {
        const d = valor();
        if (!(d >= 400 && d <= 900)) { app.avisar('Confira os litros e os pesos.'); return; }
        if (!aceitar(s, b.tipo, d, 'balde')) return;
        const agora = new Date();
        const medicao = { tipo: b.tipo, litros: lerValor(b.litros), densidade: d, data: hojeISO(), quando: agora.toISOString() };
        b.peso = '';
        gravar(app, (g) => R.guardarBalde(g, medicao, agora));
        app.avisar('Medição guardada.');
      },
    }, 'Guardar medição'));
}

function peloNivel(app, s, redesenhar) {
  const x = R.acharSilo(s, medida.silo);
  const resultado = el('p', { class: 'resultado-leitura', role: 'status' });
  const erro = el('p', { class: 'erro', role: 'alert' });
  const antes = () => (medida.antes === 'nivel' ? medida.nivelAntes : null);
  const conta = () => R.contaPeloNivel(x, { kg: lerValor(medida.kg), antes: antes(), depois: medida.depois });
  const soConta = el('p', { class: 'dica' }, 'O nível do desenho é só a conta do app. Arraste a bolinha azul para o nível de verdade.');
  const calcular = () => {
    const c = conta();
    soConta.hidden = medida.mexeu;
    erro.textContent = '';
    resultado.replaceChildren(...(medida.antes && medida.mexeu && Number.isFinite(c.densidade)
      ? [`${formatar(c.densidade, 0)} kg/m³`, el('small', {}, `${formatar(c.m3, 1)} m³ de ração nova`)] : []));
  };
  const cm = (lado, rotulo) => campo(rotulo, el('input', {
    type: 'text', id: `d-antes-${lado}`, inputmode: 'numeric', autocomplete: 'off', value: String(Math.round(medida.nivelAntes[lado] * 100)),
    onchange: (e) => { const v = lerValor(e.target.value); medida.nivelAntes = { ...medida.nivelAntes, [lado]: Number.isFinite(v) && v > 0 ? v / 100 : 0 }; redesenhar(); },
  }));
  calcular();
  const jaMedida = R.cargaJaMedida(s, x.id, lerValor(medida.kg), Date.now());
  return el('section', { class: 'card' },
    el('p', { class: 'aviso-caixa' }, 'Só dá certo se o silo estava vazio ou se você marcou o nível de antes. Marque o nível logo depois da carga, antes de as aves comerem.'),
    campo('Silo', el('select', { id: 'd-silo', onchange: (e) => { medida = comecarMedida(s, e.target.value); redesenhar(); } }, s.lista.map((y) => el('option', { value: y.id, selected: y.id === x.id }, nomeSilo(y))))),
    el('div', { class: 'grade' },
      campo('Ração que chegou', el('select', { id: 'd-tipo-nivel', onchange: (e) => { medida.tipo = e.target.value; } }, opcoesTipo(medida.tipo))),
      campo('kg da nota', el('input', { type: 'text', id: 'd-kg', inputmode: 'numeric', autocomplete: 'off', placeholder: 'Ex.: 14.000', value: medida.kg, oninput: (e) => { medida.kg = formatarEnquantoDigita(e.target, 0, e); calcular(); } }))),
    el('div', { class: 'campo' }, el('span', { class: 'rotulo' }, 'Antes da carga'),
      el('div', { class: 'segmentos', role: 'group', 'aria-label': 'Como o silo estava antes da carga' }, [['vazio', 'Estava vazio'], ['nivel', 'Marquei o nível']].map(([k, nome]) => el('button', {
        type: 'button', 'aria-pressed': String(medida.antes === k), onclick: () => { medida.antes = k; redesenhar(); },
      }, nome)))),
    medida.antes === 'nivel' ? el('div', { class: 'duas' }, cm('h1', 'Esquerda (cm)'), cm('h2', 'Direita (cm)')) : null,
    el('p', { class: 'rotulo' }, `Agora arraste a bolinha azul até onde a ração está${medida.antes === 'nivel' ? '. A linha tracejada é o nível de antes, medido do fundo' : ''}`),
    editorNivel(x, medida.depois, () => { medida.mexeu = true; calcular(); }, { antes: antes(), vazio: false, estimado: !medida.mexeu }),
    soConta,
    resultado,
    jaMedida ? el('p', { class: 'dica' }, 'Esta carga já foi medida. Guardar de novo contaria duas vezes.') : null,
    erro,
    el('button', {
      type: 'button', class: 'primario largo', disabled: jaMedida,
      onclick: () => {
        const c = conta();
        erro.textContent = !medida.antes ? 'Diga como o silo estava antes da carga.' : !medida.mexeu ? 'Arraste até o nível de verdade.' : c.problema;
        if (erro.textContent || !aceitar(s, medida.tipo, c.densidade, 'nivel')) return;
        const dados = { siloId: x.id, tipo: medida.tipo, kg: lerValor(medida.kg), antes: antes(), depois: { ...medida.depois } };
        gravar(app, (g) => R.medirPeloNivel(g, dados, new Date()));
        app.avisar('Medição guardada.');
      },
    }, 'Guardar medição'));
}

/** Densidade em uso e as medições de cada ração. */
function emUso(app, s) {
  const linha = (texto, apagar) => el('li', {}, el('span', {}, texto), el('button', { type: 'button', class: 'pequeno perigo', onclick: () => gravar(app, (g) => apagar(g)) }, 'Apagar'));
  return el('section', { class: 'card' }, el('h2', {}, 'O app está usando'), Object.entries(R.TIPOS).map(([t, rotulo]) => {
    const baldes = s.balde.filter((b) => b.tipo === t), niveis = R.medicoesDe(s, t);
    const n = baldes.length + niveis.length;
    const media = Math.round(R.densidadeMedida(s, t));
    return el('details', { class: 'densidade' },
      el('summary', {}, el('span', {}, rotulo, el('small', {}, n ? `${n} ${n === 1 ? 'medição' : 'medições'}` : 'nenhuma medição')), el('b', {}, `${s.densidade[t]} kg/m³`)),
      n ? el('ul', { class: 'fila' },
        niveis.map((m) => linha(`${dataBR(m.data)}, ${m.tampa ? 'da tampa até o monte' : 'pelo nível'}: ${formatar(m.densidade, 0)} (${formatar(m.kg, 0)} kg)`, (g) => R.apagarMedicao(g, m.quando, new Date()))),
        baldes.map((b) => linha(`${dataBR(b.data)}, ${b.baldes > 1 ? `${b.baldes} baldes` : 'balde'} de ${formatar(b.litros, 0)} L: ${formatar(b.densidade, 0)}`, (g) => R.apagarBalde(g, b.quando, new Date()))))
        : el('p', { class: 'dica' }, 'Sem medição, o app usa 700 e vai ajustando sozinho depois de 3 cargas com o nível marcado. Para valer na hora, meça pelo balde ou pelo nível em "Chegou ração".'),
      n && media !== s.densidade[t] ? el('button', { type: 'button', class: 'largo', onclick: () => gravar(app, (g) => R.usarDensidade(g, t, media, new Date())) }, `Passar a usar ${media} kg/m³`) : null);
  }));
}
