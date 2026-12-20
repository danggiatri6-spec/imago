// ============================================================================
// InRealm SL Linkset Inspector & Exporter (v1.0)
// Drop this script into the ROOT prim of a Second Life linkset you own (mod).
// Touch the object to print a JSON manifest of all linkparts & script hints.
// Note: LSL cannot read other scripts' source code or other prims' inventory.
// ============================================================================

string jsonEscape(string s)
{
    string out = "";
    integer len = llStringLength(s);
    integer i;
    for (i = 0; i < len; ++i)
    {
        string ch = llGetSubString(s, i, i);
        if (ch == "\\") out += "\\\\";
        else if (ch == "\"") out += "\\\"";
        else if (ch == "\n") out += "\\n";
        else if (ch == "\r") out += "";
        else out += ch;
    }
    return out;
}

string vecToJson(vector v)
{
    return "[" + (string)v.x + "," + (string)v.y + "," + (string)v.z + "]";
}

string rotToJson(rotation r)
{
    return "[" + (string)r.x + "," + (string)r.y + "," + (string)r.z + "," + (string)r.s + "]";
}

exportManifest(key agent)
{
    integer count = llGetNumberOfPrims();
    string selfScript = llGetScriptName();

    // Collect script names inside THIS (root) prim as intent hints
    string scriptList = "[";
    integer sCount = llGetInventoryNumber(INVENTORY_SCRIPT);
    integer si;
    integer firstScript = TRUE;
    for (si = 0; si < sCount; ++si)
    {
        string sName = llGetInventoryName(INVENTORY_SCRIPT, si);
        if (sName != selfScript)
        {
            if (!firstScript) scriptList += ",";
            scriptList += "\"" + jsonEscape(sName) + "\"";
            firstScript = FALSE;
        }
    }
    scriptList += "]";

    llRegionSayTo(agent, 0, "=== INREALM_MANIFEST_BEGIN ===");
    llRegionSayTo(agent, 0, "{\"format\":\"inrealm-sl-linkset\",\"version\":1,\"rootName\":\""
        + jsonEscape(llGetObjectName())
        + "\",\"primCount\":" + (string)count
        + ",\"rootScripts\":" + scriptList
        + ",\"parts\":[");

    integer i;
    for (i = 1; i <= count; ++i)
    {
        string pName = llGetLinkName(i);
        list params = llGetLinkPrimitiveParams(i, [
            PRIM_POS_LOCAL,
            PRIM_ROT_LOCAL,
            PRIM_SIZE,
            PRIM_POINT_LIGHT,
            PRIM_COLOR, 0
        ]);

        vector pos = llList2Vector(params, 0);
        rotation rot = llList2Rot(params, 1);
        vector sz = llList2Vector(params, 2);
        integer hasLight = llList2Integer(params, 3);
        float alpha = llList2Float(params, 8);

        string comma = ",";
        if (i == count) comma = "";

        string entry = "{\"link\":" + (string)i
            + ",\"name\":\"" + jsonEscape(pName) + "\""
            + ",\"pos\":" + vecToJson(pos)
            + ",\"rot\":" + rotToJson(rot)
            + ",\"size\":" + vecToJson(sz)
            + ",\"hasPointLight\":" + (string)hasLight
            + ",\"alpha\":" + (string)alpha
            + "}" + comma;

        llRegionSayTo(agent, 0, entry);
    }

    llRegionSayTo(agent, 0, "]}");
    llRegionSayTo(agent, 0, "=== INREALM_MANIFEST_END ===");
    llOwnerSay("Export complete. Copy everything between BEGIN and END into InRealm Transpiler.");
}

default
{
    state_entry()
    {
        llOwnerSay("InRealm Exporter ready. Touch this object to export linkset JSON.");
    }

    touch_start(integer total_number)
    {
        key toucher = llDetectedKey(0);
        if (toucher == llGetOwner())
        {
            exportManifest(toucher);
        }
    }
}
