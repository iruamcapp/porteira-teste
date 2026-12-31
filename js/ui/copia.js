// Cópia de segurança pelo "compartilhar" do celular (o produtor escolhe o Drive). Sem login em lugar nenhum.
import { el } from './comum.js';
import { exportarBackup, NOME_BACKUP } from '../backup.js';
import { fotosDosLotes } from '../fotos.js';

const conteudo = async (app) => exportarBackup(app.estado, await fotosDosLotes(app.estado.lotes));

const marcarFeito = (app) => app.alterar((e) => ({ ...e, ultimoBackup: new Date().toISOString() }), ['painel', 'lotes', 'configuracoes'].includes(app.aba));

export async function salvarArquivo(app) {
  const url = URL.createObjectURL(new Blob([await conteudo(app)], { type: 'text/plain' }));
  const a = el('a', { href: url, download: NOME_BACKUP });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  marcarFeito(app);
  app.avisar('Cópia salva nos downloads do celular.');
}

export async function mandarCopia(app) {
  const arquivo = new File([await conteudo(app)], NOME_BACKUP, { type: 'text/plain' });
  if (!navigator.canShare?.({ files: [arquivo] })) { salvarArquivo(app); return; }
  try {
    await navigator.share({ files: [arquivo], title: 'Porteira backup' });
  } catch (e) {
    if (e.name !== 'AbortError') salvarArquivo(app); // desistiu: não conta como feito
    return;
  }
  marcarFeito(app);
}

/** Pergunta depois de salvar um lote. Fica embaixo da tela e não trava nada. */
export function oferecerCopia(app) {
  document.querySelector('.oferta-copia')?.remove();
  const caixa = el('div', { class: 'oferta-copia', role: 'dialog', 'aria-label': 'Cópia de segurança' },
    el('p', {}, el('strong', {}, 'Mandar cópia pro Drive?'), ' Salve na pasta "Porteira backup".'),
    el('div', { class: 'botoes' },
      el('button', { type: 'button', onclick: () => caixa.remove() }, 'Agora não'),
      el('button', { type: 'button', class: 'primario', onclick: () => { caixa.remove(); mandarCopia(app); } }, 'Mandar cópia')));
  document.body.append(caixa);
}
