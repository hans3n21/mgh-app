import type { NextConfig } from "next";

// Produktbilder des Shops verkleinert die App selbst (Lager: Inventur,
// Packliste). Der Shop liefert keine kleinen Vorschauen unter festem Namen und
// verbietet dem Browser das Zwischenspeichern; so wird jedes Bild nur einmal
// geholt und verkleinert und dann 30 Tage aus .next/cache/images geliefert.
function shopImageHosts(): string[] {
  try {
    const host = new URL(process.env.WC_BASE_URL || '').hostname;
    const bare = host.replace(/^www\./, '');
    return Array.from(new Set([host, bare, `www.${bare}`]));
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  poweredByHeader: false,

  images: {
    remotePatterns: shopImageHosts().map((hostname) => ({ protocol: 'https' as const, hostname })),
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },

  // Performance optimizations for development
  turbopack: {
    // Reduce file watching sensitivity
    resolveAlias: {},
  },
  
  // Reduce unnecessary rebuilds
  webpack: (config, { dev, isServer }) => {
    if (dev && !isServer) {
      // Optimize file watching
      config.watchOptions = {
        poll: 1000,
        aggregateTimeout: 300,
        ignored: [
          '**/node_modules/**',
          '**/.git/**',
          '**/.next/**',
          '**/dist/**',
          // Python-Umgebungen und Modelldateien der lokalen KI-Dienste
          // (services/*/.venv, services/*/data): zigtausend Dateien und
          // mehrere GB. Mit Polling legte das den Dev-Server lahm.
          '**/.venv/**',
          '**/services/*/data/**',
          '**/__pycache__/**',
        ],
      };
    }
    return config;
  },
};

export default nextConfig;
