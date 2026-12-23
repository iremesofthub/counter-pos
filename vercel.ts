import { routes, type VercelConfig } from '@vercel/config/v1';

export const config: VercelConfig = {
  buildCommand: 'cd web && npm run build',
  outputDirectory: 'web/.next',
  devCommand: 'cd web && npm run dev',
  installCommand: 'cd web && npm install',
  framework: 'nextjs',
  rewrites: [
    // Add any rewrites if needed
  ],
  redirects: [
    // Add any redirects if needed
  ],
  headers: [
    routes.cacheControl('/static/(.*)', { public: true, maxAge: '1 week', immutable: true }),
    routes.cacheControl('/public/(.*)', { public: true, maxAge: '1 week', immutable: true }),
  ],
  // Scheduled jobs: use `schedules` (Vercel Schedules), not legacy `crons`
  schedules: [
    // Add any scheduled jobs if needed
  ],
};