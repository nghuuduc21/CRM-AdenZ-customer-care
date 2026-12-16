import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
mkdirSync('.local', { recursive: true });
if (!existsSync('.env'))
  writeFileSync('.env', 'CRM_DB_PASSWORD=' + randomBytes(32).toString('hex') + '\n', { mode: 0o600 });
const gitSSL = 'C:/Program Files/Git/usr/bin/openssl.exe';
if (!existsSync('.local/cert.pem') || !existsSync('.local/key.pem'))
  execFileSync(
    existsSync(gitSSL) ? gitSSL : 'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '365',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost,IP:127.0.0.1',
      '-keyout',
      '.local/key.pem',
      '-out',
      '.local/cert.pem',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
console.log('Đã chuẩn bị cấu hình cục bộ.');
