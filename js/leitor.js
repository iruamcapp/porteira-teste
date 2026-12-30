// Lê o texto de acertos em PDF ou imagem, no próprio aparelho (nada é enviado para fora).
// PDF com texto: PDF.js tira o texto direto (rápido e exato). Imagem, ou PDF que é só imagem:
// leitura de texto com o Tesseract (português). As ferramentas ficam em js/vendor/ e só carregam aqui.
const VENDOR = new URL('./vendor/', import.meta.url).href;
const ERRO_REDE = 'Na primeira vez, a importação precisa de internet para baixar a ferramenta de leitura. Conecte-se e tente de novo.';

let tesseract = null; // { worker, aoProgredir }
let pdfjs = null;

function carregarScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(ERRO_REDE));
    document.head.append(s);
  });
}

async function obterTesseract() {
  if (tesseract) return tesseract;
  if (!window.Tesseract) await carregarScript(`${VENDOR}tesseract/tesseract.min.js`);
  const estado = { aoProgredir: () => {} };
  try {
    estado.worker = await window.Tesseract.createWorker('por', 1, {
      workerPath: `${VENDOR}tesseract/worker.min.js`,
      workerBlobURL: false, // carrega o arquivo de verdade, para o service worker guardá-lo e funcionar sem internet
      corePath: `${VENDOR}tesseract/core`, // escolhe sozinho a versão com ou sem SIMD
      langPath: `${VENDOR}tesseract/lang`,
      gzip: true,
      logger: (m) => { if (m.status === 'recognizing text') estado.aoProgredir(m.progress); },
    });
    // Mantém os espaços entre as colunas do acerto e lê o print como se fosse uma página escaneada.
    await estado.worker.setParameters({ preserve_interword_spaces: '1', user_defined_dpi: '300' });
  } catch {
    throw new Error(ERRO_REDE);
  }
  tesseract = estado;
  return tesseract;
}

async function obterPdfjs() {
  if (pdfjs) return pdfjs;
  try {
    pdfjs = await import(`${VENDOR}pdfjs/pdf.min.mjs`);
  } catch {
    throw new Error(ERRO_REDE);
  }
  pdfjs.GlobalWorkerOptions.workerSrc = `${VENDOR}pdfjs/pdf.worker.min.mjs`;
  return pdfjs;
}

/**
 * Prepara a imagem para a leitura (o mesmo que tools/conferir-acertos.js mede nos acertos reais):
 * aumenta até ~2400 px de largura (no máximo 3×), deixa em tons de cinza e estica o contraste.
 * Com isso a leitura dos 24 acertos de teste foi de 82% para 97% dos números certos.
 */
async function prepararImagem(fonte) {
  const bitmap = fonte instanceof HTMLCanvasElement ? fonte : await createImageBitmap(fonte);
  // Aumenta print pequeno (até 3×) e reduz foto grande de câmera, que pesa na memória do celular.
  const escala = Math.min(3, 2400 / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = img.data;
  let min = 255, max = 0;
  for (let i = 0; i < px.length; i += 4) {
    const cinza = Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
    px[i] = cinza;
    if (cinza < min) min = cinza;
    if (cinza > max) max = cinza;
  }
  const faixa = Math.max(1, max - min);
  for (let i = 0; i < px.length; i += 4) {
    const v = Math.round(((px[i] - min) * 255) / faixa);
    px[i] = v; px[i + 1] = v; px[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  bitmap.close?.();
  return canvas;
}

/** Foto grande de câmera: reduz antes de ler e de guardar. Print comum passa como está. */
async function reduzirFoto(arquivo) {
  const bitmap = await createImageBitmap(arquivo);
  if (bitmap.width <= 2400) { bitmap.close?.(); return arquivo; }
  const canvas = document.createElement('canvas');
  canvas.width = 2400;
  canvas.height = Math.round((bitmap.height * 2400) / bitmap.width);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? arquivo), 'image/jpeg', 0.9));
}

