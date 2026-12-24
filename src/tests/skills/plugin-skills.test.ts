import { pluginFixtures } from "@/features/skills/state/skill-fixtures";
import { collectPluginSkills, skillSourceKey } from "@/features/skills/utils/plugin-skills";

test("deduplicates shared plugin skills across hosts and only matches the same repo, ref and directory", () => {
  const url = "https://git.example.com/team/tools/-/tree/feature/workflows/product";
  const plugin = { ...pluginFixtures[0], sourceUrl: url, currentBranch: "feature/workflows",
    pluginRelativePath: "product", components: [{ name: "review", description: "", assetType: "skill" as const,
      id: "skills/review", packageItemId: "skills/review", ownerPluginId: "example" }] };
  const items = collectPluginSkills([plugin, { ...plugin, hostTool: "opencode", enabledState: "disabled" }]);
  expect(items).toHaveLength(1);
  const [item] = items;
  expect(item.hosts.get("opencode")).toBe(false);
  expect(item.sourceKey).toBe(skillSourceKey("git@git.example.com:team/tools.git", "feature/workflows", "product/skills/review"));
  expect(item.sourceKey).not.toBe(skillSourceKey(url, "main", "product/skills/review"));
  expect(item.sourceKey).not.toBe(skillSourceKey(url, "feature/workflows", "other/skills/review"));
  expect(item.sourceKey).not.toBe(skillSourceKey("https://git.example.com/team/other", "feature/workflows", "product/skills/review"));
  expect(collectPluginSkills([])).toHaveLength(0);
});
