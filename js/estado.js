// Estado do app (versão 2): aviários, lotes lançados, lotes marcados "não existe", limites e preferências.
// Todas as funções devolvem um novo objeto, sem alterar o recebido.
import { lerNumero } from './numeros.js';
import { LIMITES_PADRAO, validarLimites } from './classificacao.js';
import { ehSilosValido } from './racao.js';
import { ehLuzValida, emMinutos } from './luz.js';
import { limparPainel } from './painel.js';
import { limparNotas } from './notas.js';
import { CHAVE } from './versao.js';

// A chave continua a mesma da versão 1, para achar e migrar os dados antigos do celular.
export { CHAVE };

/** Identificador único; tem alternativa para celulares antigos sem crypto.randomUUID. */
export const novoId = () => globalThis.crypto?.randomUUID?.()
  ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const novoAviario = (nome) => ({ id: novoId(), nome });
const prefsIniciais = () => ({ aviarioLotes: 'todos', aviarioEstat: 'todos', anoEstat: 'todos' });

export function estadoInicial() {
  return {
    versao: 2,
    aviarios: [novoAviario('Aviário 1')],
    lotes: [],
    naoExistem: {},
    limites: { ...LIMITES_PADRAO },
    prefs: prefsIniciais(),
  };
}

const ehObjeto = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const ehTexto = (v) => typeof v === 'string';
const positivo = (n) => Number.isFinite(n) && n > 0;
const inteiroPositivo = (n) => Number.isInteger(n) && n > 0;
const ORIGENS = ['manual', 'calculadora-antiga', 'acerto'];

export function ehLoteValido(l) {
  return ehObjeto(l)
    && ['id', 'aviarioId', 'lancadoEm', 'dataAlojamento', 'dataCarregamento'].every((k) => ehTexto(l[k]))
    && ORIGENS.includes(l.origem)
    && (l.numero === null || inteiroPositivo(l.numero))
    && ['pintos', 'entregues', 'pesoMedio', 'racaoKg', 'idade'].every((k) => positivo(l[k]))
    && (l.valorRecebido === null || Number.isFinite(l.valorRecebido))
    && ehObjeto(l.extras);
}

const ehAviariosValidos = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => ehObjeto(x) && ehTexto(x.id) && ehTexto(x.nome));

export function ehEstadoValido(obj) {
  return ehObjeto(obj)
    && obj.versao === 2
    && ehAviariosValidos(obj.aviarios)
    && Array.isArray(obj.lotes) && obj.lotes.every(ehLoteValido)
    && ehObjeto(obj.naoExistem) && Object.values(obj.naoExistem).every((v) => Array.isArray(v) && v.every(inteiroPositivo))
    && validarLimites(obj.limites) === ''
    && ehObjeto(obj.prefs) && ['aviarioLotes', 'aviarioEstat', 'anoEstat'].every((k) => ehTexto(obj.prefs[k]))
    && (obj.defeituosos === undefined || Array.isArray(obj.defeituosos))
    && (obj.aberto === undefined || obj.aberto === null || ehAbertoValido(obj.aberto))
    && (obj.silos === undefined || ehSilosValido(obj.silos))
    && (obj.luz === undefined || ehLuzValida(obj.luz))
    && (obj.sono === undefined || ehSonoValido(obj.sono));
}

const ehSonoValido = (s) => ehObjeto(s) && emMinutos(s.inicio) !== null && emMinutos(s.fim) !== null;

/** Aparência: 'auto' segue o celular. */
export const TEMAS = ['claro', 'escuro', 'auto'];

/** Programa de luz, horário de sono ou marca de carregamento estragados são descartados sem levar o resto. */
function limparExtras(obj) {
  const limpo = { ...obj };
  if (limpo.luz !== undefined && !ehLuzValida(limpo.luz)) delete limpo.luz;
  if (limpo.sono !== undefined && !ehSonoValido(limpo.sono)) delete limpo.sono;
  for (const [k, limpar] of [['painel', limparPainel], ['notas', limparNotas], ['tema', (t) => (TEMAS.includes(t) ? t : null)]]) {
    if (limpo[k] === undefined) continue;
    limpo[k] = limpar(limpo[k]);
    if (!limpo[k]) delete limpo[k];
  }
  if (ehObjeto(limpo.aberto)) {
    const aberto = { ...limpo.aberto };
    if (aberto.luz !== undefined && !ehLuzValida(aberto.luz)) delete aberto.luz;
    if (aberto.carregadoEm !== undefined && Number.isNaN(Date.parse(aberto.carregadoEm))) delete aberto.carregadoEm;
    limpo.aberto = aberto;
  }
  return limpo;
}

