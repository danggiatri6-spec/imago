import { describe, expect, it } from "vitest";
import { parseSecondLifeXmlToObjects } from "./slXmlObjectImport";

describe("slXmlObjectImport", () => {
  it("parses Second Life LLSD XML with position, scale, quaternion rotation, color, and prim type", () => {
    const llsdXml = `
      <llsd>
        <array>
          <map>
            <key>Name</key><string>SL Beacon Tower</string>
            <key>Description</key><string>Imported from SL</string>
            <key>Position</key><array><real>128</real><real>128</real><real>25</real></array>
            <key>Scale</key><array><real>2.5</real><real>1.5</real><real>6.0</real></array>
            <key>Rotation</key><array><real>0</real><real>0</real><real>0.7071</real><real>0.7071</real></array>
            <key>Color</key><array><real>0.2</real><real>0.8</real><real>1.0</real></array>
            <key>Glow</key><real>0.4</real>
            <key>PrimType</key><string>cylinder</string>
          </map>
        </array>
      </llsd>
    `;

    const res = parseSecondLifeXmlToObjects(llsdXml, { x: 4, y: 1, z: -2 }, "usr-anna");
    expect(res.ok).toBe(true);
    expect(res.objects).toHaveLength(1);
    const obj = res.objects[0];
    expect(obj.name).toBe("SL Beacon Tower");
    expect(obj.objectKind).toBe("sl-prim");
    expect(obj.slPrimShape).toBe("cylinder");
    expect(obj.x).toBe(4);
    expect(obj.y).toBe(1);
    expect(obj.z).toBe(-2);
    expect(obj.scaleX).toBe(2.5);
    expect(obj.scaleZ).toBe(1.5);
    expect(obj.scaleY).toBe(6);
    expect(obj.accentHex).toBe("#33ccff");
    expect(obj.ownerId).toBe("usr-anna");
  });

  it("parses OpenSim SceneObjectGroup XML linksets and preserves relative offsets", () => {
    const simXml = `
      <SceneObjectGroup>
        <RootPart>
          <SceneObjectPart>
            <Name>Table Top</Name>
            <GroupPosition><X>100</X><Y>100</Y><Z>20</Z></GroupPosition>
            <Scale><X>2</X><Y>2</Y><Z>0.2</Z></Scale>
            <Shape><PathCurve>16</PathCurve><ProfileCurve>1</ProfileCurve></Shape>
          </SceneObjectPart>
        </RootPart>
        <OtherParts>
          <SceneObjectPart>
            <Name>Table Globe</Name>
            <GroupPosition><X>100</X><Y>100</Y><Z>21.5</Z></GroupPosition>
            <Scale><X>0.6</X><Y>0.6</Y><Z>0.6</Z></Scale>
            <Shape><PathCurve>16</PathCurve><ProfileCurve>5</ProfileCurve></Shape>
          </SceneObjectPart>
        </OtherParts>
      </SceneObjectGroup>
    `;

    const res = parseSecondLifeXmlToObjects(simXml, { x: 0, y: 0, z: 0 });
    expect(res.ok).toBe(true);
    expect(res.objects).toHaveLength(2);
    expect(res.objects[0].slPrimShape).toBe("box");
    expect(res.objects[1].slPrimShape).toBe("sphere");
    expect(res.objects[1].y).toBeCloseTo(1.5, 2);
  });

  it("accepts the OpenSim 256m non-physical prim dimension limit", () => {
    const xml = `
      <llsd><array><map>
        <key>Name</key><string>Large Prim</string>
        <key>Position</key><array><real>128</real><real>128</real><real>20</real></array>
        <key>Scale</key><array><real>300</real><real>257</real><real>256</real></array>
        <key>PrimType</key><string>box</string>
      </map></array></llsd>
    `;
    const res = parseSecondLifeXmlToObjects(xml, { x: 0, y: 0, z: 0 });
    expect(res.ok).toBe(true);
    expect(res.objects[0].scaleX).toBe(256);
    expect(res.objects[0].scaleZ).toBe(256);
    expect(res.objects[0].scaleY).toBe(256);
  });

  it("rejects empty or invalid XML cleanly", () => {
    const res = parseSecondLifeXmlToObjects("not xml", { x: 0, y: 0, z: 0 });
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it("parses real Firestorm nested LLSD XML with volume/path/profile maps", () => {
    const firestormXml = `<?xml version="1.0" encoding="utf-8"?>
      <llsd>
        <map>
          <key>00000000-1111-2222-3333-444444444444</key>
          <map>
            <key>name</key><string>Firestorm Pillar</string>
            <key>position</key><array><real>128.5</real><real>120.0</real><real>22.0</real></array>
            <key>scale</key><array><real>1.2</real><real>1.2</real><real>4.5</real></array>
            <key>rotation</key><array><real>0</real><real>0</real><real>0</real><real>1</real></array>
            <key>volume</key>
            <map>
              <key>path</key><map><key>curve</key><integer>16</integer></map>
              <key>profile</key><map><key>curve</key><integer>0</integer></map>
            </map>
          </map>
        </map>
      </llsd>
    `;
    const res = parseSecondLifeXmlToObjects(firestormXml, { x: 10, y: 2, z: -5 });
    expect(res.ok).toBe(true);
    expect(res.objects).toHaveLength(1);
    expect(res.objects[0].name).toBe("Firestorm Pillar");
    expect(res.objects[0].slPrimShape).toBe("cylinder");
    expect(res.objects[0].scaleY).toBe(4.5);
  });

  it("parses OpenSim OtherParts using OffsetPosition relative to root", () => {
    const oarXml = `
      <SceneObjectGroup>
        <RootPart>
          <SceneObjectPart>
            <Name>Base</Name>
            <GroupPosition><X>50</X><Y>50</Y><Z>20</Z></GroupPosition>
            <OffsetPosition><X>0</X><Y>0</Y><Z>0</Z></OffsetPosition>
            <Scale><X>4</X><Y>4</Y><Z>0.5</Z></Scale>
          </SceneObjectPart>
        </RootPart>
        <OtherParts>
          <SceneObjectPart>
            <Name>Roof</Name>
            <GroupPosition><X>50</X><Y>50</Y><Z>20</Z></GroupPosition>
            <OffsetPosition><X>0</X><Y>0</Y><Z>3.0</Z></OffsetPosition>
            <Scale><X>4</X><Y>4</Y><Z>0.3</Z></Scale>
          </SceneObjectPart>
        </OtherParts>
      </SceneObjectGroup>
    `;
    const res = parseSecondLifeXmlToObjects(oarXml, { x: 1, y: 0, z: 1 });
    expect(res.ok).toBe(true);
    expect(res.objects).toHaveLength(2);
    expect(res.objects[1].y).toBeCloseTo(3.0, 2);
  });

  it("parses Firestorm manifest with linkset and parent-relative child prims", () => {
    const fsManifest = `<?xml version="1.0" encoding="utf-8"?>
      <llsd>
        <map>
          <key>format_version</key><integer>2</integer>
          <key>linkset</key>
          <array>
            <array>
              <uuid>aaaa-root</uuid>
              <uuid>bbbb-child</uuid>
            </array>
          </array>
          <key>prim</key>
          <map>
            <key>aaaa-root</key>
            <map>
              <key>name</key><string>SL House Root</string>
              <key>position</key><array><real>128</real><real>128</real><real>25</real></array>
              <key>scale</key><array><real>6</real><real>6</real><real>0.5</real></array>
              <key>rotation</key><array><real>0</real><real>0</real><real>0</real><real>1</real></array>
              <key>texture</key>
              <array><map><key>colors</key><array><real>1</real><real>0.5</real><real>0</real><real>1</real></array><key>glow</key><real>0.2</real></map></array>
            </map>
            <key>bbbb-child</key>
            <map>
              <key>parent</key><uuid>aaaa-root</uuid>
              <key>name</key><string>SL House Roof</string>
              <key>position</key><array><real>0</real><real>0</real><real>3.5</real></array>
              <key>scale</key><array><real>6</real><real>6</real><real>0.4</real></array>
              <key>rotation</key><array><real>0</real><real>0</real><real>0</real><real>1</real></array>
            </map>
          </map>
        </map>
      </llsd>
    `;
    const res = parseSecondLifeXmlToObjects(fsManifest, { x: 2, y: 1, z: 3 });
    expect(res.ok).toBe(true);
    expect(res.objects).toHaveLength(2);
    expect(res.objects[0].name).toBe("SL House Root");
    expect(res.objects[0].accentHex).toBe("#ff8000");
    expect(res.objects[1].name).toBe("SL House Roof");
    expect(res.objects[1].x).toBe(2);
    expect(res.objects[1].y).toBeCloseTo(4.5, 2);
    expect(res.objects[1].z).toBe(3);
  });

  it("parses Singularity / Phoenix / Cool VL LLObjectBackup XML (data -> group_body with parent)", () => {
    const singularityXml = `<?xml version="1.0" encoding="utf-8"?>
      <llsd>
        <map>
          <key>data</key>
          <array>
            <map>
              <key>root_position</key><array><real>128</real><real>128</real><real>25</real></array>
              <key>root_rotation</key><array><real>0</real><real>0</real><real>0</real><real>1</real></array>
              <key>group_body</key>
              <map>
                <key>9002</key>
                <map>
                  <key>parent</key><string>9001</string>
                  <key>name</key><string>Child Lamp</string>
                  <key>position</key><array><real>1.5</real><real>0</real><real>2.0</real></array>
                  <key>rotation</key><array><real>0</real><real>0</real><real>0</real><real>1</real></array>
                  <key>scale</key><array><real>0.5</real><real>0.5</real><real>0.5</real></array>
                  <key>volume</key>
                  <map>
                    <key>path</key><map><key>curve</key><integer>16</integer></map>
                    <key>profile</key><map><key>curve</key><integer>5</integer></map>
                  </map>
                </map>
                <key>9001</key>
                <map>
                  <key>name</key><string>Root Floor</string>
                  <key>position</key><array><real>128</real><real>128</real><real>25</real></array>
                  <key>rotation</key><array><real>0</real><real>0</real><real>0</real><real>1</real></array>
                  <key>scale</key><array><real>4</real><real>4</real><real>0.2</real></array>
                  <key>textures</key>
                  <array><map><key>colors</key><array><real>0.2</real><real>0.6</real><real>1</real><real>1</real></array></map></array>
                </map>
              </map>
            </map>
          </array>
        </map>
      </llsd>
    `;
    const res = parseSecondLifeXmlToObjects(singularityXml, { x: 5, y: 1, z: -3 });
    expect(res.ok).toBe(true);
    expect(res.objects).toHaveLength(2);
    expect(res.objects[0].name).toBe("Root Floor");
    expect(res.objects[0].x).toBe(5);
    expect(res.objects[0].y).toBe(1);
    expect(res.objects[1].name).toBe("Child Lamp");
    expect(res.objects[1].slPrimShape).toBe("sphere");
    expect(res.objects[1].x).toBeCloseTo(6.5, 2);
    expect(res.objects[1].y).toBeCloseTo(3.0, 2);
  });

  it.each(["tree", "grass"] as const)("keeps legacy %s prims importable for old-scene compatibility", (shape) => {
    const xml = `
      <llsd><array><map>
        <key>Name</key><string>Legacy ${shape}</string>
        <key>PrimType</key><string>${shape}</string>
      </map></array></llsd>
    `;
    const result = parseSecondLifeXmlToObjects(xml, { x: 0, y: 0, z: 0 });
    expect(result.ok).toBe(true);
    expect(result.objects).toHaveLength(1);
    expect(result.objects[0].objectKind).toBe("sl-prim");
    expect(result.objects[0].slPrimShape).toBe(shape);
  });
});
