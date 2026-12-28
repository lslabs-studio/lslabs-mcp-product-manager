// Builds commands an agent can run as printed, with full paths already filled in.
import { fileURLToPath } from 'node:url';

export const CLI=fileURLToPath(new URL('../../../cli.mjs',import.meta.url));
export const quote=text=>'"'+text+'"';
export const command=(name,root,...rest)=>['node',quote(CLI),name,quote(root),...rest].join(' ');
