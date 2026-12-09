export class JobError extends Error {
	constructor(
		message: string,
		readonly retryable: boolean,
		readonly status = 500,
	) {
		super(message);
		this.name = 'JobError';
	}
}

export function isRetryableError(error: unknown): boolean {
	if (error instanceof JobError) {
		return error.retryable;
	}
	if (error instanceof Error && 'status' in error) {
		const status = (error as { status: unknown }).status;
		if (typeof status === 'number') {
			if (status === 429 || status >= 500) {
				return true;
			}
			if (status >= 400 && status < 500) {
				return false;
			}
		}
	}
	return true;
}
