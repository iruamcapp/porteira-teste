// Ração nos silos (ficam fora do lote: a sobra passa de um lote para o outro).
// Cada silo guarda um volume e a hora dele; o silo aberto desce pela conta de consumo desde essa hora.
// Todas as funções devolvem um objeto novo, sem alterar o recebido.
import { MODELOS, medidas, volume, volumeMonte, capacidade, alturaMaxima, alturaPara } from './silo.js';
import { consumoDoDia, curva } from './tabelas.js';
import { linhaDoDia, trechosDeLuz, emMinutos } from './luz.js';

export const TIPOS = { PRE: 'Pré-inicial', FR1: 'FR1', FR2: 'FR2', FR3: 'FR3' };
export const DENSIDADE_BASE = 700;

const limitar = (v, min, max) => Math.min(max, Math.max(min, v));
const novoSilo = (id, nome, modelo) => ({ id, nome, modelo, tipo: 'PRE', m3: 0, quando: null, real: false, h1: null, h2: null, ref: null });

export function silosIniciais() {
  return {
    atualizado: null,
    lista: [novoSilo('s1', 'Silo 1', 4), novoSilo('s2', 'Silo 2', 6), novoSilo('s3', 'Silo 3', 6)],
    aberto: null,
    ajuste: 1,
    leituras: 0,
    densidade: Object.fromEntries(Object.keys(TIPOS).map((t) => [t, DENSIDADE_BASE])),
    observacoes: {},
    avisoDensidade: null,
    balde: [],
    desfazer: null,
  };
}

export const silosDe = (estado) => estado.silos ?? silosIniciais();

const ehNumero = (n) => Number.isFinite(n);
export function ehSilosValido(s) {
  return Boolean(s) && typeof s === 'object'
    && Array.isArray(s.lista) && s.lista.length === 3
    && s.lista.every((x) => x && MODELOS[x.modelo] && typeof x.id === 'string' && TIPOS[x.tipo] && ehNumero(x.m3) && x.m3 >= 0)
    && Boolean(s.densidade) && Object.keys(TIPOS).every((t) => s.densidade[t] > 0)
    && ehNumero(s.ajuste) && s.ajuste > 0 && Array.isArray(s.balde)
    && Boolean(s.observacoes) && typeof s.observacoes === 'object';
}

export const acharSilo = (s, id) => s.lista.find((x) => x.id === id);
export const kgDo = (s, silo) => silo.m3 * s.densidade[silo.tipo];
export const totalKg = (s) => s.lista.reduce((t, x) => t + kgDo(s, x), 0);
/** Quanto cabe, em kg: o que o fabricante diz (se ele informou) ou a conta pelas medidas. */
export const cabeKg = (s, x) => (x.fabT > 0 ? x.fabT * 1000 : capacidade(medidas(x)) * s.densidade[x.tipo]);
/** Nomes dos silos que nunca foram lidos: sem eles não dá para saber a sobra. */
export const semLeitura = (s) => s.lista.filter((x) => !x.quando).map((x) => x.nome);
export const todosLidos = (s) => s.lista.every((x) => x.quando);

const trocar = (s, id, mudanca) => ({ ...s, lista: s.lista.map((x) => (x.id === id ? { ...x, ...mudanca } : x)) });
const carimbar = (s, agora) => ({ ...s, atualizado: agora.toISOString() });

// ---------- Consumo do lote ----------
const meiaNoite = (iso) => { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d); };
const dataLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const diasDeCalendario = (de, ate) => Math.round((Date.UTC(ate.getFullYear(), ate.getMonth(), ate.getDate()) - Date.UTC(de.getFullYear(), de.getMonth(), de.getDate())) / 86400000);

/** Aves vivas no fim do dia `data` (AAAA-MM-DD). */
export function vivasEm(aberto, data) {
  const depois = Object.entries(aberto.mortes).reduce((t, [d, n]) => (d <= data ? t + n : t), 0);
  return Math.max(0, aberto.pintos - (aberto.mortesAntes ?? 0) - depois);
}

/** Quanto os lotes já fechados dele comeram em relação à tabela (1 = igual). Ponto de partida do consumo. */
export function fatorDosLotes(lotes = []) {
  const fatores = [...lotes]
    .sort((a, b) => String(b.dataCarregamento).localeCompare(String(a.dataCarregamento)))
    .filter((l) => l.idade >= 30 && l.idade <= 56 && l.racaoKg > 0 && l.pintos > 0 && l.entregues > 0)
    .map((l) => {
      const { cum } = curva(l.extras?.linhagem, l.extras?.sexo);
      return l.racaoKg / (((l.pintos + l.entregues) / 2) * (cum[Math.round(l.idade)] / 1000));
    })
    .filter((f) => f >= 0.8 && f <= 1.2)
    .slice(0, 6);
  return fatores.length ? fatores.reduce((a, b) => a + b, 0) / fatores.length : 1;
}

