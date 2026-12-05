export interface ServiceReadiness {
  database: boolean;
  authSecret: boolean;
  blob: boolean;
  ably: boolean;
  openai: boolean;
}

export function getServiceReadiness(): ServiceReadiness {
  return {
    database: Boolean(process.env.DATABASE_URL?.trim()),
    authSecret: Boolean(process.env.BETTER_AUTH_SECRET?.trim()),
    blob: Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim()),
    ably: Boolean(process.env.ABLY_API_KEY?.trim()),
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
  };
}

export function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getAppBaseUrl(): string {
  if (process.env.BETTER_AUTH_URL?.trim()) {
    return process.env.BETTER_AUTH_URL.trim().replace(/\/+$/, "");
  }
  if (process.env.VERCEL_URL?.trim()) {
    return `https://${process.env.VERCEL_URL.trim()}`;
  }
  return "http://localhost:3000";
}
