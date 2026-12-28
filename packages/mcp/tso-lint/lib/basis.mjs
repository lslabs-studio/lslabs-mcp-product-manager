import { InputError } from './input.mjs';

export const SPEC_VERSIONS = ['2026-07-28', '2025-11-25'];
const TCC = 'https://lslabs.tw/en/blog/tool-metadata-tcc/';

export function specBasis(version, page, statement) {
  if (!SPEC_VERSIONS.includes(version)) throw new InputError(`Unknown MCP specification version ${version}. Use ${SPEC_VERSIONS.join(' or ')}`);
  return { source: `MCP ${version}`, statement, url: `https://modelcontextprotocol.io/specification/${version}/${page}` };
}

const lsLabs = (anchor, statement) => ({ source: 'LS-Labs TCC v0.1', statement, url: `${TCC}#${anchor}` });

export const FIT = lsLabs('sec-tcc', 'Task fit: the definitions must show which tool suits a task, and when to ask or stop');
export const RESULT = lsLabs('findings-sub-1', 'Call and result: the contract must say what each returned state means');
export const EVIDENCE = lsLabs('sec-case-card', 'Evidence gate: a claim about behaviour needs a source other than the claim');
