export const ROOT: string;
export const TEMPLATES_DIR: string;
export const hashBytes: (buf: Uint8Array | ArrayBuffer | string) => string;
export function docxParagraphs(buf: Uint8Array): { part: string; text: string; runs: string[] }[];
export function knownTags(root?: string): Set<string>;
