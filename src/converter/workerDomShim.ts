/**
 * Minimal DOMParser & OffscreenCanvas document shim for Web Workers.
 * Three.js ColladaLoader calls `new DOMParser().parseFromString(text, 'application/xml')`
 * and GLTFExporter calls `document.createElement('canvas')`.
 * Installing this shim inside a Web Worker allows 100% off-main-thread DAE/OBJ -> GLB conversion.
 */

interface MinimalXmlAttr {
  name: string;
  value: string;
}

export class WorkerXmlNode {
  nodeType: number;
  nodeName: string;
  tagName: string;
  localName: string;
  nodeValue: string | null;
  attributes: MinimalXmlAttr[] = [];
  childNodes: WorkerXmlNode[] = [];
  parentNode: WorkerXmlNode | null = null;
  private attrMap = new Map<string, string>();

  constructor(nodeType: number, nodeName: string, nodeValue: string | null = null) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.tagName = nodeName;
    const colon = nodeName.indexOf(":");
    this.localName = colon >= 0 ? nodeName.slice(colon + 1) : nodeName;
    this.nodeValue = nodeValue;
  }

  get children(): WorkerXmlNode[] {
    return this.childNodes.filter((n) => n.nodeType === 1);
  }

  get firstChild(): WorkerXmlNode | null {
    return this.childNodes[0] ?? null;
  }

  get nextSibling(): WorkerXmlNode | null {
    if (!this.parentNode) return null;
    const siblings = this.parentNode.childNodes;
    const idx = siblings.indexOf(this);
    return idx >= 0 && idx + 1 < siblings.length ? siblings[idx + 1] ?? null : null;
  }

  get textContent(): string {
    if (this.nodeType === 3 || this.nodeType === 4) {
      return this.nodeValue ?? "";
    }
    return this.childNodes.map((c) => c.textContent).join("");
  }

  get innerHTML(): string {
    return this.textContent;
  }

  setAttribute(name: string, value: string): void {
    const decoded = decodeXmlEntities(value);
    this.attrMap.set(name, decoded);
    this.attributes.push({ name, value: decoded });
  }

  getAttribute(name: string): string | null {
    return this.attrMap.has(name) ? (this.attrMap.get(name) ?? null) : null;
  }

  hasAttribute(name: string): boolean {
    return this.attrMap.has(name);
  }

  appendChild(child: WorkerXmlNode): WorkerXmlNode {
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  getElementsByTagName(name: string): WorkerXmlNode[] {
    const out: WorkerXmlNode[] = [];
    const matchAll = name === "*";
    const walk = (node: WorkerXmlNode) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 1) {
          if (matchAll || child.nodeName === name || child.localName === name) {
            out.push(child);
          }
          walk(child);
        }
      }
    };
    walk(this);
    return out;
  }
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&amp;/g, "&");
}

/**
 * Pure-JS XML parser producing a DOM-compatible tree sufficient for Three.js ColladaLoader.
 */
