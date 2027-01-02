// Aba Configurações: aviários e cópia de segurança.
import { el, campo, confirmar, dataBR } from './comum.js';
import { adicionarAviario, renomearAviario, excluirAviario } from '../estado.js';
import { usarLuz } from './andamento.js';
import { lerBackup, juntar, resolverConflitos, diferencas } from '../backup.js';
import { mandarCopia, salvarArquivo } from './copia.js';
import { trazerFotos, apagarFoto } from '../fotos.js';
import { editorLuz } from './luz.js';
import { copiarPrograma } from '../luz.js';
import { SONO_PADRAO } from '../racao.js';

let rascunhoLuz = null; // modelo de luz sendo editado, ainda não salvo
let baseLuz = null; // modelo gravado quando o rascunho começou

export function desenhar(container, app) {
  container.replaceChildren(
    el('h1', {}, 'Ajustes'),
    el('div', { class: 'painel' }, secaoAparencia(app), secaoAviarios(app), secaoSilos(app), secaoLuz(app), secaoSono(app), secaoBackup(app)),
  );
}

function secaoAparencia(app) {
  const tema = app.estado.tema ?? 'auto';
  return el('section', { class: 'card' },
    el('h2', {}, 'Aparência'),
    el('div', { class: 'segmentos tres', role: 'group', 'aria-label': 'Aparência' },
      [['claro', 'Claro'], ['escuro', 'Escuro'], ['auto', 'Seguir o celular']].map(([v, nome]) => el('button', {
        type: 'button', 'aria-pressed': String(v === tema), onclick: () => app.alterar((e) => ({ ...e, tema: v })),
      }, nome))));
}

function secaoAviarios(app) {
  const { estado } = app;
  const erro = el('p', { class: 'erro' });

  const problemaNoNome = (nome, ignorarId) => {
    if (!nome) return 'Digite o nome do aviário.';
    if (estado.aviarios.some((a) => a.id !== ignorarId && a.nome.toLowerCase() === nome.toLowerCase())) return 'Já existe um aviário com esse nome.';
    return '';
  };

  const novo = el('input', { type: 'text', id: 'c-novo-aviario', autocomplete: 'off', placeholder: `Ex.: Aviário ${estado.aviarios.length + 1}` });
  const adicionar = () => {
    const nome = novo.value.trim();
    const problema = problemaNoNome(nome);
    if (problema) { erro.textContent = problema; novo.focus(); return; }
    app.alterar((e) => adicionarAviario(e, nome));
    app.avisar(`${nome} adicionado.`);
  };
  novo.addEventListener('keydown', (e) => { if (e.key === 'Enter') adicionar(); });

  const linha = (a) => el('li', {},
    el('span', {}, a.nome),
    el('button', {
      type: 'button', class: 'pequeno',
      onclick: () => {
        const nome = window.prompt('Novo nome do aviário:', a.nome)?.trim();
        if (nome == null || nome === a.nome) return;
        const problema = problemaNoNome(nome, a.id);
        if (problema) { erro.textContent = problema; return; }
        app.alterar((e) => renomearAviario(e, a.id, nome));
      },
    }, 'Renomear'),
    el('button', {
      type: 'button', class: 'pequeno perigo',
      onclick: () => {
        if (!confirmar(`Excluir o ${a.nome}? Todos os lotes dele serão apagados.`)) return;
        const fotos = app.estado.lotes.filter((l) => l.aviarioId === a.id).map((l) => l.id);
        app.alterar((e) => excluirAviario(e, a.id));
        fotos.forEach(apagarFoto);
        app.avisar(`${a.nome} excluído.`);
      },
    }, 'Excluir'));

  return el('section', { class: 'card' },
    el('h2', {}, 'Aviários'),
    el('ul', { class: 'lista-aviarios' }, estado.aviarios.map(linha)),
    el('label', { for: 'c-novo-aviario' }, 'Adicionar aviário'),
    el('div', { class: 'linha-add' }, novo, el('button', { type: 'button', class: 'primario', onclick: adicionar }, 'Adicionar')),
    erro);
}

const secaoSilos = (app) => el('section', { class: 'card' },
  el('h2', {}, 'Silos'),
  el('p', { class: 'dica', style: 'margin:0 0 12px' }, 'Nome, ordem, tamanho, anéis e quanto cabe.'),
  el('button', { type: 'button', class: 'largo', onclick: () => app.irPara('silos', { tela: 'editar' }) }, 'Editar silos'));

function secaoLuz(app) {
  const secao = el('section', { class: 'card' });
  // Se o modelo gravado mudou por fora (backup trazido, outra janela), o rascunho velho não vale mais.
  const gravado = JSON.stringify(app.estado.luz ?? []);
  if (gravado !== baseLuz) { rascunhoLuz = null; baseLuz = gravado; }
  const redesenhar = () => {
    rascunhoLuz ??= copiarPrograma(app.estado.luz);
    secao.replaceChildren(el('h2', {}, 'Programa de luz (modelo)'),
      el('p', { class: 'dica' }, 'Vale para o lote em andamento e para os próximos. Dia 1 é o dia do alojamento.'),
      editorLuz(rascunhoLuz, app.estado.luz, redesenhar, (linhas) => {
        rascunhoLuz = null;
        // O lote em andamento também usa, a não ser que tenha um programa só dele (aí pergunta).
        const { aberto, luz: velho } = app.estado;
        const igual = (a, b) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
        const mudaOLote = Boolean(aberto) && !aberto.carregadoEm && linhas.length > 0 && !igual(aberto.luz, linhas)
          && (!aberto.luz?.length || igual(aberto.luz, velho) || confirmar('O lote em andamento tem um programa de luz só dele. Usar este novo também nele?'));
        app.alterar((e) => ({ ...(mudaOLote ? usarLuz(e, copiarPrograma(linhas)) : e), luz: linhas }));
        app.avisar(mudaOLote ? 'Programa salvo. Já vale no lote atual.' : 'Modelo de luz salvo.');
      }));
  };
  redesenhar();
  return secao;
}

