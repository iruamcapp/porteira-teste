// Folha do acerto de cada lote: a foto reduzida, guardada no aparelho fora dos lotes (não cabe no armazenamento comum).
// Fica como texto (data:image/jpeg;base64,...) para ir direto no arquivo do backup.
import { guardar, lerGuardado, apagarGuardado } from './armazem.js';

const chave = (id) => `foto:${id}`;
const LARGURA = 1100; // dá para ler os números do acerto; cada foto fica com uns 150 a 250 KB

async function reduzir(blob) {
  const bitmap = await createImageBitmap(blob);
  const escala = Math.min(1, LARGURA / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.7);
}

export const lerFoto = (id) => lerGuardado(chave(id)).then((f) => (typeof f === 'string' ? f : null)).catch(() => null);
export const apagarFoto = (id) => apagarGuardado(chave(id)).catch(() => {});

/** Reduz e guarda a foto do lote. Devolve true só se ela ficou mesmo guardada. */
export async function guardarFoto(id, blob) {
  try {
    await guardar(chave(id), await reduzir(blob));
    return Boolean(await lerFoto(id));
  } catch { return false; }
}

/** { idDoLote: foto } dos lotes que têm, para o backup. */
export async function fotosDosLotes(lotes) {
  const pares = await Promise.all(lotes.map(async (l) => [l.id, await lerFoto(l.id)]));
  return Object.fromEntries(pares.filter(([, f]) => f));
}

/** Fotos vindas de um backup: `ids` diz qual lote daqui corresponde a cada um do arquivo. A que já existe aqui fica. */
export async function trazerFotos(fotos, ids) {
  for (const [id, foto] of Object.entries(fotos)) {
    if (ids[id] && !(await lerFoto(ids[id]))) await guardar(chave(ids[id]), foto);
  }
}

export async function moverFoto(de, para) {
  const f = await lerFoto(de);
  if (f && !(await lerFoto(para))) await guardar(chave(para), f);
  await apagarFoto(de);
}
