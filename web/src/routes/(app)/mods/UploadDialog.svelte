<!--
	Dépôt de mods : assistant d'envoi d'un zip (PLAN.md §3.6). Lecture simulée d'info.json et du
	SHA1, comparaison au portail, puis choix « servir tel quel » ou « patcher » quand le hash
	diffère, avertissement de licence (license_ack), « ne jamais servir publiquement » et
	remplacement dans les packs. Sert aussi à convertir un fichier envoyé en mod patché.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { uploadModFile } from '#lib/api/live.svelte.ts';
	import { untrack } from 'svelte';
	import {
		CircleCheck,
		FileArchive,
		FlaskConical,
		Gauge,
		ShieldAlert,
		Upload,
		WandSparkles
	} from '@lucide/svelte';
	import { formatBytes, shortHash, t } from '#lib/i18n/index.ts';
	import { PACKS, SAVES, saveById } from '#lib/mock/core.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import {
		UPLOAD_MAX_SIZE,
		UPLOAD_SAMPLES,
		isRestrictiveLicense,
		parseZipName,
		type UploadOutcome,
		type UploadSample
	} from '#lib/mock/mods-joueurs.ts';
	import { fakeHash, sleep } from '#lib/mock/util.ts';
	import {
		Alert,
		Badge,
		Button,
		Checkbox,
		FileDrop,
		InsetBox,
		KeyValue,
		Modal,
		ProgressBar,
		Stepper,
		Textarea,
		Toggle,
		toast
	} from '#lib/ui/index.ts';
	import type { KeyValueItem, StepItem } from '#lib/ui/types.ts';
	import { repository } from './repository.svelte.ts';

	interface Props {
		open?: boolean;
		/** Fichier attendu (bouton « Fournir le zip » d'une demande de save). */
		preset?: { name: string; version: string } | null;
		/** Conversion d'un fichier envoyé du dépôt en mod patché. */
		convertSha1?: string | null;
		ondone: (sha1: string) => void;
	}

	let { open = $bindable(false), preset = null, convertSha1 = null, ondone }: Props = $props();

	interface Candidate {
		fileName: string;
		size: number;
		outcome: UploadOutcome;
		name: string;
		version: string;
		title: string;
		author: string;
		factorioVersion: string;
		licenseId: string;
		licenseTitle: string;
		dependencies: string[];
		sha1: string;
		portalSha1?: string;
		crcMatches: boolean;
		errorCode?: string;
		existingSha1?: string;
		convert: boolean;
	}

	type Step = 'file' | 'analysing' | 'decide' | 'working' | 'done';
	type Choice = 'as_is' | 'patch';
	type CrcState = 'idle' | 'running' | 'match' | 'mismatch' | 'nosave';

	let step = $state<Step>('file');
	let candidate = $state<Candidate | null>(null);
	let progress = $state(0);
	let progressLabel = $state('');
	let choice = $state<Choice | null>(null);
	let patchToggle = $state(false);
	let note = $state('');
	let replace = $state<string[]>([]);
	let ack = $state(false);
	let neverPublic = $state(false);
	let crc = $state<CrcState>('idle');
	let result = $state<{ sha1: string; patched: boolean; replaced: number; providedFor: string | null } | null>(null);

	$effect(() => {
		if (!open) return;
		untrack(reset);
	});

	function reset() {
		step = 'file';
		candidate = null;
		progress = 0;
		choice = null;
		patchToggle = false;
		note = '';
		replace = [];
		ack = false;
		neverPublic = false;
		crc = 'idle';
		result = null;
		const source = repository.get(convertSha1);
		if (source) {
			candidate = {
				fileName: `${source.name}_${source.version}.zip`,
				size: source.size,
				outcome: source.portalSha1 && source.portalSha1 !== source.sha1 ? 'hash_mismatch' : 'not_on_portal',
				name: source.name,
				version: source.version,
				title: source.title,
				author: source.author,
				factorioVersion: source.factorioVersion,
				licenseId: source.licenseId,
				licenseTitle: source.licenseTitle,
				dependencies: source.dependencies,
				sha1: source.sha1,
				portalSha1: source.portalSha1,
				crcMatches: true,
				convert: true
			};
			choice = 'patch';
			replace = repository.packsWith(source.name).map((p) => p.id);
			step = 'decide';
		}
	}

	/* ---------------------------------------------------------- analyse simulée */

	function fromSample(sample: UploadSample): Candidate {
		const name = sample.name ?? '';
		const version = sample.version ?? '';
		const same = repository.files.find((f) => f.name === name && f.version === version);
		return {
			fileName: sample.fileName,
			size: sample.size,
			outcome: sample.outcome,
			name,
			version,
			title: sample.title ?? name,
			author: sample.author ?? '',
			factorioVersion: sample.factorioVersion ?? '2.0',
			licenseId: sample.licenseId ?? 'custom_none',
			licenseTitle: sample.licenseTitle ?? '',
			dependencies: sample.dependencies ?? [],
			sha1: sample.outcome === 'already_present' && same ? same.sha1 : fakeHash(`${sample.fileName}:upload`),
			portalSha1: sample.outcome === 'hash_mismatch' ? (same?.portalSha1 ?? fakeHash(`${name}@${version}:portal`)) : undefined,
			crcMatches: sample.crcMatches ?? true,
			errorCode: sample.errorCode,
			existingSha1: sample.outcome === 'already_present' ? same?.sha1 : undefined,
			convert: false
		};
	}

	/** Fichier choisi (envoyé tel quel au serveur en mode connecté). */
	let lastFile: File | null = null;

	function fromFile(file: File): Candidate {
		lastFile = file;
		const parsed = parseZipName(file.name);
		const base = {
			fileName: file.name,
			size: file.size,
			title: parsed?.name ?? file.name,
			author: '',
			factorioVersion: '2.0',
			dependencies: [],
			sha1: fakeHash(`${file.name}:${file.size}:${file.lastModified}`),
			crcMatches: true,
			convert: false
		};
		if (!parsed) {
			return { ...base, outcome: 'invalid', name: '', version: '', licenseId: '', licenseTitle: '', errorCode: 'mod.bad_name' };
		}
		const same = repository.files.find((f) => f.name === parsed.name && f.version === parsed.version);
		const known = repository.files.find((f) => f.name === parsed.name);
		const outcome: UploadOutcome = same && same.origin === 'portal' ? 'hash_mismatch' : known ? 'version_absent' : 'not_on_portal';
		return {
			...base,
			outcome,
			name: parsed.name,
			version: parsed.version,
			title: known?.title ?? parsed.name,
			author: known?.author ?? '',
			factorioVersion: known?.factorioVersion ?? '2.0',
			licenseId: known?.licenseId ?? 'custom_none',
			licenseTitle: known?.licenseTitle ?? '',
			dependencies: known?.dependencies ?? [],
			portalSha1: outcome === 'hash_mismatch' ? same?.portalSha1 : undefined
		};
	}

	async function analyse(next: Candidate) {
		step = 'analysing';
		const steps = [
			t('mods-joueurs.mods.upload.analysis.uploading', { file: next.fileName, size: formatBytes(next.size) }),
			t('mods-joueurs.mods.upload.analysis.reading'),
			t('mods-joueurs.mods.upload.analysis.hashing'),
			t('mods-joueurs.mods.upload.analysis.portal')
		];
		for (let i = 0; i < steps.length; i++) {
			progressLabel = steps[i];
			for (let k = 1; k <= 5; k++) {
				await sleep(90);
				progress = Math.round(((i + k / 5) / steps.length) * 100);
			}
			if (next.outcome === 'invalid' && i === 1) break;
		}
		candidate = next;
		choice = next.outcome === 'hash_mismatch' ? null : 'as_is';
		replace = next.outcome === 'hash_mismatch' ? repository.packsWith(next.name).filter((p) => p.mods.some((m) => m.name === next.name && m.version === next.version)).map((p) => p.id) : [];
		step = 'decide';
	}

	/* ---------------------------------------------------------- décision */

	const isPatch = $derived(choice === 'patch' || (candidate?.outcome !== 'hash_mismatch' && patchToggle));
	const patchVersion = $derived(candidate ? repository.patchVersionFor(candidate.name, candidate.version) : null);
	const strict = $derived(candidate && isPatch ? repository.strictDependents(candidate.name, candidate.version) : []);
	const restricted = $derived(candidate ? isRestrictiveLicense(candidate.licenseId, candidate.licenseTitle) : false);
	const served = $derived(!!candidate && candidate.outcome !== 'portal_identical');
	const ackNeeded = $derived(served && (restricted || isPatch) && !neverPublic);
	const targetPacks = $derived(candidate ? repository.packsWith(candidate.name) : []);
	const request = $derived(
		candidate ? repository.openRequests.find((r) => r.name === candidate?.name && r.wantedVersion === candidate?.version) : undefined
	);
	const presetMismatch = $derived(
		!!preset && !!candidate && candidate.outcome !== 'invalid' && (candidate.name !== preset.name || candidate.version !== preset.version)
	);
	const crcSave = $derived(candidate ? SAVES.find((s) => PACKS.find((p) => p.id === s.packId)?.mods.some((m) => m.name === candidate?.name) && s.status !== 'error') : undefined);
	const affectedSaves = $derived(SAVES.filter((s) => replace.includes(s.packId)).map((s) => s.name));

	const errors = $derived.by((): string[] => {
		const out: string[] = [];
		if (!candidate) return out;
		if (candidate.outcome === 'hash_mismatch' && !choice) out.push(t('mods-joueurs.mods.upload.errors.choose'));
		if (isPatch) {
			if (!patchVersion) out.push(t('mods-joueurs.mods.upload.patch.full', { version: candidate.version }));
			if (!note.trim()) out.push(t('mods-joueurs.mods.upload.patch.noteRequired'));
			if (strict.length) out.push(t('mods-joueurs.mods.upload.patch.strict', { mods: strict.join(', '), name: candidate.name, version: candidate.version }));
		}
		if (ackNeeded && !ack) out.push(t('mods-joueurs.mods.license.ackRequired'));
		return out;
	});

	const canSubmit = $derived(
		!!candidate && step === 'decide' && candidate.outcome !== 'invalid' && candidate.outcome !== 'already_present' && errors.length === 0
	);

	async function measureCrc() {
		if (!candidate) return;
		if (!crcSave) {
			crc = 'nosave';
			return;
		}
		crc = 'running';
		const job = jobs.simulate('measure_crc', {
			target: `${candidate.name} ${candidate.version}`,
			durationMs: 2600,
			steps: [{ key: 'common.jobSteps.measuringCrc' }]
		});
		await job.done;
		crc = candidate.crcMatches ? 'match' : 'mismatch';
	}

	function portalStatusFor(c: Candidate): 'available' | 'version_deleted' | 'unknown' {
		if (c.outcome === 'portal_identical' || c.outcome === 'hash_mismatch') return 'available';
		if (c.outcome === 'version_absent' && request?.status === 'version_deleted') return 'version_deleted';
		return 'unknown';
	}

	async function submit() {
		if (!candidate || !canSubmit) return;
		const c = candidate;
		const patch = isPatch;
		const version = patch ? (patchVersion ?? c.version) : c.version;
		const providedFor = request ? (saveById(request.saveId)?.name ?? null) : null;
		step = 'working';
		const steps = patch
			? [t('mods-joueurs.mods.upload.working.patching', { from: c.version, to: version }), t('mods-joueurs.mods.upload.working.storing')]
			: [t('mods-joueurs.mods.upload.working.storing')];
		progress = 0;
		for (let i = 0; i < steps.length; i++) {
			progressLabel = steps[i];
			for (let k = 1; k <= 6; k++) {
				await sleep(patch ? 180 : 110);
				progress = Math.round(((i + k / 6) / steps.length) * 100);
			}
		}
		const uploaded = mode.live && lastFile ? await uploadModFile(lastFile, patch ? version : null) : null;
		if (mode.live && !uploaded) {
			step = 'decide';
			return;
		}
		const file = uploaded ?? repository.add({
			name: c.name,
			title: c.title,
			author: c.author,
			version,
			size: c.size,
			origin: patch ? 'patched' : c.outcome === 'portal_identical' ? 'portal' : 'upload',
			portalSha1: !patch && c.outcome === 'hash_mismatch' ? c.portalSha1 : undefined,
			portalStatus: patch ? 'unknown' : portalStatusFor(c),
			patchedFrom: patch ? c.version : undefined,
			patchNote: patch ? note.trim() : undefined,
			factorioVersion: c.factorioVersion,
			licenseId: c.licenseId,
			licenseTitle: c.licenseTitle,
			servePublic: !neverPublic,
			licenseAcknowledged: served && (restricted || patch) && ack,
			dependencies: c.dependencies,
			seed: `${c.fileName}:${version}`
		});
		const packs = replace.filter((id) => targetPacks.some((p) => p.id === id));
		result = { sha1: file.sha1, patched: patch, replaced: packs.length, providedFor };
		step = 'done';
		toast.success(
			t(patch ? 'mods-joueurs.mods.upload.done.patched' : 'mods-joueurs.mods.upload.done.added', { name: file.name, version: file.version })
		);
		if (packs.length) {
			repository.replaceInPacks(file, packs).then(() => {
				toast.info(t('mods-joueurs.mods.upload.done.replaced', { count: packs.length }));
			});
		}
	}

	function finish() {
		if (result) ondone(result.sha1);
		open = false;
	}

	function showExisting() {
		if (candidate?.existingSha1) ondone(candidate.existingSha1);
		open = false;
	}

	function togglePack(id: string, on: boolean) {
		replace = on ? [...replace, id] : replace.filter((p) => p !== id);
	}

	/* ---------------------------------------------------------- affichage */

	const stepperSteps = $derived<StepItem[]>([
		{ id: 'file', label: t('mods-joueurs.mods.upload.steps.file') },
		{ id: 'analysis', label: t('mods-joueurs.mods.upload.steps.analysis') },
		{ id: 'decide', label: t('mods-joueurs.mods.upload.steps.decide') },
		{ id: 'done', label: t('mods-joueurs.mods.upload.steps.done') }
	]);
	const stepIndex = $derived(step === 'file' ? 0 : step === 'analysing' ? 1 : step === 'decide' ? 2 : 3);

	const outcomeKind = $derived.by((): 'ok' | 'info' | 'warn' | 'error' => {
		switch (candidate?.outcome) {
			case 'invalid':
				return 'error';
			case 'hash_mismatch':
				return 'warn';
			case 'portal_identical':
			case 'already_present':
				return 'ok';
			default:
				return 'info';
		}
	});

	const infoItems = $derived.by((): KeyValueItem[] => {
		const c = candidate;
		if (!c || c.outcome === 'invalid') return [];
		const out: KeyValueItem[] = [
			{ label: t('mods-joueurs.mods.upload.fields.file'), value: c.fileName, mono: true },
			{ label: t('common.fields.name'), value: c.name, mono: true },
			{ label: t('common.fields.version'), value: c.version, mono: true },
			{ label: t('mods-joueurs.mods.detail.fields.title'), value: c.title },
			{ label: t('common.fields.author'), value: c.author },
			{ label: t('mods-joueurs.mods.detail.fields.factorioVersion'), value: c.factorioVersion, mono: true },
			{ label: t('common.fields.size'), value: formatBytes(c.size) },
			{ label: t('common.fields.sha1'), value: shortHash(c.sha1, 12), mono: true }
		];
		if (c.portalSha1 && c.portalSha1 !== c.sha1) {
			out.push({ label: t('mods-joueurs.mods.detail.fields.portalSha1'), value: shortHash(c.portalSha1, 12), mono: true });
		}
		out.push({ label: t('common.fields.license'), value: c.licenseTitle || t('mods-joueurs.mods.license.unknown') });
		if (c.dependencies.length) out.push({ label: t('mods-joueurs.mods.detail.fields.dependencies'), value: c.dependencies.join(', '), mono: true });
		return out;
	});
