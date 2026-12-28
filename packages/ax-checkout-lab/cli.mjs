#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { runAudit } from '../shared.mjs';
import { checkout } from './index.mjs';
await runAudit('ax-checkout-lab',checkout,fileURLToPath(new URL('./example.json',import.meta.url)));
