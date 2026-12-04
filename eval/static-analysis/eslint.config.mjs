import tseslint from 'typescript-eslint';
import creedengo from '@creedengo/eslint-plugin';
export default [
  { files: ['**/*.{js,jsx,mjs,cjs,ts,tsx,mts}'], languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { '@creedengo': creedengo }, rules: Object.fromEntries(Object.keys(creedengo.rules).map((r) => [`@creedengo/${r}`, 'warn'])) },
];