/** kg que o lote come num dia inteiro (antes do ajuste das leituras). `ctx`: { aberto, fator }. */
export function consumoDiaKg(ctx, dia) {
  const { aberto, fator = 1 } = ctx ?? {};
  if (!aberto) return 0;
  const idade = diasDeCalendario(meiaNoite(aberto.dataAlojamento), dia);
  if (idade < 0) return 0;
  return (vivasEm(aberto, dataLocal(dia)) * consumoDoDia(aberto.linhagem, aberto.sexo, idade) * fator) / 1000;
}

/**
 * Percorre o tempo pelos pedaços com luz (no escuro as aves não comem e o silo não desce): chama
 * `passo(kg, inicio, fim)`; para quando ele devolver true. O consumo do dia inteiro não muda com o
 * programa de luz, só se concentra nas horas claras. Depois do carregamento das aves não há consumo.
 */
function percorrer(ctx, de, ate, passo) {
  const aberto = ctx?.aberto;
  const carga = aberto?.carregadoEm ? new Date(aberto.carregadoEm) : null;
  const limite = carga && carga < ate ? carga : ate;
  let ini = de;
  while (ini < limite) {
    const virada = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + 1);
    const fim = virada < limite ? virada : limite;
    const noDia = consumoDiaKg(ctx, ini);
    const dia = aberto ? diasDeCalendario(meiaNoite(aberto.dataAlojamento), ini) + 1 : 0;
    const trechos = trechosDeLuz(linhaDoDia(aberto?.luz, dia));
    const aceso = trechos.reduce((t, [a, b]) => t + b - a, 0) * 60000;
    const hora = (min) => new Date(ini.getFullYear(), ini.getMonth(), ini.getDate(), 0, min);
    for (const [a, b] of trechos) {
      const s = ini > hora(a) ? ini : hora(a);
      const f = fim < hora(b) ? fim : hora(b);
      if (s < f && passo(noDia * ((f - s) / aceso), s, f)) return;
    }
    ini = fim;
  }
}

export function consumoEntre(ctx, de, ate) {
  let total = 0;
  percorrer(ctx, de, ate, (kg) => { total += kg; return false; });
  return total;
}

/** Programa de luz agora: { semPrograma } (conta dia e noite), { apagada, acende } ou { apagada: false }. Null sem lote comendo. */
export function luzAgora(ctx, agora) {
  const aberto = ctx?.aberto;
  if (!aberto || aberto.carregadoEm) return null;
  const linha = linhaDoDia(aberto.luz, diasDeCalendario(meiaNoite(aberto.dataAlojamento), agora) + 1);
  if (!linha) return { semPrograma: true };
  const min = agora.getHours() * 60 + agora.getMinutes();
  return trechosDeLuz(linha).some(([a, b]) => min >= a && min < b) ? { apagada: false } : { apagada: true, acende: linha.acende };
}

const HORIZONTE = 90 * 86400000;

/** Instante em que `kg` acabam, contando a partir de `de`; null se não há consumo para acabar. */
export function acabaEm(ctx, ajuste, kg, de) {
  let resta = kg, quando = null;
  percorrer(ctx, de, new Date(de.getTime() + HORIZONTE), (modelo, ini, fim) => {
    const come = modelo * ajuste;
    if (come <= 0 || come < resta) { resta -= come; return false; }
    quando = new Date(ini.getTime() + (fim - ini) * (resta / come));
    return true;
  });
  return quando;
}

// ---------- Estimativa e consolidação ----------
/** Passa para o silo aberto o consumo desde a última conta, até `agora`. */
export function consolidar(s, ctx, agora) {
  const silo = acharSilo(s, s.aberto);
  if (!silo?.quando) return s;
  const de = new Date(silo.quando);
  if (!(de < agora)) return s;
  const modelo = consumoEntre(ctx, de, agora);
  if (modelo <= 0) return trocar(s, silo.id, { quando: agora.toISOString() });
  const tinha = kgDo(s, silo);
  const comeu = Math.min(tinha, modelo * s.ajuste);
  return trocar(s, silo.id, {
    m3: Math.max(0, silo.m3 - comeu / s.densidade[silo.tipo]),
    quando: agora.toISOString(),
    real: false, h1: null, h2: null,
    ref: silo.ref ? { ...silo.ref, previsto: silo.ref.previsto + comeu / s.ajuste } : null,
  });
}

/** Situação para mostrar, sem gravar nada. */
export const estimar = consolidar;

