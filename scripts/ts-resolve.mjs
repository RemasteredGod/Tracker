// Lets node's built-in TypeScript support follow the app's extensionless imports ("./dates") in tests.
// Use: node --import ./scripts/ts-resolve.mjs --test scripts/<file>.test.mjs
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (e) {
      if (e?.code === "ERR_MODULE_NOT_FOUND" && specifier.startsWith(".") && !/\.[a-z]+$/.test(specifier)) {
        return next(`${specifier}.ts`, context);
      }
      throw e;
    }
  },
});