function secaoSono(app) {
  const sono = app.estado.sono ?? SONO_PADRAO;
  const hora = (chave, id) => el('input', {
    type: 'time', id, value: sono[chave],
    onchange: (e) => {
      if (!e.target.value) return;
      app.alterar((s) => ({ ...s, sono: { ...(s.sono ?? SONO_PADRAO), [chave]: e.target.value } }), false);
      app.avisar('Horário de dormir salvo.');
    },
  });
  return el('section', { class: 'card' },
    el('h2', {}, 'Horário de dormir'),
    el('p', { class: 'dica' }, 'Se o silo for secar nesse horário, o lembrete da agenda vai para as 22 h, antes de deitar.'),
    el('div', { class: 'duas' }, campo('Durmo às', hora('inicio', 'c-sono-inicio')), campo('Acordo às', hora('fim', 'c-sono-fim'))));
}

function secaoBackup(app) {
  const erro = el('p', { class: 'erro', role: 'alert' });
  const escolhas = el('div');
  const arquivo = el('input', { type: 'file', accept: '.txt,.json,text/plain,application/json', hidden: true, id: 'c-backup' });

  arquivo.addEventListener('change', async () => {
    const f = arquivo.files[0];
    arquivo.value = '';
    erro.textContent = '';
    if (!f) return;
    let lido;
    try {
      lido = lerBackup(await f.text());
    } catch (e) {
      erro.textContent = e.message;
      return;
    }
    const r = juntar(app.estado, lido.estado);
    const deFora = lido.deFora ? ` ${lido.deFora} lote(s) com defeito no arquivo ficaram de fora.` : '';
    const resumo = `${r.novos} lote(s) novo(s), ${r.iguais} já estavam no celular.${deFora}`;
    const concluir = async (marcadas) => {
      await trazerFotos(lido.fotos, r.ids).catch(() => {});
      // Junta de novo na hora de gravar, sobre o que estiver guardado.
      app.alterar((e) => { const j = juntar(e, lido.estado); return resolverConflitos(j.estado, j.conflitos, marcadas); });
      app.avisar('Backup juntado.');
      window.alert(`Pronto: ${resumo}`);
    };
    if (!r.conflitos.length) { concluir([]); return; }
    const marcadas = r.conflitos.map(() => 'celular');
    escolhas.replaceChildren(
      el('p', {}, el('strong', {}, `${r.conflitos.length} lote(s) estão diferentes no arquivo. Escolha qual vale.`)),
      el('p', { class: 'dica' }, resumo),
      ...r.conflitos.map((c, i) => {
        const opcao = (valor, rotulo, lote) => el('label', { class: 'opcao' },
          el('input', { type: 'radio', name: `conflito-${i}`, checked: valor === 'celular', onchange: () => { marcadas[i] = valor; } }),
          el('span', {}, el('strong', {}, rotulo), diferencas(c.meu, c.arquivo).map((k) => el('span', {}, `${ROTULOS[k]}: ${mostrar(k, lote)}`))));
        return el('fieldset', { class: 'conflito' }, el('legend', {}, `Lote ${c.meu.numero ?? '?'}`),
          opcao('celular', 'Do celular', c.meu), opcao('arquivo', 'Do arquivo', c.arquivo));
      }),
      el('div', { class: 'botoes' },
        el('button', { type: 'button', onclick: () => escolhas.replaceChildren() }, 'Cancelar'),
        el('button', { type: 'button', class: 'primario', onclick: () => concluir(marcadas) }, 'Juntar')));
  });

  return el('section', { class: 'card' },
    el('h2', {}, 'Cópia de segurança'),
    el('p', { class: 'dica', style: 'margin:0 0 12px' }, 'Os dados ficam neste celular. Mande uma cópia para o Drive de vez em quando: vão os lotes com a foto do acerto, os silos, as abas do painel (celular e computador), as notas, as tarefas e as compras. Salve sempre na mesma pasta do Drive: "Porteira backup". Trazer uma cópia junta com o que já está aqui, sem apagar.'),
    el('button', { type: 'button', class: 'primario largo', onclick: () => mandarCopia(app) }, 'Mandar cópia pro Drive'),
    el('div', { class: 'botoes', style: 'margin-top:10px' },
      el('button', { type: 'button', onclick: () => salvarArquivo(app) }, 'Salvar no celular'),
      el('button', { type: 'button', onclick: () => arquivo.click() }, 'Trazer uma cópia')),
    arquivo,
    erro,
    escolhas);
}

const ROTULOS = {
  numero: 'Número', dataAlojamento: 'Alojamento', dataCarregamento: 'Carregamento', pintos: 'Pintos', entregues: 'Entregues',
  pesoMedio: 'Peso médio', racaoKg: 'Ração', idade: 'Idade', valorRecebido: 'Valor', iepAurora: 'IEP da Aurora',
};

function mostrar(k, lote) {
  const v = k === 'iepAurora' ? lote.extras.iepAurora : lote[k];
  if (v == null || v === '') return '—';
  if (k === 'dataAlojamento' || k === 'dataCarregamento') return dataBR(v);
  return typeof v === 'number' ? v.toLocaleString('pt-BR') : v;
}
