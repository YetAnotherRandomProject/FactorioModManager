/**
 * Horloge réactive partagée (rafraîchie chaque seconde) pour les durées et dates relatives :
 *   formatRelative(entry.at, clock.now)
 */
class Clock {
	now = $state(Date.now());

	constructor() {
		if (typeof window !== 'undefined') {
			setInterval(() => (this.now = Date.now()), 1000);
		}
	}
}

export const clock = new Clock();
