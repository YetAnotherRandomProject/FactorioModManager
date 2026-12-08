<!-- Onglet « Identifiants » : comptes factorio.com du portail des mods et de la partie publique. -->
<script lang="ts">
	import { Globe, PackageOpen, ShieldCheck } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert } from '#lib/ui/index.ts';
	import CredentialCard from './CredentialCard.svelte';
</script>

<div class="stack">
	<Alert kind="info" icon={ShieldCheck} title={t('parametres-comptes.settings.credentials.introTitle')}>
		{t('parametres-comptes.settings.credentials.intro')}
	</Alert>
	{#if !session.can('secrets')}
		<Alert kind="warn" compact>{t('parametres-comptes.settings.credentials.readOnly')}</Alert>
	{/if}
	<div class="grid-2">
		<CredentialCard kind="portal" icon={PackageOpen} />
		<CredentialCard kind="game" icon={Globe} />
	</div>
	<p class="dim small">{t('parametres-comptes.settings.credentials.envNote')}</p>
</div>

<style>
	.small {
		font-size: var(--fs-sm);
	}
</style>