/** Marca o silo de onde as aves estão comendo. Se o anterior já secou, o novo conta desde a hora em que secou. */
export function abrirSilo(s, id, ctx, agora) {
  if (s.aberto === id) return s;
  const anterior = acharSilo(s, s.aberto);
  const secou = anterior?.quando ? acabaEm(ctx, s.ajuste, kgDo(s, anterior), new Date(anterior.quando)) : null;
  let novo = consolidar(s, ctx, agora);
  const desde = secou && secou < agora ? secou : agora;
  novo = trocar(novo, id, { quando: acharSilo(novo, id).quando ? desde.toISOString() : null });
  return carimbar({ ...novo, aberto: id, desfazer: null }, agora);
}

/** Desmarca o silo de onde estão comendo (conta o consumo até agora e para). */
export const largarSilo = (s, ctx, agora) => (s.aberto ? carimbar({ ...consolidar(s, ctx, agora), aberto: null, desfazer: null }, agora) : s);

/**
 * Como o silo aberto deve baixar nas próximas `horas`: [{ quando, m3, kg, parado }], um ponto a cada meia hora.
 * `parado`: no escuro (ou seco) não baixa. Só para mostrar; não grava nada.
 */
export function descida(s, ctx, agora, horas = 48) {
  if (!acharSilo(s, s.aberto)?.quando) return [];
  let antes = null;
  return Array.from({ length: horas * 2 + 1 }, (_, i) => {
    const quando = new Date(agora.getTime() + i * 1800000);
    const e = consolidar(s, ctx, quando);
    const x = acharSilo(e, s.aberto);
    const ponto = { quando, m3: x.m3, kg: kgDo(e, x), parado: antes != null && antes - x.m3 < 1e-9 };
    antes = x.m3;
    return ponto;
  });
}

/**
 * O lote acabou em `ate` (carregamento; a hora marcada em "Aves carregadas" vale mais): conta o consumo até lá.
 * Depois disso os silos ficam parados. `soltar` tira a marca de "estão comendo", para a sobra esperar o próximo lote.
 */
export function fecharConsumo(s, ctx, ate, agora, { soltar = true } = {}) {
  const carga = ctx?.aberto?.carregadoEm;
  const fim = carga ? new Date(carga) : ate;
  const novo = consolidar(s, ctx, fim < agora ? fim : agora);
  const silo = acharSilo(novo, novo.aberto);
  const parado = silo?.quando && new Date(silo.quando) < agora ? trocar(novo, silo.id, { quando: agora.toISOString() }) : novo;
  return carimbar({ ...parado, ...(soltar && { aberto: null }), desfazer: null }, agora);
}

/**
 * Aves carregadas marcadas com hora já passada: se a conta já tinha descontado ração depois dela, devolve.
 * Só devolve o que foi de fato descontado: nada antes da última leitura (vale o que ele viu) e nada depois
 * de uma marca anterior (`marcaAntiga`, quando ele muda a hora). `ctx` sem a marca de carregamento.
 */
export function devolverDepoisDaCarga(s, ctx, carga, agora, marcaAntiga = null) {
  const silo = acharSilo(s, s.aberto);
  if (!silo?.quando || silo.real || !(silo.m3 > 0)) return s;
  const contado = new Date(silo.quando);
  const ate = marcaAntiga && marcaAntiga < contado ? marcaAntiga : contado;
  const de = silo.lidoEm && new Date(silo.lidoEm) > carga ? new Date(silo.lidoEm) : carga;
  if (!(de < ate)) return s;
  const kg = consumoEntre(ctx, de, ate) * s.ajuste;
  return carimbar({
    ...trocar(s, silo.id, {
      m3: Math.min(capacidade(medidas(silo)), silo.m3 + kg / s.densidade[silo.tipo]),
      quando: de.toISOString(),
      ref: silo.ref ? { ...silo.ref, previsto: Math.max(0, silo.ref.previsto - kg / s.ajuste) } : null,
    }),
    desfazer: null,
  }, agora);
}

// ---------- Editar os silos ----------
const NOME_PADRAO = /^Silo \d$/;
export const NOME_SILO_MAX = 14;
/** Quem não tem nome próprio é chamado pela posição: o de cima é o Silo 1. */
const numerar = (lista) => lista.map((x, i) => (NOME_PADRAO.test(x.nome) ? { ...x, nome: `Silo ${i + 1}` } : x));
export const nomeProprio = (x) => (NOME_PADRAO.test(x.nome) ? '' : x.nome);

export function renomearSilo(s, id, nome, agora) {
  const limpo = String(nome).trim().slice(0, NOME_SILO_MAX).trim() || 'Silo 0';
  return carimbar({ ...s, lista: numerar(s.lista.map((x) => (x.id === id ? { ...x, nome: limpo } : x))), desfazer: null }, agora);
}