/**
 * Lê a imagem duas vezes: preparada (aumentada, cinza, contraste) e como veio. Cada leitura erra em lugares
 * diferentes; juntando as duas (acerto.js: juntarLeituras), a leitura dos 24 acertos de teste foi a 98%,
 * e onde as duas discordam o número fica marcado para conferir. Devolve [texto1, texto2].
 */
async function lerImagem(imagem, aoProgredir) {
  const t = await obterTesseract();
  t.aoProgredir = (p) => aoProgredir(p / 2);
  const primeira = (await t.worker.recognize(await prepararImagem(imagem))).data.text;
  t.aoProgredir = (p) => aoProgredir(0.5 + p / 2);
  const segunda = (await t.worker.recognize(imagem)).data.text;
  aoProgredir(1);
  return [primeira, segunda];
}

/** Monta as linhas do texto de uma página de PDF pela posição de cada pedaço (de cima para baixo, da esquerda para a direita). */
function linhasDoPdf(conteudo) {
  const linhas = [];
  for (const item of conteudo.items) {
    if (!item.str?.trim()) continue;
    const [x, y] = [item.transform[4], item.transform[5]];
    let linha = linhas.find((l) => Math.abs(l.y - y) < 3);
    if (!linha) { linha = { y, partes: [] }; linhas.push(linha); }
    linha.partes.push({ x, s: item.str });
  }
  return linhas.sort((a, b) => b.y - a.y).map((l) => l.partes.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ')).join('\n');
}

async function desenharPagina(pagina, escala) {
  const vista = pagina.getViewport({ scale: escala });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(vista.width);
  canvas.height = Math.ceil(vista.height);
  // intent 'print': desenha de uma vez, sem esperar a tela estar visível (a leitura continua com a tela bloqueada).
  await pagina.render({ canvasContext: canvas.getContext('2d'), viewport: vista, intent: 'print' }).promise;
  return canvas;
}

const blobDoCanvas = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));

/**
 * Lê um arquivo e devolve um item por acerto encontrado: [{ texto, texto2, imagem (Blob), imagemURL }].
 * Um PDF pode ter várias páginas; só entram as que parecem acerto ("Fechamento do lote").
 * `aoProgredir(0..1)` recebe o andamento da leitura deste arquivo.
 */
export async function lerArquivo(arquivo, aoProgredir = () => {}) {
  const ehPdf = arquivo.type === 'application/pdf' || /\.pdf$/i.test(arquivo.name);
  if (!ehPdf) {
    const imagem = await reduzirFoto(arquivo);
    const [texto, texto2] = await lerImagem(imagem, aoProgredir);
    return [{ texto, texto2, imagem, imagemURL: URL.createObjectURL(imagem) }];
  }
  const lib = await obterPdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) }).promise;
  const achados = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n);
    let texto = linhasDoPdf(await pagina.getTextContent());
    const temTexto = texto.replace(/\s/g, '').length > 200;
    if (temTexto && !/fechamento do lote/i.test(texto)) { aoProgredir(n / doc.numPages); continue; }
    const canvas = await desenharPagina(pagina, temTexto ? 1.5 : 2.5);
    let texto2 = null;
    if (!temTexto) [texto, texto2] = await lerImagem(canvas, (p) => aoProgredir((n - 1 + p) / doc.numPages));
    if (temTexto || /fechamento do lote/i.test(texto) || doc.numPages === 1) { const imagem = await blobDoCanvas(canvas); achados.push({ texto, texto2, imagem, imagemURL: URL.createObjectURL(imagem) }); }
    aoProgredir(n / doc.numPages);
  }
  await doc.destroy();
  return achados;
}

/** Libera a memória da leitura de imagem ao terminar a importação. */
export async function encerrarLeitor() {
  if (tesseract) { await tesseract.worker.terminate(); tesseract = null; }
}
