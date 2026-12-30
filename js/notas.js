// Anotações e tarefas simples: { texto, tarefas: [{ id, texto, feita }] }.
export const notasDe = (estado) => estado.notas ?? { texto: '', tarefas: [] };
export const pendentes = (notas) => notas.tarefas.filter((t) => !t.feita);

const mudar = (estado, fn) => ({ ...estado, notas: fn(notasDe(estado)) });
export const escreverNotas = (estado, texto) => mudar(estado, (n) => ({ ...n, texto }));
export function adicionarTarefa(estado, id, texto) {
  const limpo = texto.trim().slice(0, 80);
  return limpo ? mudar(estado, (n) => ({ ...n, tarefas: [...n.tarefas, { id, texto: limpo, feita: false }] })) : estado;
}
export const alternarTarefa = (estado, id) => mudar(estado, (n) => ({ ...n, tarefas: n.tarefas.map((t) => (t.id === id ? { ...t, feita: !t.feita } : t)) }));
export const apagarTarefa = (estado, id) => mudar(estado, (n) => ({ ...n, tarefas: n.tarefas.filter((t) => t.id !== id) }));

/** Guarda o que presta de um dado estragado; null se não há nada. Campos a mais (de versões futuras) ficam. */
export function limparNotas(n) {
  if (!n || typeof n !== 'object' || Array.isArray(n)) return null;
  const tarefas = (Array.isArray(n.tarefas) ? n.tarefas : []).filter((t) => t && typeof t.id === 'string' && typeof t.texto === 'string');
  return { ...n, texto: typeof n.texto === 'string' ? n.texto : '', tarefas: tarefas.map((t) => ({ ...t, feita: t.feita === true })) };
}

/** Backup: o do celular vale; do arquivo entram as tarefas que faltam e o texto, se aqui está em branco. */
export function juntarNotas(minhas, outras) {
  if (!outras) return minhas;
  if (!minhas) return outras;
  return { ...outras, ...minhas, texto: minhas.texto.trim() ? minhas.texto : outras.texto, tarefas: [...minhas.tarefas, ...outras.tarefas.filter((t) => !minhas.tarefas.some((x) => x.id === t.id))] };
}
