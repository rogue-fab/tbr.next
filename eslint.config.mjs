import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "docs/**", ".claude/**", "**/*._off.tsx"] },
  ...nextCoreWebVitals,
  ...nextTypescript,
  // Product rows come from the database as loose JSON, so `any` is deliberate here.
  // Plain quotes in text render fine. The two hook rules are advice for the React Compiler, which this site doesn't use.
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "react/no-unescaped-entities": "off",
      "react-hooks/refs": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
  { files: ["**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
];

export default eslintConfig;
