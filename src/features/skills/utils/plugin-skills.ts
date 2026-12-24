import type { PluginSummary, SkillSummary } from "../state/skill-store";

export const PLUGIN_SKILL_SOURCE_ID = "plugin-provided";

function splitSource(source: string) {
  const remote = source.replace(/^git@([^:]+):/, "ssh://git@$1/");
  try {
    const url = new URL(remote);
    const [repo, tree = ""] = url.pathname.split(/\/(?:-\/)?tree\//);
    return { repo: url.host.toLowerCase() + repo.replace(/\/+$/, "").replace(/\.git$/, ""), tree };
  } catch {
    return { repo: "", tree: "" };
  }
}

export function skillSourceKey(source: string, ref: string, path: string) {
  const { repo } = splitSource(source);
  return repo && ref ? JSON.stringify([repo, ref, path.replace(/\\/g, "/").replace(/\/SKILL\.md$/, "").replace(/^\.\/?$/, "")]) : "";
}

export function independentSkillKey(skill: SkillSummary) {
  const { tree } = splitSource(skill.sourceUrl);
  if (skill.lifecycleSource === "plugin" || !skill.branch) return "";
  if (!tree.startsWith(skill.branch + "/")) return "";
  return skillSourceKey(skill.sourceUrl, skill.branch, tree.slice(skill.branch.length + 1));
}

export function collectPluginSkills(plugins: PluginSummary[]) {
  type Entry = { key: string; sourceKey: string; owner: PluginSummary; component: PluginSummary["components"][number]; hosts: Map<string, boolean> };
  const entries = new Map<string, Entry>();
  for (const plugin of plugins) {
    if (plugin.installState === "broken" || plugin.status === "scan-error") continue;
    for (const component of plugin.components) {
      if (component.assetType !== "skill") continue;
      const path = [plugin.pluginRelativePath, component.packageItemId || component.id].filter(Boolean).join("/");
      const sourceKey = skillSourceKey(plugin.sourceUrl, plugin.currentBranch || plugin.sourceRef || plugin.sourceRevision, path);
      const key = sourceKey || JSON.stringify([plugin.rootPath, component.id]);
      const entry = entries.get(key) ?? { key, sourceKey, owner: plugin, component, hosts: new Map<string, boolean>() };
      entry.hosts.set(plugin.hostTool, plugin.enabledState === "enabled" || entry.hosts.get(plugin.hostTool) === true);
      entries.set(key, entry);
    }
  }
  return [...entries.values()].sort((a, b) => a.component.name.localeCompare(b.component.name));
}
