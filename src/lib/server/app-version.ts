import { version } from '../../../package.json';
import { ImageUpdateCheck } from './image-update';
import { logger } from './logger';

export const appVersion = version;

export const imageUpdates = new ImageUpdateCheck({
	currentVersion: version,
	onFailure: (message) => logger.warn(message),
});
