#!/usr/bin/env node
/**
 * Vérifie que chaque module de `src/lib/i18n/messages/*.ts` a exactement les mêmes clés en FR et en EN,
 * et que les paramètres `{x}` de chaque texte sont les mêmes dans les deux langues.
 *
 * Usage : `npm run check:i18n` (Node ≥ 22.18, qui exécute le TypeScript sans compilation).
 * Option `--unused` : liste aussi les clés dont le chemin complet n'apparaît nulle part dans `src/`
 * (indicatif seulement : les clés calculées à l'exécution, `t(\`x.${y}\`)`, y figurent à tort).
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = join(root, 'src/lib/i18n/messages');
const LOCALES = ['fr', 'en'];

function flatten(prefix, tree, out) {
	for (const [key, value] of Object.entries(tree ?? {})) {
		const path = prefix ? `${prefix}.${key}` : key;
		if (typeof value === 'string') out.set(path, value);
		else flatten(path, value, out);
	}
	return out;
}

const params = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

let errors = 0;
const allKeys = [];
const files = (await readdir(dir)).filter((f) => f.endsWith('.ts')).sort();

for (const file of files) {
	const name = file.replace(/\.ts$/, '');
	const mod = (await import(pathToFileURL(join(dir, file)).href)).default;
	if (!mod) {
		console.error(`✗ ${file} : export par défaut manquant`);
		errors++;
		continue;
	}
	const [fr, en] = LOCALES.map((l) => flatten('', mod[l], new Map()));
	const problems = [];
	for (const k of fr.keys()) if (!en.has(k)) problems.push(`absente en EN : ${name}.${k}`);
	for (const k of en.keys()) if (!fr.has(k)) problems.push(`absente en FR : ${name}.${k}`);
	for (const [k, v] of fr) {
		if (!en.has(k)) continue;
		if (params(v) !== params(en.get(k))) problems.push(`paramètres différents : ${name}.${k} (FR {${params(v)}} / EN {${params(en.get(k))}})`);
		if (!v.trim() !== !en.get(k).trim()) problems.push(`texte vide dans une seule langue : ${name}.${k}`);
	}
	for (const k of fr.keys()) allKeys.push(`${name}.${k}`);
	if (problems.length) {
		errors += problems.length;
		console.error(`✗ ${file}`);
		for (const p of problems) console.error(`    ${p}`);
	} else {
		console.log(`✓ ${file} (${fr.size} clés)`);
	}
}

if (process.argv.includes('--unused')) {
	const sources = [];
	async function walk(d) {
		for (const entry of await readdir(d, { withFileTypes: true })) {
			const p = join(d, entry.name);
			if (entry.isDirectory()) await walk(p);
			else if (/\.(svelte|ts|js)$/.test(entry.name) && !p.startsWith(dir)) {
				// Préfixes en constante (`const P = 'module.section'` puis `${P}.clé`) : on les remplace.
				let text = await readFile(p, 'utf8');
				for (const [, name, prefix] of text.matchAll(/const (\w+) = '([\w-]+(?:\.[\w-]+)*)';/g)) {
					text = text.replaceAll(`\${${name}}.`, `${prefix}.`);
				}
				sources.push(text);
			}
		}
	}
	await walk(join(root, 'src'));
	const haystack = sources.join('\n');
	const PLURAL = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
	/** Utilisée si un suffixe d'au moins deux segments apparaît tel quel, ou si un parent est suivi de `.${`. */
	function used(key) {
		let parts = key.split('.');
		if (PLURAL.has(parts.at(-1))) parts = parts.slice(0, -1);
		for (let i = 0; i <= parts.length - 2; i++) {
			const tail = parts.slice(i).join('.');
			if (haystack.includes(`'${tail}'`) || haystack.includes(`\`${tail}\``) || haystack.includes(`.${tail}'`) || haystack.includes(`.${tail}\``)) return true;
		}
		for (let end = parts.length - 1; end >= 1; end--) {
			for (let i = 0; i < end; i++) {
				const parent = parts.slice(i, end).join('.');
				if (haystack.includes(`${parent}.\${`)) return true;
			}
		}
		return false;
	}
	const unused = allKeys.filter((k) => !used(k));
	console.log(`\n${unused.length} clé(s) sans référence littérale (à vérifier, certaines sont calculées) :`);
	for (const k of unused) console.log(`    ${k}`);
}

console.log(errors ? `\n${errors} problème(s) dans ${relative(root, dir)}` : `\nFR et EN identiques dans ${files.length} modules.`);
process.exit(errors ? 1 : 0);
