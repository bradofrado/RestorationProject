/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation.
 * This is especially useful for Docker builds.
 */
if (!process.env.SKIP_ENV_VALIDATION) {
  await import('./src/env.mjs');
}

/** @type {import("next").NextConfig} */
const config = {
  eslint: { dirs: ['src', 'tests'] },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'necgqvap1g3t014x.public.blob.vercel-storage.com',
      },
    ],
  },
  reactStrictMode: true,
};
export default config;
