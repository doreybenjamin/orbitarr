export type ArrKind = 'radarr' | 'sonarr';

export type PublicArrInstance = {
	id: string;
	type: ArrKind;
	name: string;
	baseUrl: string;
	enabled: boolean;
	defaultRootFolderPath: string | null;
	lastTestedAt: string | null;
	lastTestOk: boolean | null;
	lastTestError: string | null;
	version: string | null;
};

export type QualityProfile = {
	id?: string;
	externalId?: number;
	name: string;
};

export type ArrTag = {
	id?: string;
	externalId?: number;
	label: string;
};

export type ArrSnapshot = {
	instance: PublicArrInstance | null;
	qualityProfiles: QualityProfile[];
	tags: ArrTag[];
};
