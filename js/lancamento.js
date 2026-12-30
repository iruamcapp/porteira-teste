// Lançamento de um lote: o rascunho guarda os campos como texto (do jeito que foram digitados);
// o lote salvo guarda números, num formato fácil de levar para outro lugar no futuro.
import { lerNumero, pesoEmKg } from './numeros.js';

const OBRIGATORIOS = ['numero', 'dataAlojamento', 'dataCarregamento', 'pintos', 'entregues', 'pesoDigitos', 'racaoKg', 'valorRecebido', 'idade'];
const EXTRAS_NUMERICOS = ['iepAurora', 'caAjustada', 'mortalidadeAjustada', 'condenacaoTotalPct', 'condenacaoParcialPct', 'pesoBrutoKg', 'valorPorAve', 'precoKgBonif', 'trocaCama'];
const EXTRAS_TEXTO = ['linhagem', 'sexo', 'observacoes'];

export function rascunhoVazio(aviarioId, numero = '') {
  const r = { aviarioId, idadeEditada: false };
  for (const k of [...OBRIGATORIOS, ...EXTRAS_NUMERICOS, ...EXTRAS_TEXTO]) r[k] = '';
  r.numero = String(numero);
  return r;
}

const ehData = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s ?? ''));

/** Dias inteiros entre duas datas "AAAA-MM-DD" (sem fuso horário). NaN se faltar data. */
export function diasEntre(inicioISO, fimISO) {
  if (!ehData(inicioISO) || !ehData(fimISO)) return NaN;
  const utc = (s) => { const [a, m, d] = s.split('-').map(Number); return Date.UTC(a, m - 1, d); };
  return Math.round((utc(fimISO) - utc(inicioISO)) / 86400000);
}

export function idadeSugerida(r) {
  const dias = diasEntre(r.dataAlojamento, r.dataCarregamento);
  return Number.isFinite(dias) && dias > 0 ? String(dias) : '';
}

/** Lê "R$ 65.432,10", " 530 ", "37.500". */
export const lerValor = (texto) => lerNumero(String(texto ?? '').replace(/R\$/gi, ''));

const positivo = (n) => Number.isFinite(n) && n > 0;

function numerosDoRascunho(r) {
  return {
    pintos: lerValor(r.pintos),
    entregues: lerValor(r.entregues),
    pesoMedio: pesoEmKg(r.pesoDigitos),
    racaoKg: lerValor(r.racaoKg),
    idade: lerValor(r.idade),
    valorRecebido: lerValor(r.valorRecebido),
  };
}

export function validarRascunho(r) {
  const erros = [];
  const erro = (campo, mensagem, tipo = 'invalido') => erros.push({ campo, mensagem, tipo });
  if (!r.aviarioId) erro('aviarioId', 'Escolha o aviário.', 'vazio');
  for (const campo of OBRIGATORIOS) {
    if (!String(r[campo] ?? '').trim()) erro(campo, 'Preencha este campo.', 'vazio');
  }
  const vazio = (campo) => erros.some((e) => e.campo === campo);
  const n = numerosDoRascunho(r);

  if (!vazio('numero') && !(/^\d+$/.test(r.numero.trim()) && Number(r.numero) > 0)) erro('numero', 'Digite o número do lote, sem letras (ex.: 12).');
  for (const campo of ['dataAlojamento', 'dataCarregamento']) {
    if (!vazio(campo) && !ehData(r[campo])) erro(campo, 'Escolha uma data válida.');
  }
  const exigirPositivo = (campo, valor) => { if (!vazio(campo) && !positivo(valor)) erro(campo, 'Digite um número maior que zero.'); };
  exigirPositivo('pintos', n.pintos);
  exigirPositivo('entregues', n.entregues);
  exigirPositivo('pesoDigitos', n.pesoMedio);
  exigirPositivo('racaoKg', n.racaoKg);
  exigirPositivo('idade', n.idade);
  if (!vazio('valorRecebido') && !Number.isFinite(n.valorRecebido)) erro('valorRecebido', 'Digite o valor em reais (ex.: 65.432,10).');

  for (const campo of EXTRAS_NUMERICOS) {
    if (String(r[campo] ?? '').trim() && !Number.isFinite(lerValor(r[campo]))) erro(campo, 'Digite só números aqui, ou deixe em branco.');
  }
  return erros;
}

