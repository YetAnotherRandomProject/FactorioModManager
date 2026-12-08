<!-- Jauge de solidité d'un mot de passe (indicative : le serveur n'exige que 12 caractères). -->
<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import { PASSWORD_MIN, passwordStrength } from '#lib/mock/parametres-comptes.ts';
	import { ProgressBar } from '#lib/ui/index.ts';
	import type { Status } from '#lib/ui/types.ts';

	interface Props {
		password: string;
	}

	let { password }: Props = $props();

	const strength = $derived(passwordStrength(password));
	const status = $derived<Status>(
		strength.level === 'strong' || strength.level === 'good' ? 'ok' : strength.level === 'fair' ? 'warn' : 'error'
	);
</script>

{#if strength.level !== 'empty'}
	<ProgressBar
		value={strength.score}
		size="sm"
		{status}
		showValue={false}
		label={t(`parametres-comptes.password.strength.${strength.level}`)}
		detail={password.length < PASSWORD_MIN
			? t('parametres-comptes.password.missing', { count: PASSWORD_MIN - password.length })
			: t('parametres-comptes.password.length', { count: password.length })}
	/>
{/if}
