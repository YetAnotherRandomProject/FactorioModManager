/**
 * État simulé des écrans Modpacks et Mises à jour : copie modifiable des packs, de leurs
 * révisions et des propositions de la nuit (`core.ts` reste en lecture seule).
 * Partagé par /modpacks, /modpacks/[id] et /updates.
 */
import { PACKS, SAVES, UPDATE_PROPOSALS } from '#lib/mock/core.ts';
import { audit } from '#lib/mock/audit.svelte.ts';
import { defaultStopMessage, server } from '#lib/mock/instance.svelte.ts';
import { jobs } from '#lib/mock/jobs.svelte.ts';
import {
	type ChangesPreview,
	type PackRow,
	type RevisionRecord,
	buildRows,
	computePreview,
	diffMods,
	fileFor,
	freshProposals,
	initialRevisions,
	packEntry,
	versionOption
} from '#lib/mock/modpacks-majs.ts';
import { settingsApi } from '#lib/mock/parametres-comptes.ts';
import { session } from '#lib/mock/session.svelte.ts';
import type { Branch, I18nMessage, ModFile, Pack, PackMod, Save, UpdateProposal } from '#lib/mock/types.ts';
import { ago, latency, ulid } from '#lib/mock/util.ts';

export type RestartChoice = 'now' | 'empty' | 'at' | 'later';

export interface ApplyOptions {
	comment: string;
	restart: RestartChoice;
	/** Heure « HH:MM » si `restart === 'at'`. */
	restartAt?: string;
	/** Révision restaurée (POST /packs/{id}/revisions/{rev}/restore). */
	restoredFrom?: number;
}

export class StaleError extends Error {
	constructor() {
		super('preview.stale');
	}
}

class PackStore {
	packs = $state<Pack[]>(structuredClone(PACKS) as Pack[]);
	revisions = $state<RevisionRecord[]>(initialRevisions());
	proposals = $state<UpdateProposal[]>(structuredClone(UPDATE_PROPOSALS) as UpdateProposal[]);
	/** Zips téléchargés depuis le portail lors d'une application (ajoutés au dépôt). */
	extraFiles = $state<ModFile[]>([]);
	/** Dernière vérification des mises à jour (nuit ou manuelle). */
	lastCheckAt = $state(ago({ h: 7, m: 9 }));
	/** Dernière révision appliquée par pack, pour savoir si elle est déjà publiée aux joueurs. */
	applied = $state<Record<string, { revision: number; previous: number; at: number }>>({});
	/** Redémarrage différé demandé après application. */
	scheduledRestart = $state<{ packId: string; choice: Exclude<RestartChoice, 'now' | 'later'>; at?: string } | null>(null);
	/** Brouillons d'édition par pack (conservés en changeant d'écran). */
	drafts = $state<Record<string, PackMod[]>>({});
	/** Licences restrictives confirmées par un admin, par SHA1 (`license_ack`). */
	acks = $state<Record<string, { by: string; at: number }>>({});

	/* ---------------------------------------------------------- portail */

	/**
	 * Identifiants du portail (écran Paramètres) : sans eux, la recherche et les versions se
	 * limitent au dépôt du serveur.
	 */
	async portalAccess(): Promise<{ configured: boolean; username: string | null }> {
		const settings = await settingsApi.load();
		return { configured: settings.credentials.portal.configured, username: settings.credentials.portal.username };
	}

	/* ---------------------------------------------------------- brouillons */

	draftOf(id: string): PackMod[] {
		return this.drafts[id] ?? this.get(id)?.mods ?? [];
	}

	isDirty(id: string): boolean {
		const pack = this.get(id);
		const draft = this.drafts[id];
		return !!pack && !!draft && diffMods(pack.mods, draft).length > 0;
	}

	/** Modifie le brouillon (créé au premier changement à partir du pack courant). */
	editDraft(id: string, fn: (mods: PackMod[]) => PackMod[]): void {
		const base = structuredClone($state.snapshot(this.draftOf(id))) as PackMod[];
		this.drafts = { ...this.drafts, [id]: fn(base) };
	}

	setDraft(id: string, mods: PackMod[]): void {
		this.drafts = { ...this.drafts, [id]: structuredClone($state.snapshot(mods)) as PackMod[] };
	}

