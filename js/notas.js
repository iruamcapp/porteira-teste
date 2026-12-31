// Notas: { texto, tarefas: [{ id, texto, feita, naoDeu?, dia?, hora? }], compras: [{ id, texto, qtd, ok }] }.
// `dia` é AAAA-MM-DD e `hora` HH:MM; os dois podem faltar. Tarefa sem feita nem naoDeu está pendente.
export const notasDe = (estado) => ({ texto: '', tarefas: [], compras: [], ...estado.notas });
export const situacaoTarefa = (t) => (t.feita ? 'feita' : t.naoDeu ? 'nao' : 'pend');
export const pendentes = (notas) => notas.tarefas.filter((t) => situacaoTarefa(t) === 'pend');
export const faltaComprar = (notas) => notas.compras.filter((c) => !c.ok);

const mudar = (estado, fn) => ({ ...estado, notas: fn(notasDe(estado)) });
const trocar = (chave, id, fn) => (n) => ({ ...n, [chave]: n[chave].map((x) => (x.id === id ? fn(x) : x)) });
const DIA = /^\d{4}-\d{2}-\d{2}$/, HORA = /^\d{2}:\d{2}$/;

export const escreverNotas = (estado, texto) => mudar(estado, (n) => ({ ...n, texto }));

export function adicionarTarefa(estado, id, texto, { dia = '', hora = '' } = {}) {
  const limpo = texto.trim().slice(0, 80);
  const quando = { ...(DIA.test(dia) && { dia }), ...(DIA.test(dia) && HORA.test(hora) && { hora }) };
  return limpo ? mudar(estado, (n) => ({ ...n, tarefas: [...n.tarefas, { id, texto: limpo, feita: false, ...quando }] })) : estado;
}
const marcar = (t, situacao) => { const { naoDeu, ...resto } = t; return { ...resto, feita: situacao === 'feita', ...(situacao === 'nao' && { naoDeu: true }) }; };
export const alternarTarefa = (estado, id) => mudar(estado, trocar('tarefas', id, (t) => marcar(t, t.feita ? 'pend' : 'feita')));
/** Pendente → Feita → Não deu → Pendente. */
export const girarTarefa = (estado, id) => mudar(estado, trocar('tarefas', id, (t) => marcar(t, { pend: 'feita', feita: 'nao', nao: 'pend' }[situacaoTarefa(t)])));
export const apagarTarefa = (estado, id) => mudar(estado, (n) => ({ ...n, tarefas: n.tarefas.filter((t) => t.id !== id) }));

/** Pendentes primeiro (por dia e hora; sem dia no fim), depois as resolvidas, da mais nova para a mais velha. */
export function emOrdem(tarefas) {
  const chave = (t) => `${t.dia ?? '9999'} ${t.hora ?? '99'}`;
  const abertas = tarefas.filter((t) => situacaoTarefa(t) === 'pend').sort((a, b) => chave(a).localeCompare(chave(b)));
  const resto = tarefas.filter((t) => situacaoTarefa(t) !== 'pend').sort((a, b) => (b.dia ?? '').localeCompare(a.dia ?? ''));
  return [...abertas, ...resto];
}
/** Pendente com o dia (e a hora, se tiver) já passado. `agora`: { dia, hora }. */
export const atrasada = (t, agora) => situacaoTarefa(t) === 'pend' && Boolean(t.dia)
  && (t.dia < agora.dia || (t.dia === agora.dia && Boolean(t.hora) && t.hora < agora.hora));

export function adicionarCompra(estado, id, texto, qtd = '') {
  const limpo = texto.trim().slice(0, 60);
  return limpo ? mudar(estado, (n) => ({ ...n, compras: [...n.compras, { id, texto: limpo, qtd: qtd.trim().slice(0, 20), ok: false }] })) : estado;
}
export const alternarCompra = (estado, id) => mudar(estado, trocar('compras', id, (c) => ({ ...c, ok: !c.ok })));
export const apagarCompra = (estado, id) => mudar(estado, (n) => ({ ...n, compras: n.compras.filter((c) => c.id !== id) }));
export const tirarCompradas = (estado) => mudar(estado, (n) => ({ ...n, compras: n.compras.filter((c) => !c.ok) }));

/** Guarda o que presta de um dado estragado; null se não há nada. Campos a mais (de versões futuras) ficam. */
export function limparNotas(n) {
  if (!n || typeof n !== 'object' || Array.isArray(n)) return null;
  const bons = (lista) => (Array.isArray(lista) ? lista : []).filter((t) => t && typeof t.id === 'string' && typeof t.texto === 'string');
  const tarefas = bons(n.tarefas).map(({ dia, hora, ...t }) => ({ ...t, feita: t.feita === true, ...(DIA.test(dia) && { dia }), ...(DIA.test(dia) && HORA.test(hora) && { hora }) }));
  return {
    ...n, texto: typeof n.texto === 'string' ? n.texto : '', tarefas,
    ...(n.compras !== undefined && { compras: bons(n.compras).map((c) => ({ ...c, qtd: typeof c.qtd === 'string' ? c.qtd : '', ok: c.ok === true })) }),
  };
}

/** Backup: o do celular vale; do arquivo entram as tarefas e compras que faltam e o texto, se aqui está em branco. */
export function juntarNotas(minhas, outras) {
  if (!outras) return minhas;
  if (!minhas) return outras;
  const mais = (chave) => [...(minhas[chave] ?? []), ...(outras[chave] ?? []).filter((t) => !(minhas[chave] ?? []).some((x) => x.id === t.id))];
  return {
    ...outras, ...minhas, texto: minhas.texto.trim() ? minhas.texto : outras.texto, tarefas: mais('tarefas'),
    ...((minhas.compras || outras.compras) && { compras: mais('compras') }),
  };
}
