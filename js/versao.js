// Nomes do que este app guarda no aparelho. Todos os apps em iruamcapp.github.io dividem o mesmo armazenamento:
// a versão de teste precisa de nomes próprios para nunca tocar nos dados do app principal.
// A cópia de teste é montada por tools/montar-teste.js, que troca só este arquivo, o sw.js, o index.html e o manifesto.
export const TESTE = true;
export const CHAVE = 'porteira-teste-v1';
export const BANCO = 'porteira-teste';
// Sempre o mesmo nome, para dar para achar (e depois vigiar) a cópia mais nova no Drive.
// .txt porque o "compartilhar" do celular não aceita arquivo .json.
export const NOME_BACKUP = 'Porteira TESTE backup.txt';