const mediaDe = (nums) => nums.reduce((a, b) => a + b, 0) / nums.length;

const GRANDES = [['pintos', 'pintos', 'Pintos alojados'], ['entregues', 'entregues', 'Frangos entregues'],
  ['racaoKg', 'racaoKg', 'Ração consumida'], ['valorRecebido', 'valorRecebido', 'Valor recebido']];

/** Números 10 vezes maiores ou menores que a média dos lotes já lançados (quase sempre erro de digitação). */
export function numerosForaDoNormal(r, lotes) {
  const n = numerosDoRascunho(r);
  return GRANDES.flatMap(([campo, chave, nome]) => {
    const nums = lotes.map((l) => l[chave]).filter(positivo);
    if (!nums.length || !positivo(n[campo])) return [];
    const media = mediaDe(nums);
    if (n[campo] < media * 10 && n[campo] > media / 10) return [];
    return [`${nome}: ${n[campo].toLocaleString('pt-BR')} está muito longe da sua média (${Math.round(media).toLocaleString('pt-BR')}).`];
  });
}

/** Avisos de conferência: não impedem salvar. `lotes`: os já lançados, para comparar. */
export function avisosRascunho(r, lotes = []) {
  const avisos = numerosForaDoNormal(r, lotes);
  const n = numerosDoRascunho(r);
  const contaCompleta = [n.pintos, n.entregues, n.pesoMedio, n.racaoKg, n.idade].every(positivo);
  const aurora = lerValor(r.iepAurora);
  if (contaCompleta && positivo(aurora)) {
    // O índice da Aurora fica de 6 a 13 pontos acima da conta do app (24 lotes reais).
    const app = indicadores({ ...n, extras: {} }).iepApp;
    if (Math.abs(aurora - app - 10) > 15) avisos.push('O índice da Aurora não combina com os outros números. Confira ração, peso e aves.');
  }
  if (contaCompleta && lotes.length >= 3) {
    const media = mediaDe(lotes.map((l) => l.racaoKg / (l.pesoMedio * l.entregues)));
    const ca = n.racaoKg / (n.pesoMedio * n.entregues);
    if (Math.abs(ca / media - 1) > 0.08) avisos.push(`Conversão bem diferente da sua média (${media.toFixed(3).replace('.', ',')}). Confira a ração e o peso.`);
  }
  if (positivo(n.pintos) && positivo(n.entregues) && n.entregues > n.pintos) avisos.push('Frangos entregues é maior que pintos alojados. Confira os números.');
  if (diasEntre(r.dataAlojamento, r.dataCarregamento) < 0) avisos.push('A data de carregamento está antes do alojamento. Confira as datas.');
  if (positivo(n.pesoMedio) && (n.pesoMedio < 1.5 || n.pesoMedio > 4.5)) avisos.push('Peso médio fora do comum (entre 1,5 e 4,5 kg). Confira.');
  if ([n.racaoKg, n.pesoMedio, n.entregues].every(positivo)) {
    const ca = n.racaoKg / (n.pesoMedio * n.entregues);
    if (ca < 1.2 || ca > 2.2) avisos.push('Conversão alimentar fora do comum (entre 1,2 e 2,2). Confira a ração e o peso.');
  }
  if (positivo(n.pintos) && positivo(n.entregues) && (1 - n.entregues / n.pintos) * 100 > 20) avisos.push('Mortalidade acima de 20 %. Confira os números.');
  if (positivo(n.idade) && (n.idade < 25 || n.idade > 60)) avisos.push('Idade fora do comum (entre 25 e 60 dias). Confira.');
  return avisos;
}

