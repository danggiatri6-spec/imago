package inventory

import "testing"

func TestTransferModeUsesCopyPermission(t *testing.T) {
    if got:=transferMode(true);got!="copy"{t.Fatalf("copy permission should retain sender item, got %q",got)}
    if got:=transferMode(false);got!="move"{t.Fatalf("no-copy transfer should move item, got %q",got)}
}

func TestInventoryValidation(t *testing.T) {
    if !validType("script")||!validType("notecard")||validType("lua"){t.Fatal("unexpected inventory type validation")}
    if !validName("My Note")||validName("  ")||validName(string(make([]rune,121))){t.Fatal("unexpected inventory name validation")}
    if !isUUID("550e8400-e29b-41d4-a716-446655440000")||isUUID("not-a-uuid"){t.Fatal("unexpected UUID validation")}
}

func TestScriptLanguageValidation(t *testing.T) {
    if !validScriptLanguage("script", "lsl") || !validScriptLanguage("script", "lua") || !validScriptLanguage("script", "mono-csharp") {
        t.Fatal("supported script languages should be accepted")
    }
    if validScriptLanguage("script", "python") || validScriptLanguage("notecard", "lua") {
        t.Fatal("unsupported script languages should be rejected")
    }
}
