import 'dotenv/config';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runFirstSuperAdminInitialization } from '../server/superAdminInit';

const isEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  runFirstSuperAdminInitialization()
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[init-super-admin] Failed:', message);
      process.exit(1);
    });
}
