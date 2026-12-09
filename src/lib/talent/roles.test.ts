import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { creditMatchesAutomation, isTalentRoleType, mergeTalentCreditFields, pickPrimaryTalentCredit, roleFromCredit, roleFromDepartment } from './roles';

describe('talent roles', () => {
	it('maps known_for department', () => {
		assert.equal(roleFromDepartment('Acting'), 'actor');
		assert.equal(roleFromDepartment('Directing'), 'director');
		assert.equal(roleFromDepartment('Catering'), null);
	});

	it('maps credits without treating all sound as composer', () => {
		assert.equal(roleFromCredit('cast', 'Acting', null), 'actor');
		assert.equal(roleFromCredit('crew', 'Camera', 'Director of Photography'), 'cinematographer');
		assert.equal(roleFromCredit('crew', 'Sound', 'Sound Mixer'), 'crew');
		assert.equal(roleFromCredit('crew', 'Sound', 'Original Music Composer'), 'composer');
		assert.equal(roleFromCredit('crew', 'Directing', 'Director'), 'director');
		assert.equal(roleFromCredit('crew', 'Directing', 'First Assistant Director'), 'crew');
		assert.equal(roleFromCredit('crew', 'Writing', 'Showrunner'), 'creator');
		assert.equal(roleFromCredit('crew', 'Production', 'Executive Producer'), 'producer');
	});

	it('only automates selected jobs', () => {
		assert.equal(
			creditMatchesAutomation(['director'], {
				creditType: 'crew',
				department: 'Directing',
				job: 'Director',
			}),
			true,
		);
		assert.equal(
			creditMatchesAutomation(['director'], {
				creditType: 'crew',
				department: 'Production',
				job: 'Producer',
			}),
			false,
		);
		assert.equal(
			creditMatchesAutomation([], {
				creditType: 'crew',
				department: 'Directing',
				job: 'Director',
			}),
			false,
		);
	});

	it('accepts only known filmography role filters', () => {
		assert.equal(isTalentRoleType('director'), true);
		assert.equal(isTalentRoleType('crew'), true);
		assert.equal(isTalentRoleType('assistant'), false);
	});

	it('prefers the strongest role when a talent has several credits on one title', () => {
		const primary = pickPrimaryTalentCredit([
			{
				creditType: 'crew',
				department: 'Production',
				job: 'Executive Producer',
				character: null,
			},
			{
				creditType: 'crew',
				department: 'Writing',
				job: 'Creator',
				character: null,
			},
		]);
		assert.equal(primary?.job, 'Creator');
		assert.deepEqual(
			mergeTalentCreditFields([
				{
					creditType: 'crew',
					department: 'Production',
					job: 'Executive Producer',
					character: null,
				},
				{
					creditType: 'crew',
					department: 'Directing',
					job: 'Director',
					character: null,
				},
			]),
			{ character: null, job: 'Director' },
		);
	});
});
