function hashString(value: string): number {
	let hash = 0;
	for (let index = 0; index < value.length; index += 1) {
		hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
	}
	return hash;
}

export function avatarInitials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return '?';
	if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
	return `${parts[0].slice(0, 1)}${parts[parts.length - 1].slice(0, 1)}`.toUpperCase();
}

export function avatarFallbackHue(name: string): number {
	return hashString(name.trim().toLowerCase()) % 360;
}

export function avatarFallbackBackground(name: string): string {
	const hue = avatarFallbackHue(name);
	return `linear-gradient(165deg, hsl(${hue} 28% 32%) 0%, hsl(${hue} 32% 18%) 55%, hsl(${hue} 28% 12%) 100%)`;
}
