import type { PluginSummary, ToolConfig } from "@/features/skills/state/skill-store";
import { useEffect, useMemo, useRef, useState } from "react";
import { getCachedPlugins, subscribePluginsChange } from "../utils/plugin-cache";
import { collectPluginSkills, independentSkillKey, PLUGIN_SKILL_SOURCE_ID } from "../utils/plugin-skills";
import { fetchLocalPluginStates, fetchPluginComponentPreview, fetchStartupInstalledPlugins } from "../api/skill-client";
import { createPortal } from "react-dom";
import { useFailureReporter } from "@/app/failure-feedback";
import {
  BatchActionBar,
  BatchDeleteDialog,
  BatchSelectionMark,
} from "@/app/components/BatchActions";
import { useBatchSelection } from "@/app/hooks/useBatchSelection";
import { useTranslate, type TranslationKey } from "@/app/i18n";
import { useNotifications } from "@/app/notifications";
import { SkillGridMeta, compareToolsByDisplayOrder } from "./SkillCard";
import { resolveSkillTagTone } from "../utils/skill-tag-color";
import { SkillFileDialog } from "@/features/skills/components/SkillFileDialog";
import { SkillSourceSwitcher } from "@/features/skills/components/SkillSourceSwitcher";
import { useSkillWorkspace } from "@/features/skills/state/skill-workspace";
import type { SkillViewMode } from "@/features/skills/utils/skill-view-preference";
import { formatSkillDescription } from "@/features/skills/utils/skill-description";
import { getMonogramLabel } from "@/features/skills/utils/monogram";
import {
  buildToolSkillViewItems,
  listSkillSourceTools,
  MANAGED_SKILL_SOURCE_ID,
  resolveManagedSkillRootPath,
  type SkillSourceId,
  type ToolSkillManagementFilter,
  type ToolSkillManagedRoot,
  type ToolSkillManagementStatus,
  type ToolSkillViewItem,
} from "@/features/skills/utils/skill-source-view";

type SkillSourceViewProps = {
  isGroupCollapsed: (id: string) => boolean;
  onToggleGroup: (id: string) => void;
  activeSourceId: SkillSourceId;
  isBatchSelecting: boolean;
  onActiveSourceIdChange: (sourceId: SkillSourceId) => void;
  onBatchSelectingChange: (value: boolean) => void;
  onShowManagedSkill: (skillName: string) => void;
  managementFilter: ToolSkillManagementFilter;
  onShowPlugin?: (owner: PluginSummary) => void;
  query: string;
  viewMode: SkillViewMode;
};

const statusTranslationKeys: Record<ToolSkillManagementStatus, TranslationKey> = {
  managed: "skills.source.status.managed",
  unmanaged: "skills.source.status.unmanaged",
  mismatch: "skills.source.status.mismatch",
};

const managedRootTranslationKeys: Record<Exclude<ToolSkillManagedRoot, "">, TranslationKey> = {
  skilldock: "skill.card.owner.skilldock",
  "agent-skills-cli": "skill.card.owner.agentSkillsCli",
};

function FolderIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M3.5 6.6c0-.97.78-1.75 1.75-1.75h3.18c.52 0 1.01.23 1.34.63l.67.8h4.31c.97 0 1.75.78 1.75 1.75v5.37c0 .97-.78 1.75-1.75 1.75h-9.5c-.97 0-1.75-.78-1.75-1.75V6.6Z"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinejoin="round"
      />
      <path
        d="M3.75 8.1h12.5"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ImportIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M2 13h10M9 16l3-3-3-3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ViewFileIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M6 2.75h5.25L15.5 7v10.25H6A1.25 1.25 0 0 1 4.75 16V4A1.25 1.25 0 0 1 6 2.75Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M11.25 2.75V7H15.5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M7.75 10h4.5M7.75 13h4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function DeleteIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4.75 5.75h10.5M7.25 5.75V4.5c0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1v1.25m-6.25 0 .45 8.25c.03.61.54 1.08 1.15 1.08h3.8c.61 0 1.12-.47 1.15-1.08l.45-8.25M8.5 8.75v4.25m3 0V8.75" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SkillSourceMonogram({ name }: { name: string }) {
  return (
    <span className="link-badge link-badge--monogram" aria-hidden="true">
      <span className="link-badge__type-mark link-badge__type-mark--skill">
        <svg viewBox="0 0 12 12" fill="none">
          <path d="M6 1.5 7.1 4.9 10.5 6 7.1 7.1 6 10.5 4.9 7.1 1.5 6 4.9 4.9 6 1.5Z" fill="currentColor" />
        </svg>
      </span>
      <span className="link-badge__label">{getMonogramLabel(name)}</span>
    </span>
  );
}