	discardDraft(id: string): void {
		const next = { ...this.drafts };
		delete next[id];
		this.drafts = next;
	}

	/** Prépare le brouillon à partir de propositions de la nuit (écran Mises à jour). */
	prepareFromProposals(id: string, proposalIds: number[]): number {
		const chosen = this.proposals.filter((p) => p.packId === id && p.status === 'open' && proposalIds.includes(p.id));
		this.editDraft(id, (mods) =>
			mods.map((m) => {
				const p = chosen.find((x) => x.name === m.name);
				if (!p) return m;
				const option = versionOption(m.name, p.toVersion, undefined, this.extraFiles);
				return { ...m, version: p.toVersion, sha1: option?.sha1 ?? m.sha1 };
			})
		);
		return chosen.length;
	}

	/** Lignes du tableau des mods, avec les confirmations de licence de la session. */
	rows(id: string): PackRow[] {
		const pack = this.get(id);
		if (!pack) return [];
		return buildRows(pack, this.draftOf(id), this.savesOf(id), this.extraFiles).map((row) => {
			const ack = row.entry.sha1 ? this.acks[row.entry.sha1] : undefined;
			if (!ack || row.licenseAck) return row;
			return { ...row, licenseAck: ack, servable: row.source === 'portal' || (row.source !== 'missing' && !!row.file?.servePublic) };
		});
	}

	/** `license_ack` : l'admin confirme pouvoir servir un mod à licence restrictive. */
	acknowledge(sha1: string, name: string, licenseTitle: string): void {
		if (this.acks[sha1]) return;
		this.acks = { ...this.acks, [sha1]: { by: session.account?.username ?? '—', at: Date.now() } };
		audit.record('mod.license_ack', { kind: 'mod', id: name }, { license: licenseTitle });
	}

	get(id: string | undefined): Pack | undefined {
		return this.packs.find((p) => p.id === id);
	}

	savesOf(id: string): Save[] {
		return SAVES.filter((s) => s.packId === id);
	}

	revisionsOf(id: string): RevisionRecord[] {
		return this.revisions.filter((r) => r.packId === id).sort((a, b) => b.revision - a.revision);
	}

	openProposals(packId?: string): UpdateProposal[] {
		return this.proposals.filter((p) => p.status === 'open' && (!packId || p.packId === packId));
	}

	/** La save active utilise ce pack. */
	isLive(packId: string): boolean {
		return server.activeSave?.packId === packId;
	}

	/**
	 * Révision réellement servie aux joueurs : une révision appliquée n'est publiée qu'après le
	 * redémarrage de la partie (PLAN.md §3.4, §4.4).
	 */
	publishedRevision(packId: string): number | null {
		const pack = this.get(packId);
		if (!pack || !this.isLive(packId) || !server.distributed) return null;
		const last = this.applied[packId];
		if (last && (server.startedAt ?? 0) < last.at) return last.previous;
		return pack.revision;
	}

	/* ---------------------------------------------------------- packs */

	async create(input: { name: string; description: string; branch: Branch; copyFrom: string | null }): Promise<Pack> {
		await latency(300, 700);
		const source = this.get(input.copyFrom ?? undefined);
		const now = Date.now();
		const pack: Pack = {
			id: ulid(),
			name: input.name.trim(),
			description: input.description.trim(),
			kind: 'shared',
			branch: input.branch,
			revision: 1,
			createdAt: now,
			updatedAt: now,
			mods: source ? structuredClone($state.snapshot(source.mods)) : []
		};
		this.packs = [...this.packs, pack];
		this.revisions = [
			{ packId: pack.id, revision: 1, at: now, account: session.account?.username ?? '—', comment: '', changes: pack.mods.map((m) => ({ name: m.name, before: null, after: { ...m } })) },
			...this.revisions
		];
		audit.record('pack.change', { kind: 'pack', id: pack.name }, { action: 'create', revision: '1', changes: String(pack.mods.length) });
		return pack;
	}

