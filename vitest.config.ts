import { defineConfig } from 'vitest/config';

// The quick run, which is the hook: everything in `test/` but `test/slow/`, whose tests play a whole cave
// through and are run by `npm run test:slow`, as part of the full check. A test that takes seconds alone is given
// 20 s of its own, so that a busy machine does not fail the hook; one that takes longer than that is moved out.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    exclude: ['test/slow/**', 'node_modules/**'],
    environment: 'node',
  },
});
