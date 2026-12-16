import { work } from './work.ts';
import express from 'express';
import { api } from './api.ts';
import { auth } from './auth.ts';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
export const app = express();
app.disable('x-powered-by');
app.use('/api/v1', api);
app.use('/internal', express.json({ limit: '64kb' }), auth, work, (_req, res) => {
  res.status(404).json({ error: 'Không tìm thấy' });
});
const web = join(process.cwd(), 'web/dist');
app.use(express.static(web, { redirect: false }));
app.get('/{*path}', (req, res) => res.sendFile(join(web, 'index.html')));
app.use(((e, req, res, next) => {
  const status = e.code === '23505' ? 409 : e.status || 500;
  res
    .status(status)
    .json({
      error:
        status === 409
          ? 'Dữ liệu đã tồn tại'
          : status >= 500
            ? 'Không xử lý được yêu cầu'
            : e.type
              ? 'Dữ liệu không hợp lệ'
              : e.message,
    });
}) as express.ErrorRequestHandler);
export function server() {
  return createServer({ key: readFileSync('.local/key.pem'), cert: readFileSync('.local/cert.pem') }, app);
}
