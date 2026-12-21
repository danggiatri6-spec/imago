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

func TestObjectIDValidation(t *testing.T) {
    if !validObjectID("") || !validObjectID("object-123/region-A") {
        t.Fatal("ordinary object identifiers should be accepted")
    }
    if validObjectID("bad\rvalue") || validObjectID("bad\nvalue") || validObjectID("bad\x00value") || validObjectID(string(make([]byte, 129))) {
        t.Fatal("control characters and oversized object identifiers should be rejected")
    }
}

func TestCanAttachToObject(t *testing.T) {
    if !canAttachToObject("", "object-1") {
        t.Fatal("account-level item should attach to an object")
    }
    if !canAttachToObject("object-1", "object-1") {
        t.Fatal("reattaching to the same object should be idempotent")
    }
    if canAttachToObject("object-1", "object-2") {
        t.Fatal("item already attached to another object must not be reassigned")
    }
    if canAttachToObject("", "") || canAttachToObject("", "bad\nobject") {
        t.Fatal("empty or invalid target object IDs must be rejected")
    }
}


func TestCanUpdateItemCannotUnlockNonModifiableItem(t *testing.T) {
    item := Item{AllowModify: false, AllowCopy: true, AllowTransfer: true}
    enabled := true
    changedName := "Changed"
    changedContent := "new content"
    cases := []struct {
        name string
        input updateInput
    }{
        {name: "unlock modify", input: updateInput{AllowModify: &enabled}},
        {name: "change copy permission", input: updateInput{AllowCopy: &enabled}},
        {name: "change transfer permission", input: updateInput{AllowTransfer: &enabled}},
        {name: "change name", input: updateInput{Name: &changedName}},
        {name: "change content", input: updateInput{Content: &changedContent}},
    }
    for _, tc := range cases {
        t.Run(tc.name, func(t *testing.T) {
            if canUpdateItem(item, tc.input) {
                t.Fatal("non-modifiable item accepted a protected update")
            }
        })
    }
    if !canUpdateItem(Item{AllowModify: true}, updateInput{AllowModify: &enabled}) {
        t.Fatal("modifiable item should allow owner permission updates")
    }
}
