import { main } from "./main.js";
import { shutdownOnSignal } from "./signals.js";

main(process.env)
  .then((running) => {
    shutdownOnSignal(running, {
      on: (signal, handler) => process.on(signal, handler),
      exit: (code) => process.exit(code),
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
    });
  })
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
