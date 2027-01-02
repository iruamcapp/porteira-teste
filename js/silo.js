// Geometria dos silos Avioeste (o número de anéis pode mudar em cada silo). Alturas em metros, medidas na parede a partir da boca do funil.
// O volume é somado em fatias finas (vale no funil, nos anéis e no telhado, com a ração reta ou inclinada).

export const MODELOS = {
  6: { raio: 1.42, boca: 0.225, funil: 2.365, anel: 0.85, aneis: 4, telhado: 0.82 },
  4: { raio: 1.1325, boca: 0.225, funil: 1.83, anel: 0.85, aneis: 2, telhado: 0.77 },
};

export const ANEIS_MAX = 6;

/** Medidas de um silo guardado: o modelo (pés) com os anéis que ele tem. */
export function medidas({ modelo, aneis }) {
  const m = MODELOS[modelo];
  return Number.isInteger(aneis) && aneis >= 1 && aneis <= ANEIS_MAX ? { ...m, aneis } : m;
}

export const alturaMaxima = (m) => m.funil + m.anel * m.aneis + m.telhado;

/** Raio do silo na altura z. */
export function raioEm(m, z) {
  const topoCorpo = m.funil + m.anel * m.aneis;
  if (z <= 0) return m.boca;
  if (z < m.funil) return m.boca + (m.raio - m.boca) * (z / m.funil);
  if (z <= topoCorpo) return m.raio;
  return Math.max(0, m.raio * (1 - (z - topoCorpo) / m.telhado));
}

/** Área do círculo de raio r onde x > a. */
function areaAcima(r, a) {
  if (a >= r) return 0;
  if (a <= -r) return Math.PI * r * r;
  return r * r * Math.acos(a / r) - a * Math.sqrt(r * r - a * a);
}

const FATIA = 0.01;

/** Volume (m³) com a ração encostando em h1 na parede esquerda e h2 na direita. */
export function volume(m, h1, h2 = h1) {
  const max = alturaMaxima(m);
  const a = Math.min(max, Math.max(0, h1));
  const b = Math.min(max, Math.max(0, h2));
  const baixo = Math.min(a, b), alto = Math.max(a, b);
  // Os dois pontos onde a superfície toca as paredes (no funil e no telhado a parede é inclinada).
  const xBaixo = -raioEm(m, baixo), xAlto = raioEm(m, alto);
  const plano = alto - baixo < 1e-9 || xAlto - xBaixo < 1e-9;
  const n = Math.ceil(alto / FATIA);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const dz = alto / n;
    const z = (i + 0.5) * dz;
    const r = raioEm(m, z);
    const corte = plano ? (z < alto ? -r : r) : xBaixo + ((z - baixo) / (alto - baixo)) * (xAlto - xBaixo);
    total += areaAcima(r, corte) * dz;
  }
  return total;
}

const CAIMENTO = Math.tan(Math.PI / 6); // inclinação suposta do monte de ração (30 graus); ainda não conferida nos silos dele
/** Volume (m³) da ração em monte, com a ponta no meio do silo na altura `ponta`. */
export function volumeMonte(m, ponta, caimento = CAIMENTO) {
  const p = Math.min(alturaMaxima(m), Math.max(0, ponta));
  let a = 0, c = p; // altura em que o monte encosta na parede
  for (let i = 0; i < 30; i++) { const z = (a + c) / 2; if (p - z > caimento * raioEm(m, z)) a = z; else c = z; }
  const beira = (a + c) / 2, n = 60, dz = (p - beira) / n, base = raioEm(m, beira);
  let total = volume(m, beira);
  for (let i = 0; i < n; i++) total += Math.PI * Math.min(raioEm(m, beira + (i + 0.5) * dz), base * (1 - (i + 0.5) / n)) ** 2 * dz;
  return total;
}

export const capacidade = (m) => volume(m, alturaMaxima(m));

/** Altura do nível reto que dá este volume. */
export function alturaPara(m, m3) {
  if (m3 <= 0) return 0;
  let lo = 0, hi = alturaMaxima(m);
  if (m3 >= capacidade(m)) return hi;
  for (let i = 0; i < 30; i++) {
    const meio = (lo + hi) / 2;
    if (volume(m, meio) < m3) lo = meio; else hi = meio;
  }
  return (lo + hi) / 2;
}

/** "Funil + 2 anéis + 30 cm". */
export function descreverAltura(m, h) {
  if (h <= 0.005) return 'Vazio';
  if (h < m.funil) return `Funil: ${Math.round(h * 100)} cm da boca`;
  const y = h - m.funil, corpo = m.anel * m.aneis;
  if (y >= corpo + 0.005) return 'Cheio, já no telhado';
  const k = Math.floor(y / m.anel + 1e-6), cm = Math.round((y - k * m.anel) * 100);
  return `Funil${k ? ` + ${k} ${k > 1 ? 'anéis' : 'anel'}` : ''}${cm ? ` + ${cm} cm` : ''}`;
}
