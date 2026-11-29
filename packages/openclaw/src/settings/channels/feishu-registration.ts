import { setTimeout as delay } from "node:timers/promises";

const accountsHosts = { feishu: "accounts.feishu.cn", lark: "accounts.larksuite.com" };
type FeishuDomain = keyof typeof accountsHosts;
type RegistrationResponse = {
  supported_auth_methods?: string[];
  verification_uri_complete?: string;
  authorization_uri?: string;
  authorization_uri_complete?: string;
  flow_id?: string;
  interval?: number;
  expire_in?: number;
  device_code?: string;
  client_id?: string;
  client_secret?: string;
  user_info?: { open_id?: string; tenant_brand?: string };
  error?: string;
};

function registrationUrl(value?: string) {
  const url = value && URL.parse(value);
  return url &&
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    ["feishu.cn", "larksuite.com"].some(
      (domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`),
    )
    ? url.href
    : undefined;
}

async function postRegistration(
  domain: FeishuDomain,
  body: Record<string, string>,
  signal: AbortSignal,
) {
  const response = await fetch(`https://${accountsHosts[domain]}/oauth/v1/app/registration`, {
    method: "POST",
    body: new URLSearchParams(body),
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  });
  const data: RegistrationResponse = await response.json();
  if (!response.ok && !data.error) throw new Error("飞书授权服务暂时不可用。");
  return data;
}

export async function registerFeishuBot(
  signal: AbortSignal,
  showCode: (qrUrl: string, authorizationUrl?: string) => void,
) {
  // 第一步，请求飞书生成机器人授权码。设备码只留在本机服务中。
  const init = await postRegistration("feishu", { action: "init" }, signal);
  if (!init.supported_auth_methods?.includes("client_secret"))
    throw new Error("飞书扫码注册当前不可用。");
  const registration = await postRegistration(
    "feishu",
    {
      action: "begin",
      archetype: "PersonalAgent",
      auth_method: "client_secret",
      request_user_info: "open_id",
    },
    signal,
  );
  const qrUrl = registrationUrl(registration.verification_uri_complete);
  const deviceCode = registration.device_code;
  if (!qrUrl || !deviceCode) throw new Error("飞书未返回可用二维码。");
  let authorizationUrl: string | undefined;
  const showAuthorization = (data: RegistrationResponse, domain: FeishuDomain) => {
    const flowUrl = data.flow_id
      ? `https://${accountsHosts[domain]}/page/scope-authorization?flow_id=${encodeURIComponent(data.flow_id)}`
      : undefined;
    authorizationUrl =
      registrationUrl(data.authorization_uri_complete ?? data.authorization_uri ?? flowUrl) ??
      authorizationUrl;
    showCode(qrUrl, authorizationUrl);
  };
  showAuthorization(registration, "feishu");

  // 第二步，按服务给出的间隔等待授权，收到凭据后交给本机网关配置。
  const deadline = Date.now() + (registration.expire_in || 600) * 1000;
  let interval = Math.max(5, registration.interval || 5) * 1000;
  let domain: FeishuDomain = "feishu";
  while (Date.now() + interval < deadline) {
    await delay(interval, undefined, { signal });
    let result = await postRegistration(
      domain,
      { action: "poll", device_code: deviceCode },
      signal,
    ).catch((error) => {
      signal.throwIfAborted();
      if (error instanceof Error && ["TypeError", "TimeoutError"].includes(error.name)) return null;
      throw error;
    });
    if (!result) continue;
    if (domain === "feishu" && result.user_info?.tenant_brand === "lark") {
      domain = "lark";
      result = await postRegistration(domain, { action: "poll", device_code: deviceCode }, signal);
    }
    if (result.client_id && result.client_secret) {
      return {
        appId: result.client_id,
        appSecret: result.client_secret,
        domain,
        openId: result.user_info?.open_id,
      };
    }
    if (result.authorization_uri_complete || result.authorization_uri || result.flow_id)
      showAuthorization(result, domain);
    if (result.error === "slow_down") interval += 5_000;
    else if (result.error === "expired_token") break;
    else if (result.error === "access_denied") throw new Error("飞书授权已取消。");
    else if (result.error && result.error !== "authorization_pending")
      throw new Error("飞书授权失败，请重新扫码或手动填写。");
  }
  throw new Error("飞书二维码已过期，请重新获取。");
}
