import pino from 'pino';
import { env } from './env';

export const logger = pino({
	level: env.logLevel,
	redact: {
		paths: [
			'apiKey',
			'api_key',
			'*.apiKey',
			'*.api_key',
			'*.encryptedApiKey',
			'encryptedApiKey',
			'encrypted_api_key',
			'req.headers.authorization',
			'req.headers["x-api-key"]',
			'Authorization',
			'tmdbAccessToken',
			'tmdbApiKey',
			'encryptionKey',
			'authPassword',
			'authSecret',
		],
		censor: '[Redacted]',
	},
});
