/** Structure de la navigation (PLAN.md §6.2). Les libellés sont des clés i18n du module `nav`. */
import {
	CircleArrowUp,
	Boxes,
	ClipboardList,
	Cpu,
	FolderOpen,
	LayoutDashboard,
	ListChecks,
	Package,
	Settings,
	SquarePlus,
	SquareTerminal,
	UserCog,
	Users
} from '@lucide/svelte';
import type { Permission } from '#lib/mock/session.svelte.ts';
import type { IconComponent } from '#lib/ui/types.ts';

export interface NavItem {
	id: string;
	href: string;
	labelKey: string;
	icon: IconComponent;
	/** Masqué si le rôle courant n'a pas cette permission. */
	permission?: Permission;
	/** Préfixes d'URL supplémentaires qui activent l'entrée. */
	match?: string[];
}

export interface NavGroup {
	id: string;
	labelKey: string;
	items: NavItem[];
}

export const NAV: NavGroup[] = [
	{
		id: 'operate',
		labelKey: 'nav.groups.operate',
		items: [
			{ id: 'dashboard', href: '/', labelKey: 'nav.items.dashboard', icon: LayoutDashboard },
			{ id: 'console', href: '/console', labelKey: 'nav.items.console', icon: SquareTerminal },
			{ id: 'players', href: '/players', labelKey: 'nav.items.players', icon: Users }
		]
	},
	{
		id: 'games',
		labelKey: 'nav.groups.games',
		items: [
			{ id: 'saves', href: '/saves', labelKey: 'nav.items.saves', icon: FolderOpen },
			{ id: 'new-game', href: '/new-game', labelKey: 'nav.items.newGame', icon: SquarePlus, permission: 'game.manage' }
		]
	},
	{
		id: 'mods',
		labelKey: 'nav.groups.mods',
		items: [
			{ id: 'modpacks', href: '/modpacks', labelKey: 'nav.items.modpacks', icon: Boxes },
			{ id: 'mods', href: '/mods', labelKey: 'nav.items.mods', icon: Package },
			{ id: 'updates', href: '/updates', labelKey: 'nav.items.updates', icon: CircleArrowUp }
		]
	},
	{
		id: 'system',
		labelKey: 'nav.groups.system',
		items: [
			{ id: 'headless', href: '/headless', labelKey: 'nav.items.headless', icon: Cpu },
			{ id: 'tasks', href: '/tasks', labelKey: 'nav.items.tasks', icon: ListChecks },
			{ id: 'audit', href: '/audit', labelKey: 'nav.items.audit', icon: ClipboardList },
			{ id: 'settings', href: '/settings', labelKey: 'nav.items.settings', icon: Settings, permission: 'settings.manage' },
			{ id: 'accounts', href: '/accounts', labelKey: 'nav.items.accounts', icon: UserCog, permission: 'accounts' }
		]
	}
];

export function isActive(item: NavItem, pathname: string): boolean {
	if (item.href === '/') return pathname === '/';
	return [item.href, ...(item.match ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
