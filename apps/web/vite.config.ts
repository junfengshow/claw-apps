import type { IncomingMessage } from "node:http";
import { resolve } from "node:path";
import { readLocalGatewayToken } from "@claw-apps/openclaw/local-gateway-config";
import { createLocalModelSettings, ModelSettingsError } from "@claw-apps/openclaw/local-model-settings";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { DEV_GATEWAY_TOKEN_PATH } from "./src/services/gateway-token.ts";
import { DEV_MODEL_SETTINGS_PATH } from "./src/services/model-settings.ts";

const LOCAL_WEB_PORT = 5173;

async function readSettingsUpdate(request: IncomingMessage) {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
    throw new ModelSettingsError("模型配置请求必须使用 JSON。");
  }
  let body = "";
  request.setEncoding("utf8");
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16_384) throw new ModelSettingsError("模型配置内容过长。");
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new ModelSettingsError("模型配置格式无效。");
  }
}

function devGatewaySettings(): Plugin {
  return {
    name: "claw-apps:dev-gateway-settings",
    apply: "serve",
    configureServer(server) {
      const { host, port, strictPort } = server.config.server;
      if (host !== "127.0.0.1" || !port || !strictPort) return;

      const localModelSettings = createLocalModelSettings();
      const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      server.middlewares.use(async (request, response, next) => {
        const models = request.url === DEV_MODEL_SETTINGS_PATH;
        if (!models && request.url !== DEV_GATEWAY_TOKEN_PATH) return next();

        response.setHeader("Cache-Control", "no-store");
        const requestHost = request.headers.host;
        const save = models && request.method === "PUT";
        // 第一步，只接受当前本机开发页面发出的同源请求，再访问开发网关配置。
        if ((!save && request.method !== "POST") || request.socket.remoteAddress !== "127.0.0.1"
          || !requestHost || !allowedHosts.includes(requestHost) || request.headers.origin !== `http://${requestHost}`) {
          response.statusCode = 403;
          return response.end();
        }

        // 第二步，按接口读取当前值，或提交经过校验的模型配置。
        try {
          if (models) {
            const result = save ? await localModelSettings.save(await readSettingsUpdate(request)) : await localModelSettings.load();
            response.setHeader("Content-Type", "application/json; charset=utf-8");
            return response.end(JSON.stringify(result));
          }
          const token = await readLocalGatewayToken();
          if (!token) {
            response.statusCode = 404;
            return response.end();
          }

          response.setHeader("Content-Type", "application/json; charset=utf-8");
          return response.end(JSON.stringify({ token }));
        } catch (error) {
          if (models && error instanceof ModelSettingsError) {
            response.statusCode = 400;
            response.setHeader("Content-Type", "application/json; charset=utf-8");
            return response.end(JSON.stringify({ error: error.message }));
          }
          response.statusCode = 500;
          return response.end();
        }
      });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), devGatewaySettings()],
  // 共享源码使用当前应用安装的 React 与路由实例，保持 Hooks 和上下文一致。
  resolve: { dedupe: ["react", "react-dom", "react-router"] },
  server: {
    host: "127.0.0.1",
    port: LOCAL_WEB_PORT,
    strictPort: true,
    fs: { allow: [process.cwd(), resolve("../../packages")] },
  },
});
