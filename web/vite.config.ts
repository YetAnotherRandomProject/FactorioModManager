import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Mode runes forcé pour tout le projet (hors dépendances). Inutile à partir de Svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// SPA : toutes les routes retombent sur index.html, servi par fmm-server (rust-embed).
			adapter: adapter({
				pages: 'build',
				assets: 'build',
				fallback: 'index.html',
				precompress: false,
				strict: true
			})
		})
	],
	server: {
		// En dev, l'API est celle d'un fmm-server local (docker run -p 8080:8080).
		// Sans serveur, l'interface reste en mode maquette.
		proxy: {
			'/api': 'http://localhost:8080'
		}
	}
});
