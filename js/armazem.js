// Guarda coisas grandes no aparelho (ex.: a importação de acertos com as imagens), que não cabem no
// armazenamento comum dos lotes. Usa o IndexedDB do navegador; se não houver, as funções não fazem nada.
import { BANCO } from './versao.js';

const LOJA = 'guardados';

let abrindo = null;
function abrir() {
  if (!globalThis.indexedDB) return Promise.resolve(null);
  abrindo ??= new Promise((resolve) => {
    const pedido = indexedDB.open(BANCO, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(LOJA);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => resolve(null);
  });
  return abrindo;
}

async function operar(modo, fazer) {
  const db = await abrir();
  if (!db) return undefined;
  return new Promise((resolve) => {
    const tx = db.transaction(LOJA, modo);
    const pedido = fazer(tx.objectStore(LOJA));
    tx.oncomplete = () => resolve(pedido?.result);
    tx.onerror = () => resolve(undefined);
    tx.onabort = () => resolve(undefined);
  });
}

export const guardar = (chave, valor) => operar('readwrite', (loja) => loja.put(valor, chave));
export const lerGuardado = (chave) => operar('readonly', (loja) => loja.get(chave));
export const apagarGuardado = (chave) => operar('readwrite', (loja) => loja.delete(chave));
