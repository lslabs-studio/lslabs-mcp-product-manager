// Both optional viewers share one inliner. This tool owns its payload and assets.
import {standalone as bundle} from '../../../../scripts/standalone.mjs';

export function standalone(payload) {
  return bundle(payload,new URL('../',import.meta.url));
}
