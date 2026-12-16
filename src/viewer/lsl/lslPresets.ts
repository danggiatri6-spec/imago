/**
 * Built-in Second Life LSL preset scripts for interactive world objects.
 */
export const LSL_DEFAULT_OBJECT_SCRIPT = `
integer gChannel = -8842;
integer gListenHandle = 0;

default
{
    state_entry()
    {
        gListenHandle = llListen(gChannel, "", NULL_KEY, "");
    }

    touch_start(integer total_number)
    {
        key toucher = llDetectedKey(0);
        string name = llDetectedName(0);
        llDialog(
            toucher,
            llGetObjectName() + " — LSL Interactive Menu\\nTouched by " + name,
            ["Relax Sit", "Greet Wave", "Celebrate", "Lounge Groove", "Open HUD", "Stand Up"],
            gChannel
        );
    }

    listen(integer channel, string name, key id, string message)
    {
        if (message == "Stand Up")
        {
            llStopAnimation("sit");
            llSay(0, name + " stood up from " + llGetObjectName());
        }
        else if (message == "Greet Wave")
        {
            llStartAnimation("wave");
        }
        else if (message == "Celebrate")
        {
            llStartAnimation("cheer");
        }
        else if (message == "Lounge Groove")
        {
            llStartAnimation("dance");
        }
    }
}
`;
