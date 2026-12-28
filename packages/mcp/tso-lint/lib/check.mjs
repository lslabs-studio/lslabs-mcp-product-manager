import { specBasis, SPEC_VERSIONS } from './basis.mjs';
import { digest, isObject } from './input.mjs';
import { diagnose } from './diagnose.mjs';

function specFindings(tools, version) {
  const findings = [];
  const add = (rule, tool, field, detail) => findings.push({
    rule, kind: 'spec', axis: null, tool, field, neighbors: [], status: 'fail', evidence: 'verified', ...detail,
  });
  const seen = new Set();
  tools.forEach((tool, index) => {
    if (!/^[A-Za-z0-9_.-]{1,128}$/.test(tool.name)) {
      add('spec-tool-name', tool.name, '/name', {
        found: 'The name is longer than 128 characters or uses a character outside A-Z, a-z, 0-9, underscore, hyphen and dot.',
        change: 'Rename the tool, and keep the old name working while clients move.', level: 'SHOULD',
        basis: specBasis(version, 'server/tools#tool-names', 'Tool names SHOULD be 1 to 128 of the allowed characters'),
      });
    }
    if (seen.has(tool.name)) {
      add('spec-unique-name', tool.name, '/name', {
        found: `tools[${index}] repeats a name that is already in the list.`, change: 'Give each tool its own name.', level: 'SHOULD',
        basis: specBasis(version, 'server/tools#tool-names', 'Tool names SHOULD be unique within a server'),
      });
    }
    seen.add(tool.name);
    if (!isObject(tool.inputSchema) || tool.inputSchema.type !== 'object') {
      add('spec-input-schema', tool.name, '/inputSchema', {
        found: 'inputSchema is missing, null, or does not declare "type": "object" at its root.',
        change: 'Declare an object schema. For a tool without parameters use { "type": "object", "additionalProperties": false }.', level: 'MUST',
        basis: specBasis(version, 'server/tools#tool', 'inputSchema MUST be a valid JSON Schema object'),
      });
    }
    const output = tool.outputSchema;
    if (output !== undefined && (!isObject(output) || (version === '2025-11-25' && output.type !== 'object'))) {
      add('spec-output-schema', tool.name, '/outputSchema', {
        found: version === '2025-11-25' ? 'outputSchema does not have "type": "object" at its root, which this version requires.' : 'outputSchema is not a JSON Schema object.',
        change: 'Declare an object schema for structuredContent.', level: 'MUST',
        basis: specBasis(version, 'schema#tool-outputschema', 'The shape of outputSchema in the schema definition'),
      });
    }
  });
  return findings;
}

function untestedItems(tools) {
  const named = filter => tools.filter(filter).map(tool => tool.name);
  return [
    { tools: named(tool => !isObject(tool.outputSchema)), reason: 'No outputSchema, so nothing here says how success, no match and failure look. Record results to test them.' },
    { tools: named(tool => tool.annotations?.readOnlyHint === true), reason: 'readOnlyHint is set. It is a hint, not evidence that the tool changes nothing. Compare state before and after a call.' },
    { tools: named(() => true), reason: 'Which tool a client picks, and with which arguments. Definitions alone cannot show this. Run the cards with your client.' },
  ].filter(item => item.tools.length);
}

/** Reads definitions only. Nothing is called, so a diagnostic is a suspicion with a test attached. */
export function checkTools(tools, { spec = SPEC_VERSIONS[0], warnings = [] } = {}) {
  const untested = untestedItems(tools);
  const findings = [...specFindings(tools, spec), ...diagnose(tools, untested)];
  return { spec, tools: tools.length, tools_ref: digest(tools), warnings, findings, untested };
}
