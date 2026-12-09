export type TalentRoleType =
	| 'actor'
	| 'director'
	| 'cinematographer'
	| 'writer'
	| 'producer'
	| 'composer'
	| 'editor'
	| 'creator'
	| 'crew';

export const TALENT_ROLE_TYPES: TalentRoleType[] = [
	'actor',
	'director',
	'writer',
	'producer',
	'cinematographer',
	'composer',
	'editor',
	'creator',
	'crew',
];

export const TALENT_ROLE_LABELS: Record<TalentRoleType, string> = {
	actor: 'Actor',
	director: 'Director',
	writer: 'Writer',
	producer: 'Producer',
	cinematographer: 'Cinematographer',
	composer: 'Composer',
	editor: 'Editor',
	creator: 'Creator',
	crew: 'Other crew',
};

export function isTalentRoleType(value: string): value is TalentRoleType {
	return (TALENT_ROLE_TYPES as string[]).includes(value);
}

export function talentRoleFilterClass(roleType: TalentRoleType): string {
	return `filter-tab-role filter-tab-role-${roleType}`;
}

export function roleFromDepartment(department: string | null | undefined): TalentRoleType | null {
	switch ((department ?? '').toLowerCase()) {
		case 'acting':
			return 'actor';
		case 'directing':
			return 'director';
		case 'writing':
			return 'writer';
		case 'production':
			return 'producer';
		case 'editing':
			return 'editor';
		case 'camera':
			return 'cinematographer';
		case 'sound':
			return 'composer';
		default:
			return null;
	}
}

export function defaultAutomationRoles(knownForDepartment: string | null | undefined): TalentRoleType[] {
	const role = roleFromDepartment(knownForDepartment);
	return role ? [role] : [];
}

export function roleFromCredit(
	creditType: 'cast' | 'crew',
	department: string | null,
	job: string | null,
): TalentRoleType {
	if (creditType === 'cast') {
		return 'actor';
	}
	const j = (job ?? '').toLowerCase().trim();
	if (j.includes('assistant director') || j.includes('second unit director')) {
		return 'crew';
	}
	if (j.includes('director of photography') || j === 'cinematographer') {
		return 'cinematographer';
	}
	if (j === 'director' || j === 'co-director' || j === 'co director') {
		return 'director';
	}
	if (j === 'creator' || j.includes('created by') || j === 'showrunner') {
		return 'creator';
	}
	if (j.includes('original music') || j === 'composer' || j === 'music') {
		return 'composer';
	}
	if (j.includes('screenplay') || j.includes('writer') || j === 'story') {
		return 'writer';
	}
	if (j.includes('producer')) {
		return 'producer';
	}
	if (j.includes('editor')) {
		return 'editor';
	}
	if (!j) {
		return roleFromDepartment(department) ?? 'crew';
	}
	return 'crew';
}

export function creditMatchesAutomation(
	selectedRoles: readonly string[],
	credit: { creditType: 'cast' | 'crew'; department: string | null; job: string | null },
): boolean {
	if (selectedRoles.length === 0) {
		return false;
	}
	const role = roleFromCredit(credit.creditType, credit.department, credit.job);
	return selectedRoles.includes(role);
}

export type TalentCreditRow = {
	creditType: 'cast' | 'crew';
	department: string | null;
	job: string | null;
	character: string | null;
};

/** Lower rank = more important for filmography / upcoming role labels. */
const ROLE_DISPLAY_RANK: Record<TalentRoleType, number> = {
	creator: 0,
	director: 1,
	actor: 2,
	writer: 3,
	cinematographer: 4,
	composer: 5,
	editor: 6,
	producer: 7,
	crew: 8,
};

export function talentRoleRank(role: TalentRoleType): number {
	return ROLE_DISPLAY_RANK[role] ?? 99;
}

export function talentCreditDisplayLabel(credit: TalentCreditRow): string {
	if (credit.creditType === 'cast') {
		const character = credit.character?.trim();
		if (character) {
			return character;
		}
		return TALENT_ROLE_LABELS.actor;
	}
	const job = credit.job?.trim();
	if (job) {
		return job;
	}
	const role = roleFromCredit(credit.creditType, credit.department, credit.job);
	return TALENT_ROLE_LABELS[role];
}

export function pickPrimaryTalentCredit<T extends TalentCreditRow>(credits: T[]): T | null {
	if (credits.length === 0) {
		return null;
	}
	return credits.reduce((best, current) => {
		const bestRole = roleFromCredit(best.creditType, best.department, best.job);
		const currentRole = roleFromCredit(current.creditType, current.department, current.job);
		const bestRank = talentRoleRank(bestRole);
		const currentRank = talentRoleRank(currentRole);
		if (currentRank < bestRank) {
			return current;
		}
		if (currentRank > bestRank) {
			return best;
		}
		return talentCreditDisplayLabel(current).length > talentCreditDisplayLabel(best).length ? current : best;
	});
}

export function mergeTalentCreditFields(credits: TalentCreditRow[]): {
	character: string | null;
	job: string | null;
} {
	const primary = pickPrimaryTalentCredit(credits);
	if (!primary) {
		return { character: null, job: null };
	}
	if (primary.creditType === 'cast') {
		return { character: primary.character, job: null };
	}
	return { character: null, job: primary.job };
}
