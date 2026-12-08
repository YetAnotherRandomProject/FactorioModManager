import type { LucideIcon } from '@lucide/svelte';
import type { Snippet } from 'svelte';

/** Composant d'icône Lucide (`import { Play } from '@lucide/svelte'`). */
export type IconComponent = LucideIcon;

/** Statuts visuels partagés (Badge, Alert, ProgressBar, StatTile, StatusDot…). */
export type Status = 'ok' | 'warn' | 'error' | 'info' | 'neutral';

export type ButtonVariant = 'default' | 'primary' | 'confirm' | 'danger' | 'ghost';
export type Size = 'sm' | 'md' | 'lg';

export interface SelectOption<V extends string | number = string> {
	value: V;
	label: string;
	disabled?: boolean;
}

export interface TabItem {
	id: string;
	label: string;
	icon?: IconComponent;
	/** Compteur affiché à droite du libellé. */
	badge?: string | number;
	disabled?: boolean;
}

export type SortDir = 'asc' | 'desc';

export interface Column<T> {
	/** Identifiant de colonne (sert aussi de clé de tri). */
	key: string;
	label: string;
	/** Valeur affichée par défaut (sinon `row[key]`). */
	value?: (row: T) => string | number | null | undefined;
	/** Rendu personnalisé de la cellule. */
	cell?: Snippet<[T]>;
	sortable?: boolean;
	/** Valeur de tri (sinon `value`, sinon `row[key]`). */
	sortValue?: (row: T) => string | number | null | undefined;
	align?: 'left' | 'right' | 'center';
	/** Largeur CSS, ex. `120px` ou `20%`. */
	width?: string;
	mono?: boolean;
	/** Masquée en dessous de 900 px de large. */
	hideOnNarrow?: boolean;
}

export interface StepItem {
	id: string;
	label: string;
	description?: string;
}

export interface KeyValueItem {
	label: string;
	value?: string | number | null;
	/** Rendu personnalisé de la valeur (prioritaire sur `value`). */
	snippet?: Snippet;
	mono?: boolean;
	hint?: string;
}

export type LogLevel =
	| 'debug'
	| 'info'
	| 'warn'
	| 'error'
	| 'chat'
	| 'join'
	| 'leave'
	| 'command'
	| 'system';

export interface LogLine {
	id: number | string;
	/** Horodatage en ms. */
	at: number;
	level: LogLevel;
	text: string;
	/** Origine facultative (nom de joueur, sous-système…). */
	source?: string;
}

export type DiffKind = 'added' | 'removed' | 'changed' | 'same';

export interface DiffItem {
	kind: DiffKind;
	label: string;
	from?: string | null;
	to?: string | null;
	note?: string;
}

export interface ChartSeries {
	label: string;
	values: number[];
	/** Variable CSS ou couleur ; par défaut `--c-chart-<n>`. */
	color?: string;
}

export interface MenuItem {
	label: string;
	icon?: IconComponent;
	onclick?: () => void;
	href?: string;
	danger?: boolean;
	disabled?: boolean;
	/** Trait de séparation avant l'élément. */
	separator?: boolean;
}