/** `passo` -1 sobe, 1 desce. */
export function moverSilo(s, id, passo, agora) {
  const i = s.lista.findIndex((x) => x.id === id), j = i + passo;
  if (i < 0 || j < 0 || j >= s.lista.length) return s;
  const lista = [...s.lista];
  [lista[i], lista[j]] = [lista[j], lista[i]];
  return carimbar({ ...s, lista: numerar(lista), desfazer: null }, agora);
}

/**
 * `medida`: { modelo } ou { aneis }. Se o nível foi lido de verdade, vale a altura lida (o volume é refeito);
 * se era estimado, a ração continua a mesma, até onde cabe.
 */
export function mudarMedidas(s, id, medida, ctx, agora) {
  const base = consolidar(s, ctx, agora);
  const x = { ...acharSilo(base, id), ...medida };
  const m = medidas(x);
  const m3 = x.real && x.h1 != null ? volume(m, x.h1, x.h2) : Math.min(x.m3, capacidade(m));
  return carimbar({ ...trocar(base, id, { ...medida, m3, ref: null }), desfazer: null }, agora);
}

/** Toneladas que o fabricante diz que cabem; vazio ou zero volta para a conta do app. */
export const mudarFabricante = (s, id, toneladas, agora) => carimbar({ ...trocar(s, id, { fabT: toneladas > 0 ? toneladas : null }), desfazer: null }, agora);

export const mudarTipo = (s, id, tipo, agora) => carimbar({ ...trocar(s, id, { tipo }), desfazer: null }, agora);

// ---------- Leitura ----------
/** Leitura real: altura em cada parede. Corrige o silo e ajusta o ritmo de descida. */
export function registrarLeitura(s, id, h1, h2, ctx, agora) {
  let novo = consolidar(s, ctx, agora);
  const silo = acharSilo(novo, id);
  const m3 = volume(medidas(silo), h1, h2);
  const { ref } = silo;
  // Nível de depois da carga é mais ou menos: só serve para ajustar o ritmo quando o silo seca, porque aí valem os kg da nota.
  if (ref && ref.previsto >= 400 && !(ref.aprox && m3 > 0.05)) {
    const razao = ((ref.m3 - m3) * novo.densidade[silo.tipo]) / ref.previsto;
    if (razao > 0.5 && razao < 1.6) novo = { ...novo, ajuste: limitar(0.6 * novo.ajuste + 0.4 * razao, 0.7, 1.3), leituras: novo.leituras + 1 };
  }
  // Leitura pequena demais para comparar ainda não apaga o ponto de partida anterior.
  const manter = ref && ref.previsto > 0 && ref.previsto < 400;
  novo = trocar(novo, id, { m3, h1, h2, real: true, quando: agora.toISOString(), lidoEm: agora.toISOString(), ref: manter ? ref : { m3, previsto: 0 } });
  return carimbar({ ...novo, desfazer: null }, agora);
}

/** O silo secou agora: vale como uma leitura em zero (ensina o ritmo) e ele deixa de ser o aberto. */
export function secouSilo(s, id, ctx, agora) {
  const novo = registrarLeitura(s, id, 0, 0, ctx, agora);
  return novo.aberto === id ? { ...novo, aberto: null } : novo;
}

// ---------- Chegou ração ----------
const MINIMO_M3 = 3; // carga menor que isso erra demais para ensinar a densidade

/**
 * `itens`: [{ siloId, tipo, kg }]. `niveis`: { [siloId]: { antes?: {h1,h2}, depois?: {h1,h2} } }.
 * `baldes`: { [tipo]: { litros, densidade, baldes } }, a média pesada pelo produtor: vale na hora.
 * `sobras`: { [siloId]: kg } que ele diz que tinha antes da carga (0 = vazio). Sem isso e sem `antes`, vale a conta do app.
 * O nível de depois com o silo vazio antes (kg da nota / volume) também vale na hora; com sobra, aprende aos poucos.
 * Com balde e nível, usa a média dos dois.
 * Devolve { silos, excesso: [nomes dos silos em que a conta não coube] }.
 */
