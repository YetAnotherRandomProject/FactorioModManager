/**
 * État simulé du dépôt de mods (écran 9) : fichiers, références, demandes des saves.
 * Copie les données de `core.ts` et `mods-joueurs.ts` ; rien n'appelle le réseau.
 */
import { audit } from '#lib/mock/audit.svelte.ts';
import { MOD_FILES, PACKS, SAVE_LAST_RUNS, SAVE_RESOLUTIONS, UPDATE_PROPOSALS, saveById } from '#lib/mock/core.ts';
import { server } from '#lib/mock/instance.svelte.ts';
import { jobs } from '#lib/mock/jobs.svelte.ts';
import {
	EXTRA_MOD_FILES,
	GC_GRACE_MS,
	OPEN_RESOLUTION_STATUSES,
	backupsAt,
	crcMeasures,
	isRestrictiveLicense,
	nextPatchVersion,
	servedByServer,
	type ExtraModFile
} from '#lib/mock/mods-joueurs.ts';
import { session } from '#lib/mock/session.svelte.ts';
import type { ModFile, Pack, SaveResolution } from '#lib/mock/types.ts';
import { fakeHash, latency } from '#lib/mock/util.ts';

export type RepoFile = ExtraModFile;

export interface ModRefs {
	packs: { id: string; name: string; enabled: boolean; pinned: boolean; revision: number }[];
	revisions: { packId: string; packName: string; revision: number }[];
	lastRuns: { saveId: string; slug: string; name: string }[];
	backups: number;
	total: number;
}

export type ModIssue = 'portal_gone' | 'hash_mismatch' | 'crc_mismatch' | 'license_unacked';

/** Fichier prêt à entrer dans le dépôt (issu de l'assistant d'envoi). */
export interface NewModFile {
	name: string;
	title: string;
	author: string;
	version: string;
	size: number;
	origin: ModFile['origin'];
	portalSha1?: string;
	portalStatus: ModFile['portalStatus'];
	patchedFrom?: string;
	patchNote?: string;
	factorioVersion: string;
	licenseId: string;
	licenseTitle: string;
	servePublic: boolean;
	licenseAcknowledged: boolean;
	dependencies: string[];
	seed: string;
}

function open(r: SaveResolution): boolean {
	return OPEN_RESOLUTION_STATUSES.includes(r.status);
}

class Repository {
	files = $state<RepoFile[]>([
		...(structuredClone(MOD_FILES) as ModFile[]).map((f) => ({ ...f, revisionRefs: [] })),
		...(structuredClone(EXTRA_MOD_FILES) as RepoFile[])
	]);
	packs = $state<Pack[]>(structuredClone(PACKS) as Pack[]);
	/** Lignes de `save_resolutions` qui attendent une action (mods demandés par les saves). */
	requests = $state<SaveResolution[]>((structuredClone(SAVE_RESOLUTIONS) as SaveResolution[]).filter(open));

	get(sha1: string | null | undefined): RepoFile | undefined {
		return this.files.find((f) => f.sha1 === sha1);
	}

	get openRequests(): SaveResolution[] {
		return this.requests.filter(open);
	}

	refs(file: RepoFile): ModRefs {
		const packs = this.packs
			.filter((p) => p.mods.some((m) => m.sha1 === file.sha1))
			.map((p) => {
				const entry = p.mods.find((m) => m.sha1 === file.sha1);
				return { id: p.id, name: p.name, enabled: entry?.enabled ?? true, pinned: entry?.pinned ?? false, revision: p.revision };
			});
		const revisions = file.revisionRefs.map((r) => ({
			...r,
			packName: this.packs.find((p) => p.id === r.packId)?.name ?? r.packId
		}));
		const lastRuns = SAVE_LAST_RUNS.filter((r) => r.mods.some((m) => m.sha1 === file.sha1)).map((r) => {
			const save = saveById(r.saveId);
			return { saveId: r.saveId, slug: save?.slug ?? r.saveId, name: save?.name ?? r.saveId };
		});
		let backups = 0;
		for (const original of PACKS) {
			if (original.mods.some((m) => m.sha1 === file.sha1)) backups += backupsAt(original.id, original.revision);
		}
		for (const r of file.revisionRefs) backups += backupsAt(r.packId, r.revision);
		return { packs, revisions, lastRuns, backups, total: packs.length + revisions.length + lastRuns.length + backups };
	}