const ehAbertoValido = (a) => ehObjeto(a) && ehTexto(a.aviarioId) && ehTexto(a.dataAlojamento)
  && positivo(a.pintos) && ehObjeto(a.mortes)
  && (a.pesagens === undefined || ehObjeto(a.pesagens))
  && (a.entregas === undefined || (Array.isArray(a.entregas) && a.entregas.every((e) => ehObjeto(e) && positivo(e.kg))))
  && ['mortesAntes', 'racaoAntes', 'sobraInicial'].every((k) => a[k] === undefined || (Number.isFinite(a[k]) && a[k] >= 0));

/** Separa os lotes com defeito (guardados à parte, sem apagar) para os outros continuarem aparecendo. */
export function separarDefeituosos(obj) {
  if (!ehObjeto(obj) || !Array.isArray(obj.lotes)) return obj;
  obj = limparExtras(obj);
  // Lote em andamento estragado também vai para o lado, sem levar a lista junto.
  if (obj.aberto && !ehAbertoValido(obj.aberto)) obj = { ...obj, aberto: null, abertoComDefeito: obj.aberto };
  if (obj.silos !== undefined && !ehSilosValido(obj.silos)) {
    const { silos, ...resto } = obj;
    obj = { ...resto, silosComDefeito: silos };
  }
  const ruins = obj.lotes.filter((l) => !ehLoteValido(l));
  if (!ruins.length) return obj;
  return { ...obj, lotes: obj.lotes.filter(ehLoteValido), defeituosos: [...(obj.defeituosos ?? []), ...ruins] };
}

// ---------- Versão 1 (calculadora antiga): só para reconhecer e migrar ----------
const CAMPOS_RESULTADO_V1 = ['alojadas', 'entregues', 'pesoMedio', 'pesoTotal', 'consumo', 'viabilidade', 'mortalidade', 'ca', 'gmd', 'iep'];

function ehItemV1Valido(h) {
  return ehObjeto(h)
    && ehTexto(h.id) && ehTexto(h.aviarioId) && ehTexto(h.finalizadoEm)
    && ehObjeto(h.lote) && ['numero', 'dataAlojamento', 'idade'].every((k) => ehTexto(h.lote[k]))
    && positivo(lerNumero(h.lote.idade))
    && ehObjeto(h.resultado) && CAMPOS_RESULTADO_V1.every((k) => Number.isFinite(h.resultado[k]))
    && ['alojadas', 'entregues', 'pesoMedio', 'consumo'].every((k) => positivo(h.resultado[k]));
}

export function ehEstadoV1Valido(obj) {
  return ehObjeto(obj)
    && obj.versao === 1
    && ehAviariosValidos(obj.aviarios)
    && Array.isArray(obj.historico) && obj.historico.every(ehItemV1Valido)
    && validarLimites(obj.limites) === '';
}

/** Lotes finalizados na calculadora antiga viram lotes "calculadora-antiga"; lotes em andamento são descartados. */
export function migrarV1(v1) {
  const numero = (t) => (/^\d+$/.test(t.trim()) && Number(t) > 0 ? Number(t) : null);
  return {
    versao: 2,
    aviarios: v1.aviarios.map((a) => ({ id: a.id, nome: a.nome })),
    lotes: v1.historico.map((h) => ({
      id: h.id,
      aviarioId: h.aviarioId,
      origem: 'calculadora-antiga',
      lancadoEm: h.finalizadoEm,
      numero: numero(h.lote.numero),
      dataAlojamento: h.lote.dataAlojamento,
      dataCarregamento: '',
      pintos: h.resultado.alojadas,
      entregues: h.resultado.entregues,
      pesoMedio: h.resultado.pesoMedio,
      racaoKg: h.resultado.consumo,
      idade: lerNumero(h.lote.idade),
      valorRecebido: null,
      extras: {},
    })),
    naoExistem: {},
    limites: { ...v1.limites },
    prefs: { ...prefsIniciais(), aviarioLotes: ehTexto(v1.prefs?.aviarioHistorico) ? v1.prefs.aviarioHistorico : 'todos' },
  };
}

/** Guarda uma cópia do que não deu para ler, sem escrever por cima de uma cópia antiga. */
function guardarCopia(storage, bruto) {
  try {
    const base = `${CHAVE}-recuperar`;
    const antiga = storage.getItem(base);
    if (antiga === bruto) return true;
    storage.setItem(antiga ? `${base}-${Date.now()}` : base, bruto);
    return true;
  } catch { return false; }
}

/**
 * Lê o que está guardado. `problema`: 'ilegivel' quando havia algo que não dá para ler.
 * `podeGravar` false = não conseguimos guardar cópia do original, então não se pode escrever por cima.
 */
export function carregarComAviso(storage) {
  let bruto = null;
  try {
    bruto = storage.getItem(CHAVE);
    const dados = separarDefeituosos(JSON.parse(bruto));
    if (ehEstadoValido(dados)) return { estado: dados, problema: null, podeGravar: true };
    if (ehEstadoV1Valido(dados)) return { estado: migrarV1(dados), problema: null, podeGravar: true };
  } catch { /* armazenamento bloqueado ou corrompido */ }
  if (!bruto) return { estado: estadoInicial(), problema: null, podeGravar: true };
  return { estado: estadoInicial(), problema: 'ilegivel', podeGravar: guardarCopia(storage, bruto) };
}

