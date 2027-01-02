// Lote em andamento (um por vez): alojamento, aves, mortalidade dia a dia, pesagens e ração entregue.
// As mortes são guardadas pela data ("AAAA-MM-DD"): dia sem número = pendente.
// Lote começado na metade: `mortesAntes` é o total até a data `antesAte`, num número só.
import { diasEntre, lerValor } from './lancamento.js';
import { formatar } from './numeros.js';
import { pesoIdeal, curva } from './tabelas.js';

const MAX_DIAS = 80;
export const SEMANAS = [7, 14, 21, 28, 35];

export const iniciarLote = (estado, dados) => ({
  ...estado,
  aberto: { ...estado.aberto, ...dados, mortes: estado.aberto?.mortes ?? {} },
});

const dataDoInstante = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** `quandoISO` null desmarca. */
export function marcarCarregamento(estado, quandoISO) {
  if (!estado.aberto) return estado;
  const { carregadoEm, ...aberto } = estado.aberto;
  return { ...estado, aberto: quandoISO ? { ...aberto, carregadoEm: quandoISO } : aberto };
}

export const mudarLuz = (estado, luz) => (estado.aberto ? { ...estado, aberto: { ...estado.aberto, luz } } : estado);

export const encerrarAberto = (estado) => ({ ...estado, aberto: null });

/** `valores`: { data: texto }. Texto vazio volta o dia para pendente. */
/** Mortes digitadas que não fazem sentido: dia com mais de 3% das aves, ou soma maior que o lote. */
export function conferirMortes(aberto, mudados) {
  const todas = Object.values({ ...aberto.mortes, ...Object.fromEntries(Object.entries(mudados).map(([d, v]) => [d, Number(v) || 0])) });
  const total = (aberto.mortesAntes ?? 0) + todas.reduce((t, n) => t + (Number(n) || 0), 0);
  return {
    demais: total > aberto.pintos,
    dias: Object.entries(mudados).filter(([, v]) => Number(v) > aberto.pintos * 0.03).map(([data, v]) => ({ data, mortes: Number(v) })),
  };
}

export function registrarMortes(estado, valores) {
  if (!estado.aberto) return estado;
  const mortes = { ...estado.aberto.mortes };
  for (const [data, texto] of Object.entries(valores)) {
    const n = lerValor(texto);
    if (String(texto).trim() === '') delete mortes[data];
    else if (Number.isInteger(n) && n >= 0) mortes[data] = n;
  }
  return { ...estado, aberto: { ...estado.aberto, mortes } };
}

/** `valores`: { 7: gramas, ... }; 0 ou vazio apaga a pesagem da semana. */
export function registrarPesos(estado, valores, hojeISO) {
  if (!estado.aberto) return estado;
  const pesagens = { ...estado.aberto.pesagens };
  for (const [semana, g] of Object.entries(valores)) {
    if (!(g > 0)) delete pesagens[semana];
    else if (pesagens[semana]?.g !== g) pesagens[semana] = { g, data: hojeISO };
  }
  return { ...estado, aberto: { ...estado.aberto, pesagens } };
}

export const registrarEntrega = (estado, entrega) => (estado.aberto
  ? { ...estado, aberto: { ...estado.aberto, entregas: [...(estado.aberto.entregas ?? []), entrega] } }
  : estado);

/** Ração com data depois do dia do carregamento é do próximo lote. Calculado na hora, acompanha a marca. */
export const ehDoProximo = (aberto, entrega) => Boolean(aberto.carregadoEm) && entrega.data > dataDoInstante(aberto.carregadoEm);

export const apagarEntrega = (estado, id) => (estado.aberto
  ? { ...estado, aberto: { ...estado.aberto, entregas: (estado.aberto.entregas ?? []).filter((e) => e.id !== id) } }
  : estado);

const somarDias = (iso, n) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};

export const totalMortes = (aberto) => Object.values(aberto.mortes).reduce((a, b) => a + b, aberto.mortesAntes ?? 0);

export function situacaoAberto(aberto, hojeISO) {
  // Depois de carregadas, o lote para de contar dias.
  const carga = aberto.carregadoEm ? dataDoInstante(aberto.carregadoEm) : null;
  const passados = diasEntre(aberto.dataAlojamento, carga && carga < hojeISO ? carga : hojeISO);
  const dia = Number.isFinite(passados) ? Math.max(0, passados + 1) : 0;
  const dias = Array.from({ length: Math.min(dia, MAX_DIAS) }, (_, i) => {
    const data = somarDias(aberto.dataAlojamento, i);
    return { dia: i + 1, data, mortes: aberto.mortes[data] ?? null };
  }).filter((d) => !aberto.antesAte || d.data >= aberto.antesAte);
  const mortes = totalMortes(aberto);
  return {
    dia,
    idade: Math.max(0, dia - 1),
    dias,
    mortes,
    mortesHoje: aberto.mortes[hojeISO] ?? null,
    vivas: Math.max(0, aberto.pintos - mortes),
    pct: (mortes / aberto.pintos) * 100,
    // O dia do total "até hoje" já está contado: não fica pendente.
    pendentes: dias.filter((d) => d.mortes == null && d.data !== aberto.antesAte).map((d) => d.data),
  };
}