	/** Import d'un `.fmpack` : lecture simulée du manifeste puis création d'un pack partagé. */
	async importPack(fileName: string): Promise<Pack> {
		const job = jobs.simulate('download_mods', {
			target: fileName,
			durationMs: 3500,
			steps: [
				{ key: 'modpacks-majs.jobs.readingManifest', params: { file: fileName } },
				{ key: 'common.jobSteps.downloading', params: { name: 'bobinserters', version: '2.0.2' } },
				{ key: 'common.jobSteps.verifying' }
			]
		});
		await job.done;
		const name = fileName.replace(/\.(fmpack|zip)$/i, '').replace(/[-_]+/g, ' ').trim() || 'Import';
		const pack = await this.create({ name, description: '', branch: '2.1', copyFrom: null });
		pack.mods = [packEntry('flib', '0.16.2'), packEntry('even-distribution', '2.0.4'), packEntry('bobinserters', '2.0.2'), packEntry('squeak-through-2', '0.1.4'), packEntry('far-reach', '2.0.1')];
		const created = this.get(pack.id);
		if (created) created.mods = pack.mods;
		const rev = this.revisions.find((r) => r.packId === pack.id && r.revision === 1);
		if (rev) rev.changes = pack.mods.map((m) => ({ name: m.name, before: null, after: { ...m } }));
		this.#download([fileFor('bobinserters', '2.0.2', pack.mods[2].sha1)]);
		return pack;
	}

	async updateMeta(id: string, patch: { name: string; description: string }): Promise<void> {
		await latency();
		const pack = this.get(id);
		if (!pack) return;
		pack.name = patch.name.trim();
		pack.description = patch.description.trim();
		pack.updatedAt = Date.now();
		audit.record('pack.change', { kind: 'pack', id: pack.name }, { action: 'rename' });
	}

	/** `POST /packs/{id}/share` : un pack figé devient partageable entre plusieurs saves. */
	async share(id: string): Promise<void> {
		await latency();
		const pack = this.get(id);
		if (!pack) return;
		pack.kind = 'shared';
		pack.updatedAt = Date.now();
		audit.record('pack.share', { kind: 'pack', id: pack.name });
	}

	async duplicate(id: string, name: string): Promise<Pack | undefined> {
		const pack = this.get(id);
		if (!pack) return undefined;
		return this.create({ name, description: pack.description, branch: pack.branch, copyFrom: id });
	}

	/** Suppression : seulement si aucune save n'utilise le pack. */
	async remove(id: string): Promise<boolean> {
		await latency();
		const pack = this.get(id);
		if (!pack || this.savesOf(id).length) return false;
		this.packs = this.packs.filter((p) => p.id !== id);
		audit.record('pack.change', { kind: 'pack', id: pack.name }, { action: 'delete' });
		return true;
	}

	/* ---------------------------------------------------------- changements */

	/** `POST /packs/{id}/changes/preview` (faux délai de calcul). */
	async preview(id: string, after: PackMod[]): Promise<ChangesPreview> {
		await latency(500, 1100);
		const pack = this.get(id);
		if (!pack) throw new Error('pack.not_found');
		const preview = computePreview($state.snapshot(pack) as Pack, $state.snapshot(after) as PackMod[], this.savesOf(id), server.activeSaveId, this.extraFiles);
		const acked = (name: string) => {
			const sha1 = after.find((m) => m.name === name)?.sha1;
			return !!sha1 && !!this.acks[sha1];
		};
		preview.licences = preview.licences.filter((l) => !acked(l.name));
		return preview;
	}

