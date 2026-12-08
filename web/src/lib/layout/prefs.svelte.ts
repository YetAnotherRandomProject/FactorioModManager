/** Préférences d'affichage locales (densité), persistées dans localStorage. */
import type { Density } from '#lib/theme/index.ts';

const KEY = 'fmm.density';

function initial(): Density {
	if (typeof localStorage === 'undefined') return 'normal';
	return localStorage.getItem(KEY) === 'compact' ? 'compact' : 'normal';
}

class Prefs {
	density = $state<Density>(initial());

	setDensity(density: Density): void {
		this.density = density;
		if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, density);
	}

	toggleDensity(): void {
		this.setDensity(this.density === 'compact' ? 'normal' : 'compact');
	}
}

export const prefs = new Prefs();
