import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function readNodeBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function localHobbyApiPlugin(): Plugin {
  return {
    name: "local-hobby-api",
    configureServer(server) {
      server.middlewares.use(
        "/api/hobby",
        async (req: IncomingMessage & { originalUrl?: string }, res: ServerResponse) => {
          try {
            const method = req.method ?? "GET";
            const origin = `http://${req.headers.host ?? "localhost:5173"}`;
            const url = new URL(req.originalUrl ?? req.url ?? "/api/hobby", origin);
          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (typeof value === "string") headers.set(key, value);
            else if (Array.isArray(value)) headers.set(key, value.join(", "));
          }

          const hasBody = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
          const rawBody = hasBody ? await readNodeBody(req) : undefined;
          const webRequest = new Request(url, {
            method,
            headers,
            body: rawBody && rawBody.length > 0 ? new Uint8Array(rawBody) : undefined,
          });

          const mod = await server.ssrLoadModule("/api/hobby.ts");
          const webResponse: Response = await mod.default.fetch(webRequest);

          res.statusCode = webResponse.status;
          webResponse.headers.forEach((val, key) => {
            res.setHeader(key, val);
          });
          const buf = Buffer.from(await webResponse.arrayBuffer());
          res.end(buf);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : "Internal error" }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localHobbyApiPlugin()],
  server: {
    host: "127.0.0.1",
    cors: false,
  },
});
