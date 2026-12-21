import type { ObjectInventoryItem, ObjectScriptLanguage } from "./favoritesAndSearch";

export function defaultScriptSource(language: ObjectScriptLanguage): string {
  if (language === "lua") return `function on_start()
  print("Hello, world!")
end
`;
  if (language === "mono-csharp") return `using System;

public class ObjectScript
{
    public void OnStart()
    {
        Console.WriteLine("Hello, world!");
    }
}
`;
  return `default
{
    state_entry()
    {
        llOwnerSay("Hello, world!");
    }
}
`;
}

export function createObjectInventoryItem(
  kind: ObjectInventoryItem["kind"],
  index: number,
  id: string,
): ObjectInventoryItem {
  const timestamp = Date.now();
  return kind === "script"
    ? {
        id, kind, name: `New Script ${index}.lsl`, language: "lsl",
        source: defaultScriptSource("lsl"), running: false,
        permissions: { copy: true, modify: true, transfer: false }, updatedAt: timestamp,
      }
    : {
        id, kind, name: `New Notecard ${index}`, body: "",
        permissions: { copy: true, modify: true, transfer: false }, updatedAt: timestamp,
      };
}

export function filterObjectInventory(items: ObjectInventoryItem[], filter: string): ObjectInventoryItem[] {
  const query = filter.trim().toLocaleLowerCase();
  if (!query) return items;
  return items.filter((item) => item.name.toLocaleLowerCase().includes(query) || item.kind.includes(query));
}

export function applyObjectInventoryPermissions(
  items: ObjectInventoryItem[],
  permissions: NonNullable<ObjectInventoryItem["permissions"]>,
): ObjectInventoryItem[] {
  const updatedAt = Date.now();
  return items.map((item) => ({ ...item, permissions: { ...permissions }, updatedAt }));
}

export function scriptFileExtension(language: ObjectScriptLanguage | undefined): string {
  return language === "lua" ? "lua" : language === "mono-csharp" ? "cs" : "lsl";
}
