import { KeyRound, Keyboard, Palette, ShieldCheck, UserRound, Users } from 'lucide-svelte';

/**
 * The settings directory, one list for both shapes: the desktop shell's
 * section nav and the phone index (`/settings`). A new section is one entry
 * here plus its child route — the nav and the index never drift.
 *
 * `adminOnly` entries render ONLY when the principal holds their scope;
 * lumen enforces underneath regardless (affordance, never enforcement).
 */
export interface SettingsSection {
	href: string;
	label: string;
	/** The phone index's second line — what the section actually holds. */
	summary: string;
	group: 'account' | 'access';
	icon: typeof UserRound;
	adminOnly?: boolean;
}

export const SETTINGS_GROUPS: { group: SettingsSection['group']; label: string }[] = [
	{ group: 'account', label: 'Account' },
	{ group: 'access', label: 'Access' }
];

export const SETTINGS_SECTIONS: SettingsSection[] = [
	{
		href: '/settings/profile',
		label: 'Profile',
		summary: 'Name, email, access',
		group: 'account',
		icon: UserRound
	},
	{
		href: '/settings/appearance',
		label: 'Appearance',
		summary: 'Theme, light and dark',
		group: 'account',
		icon: Palette
	},
	{
		href: '/settings/editor',
		label: 'Editor',
		summary: 'Writing mode and Vim',
		group: 'account',
		icon: Keyboard
	},
	{
		href: '/settings/security',
		label: 'Security',
		summary: 'Password, passkeys',
		group: 'access',
		icon: ShieldCheck
	},
	{
		href: '/settings/scopes',
		label: 'Scopes',
		summary: 'The assignable scope catalog',
		group: 'access',
		icon: KeyRound,
		adminOnly: true
	},
	{
		href: '/admin/users',
		label: 'Users',
		summary: 'Members and roles',
		group: 'access',
		icon: Users,
		adminOnly: true
	}
];

/** The entries a principal may SEE: the scoped ones drop out, never paint
 *  as dead doors. `users:manage` is the one gate in the directory today. */
export function visibleSettingsSections(held: (scope: string) => boolean): SettingsSection[] {
	return SETTINGS_SECTIONS.filter((s) => !s.adminOnly || held('users:manage'));
}
