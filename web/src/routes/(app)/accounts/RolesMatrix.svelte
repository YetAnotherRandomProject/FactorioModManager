<!-- Tableau des droits par rôle (lecture seule), tiré de ROLE_PERMISSIONS. -->
<script lang="ts">
	import { Check, Minus } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { ROLE_PERMISSIONS, ROLES, type Permission } from '#lib/mock/session.svelte.ts';

	const PERMISSIONS: Permission[] = [
		'server.control',
		'console.basic',
		'players.manage',
		'console.all',
		'console.lua',
		'players.admins',
		'game.manage',
		'settings.manage',
		'secrets',
		'accounts'
	];
</script>

<table class="matrix">
	<thead>
		<tr>
			<th scope="col">{t('parametres-comptes.accounts.roles.permission')}</th>
			{#each ROLES as role (role)}
				<th scope="col" class="role">{t(`common.roles.${role}`)}</th>
			{/each}
		</tr>
	</thead>
	<tbody>
		{#each PERMISSIONS as permission (permission)}
			<tr>
				<th scope="row">{t(`parametres-comptes.accounts.roles.permissions.${permission}`)}</th>
				{#each ROLES as role (role)}
					{@const allowed = ROLE_PERMISSIONS[role].includes(permission)}
					<td class:allowed>
						{#if allowed}
							<Check size={15} aria-label={t('common.actions.yes')} />
						{:else}
							<Minus size={15} aria-label={t('common.actions.no')} />
						{/if}
					</td>
				{/each}
			</tr>
		{/each}
	</tbody>
</table>

<style>
	.matrix {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--fs-sm);
	}

	th,
	td {
		height: var(--row-h);
		padding: 0 var(--sp-3);
		text-align: left;
	}

	thead th {
		color: var(--c-heading);
		font-weight: 700;
		border-bottom: 1px solid var(--c-divider);
	}

	tbody tr:nth-child(even) {
		background: var(--c-row-alt);
	}

	tbody th {
		font-weight: 400;
	}

	.role,
	td {
		text-align: center;
		width: 16%;
	}

	td {
		color: var(--c-text-dim);
	}

	td.allowed {
		color: var(--c-ok);
	}
</style>
