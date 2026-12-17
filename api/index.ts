import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../server';

let cachedApp: ReturnType<typeof createApiApp> | null = null;

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    if (!cachedApp) {
      cachedApp = createApiApp();
    }
    return cachedApp(req as never, res as never);
  } catch (err) {
    console.error(
      '[api/index] Handler initialization error:',
      err instanceof Error ? err.message : String(err)
    );
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        code: 'SERVERLESS_INIT_FAILED',
        message: 'تعذر تهيئة خادم الواجهة البرمجية على Vercel. راجع سجلات الخادم.',
      })
    );
  }
}