export function chegouRacao(s, { itens, niveis = {}, baldes = {}, sobras = {} }, ctx, agora) {
  const foto = { ...s, desfazer: null };
  const quando = agora.toISOString();
  let novo = consolidar(s, ctx, agora);
  const excesso = [];
  for (const [id, kg] of Object.entries(sobras)) {
    if (kg === 0) novo = trocar(novo, id, { m3: 0, h1: 0, h2: 0, real: true, quando, lidoEm: quando, ref: null });
  }
  const medidasNaHora = densidadesDaCarga(novo, { itens, niveis, baldes, sobras });
  for (const [tipo, d] of Object.entries(medidasNaHora)) {
    const de = novo.densidade[tipo];
    novo = { ...trocarDensidade(novo, tipo, d.valor), observacoes: { ...novo.observacoes, [tipo]: { lado: 0, peso: 0, soma: 0 } } };
    if (d.valor !== de) novo = { ...novo, avisoDensidade: { tipo, de, para: d.valor } };
    if (d.balde) novo = { ...novo, balde: [...novo.balde, { tipo, ...baldes[tipo], data: dataLocal(agora), quando }] };
  }
  for (const id of [...new Set(itens.map((i) => i.siloId))]) {
    const meus = itens.filter((i) => i.siloId === id);
    const kg = meus.reduce((t, i) => t + i.kg, 0);
    const tipo = meus.reduce((a, b) => (b.kg > a.kg ? b : a)).tipo;
    const { antes, depois } = niveis[id] ?? {};
    const naHora = confiavel(id, itens, sobras) && Boolean(medidasNaHora[tipo]?.nivel);
    if (antes) novo = registrarLeitura(novo, id, antes.h1, antes.h2, ctx, agora);
    if (sobras[id] > 0) {
      const x = acharSilo(novo, id);
      novo = trocar(novo, id, { m3: Math.min(capacidade(medidas(x)), sobras[id] / novo.densidade[x.tipo]), real: false, h1: null, h2: null, ref: null });
    }
    const silo = acharSilo(novo, id);
    const m = medidas(silo);
    // A sobra muda de "tipo" junto com o silo, mantendo os kg estimados.
    const antesM3 = antes || silo.real ? silo.m3 : kgDo(novo, silo) / novo.densidade[tipo];
    const somado = antesM3 + kg / novo.densidade[tipo];
    let depoisM3;
    if (depois) {
      depoisM3 = volume(m, depois.h1, depois.h2);
      const entrou = depoisM3 - antesM3;
      if (entrou >= MINIMO_M3) {
        if (!naHora) novo = aprender(novo, tipo, kg / entrou, antes || sobras[id] >= 0 || antesM3 < 0.3 ? 1 : 0.34);
        novo = anotarMedicao(novo, { tipo, kg, siloId: id, densidade: kg / entrou, data: dataLocal(agora), quando, ...(niveis[id].tampa && { tampa: true }) });
      }
    } else {
      depoisM3 = Math.min(somado, capacidade(m));
      if (somado > capacidade(m) * 1.02) excesso.push(silo.nome);
    }
    novo = trocar(novo, id, {
      tipo, m3: depoisM3, quando: agora.toISOString(), real: Boolean(depois),
      h1: depois?.h1 ?? null, h2: depois?.h2 ?? null, ref: depois ? { m3: depoisM3, previsto: 0, ...(naHora && { aprox: true }) } : null,
      ...(depois && { lidoEm: agora.toISOString() }),
      // Para o "calcular densidade pelo nível", feito depois: o que chegou e como o silo estava.
      carga: { kg, tipo, quando, antes: antes ? { h1: antes.h1, h2: antes.h2 } : null, vazio: antesM3 < 0.05, ...(naHora && depois && { certo: true }) },
    });
  }
  return { silos: carimbar({ ...novo, desfazer: foto }, agora), excesso };
}

export const desfazerEntrega = (s, agora) => (s.desfazer ? carimbar({ ...s.desfazer, atualizado: null }, agora) : s);

// ---------- Densidade ----------
/**
 * Troca a densidade. O silo com os kg certos pela nota (estava vazio, ou não teve nível lido depois da carga) continua com os mesmos kg;
 * o que teve o nível lido continua com o mesmo volume.
 */
function trocarDensidade(s, tipo, para) {
  const de = s.densidade[tipo];
  const pelaNota = (x) => x.tipo === tipo && x.carga && (x.carga.certo ? !(x.lidoEm > x.carga.quando) : !(x.lidoEm >= x.carga.quando));
  const muda = (x) => Math.min(capacidade(medidas(x)), (x.m3 * de) / para);
  return {
    ...s, densidade: { ...s.densidade, [tipo]: para },
    lista: s.lista.map((x) => (pelaNota(x) ? { ...x, m3: muda(x), ref: x.ref ? { ...x.ref, m3: (x.ref.m3 * de) / para } : null } : x)),
  };
}

/** Balde e nível juntos: a média dos dois. */
export function combinarDensidade(balde, nivel) {
  const b = balde > 0, n = nivel > 0;
  return {
    valor: Math.round(b && n ? (nivel + balde) / 2 : b ? balde : n ? nivel : NaN),
    diferenca: b && n ? Math.abs(balde / nivel - 1) * 100 : 0, balde: b, nivel: n,
  };
}
export const DIFERENCA_MAX = 10; // % entre o balde e o nível; acima disso convém medir de novo

/** O nível só vale na hora com o silo vazio antes e um tipo só de ração na carga dele. */
const confiavel = (id, itens, sobras) => sobras[id] === 0 && new Set(itens.filter((i) => i.siloId === id).map((i) => i.tipo)).size === 1;
export const densidadeNormal = (d) => d >= SOLTA[0] && d <= SOLTA[1];

