import { useEffect, useId, useState, useSyncExternalStore } from "react";
import type { Components } from "react-markdown";

import "./skill-flowchart.css";
import flowchartStyles from "./skill-flowchart.css?inline";

function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function getTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

async function renderDiagram(source: string, id: string, theme: ReturnType<typeof getTheme>) {
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({
    theme: theme === "dark" ? "dark" : "default",
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    flowchart: { curve: "rounded" },
    themeVariables: {
      fontFamily: 'system-ui, "PingFang SC", sans-serif',
      fontSize: "13px",
    },
  });
  const type = mermaid.detectType(source);
  return mermaid.render(`skill-mermaid-${type}-${id}`, source);
}

function MermaidDiagram({ source }: { source: string }) {
  const id = useId().replace(/:/g, "");
  const theme = useSyncExternalStore(subscribeToTheme, getTheme);
  const [image, setImage] = useState("");

  useEffect(() => {
    let active = true;
    async function render() {
      const { svg } = await renderDiagram(source, id, theme);
      if (!active) return;
      // Mermaid's HTML labels can contain <br> and other HTML void elements.
      const diagram = new DOMParser().parseFromString(svg, "text/html").querySelector("svg");
      if (diagram) {
        diagram.dataset.theme = theme;
        // Give the image an intrinsic size so wide previews do not enlarge text and strokes.
        const bounds = diagram.viewBox.baseVal;
        if (bounds.width > 0 && bounds.height > 0) {
          diagram.setAttribute("width", String(bounds.width));
          diagram.setAttribute("height", String(bounds.height));
        }
        if (diagram.getAttribute("aria-roledescription")?.startsWith("flowchart")) {
          const style = diagram.ownerDocument.createElementNS(diagram.namespaceURI, "style");
          style.textContent = flowchartStyles;
          diagram.append(style);
          for (const path of diagram.querySelectorAll('marker[id*="-point"] path')) {
            const start = path.parentElement?.id.includes("-pointStart");
            path.setAttribute("d", start ? "M 5 5 H 2 M 7 1 L 2 5 L 7 9" : "M 5 5 H 8 M 3 1 L 8 5 L 3 9");
          }
        }
        const xml = new XMLSerializer().serializeToString(diagram);
        setImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`);
      }
    }
    void render().catch(() => {
      if (active) setImage("");
    });
    return () => { active = false; };
  }, [id, source, theme]);

  return image
    ? <img className="skill-file-dialog__diagram" src={image} alt="Mermaid diagram" />
    : <pre><code>{source}</code></pre>;
}

export const SkillMarkdownPre: NonNullable<Components["pre"]> = ({ node, children, ...props }) => {
  const code = node?.children[0];
  if (code?.type === "element" && code.tagName === "code" &&
      Array.isArray(code.properties.className) && code.properties.className.includes("language-mermaid")) {
    const content = code.children[0];
    if (content?.type === "text") {
      return <MermaidDiagram key={content.value} source={content.value} />;
    }
  }
  return <pre {...props}>{children}</pre>;
};