export const carregar = (storage) => carregarComAviso(storage).estado;

/** Devolve false quando não conseguiu gravar (sem espaço ou bloqueado). */
export function salvar(storage, estado) {
  try { storage.setItem(CHAVE, JSON.stringify(estado)); return true; } catch { return false; }
}

// ---------- Aviários ----------
export function adicionarAviario(estado, nome) {
  return { ...estado, aviarios: [...estado.aviarios, novoAviario(nome)] };
}

export function renomearAviario(estado, id, nome) {
  return { ...estado, aviarios: estado.aviarios.map((a) => (a.id === id ? { ...a, nome } : a)) };
}

export function excluirAviario(estado, id) {
  const restantes = estado.aviarios.filter((a) => a.id !== id);
  // Ao excluir o último aviário: recomeça com "Aviário 1", mantendo os limites escolhidos.
  if (restantes.length === 0) {
    const { defeituosos, ultimoBackup, silos, luz, sono, painel, notas, tema } = estado;
    return { ...estadoInicial(), limites: estado.limites, ...(defeituosos && { defeituosos }), ...(ultimoBackup && { ultimoBackup }), ...(silos && { silos }), ...(luz && { luz }), ...(sono && { sono }), ...(painel && { painel }), ...(notas && { notas }), ...(tema && { tema }) };
  }
  const { [id]: _removido, ...naoExistem } = estado.naoExistem;
  const semEle = (v) => (v === id ? 'todos' : v);
  return {
    ...estado,
    aviarios: restantes,
    lotes: estado.lotes.filter((l) => l.aviarioId !== id),
    naoExistem,
    ...(estado.aberto?.aviarioId === id ? { aberto: null } : {}),
    prefs: { ...estado.prefs, aviarioLotes: semEle(estado.prefs.aviarioLotes), aviarioEstat: semEle(estado.prefs.aviarioEstat) },
  };
}

// ---------- Lotes ----------
/** Insere ou substitui pelo id. Se o número estava marcado "não existe", tira a marca. */
export function salvarLote(estado, lote) {
  const antigo = estado.lotes.find((l) => l.id === lote.id);
  // Editar não apaga a marca de "veio do acerto" nem o que foi anotado durante o lote.
  const novo = antigo ? {
    ...lote,
    ...(antigo.origem === 'acerto' ? { origem: 'acerto' } : {}),
    ...(antigo.anotado && !lote.anotado ? { anotado: antigo.anotado } : {}),
    ...(antigo.aviarioAcerto && !lote.aviarioAcerto ? { aviarioAcerto: antigo.aviarioAcerto } : {}),
  } : lote;
  const lotes = antigo ? estado.lotes.map((l) => (l.id === lote.id ? novo : l)) : [...estado.lotes, novo];
  const marcados = estado.naoExistem[lote.aviarioId];
  const naoExistem = marcados?.includes(lote.numero)
    ? { ...estado.naoExistem, [lote.aviarioId]: marcados.filter((n) => n !== lote.numero) }
    : estado.naoExistem;
  return { ...estado, lotes, naoExistem };
}

export const acharDuplicado = (estado, aviarioId, numero, ignorarId) =>
  estado.lotes.find((l) => l.aviarioId === aviarioId && l.numero === numero && l.id !== ignorarId);

export const excluirLote = (estado, id) => ({ ...estado, lotes: estado.lotes.filter((l) => l.id !== id) });

export function marcarNaoExiste(estado, aviarioId, numero) {
  const atuais = estado.naoExistem[aviarioId] ?? [];
  if (atuais.includes(numero)) return estado;
  return { ...estado, naoExistem: { ...estado.naoExistem, [aviarioId]: [...atuais, numero].sort((a, b) => a - b) } };
}

/** Mais novo primeiro: data de carregamento (ou de lançamento, se faltar), depois número. */
export function listarLotes(estado, filtroAviario) {
  const data = (l) => l.dataCarregamento || l.lancadoEm.slice(0, 10);
  return estado.lotes
    .filter((l) => filtroAviario === 'todos' || l.aviarioId === filtroAviario)
    .sort((a, b) => data(b).localeCompare(data(a)) || (b.numero ?? 0) - (a.numero ?? 0) || b.lancadoEm.localeCompare(a.lancadoEm));
}

/** Número sugerido para o próximo lote do aviário (o maior + 1), ou '' se ainda não há lotes numerados. */
export function proximoNumero(estado, aviarioId) {
  const nums = estado.lotes.filter((l) => l.aviarioId === aviarioId && l.numero != null).map((l) => l.numero);
  return nums.length ? String(Math.max(...nums) + 1) : '';
}
