import { cp, mkdir } from 'node:fs/promises';
import { URL } from 'node:url';
await mkdir(new URL('../dist/web/public/', import.meta.url), { recursive: true });
await cp(new URL('../web/', import.meta.url), new URL('../dist/web/public/', import.meta.url), { recursive: true });
