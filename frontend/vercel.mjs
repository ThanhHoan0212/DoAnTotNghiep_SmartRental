const backendOrigin = process.env.BACKEND_ORIGIN;
if (!backendOrigin || !URL.canParse(backendOrigin)) {
  throw new Error('Set BACKEND_ORIGIN to the public HTTPS URL of the SmartRental backend.');
}

const backendUrl = new URL(backendOrigin);
if (backendUrl.protocol !== 'https:' || backendUrl.href !== `${backendUrl.origin}/`) {
  throw new Error('BACKEND_ORIGIN must be an HTTPS origin without a path, query, or credentials.');
}

export const config = {
  framework: 'vite',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  rewrites: [
    { source: '/api/:path*', destination: `${backendUrl.origin}/api/:path*` },
    { source: '/(.*)', destination: '/index.html' },
  ],
};
