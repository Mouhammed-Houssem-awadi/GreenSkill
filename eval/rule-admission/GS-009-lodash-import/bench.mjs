// Bundle size (bytes), not time. Reported via speedup = before_bytes/after_bytes; "significant" trivially since deterministic.
import { build } from 'esbuild';
async function size(code) {
  const r = await build({ stdin: { contents: code, resolveDir: process.cwd() }, bundle: true, minify: true, write: false, format: 'esm', platform: 'browser', logLevel: 'silent' });
  return r.outputFiles[0].contents.length;
}
export default {
  id: 'GS-009', title: "import _ from 'lodash' vs 'lodash/debounce' (bundle bytes, esbuild minified)", sizes: [1], minGain: 2,
  setup() { return {}; },
  async before() { return size("import _ from 'lodash'; console.log(_.debounce(()=>1,10));"); },
  async after() { return size("import debounce from 'lodash/debounce'; console.log(debounce(()=>1,10));"); },
};
