import { lstat, mkdir, rmdir, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { marketCatalog, MarketStatus } from "./catalog.ts";
import { readLocalFileIfPresent, writeLocalFileIfMissing } from "../local/files.ts";

type Skill = (typeof marketCatalog.skills)[number];

function statIfPresent(path: string) {
  return lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

function skillDocument({ id, description, name, instructions }: Skill) {
  return [
    "---",
    `name: ${id}`,
    `description: ${JSON.stringify(description)}`,
    "---",
    "",
    `# ${name}`,
    "",
    instructions,
    "",
  ].join("\n");
}

async function skillFile(stateDir: string, skill: Skill) {
  const directory = join(stateDir, "skills", skill.id);
  // 只处理市场名下的真实目录，避免链接把写入或卸载指向另一处。
  for (const path of [dirname(directory), directory]) {
    const entry = await statIfPresent(path);
    if (entry && !entry.isDirectory()) throw new Error("市场技能目录被其他资源占用。");
  }
  return join(directory, "SKILL.md");
}

export async function marketSkillStatus(stateDir: string, skill: Skill): Promise<MarketStatus> {
  const file = await skillFile(stateDir, skill);
  const entry = await statIfPresent(file);
  if (!entry) return "available";
  if (!entry.isFile()) return "conflict";
  const content = await readLocalFileIfPresent(file);
  return content?.toString("utf8") === skillDocument(skill) ? "installed" : "conflict";
}

export async function changeMarketSkill(
  stateDir: string,
  skill: Skill,
  install: boolean,
  assertCurrent: () => void,
) {
  // 第一步，核对目标文件的归属。已有同名文件时保留原内容。
  const current = await marketSkillStatus(stateDir, skill);
  if (current === "conflict") throw new Error("同名技能文件已存在，市场无法更改该文件。");
  if (current === (install ? "installed" : "available")) return;
  const file = await skillFile(stateDir, skill);
  assertCurrent();

  // 第二步，安装时只创建缺失文件，卸载时只移除该技能的说明文件。
  if (install) {
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    if (
      !(await writeLocalFileIfMissing(file, skillDocument(skill))) &&
      (await marketSkillStatus(stateDir, skill)) !== "installed"
    ) {
      throw new Error("技能文件已被其他操作创建，请刷新市场。");
    }
  } else {
    await unlink(file);
    await rmdir(dirname(file)).catch((error: NodeJS.ErrnoException) => {
      if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes(error.code ?? "")) throw error;
    });
  }
}
