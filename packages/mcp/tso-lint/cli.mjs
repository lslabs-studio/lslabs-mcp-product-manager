#!/usr/bin/env node
import {runTso} from './lib/command.mjs';

process.exitCode=runTso(process.argv.slice(2));