/** O que dá para usar já nesta carga: { [tipo]: { valor, diferenca, balde, nivel } }. */
export function densidadesDaCarga(s, { itens, niveis = {}, baldes = {}, sobras = {} }) {
  const saida = {};
  for (const tipo of new Set(itens.map((i) => i.tipo))) {
    let kg = 0, m3 = 0;
    for (const id of new Set(itens.filter((i) => i.tipo === tipo).map((i) => i.siloId))) {
      const depois = niveis[id]?.depois;
      if (!depois || !confiavel(id, itens, sobras)) continue;
      const v = volume(medidas(acharSilo(s, id)), depois.h1, depois.h2);
      const k = itens.filter((i) => i.siloId === id).reduce((t, i) => t + i.kg, 0);
      if (v >= MINIMO_M3 && densidadeNormal(k / v)) { kg += k; m3 += v; }
    }
    const b = baldes[tipo]?.densidade;
    const d = combinarDensidade(densidadeNormal(b) ? b : 0, m3 ? kg / m3 : 0);
    if (d.valor > 0) saida[tipo] = d;
  }
  return saida;
}

/** Média de 2 ou 3 baldes do mesmo tamanho: { densidade, baldes, espalhou (% entre o mais leve e o mais pesado) }. */
export function mediaDosBaldes(litros, pesos, recipienteKg = 0) {
  const lista = pesos.map((p) => densidadeBalde(litros, p, recipienteKg)).filter((d) => d > 0);
  if (!lista.length) return { densidade: NaN, baldes: 0, espalhou: 0 };
  const densidade = lista.reduce((a, b) => a + b, 0) / lista.length;
  return { densidade, baldes: lista.length, espalhou: ((Math.max(...lista) - Math.min(...lista)) / densidade) * 100 };
}

/** `metros`: da tampa de cima até a ponta do monte. Desconta o monte. Devolve { m3, h (nível como se fosse plana), problema }. */
export function nivelPelaTampa(silo, metros) {
  const m = medidas(silo), alto = alturaMaxima(m);
  const problema = !(metros >= 0) ? 'digite quantos cm deu da tampa até o alto do monte.'
    : !(alto > metros) ? `a medida não pode passar da altura do silo, uns ${Math.round(alto * 100)} cm.` : '';
  if (problema) return { m3: NaN, h: NaN, problema };
  const m3 = volumeMonte(m, alto - metros);
  return { m3, h: alturaPara(m, m3), problema: '' };
}

/**
 * Uma carga medida. Só troca a densidade depois de ~3 cargas (peso 3) apontando para o mesmo lado,
 * e anda no máximo 20 kg/m³ por vez.
 */
export function aprender(s, tipo, valor, peso) {
  if (!(valor >= 550 && valor <= 850)) return s;
  const atual = s.densidade[tipo];
  const desvio = (valor - atual) / atual;
  const lado = Math.abs(desvio) < 0.015 ? 0 : Math.sign(desvio);
  let o = s.observacoes[tipo] ?? { lado: 0, peso: 0, soma: 0 };
  if (lado === 0) o = { lado: 0, peso: 0, soma: 0 };
  else if (o.lado === lado || o.peso === 0) o = { lado, peso: o.peso + peso, soma: o.soma + valor * peso };
  else if (peso >= o.peso) o = { lado, peso, soma: valor * peso };
  else o = { ...o, peso: o.peso - peso, soma: (o.soma / o.peso) * (o.peso - peso) };

  if (o.peso < 2.99) return { ...s, observacoes: { ...s.observacoes, [tipo]: o } };
  const passo = limitar((o.soma / o.peso - atual) * 0.5, -20, 20);
  const para = Math.round((atual + passo) / 5) * 5;
  const observacoes = { ...s.observacoes, [tipo]: { lado: 0, peso: 0, soma: 0 } };
  if (para === atual) return { ...s, observacoes };
  return { ...trocarDensidade(s, tipo, para), observacoes, avisoDensidade: { tipo, de: atual, para } };
}

const SOLTA = [550, 850];
function anotarMedicao(s, medicao) {
  return medicao.densidade >= SOLTA[0] && medicao.densidade <= SOLTA[1] ? { ...s, medicoes: [...(s.medicoes ?? []), medicao] } : s;
}
export const medicoesDe = (s, tipo) => (s.medicoes ?? []).filter((m) => m.tipo === tipo);

