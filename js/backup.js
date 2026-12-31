// Cópia de segurança: exporta o estado inteiro num arquivo e, na volta, JUNTA com o que já está no celular.
// Aceita também cópias da versão 1 (calculadora antiga), que passam pela migração.
import { ehEstadoValido, ehEstadoV1Valido, migrarV1, separarDefeituosos } from './estado.js';
import { diasEntre } from './lancamento.js';
import { juntarNotas } from './notas.js';

export { NOME_BACKUP } from './versao.js';

const ERRO = 'Este arquivo não é um backup válido do app de IEP.';

/** `fotos`: { idDoLote: 'data:image/jpeg;base64,...' }, as folhas dos acertos (opcional). */
export function exportarBackup(estado, fotos = {}) {
  return JSON.stringify({ app: estado.lotes.some((l) => l.id.startsWith('exemplo-')) ? 'porteira-exemplo' : 'iep', versao: 2, exportadoEm: new Date().toISOString(), estado, ...(Object.keys(fotos).length && { fotos }) }, null, 2);
}

const FOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const fotosBoas = (f) => (f && typeof f === 'object' ? Object.fromEntries(Object.entries(f).filter(([, v]) => typeof v === 'string' && FOTO.test(v))) : {});

/** Devolve { estado, deFora, fotos }: lotes com defeito ficam de fora e são contados. */
export function lerBackup(texto) {
  let dados;
  try { dados = JSON.parse(texto); } catch { throw new Error(ERRO); }
  if (!['iep', 'porteira-exemplo'].includes(dados?.app)) throw new Error(ERRO);
  const limpo = separarDefeituosos(dados.estado);
  if (ehEstadoValido(limpo)) {
    const { defeituosos = [], ...estado } = limpo;
    return { estado, deFora: defeituosos.length, fotos: fotosBoas(dados.fotos) };
  }
  if (ehEstadoV1Valido(dados.estado)) return { estado: migrarV1(dados.estado), deFora: 0, fotos: {} };
  throw new Error(ERRO);
}

const CAMPOS = ['numero', 'dataAlojamento', 'dataCarregamento', 'pintos', 'entregues', 'pesoMedio', 'racaoKg', 'idade', 'valorRecebido'];
const iguaisEntreSi = (a, b) => CAMPOS.every((k) => a[k] === b[k]) && (a.extras.iepAurora ?? null) === (b.extras.iepAurora ?? null);

export const diferencas = (a, b) => [...CAMPOS, 'iepAurora'].filter((k) => (k === 'iepAurora'
  ? (a.extras.iepAurora ?? null) !== (b.extras.iepAurora ?? null) : a[k] !== b[k]));

/**
 * Junta o arquivo ao que está no celular. Lote igual é ignorado, novo entra, e o mesmo lote com números
 * diferentes vira um conflito para o produtor escolher (enquanto isso, fica o do celular).
 */
export function juntar(atual, doArquivo) {
  const aviarios = [...atual.aviarios];
  const troca = new Map();
  for (const a of doArquivo.aviarios) {
    const achado = aviarios.find((x) => x.id === a.id) ?? aviarios.find((x) => x.nome.toLowerCase() === a.nome.toLowerCase());
    if (achado) troca.set(a.id, achado.id); else { aviarios.push(a); troca.set(a.id, a.id); }
  }
  const lotes = [...atual.lotes];
  const conflitos = [];
  const ids = {}; // lote do arquivo → lote daqui (para as fotos)
  let novos = 0, iguais = 0;
  for (const bruto of doArquivo.lotes) {
    const lote = { ...bruto, aviarioId: troca.get(bruto.aviarioId) ?? bruto.aviarioId };
    const meu = atual.lotes.find((l) => l.id === lote.id)
      ?? atual.lotes.find((l) => lote.numero != null && l.aviarioId === lote.aviarioId && l.numero === lote.numero);
    ids[bruto.id] = meu?.id ?? lote.id;
    if (!meu) { lotes.push(lote); novos++; }
    else if (iguaisEntreSi(meu, lote)) iguais++;
    else conflitos.push({ meu, arquivo: { ...lote, id: meu.id } });
  }
  const naoExistem = { ...atual.naoExistem };
  for (const [id, numeros] of Object.entries(doArquivo.naoExistem)) {
    const meuId = troca.get(id) ?? id;
    naoExistem[meuId] = [...new Set([...(naoExistem[meuId] ?? []), ...numeros])].sort((a, b) => a - b);
  }
  const aberto = juntarAberto(atual.aberto, doArquivo.aberto, troca, atual.lotes);
  // Silos: vale o que foi mexido por último (são os mesmos três nos dois).
  const lidos = (s) => Boolean(s?.lista.some((x) => x.quando));
  // Celular novo (silos nunca lidos) sempre recebe os do arquivo.
  const maisNovo = doArquivo.silos && (!lidos(atual.silos) && lidos(doArquivo.silos) || !atual.silos || String(doArquivo.silos.atualizado ?? '') > String(atual.silos.atualizado ?? ''));
  // Modelo de luz, horário de dormir e painel: o do celular vale; o do arquivo só entra se o celular não tem.
  const ajustes = {
    ...(doArquivo.luz?.length && !atual.luz?.length && { luz: doArquivo.luz }),
    ...(doArquivo.sono && !atual.sono && { sono: doArquivo.sono }),
    ...(doArquivo.painel && !atual.painel && { painel: doArquivo.painel }),
    ...(doArquivo.notas && { notas: juntarNotas(atual.notas, doArquivo.notas) }),
  };
  return { estado: { ...atual, aviarios, lotes, naoExistem, aberto, ...ajustes, ...(maisNovo && { silos: doArquivo.silos }) }, conflitos, novos, iguais, ids };
}

/**
 * Lote em andamento: se é o mesmo nos dois, junta os dias anotados (o celular ganha). Se o celular não tem,
 * traz o do arquivo, a não ser que esse lote já tenha sido finalizado aqui.
 */
function juntarAberto(meu, outro, troca, meusLotes) {
  if (!outro) return meu ?? null;
  const dele = { ...outro, aviarioId: troca.get(outro.aviarioId) ?? outro.aviarioId };
  const mesmo = (x) => x.aviarioId === dele.aviarioId && x.dataAlojamento === dele.dataAlojamento;
  if (meu) {
    if (!mesmo(meu)) return meu;
    const entregas = [...(meu.entregas ?? [])];
    for (const e of dele.entregas ?? []) if (!entregas.some((x) => x.id === e.id)) entregas.push(e);
    return { ...dele, ...meu, mortes: { ...dele.mortes, ...meu.mortes }, pesagens: { ...dele.pesagens, ...meu.pesagens }, entregas };
  }
  const jaFinalizado = meusLotes.some((l) => l.aviarioId === dele.aviarioId && Math.abs(diasEntre(dele.dataAlojamento, l.dataAlojamento)) <= 10);
  return jaFinalizado ? null : dele;
}

/** `escolhas[i]`: 'arquivo' troca pelo do arquivo; qualquer outra coisa mantém o do celular. */
export function resolverConflitos(estado, conflitos, escolhas) {
  const trocar = new Map(conflitos.filter((_, i) => escolhas[i] === 'arquivo').map((c) => [c.meu.id, c.arquivo]));
  return { ...estado, lotes: estado.lotes.map((l) => trocar.get(l.id) ?? l) };
}

/** Dias de calendário desde o último backup; null se nunca houve. */
export function diasDesde(instanteISO, agora = new Date()) {
  if (!instanteISO) return null;
  const dia = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.max(0, Math.round((dia(agora) - dia(new Date(instanteISO))) / 86400000));
}
