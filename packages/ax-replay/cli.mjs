#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { runAudit } from '../shared.mjs';
import { replay } from './index.mjs';
await runAudit('ax-replay',replay,fileURLToPath(new URL('./example.json',import.meta.url)));