/** Conta do "pelo nível": { m3 (ração nova), densidade }. `antes` null = o silo estava vazio. */
export function contaPeloNivel(silo, { kg, antes, depois }) {
  const m = medidas(silo);
  const m3 = Math.max(0, volume(m, depois.h1, depois.h2) - (antes ? volume(m, antes.h1, antes.h2) : 0));
  const densidade = m3 > 0 && kg > 0 ? kg / m3 : NaN;
  const problema = !(kg > 0) ? 'Digite os kg da nota.'
    : m3 < MINIMO_M3 ? `A ração nova precisa ocupar pelo menos ${MINIMO_M3} m³ para a conta valer.`
      : !(densidade >= SOLTA[0] && densidade <= SOLTA[1]) ? 'O resultado está fora do normal (550 a 850). Confira o nível de antes, o de depois e os kg.' : '';
  return { m3, densidade, problema };
}

/** Guarda a medição pelo nível e ensina a densidade, com as mesmas travas de "Chegou ração". */
export function medirPeloNivel(s, { siloId, tipo, kg, antes, depois }, agora) {
  const { densidade, problema } = contaPeloNivel(acharSilo(s, siloId), { kg, antes, depois });
  if (problema) return s;
  const novo = aprender(s, tipo, densidade, 1);
  return carimbar({ ...anotarMedicao(novo, { tipo, kg, siloId, densidade, data: dataLocal(agora), quando: agora.toISOString() }), desfazer: null }, agora);
}
export const apagarMedicao = (s, quando, agora) => carimbar({ ...s, medicoes: (s.medicoes ?? []).filter((m) => m.quando !== quando), desfazer: null }, agora);

/** Esta carga já ensinou a densidade (nível marcado em "Chegou ração" ou medição guardada)? */
export const cargaJaMedida = (s, siloId, kg, agora) => (s.medicoes ?? []).some((m) => m.siloId === siloId && Math.abs(m.kg - kg) < 1 && agora - new Date(m.quando) < 5 * 86400000);

const mediaDe = (lista) => (lista.length ? lista.reduce((t, m) => t + m.densidade, 0) / lista.length : null);
/** Média das medições: a do nível (ração de verdade no silo) vale mais que a do balde. */
export const densidadeMedida = (s, tipo) => mediaDe(medicoesDe(s, tipo)) ?? mediaDe(s.balde.filter((b) => b.tipo === tipo));

/** Quanto (em %) a medição foge do outro jeito de medir, ou do que o app usa. Acima de 10 % convém refazer. */
export function foraDoEsperado(s, tipo, densidade, jeito) {
  const outra = mediaDe(jeito === 'balde' ? medicoesDe(s, tipo) : s.balde.filter((b) => b.tipo === tipo)) ?? s.densidade[tipo];
  return Math.abs(densidade / outra - 1) * 100;
}

export const usarDensidade = (s, tipo, para, agora) => (para === s.densidade[tipo] ? s : carimbar({
  ...trocarDensidade(s, tipo, para), avisoDensidade: { tipo, de: s.densidade[tipo], para }, desfazer: null,
}, agora));

export function desfazerDensidade(s, agora) {
  const a = s.avisoDensidade;
  return a ? carimbar({ ...trocarDensidade(s, a.tipo, a.de), avisoDensidade: null, desfazer: null }, agora) : s;
}

export const dispensarAviso = (s) => ({ ...s, avisoDensidade: null });

/** Teste do balde: kg/m³ da ração solta. */
export function densidadeBalde(litros, pesoKg, recipienteKg) {
  const liquido = pesoKg - recipienteKg;
  return litros > 0 && liquido > 0 ? (liquido / litros) * 1000 : NaN;
}

export const guardarBalde = (s, medicao, agora) => carimbar({ ...s, balde: [...s.balde, medicao], desfazer: null }, agora);
export const apagarBalde = (s, quando, agora) => carimbar({ ...s, balde: s.balde.filter((b) => b.quando !== quando), desfazer: null }, agora);

// ---------- Previsão ----------
/**
 * { totalKg, diasTotal, aberto: { silo, inicio, fim } | { silo, secou } | null }.
 * A faixa fica mais estreita depois que as leituras ensinam o ritmo.
 */
export function prever(s, ctx, agora) {
  const atual = estimar(s, ctx, agora);
  const total = totalKg(atual);
  const fimTotal = total > 0 ? acabaEm(ctx, atual.ajuste, total, agora) : null;
  const parado = Boolean(ctx?.aberto?.carregadoEm);
  const resultado = { silos: atual, totalKg: total, diasTotal: fimTotal ? (fimTotal - agora) / 86400000 : total > 0 ? null : 0, aberto: null, parado };
  const silo = acharSilo(atual, atual.aberto);
  const guardado = acharSilo(s, s.aberto);
  if (!silo?.quando || parado) return resultado;
  if (kgDo(atual, silo) < 1) {
    const secou = acabaEm(ctx, s.ajuste, kgDo(s, guardado), new Date(guardado.quando));
    resultado.aberto = { silo, secou: secou ?? agora };
    return resultado;
  }
  const fim = acabaEm(ctx, atual.ajuste, kgDo(atual, silo), agora);
  if (!fim) return resultado;
  const margem = atual.leituras >= 2 ? 0.1 : 0.18;
  // A folga é em kg (e não em horas), para a faixa também pular o escuro.
  const em = (parte) => acabaEm(ctx, atual.ajuste, kgDo(atual, silo) * parte, agora);
  resultado.aberto = { silo, inicio: em(1 - margem), fim: em(1 + margem) ?? fim };
  return resultado;
}

