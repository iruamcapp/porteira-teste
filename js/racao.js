// Ração nos silos (ficam fora do lote: a sobra passa de um lote para o outro).
// Cada silo guarda um volume e a hora dele; o silo aberto desce pela conta de consumo desde essa hora.
// Todas as funções devolvem um objeto novo, sem alterar o recebido.
import { MODELOS, volume, capacidade } from './silo.js';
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
      m3: Math.min(capacidade(MODELOS[silo.modelo]), silo.m3 + kg / s.densidade[silo.tipo]),
      quando: de.toISOString(),
      ref: silo.ref ? { ...silo.ref, previsto: Math.max(0, silo.ref.previsto - kg / s.ajuste) } : null,
    }),
    desfazer: null,
  }, agora);
}

export const mudarTipo = (s, id, tipo, agora) => carimbar({ ...trocar(s, id, { tipo }), desfazer: null }, agora);

// ---------- Leitura ----------
/** Leitura real: altura em cada parede. Corrige o silo e ajusta o ritmo de descida. */
export function registrarLeitura(s, id, h1, h2, ctx, agora) {
  let novo = consolidar(s, ctx, agora);
  const silo = acharSilo(novo, id);
  const m3 = volume(MODELOS[silo.modelo], h1, h2);
  const { ref } = silo;
  if (ref && ref.previsto >= 400) {
    const razao = ((ref.m3 - m3) * novo.densidade[silo.tipo]) / ref.previsto;
    if (razao > 0.5 && razao < 1.6) novo = { ...novo, ajuste: limitar(0.6 * novo.ajuste + 0.4 * razao, 0.7, 1.3), leituras: novo.leituras + 1 };
  }
  // Leitura pequena demais para comparar ainda não apaga o ponto de partida anterior.
  const manter = ref && ref.previsto > 0 && ref.previsto < 400;
  novo = trocar(novo, id, { m3, h1, h2, real: true, quando: agora.toISOString(), lidoEm: agora.toISOString(), ref: manter ? ref : { m3, previsto: 0 } });
  return carimbar({ ...novo, desfazer: null }, agora);
}

// ---------- Chegou ração ----------
const MINIMO_M3 = 3; // carga menor que isso erra demais para ensinar a densidade

/**
 * `itens`: [{ siloId, tipo, kg }]. `niveis`: { [siloId]: { antes?: {h1,h2}, depois?: {h1,h2} } }.
 * Devolve { silos, excesso: [nomes dos silos em que a conta não coube] }.
 */
export function chegouRacao(s, { itens, niveis = {} }, ctx, agora) {
  const foto = { ...s, desfazer: null };
  let novo = consolidar(s, ctx, agora);
  const excesso = [];
  for (const id of [...new Set(itens.map((i) => i.siloId))]) {
    const meus = itens.filter((i) => i.siloId === id);
    const kg = meus.reduce((t, i) => t + i.kg, 0);
    const tipo = meus.reduce((a, b) => (b.kg > a.kg ? b : a)).tipo;
    const { antes, depois } = niveis[id] ?? {};
    if (antes) novo = registrarLeitura(novo, id, antes.h1, antes.h2, ctx, agora);
    const silo = acharSilo(novo, id);
    const m = MODELOS[silo.modelo];
    // A sobra muda de "tipo" junto com o silo, mantendo os kg estimados.
    const antesM3 = antes || silo.real ? silo.m3 : kgDo(novo, silo) / novo.densidade[tipo];
    const somado = antesM3 + kg / novo.densidade[tipo];
    let depoisM3;
    if (depois) {
      depoisM3 = volume(m, depois.h1, depois.h2);
      const entrou = depoisM3 - antesM3;
      if (entrou >= MINIMO_M3) novo = aprender(novo, tipo, kg / entrou, antes || antesM3 < 0.3 ? 1 : 0.34);
    } else {
      depoisM3 = Math.min(somado, capacidade(m));
      if (somado > capacidade(m) * 1.02) excesso.push(silo.nome);
    }
    novo = trocar(novo, id, {
      tipo, m3: depoisM3, quando: agora.toISOString(), real: Boolean(depois),
      h1: depois?.h1 ?? null, h2: depois?.h2 ?? null, ref: depois ? { m3: depoisM3, previsto: 0 } : null,
      ...(depois && { lidoEm: agora.toISOString() }),
    });
  }
  return { silos: carimbar({ ...novo, desfazer: foto }, agora), excesso };
}

export const desfazerEntrega = (s, agora) => (s.desfazer ? carimbar({ ...s.desfazer, atualizado: null }, agora) : s);

// ---------- Densidade ----------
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
  return { ...s, observacoes, densidade: { ...s.densidade, [tipo]: para }, avisoDensidade: { tipo, de: atual, para } };
}

export const usarDensidade = (s, tipo, para, agora) => (para === s.densidade[tipo] ? s : carimbar({
  ...s, densidade: { ...s.densidade, [tipo]: para }, avisoDensidade: { tipo, de: s.densidade[tipo], para }, desfazer: null,
}, agora));

export function desfazerDensidade(s, agora) {
  const a = s.avisoDensidade;
  return a ? carimbar({ ...s, densidade: { ...s.densidade, [a.tipo]: a.de }, avisoDensidade: null, desfazer: null }, agora) : s;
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
/** "sexta de manhã" (ou "hoje à noite", "amanhã à tarde"). */
export function quandoSeca(agora, inicio) {
  const dias = diasDeCalendario(agora, inicio);
  return `${dias <= 0 ? 'hoje' : dias === 1 ? 'amanhã' : SEMANA[inicio.getDay()]} ${periodo(inicio)}`;
}

/** "seca entre 18 e 24 h", "seca amanhã de manhã", "seca em 3 dias (sexta à tarde)". */
export function textoFaixa(agora, inicio, fim) {
  const { h1, h2 } = horasDaFaixa(agora, inicio, fim);
  if (h2 <= 30) return `seca entre ${h1} e ${h2} h`;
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
