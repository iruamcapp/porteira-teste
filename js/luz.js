// Programa de luz: linhas "do dia X ao dia Y" com a intensidade e a hora em que a luz apaga e acende.
// Dia 1 é o dia do alojamento. `ate` null = até o fim do lote. Sem linha para um dia, conta luz o dia todo.
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const emMinutos = (hhmm) => (HORA.test(hhmm ?? '') ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) : null);

const diaValido = (n) => Number.isInteger(n) && n >= 1;
export const ehLinhaValida = (l) => Boolean(l) && typeof l === 'object'
  && diaValido(l.de) && (l.ate === null || (diaValido(l.ate) && l.ate >= l.de))
  && (l.pct === null || (Number.isFinite(l.pct) && l.pct >= 0 && l.pct <= 100))
  && ((l.apaga === '' && l.acende === '') || (emMinutos(l.apaga) !== null && emMinutos(l.acende) !== null));
export const ehLuzValida = (linhas) => Array.isArray(linhas) && linhas.every(ehLinhaValida);

/** A linha que vale no dia; se duas pegam o mesmo dia, a que começa mais tarde. */
export function linhaDoDia(linhas, dia) {
  let achada = null;
  for (const l of linhas ?? []) {
    if (dia >= l.de && (l.ate === null || dia <= l.ate) && (!achada || l.de >= achada.de)) achada = l;
  }
  return achada;
}

export function minutosDeEscuro(linha) {
  const apaga = emMinutos(linha?.apaga), acende = emMinutos(linha?.acende);
  return apaga === null || acende === null ? 0 : (acende - apaga + 1440) % 1440;
}

/** Pedaços com luz dentro de um dia, em minutos desde a meia-noite: [[início, fim], ...]. */
export function trechosDeLuz(linha) {
  if (!minutosDeEscuro(linha)) return [[0, 1440]];
  const apaga = emMinutos(linha.apaga), acende = emMinutos(linha.acende);
  const trechos = apaga < acende ? [[0, apaga], [acende, 1440]] : [[acende, apaga]];
  return trechos.filter(([a, b]) => b > a);
}

const faixa = (de, ate) => (de === ate ? `o dia ${de}` : `os dias ${de} a ${ate}`);

/** Frases de aviso: dias em duas linhas e dias sem linha nenhuma. */
export function problemasDoPrograma(linhas) {
  if (!linhas.length) return [];
  const avisos = [];
  const ordem = [...linhas].sort((a, b) => a.de - b.de);
  let coberto = 0; // último dia já coberto; Infinity = até o fim do lote
  for (const l of ordem) {
    const fim = l.ate ?? Infinity;
    if (l.de <= coberto) {
      const ate = Math.min(fim, coberto);
      avisos.push(`Duas linhas pegam ${ate === Infinity ? `do dia ${l.de} em diante` : faixa(l.de, ate)}. Vale a que começa mais tarde.`);
    } else if (l.de > coberto + 1) {
      avisos.push(`Falta linha para ${faixa(coberto + 1, l.de - 1)}. Nesses dias o app conta luz o dia todo.`);
    }
    coberto = Math.max(coberto, fim);
  }
  if (coberto !== Infinity) avisos.push(`Falta do dia ${coberto + 1} em diante. Se a última linha vale até o fim, marque "até o fim do lote".`);
  return avisos;
}

export const copiarPrograma = (linhas) => (linhas ?? []).map((l) => ({ ...l }));