const PERIODOS = [[6, 'de madrugada'], [12, 'de manhã'], [18, 'à tarde'], [24, 'à noite']];
const periodo = (d) => PERIODOS.find(([ate]) => d.getHours() < ate)[1];
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** Horas até o começo e o fim da faixa: { h1, h2 }. */
export function horasDaFaixa(agora, inicio, fim) {
  const h1 = Math.max(0, Math.floor((inicio - agora) / 3600000));
  return { h1, h2: Math.max(h1 + 1, Math.ceil((fim - agora) / 3600000)) };
}
/** Quantos dias a ração dura, contados no calendário, como em "seca em 4 dias". Menos de 1 dia = 0. */
export const diasQueDura = (agora, diasTotal) => (diasTotal < 1 ? 0 : Math.max(1, diasDeCalendario(agora, new Date(+agora + diasTotal * 86400000))));

/** "sexta de manhã" (ou "hoje à noite", "amanhã à tarde"). */
export function quandoSeca(agora, inicio) {
  const dias = diasDeCalendario(agora, inicio);
  return `${dias <= 0 ? 'hoje' : dias === 1 ? 'amanhã' : SEMANA[inicio.getDay()]} ${periodo(inicio)}`;
}

/** "seca em 18 a 24 h", "seca amanhã de manhã", "seca em 3 dias (sexta à tarde)". */
export function textoFaixa(agora, inicio, fim) {
  const { h1, h2 } = horasDaFaixa(agora, inicio, fim);
  if (h2 <= 30) return `seca em ${h1} a ${h2} h`;
  const dias = diasDeCalendario(agora, inicio);
  if (dias <= 0) return 'seca entre hoje e amanhã';
  if (dias === 1) return `seca amanhã ${periodo(inicio)}`;
  return `seca em ${dias} dias (${SEMANA[inicio.getDay()]} ${periodo(inicio)})`;
}

export const SONO_PADRAO = { inicio: '00:00', fim: '06:00' };
const ANTES_DE_DEITAR = 22 * 60;

/**
 * Hora do lembrete: o começo da faixa. Se a faixa (início a `fim`) cair no horário de dormir, não passa
 * das 22 h antes de deitar (ou da hora de deitar, se for antes das 22 h). Nunca devolve hora que já passou.
 */
export function horaDoLembrete(inicio, sono = SONO_PADRAO, agora = null, fim = inicio) {
  const deita = emMinutos(sono.inicio), acorda = emMinutos(sono.fim);
  const dura = deita === null || acorda === null ? 0 : (acorda - deita + 1440) % 1440;
  const dormindo = (m) => (m - deita + 1440) % 1440 < dura;
  if (!dura) return inicio;
  const em = (base, maisDias, min) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + maisDias, 0, min);
  const jaDormindo = dormindo(inicio.getHours() * 60 + inicio.getMinutes());
  // Começo do sono em que a faixa cai: o que já começou, ou o próximo.
  let deitou = em(inicio, 0, deita);
  if (jaDormindo && deitou > inicio) deitou = em(inicio, -1, deita);
  if (!jaDormindo && deitou < inicio) deitou = em(inicio, 1, deita);
  if (!jaDormindo && !(fim > deitou)) return inicio;
  let aviso = em(deitou, 0, ANTES_DE_DEITAR);
  if (aviso > deitou) aviso = em(deitou, -1, ANTES_DE_DEITAR);
  if (dormindo(ANTES_DE_DEITAR)) aviso = deitou;
  if (!jaDormindo && inicio < aviso) return inicio;
  return agora && aviso < agora ? new Date(agora.getTime() + 10 * 60000) : aviso;
}

/** Google Agenda já preenchido (sem login no app: ele só salva lá). Horário local do celular. */
export function linkAgenda(nomeSilo, quando) {
  const carimbo = (d) => `${dataLocal(d).replaceAll('-', '')}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;
  const fim = new Date(quando.getTime() + 30 * 60000);
  const p = new URLSearchParams({ action: 'TEMPLATE', text: `conferir ${nomeSilo.toLowerCase()}`, dates: `${carimbo(quando)}/${carimbo(fim)}` });
  return `https://calendar.google.com/calendar/render?${p}`;
}