export function parseXmlString(xmlText: string): WorkerXmlNode {
  const doc = new WorkerXmlNode(9, "#document");
  const stack: WorkerXmlNode[] = [doc];
  const len = xmlText.length;
  let pos = 0;

  while (pos < len) {
    const lt = xmlText.indexOf("<", pos);
    if (lt < 0) {
      const tail = xmlText.slice(pos);
      if (tail) {
        stack[stack.length - 1]?.appendChild(new WorkerXmlNode(3, "#text", decodeXmlEntities(tail)));
      }
      break;
    }

    if (lt > pos) {
      const text = xmlText.slice(pos, lt);
      stack[stack.length - 1]?.appendChild(new WorkerXmlNode(3, "#text", decodeXmlEntities(text)));
    }

    // Comment <!-- ... -->
    if (xmlText.startsWith("<!--", lt)) {
      const end = xmlText.indexOf("-->", lt + 4);
      pos = end >= 0 ? end + 3 : len;
      continue;
    }

    // CDATA <![CDATA[ ... ]]>
    if (xmlText.startsWith("<![CDATA[", lt)) {
      const end = xmlText.indexOf("]]>", lt + 9);
      const data = end >= 0 ? xmlText.slice(lt + 9, end) : xmlText.slice(lt + 9);
      stack[stack.length - 1]?.appendChild(new WorkerXmlNode(4, "#cdata-section", data));
      pos = end >= 0 ? end + 3 : len;
      continue;
    }

    // Processing instruction <? ... ?> or DOCTYPE <! ... >
    if (xmlText.startsWith("<?", lt)) {
      const end = xmlText.indexOf("?>", lt + 2);
      pos = end >= 0 ? end + 2 : len;
      continue;
    }
    if (xmlText.startsWith("<!", lt)) {
      const end = xmlText.indexOf(">", lt + 2);
      pos = end >= 0 ? end + 1 : len;
      continue;
    }

    // Closing tag </name>
    if (xmlText.startsWith("</", lt)) {
      const gt = xmlText.indexOf(">", lt + 2);
      const closeName = (gt >= 0 ? xmlText.slice(lt + 2, gt) : xmlText.slice(lt + 2)).trim();
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i]?.nodeName === closeName) {
          stack.length = i;
          break;
        }
      }
      pos = gt >= 0 ? gt + 1 : len;
      continue;
    }

    // Opening or self-closing tag <name attr="val" ...>
    let gt = lt + 1;
    let inQuote: string | null = null;
    while (gt < len) {
      const ch = xmlText[gt];
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
      } else if (ch === '"' || ch === "'") {
        inQuote = ch;
      } else if (ch === ">") {
        break;
      }
      gt++;
    }

    const rawTag = xmlText.slice(lt + 1, gt);
    const selfClosing = rawTag.endsWith("/");
    const tagBody = selfClosing ? rawTag.slice(0, -1).trim() : rawTag.trim();
    const spaceIdx = tagBody.search(/\s/);
    const tagName = spaceIdx >= 0 ? tagBody.slice(0, spaceIdx) : tagBody;
    const attrStr = spaceIdx >= 0 ? tagBody.slice(spaceIdx + 1) : "";

    const elem = new WorkerXmlNode(1, tagName);
    if (attrStr) {
      const attrRe = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let match: RegExpExecArray | null;
      while ((match = attrRe.exec(attrStr)) !== null) {
        const attrName = match[1];
        const attrVal = match[2] ?? match[3] ?? "";
        if (attrName) elem.setAttribute(attrName, attrVal);
      }
    }

    stack[stack.length - 1]?.appendChild(elem);
    if (!selfClosing) {
      stack.push(elem);
    }
    pos = gt + 1;
  }

  return doc;
}

class WorkerDOMParser {
  parseFromString(str: string): WorkerXmlNode {
    return parseXmlString(str);
  }
}

/**
 * Install minimal DOMParser & OffscreenCanvas document shims in a Web Worker environment.
 */
export function ensureWorkerDomShims(): void {
  const g = globalThis as Record<string, unknown>;

  if (typeof g.DOMParser === "undefined") {
    g.DOMParser = WorkerDOMParser;
  }

  if (typeof g.document === "undefined" && typeof OffscreenCanvas !== "undefined") {
    g.document = {
      createElement(tag: string) {
        if (tag.toLowerCase() === "canvas") {
          const canvas = new OffscreenCanvas(1, 1) as OffscreenCanvas & {
            toBlob?: (cb: (blob: Blob | null) => void, type?: string, quality?: number) => void;
          };
          canvas.toBlob = (cb, type = "image/png", quality) => {
            canvas
              .convertToBlob({ type, quality })
              .then((blob) => cb(blob))
              .catch(() => cb(null));
          };
          return canvas;
        }
        return {};
      },
      createElementNS(_ns: string, tag: string) {
        return (g.document as { createElement: (t: string) => unknown }).createElement(tag);
      },
    };
  }
}
