import tseslint from "typescript-eslint";
export default [
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: { parser: tseslint.parser },
    rules: {
      "no-debugger": "error",
      "no-unreachable": "error",
      "no-duplicate-case": "error",
      "no-dupe-keys": "error",
      "no-constant-condition": "error",
      "no-fallthrough": "error",
      "no-empty": "error",
      "no-self-assign": "error",
    },
  },
];