</script>

<Modal
	bind:open
	size="lg"
	icon={candidate?.convert ? WandSparkles : Upload}
	title={t(candidate?.convert ? 'mods-joueurs.mods.upload.titleConvert' : 'mods-joueurs.mods.upload.title')}
	locked={step === 'analysing' || step === 'working'}
	closeOnBackdrop={false}
>
	<div class="stack">
		{#if !candidate?.convert}
			<Stepper steps={stepperSteps} current={stepIndex} clickable={false} />
		{/if}

		{#if step === 'file'}
			{#if preset}
				<Alert kind="info" compact>
					{t('mods-joueurs.mods.upload.expected', { file: `${preset.name}_${preset.version}.zip` })}
				</Alert>
			{/if}
			<FileDrop
				accept=".zip"
				maxSize={UPLOAD_MAX_SIZE}
				icon={FileArchive}
				title={t('mods-joueurs.mods.upload.drop.title')}
				hint={t('mods-joueurs.mods.upload.drop.hint')}
				onfiles={(list) => list[0] && analyse(fromFile(list[0]))}
			/>
			<section>
				<h3 class="sub"><FlaskConical size={14} aria-hidden="true" /> {t('mods-joueurs.mods.upload.samples.title')}</h3>
				<p class="muted small">{t('mods-joueurs.mods.upload.samples.hint')}</p>
				<div class="samples">
					{#each UPLOAD_SAMPLES as sample (sample.id)}
						{@const highlighted = !!preset && sample.name === preset.name && sample.version === preset.version}
						<button type="button" class="sample" class:highlighted onclick={() => analyse(fromSample(sample))}>
							<span class="mono">{sample.fileName}</span>
							<span class="muted small">{t(`mods-joueurs.mods.upload.samples.${sample.id}`)}</span>
						</button>
					{/each}
				</div>
			</section>
		{:else if step === 'analysing' || step === 'working'}
			<InsetBox>
				<div class="working">
					<ProgressBar value={progress} label={progressLabel} />
				</div>
			</InsetBox>
		{:else if step === 'decide' && candidate}
			{@const c = candidate}
			{#if !c.convert}
				<Alert kind={outcomeKind} title={t(`mods-joueurs.mods.upload.outcome.${c.outcome}.title`)}>
					{#if c.outcome === 'invalid'}
						{t(`mods-joueurs.mods.upload.errors.${c.errorCode ?? 'mod.bad_name'}`, { file: c.fileName })}
					{:else}
						{t(`mods-joueurs.mods.upload.outcome.${c.outcome}.text`, { name: c.name, version: c.version })}
					{/if}
					{#snippet actions()}
						{#if c.outcome === 'already_present'}
							<Button size="sm" onclick={showExisting}>{t('mods-joueurs.mods.upload.showExisting')}</Button>
						{/if}
					{/snippet}
				</Alert>
			{/if}

			{#if presetMismatch && preset}
				<Alert kind="warn" compact>
					{t('mods-joueurs.mods.upload.presetMismatch', { file: `${preset.name}_${preset.version}.zip` })}
				</Alert>
			{/if}

			{#if request && c.outcome !== 'invalid' && c.outcome !== 'already_present'}
				<Alert kind="ok" compact icon={CircleCheck}>
					{t('mods-joueurs.mods.upload.requestedBy', { save: saveById(request.saveId)?.name ?? '' })}
				</Alert>
			{/if}

			{#if c.outcome !== 'invalid'}
				<div class="cols">
					<div class="info">
						<KeyValue items={infoItems} labelWidth="40%" />
					</div>

					{#if c.outcome !== 'already_present'}
						<div class="stack decide">
							{#if c.outcome === 'hash_mismatch' && !c.convert}
								<fieldset class="choice">
									<legend>{t('mods-joueurs.mods.upload.choice.label')}</legend>
									<button type="button" class="option" class:active={choice === 'as_is'} aria-pressed={choice === 'as_is'} onclick={() => (choice = 'as_is')}>
										<span class="opt-title">
											{t('mods-joueurs.mods.upload.choice.asIs')}
											{#if crc === 'match'}<Badge status="ok">{t('mods-joueurs.mods.upload.choice.recommended')}</Badge>{/if}
										</span>
										<span class="muted small">{t('mods-joueurs.mods.upload.choice.asIsText')}</span>
									</button>
									<button type="button" class="option" class:active={choice === 'patch'} aria-pressed={choice === 'patch'} onclick={() => (choice = 'patch')}>
										<span class="opt-title">
											{t('mods-joueurs.mods.upload.choice.patch')}
											{#if crc === 'mismatch'}<Badge status="ok">{t('mods-joueurs.mods.upload.choice.recommended')}</Badge>{/if}
										</span>
										<span class="muted small">{t('mods-joueurs.mods.upload.choice.patchText', { version: patchVersion ?? '—' })}</span>
									</button>
								</fieldset>
								<div class="crc">
									<Button size="sm" icon={Gauge} loading={crc === 'running'} disabled={crc === 'running'} onclick={measureCrc}>
										{t('mods-joueurs.mods.upload.crc.button')}
									</Button>
									{#if crc === 'match'}
										<span class="ok-text small">{t('mods-joueurs.mods.upload.crc.match', { save: crcSave?.name ?? '' })}</span>
									{:else if crc === 'mismatch'}
										<span class="warn-text small">{t('mods-joueurs.mods.upload.crc.mismatch', { save: crcSave?.name ?? '' })}</span>
									{:else if crc === 'nosave'}
										<span class="muted small">{t('mods-joueurs.mods.upload.crc.noSave')}</span>
									{:else}
										<span class="muted small">{t('mods-joueurs.mods.upload.crc.hint')}</span>
									{/if}
								</div>
							{:else if !c.convert && c.outcome !== 'portal_identical'}
								<Checkbox bind:checked={patchToggle} label={t('mods-joueurs.mods.upload.patch.toggle')} description={t('mods-joueurs.mods.upload.patch.toggleHint')} />
							{/if}

							{#if isPatch}
								<InsetBox>
									<div class="stack tight">
										<div class="patch-version">
											<span class="muted">{t('mods-joueurs.mods.upload.patch.version')}</span>
											<span class="mono">{c.version}</span> → <strong class="mono ocre">{patchVersion ?? '—'}</strong>
										</div>
										<span class="dim small">{t('mods-joueurs.mods.upload.patch.versionHint')}</span>
										<Textarea
											bind:value={note}
											label={t('mods-joueurs.mods.upload.patch.note')}
											placeholder={t('mods-joueurs.mods.upload.patch.notePlaceholder')}
											rows={2}
											maxlength={300}
											counter
											required
										/>
										<span class="muted small">{t('mods-joueurs.mods.upload.patch.players')}</span>
									</div>
								</InsetBox>
							{/if}

							{#if (isPatch || c.outcome === 'hash_mismatch') && targetPacks.length}
								<fieldset class="packs">
									<legend>{t('mods-joueurs.mods.upload.replace.label')}</legend>
									{#each targetPacks as pack (pack.id)}
										{@const entry = pack.mods.find((m) => m.name === c.name)}
										<Checkbox
											checked={replace.includes(pack.id)}
											label={pack.name}
											description={t('mods-joueurs.mods.upload.replace.entry', { version: entry?.version ?? '?', revision: pack.revision })}
											onchange={(on) => togglePack(pack.id, on)}
										/>
									{/each}
									<span class="dim small">
										{t('mods-joueurs.mods.upload.replace.saves', {
											saves: affectedSaves.length ? affectedSaves.join(', ') : t('mods-joueurs.mods.upload.replace.noSaves')
										})}
									</span>
									<span class="dim small">{t('mods-joueurs.mods.upload.replace.hint')}</span>
								</fieldset>
							{/if}

							{#if served}
								<div class="license-box" class:strong={restricted || isPatch}>
									<div class="lic-title">
										<ShieldAlert size={16} aria-hidden="true" />
										<strong>{t('mods-joueurs.mods.license.title', { license: c.licenseTitle || t('mods-joueurs.mods.license.unknown') })}</strong>
									</div>
									{#if restricted}
										<p>{t('mods-joueurs.mods.license.restricted')}</p>
									{/if}
									{#if isPatch}
										<p>{t('mods-joueurs.mods.license.patched')}</p>
									{/if}
									{#if !restricted && !isPatch}
										<p class="muted">{t('mods-joueurs.mods.upload.licenseOk')}</p>
									{/if}
									{#if restricted || isPatch}
										<Checkbox bind:checked={ack} disabled={neverPublic} label={t('mods-joueurs.mods.license.ack')} />
									{/if}
									<Toggle
										bind:checked={neverPublic}
										size="sm"
										label={t('mods-joueurs.mods.detail.neverPublic')}
										description={t('mods-joueurs.mods.detail.neverPublicHint')}
									/>
								</div>
							{/if}
						</div>
					{/if}
				</div>
			{/if}

			{#if errors.length && c.outcome !== 'invalid' && c.outcome !== 'already_present'}
				<ul class="errors">
					{#each errors as error (error)}<li>{error}</li>{/each}
				</ul>
			{/if}
		{:else if step === 'done' && result}
			<Alert kind="ok" icon={CircleCheck} title={t(result.patched ? 'mods-joueurs.mods.upload.done.patchedTitle' : 'mods-joueurs.mods.upload.done.addedTitle')}>
				<ul class="done">
					<li>{t(result.patched ? 'mods-joueurs.mods.upload.done.patched' : 'mods-joueurs.mods.upload.done.added', { name: candidate?.name ?? '', version: repository.get(result.sha1)?.version ?? '' })}</li>
					{#if result.replaced}<li>{t('mods-joueurs.mods.upload.done.replacing', { count: result.replaced })}</li>{/if}
					{#if result.providedFor}<li>{t('mods-joueurs.mods.upload.done.provided', { save: result.providedFor })}</li>{/if}
				</ul>
			</Alert>
		{/if}
	</div>

	{#snippet footer()}
		{#if step === 'decide' && candidate && !candidate.convert}
			<Button variant="ghost" onclick={() => untrack(reset)}>{t('mods-joueurs.mods.upload.another')}</Button>
		{/if}
		<span class="spacer"></span>
		{#if step === 'done'}
			<Button variant="confirm" onclick={finish}>{t('mods-joueurs.mods.upload.showFile')}</Button>
		{:else}
			<Button variant="ghost" disabled={step === 'analysing' || step === 'working'} onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
			{#if step === 'decide' && candidate && candidate.outcome !== 'invalid' && candidate.outcome !== 'already_present'}
				<Button variant={isPatch ? 'primary' : 'confirm'} icon={isPatch ? WandSparkles : Upload} disabled={!canSubmit} onclick={submit}>
					{t(isPatch ? 'mods-joueurs.mods.upload.submit.patch' : 'mods-joueurs.mods.upload.submit.add')}
				</Button>
			{/if}
		{/if}
	{/snippet}
</Modal>

<style>
	.sub {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin: 0 0 var(--sp-1);
		font-size: var(--fs-md);
		color: var(--c-heading);
	}

	.small {
		font-size: var(--fs-sm);
	}

	.tight {
		gap: var(--sp-2);
	}

	.samples {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
		gap: var(--sp-2);
		margin-top: var(--sp-2);
	}

	.sample,
	.option {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		padding: var(--sp-2) var(--sp-3);
		text-align: left;
		color: var(--c-text);
		background: var(--c-shallow);
		border: 0;
		border-radius: var(--radius);
		box-shadow: var(--sh-btn);
		cursor: pointer;
	}

	.sample:hover,
	.option:hover {
		background: var(--c-row-hover);
	}

	.sample.highlighted {
		outline: 2px solid var(--c-orange);
	}

	.option.active {
		box-shadow: var(--sh-btn-pressed);
		outline: 2px solid var(--c-orange);
		background: var(--c-row-selected);
	}

	.working {
		padding: var(--sp-4);
	}

	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
		gap: var(--sp-4);
		align-items: start;
	}

	.info {
		padding: var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
		display: grid;
		gap: var(--sp-2);
	}

	legend {
		margin-bottom: var(--sp-2);
		font-weight: 700;
		color: var(--c-heading);
	}

	.opt-title {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		font-weight: 700;
	}

	.crc {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}

	.ok-text {
		color: var(--c-ok);
	}

	.warn-text {
		color: var(--c-warn);
	}

	.patch-version {
		display: flex;
		align-items: baseline;
		gap: var(--sp-2);
	}

	.license-box {
		display: grid;
		gap: var(--sp-2);
		padding: var(--sp-3);
		border-radius: var(--radius);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
	}

	.license-box.strong {
		background: var(--c-warn-bg);
		border-left: 3px solid var(--c-warn);
	}

	.license-box p {
		margin: 0;
	}

	.lic-title {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}

	.strong .lic-title {
		color: var(--c-warn);
	}

	.errors {
		margin: 0;
		padding-left: var(--sp-5);
		color: var(--c-warn);
		font-size: var(--fs-sm);
	}

	.done {
		margin: 0;
		padding-left: var(--sp-5);
	}

	@media (max-width: 800px) {
		.cols {
			grid-template-columns: 1fr;
		}
	}
</style>