	isReferenced(file: RepoFile): boolean {
		return this.refs(file).total > 0;
	}

	/** Millisecondes restantes avant que le ramasse-miettes puisse supprimer ce fichier. */
	graceRemaining(file: RepoFile, now: number): number {
		return Math.max(0, file.addedAt + GC_GRACE_MS - now);
	}

	get unreferenced(): RepoFile[] {
		return this.files.filter((f) => !this.isReferenced(f));
	}

	issues(file: RepoFile): ModIssue[] {
		const out: ModIssue[] = [];
		if (file.portalStatus === 'version_deleted' || file.portalStatus === 'mod_deleted') out.push('portal_gone');
		if (file.origin === 'upload' && file.portalSha1 && file.portalSha1 !== file.sha1) out.push('hash_mismatch');
		if (crcMeasures(file, this.packs).some((c) => !c.match)) out.push('crc_mismatch');
		if (this.needsAck(file) && file.servePublic) out.push('license_unacked');
		return out;
	}

	isRestricted(file: Pick<ModFile, 'licenseId' | 'licenseTitle'>): boolean {
		return isRestrictiveLicense(file.licenseId, file.licenseTitle);
	}

	/** Le fichier est servi par le serveur, sa licence (ou son statut de patch) exige une confirmation absente. */
	needsAck(file: RepoFile): boolean {
		return servedByServer(file) && (this.isRestricted(file) || file.origin === 'patched') && !file.licenseAck;
	}

	/** Le zip part réellement chez les joueurs en ce moment (partie en cours, `serve_public`). */
	distributedNow(file: RepoFile): boolean {
		if (!server.distributed || !file.servePublic || !servedByServer(file)) return false;
		const run = SAVE_LAST_RUNS.find((r) => r.saveId === server.activeSaveId);
		return !!run?.mods.some((m) => m.sha1 === file.sha1);
	}

	/** Proposition de mise à jour du portail qui remplacerait ce mod patché. */
	replacingUpdate(file: RepoFile): string | null {
		if (file.origin !== 'patched') return null;
		return UPDATE_PROPOSALS.find((u) => u.status === 'open' && u.replacesPatch && u.name === file.name)?.toVersion ?? null;
	}

	takenVersions(name: string): string[] {
		return this.files.filter((f) => f.name === name).map((f) => f.version);
	}

	patchVersionFor(name: string, version: string): string | null {
		return nextPatchVersion(version, this.takenVersions(name));
	}

	/** Packs qui contiennent un mod de ce nom (cibles d'un remplacement). */
	packsWith(name: string): Pack[] {
		return this.packs.filter((p) => p.mods.some((m) => m.name === name));
	}