function statusTone(status: ToolSkillManagementStatus) {
  if (status === "managed") {
    return "tone-positive";
  }
  if (status === "mismatch") {
    return "tone-warning";
  }
  return "tone-neutral";
}

function SkillSourceRow(props: {
  item: ToolSkillViewItem;
  layout: "list" | "grid";
  toolName: string;
  isExpanded: boolean;
  isImporting: boolean;
  selectionMode: boolean;
  selected: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onSelectionToggle: () => void;
  onImport: (item: ToolSkillViewItem) => void;
  onOpenFolder: (path: string) => void;
  onViewFiles: (item: ToolSkillViewItem) => void;
  onDelete: (item: ToolSkillViewItem) => Promise<void>;
  onShowManaged: () => void;
}) {
  const { t } = useTranslate();
  const {
    item,
    layout,
    toolName,
    isExpanded,
    isImporting,
    selectionMode,
    selected,
    onDelete,
    onExpandedChange,
    onImport,
    onOpenFolder,
    onSelectionToggle,
    onShowManaged,
    onViewFiles,
  } = props;
  const [isDeleteConfirming, setIsDeleteConfirming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const deleteActionRef = useRef<HTMLButtonElement | null>(null);
  const statusLabel = t(statusTranslationKeys[item.status]);
  const managedRootLabel = item.managedRoot ? t(managedRootTranslationKeys[item.managedRoot]) : "";
  const description = formatSkillDescription(item.description) || t("skills.description.empty");
  const entryKindLabel = t(item.entryKind === "symlink"
    ? "skills.source.entryKind.symlink"
    : "skills.source.entryKind.directory");
  const isUnmanaged = item.status === "unmanaged";
  const managedRootPath = item.status === "managed"
    ? resolveManagedSkillRootPath(item.resolvedPath)
    : "";
  const detailsId = `skill-source-details-${item.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  const isGridLayout = layout === "grid";

  useEffect(() => {
    if (!isDeleteConfirming) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (!deleteActionRef.current?.contains(event.target as Node)) {
        setIsDeleteConfirming(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsDeleteConfirming(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isDeleteConfirming]);

  useEffect(() => {
    if (!isGridLayout || !isExpanded) {
      return;
    }

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onExpandedChange(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isExpanded, isGridLayout, onExpandedChange]);

  async function handleDeleteAction() {
    if (isDeleting) {
      return;
    }
    if (!isDeleteConfirming) {
      setIsDeleteConfirming(true);
      return;
    }

    setIsDeleteConfirming(false);
    setIsDeleting(true);
    try {
      await onDelete(item);
    } finally {
      setIsDeleting(false);
    }
  }

  const detailsContent = (
    <section aria-label={t("skills.source.details.basicInfo")}>
      <div className="skill-card__section-header">
        <h4>{t("skills.source.details.basicInfo")}</h4>
        {item.managedSkill ? (
          <button
            className="secondary-button secondary-button--compact"
            type="button"
            onClick={onShowManaged}
          >
            {t("skills.source.showManaged")}
          </button>
        ) : null}
      </div>
      <dl className="detail-grid skill-source-card__detail-grid">
        <div className="skill-source-card__detail-wide">
          <dt>{t("skills.source.details.description")}</dt>
          <dd>{description}</dd>
        </div>
        <div className={isUnmanaged ? undefined : "skill-source-card__detail-wide"}>
          <dt>{t("skills.source.details.tool")}</dt>
          <dd>{toolName}</dd>
        </div>
        <div>
          <dt>{t("skills.source.details.managementStatus")}</dt>
          <dd>{managedRootLabel ? `${statusLabel} · ${managedRootLabel}` : statusLabel}</dd>
        </div>
        {isUnmanaged ? (
          <>
            <div>
              <dt>{t("skills.source.details.entryKind")}</dt>
              <dd>{entryKindLabel}</dd>
            </div>
            <div>
              <dt>{t("skills.source.details.localPath")}</dt>
              <dd className="skill-source-card__directory-value">
                <span className="skill-source-card__directory-path" title={item.resolvedPath}>
                  {item.resolvedPath}
                </span>
                <button
                  className="skill-card__icon-button skill-source-card__directory-open-button"
                  type="button"
                  onClick={() => onOpenFolder(item.resolvedPath)}
                  aria-label={t("skills.source.openPath", { path: item.resolvedPath })}
                  data-tooltip={t("skills.source.openFolder")}
                >
                  <FolderIcon />
                </button>
              </dd>
            </div>
          </>
        ) : managedRootPath ? (
          <div>
            <dt>{t("skills.source.details.managedPath")}</dt>
            <dd className="skill-source-card__directory-value">
              <span className="skill-source-card__directory-path" title={managedRootPath}>
                {managedRootPath}
              </span>
              <button
                className="skill-card__icon-button skill-source-card__directory-open-button"
                type="button"
                onClick={() => onOpenFolder(managedRootPath)}
                aria-label={t("skills.source.openPath", { path: managedRootPath })}
                data-tooltip={t("skills.source.openFolder")}
              >
                <FolderIcon />
              </button>
            </dd>
          </div>
        ) : null}
      </dl>
    </section>
  );

  return (
    <>
      <article
        className={`skill-card skill-source-card skill-source-card--${layout}${isExpanded ? " is-expanded" : ""}${selectionMode ? " is-selecting" : ""}${selected ? " is-selected" : ""}`}
        aria-label={item.name}
      >
        <button
          className="skill-card__identity skill-source-card__summary-button"
          type="button"
          onClick={selectionMode ? onSelectionToggle : () => onExpandedChange(!isExpanded)}
          role={selectionMode ? "checkbox" : undefined}
          aria-checked={selectionMode ? selected : undefined}
          aria-expanded={selectionMode ? undefined : isExpanded}
          aria-controls={selectionMode ? undefined : detailsId}
          aria-label={selectionMode ? t("batch.item.toolSkill", { name: item.name }) : item.name}
        >
          {selectionMode ? <BatchSelectionMark checked={selected} /> : null}
          <SkillSourceMonogram name={item.name} />
          <div className="skill-card__title-stack">
            <div className="skill-card__title-row">
              <h3>{item.name}</h3>
              {managedRootLabel && !isGridLayout ? (
                <span className="status-badge tone-neutral skill-card__owner-badge">
                  {managedRootLabel}
                </span>
              ) : null}
              <span className={`status-badge ${statusTone(item.status)}`}>{statusLabel}</span>
              {item.status === "unmanaged" && !isGridLayout ? (
                <span className="status-badge tone-info">
                  {entryKindLabel}
                </span>
              ) : null}
            </div>
            <p className="skill-card__summary-description">{description}</p>
          </div>
        </button>
        {!selectionMode ? <div className="skill-card__list-actions">
          {managedRootLabel && isGridLayout ? (
            <span className="skill-card__grid-source-label">
              <span className="skill-card__grid-source-text">{managedRootLabel}</span>
            </span>
          ) : null}
          {isUnmanaged && isGridLayout ? (
            <span className="status-badge tone-info skill-source-card__entry-kind">
              {entryKindLabel}
            </span>
          ) : null}
          {item.status === "unmanaged" ? (
            <button
              className="skill-card__icon-button skill-card__icon-button--update"
              type="button"
              disabled={isImporting}
              onClick={() => onImport(item)}
              aria-label={isImporting ? t("skills.source.importing") : t("skills.source.import")}
              data-tooltip={isImporting ? t("skills.source.importing") : t("skills.source.import")}
            >
              <ImportIcon />
            </button>
          ) : null}
          <button
            className="skill-card__icon-button"
            type="button"
            onClick={() => onViewFiles(item)}
            aria-label={t("skill.card.aria.viewFiles", { name: item.name })}
            data-tooltip={t("skill.card.tooltip.viewFiles")}
          >
            <ViewFileIcon />
          </button>
          <button
            className="skill-card__icon-button"
            type="button"
            onClick={() => onOpenFolder(item.localPath)}
            aria-label={t("skills.source.openFolder")}
            data-tooltip={t("skills.source.openFolder")}
          >
            <FolderIcon />
          </button>
          {isDeleteConfirming || isDeleting ? (
            <button
              ref={deleteActionRef}
              className="skill-card__delete-confirm-button"
              type="button"
              onClick={() => void handleDeleteAction()}
              aria-label={t("skill.card.aria.deleteConfirm", {
                state: isDeleting ? t("skill.card.deleteLoading") : t("skill.card.deleteConfirm"),
                name: item.name,
              })}
              data-tooltip={isDeleting ? t("skill.card.tooltip.deleting") : t("skill.card.tooltip.deleteConfirm")}
              disabled={isDeleting}
            >
              {isDeleting ? t("skill.card.deleteLoading") : t("skill.card.deleteConfirm")}
            </button>
          ) : (
            <button
              ref={deleteActionRef}
              className="skill-card__icon-button skill-card__icon-button--delete"
              type="button"
              onClick={() => void handleDeleteAction()}
              aria-label={t("skill.card.aria.delete", { name: item.name })}
              data-tooltip={t("skill.card.tooltip.delete")}
            >
              <DeleteIcon />
            </button>
          )}
          {!isGridLayout ? (
            <button
              className="skill-card__chevron-button"
              type="button"
              onClick={() => onExpandedChange(!isExpanded)}
              aria-expanded={isExpanded}
              aria-controls={detailsId}
              aria-label={t("skills.source.details.toggle", {
                state: isExpanded ? t("skill.card.collapse") : t("skill.card.expand"),
                name: item.name,
              })}
            >
              <span className="skill-card__chevron" aria-hidden="true">
                {isExpanded ? "⌄" : "›"}
              </span>
            </button>
          ) : null}
        </div> : null}
        {!selectionMode && isExpanded && !isGridLayout ? (
          <div id={detailsId} className="skill-card__details skill-source-card__details">
            {detailsContent}
          </div>
        ) : null}
      </article>
      {!selectionMode && isExpanded && isGridLayout ? createPortal(
        <div
          className="skill-card-detail-modal__backdrop"
          role="presentation"
          onClick={() => onExpandedChange(false)}
        >
          <section
            id={detailsId}
            className="skill-card-detail-modal skill-card-detail-modal--source"
            role="dialog"
            aria-modal="true"
            aria-label={t("skill.card.modal.aria", { name: item.name })}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="skill-card-detail-modal__header">
              <div className="skill-card-detail-modal__identity">
                <SkillSourceMonogram name={item.name} />
                <div className="skill-card-detail-modal__copy">
                  <div className="skill-card-detail-modal__title">
                    <h3>{item.name}</h3>
                    <span className={`status-badge ${statusTone(item.status)}`}>{statusLabel}</span>
                    {managedRootLabel ? (
                      <span className="status-badge tone-info">{managedRootLabel}</span>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="skill-card-detail-modal__actions">
                {isUnmanaged ? (
                  <button
                    className="secondary-button secondary-button--compact skill-card-detail-modal__action is-primary"
                    type="button"
                    disabled={isImporting}
                    onClick={() => onImport(item)}
                  >
                    <ImportIcon />
                    <span>{isImporting ? t("skills.source.importing") : t("skills.source.import")}</span>
                  </button>
                ) : null}
                <button
                  className="secondary-button secondary-button--compact skill-card-detail-modal__action"
                  type="button"
                  onClick={() => {
                    onExpandedChange(false);
                    onViewFiles(item);
                  }}
                  aria-label={t("skill.card.aria.viewFiles", { name: item.name })}
                >
                  <ViewFileIcon />
                  <span>{t("skill.card.action.viewFiles")}</span>
                </button>
                <button
                  className="secondary-button secondary-button--compact skill-card-detail-modal__action"
                  type="button"
                  onClick={() => onOpenFolder(item.localPath)}
                  aria-label={t("skills.source.openFolder")}
                >
                  <FolderIcon />
                  <span>{t("skill.card.action.openFolder")}</span>
                </button>
                <button
                  className="skill-card-detail-modal__close"
                  type="button"
                  onClick={() => onExpandedChange(false)}
                  aria-label={t("skill.card.modal.close", { name: item.name })}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            </header>
            <div className="skill-card__details skill-card-detail-modal__body">
              {detailsContent}
            </div>
          </section>
        </div>,
        document.body,
      ) : null}
    </>
  );
}

type PluginSkill = ReturnType<typeof collectPluginSkills>[number];

function groupSkillsByPlugin(items: PluginSkill[]) {
  const groups = new Map<string, { id: string; name: string; items: PluginSkill[] }>();
  for (const item of items) {
    const { owner } = item;
    const name = owner.manifestName || owner.name;
    // 同一插件在不同工具中的包名可能不同，按卡片上的插件标签归组。
    const id = `plugin:${name.trim().toLowerCase()}`;
    const group = groups.get(id);
    if (group) {
      group.items.push(item);
    } else {
      groups.set(id, { id, name, items: [item] });
    }
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function PluginSkillCard(props: {
  item: PluginSkill;
  layout: "grid" | "list";
  tools: ToolConfig[];
  independent: boolean;
  onShowPlugin: SkillSourceViewProps["onShowPlugin"];
  onPreview: () => void;
}) {
  const { t } = useTranslate();
  const { item, layout, tools, independent, onShowPlugin, onPreview } = props;
  const { owner, component, hosts } = item;
  const pluginName = owner.manifestName || owner.name;
  const isGrid = layout === "grid";
  const enabledTools = [...hosts]
    .filter(([, enabled]) => enabled)
    .map(([id]) => ({ name: tools.find(tool => tool.id === id)?.name || id }))
    .sort(compareToolsByDisplayOrder);
  const source = [owner.sourceType === "git" ? "Git" : owner.sourceLabel, t("skills.plugin.source")]
    .filter(Boolean).join(" · ");
  const tag = (
    <button
      type="button"
      className={`skill-card__tag has-tag tag-tone-${resolveSkillTagTone(pluginName)}`}
      title={pluginName}
      aria-label={`${t("skills.plugin.viewOwner")} · ${pluginName}`}
      onClick={event => {
        event.stopPropagation();
        onShowPlugin?.(owner);
      }}
    >
      <span className="skill-card__grid-source-text">{pluginName}</span>
    </button>
  );

  return (
    <article className={`skill-card skill-card--${layout} plugin-skill-card`} aria-label={component.name}>
      <div className="skill-card__header">
        <div className="skill-card__summary-button" onClick={onPreview}>
          <div className="skill-card__identity">
            <SkillSourceMonogram name={component.name} />
            <div className="skill-card__title-stack">
              <div className="skill-card__title-row">
                <h3 title={component.name}>{component.name}</h3>
                {!isGrid && tag}
                {!isGrid && <SkillGridMeta enabledTools={enabledTools} />}
                {independent && (
                  <span className="status-badge tone-neutral">{t("skills.plugin.independent")}</span>
                )}
              </div>
              <p className="skill-card__summary-description" title={component.description}>
                {formatSkillDescription(component.description)}
              </p>
              {isGrid && <div className="skill-card__tag-slot">{tag}</div>}
              {isGrid && <SkillGridMeta enabledTools={enabledTools} />}
            </div>
          </div>
        </div>
        <div className="skill-card__list-actions">
          {isGrid && (
            <span className="skill-card__grid-source-label">
              <span className="skill-card__grid-source-text">{source}</span>
            </span>
          )}
          <button
            type="button"
            className="skill-card__icon-button"
            onClick={onPreview}
            aria-label={t("skill.card.aria.viewFiles", { name: component.name })}
            data-tooltip={t("skill.card.tooltip.viewFiles")}
          >
            <ViewFileIcon />
          </button>
        </div>
      </div>
    </article>
  );
}

function PluginSkillPreview({ item, onClose }: { item: PluginSkill; onClose: () => void }) {
  const loaders = useMemo(() => {
    const load = (componentId: string) => fetchPluginComponentPreview({
      pluginRoot: item.owner.rootPath,
      componentId,
      assetType: "skill",
    });
    let initial: Awaited<ReturnType<typeof load>>;
    return {
      loadFileBrowser: async () => {
        initial = await load(item.component.id);
        return { ...initial, skillName: item.component.name, initialFilePath: initial.path, previewMode: "full" as const };
      },
      loadFileContent: async (path: string) => path === initial.path ? initial : load(path),
    };
  }, [item]);

  return <SkillFileDialog skill={{ name: item.component.name }} readOnly isOpen onClose={onClose} {...loaders} />;
}

export function SkillSourceView(props: SkillSourceViewProps) {
  const {
    activeSourceId,
    isBatchSelecting,
    managementFilter,
    onActiveSourceIdChange,
    onBatchSelectingChange,
    onShowManagedSkill,
    query,
    viewMode,
  } = props;
  const { t } = useTranslate();
  const { notify } = useNotifications();
  const reportFailure = useFailureReporter();
  const {
    importCandidate,
    appSettings,
    deleteToolSkill,
    installedSkills,
    toolSkillEntries = [],
    openPathInFinder,
    toolConfigs = [],
  } = useSkillWorkspace();
  const [provided, setProvided] = useState(() => collectPluginSkills(getCachedPlugins() || []));
  const [loadError, setLoadError] = useState("");
  const [preview, setPreview] = useState<PluginSkill | null>(null);
  const isPluginSource = activeSourceId === PLUGIN_SKILL_SOURCE_ID;
  useEffect(() => {
    let request = 0;
    const load = async () => {
      const current = ++request;
      try {
        const items = await (isPluginSource ? fetchLocalPluginStates() : fetchStartupInstalledPlugins());
        if (current !== request) return;
        setProvided(collectPluginSkills(items));
        setLoadError("");
      } catch (error) {
        if (current === request) setLoadError(String(error));
      }
    };
    if (isPluginSource || !getCachedPlugins()) void load();
    const unsubscribe = subscribePluginsChange(items => {
      if (!items) return;
      request++;
      setProvided(collectPluginSkills(items));
      setLoadError("");
    });
    window.addEventListener("skilldock-refresh-plugin-skills", load);
    return () => {
      request++;
      unsubscribe();
      window.removeEventListener("skilldock-refresh-plugin-skills", load);
    };
  }, [isPluginSource]);

  const sourceTools = useMemo(() => listSkillSourceTools(toolConfigs), [toolConfigs]);
  const selectedTool = sourceTools.find((tool) => tool.id === activeSourceId) ?? null;
  const [sourceHeaderContainer, setSourceHeaderContainer] = useState<HTMLElement | null>(null);
  const [importingPaths, setImportingPaths] = useState<Set<string>>(new Set());
  const [expandedItemId, setExpandedItemId] = useState("");
  const [batchAction, setBatchAction] = useState<"import" | "delete" | "">("");
  const [isBatchDeleteConfirming, setIsBatchDeleteConfirming] = useState(false);
  const [viewingToolSkill, setViewingToolSkill] = useState<{ item: ToolSkillViewItem; toolId: string } | null>(null);
  const rowsByTool = useMemo(() => new Map(sourceTools.map((tool) => [
    tool.id,
    buildToolSkillViewItems({ tool, installedSkills, toolSkillEntries }),
  ])), [installedSkills, sourceTools, toolSkillEntries]);
  const toolCounts = useMemo(
    () => new Map(sourceTools.map((tool) => [tool.id, rowsByTool.get(tool.id)?.length ?? 0])),
    [rowsByTool, sourceTools],
  );
  const sourceStyle = appSettings?.skillSourceViewStyle ?? "select";
  const selectedRows = selectedTool ? rowsByTool.get(selectedTool.id) ?? [] : [];
  const normalizedQuery = query.trim().toLowerCase();
  const directKeys = new Set(isPluginSource ? installedSkills.map(independentSkillKey).filter(Boolean) : []);
  const visiblePluginSkills = isPluginSource ? provided.filter(({ component, owner }) =>
    [component.name, component.description, owner.name, owner.manifestName]
      .join(" ").toLowerCase().includes(normalizedQuery)
  ) : [];
  const visibleRows = selectedRows.filter((item) => {
    const matchesFilter = managementFilter === "all" || item.status === managementFilter;
    const matchesQuery = !normalizedQuery || [item.name, item.description, item.localPath]
      .join(" ")
      .toLowerCase()
      .includes(normalizedQuery);
    return matchesFilter && matchesQuery;
  });
  const visibleRowIds = useMemo(() => visibleRows.map((item) => item.id), [visibleRows]);
  const batchSelection = useBatchSelection(visibleRowIds);
  const selectedBatchRows = visibleRows.filter((item) => batchSelection.selectedIds.has(item.id));
  const importableBatchRows = selectedBatchRows.filter((item) => item.status === "unmanaged");
  const isBatchBusy = batchAction !== "";
  const sourceViewMode = viewMode === "grid" ? "grid" : "list";

  useEffect(() => {
    setSourceHeaderContainer(document.getElementById("skills-source-header-slot"));
  }, [sourceStyle]);

  useEffect(() => {
    if (activeSourceId !== MANAGED_SKILL_SOURCE_ID && !isPluginSource && !selectedTool) {
      onActiveSourceIdChange(MANAGED_SKILL_SOURCE_ID);
    }
  }, [activeSourceId, onActiveSourceIdChange, selectedTool]);

  useEffect(() => {
    setExpandedItemId("");
  }, [activeSourceId]);

  useEffect(() => {
    if (isBatchSelecting && selectedTool) {
      batchSelection.enterSelection();
      setExpandedItemId("");
      return;
    }
    batchSelection.exitSelection();
    setIsBatchDeleteConfirming(false);
  }, [batchSelection.enterSelection, batchSelection.exitSelection, isBatchSelecting, selectedTool]);

  async function handleOpenFolder(item: ToolSkillViewItem, path: string) {
    try {
      await openPathInFinder(path);
    } catch (error) {
      reportFailure(error, {
        operation: "open_tool_skill_folder",
        fallbackMessage: t("skills.source.error.openFolder"),
        context: { skillName: item.name, localPath: path },
      });
    }
  }

  async function handleImport(item: ToolSkillViewItem) {
    if (item.status !== "unmanaged" || importingPaths.has(item.localPath)) {
      return;
    }

    setImportingPaths((current) => new Set(current).add(item.localPath));
    try {
      await importCandidate(item.localPath);
      notify({ message: t("skills.source.success.imported", { name: item.name }), tone: "success" });
    } catch (error) {
      reportFailure(error, {
        operation: "import_tool_skill",
        fallbackMessage: t("skills.source.error.import", { name: item.name }),
        context: { skillName: item.name, localPath: item.localPath },
      });
    } finally {
      setImportingPaths((current) => {
        const next = new Set(current);
        next.delete(item.localPath);
        return next;
      });
    }
  }

  async function handleDelete(item: ToolSkillViewItem) {
    if (!selectedTool) {
      return;
    }

    try {
      await deleteToolSkill({ toolId: selectedTool.id, skillName: item.name });
      notify({
        message: t("skills.source.success.deleted", { name: item.name, tool: selectedTool.name }),
        tone: "success",
      });
    } catch (error) {
      reportFailure(error, {
        operation: "delete_tool_skill",
        fallbackMessage: t("skills.source.error.delete", { name: item.name }),
        context: { skillName: item.name, toolId: selectedTool.id, localPath: item.localPath },
      });
    }
  }

  function finishBatchAction(
    actionLabel: string,
    targetIds: string[],
    results: PromiseSettledResult<void>[],
    skippedCount = 0,
  ) {
    const failedIds = results.flatMap((result, index) => (
      result.status === "rejected" ? [targetIds[index]] : []
    ));
    const successCount = results.length - failedIds.length;
    batchSelection.keepSelected(failedIds);

    if (failedIds.length === 0) {
      notify({
        tone: "success",
        message: t("batch.result.success", { action: actionLabel, count: successCount, skipped: skippedCount }),
      });
      onBatchSelectingChange(false);
      return;
    }

    notify({
      tone: successCount > 0 ? "info" : "error",
      message: t("batch.result.partial", {
        action: actionLabel,
        success: successCount,
        failed: failedIds.length,
        skipped: skippedCount,
      }),
    });
  }

  async function runBatchAction(
    action: "import" | "delete",
    actionLabel: string,
    targets: ToolSkillViewItem[],
    operation: (item: ToolSkillViewItem) => Promise<void>,
    skippedCount = 0,
  ) {
    if (isBatchBusy || targets.length === 0) {
      return;
    }
    setBatchAction(action);
    const results: PromiseSettledResult<void>[] = [];
    try {
      for (const target of targets) {
        try {
          await operation(target);
          results.push({ status: "fulfilled", value: undefined });
        } catch (reason) {
          results.push({ status: "rejected", reason });
        }
      }
      finishBatchAction(actionLabel, targets.map((item) => item.id), results, skippedCount);
    } finally {
      setBatchAction("");
    }
  }

  async function handleBatchImport() {
    await runBatchAction(
      "import",
      t("batch.action.import"),
      importableBatchRows,
      (item) => importCandidate(item.localPath),
      selectedBatchRows.length - importableBatchRows.length,
    );
  }

  async function handleBatchDelete() {
    if (!selectedTool) {
      return;
    }
    setIsBatchDeleteConfirming(false);
    await runBatchAction(
      "delete",
      t("batch.action.delete"),
      selectedBatchRows,
      (item) => deleteToolSkill({ toolId: selectedTool.id, skillName: item.name }),
    );
  }

  function renderPluginSkill(item: PluginSkill) {
    return (
      <PluginSkillCard
        key={item.key}
        item={item}
        layout={sourceViewMode}
        tools={toolConfigs}
        independent={directKeys.has(item.sourceKey)}
        onShowPlugin={props.onShowPlugin}
        onPreview={() => setPreview(item)}
      />
    );
  }

  const sourceHeader = (
    <div className="skills-source-header">
      <SkillSourceSwitcher
        activeSourceId={activeSourceId}
        managedCount={installedSkills.length}
        pluginCount={provided.length}
        sourceStyle={sourceStyle}
        tools={sourceTools}
        toolCounts={toolCounts}
        onSourceChange={onActiveSourceIdChange}
      />
      <div className="skills-source-divider" aria-hidden="true" />
    </div>
  );

  return (
    <>
      {sourceHeaderContainer ? createPortal(sourceHeader, sourceHeaderContainer) : sourceHeader}

      {isPluginSource && (
        <>
          {loadError && <p role="alert">{loadError}</p>}
          {!loadError && !visiblePluginSkills.length && (
            <div className="panel-card empty-state">
              <h3>{t(normalizedQuery ? "skills.empty.noMatchTitle" : "skills.plugin.empty")}</h3>
            </div>
          )}
          <div className={`card-list${sourceViewMode === "grid" ? " skill-source-card-grid" : ""}`}>
            {viewMode === "grouped" ? groupSkillsByPlugin(visiblePluginSkills).map(group => {
              const collapsed = props.isGroupCollapsed(group.id);
              return (
                <section key={group.id} className="skill-group-section skill-group-section--default">
                  <button
                    type="button"
                    className="skill-group-section__header plugin-skill-group__header"
                    aria-expanded={!collapsed}
                    onClick={() => props.onToggleGroup(group.id)}
                  >
                    <span className="skill-group-section__title">
                      <span className="skill-group-section__icon" aria-hidden="true">
                        {getMonogramLabel(group.name)}
                      </span>
                      <span className="skill-group-section__name-row">
                        <span className="plugin-skill-group__name">{group.name}</span>
                        <span className="skill-group-section__count">
                          {t("skills.group.count", { count: group.items.length })}
                        </span>
                      </span>
                    </span>
                    <span className="skill-group-section__toggle" aria-hidden="true">
                      <span className={`skill-group-section__chevron${collapsed ? " is-collapsed" : ""}`}>⌄</span>
                    </span>
                  </button>
                  {!collapsed && (
                    <div className="skill-group-section__list">{group.items.map(renderPluginSkill)}</div>
                  )}
                </section>
              );
            }) : visiblePluginSkills.map(renderPluginSkill)}
          </div>
          {preview && <PluginSkillPreview item={preview} onClose={() => setPreview(null)} />}
        </>
      )}
      {selectedTool ? (
        <>
          {batchSelection.isSelecting ? (
            <BatchActionBar
              actions={selectedBatchRows.length > 0 ? [
                ...(importableBatchRows.length > 0 ? [{
                  key: "import",
                  label: t("batch.action.importCount", { count: importableBatchRows.length }),
                  tone: "accent" as const,
                  isBusy: batchAction === "import",
                  onClick: () => void handleBatchImport(),
                }] : []),
                {
                  key: "delete",
                  label: t("batch.action.deleteCount", { count: selectedBatchRows.length }),
                  tone: "danger" as const,
                  isBusy: batchAction === "delete",
                  onClick: () => setIsBatchDeleteConfirming(true),
                },
              ] : []}
              ariaLabel={t("batch.toolbar.aria")}
              cancelLabel={t("batch.cancel")}
              deselectAllLabel={t("batch.deselectAll")}
              hint={t("batch.hint")}
              isAllVisibleSelected={batchSelection.isAllVisibleSelected}
              isBusy={isBatchBusy}
              selectedLabel={selectedBatchRows.length > 0
                ? t("batch.selected", { count: selectedBatchRows.length })
                : ""}
              selectAllDisabled={visibleRows.length === 0}
              selectAllLabel={t("batch.selectAll")}
              onCancel={() => onBatchSelectingChange(false)}
              onToggleSelectAll={batchSelection.toggleSelectAll}
            />
          ) : null}
          <div className={`card-list${sourceViewMode === "grid" ? " skill-source-card-grid" : ""}`}>
            {visibleRows.length > 0 ? visibleRows.map((item) => (
              <SkillSourceRow
                key={item.id}
                item={item}
                layout={sourceViewMode}
                toolName={selectedTool.name}
                isExpanded={expandedItemId === item.id}
                isImporting={importingPaths.has(item.localPath)}
                selectionMode={batchSelection.isSelecting}
                selected={batchSelection.selectedIds.has(item.id)}
                onExpandedChange={(expanded) => setExpandedItemId(expanded ? item.id : "")}
                onSelectionToggle={() => batchSelection.toggleSelection(item.id)}
                onImport={(target) => void handleImport(target)}
                onDelete={handleDelete}
                onOpenFolder={(path) => void handleOpenFolder(item, path)}
                onViewFiles={(target) => setViewingToolSkill({ item: target, toolId: selectedTool.id })}
                onShowManaged={() => onShowManagedSkill(item.managedSkill?.name ?? item.name)}
              />
            )) : (
              <div className="panel-card empty-state">
                <h3>{t("skills.source.empty.title")}</h3>
                <p>{t("skills.source.empty.description", { tool: selectedTool.name })}</p>
              </div>
            )}
          </div>
          <BatchDeleteDialog
            cancelLabel={t("batch.cancel")}
            confirmLabel={t("batch.delete.confirm")}
            description={t("batch.delete.description.toolSkill", {
              count: selectedBatchRows.length,
              tool: selectedTool.name,
            })}
            isBusy={batchAction === "delete"}
            isOpen={isBatchDeleteConfirming}
            title={t("batch.delete.title.toolSkill", {
              count: selectedBatchRows.length,
              tool: selectedTool.name,
            })}
            onCancel={() => setIsBatchDeleteConfirming(false)}
            onConfirm={() => void handleBatchDelete()}
          />
        </>
      ) : null}
      {viewingToolSkill ? (
        <SkillFileDialog
          skill={{ name: viewingToolSkill.item.name }}
          toolId={viewingToolSkill.toolId}
          readOnly
          isOpen
          onClose={() => setViewingToolSkill(null)}
        />
      ) : null}
    </>
  );
}
