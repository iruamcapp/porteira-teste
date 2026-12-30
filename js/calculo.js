// Cálculo e validação do lote. O lote guarda os campos como texto, do jeito que foram digitados.
import { lerNumero, pesoEmKg } from './numeros.js';

const VAZIO = 'Preencha este campo.';
const MAIOR_QUE_ZERO = 'Digite um número maior que zero.';

export function loteVazio() {
  return {
    numero: '',
    dataAlojamento: '',
    alojadas: '',
    mortasDescartadas: '',
    pesoDigitos: '',
    idade: '',
    racao: { modo: 'entregas', entregas: [], sobra: '', total: '' },
  };
}

export function somaEntregas(lote) {
  return lote.racao.entregas.reduce((soma, e) => {
    const kg = lerNumero(e.kg);
    return Number.isFinite(kg) ? soma + kg : soma;
  }, 0);
}

export function racaoConsumida(lote) {
  const { modo, sobra, total } = lote.racao;
  if (modo === 'total') return lerNumero(total);
  return somaEntregas(lote) - (sobra.trim() ? lerNumero(sobra) : 0);
}

const positivo = (n) => Number.isFinite(n) && n > 0;

export function validarLote(lote) {
  const erros = [];
  const erro = (campo, mensagem, tipo = 'invalido') => erros.push({ campo, mensagem, tipo });

  const exigirPositivo = (campo, texto, valor) => {
    if (!String(texto).trim()) erro(campo, VAZIO, 'vazio');
    else if (!positivo(valor)) erro(campo, MAIOR_QUE_ZERO);
  };

  const alojadas = lerNumero(lote.alojadas);
  exigirPositivo('alojadas', lote.alojadas, alojadas);

  const mortas = lerNumero(lote.mortasDescartadas);
  if (!lote.mortasDescartadas.trim()) erro('mortasDescartadas', VAZIO, 'vazio');
  else if (!Number.isFinite(mortas) || mortas < 0) erro('mortasDescartadas', 'Digite um número igual ou maior que zero.');
  else if (positivo(alojadas) && mortas >= alojadas) erro('mortasDescartadas', 'Não pode ser igual ou maior que as aves alojadas.');

  exigirPositivo('pesoDigitos', lote.pesoDigitos, pesoEmKg(lote.pesoDigitos));
  exigirPositivo('idade', lote.idade, lerNumero(lote.idade));

  const { modo, entregas, sobra, total } = lote.racao;
  if (modo === 'total') {
    exigirPositivo('racao', total, lerNumero(total));
  } else if (entregas.length === 0) {
    erro('racao', 'Adicione pelo menos uma entrega de ração.', 'vazio');
  } else if (!entregas.every((e) => positivo(lerNumero(e.kg)))) {
    erro('racao', 'Toda entrega precisa ter uma quantidade maior que zero.');
  } else if (sobra.trim()) {
    const s = lerNumero(sobra);
    if (!Number.isFinite(s) || s < 0) erro('sobra', 'Digite um número igual ou maior que zero.');
    else if (s >= somaEntregas(lote)) erro('sobra', 'A sobra não pode ser igual ou maior que a ração entregue.');
  }

  return erros;
}

export function calcularLote(lote) {
  if (validarLote(lote).length) return null;
  const alojadas = lerNumero(lote.alojadas);
  const entregues = alojadas - lerNumero(lote.mortasDescartadas);
  const pesoMedio = pesoEmKg(lote.pesoDigitos);
  const idade = lerNumero(lote.idade);
  const pesoTotal = pesoMedio * entregues;
  const consumo = racaoConsumida(lote);
  const viabilidade = (entregues / alojadas) * 100;
  const ca = consumo / pesoTotal;
  return {
    alojadas,
    entregues,
    pesoMedio,
    pesoTotal,
    consumo,
    viabilidade,
    mortalidade: 100 - viabilidade,
    ca,
    gmd: (pesoMedio * 1000) / idade,
    iep: ((viabilidade * pesoMedio) / (idade * ca)) * 100,
  };
}
