// Every route is served under /v1 (URI versioning). A breaking change gets a
// new version on just the routes it touches, alongside the old ones.
export const API_VERSION = '1';
export const API_PREFIX = `/v${API_VERSION}`;
