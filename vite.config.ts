import { defineConfig } from 'vite';

// Caminhos relativos: o app funciona na raiz e na subpasta do GitHub Pages.
// teste.html é a página que compara os rastreadores.
export default defineConfig({ base: './', build: { rolldownOptions: { input: ['index.html', 'teste.html'] } } });
