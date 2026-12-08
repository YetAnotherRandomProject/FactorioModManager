<!-- Cadre des écrans hors session (connexion, setup initial). -->
<script lang="ts">
	import type { LayoutProps } from './$types';
	import { i18n, setLocale, t, type Locale } from '#lib/i18n/index.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { Segmented } from '#lib/ui/index.ts';

	let { children }: LayoutProps = $props();
</script>

<div class="auth">
	<div class="lang">
		<Segmented
			size="sm"
			label={t('nav.topbar.language')}
			value={i18n.locale}
			options={[
				{ value: 'fr' as Locale, label: 'FR' },
				{ value: 'en' as Locale, label: 'EN' }
			]}
			onchange={(locale) => setLocale(locale)}
		/>
	</div>
	<main class="content">
		<div class="brand">
			<span class="logo" aria-hidden="true"></span>
			<div>
				<p class="app">{t('common.app.fullName')}</p>
				<p class="server">{SERVER.name}</p>
			</div>
		</div>
		{@render children()}
	</main>
</div>

<style>
	.auth {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 100vh;
		padding: var(--sp-7) var(--sp-4);
		background:
			radial-gradient(ellipse at 50% 30%, rgba(255, 159, 27, 0.08), transparent 60%),
			repeating-linear-gradient(45deg, transparent 0 22px, rgba(255, 255, 255, 0.012) 22px 44px);
	}

	.lang {
		position: absolute;
		top: var(--sp-4);
		right: var(--sp-4);
	}

	.content {
		display: flex;
		flex-direction: column;
		gap: var(--sp-5);
		width: min(100%, 460px);
	}

	.content:has(:global(.wide)) {
		width: min(100%, 720px);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
		padding: 0 var(--sp-2);
	}

	.logo {
		width: 40px;
		height: 40px;
		border-radius: 50%;
		background:
			radial-gradient(circle, var(--c-page) 0 7px, transparent 7.5px),
			radial-gradient(circle, var(--c-orange) 0 14px, transparent 14.5px),
			conic-gradient(var(--c-orange) 0 10%, transparent 10% 20%, var(--c-orange) 20% 30%, transparent 30% 40%, var(--c-orange) 40% 50%, transparent 50% 60%, var(--c-orange) 60% 70%, transparent 70% 80%, var(--c-orange) 80% 90%, transparent 90%);
		filter: drop-shadow(0 2px 0 #000);
	}

	.app {
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}

	.server {
		font-size: var(--fs-xl);
		font-weight: 700;
		color: var(--c-heading);
	}
</style>
