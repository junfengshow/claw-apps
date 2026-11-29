import type { IncomingMessage } from "node:http";
import { DEFAULT_GATEWAY_PORT, errorMessage } from "@claw-apps/openclaw/gateway";
import { createLocalChannelSettings } from "@claw-apps/openclaw/settings/channels/local";
import {
  createLocalModelSettings,
  ModelSettingsError,
} from "@claw-apps/openclaw/settings/models/local";
import type { Plugin } from "vite";
import {
  DEV_CHANNEL_SETTINGS_PATH,
  DEV_GATEWAY_TOKEN_PATH,
  DEV_MODEL_SETTINGS_PATH,
} from "../src/services/endpoints.ts";
import { createDevelopmentGateway } from "./gateway-startup.ts";

class SettingsRequestError extends Error {}

async function readSettingsUpdate(request: IncomingMessage) {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
    throw new SettingsRequestError("配置请求必须使用 JSON。");
  }
  let body = "";
  request.setEncoding("utf8");
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16_384) throw new SettingsRequestError("配置内容过长。");
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new SettingsRequestError("配置格式无效。");
  }
}

// 仅开发服务器提供本机网关启动、模型配置和通道登录接口。
export function devGatewaySettings(): Plugin {
  const localGateway = createDevelopmentGateway();
  return {
    name: "claw-apps:dev-gateway-settings",
    apply: "serve",
    closeServer: () => localGateway.stop(),
    configureServer(server) {
      const { host, port, strictPort } = server.config.server;
      if (host !== "127.0.0.1" || !port || !strictPort) return;

      const localModelSettings = createLocalModelSettings();
      const localChannelSettings = createLocalChannelSettings();
      server.httpServer?.once("close", localChannelSettings.cancelSessions);
      const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      server.middlewares.use(async (request, response, next) => {
        const models = request.url === DEV_MODEL_SETTINGS_PATH;
        const channels = request.url === DEV_CHANNEL_SETTINGS_PATH;
        if (!models && !channels && request.url !== DEV_GATEWAY_TOKEN_PATH) return next();

        response.setHeader("Cache-Control", "no-store");
        const requestHost = request.headers.host;
        const save = models && request.method === "PUT";
        // 第一步，只接受当前本机开发页面发出的同源请求，再访问开发网关配置。
        // 条件 1，模型保存使用 PUT，其余操作使用 POST。
        // 条件 2，连接来自回环地址，且 Host 和 Origin 都指向当前开发服务。
        if (
          (!save && request.method !== "POST") ||
          request.socket.remoteAddress !== "127.0.0.1" ||
          !requestHost ||
          !allowedHosts.includes(requestHost) ||
          request.headers.origin !== `http://${requestHost}`
        ) {
          response.statusCode = 403;
          return response.end();
        }

        // 第二步，仅将校验后的请求交给本机配置或通道登录流程。
        try {
          if (channels) {
            const result = await localChannelSettings.request(
              DEFAULT_GATEWAY_PORT,
              await readSettingsUpdate(request),
            );
            response.setHeader("Content-Type", "application/json; charset=utf-8");
            return response.end(JSON.stringify(result));
          }
          if (models) {
            const result = save
              ? await localModelSettings.save(await readSettingsUpdate(request))
              : await localModelSettings.load();
            response.setHeader("Content-Type", "application/json; charset=utf-8");
            return response.end(JSON.stringify(result));
          }
          const token = await localGateway.token();
          response.setHeader("Content-Type", "application/json; charset=utf-8");
          return response.end(JSON.stringify({ token }));
        } catch (error) {
          if (
            error instanceof SettingsRequestError ||
            (models && error instanceof ModelSettingsError)
          ) {
            response.statusCode = 400;
            response.setHeader("Content-Type", "application/json; charset=utf-8");
            return response.end(JSON.stringify({ error: error.message }));
          }
          if (!models && !channels) {
            response.statusCode = 503;
            response.setHeader("Content-Type", "application/json; charset=utf-8");
            return response.end(JSON.stringify({ error: errorMessage(error) }));
          }
          response.statusCode = 500;
          return response.end();
        }
      });
    },
  };
}
