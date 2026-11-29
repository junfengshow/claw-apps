import { NewTaskPage } from "@claw-apps/views";
import { ArrowUpRight, type LucideIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import logo from "../../../../assets/car.png";
import { desktopApp } from "../../../shared/app.ts";
import { repairTaskPresets, selectionTemplates, type TaskTemplate } from "./presets";
import "./styles.css";

export function CarNewTaskPage() {
  const { key } = useLocation();
  const [search] = useSearchParams();
  // 专用任务首页按 Agent 切换模板。再次从侧栏进入时，按导航键开启新的草稿。
  switch (search.get("agent")) {
    case desktopApp.agents.repair:
      return <RepairTaskDraft key={key} />;
    case desktopApp.agents.selection:
      return <SelectionTaskDraft key={key} />;
    default:
      return <NewTaskPage />;
  }
}

function useTemplateDraft() {
  const [text, setText] = useState("");
  const editorRef = useRef<HTMLDivElement>(null);
  const templateText = useRef<string | undefined>(undefined);

  function clearUnusedTemplate() {
    // 选项变更时清掉原样保留的旧模板，用户编辑过的内容留在草稿里。
    if (text === templateText.current) setText("");
    templateText.current = undefined;
  }

  function fillTemplate(template: string) {
    // 草稿为空或仍是原模板时可以替换，已编辑的内容保留在新模板前。
    if (!text.trim() || text === templateText.current) {
      setText(template);
      templateText.current = template;
    } else if (!text.includes(template)) {
      setText(`${text.trimEnd()}\n\n${template}`);
    }
    editorRef.current?.focus();
  }

  return { draft: { text, onChange: setText, editorRef }, clearUnusedTemplate, fillTemplate };
}

function SelectionTaskDraft() {
  const { draft, fillTemplate } = useTemplateDraft();
  return (
    <NewTaskPage
      welcome={{
        draft,
        prepareText: (text) => text || "请根据附件协助分析购车信息。",
        beforeComposer: null,
        afterComposer: (
          <TaskTemplateList
            label="购车提问模板"
            templates={selectionTemplates}
            onSelect={fillTemplate}
            wrap
          />
        ),
      }}
    />
  );
}

function RepairTaskDraft() {
  const [modeIndex, setModeIndex] = useState(0);
  const [choiceIndex, setChoiceIndex] = useState(0);
  const { draft, clearUnusedTemplate, fillTemplate } = useTemplateDraft();
  const radioId = useId();
  const mode = repairTaskPresets[modeIndex];
  const choice = mode.choices[choiceIndex];

  return (
    <NewTaskPage
      welcome={{
        draft,
        prepareText: (draft) =>
          `${draft || "请根据附件协助处理。"}\n\n任务选项：${mode.label} / ${choice.label}`,
        beforeComposer: (
          <div className="car-task__selectors">
            <fieldset className="car-task__modes">
              <legend className="car-task__sr-only">任务类别</legend>
              {repairTaskPresets.map(({ label, Icon }, index) => (
                <TaskChoice
                  key={label}
                  name={`${radioId}-mode`}
                  label={label}
                  Icon={Icon}
                  checked={index === modeIndex}
                  onSelect={() => {
                    clearUnusedTemplate();
                    setModeIndex(index);
                    setChoiceIndex(0);
                  }}
                />
              ))}
            </fieldset>
            <div className="car-task__scenarios">
              <fieldset className="car-task__choices">
                <legend className="car-task__sr-only">{mode.label}选项</legend>
                {mode.choices.map(({ label, Icon }, index) => (
                  <TaskChoice
                    key={label}
                    name={`${radioId}-choice`}
                    label={label}
                    Icon={Icon}
                    checked={index === choiceIndex}
                    onSelect={() => {
                      clearUnusedTemplate();
                      setChoiceIndex(index);
                    }}
                  />
                ))}
              </fieldset>
              <img className="car-task__mark" src={logo} width={58} height={58} alt="" />
            </div>
          </div>
        ),
        afterComposer: (
          <TaskTemplateList
            label={`${choice.label}模板`}
            templates={choice.templates}
            onSelect={fillTemplate}
          />
        ),
      }}
    />
  );
}

function TaskTemplateList({
  label,
  templates,
  onSelect,
  wrap = false,
}: {
  label: string;
  templates: readonly TaskTemplate[];
  onSelect: (text: string) => void;
  wrap?: boolean;
}) {
  return (
    <ul
      className={`car-task__templates${wrap ? " car-task__templates--wrap" : ""}`}
      aria-label={label}
    >
      {templates.map(({ label, text }) => (
        <li key={label}>
          <button type="button" onClick={() => onSelect(text)}>
            {label} <ArrowUpRight size={17} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function TaskChoice({
  name,
  label,
  Icon,
  checked,
  onSelect,
}: {
  name: string;
  label: string;
  Icon: LucideIcon;
  checked: boolean;
  onSelect: () => void;
}) {
  return (
    <label className="car-task__choice">
      <input
        className="car-task__sr-only"
        type="radio"
        name={name}
        checked={checked}
        onChange={onSelect}
      />
      <span>
        <Icon size={17} aria-hidden="true" />
        {label}
      </span>
    </label>
  );
}
