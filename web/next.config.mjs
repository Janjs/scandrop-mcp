/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // The hosted MCP server, which runs next to this app. See scandrop/remote.py.
  rewrites: async () =>
    ["/mcp", "/scenes", "/scenes/:path*"].map((source) => ({ source, destination: `http://127.0.0.1:7374${source}` })),
  // Scans can be up to 100 MB, and take longer than the default 30 seconds to import.
  experimental: { proxyTimeout: 180_000, proxyClientMaxBodySize: "110mb" },
};

export default nextConfig;