export function rascunhoParaLote(r, { id, origem, lancadoEm }) {
  if (validarRascunho(r).length) throw new Error('O lote tem campos faltando ou inválidos.');
  const extras = {};
  for (const k of EXTRAS_NUMERICOS) extras[k] = String(r[k] ?? '').trim() ? lerValor(r[k]) : null;
  for (const k of EXTRAS_TEXTO) extras[k] = String(r[k] ?? '').trim();
  return {
    id,
    aviarioId: r.aviarioId,
    origem,
    lancadoEm,
    numero: Number(r.numero),
    dataAlojamento: r.dataAlojamento,
    dataCarregamento: r.dataCarregamento,
    ...numerosDoRascunho(r),
    extras,
  };
}

const texto = (n) => (n == null || !Number.isFinite(n) ? '' : n.toLocaleString('pt-BR', { maximumFractionDigits: 6 }));

export function loteParaRascunho(lote) {
  const r = rascunhoVazio(lote.aviarioId, lote.numero ?? '');
  Object.assign(r, {
    dataAlojamento: lote.dataAlojamento ?? '',
    dataCarregamento: lote.dataCarregamento ?? '',
    pintos: texto(lote.pintos),
    entregues: texto(lote.entregues),
    pesoDigitos: Number.isFinite(lote.pesoMedio) ? String(Math.round(lote.pesoMedio * 1000)) : '',
    racaoKg: texto(lote.racaoKg),
    valorRecebido: texto(lote.valorRecebido),
    idade: texto(lote.idade),
    idadeEditada: true,
  });
  for (const k of EXTRAS_NUMERICOS) r[k] = texto(lote.extras?.[k]);
  for (const k of EXTRAS_TEXTO) r[k] = lote.extras?.[k] ?? '';
  return r;
}

export function indicadores(lote) {
  const viabilidade = (lote.entregues / lote.pintos) * 100;
  const ca = lote.racaoKg / (lote.pesoMedio * lote.entregues);
  const iepApp = ((viabilidade * lote.pesoMedio) / (lote.idade * ca)) * 100;
  const aurora = lote.extras?.iepAurora;
  return {
    viabilidade,
    mortalidade: 100 - viabilidade,
    ca,
    gmd: (lote.pesoMedio * 1000) / lote.idade,
    iepApp,
    iep: aurora ?? iepApp,
    iepCalculado: aurora == null,
  };
}

/** Indicadores para mostrar enquanto o lote é digitado; null se faltar algum número da conta. */
export function previaRascunho(r) {
  const n = numerosDoRascunho(r);
  if (![n.pintos, n.entregues, n.pesoMedio, n.racaoKg, n.idade].every(positivo)) return null;
  const aurora = lerValor(r.iepAurora);
  return indicadores({ ...n, extras: { iepAurora: Number.isFinite(aurora) ? aurora : null } });
}

/** Aproveita o que dá para ler de um lote guardado com defeito, para o produtor corrigir e salvar. */
export function rascunhoDeDefeituoso(bruto, aviarios) {
  const b = bruto && typeof bruto === 'object' ? bruto : {};
  const extras = b.extras && typeof b.extras === 'object' ? b.extras : {};
  const num = (v) => (Number.isFinite(v) ? v : null);
  const data = (v) => (ehData(v) ? v : '');
  const r = loteParaRascunho({
    aviarioId: aviarios.some((a) => a.id === b.aviarioId) ? b.aviarioId : aviarios[0].id,
    numero: num(b.numero), dataAlojamento: data(b.dataAlojamento), dataCarregamento: data(b.dataCarregamento),
    pintos: num(b.pintos), entregues: num(b.entregues), pesoMedio: num(b.pesoMedio), racaoKg: num(b.racaoKg),
    idade: num(b.idade), valorRecebido: num(b.valorRecebido), extras,
  });
  return r;
}