/** Semanas já vencidas (idade alcançada) sem peso anotado. */
export const pesagensPendentes = (aberto, idade) => SEMANAS.filter((s) => idade >= s && !aberto.pesagens?.[s]);

/** Última pesagem (a da semana mais adiantada) com o ideal da linhagem na mesma idade. */
export function ultimoPeso(aberto) {
  const semana = [...SEMANAS].reverse().find((s) => aberto.pesagens?.[s]);
  if (!semana) return null;
  const { g } = aberto.pesagens[semana];
  const ideal = pesoIdeal(aberto.linhagem, aberto.sexo, semana);
  return { semana, g, ideal, pctIdeal: ideal ? (g / ideal) * 100 : null };
}

/** Peso de hoje calculado a partir da última pesagem, andando pela curva da linhagem. */
export function pesoHoje(aberto, idade) {
  const u = ultimoPeso(aberto);
  if (!u) return null;
  const { peso } = curva(aberto.linhagem, aberto.sexo);
  const em = (d) => peso[Math.min(peso.length - 1, d)];
  return (u.g * em(idade)) / em(u.semana);
}

const somaKg = (entregas) => entregas.reduce((t, e) => t + e.kg, 0);
export const entreguesKg = (aberto) => (aberto.racaoAntes ?? 0) + somaKg((aberto.entregas ?? []).filter((e) => !ehDoProximo(aberto, e)));

/**
 * Conversão e IEP estimados. Só a partir do dia 21, com peso anotado e os silos lidos.
 * `sobraKg`: o que os silos têm agora (null = falta ler algum; `semLer` diz quais). Sem nenhum fator de ajuste.
 */
export function estimativas(aberto, hojeISO, sobraKg, semLer = []) {
  const s = situacaoAberto(aberto, hojeISO);
  const falta = (motivo) => ({ ca: null, iep: null, motivo });
  if (s.dia < 21) return falta('Conversão a partir do dia 21');
  if (sobraKg == null) return falta(semLer.length === 1 ? `Falta ler o ${semLer[0]}. Se está vazio, marque vazio` : 'Leia todos os silos para ver a conversão. Os vazios também');
  const g = pesoHoje(aberto, s.idade);
  const u = ultimoPeso(aberto);
  if (!g) return falta('Anote um peso para ver a conversão');
  // Peso velho demais levado até hoje erra muito: pede pesagem nova.
  if (u.semana < 14 || (u.semana < 35 && s.idade - u.semana > 10)) return falta('Anote um peso mais novo para ver a conversão');
  const doProximo = somaKg((aberto.entregas ?? []).filter((e) => ehDoProximo(aberto, e)));
  const consumo = entreguesKg(aberto) + (aberto.sobraInicial ?? 0) - Math.max(0, sobraKg - doProximo);
  if (!(consumo > 0) || !s.vivas) return falta('Confira a ração entregue e os silos');
  const ca = consumo / ((g / 1000) * s.vivas);
  if (ca < 0.8 || ca > 2.5) return falta('A conta deu um número estranho: confira as notas e os silos');
  const iep = (((100 - s.pct) * (g / 1000)) / (s.idade * ca)) * 100;
  return { ca, iep, consumo, pesoHoje: g, semana: u.semana, semSobra: aberto.sobraInicial == null, motivo: null };
}

/** Este acerto é o do lote aberto? Mesmo aviário e carregado depois do alojamento (acertos antigos não contam). */
export const fechaOAberto = (aberto, r) => Boolean(aberto) && r.aviarioId === aberto.aviarioId
  && Boolean(r.dataCarregamento) && diasEntre(aberto.dataAlojamento, r.dataCarregamento) >= 20
  && !(Math.abs(diasEntre(aberto.dataAlojamento, r.dataAlojamento)) > 10);

/** O que o lote fechado guarda do que foi anotado durante ele. */
export const anotacoesDoLote = (aberto) => ({
  mortes: totalMortes(aberto),
  porDia: aberto.mortes,
  ...Object.fromEntries(['mortesAntes', 'antesAte', 'pesagens', 'entregas', 'racaoAntes', 'sobraInicial', 'luz', 'carregadoEm']
    .filter((k) => aberto[k] != null).map((k) => [k, aberto[k]])),
});

/** O que não bate (ou só para conferir) entre o anotado e o acerto. */
export function compararComAcerto(aberto, r) {
  const avisos = [];
  const d = diasEntre(aberto.dataAlojamento, r.dataAlojamento);
  if (Math.abs(d) > 1) avisos.push('A data de alojamento não bate com a que você anotou ao iniciar o lote.');
  const pintos = lerValor(r.pintos), entregues = lerValor(r.entregues);
  if (pintos > 0 && pintos !== aberto.pintos) avisos.push(`As aves alojadas não batem: você anotou ${formatar(aberto.pintos, 0)}, aqui está ${formatar(pintos, 0)}.`);
  if (pintos > 0 && entregues > 0) {
    avisos.push(`Mortalidade: você anotou ${formatar(totalMortes(aberto), 0)}; pelo acerto faltaram ${formatar(pintos - entregues, 0)} aves.`);
  }
  return avisos;
}
