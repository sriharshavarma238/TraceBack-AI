import tseslint from "typescript-eslint";
export default [
  {
    ignores: [
      ".data/**",
      "dist/**",
      "dist-api/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  ...tseslint.configs.recommended,
];
