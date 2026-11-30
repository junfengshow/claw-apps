import { ArrowUpRight, Bot, Plug, Plus, Puzzle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  errorMessage,
  marketCatalog,
  type DesktopExtensions,
  type MarketKind,
} from "@claw-apps/openclaw/gateway";
import { Button, DestructiveActionDialog, StatusBadge } from "@claw-apps/ui";
import { useApp } from "../../hooks/gateway";
import { newTaskPath } from "../agents";
import { Catalog, useExtensionData } from "./catalog";
import "./styles.css";

const tabs = [
  { id: "experts", label: "专家", Icon: Bot },
  { id: "skills", label: "技能", Icon: Puzzle },
  { id: "connectors", label: "连接器", Icon: Plug },
] as const;

export function ExtensionsPage({ adapter }: { adapter?: DesktopExtensions }) {
  const { status } = useApp();
  const [search] = useSearchParams();
  const active = tabs.find(({ id }) => id === search.get("tab")) ?? tabs[0];
  const connected = status.phase === "connected";
  const canManage = connected && status.canManageConnectors === true;
  const target = status.phase === "idle" ? "" : `${status.mode}|${status.url}`;

  useEffect(() => {
    const title = document.title;
    document.title = `${active.label}市场 · ${title}`;
    return () => {
      document.title = title;
    };
  }, [active.label]);

  let notice;
  const settingsLink = <Link to="/settings?tab=gateway">前往网关设置</Link>;
  if (!adapter) notice = "桌面市场服务未加载，请重新打开应用。";
  else if (status.phase === "connecting") notice = "正在连接网关…";
  else if (!connected) notice = <>连接网关后即可安装市场条目。{settingsLink}</>;
  else if (!canManage) notice = <>安装与卸载需要网关管理员授权。{settingsLink}</>;

  return (
    <section className="extensions">
      <header className="extensions__header">
        <h1>专家 · 技能 · 连接器市场</h1>
        <nav className="extensions__tabs" aria-label="市场分类">
          {tabs.map(({ id, label, Icon }) => (
            <Link
              key={id}
              to={id === "experts" ? "/extensions" : `/extensions?tab=${id}`}
              aria-current={active.id === id ? "page" : undefined}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
      </header>
      <div className="extensions__body">
        {notice && (
          <p className="extensions__notice" role="status">
            {notice}
          </p>
        )}
        <Market
          key={`${target}|${active.id}`}
          tab={active}
          adapter={canManage ? adapter : undefined}
        />
      </div>
    </section>
  );
}

type MarketItem = (typeof marketCatalog)[MarketKind][number];

function Market({ tab, adapter }: { tab: (typeof tabs)[number]; adapter?: DesktopExtensions }) {
  const { agentRoster } = useApp();
  const { id: kind, label, Icon } = tab;
  const load = useCallback(
    () => adapter!.request({ method: "market.status", input: { kind } }),
    [adapter, kind],
  );
  const { data, loading, error, refresh } = useExtensionData(adapter ? load : null);
  const [pending, setPending] = useState("");
  const [removing, setRemoving] = useState<MarketItem>();
  const [feedback, setFeedback] = useState<{ error?: boolean; text: string }>();
  const ready = Boolean(adapter && data && !loading && !error);

  async function change(item: MarketItem, install: boolean) {
    if (!adapter) throw new Error("网关未就绪，请重连后重试。");
    setPending(item.id);
    setFeedback(undefined);
    try {
      await adapter.request({
        method: install ? "market.install" : "market.uninstall",
        input: { kind, id: item.id },
      });
      setFeedback({ text: `已${install ? "安装" : "卸载"}「${item.name}」。` });
    } catch (failure) {
      if (!install) throw failure;
      setFeedback({ error: true, text: errorMessage(failure) });
    } finally {
      // 失败也重新确认网关状态，覆盖写入成功但响应中断等情况。
      if (kind === "experts") agentRoster.retry();
      refresh();
      setPending("");
    }
  }

  const uninstallDescription =
    kind === "experts"
      ? "卸载后将从专家列表移除，工作区和历史会话会保留。"
      : kind === "skills"
        ? "卸载后，后续任务将无法使用该市场技能。"
        : "卸载后，后续任务将无法调用该连接器的工具。";

  return (
    <>
      <Catalog<MarketItem>
        label={label}
        title={`${label}市场`}
        items={marketCatalog[kind]}
        itemKey={({ id }) => id}
        searchText={({ name, description }) => `${name} ${description}`}
        loading={Boolean(adapter && loading)}
        error={error}
        empty={`暂时没有上架的${label}。`}
        refresh={adapter ? refresh : undefined}
        controls={
          <Button variant="secondary" disabled>
            <Plus size={16} aria-hidden="true" />
            新建
          </Button>
        }
        render={(item) => {
          const state = data?.[item.id];
          const installed = state === "installed";
          const incomplete = state === "incomplete";
          const conflict = state === "conflict";
          const canUse = installed && agentRoster.roster.agents.some(({ id }) => id === item.id);
          return (
            <article className="extensions__card">
              <div className="extensions__card-head">
                <span className="extensions__mark">
                  <Icon size={21} aria-hidden="true" />
                </span>
                <div>
                  <h3>{item.name}</h3>
                  <p>{item.description}</p>
                </div>
              </div>
              <div className="extensions__actions">
                {installed && <StatusBadge phase="connected" label="已安装" />}
                {incomplete && <StatusBadge phase="idle" label="安装未完成" />}
                {conflict && <StatusBadge phase="idle" label="已有同名资源" />}
                {kind === "experts" && canUse && (
                  <Link className="button button--secondary" to={newTaskPath(item.id)}>
                    使用
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </Link>
                )}
                {!installed && !conflict && (
                  <Button
                    disabled={!ready || Boolean(pending)}
                    aria-busy={pending === item.id}
                    aria-label={`安装 ${item.name}`}
                    onClick={() => void change(item, true)}
                  >
                    {incomplete ? "继续安装" : "安装"}
                  </Button>
                )}
                {(installed || incomplete) && (
                  <Button
                    variant="ghost"
                    disabled={!ready || Boolean(pending)}
                    aria-label={`卸载 ${item.name}`}
                    onClick={() => setRemoving(item)}
                  >
                    卸载
                  </Button>
                )}
              </div>
            </article>
          );
        }}
      />
      <p
        className={feedback?.error ? "inline-alert" : "extensions__result"}
        role={feedback?.error ? "alert" : "status"}
      >
        {pending ? "正在处理…" : feedback?.text}
      </p>
      {removing && (
        <DestructiveActionDialog
          title={`卸载「${removing.name}」？`}
          description={uninstallDescription}
          confirmLabel="卸载"
          pendingLabel="正在卸载…"
          failureMessage={errorMessage}
          onClose={() => setRemoving(undefined)}
          onConfirm={() => change(removing, false)}
        />
      )}
    </>
  );
}
