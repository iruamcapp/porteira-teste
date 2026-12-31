// Guarda os arquivos do app para funcionar sem internet.
// Ao mudar qualquer arquivo do app, aumente a versão do CACHE para os celulares baixarem a nova versão.
const CACHE = 'porteira-teste-v15';
// Ferramentas de leitura de acertos (~11 MB): não entram na instalação; são guardadas na primeira importação.
const CACHE_LEITOR = 'porteira-teste-leitor-v1';
const LEITOR = /\/js\/vendor\/(tesseract|pdfjs)\//;
const ARQUIVOS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './css/estilo.css',
  './js/app.js',
  './js/versao.js',
  './js/exemplo.js',
  './js/exemplo-dados.js',
  './js/painel.js',
  './js/notas.js',
  './js/resumo-lote.js',
  './js/fotos.js',
  './js/ui/painel.js',
  './js/ui/quadros.js',
  './js/ui/lancar.js',
  './js/ui/notas.js',
  './js/ui/resumo-lote.js',
  './js/ui/mais.js',
  './js/ui/tema.js',
  './js/numeros.js',
  './js/calculo.js',
  './js/classificacao.js',
  './js/estado.js',
  './js/backup.js',
  './js/lancamento.js',
  './js/dinheiro.js', './js/estatisticas.js',
  './js/acerto.js',
  './js/leitor.js',
  './js/armazem.js',
  './js/andamento.js',
  './js/silo.js',
  './js/racao.js',
  './js/luz.js',
  './js/ui/luz.js',
  './js/tabelas.js',
  './js/ui/silos.js',
  './js/ui/desenho-silo.js',
  './js/ui/hoje.js',
  './js/ui/andamento.js',
  './js/ui/copia.js',
  './js/vendor/gsap.min.js',
  './js/ui/comum.js',
  './js/ui/lotes.js',
  './js/ui/formulario-lote.js',
  './js/ui/importacao.js',
  './js/ui/estatisticas.js',
  './js/ui/grafico.js',
  './js/ui/calculadora.js',
  './js/ui/configuracoes.js',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' busca direto do servidor, para não misturar arquivos novos com antigos do cache HTTP.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((url) => new Request(url, { cache: 'reload' })))));
});

// A versão nova espera o produtor tocar em "atualizar".
self.addEventListener('message', (e) => { if (e.data === 'atualizar') self.skipWaiting(); });

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('porteira-teste-') && n !== CACHE && n !== CACHE_LEITOR).map((n) => caches.delete(n)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (LEITOR.test(new URL(e.request.url).pathname)) {
    e.respondWith(caches.open(CACHE_LEITOR).then((c) => c.match(e.request).then((r) => r || fetch(e.request).then((resp) => {
      if (resp.ok) c.put(e.request, resp.clone());
      return resp;
    }))));
    return;
  }
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