	/** `POST /packs/{id}/changes {preview_token, comment}` : tâche, sauvegarde de la partie en cours, nouvelle révision. */
	async apply(id: string, preview: ChangesPreview, after: PackMod[], options: ApplyOptions): Promise<number> {
		const pack = this.get(id);
		if (!pack) throw new Error('pack.not_found');
		if (pack.revision !== preview.baseRevision) throw new StaleError();

		const live = this.isLive(id);
		const steps: I18nMessage[] = [
			...preview.downloads.map((d) => ({ key: 'common.jobSteps.downloading', params: { name: d.name, version: d.version } })),
			...(live ? [{ key: 'modpacks-majs.jobs.preModsBackup', params: { save: server.activeSave?.name ?? '' } }] : []),
			{ key: 'modpacks-majs.jobs.writingRevision', params: { revision: pack.revision + 1 } },
			{ key: 'common.jobSteps.verifying' }
		];
		const job = jobs.simulate('apply_changes', { target: pack.name, durationMs: 1500 + steps.length * 900, steps });
		const status = await job.done;
		if (status !== 'done') throw new Error('job.cancelled');

		const snapshot = $state.snapshot(after) as PackMod[];
		this.#download(preview.downloads.map((d) => {
			const entry = snapshot.find((m) => m.name === d.name);
			return entry ? fileFor(entry.name, entry.version, entry.sha1, this.extraFiles) : undefined;
		}));
		const previous = pack.revision;
		const changes = diffMods($state.snapshot(pack.mods) as PackMod[], snapshot);
		pack.mods = snapshot;
		pack.revision = previous + 1;
		pack.updatedAt = Date.now();
		this.revisions = [
			{
				packId: id,
				revision: pack.revision,
				at: Date.now(),
				account: session.account?.username ?? '—',
				comment: options.comment.trim(),
				changes,
				restoredFrom: options.restoredFrom
			},
			...this.revisions
		];
		this.applied = { ...this.applied, [id]: { revision: pack.revision, previous, at: Date.now() } };
		this.discardDraft(id);

		for (const p of this.proposals.filter((x) => x.packId === id && x.status === 'open')) {
			const entry = snapshot.find((m) => m.name === p.name);
			if (entry?.version === p.toVersion) p.status = 'applied';
			else if (!entry || entry.version !== p.fromVersion) p.status = 'obsolete';
		}

		if (options.restoredFrom) {
			audit.record('pack.restore', { kind: 'pack', id: pack.name }, { revision: String(pack.revision), from: String(options.restoredFrom) });
		} else {
			audit.record('pack.change', { kind: 'pack', id: pack.name }, { revision: String(pack.revision), changes: String(changes.length) });
		}

		if (live && server.isRunning) {
			if (options.restart === 'now') {
				void server.restart({ delayS: 60, message: defaultStopMessage('restart', 60) });
			} else if (options.restart === 'empty' || options.restart === 'at') {
				this.scheduledRestart = { packId: id, choice: options.restart, at: options.restartAt };
			}
		}
		return pack.revision;
	}

	#download(files: (ModFile | undefined)[]): void {
		const fresh = files.filter((f): f is ModFile => !!f && !this.extraFiles.some((e) => e.sha1 === f.sha1));
		if (fresh.length) {
			this.extraFiles = [...this.extraFiles, ...fresh.map((f) => ({ ...f, addedAt: Date.now(), addedBy: session.account?.username ?? null }))];
		}
	}

	/* ---------------------------------------------------------- propositions */

	dismiss(id: number): void {
		const p = this.proposals.find((x) => x.id === id);
		if (!p || p.status !== 'open') return;
		p.status = 'dismissed';
		audit.record('update.dismiss', { kind: 'mod', id: p.name }, { from: p.fromVersion, to: p.toVersion, pack: this.get(p.packId)?.name ?? '' });
	}

	reopen(id: number): void {
		const p = this.proposals.find((x) => x.id === id);
		if (p && p.status === 'dismissed') p.status = 'open';
	}

	/** `POST /updates/check` : relance l'étape « mises à jour » de la vérification nocturne. */
	async checkNow(): Promise<number> {
		const job = jobs.simulate('update_check', {
			durationMs: 4200,
			steps: [
				{ key: 'modpacks-majs.jobs.refreshIndex' },
				{ key: 'modpacks-majs.jobs.revalidate', params: { count: this.packs.reduce((n, p) => n + p.mods.length, 0) } },
				{ key: 'modpacks-majs.jobs.computeUpdates', params: { count: this.packs.length } }
			]
		});
		await job.done;
		this.lastCheckAt = Date.now();
		const nextId = Math.max(...this.proposals.map((p) => p.id)) + 1;
		const fresh = freshProposals(nextId).filter((f) => {
			const pack = this.get(f.packId);
			const entry = pack?.mods.find((m) => m.name === f.name);
			return entry?.version === f.fromVersion && !entry.pinned && !this.proposals.some((p) => p.packId === f.packId && p.name === f.name && p.toVersion === f.toVersion);
		});
		this.proposals = [...fresh, ...this.proposals];
		return fresh.length;
	}
}

export const packs = new PackStore();