	/**
	 * Dépendances strictes `= name version` dans les packs : bloquent un patch (PLAN.md §3.6).
	 * Renvoie les mods qui l'exigent.
	 */
	strictDependents(name: string, version: string): string[] {
		const pattern = new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*=\\s*${version.replace(/\./g, '\\.')}\\s*$`);
		const names = new Set(this.packs.flatMap((p) => p.mods.map((m) => m.name)));
		return this.files.filter((f) => names.has(f.name) && f.dependencies.some((d) => pattern.test(d))).map((f) => f.name);
	}

	/* ---------------------------------------------------------- actions */

	async setServePublic(sha1: string, value: boolean): Promise<void> {
		await latency(150, 400);
		const file = this.get(sha1);
		if (!file) return;
		file.servePublic = value;
		audit.record('settings.update', { kind: 'mod', id: `${file.name} ${file.version}` }, { serve_public: String(value) });
	}

	async acknowledgeLicense(sha1: string): Promise<void> {
		await latency(200, 500);
		const file = this.get(sha1);
		if (!file) return;
		file.licenseAck = { by: session.account?.username ?? '?', at: Date.now() };
		audit.record('mod.license_ack', { kind: 'mod', id: file.name }, { version: file.version, license: file.licenseTitle || file.licenseId });
	}

	async remove(sha1s: string[]): Promise<number> {
		await latency(400, 900);
		const gone = this.files.filter((f) => sha1s.includes(f.sha1) && !this.isReferenced(f));
		for (const file of gone) {
			audit.record('mod.delete', { kind: 'mod', id: file.name }, { version: file.version, sha1: file.sha1 });
		}
		const ids = new Set(gone.map((f) => f.sha1));
		this.files = this.files.filter((f) => !ids.has(f.sha1));
		return gone.length;
	}

	/** Ajoute un fichier au dépôt (après l'assistant d'envoi). Renvoie son SHA1. */
	add(input: NewModFile): RepoFile {
		const sha1 = fakeHash(`${input.seed}:${Date.now()}`);
		const existing = this.files.find((f) => f.name === input.name);
		const account = session.account?.username ?? null;
		const file: RepoFile = {
			sha1,
			name: input.name,
			title: input.title,
			author: input.author,
			version: input.version,
			size: input.size,
			origin: input.origin,
			patchedFrom: input.patchedFrom,
			patchNote: input.patchNote,
			portalSha1: input.origin === 'portal' ? sha1 : input.portalSha1,
			portalStatus: input.portalStatus,
			portalCheckedAt: Date.now(),
			factorioVersion: input.factorioVersion,
			licenseId: input.licenseId,
			licenseTitle: input.licenseTitle,
			redistributable: !isRestrictiveLicense(input.licenseId, input.licenseTitle),
			servePublic: input.servePublic,
			licenseAck: input.licenseAcknowledged && account ? { by: account, at: Date.now() } : undefined,
			addedAt: Date.now(),
			addedBy: account,
			summary: existing?.summary ?? '',
			dependencies: input.dependencies,
			revisionRefs: []
		};
		this.files = [file, ...this.files];
		if (input.origin === 'patched') {
			audit.record('mod.patch', { kind: 'mod', id: file.name }, { from: input.patchedFrom ?? '', to: file.version });
		} else {
			audit.record('mod.upload', { kind: 'mod', id: file.name }, { version: file.version, sha1: file.sha1, origin: file.origin });
		}
		if (file.licenseAck) {
			audit.record('mod.license_ack', { kind: 'mod', id: file.name }, { version: file.version, license: file.licenseTitle || file.licenseId });
		}
		// Le fichier répond à une demande d'une save (assistant d'analyse).
		for (const request of this.requests) {
			if (request.name === file.name && request.wantedVersion === (input.patchedFrom ?? file.version) && open(request)) {
				request.status = 'provided';
				request.sha1 = file.sha1;
			}
		}
		return file;
	}

	/**
	 * Remplace un mod dans des packs par un nouveau fichier (nouvelle révision, tâche visible).
	 * L'ancien fichier reste référencé par la révision précédente.
	 */
	async replaceInPacks(file: RepoFile, packIds: string[]): Promise<void> {
		const runs: Promise<unknown>[] = [];
		for (const pack of this.packs.filter((p) => packIds.includes(p.id))) {
			const entry = pack.mods.find((m) => m.name === file.name);
			if (!entry) continue;
			const previous = this.get(entry.sha1);
			const fromVersion = entry.version;
			const job = jobs.simulate('apply_changes', {
				target: pack.name,
				durationMs: 3500,
				steps: [
					{ key: 'common.jobSteps.buildingMods' },
					{ key: 'common.jobSteps.measuringCrc' },
					{ key: 'common.jobSteps.verifying' }
				]
			});
			if (previous) previous.revisionRefs = [...previous.revisionRefs, { packId: pack.id, revision: pack.revision }];
			entry.version = file.version;
			entry.sha1 = file.sha1;
			pack.revision += 1;
			pack.updatedAt = Date.now();
			audit.record('pack.change', { kind: 'pack', id: pack.name }, { revision: String(pack.revision), changes: `${file.name} ${fromVersion} → ${file.version}` });
			runs.push(job.done);
		}
		await Promise.all(runs);
	}
}

export const repository = new Repository();
